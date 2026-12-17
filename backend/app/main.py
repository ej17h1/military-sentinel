"""MILITARY SENTINEL backend -- FastAPI application.

Start (from backend/):
    uvicorn app.main:app --reload --port 8000

Serves the API under /api and, when frontend/dist exists, the built web UI at /.
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import db
from .config import APP_VERSION, FRONTEND_DIST
from .ml.service import model_service
from .routers import ai, data


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    model_service.ensure_loaded()
    yield


app = FastAPI(
    title="MILITARY SENTINEL API",
    description="Academic simulation backend. All data is synthetic. Decision support only; no autonomous actions.",
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health", tags=["system"])
def health() -> dict:
    return {
        "status": "ok",
        "version": APP_VERSION,
        "database": {"engine": "sqlite", "path": str(db.db_path().name), "records": db.counts()},
        "model": {
            "loaded": model_service.loaded,
            "version": model_service.model_version(),
            "algorithms": ["random_forest", "logistic_regression"],
            "anomaly": "isolation_forest",
        },
        "synthetic_data_only": True,
    }


app.include_router(ai.router)
app.include_router(data.router)

if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
