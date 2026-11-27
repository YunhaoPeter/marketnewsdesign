from __future__ import annotations

import json
import sqlite3
from collections import Counter
from typing import Any, Iterable

from backend.db import connection, parse_json


FILTER_FIELDS = ("region", "company", "policy", "tech", "segment")
NEWS_TYPES = ("政策法规", "企业动态", "产品技术", "市场数据")


def classify_news_type(item: dict[str, Any] | sqlite3.Row) -> str:
    title = str(item["title"] or "")
    summary = str(item["summary"] or "")
    text = f"{title} {summary}"
    market_terms = ("注册量", "销量", "市场份额", "增长", "排名", "统计数据")
    policy_terms = ("政策", "法规", "关税", "补贴", "监管", "指引", "意见征集", "准入", "要求")
    product_terms = ("电池", "平台", "充电", "智能驾驶", "车型", "配置", "产品组合", "上市节奏")
    corporate_terms = ("投资", "供应链", "布局", "产能", "组装", "合作", "工厂", "进入")
    if any(term in text for term in market_terms):
        return "市场数据"
    if any(term in text for term in policy_terms):
        return "政策法规"
    if any(term in text for term in product_terms):
        return "产品技术"
    if any(term in text for term in corporate_terms):
        return "企业动态"
    return "企业动态"


def _in_clause(column: str, values: Iterable[str], params: list[Any]) -> str | None:
    cleaned = [str(value).strip() for value in values if str(value).strip()]
    if not cleaned:
        return None
    params.extend(cleaned)
    placeholders = ",".join("?" for _ in cleaned)
    return f"{column} IN ({placeholders})"


def _search_where(
    *,
    keyword: str = "",
    filters: dict[str, list[str]] | None = None,
    date_from: str = "",
    date_to: str = "",
    include_unpublished: bool = False,
    status_filter: str = "",
) -> tuple[str, list[Any], bool]:
    filters = filters or {}
    clauses: list[str] = []
    params: list[Any] = []
    used_fts = False
    if status_filter in ("visible", "unpublished"):
        clauses.append("n.status = ?")
        params.append(status_filter)
    elif not include_unpublished:
        clauses.append("n.status = 'visible'")
    for field in FILTER_FIELDS:
        clause = _in_clause(f"n.{field}", filters.get(field, []), params)
        if clause:
            clauses.append(clause)
    tag_ids = [str(value) for value in filters.get("tag_ids", []) if str(value).strip()]
    if tag_ids:
        placeholders = ",".join("?" for _ in tag_ids)
        clauses.append(
            f"EXISTS (SELECT 1 FROM news_tags nt WHERE nt.news_id = n.id AND nt.tag_id IN ({placeholders}))"
        )
        params.extend(tag_ids)
    if date_from:
        clauses.append("n.published_at >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("n.published_at < ?")
        params.append(date_to)
    keyword = keyword.strip()
    if keyword:
        terms = [term for term in keyword.split() if term]
        if len(keyword) >= 3 and terms and all(len(term) >= 3 for term in terms):
            clauses.append("news_fts MATCH ?")
            if len(terms) > 1:
                params.append(
                    " AND ".join(
                        f'"{term.replace(chr(34), chr(34) * 2)}"' for term in terms
                    )
                )
            else:
                params.append(f'"{keyword.replace(chr(34), chr(34) * 2)}"')
            used_fts = True
        else:
            for term in terms or [keyword]:
                clauses.append(
                    "(n.title LIKE ? OR n.summary LIKE ? OR n.body LIKE ? "
                    "OR n.company LIKE ? OR n.region LIKE ?)"
                )
                like = f"%{term}%"
                params.extend([like, like, like, like, like])
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    return where, params, used_fts


def _attach_tags(conn: sqlite3.Connection, rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    if not rows:
        return []
    ids = [row["id"] for row in rows]
    placeholders = ",".join("?" for _ in ids)
    tag_rows = conn.execute(
        f"""
        SELECT nt.news_id, t.id, t.name, t.code, c.name AS category_name
        FROM news_tags nt
        JOIN tags t ON t.id = nt.tag_id
        JOIN tag_categories c ON c.id = t.category_id
        WHERE nt.news_id IN ({placeholders}) AND t.deleted_at IS NULL
        ORDER BY c.sort_order, t.sort_order
        """,
        ids,
    ).fetchall()
    tags_by_news: dict[str, list[dict[str, str]]] = {news_id: [] for news_id in ids}
    for tag in tag_rows:
        tags_by_news[tag["news_id"]].append(
            {
                "id": tag["id"],
                "name": tag["name"],
                "code": tag["code"],
                "category": tag["category_name"],
            }
        )
    items = []
    for row in rows:
        item = dict(row)
        item["tags"] = tags_by_news.get(item["id"], [])
        items.append(item)
    return items


def search_news(
    *,
    keyword: str = "",
    filters: dict[str, list[str]] | None = None,
    date_from: str = "",
    date_to: str = "",
    sort: str = "newest",
    limit: int = 20,
    offset: int = 0,
    include_unpublished: bool = False,
    status_filter: str = "",
) -> dict[str, Any]:
    limit = max(1, min(int(limit), 100))
    offset = max(0, int(offset))
    where, params, used_fts = _search_where(
        keyword=keyword,
        filters=filters,
        date_from=date_from,
        date_to=date_to,
        include_unpublished=include_unpublished,
        status_filter=status_filter,
    )
    order = "n.published_at ASC" if sort == "oldest" else "n.published_at DESC"
    from_sql = "FROM news n"
    if used_fts:
        from_sql = "FROM news_fts JOIN news n ON n.id = news_fts.news_id"
    with connection(readonly=True) as conn:
        total = conn.execute(f"SELECT COUNT(*) AS total {from_sql} {where}", params).fetchone()["total"]
        rows = conn.execute(
            f"""
            SELECT n.id, n.title, n.original_title, n.summary, n.source, n.source_url,
                   n.published_at, n.received_at, n.region, n.company, n.policy,
                   n.tech, n.segment, n.status
            {from_sql} {where}
            ORDER BY {order}, n.id
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
        items = _attach_tags(conn, rows)
    return {
        "total": total,
        "items": items,
        "limit": limit,
        "offset": offset,
        "citations": [
            {"newsId": item["id"], "title": item["title"], "publishedAt": item["published_at"]}
            for item in items
        ],
    }


def get_news_detail(news_id: str, *, include_unpublished: bool = False) -> dict[str, Any] | None:
    with connection(readonly=True) as conn:
        row = conn.execute("SELECT * FROM news WHERE id = ?", (news_id,)).fetchone()
        if not row:
            return None
        if row["status"] != "visible" and not include_unpublished:
            return None
        items = _attach_tags(conn, [row])
    if not items:
        return None
    item = items[0]
    item["citations"] = [
        {"newsId": item["id"], "title": item["title"], "publishedAt": item["published_at"]}
    ]
    return item


def get_facets(
    *,
    date_from: str = "",
    date_to: str = "",
    include_unpublished: bool = False,
) -> dict[str, list[dict[str, Any]]]:
    clauses = [] if include_unpublished else ["status = 'visible'"]
    tag_clauses = [] if include_unpublished else ["n.status = 'visible'"]
    params: list[Any] = []
    if date_from:
        clauses.append("published_at >= ?")
        tag_clauses.append("n.published_at >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("published_at < ?")
        tag_clauses.append("n.published_at < ?")
        params.append(date_to)
    tag_clauses.extend(["t.deleted_at IS NULL", "t.status = 'active'"])
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    tag_where = f"WHERE {' AND '.join(tag_clauses)}" if tag_clauses else ""
    result: dict[str, list[dict[str, Any]]] = {}
    with connection(readonly=True) as conn:
        for field in FILTER_FIELDS:
            rows = conn.execute(
                f"""
                SELECT {field} AS value, COUNT(*) AS count
                FROM news {where}
                GROUP BY {field}
                ORDER BY count DESC, value
                """,
                params,
            ).fetchall()
            result[field] = [
                {"value": row["value"], "count": row["count"]}
                for row in rows
                if row["value"]
            ]
        tag_rows = conn.execute(
            f"""
            SELECT t.id, t.name, COUNT(DISTINCT n.id) AS count
            FROM tags t
            JOIN news_tags nt ON nt.tag_id = t.id
            JOIN news n ON n.id = nt.news_id
            {tag_where}
            GROUP BY t.id, t.name
            ORDER BY count DESC, t.name
            LIMIT 20
            """,
            params,
        ).fetchall()
        result["tags"] = [dict(row) for row in tag_rows]
    return result


def get_overview(date_from: str = "", date_to: str = "") -> dict[str, Any]:
    clauses = ["status = 'visible'"]
    params: list[Any] = []
    if date_from:
        clauses.append("published_at >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("published_at < ?")
        params.append(date_to)
    where = f"WHERE {' AND '.join(clauses)}"
    with connection(readonly=True) as conn:
        total = conn.execute(f"SELECT COUNT(*) AS count FROM news {where}", params).fetchone()["count"]
        all_total = conn.execute("SELECT COUNT(*) AS count FROM news WHERE status = 'visible'").fetchone()["count"]
        region_rows = conn.execute(
            f"SELECT region, COUNT(*) AS count FROM news {where} GROUP BY region ORDER BY count DESC, region",
            params,
        ).fetchall()
        tag_rows = conn.execute(
            f"""
            SELECT t.name, COUNT(DISTINCT n.id) AS count
            FROM tags t
            JOIN news_tags nt ON nt.tag_id = t.id
            JOIN news n ON n.id = nt.news_id
            {where.replace('status', 'n.status').replace('published_at', 'n.published_at')}
            AND t.deleted_at IS NULL AND t.status = 'active'
            GROUP BY t.name
            ORDER BY count DESC, t.name
            LIMIT 12
            """,
            params,
        ).fetchall()
        latest = conn.execute(
            f"SELECT * FROM news {where} ORDER BY published_at DESC LIMIT 6",
            params,
        ).fetchall()
        latest_items = _attach_tags(conn, latest)
    return {
        "currentCount": total,
        "allVisibleCount": all_total,
        "regionCount": len(region_rows),
        "regions": [dict(row) for row in region_rows],
        "hotTags": [dict(row) for row in tag_rows],
        "latest": latest_items,
    }


def get_related_news(news_id: str, limit: int = 6) -> list[dict[str, Any]]:
    item = get_news_detail(news_id)
    if not item:
        return []
    with connection(readonly=True) as conn:
        rows = conn.execute(
            """
            SELECT n.*,
              ((n.region = ?) * 3 + (n.company = ?) * 2 + (n.tech = ?) + (n.policy = ?)) AS related_score
            FROM news n
            WHERE n.status = 'visible' AND n.id != ?
            ORDER BY related_score DESC, n.published_at DESC
            LIMIT ?
            """,
            (item["region"], item["company"], item["tech"], item["policy"], news_id, max(1, min(limit, 20))),
        ).fetchall()
        return _attach_tags(conn, rows)


def count_hot_tags(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    counter = Counter(tag["name"] for item in items for tag in item.get("tags", []))
    return [{"name": name, "count": count} for name, count in counter.most_common(12)]


def get_news_analytics(
    *,
    date_from: str = "",
    date_to: str = "",
    segment: str = "",
    company: str = "",
    news_type: str = "",
) -> dict[str, Any]:
    clauses = ["status = 'visible'"]
    params: list[Any] = []
    if date_from:
        clauses.append("published_at >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("published_at < ?")
        params.append(date_to)
    where = f"WHERE {' AND '.join(clauses)}"
    with connection(readonly=True) as conn:
        rows = conn.execute(
            f"""
            SELECT id, title, summary, source, published_at, region, company,
                   policy, tech, segment
            FROM news
            {where}
            ORDER BY published_at
            """,
            params,
        ).fetchall()
    typed = [{**dict(row), "newsType": classify_news_type(row)} for row in rows]
    facets = {
        "segments": sorted({item["segment"] for item in typed if item["segment"]}),
        "companies": sorted({item["company"] for item in typed if item["company"]}),
        "newsTypes": [name for name in NEWS_TYPES if any(item["newsType"] == name for item in typed)],
    }
    filtered = [
        item
        for item in typed
        if (not segment or item["segment"] == segment)
        and (not company or item["company"] == company)
        and (not news_type or item["newsType"] == news_type)
    ]
    segment_counts = Counter(item["segment"] or "未分类" for item in filtered)
    company_counts = Counter(item["company"] or "未标注企业" for item in filtered)
    type_counts = Counter(item["newsType"] for item in filtered)
    date_counts = Counter(item["published_at"][:10] for item in filtered)
    matrix = {
        news_name: {
            segment_name: sum(
                1
                for item in filtered
                if item["newsType"] == news_name
                and (item["segment"] or "未分类") == segment_name
            )
            for segment_name in facets["segments"]
        }
        for news_name in NEWS_TYPES
    }
    return {
        "total": len(filtered),
        "companyCount": len({item["company"] for item in filtered if item["company"]}),
        "segmentCount": len({item["segment"] for item in filtered if item["segment"]}),
        "sourceCount": len({item["source"] for item in filtered if item["source"]}),
        "facets": facets,
        "bySegment": [
            {"name": name, "count": count}
            for name, count in segment_counts.most_common()
        ],
        "byCompany": [
            {"name": name, "count": count}
            for name, count in company_counts.most_common(8)
        ],
        "byType": [
            {"name": name, "count": type_counts.get(name, 0)}
            for name in NEWS_TYPES
            if type_counts.get(name, 0)
        ],
        "trend": [
            {"date": date, "count": count}
            for date, count in sorted(date_counts.items())
        ],
        "matrix": matrix,
    }
