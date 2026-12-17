"""Model loading and inference for the API.

Real scikit-learn models only: RandomForest (default) or LogisticRegression for
classification, IsolationForest for anomaly scoring. If model files are missing
they are trained on first use from the synthetic dataset.
"""
from __future__ import annotations

import json
import threading
from dataclasses import dataclass

import joblib
import numpy as np

from ..config import DEFAULT_SAMPLES_PER_SOURCE, DEFAULT_SEED, METRICS_JSON, MODELS_DIR
from .features import feature_names, vectorize
from .train import ANOMALY_FEATURES_OFFSET, train

ALGORITHMS = {"random_forest": "random_forest.joblib", "logistic_regression": "logreg.joblib"}


@dataclass
class Prediction:
    id: str
    category: str
    confidence: float
    probabilities: dict[str, float]
    anomaly_score: float
    is_anomaly: bool
    engine: str
    model_version: str


class ModelService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._models: dict = {}
        self._iforest = None
        self.metrics: dict = {}

    @property
    def loaded(self) -> bool:
        return bool(self._models) and self._iforest is not None

    def ensure_loaded(self) -> None:
        with self._lock:
            if self.loaded:
                return
            missing = [f for f in [*ALGORITHMS.values(), "iforest.joblib", "metrics.json"] if not (MODELS_DIR / f).exists()]
            if missing:
                # Train without overwriting the committed browser export.
                train(DEFAULT_SEED, DEFAULT_SAMPLES_PER_SOURCE, export_browser=False)
            self._load()

    def _load(self) -> None:
        self._models = {name: joblib.load(MODELS_DIR / fname) for name, fname in ALGORITHMS.items()}
        self._iforest = joblib.load(MODELS_DIR / "iforest.joblib")
        with open(METRICS_JSON, encoding="utf-8") as fh:
            self.metrics = json.load(fh)

    def retrain(self, seed: int, samples_per_source: int) -> dict:
        with self._lock:
            train(seed, samples_per_source, export_browser=False)
            self._load()
            return self.metrics

    def model_version(self) -> str:
        return self.metrics.get("trained_at", "untrained")

    def predict(self, items: list[dict], algorithm: str = "random_forest") -> list[Prediction]:
        self.ensure_loaded()
        if algorithm not in self._models:
            raise ValueError(f"unknown algorithm '{algorithm}'")
        if not items:
            return []
        X = np.asarray(
            [vectorize(it["source"], it["features"], it.get("credential_failed", False)) for it in items],
            dtype=np.float64,
        )
        model = self._models[algorithm]
        proba = model.predict_proba(X)
        classes = [str(c) for c in model.classes_]
        X_anom = X[:, ANOMALY_FEATURES_OFFSET:]
        anomaly_scores = -self._iforest.score_samples(X_anom)
        anomaly_flags = self._iforest.predict(X_anom) == -1
        version = self.model_version()
        out: list[Prediction] = []
        for i, it in enumerate(items):
            k = int(np.argmax(proba[i]))
            out.append(
                Prediction(
                    id=it["id"],
                    category=classes[k],
                    confidence=round(float(proba[i][k]), 4),
                    probabilities={c: round(float(p), 4) for c, p in zip(classes, proba[i])},
                    anomaly_score=round(float(anomaly_scores[i]), 4),
                    is_anomaly=bool(anomaly_flags[i]),
                    engine=f"backend:{algorithm}",
                    model_version=version,
                )
            )
        return out

    def feature_names(self) -> list[str]:
        return feature_names()


model_service = ModelService()
