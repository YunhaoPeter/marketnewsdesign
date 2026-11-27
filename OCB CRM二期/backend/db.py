from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator


ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = ROOT_DIR / "runtime" / "app.db"
DB_PATH = Path(os.getenv("DATABASE_PATH", str(DEFAULT_DB_PATH))).expanduser()


SCHEMA = """
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('analyst', 'admin')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  source_name TEXT,
  imported_by INTEGER REFERENCES users(id),
  total_rows INTEGER NOT NULL DEFAULT 0,
  inserted_rows INTEGER NOT NULL DEFAULT 0,
  updated_rows INTEGER NOT NULL DEFAULT 0,
  error_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  original_title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  published_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  region TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  policy TEXT NOT NULL DEFAULT '',
  tech TEXT NOT NULL DEFAULT '',
  segment TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'unpublished')),
  checksum TEXT NOT NULL DEFAULT '',
  import_batch_id TEXT REFERENCES import_batches(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news(published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_region ON news(region);
CREATE INDEX IF NOT EXISTS idx_news_company ON news(company);
CREATE INDEX IF NOT EXISTS idx_news_policy ON news(policy);
CREATE INDEX IF NOT EXISTS idx_news_tech ON news(tech);
CREATE INDEX IF NOT EXISTS idx_news_segment ON news(segment);
CREATE INDEX IF NOT EXISTS idx_news_status ON news(status);

CREATE TABLE IF NOT EXISTS news_favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  news_id TEXT NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, news_id)
);
CREATE INDEX IF NOT EXISTS idx_news_favorites_user_created
  ON news_favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS news_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  news_id TEXT NOT NULL REFERENCES news(id),
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  rule TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES tag_categories(id),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  keywords TEXT NOT NULL DEFAULT '',
  match_mode TEXT NOT NULL DEFAULT 'hybrid' CHECK (match_mode IN ('hybrid', 'semantic', 'keyword')),
  rule TEXT NOT NULL DEFAULT '',
  exclude_rule TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(category_id, name)
);
CREATE INDEX IF NOT EXISTS idx_tags_category ON tags(category_id);

CREATE TABLE IF NOT EXISTS news_tags (
  news_id TEXT NOT NULL REFERENCES news(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  evidence TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY(news_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_news_tags_tag ON news_tags(tag_id);

CREATE TABLE IF NOT EXISTS internal_documents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  uploader_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending_confirmation'
    CHECK (status IN ('pending_confirmation', 'confirmed')),
  summary_mode TEXT NOT NULL DEFAULT 'fallback',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_internal_documents_status_created
  ON internal_documents(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_internal_documents_uploader
  ON internal_documents(uploader_id);

CREATE TABLE IF NOT EXISTS internal_document_tags (
  document_id TEXT NOT NULL REFERENCES internal_documents(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(document_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_internal_document_tags_tag
  ON internal_document_tags(tag_id);

CREATE TABLE IF NOT EXISTS email_configs (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  conditions_json TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_deliveries (
  id TEXT PRIMARY KEY,
  config_id TEXT NOT NULL REFERENCES email_configs(id),
  business_date TEXT NOT NULL,
  window_start TEXT NOT NULL,
  window_end TEXT NOT NULL,
  news_ids_json TEXT NOT NULL DEFAULT '[]',
  recipient TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_email_delivery_date ON email_deliveries(business_date, status);

CREATE TABLE IF NOT EXISTS daily_schemes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  region_filter TEXT NOT NULL DEFAULT '',
  keyword_filter TEXT NOT NULL DEFAULT '',
  threshold INTEGER NOT NULL DEFAULT 75,
  per_section_limit INTEGER NOT NULL DEFAULT 3,
  value_rule TEXT NOT NULL DEFAULT '',
  recipients TEXT NOT NULL DEFAULT '',
  auto_send INTEGER NOT NULL DEFAULT 0,
  rules_json TEXT NOT NULL DEFAULT '{}',
  prompt TEXT NOT NULL DEFAULT '',
  schedule_time TEXT NOT NULL DEFAULT '09:00',
  schedule_enabled INTEGER NOT NULL DEFAULT 1,
  last_schedule_run_at TEXT,
  last_schedule_status TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_reports (
  id TEXT PRIMARY KEY,
  scheme_id TEXT REFERENCES daily_schemes(id),
  business_date TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'archived')),
  content_cutoff TEXT NOT NULL,
  delivery_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT,
  sent_at TEXT,
  creator_type TEXT NOT NULL DEFAULT 'ai',
  generation_meta_json TEXT NOT NULL DEFAULT '{}',
  UNIQUE(scheme_id, business_date, version)
);

CREATE TABLE IF NOT EXISTS report_reactions (
  report_id TEXT NOT NULL REFERENCES daily_reports(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  reaction TEXT CHECK (reaction IN ('like', 'dislike')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(report_id, user_id)
);

CREATE TABLE IF NOT EXISTS report_comments (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES daily_reports(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  scope_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  mode TEXT,
  citations_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS tool_invocations (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES chat_sessions(id),
  tool_name TEXT NOT NULL,
  arguments_json TEXT NOT NULL DEFAULT '{}',
  result_count INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL DEFAULT 'fallback' CHECK (mode IN ('fallback', 'remote')),
  base_url TEXT NOT NULL DEFAULT '',
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  timeout_ms INTEGER NOT NULL DEFAULT 30000,
  max_tool_rounds INTEGER NOT NULL DEFAULT 4,
  system_prompt TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS news_fts USING fts5(
  news_id UNINDEXED,
  title,
  original_title,
  summary,
  body,
  source,
  region,
  company,
  tags,
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS news_fts_insert AFTER INSERT ON news BEGIN
  INSERT INTO news_fts(news_id, title, original_title, summary, body, source, region, company, tags)
  VALUES (new.id, new.title, new.original_title, new.summary, new.body, new.source, new.region, new.company, '');
END;

CREATE TRIGGER IF NOT EXISTS news_fts_update AFTER UPDATE ON news BEGIN
  DELETE FROM news_fts WHERE news_id = old.id;
  INSERT INTO news_fts(news_id, title, original_title, summary, body, source, region, company, tags)
  VALUES (new.id, new.title, new.original_title, new.summary, new.body, new.source, new.region, new.company, '');
END;

CREATE TRIGGER IF NOT EXISTS news_fts_delete AFTER DELETE ON news BEGIN
  DELETE FROM news_fts WHERE news_id = old.id;
END;
"""


def dict_row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row is not None else None


def parse_json(value: str | None, default: Any) -> Any:
    if not value:
        return default
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return default


@contextmanager
def connection(*, readonly: bool = False) -> Iterator[sqlite3.Connection]:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    uri = f"file:{DB_PATH}?mode=ro" if readonly else str(DB_PATH)
    conn = sqlite3.connect(uri, uri=readonly, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    if not readonly:
        conn.execute("PRAGMA journal_mode = WAL")
    try:
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    from backend.seed import seed_database

    with connection() as conn:
        conn.executescript(SCHEMA)
        category_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(tag_categories)").fetchall()
        }
        if "deleted_at" not in category_columns:
            conn.execute("ALTER TABLE tag_categories ADD COLUMN deleted_at TEXT")
        report_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(daily_reports)").fetchall()
        }
        if "updated_at" not in report_columns:
            conn.execute("ALTER TABLE daily_reports ADD COLUMN updated_at TEXT")
        if "creator_type" not in report_columns:
            conn.execute(
                "ALTER TABLE daily_reports ADD COLUMN creator_type TEXT NOT NULL DEFAULT 'ai'"
            )
        if "generation_meta_json" not in report_columns:
            conn.execute(
                "ALTER TABLE daily_reports ADD COLUMN generation_meta_json TEXT NOT NULL DEFAULT '{}'"
            )
        scheme_columns = {
            row["name"] for row in conn.execute("PRAGMA table_info(daily_schemes)").fetchall()
        }
        if "rules_json" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN rules_json TEXT NOT NULL DEFAULT '{}'")
        if "prompt" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN prompt TEXT NOT NULL DEFAULT ''")
        if "schedule_time" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN schedule_time TEXT NOT NULL DEFAULT '09:00'")
        if "schedule_enabled" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN schedule_enabled INTEGER NOT NULL DEFAULT 1")
        if "last_schedule_run_at" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN last_schedule_run_at TEXT")
        if "last_schedule_status" not in scheme_columns:
            conn.execute("ALTER TABLE daily_schemes ADD COLUMN last_schedule_status TEXT")
        conn.execute(
            """
            UPDATE daily_reports
            SET updated_at = COALESCE(updated_at, sent_at, created_at)
            WHERE updated_at IS NULL
            """
        )
        row = conn.execute("SELECT COUNT(*) AS count FROM news").fetchone()
        if not row or row["count"] == 0:
            seed_database(conn)
        from backend.seed import seed_recent_mock_news

        seed_recent_mock_news(conn)
        ai_row = conn.execute(
            "SELECT mode, base_url, api_key, model FROM ai_settings WHERE id = 1"
        ).fetchone()
        if (
            ai_row
            and ai_row["mode"] == "remote"
            and ai_row["base_url"]
            and ai_row["api_key"]
            and ai_row["model"]
        ):
            conn.execute(
                """
                UPDATE daily_schemes
                SET last_schedule_run_at = NULL,
                    last_schedule_status = NULL
                WHERE last_schedule_status = 'skipped:DAILY_LLM_NOT_CONFIGURED'
                """
            )
        conn.execute(
            """
            UPDATE daily_reports
            SET updated_at = COALESCE(updated_at, sent_at, created_at)
            WHERE updated_at IS NULL
            """
        )
        conn.commit()


def get_ai_settings() -> dict[str, Any]:
    with connection(readonly=True) as conn:
        row = conn.execute("SELECT * FROM ai_settings WHERE id = 1").fetchone()
    if not row:
        return {
            "mode": "fallback",
            "base_url": "",
            "api_key": "",
            "model": "",
            "timeout_ms": 30000,
            "max_tool_rounds": 4,
            "system_prompt": "",
            "updated_at": "",
        }
    return dict(row)


def mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 6:
        return "••••••"
    return f"{secret[:3]}••••{secret[-4:]}"
