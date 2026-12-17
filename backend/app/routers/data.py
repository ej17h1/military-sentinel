"""Persistence, reporting and export endpoints (SQLite)."""
from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from .. import db
from ..schemas import SyncBatch

router = APIRouter(prefix="/api", tags=["data"])

EXPORT_ORDER = {
    "events": "ts",
    "incidents": "created_ts",
    "personnel": "id",
    "verifications": "ts",
    "audit_log": "ts",
}


@router.post("/sync")
def sync(batch: SyncBatch) -> dict:
    written = {
        "events": db.upsert("events", [e.model_dump() for e in batch.events]),
        "incidents": db.upsert("incidents", [i.model_dump() for i in batch.incidents]),
        "personnel": db.upsert("personnel", [p.model_dump() for p in batch.personnel]),
        "verifications": db.upsert("verifications", [v.model_dump() for v in batch.verifications]),
        "audit_log": db.upsert("audit_log", [a.model_dump() for a in batch.audit]),
    }
    return {"written": written, "totals": db.counts()}


@router.get("/reports/summary")
def summary() -> dict:
    total_events = db.scalar("SELECT COUNT(*) FROM events") or 0
    classified = db.scalar("SELECT COUNT(*) FROM events WHERE predicted IS NOT NULL AND truth IS NOT NULL") or 0
    agree = db.scalar("SELECT COUNT(*) FROM events WHERE predicted IS NOT NULL AND predicted = truth") or 0
    mtta = db.scalar(
        "SELECT AVG(json_extract(value, '$.ts') - created_ts) FROM incidents, json_each(incidents.history) "
        "WHERE json_extract(value, '$.action') = 'acknowledge'"
    )
    return {
        "source": "sqlite",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "totals": db.counts(),
        "events_by_source": db.group_count("events", "source"),
        "events_by_predicted_category": db.group_count("events", "predicted"),
        "events_by_truth_category": db.group_count("events", "truth"),
        "events_by_engine": db.group_count("events", "engine"),
        "incidents_by_status": db.group_count("incidents", "status"),
        "incidents_by_severity": db.group_count("incidents", "severity"),
        "verifications_by_result": db.group_count("verifications", "result"),
        "verifications_by_reason": db.group_count("verifications", "reason"),
        "ml_live_agreement": {
            "classified_with_truth": classified,
            "agreeing": agree,
            "rate": round(agree / classified, 4) if classified else None,
            "note": "Agreement between model predictions and the simulator's synthetic ground truth.",
        },
        "mean_time_to_acknowledge_ms": round(mtta) if mtta is not None else None,
        "total_events": total_events,
    }


@router.get("/export/{table}")
def export(table: Literal["events", "incidents", "personnel", "verifications", "audit_log"],
           format: Literal["csv", "json"] = "json") -> Response:
    rows = db.fetch_all(table, order_by=EXPORT_ORDER[table])
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    filename = f"sentinel_{table}_{stamp}.{format}"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'}
    if format == "json":
        body = json.dumps({"synthetic": True, "table": table, "rows": rows}, ensure_ascii=False, indent=1)
        return Response(body, media_type="application/json", headers=headers)
    buf = io.StringIO()
    if rows:
        writer = csv.DictWriter(buf, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        for r in rows:
            writer.writerow({k: json.dumps(v, ensure_ascii=False) if isinstance(v, (dict, list)) else v for k, v in r.items()})
    return Response(buf.getvalue(), media_type="text/csv", headers=headers)


@router.post("/admin/reset-history")
def reset_history() -> dict:
    return {"removed": db.clear_history(), "totals": db.counts()}


@router.get("/records/{table}")
def records(table: Literal["events", "incidents", "personnel", "verifications", "audit_log"], limit: int = 200) -> dict:
    if limit < 1 or limit > 5000:
        raise HTTPException(status_code=422, detail="limit must be between 1 and 5000")
    order = EXPORT_ORDER[table] + (" DESC" if table != "personnel" else "")
    return {"table": table, "rows": db.fetch_all(table, order_by=order, limit=limit)}
