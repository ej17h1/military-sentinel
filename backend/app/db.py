"""SQLite persistence (standard-library sqlite3, no ORM).

The browser runs the live simulation; the backend keeps a durable copy of every
event, AI analysis, incident, credential record and verification it receives.
All writes are idempotent upserts keyed by the record id, so the frontend can
safely re-send a record.
"""
from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterable, Iterator

from .config import DB_PATH

SCHEMA = """
CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    source TEXT NOT NULL,
    subtype TEXT,
    sensor_id TEXT,
    scenario TEXT,
    truth TEXT,
    x REAL, y REAL,
    features TEXT,
    predicted TEXT,
    confidence REAL,
    engine TEXT,
    anomaly_score REAL,
    is_anomaly INTEGER,
    quality REAL,
    cluster_id TEXT,
    status TEXT,
    synthetic INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS ix_events_ts ON events(ts);
CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    created_ts INTEGER NOT NULL,
    updated_ts INTEGER NOT NULL,
    title TEXT,
    category TEXT,
    severity TEXT,
    status TEXT,
    source TEXT,
    cluster_id TEXT,
    event_ids TEXT,
    notes TEXT,
    history TEXT,
    resolution TEXT
);
CREATE TABLE IF NOT EXISTS personnel (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    service TEXT NOT NULL,
    department TEXT NOT NULL,
    credential_ref TEXT NOT NULL,
    fingerprint TEXT,
    status TEXT NOT NULL,
    issued_ts INTEGER,
    expires_ts INTEGER,
    revoked_ts INTEGER,
    revoke_reason TEXT,
    zones TEXT,
    updated_ts INTEGER
);
CREATE TABLE IF NOT EXISTS verifications (
    id TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    checkpoint_id TEXT NOT NULL,
    presented_ref TEXT NOT NULL,
    personnel_id TEXT,
    result TEXT NOT NULL,
    reason TEXT NOT NULL,
    initiated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    actor TEXT,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT
);
"""

TABLES = ("events", "incidents", "personnel", "verifications", "audit_log")
JSON_COLUMNS = {"features", "event_ids", "notes", "history", "zones"}

_lock = threading.Lock()
_db_path: Path = DB_PATH


def set_db_path(path: Path) -> None:
    global _db_path
    _db_path = path


def db_path() -> Path:
    return _db_path


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    _db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(_db_path, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with _lock, connect() as conn:
        conn.executescript(SCHEMA)


def _encode(row: dict[str, Any]) -> dict[str, Any]:
    out = {}
    for k, v in row.items():
        if k in JSON_COLUMNS and v is not None and not isinstance(v, str):
            out[k] = json.dumps(v, ensure_ascii=False)
        elif isinstance(v, bool):
            out[k] = int(v)
        else:
            out[k] = v
    return out


def upsert(table: str, rows: Iterable[dict[str, Any]]) -> int:
    if table not in TABLES:
        raise ValueError(table)
    rows = [_encode(r) for r in rows]
    if not rows:
        return 0
    cols = list(rows[0].keys())
    placeholders = ", ".join(f":{c}" for c in cols)
    updates = ", ".join(f"{c}=excluded.{c}" for c in cols if c != "id")
    sql = f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}"
    with _lock, connect() as conn:
        conn.executemany(sql, rows)
    return len(rows)


def _decode(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    for k in JSON_COLUMNS & d.keys():
        if d[k]:
            try:
                d[k] = json.loads(d[k])
            except (TypeError, ValueError):
                pass
    return d


def fetch_all(table: str, order_by: str = "rowid", limit: int | None = None) -> list[dict[str, Any]]:
    if table not in TABLES:
        raise ValueError(table)
    sql = f"SELECT * FROM {table} ORDER BY {order_by}"
    params: tuple = ()
    if limit:
        sql += " LIMIT ?"
        params = (limit,)
    with connect() as conn:
        return [_decode(r) for r in conn.execute(sql, params)]


def scalar(sql: str, params: tuple = ()) -> Any:
    with connect() as conn:
        row = conn.execute(sql, params).fetchone()
        return row[0] if row else None


def group_count(table: str, column: str) -> dict[str, int]:
    if table not in TABLES:
        raise ValueError(table)
    with connect() as conn:
        return {
            (r[0] if r[0] is not None else "unclassified"): r[1]
            for r in conn.execute(f"SELECT {column}, COUNT(*) FROM {table} GROUP BY {column}")
        }


def counts() -> dict[str, int]:
    with connect() as conn:
        return {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in TABLES}


def clear_history() -> dict[str, int]:
    """Delete events, incidents, verifications and audit entries. Personnel records are kept."""
    removed = {}
    with _lock, connect() as conn:
        for t in ("events", "incidents", "verifications", "audit_log"):
            removed[t] = conn.execute(f"DELETE FROM {t}").rowcount
    return removed
