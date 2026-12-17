"""AI analysis endpoints: classification, anomaly scoring, model card, retraining."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..config import DATASET_CSV
from ..ml.dataset import read_csv
from ..ml.service import model_service
from ..schemas import ClassifyRequest, ClassifyResponse, PredictionOut, RetrainRequest

router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.get("/model")
def model_card() -> dict:
    model_service.ensure_loaded()
    return {
        "kind": "ml",
        "note": "Metrics are measured on a held-out split of the SYNTHETIC dataset; they do not describe real-world performance.",
        **model_service.metrics,
    }


@router.post("/classify", response_model=ClassifyResponse)
def classify(req: ClassifyRequest) -> ClassifyResponse:
    try:
        preds = model_service.predict(
            [{"id": it.id, "source": it.source, "features": it.features.model_dump(), "credential_failed": it.credential_failed} for it in req.items],
            req.algorithm,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ClassifyResponse(results=[PredictionOut(**p.__dict__) for p in preds])


@router.post("/retrain")
def retrain(req: RetrainRequest) -> dict:
    metrics = model_service.retrain(req.seed, req.samples_per_source)
    return {"kind": "ml", **metrics}


@router.get("/dataset")
def dataset_preview(limit: int = 25) -> dict:
    model_service.ensure_loaded()
    rows = read_csv(DATASET_CSV) if DATASET_CSV.exists() else []
    return {
        "file": "backend/data/synthetic_events.csv",
        "synthetic": True,
        "info": model_service.metrics.get("dataset", {}),
        "columns": list(rows[0].keys()) if rows else [],
        "rows": rows[: max(0, min(limit, 200))],
    }
