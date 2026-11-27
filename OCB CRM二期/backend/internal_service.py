from __future__ import annotations

import io
import json
import os
import re
from pathlib import Path
from typing import Any

import httpx
from docx import Document
from pypdf import PdfReader

from backend.db import connection, get_ai_settings


ROOT_DIR = Path(__file__).resolve().parent.parent
INTERNAL_UPLOAD_DIR = ROOT_DIR / "runtime" / "internal_uploads"
SUPPORTED_SUFFIXES = {".pdf", ".docx", ".txt", ".md"}
MAX_EXTRACTED_CHARS = 240_000


def normalize_document_text(value: str) -> str:
    value = value.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in value.split("\n")]
    return "\n".join(line for line in lines if line).strip()


def decode_text_document(content: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ValueError("文本文件编码无法识别，请使用 UTF-8 或 GB18030")


def extract_document_text(filename: str, content: bytes) -> str:
    suffix = Path(filename).suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        raise ValueError("仅支持 PDF、DOCX、TXT 和 Markdown 文件")
    if suffix == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        text = "\n\n".join((page.extract_text() or "") for page in reader.pages)
    elif suffix == ".docx":
        document = Document(io.BytesIO(content))
        paragraphs = [paragraph.text for paragraph in document.paragraphs]
        table_rows = [
            " | ".join(cell.text.strip() for cell in row.cells)
            for table in document.tables
            for row in table.rows
        ]
        text = "\n".join([*paragraphs, *table_rows])
    else:
        text = decode_text_document(content)
    normalized = normalize_document_text(text)
    if not normalized:
        raise ValueError("文件中没有可提取的文字，扫描版 PDF 请先进行 OCR")
    return normalized[:MAX_EXTRACTED_CHARS]


def fallback_metadata(filename: str, body: str) -> dict[str, str]:
    lines = [line.strip() for line in body.splitlines() if line.strip()]
    first_line = lines[0] if lines else Path(filename).stem
    title = first_line[:120].strip(" #*-")
    if len(title) < 4:
        title = Path(filename).stem.replace("_", " ").replace("-", " ")[:120]
    summary_source = re.sub(r"\s+", " ", " ".join(lines[1:4]) or body).strip()
    summary = summary_source[:320]
    return {
        "title": title or Path(filename).stem,
        "summary": summary or "未生成概述",
        "mode": "fallback",
    }


def _parse_ai_metadata(value: str) -> dict[str, str] | None:
    cleaned = value.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        payload = json.loads(cleaned)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        if not match:
            return None
        try:
            payload = json.loads(match.group(0))
        except json.JSONDecodeError:
            return None
    if not isinstance(payload, dict):
        return None
    title = str(payload.get("title", "")).strip()
    summary = str(payload.get("summary", "")).strip()
    if not title or not summary:
        return None
    return {"title": title[:120], "summary": summary[:700], "mode": "ai"}


async def summarize_internal_document(filename: str, body: str) -> dict[str, str]:
    fallback = fallback_metadata(filename, body)
    settings = get_ai_settings()
    if not (
        settings["mode"] == "remote"
        and settings["base_url"]
        and settings["model"]
    ):
        return fallback
    endpoint = settings["base_url"].rstrip("/")
    if not endpoint.endswith("/chat/completions"):
        endpoint += "/chat/completions"
    prompt = (
        "你是企业内部市场研究资料编辑。请为文档生成中文标题和150到300字概述。"
        "标题准确、简短，不使用 Markdown；概述只总结文档中已有事实，保留关键主体、"
        "时间和结论，不补造信息。只返回 JSON："
        '{"title":"标题","summary":"概述"}。\n\n'
        f"文件名：{filename}\n\n文档内容：\n{body[:12000]}"
    )
    try:
        proxy = os.getenv("HTTPS_PROXY") or os.getenv("HTTP_PROXY")
        client_options: dict[str, Any] = {
            "timeout": httpx.Timeout(settings["timeout_ms"] / 1000)
        }
        if proxy:
            client_options["proxy"] = proxy
        else:
            client_options["trust_env"] = False
        async with httpx.AsyncClient(**client_options) as client:
            response = await client.post(
                endpoint,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {settings['api_key']}",
                },
                json={
                    "model": settings["model"],
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.1,
                },
            )
            response.raise_for_status()
            content = (response.json().get("choices") or [{}])[0].get(
                "message", {}
            ).get("content", "")
        return _parse_ai_metadata(content) or fallback
    except Exception:
        return fallback


def suggested_tag_ids(body: str, title: str) -> list[str]:
    haystack = f"{title}\n{body}".lower()
    with connection(readonly=True) as conn:
        rows = conn.execute(
            """
            SELECT id, name, keywords
            FROM tags
            WHERE deleted_at IS NULL AND status = 'active'
            ORDER BY sort_order, name
            """
        ).fetchall()
    matches: list[str] = []
    for row in rows:
        terms = [row["name"], *re.split(r"[,，、\s]+", row["keywords"] or "")]
        if any(term and term.lower() in haystack for term in terms):
            matches.append(row["id"])
        if len(matches) >= 8:
            break
    return matches


def internal_search_terms(keyword: str) -> list[str]:
    terms: list[str] = []

    def add(term: str) -> None:
        if term and term not in terms:
            terms.append(term)

    for token in re.findall(r"[A-Za-z0-9]+|[\u4e00-\u9fff]+", keyword):
        add(token)
        if re.fullmatch(r"[\u4e00-\u9fff]{5,}", token):
            for index in range(len(token) - 1):
                add(token[index : index + 2])
    return terms[:20]


def attach_internal_tags(
    conn: Any,
    rows: list[Any],
    *,
    viewer_id: int,
    is_admin: bool,
) -> list[dict[str, Any]]:
    if not rows:
        return []
    ids = [row["id"] for row in rows]
    placeholders = ",".join("?" for _ in ids)
    tag_rows = conn.execute(
        f"""
        SELECT dt.document_id, t.id, t.name, t.code, c.name AS category
        FROM internal_document_tags dt
        JOIN tags t ON t.id = dt.tag_id
        JOIN tag_categories c ON c.id = t.category_id
        WHERE dt.document_id IN ({placeholders})
          AND t.deleted_at IS NULL
        ORDER BY c.sort_order, t.sort_order
        """,
        ids,
    ).fetchall()
    tags_by_document: dict[str, list[dict[str, str]]] = {
        document_id: [] for document_id in ids
    }
    for tag in tag_rows:
        tags_by_document[tag["document_id"]].append(
            {
                "id": tag["id"],
                "name": tag["name"],
                "code": tag["code"],
                "category": tag["category"],
            }
        )
    items = []
    for row in rows:
        item = dict(row)
        item["tags"] = tags_by_document.get(item["id"], [])
        item["canConfirm"] = bool(
            is_admin
            and item["status"] == "pending_confirmation"
            and item["uploader_id"] == viewer_id
        )
        items.append(item)
    return items


def search_internal_documents(
    *,
    keyword: str = "",
    date_from: str = "",
    date_to: str = "",
    tag_ids: list[str] | None = None,
    limit: int = 20,
    offset: int = 0,
    include_pending: bool = False,
    viewer_id: int = 0,
    is_admin: bool = False,
) -> dict[str, Any]:
    limit = max(1, min(int(limit), 100))
    offset = max(0, int(offset))
    clauses = [] if include_pending and is_admin else ["d.status = 'confirmed'"]
    params: list[Any] = []
    if date_from:
        clauses.append("COALESCE(d.confirmed_at, d.created_at) >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("COALESCE(d.confirmed_at, d.created_at) < ?")
        params.append(date_to)
    keyword = keyword.strip()
    if keyword:
        term_clauses = []
        for term in internal_search_terms(keyword):
            term_clauses.append(
                """
                (
                  d.title LIKE ? OR d.summary LIKE ? OR d.body LIKE ?
                  OR EXISTS (
                    SELECT 1 FROM internal_document_tags xdt
                    JOIN tags xt ON xt.id = xdt.tag_id
                    WHERE xdt.document_id = d.id
                      AND (xt.name LIKE ? OR xt.keywords LIKE ?)
                  )
                )
                """
            )
            like = f"%{term}%"
            params.extend([like, like, like, like, like])
        if term_clauses:
            clauses.append(f"({' OR '.join(term_clauses)})")
    cleaned_tags = [str(tag_id) for tag_id in (tag_ids or []) if str(tag_id).strip()]
    if cleaned_tags:
        placeholders = ",".join("?" for _ in cleaned_tags)
        clauses.append(
            f"""
            EXISTS (
              SELECT 1 FROM internal_document_tags fdt
              WHERE fdt.document_id = d.id AND fdt.tag_id IN ({placeholders})
            )
            """
        )
        params.extend(cleaned_tags)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with connection(readonly=True) as conn:
        total = conn.execute(
            f"SELECT COUNT(*) AS count FROM internal_documents d {where}", params
        ).fetchone()["count"]
        rows = conn.execute(
            f"""
            SELECT d.id, d.title, d.summary, d.original_filename, d.mime_type,
                   d.file_size, d.uploader_id, u.display_name AS uploader_name,
                   d.status, d.summary_mode, d.created_at, d.updated_at, d.confirmed_at
            FROM internal_documents d
            JOIN users u ON u.id = d.uploader_id
            {where}
            ORDER BY COALESCE(d.confirmed_at, d.created_at) DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
        items = attach_internal_tags(
            conn, rows, viewer_id=viewer_id, is_admin=is_admin
        )
    return {"total": total, "items": items, "limit": limit, "offset": offset}


def get_internal_document(
    document_id: str,
    *,
    viewer_id: int = 0,
    is_admin: bool = False,
) -> dict[str, Any] | None:
    with connection(readonly=True) as conn:
        row = conn.execute(
            """
            SELECT d.*, u.display_name AS uploader_name
            FROM internal_documents d
            JOIN users u ON u.id = d.uploader_id
            WHERE d.id = ?
            """,
            (document_id,),
        ).fetchone()
        if not row:
            return None
        if row["status"] != "confirmed" and not is_admin:
            return None
        items = attach_internal_tags(
            conn, [row], viewer_id=viewer_id, is_admin=is_admin
        )
    item = items[0]
    item["fileUrl"] = f"/api/internal-documents/{document_id}/file"
    item["citation"] = {
        "sourceType": "internal",
        "documentId": document_id,
        "title": item["title"],
        "publishedAt": item["confirmed_at"] or item["created_at"],
    }
    return item
