"""API and model tests. Run from backend/:  pytest -q"""
from __future__ import annotations

import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import db
from app.config import BROWSER_MODEL_JSON
from app.ml.dataset import generate_rows
from app.ml.features import feature_names


@pytest.fixture()
def client(tmp_path):
    db.set_db_path(tmp_path / "test.db")
    from app.main import app

    with TestClient(app) as c:
        yield c


TELEMETRY_UNKNOWN = {
    "signal_strength": 0.45, "noise_level": 0.3, "duration_s": 40, "speed_mps": 4, "size_m": 1.5,
    "track_continuity": 0.55, "sensor_health": 0.93, "dropout_rate": 0.05, "weather_index": 0.3,
    "perimeter_proximity": 0.8,
}
TELEMETRY_FAULT = {
    "signal_strength": 0.1, "noise_level": 0.8, "duration_s": 120, "speed_mps": 0, "size_m": 0,
    "track_continuity": 0.1, "sensor_health": 0.25, "dropout_rate": 0.7, "weather_index": 0.3,
    "perimeter_proximity": 0.4,
}


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["model"]["loaded"] is True
    assert body["synthetic_data_only"] is True


def test_classify_returns_probabilities(client):
    r = client.post("/api/ai/classify", json={"items": [
        {"id": "E1", "source": "radar", "features": TELEMETRY_UNKNOWN},
        {"id": "E2", "source": "ground", "features": TELEMETRY_FAULT},
    ]})
    assert r.status_code == 200
    res = {x["id"]: x for x in r.json()["results"]}
    assert res["E1"]["category"] == "unknown"
    assert res["E2"]["category"] == "malfunction"
    for x in res.values():
        assert abs(sum(x["probabilities"].values()) - 1) < 1e-3
        assert x["engine"] == "backend:random_forest"


def test_classify_rejects_out_of_range(client):
    bad = dict(TELEMETRY_UNKNOWN, signal_strength=4)
    r = client.post("/api/ai/classify", json={"items": [{"id": "E1", "source": "radar", "features": bad}]})
    assert r.status_code == 422


def test_model_card_metrics_are_measured(client):
    card = client.get("/api/ai/model").json()
    rf = card["models"]["random_forest"]["test"]
    assert 0.5 < rf["accuracy"] <= 1.0
    cm = rf["confusion_matrix"]["matrix"]
    # accuracy must equal the trace of the confusion matrix / total
    total = sum(sum(row) for row in cm)
    assert abs(rf["accuracy"] - np.trace(np.asarray(cm)) / total) < 1e-3
    assert total == card["dataset"]["test_samples"]


def test_sync_and_reports_roundtrip(client):
    batch = {
        "events": [{"id": "EVT-1", "ts": 1000, "source": "radar", "truth": "unknown", "predicted": "unknown", "confidence": 0.9}],
        "incidents": [{"id": "INC-1", "created_ts": 1000, "updated_ts": 2000, "status": "acknowledged", "severity": "high",
                       "history": [{"ts": 1500, "action": "acknowledge", "actor": "OP-1"}]}],
        "personnel": [{"id": "OFF-1025", "name": "Officer Demo", "service": "officer", "department": "Engineering",
                       "credential_ref": "SID-0001", "status": "active", "zones": ["CP-GA"]}],
        "verifications": [{"id": "VER-1", "ts": 1200, "checkpoint_id": "CP-GA", "presented_ref": "SID-0001",
                           "personnel_id": "OFF-1025", "result": "granted", "reason": "ok", "initiated_by": "operator"}],
    }
    assert client.post("/api/sync", json=batch).status_code == 200
    # idempotent re-send
    out = client.post("/api/sync", json=batch).json()
    assert out["totals"]["events"] == 1
    s = client.get("/api/reports/summary").json()
    assert s["ml_live_agreement"]["rate"] == 1.0
    assert s["mean_time_to_acknowledge_ms"] == 500
    csv_text = client.get("/api/export/events?format=csv").text
    assert csv_text.splitlines()[0].startswith("id,")
    assert client.post("/api/admin/reset-history").json()["totals"]["events"] == 0
    assert client.get("/api/records/personnel").json()["rows"][0]["id"] == "OFF-1025"


def test_sync_accepts_fractional_browser_timestamps(client):
    """Browser sim clocks advance in fractional ms; the API stores whole ms instead of rejecting the batch."""
    batch = {
        "events": [{"id": "EVT-FRAC", "ts": 1765962000123.6, "source": "radar"}],
        "verifications": [{
            "id": "VER-FRAC", "ts": 1765962000200.4, "checkpoint_id": "CP-GA", "presented_ref": "SID-0000-0000",
            "personnel_id": None, "result": "denied", "reason": "unknown_credential", "initiated_by": "operator",
        }],
    }
    r = client.post("/api/sync", json=batch)
    assert r.status_code == 200, r.text
    rows = client.get("/api/records/events").json()
    ev = next(x for x in (rows["rows"] if isinstance(rows, dict) else rows) if x["id"] == "EVT-FRAC")
    assert ev["ts"] == 1765962000124


def test_dataset_is_deterministic():
    a = generate_rows(50, seed=7)
    b = generate_rows(50, seed=7)
    assert a == b
    assert {r["source"] for r in a} == {"radar", "camera", "ground", "credential"}


def test_browser_export_matches_sklearn_math():
    """The exported logistic regression must reproduce sklearn's probabilities."""
    model = json.loads(BROWSER_MODEL_JSON.read_text())
    assert model["feature_names"] == feature_names()
    mean, scale = np.asarray(model["scaler"]["mean"]), np.asarray(model["scaler"]["scale"])
    W, b = np.asarray(model["coef"]), np.asarray(model["intercept"])
    for vec in model["parity_vectors"]:
        z = ((np.asarray(vec["x"]) - mean) / scale) @ W.T + b
        p = np.exp(z - z.max())
        p /= p.sum()
        assert np.allclose(p, vec["proba"], atol=1e-4)
