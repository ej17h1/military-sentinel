"""Filesystem locations and runtime settings for the MILITARY SENTINEL backend."""
from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent

SHARED_PROFILES = PROJECT_DIR / "shared" / "event_profiles.json"
DATA_DIR = BACKEND_DIR / "data"
MODELS_DIR = BACKEND_DIR / "models"
DATASET_CSV = DATA_DIR / "synthetic_events.csv"
METRICS_JSON = MODELS_DIR / "metrics.json"
BROWSER_MODEL_JSON = PROJECT_DIR / "frontend" / "src" / "ai" / "browser_model.json"
FRONTEND_DIST = PROJECT_DIR / "frontend" / "dist"

DB_PATH = Path(os.environ.get("SENTINEL_DB", str(DATA_DIR / "sentinel.db")))

DEFAULT_SEED = 20261217
DEFAULT_SAMPLES_PER_SOURCE = 1500
APP_VERSION = "1.0.0"
