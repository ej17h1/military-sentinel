"""Feature definitions shared by training, inference and the browser export.

The feature order defined here is the contract between the Python models and the
TypeScript inference code in frontend/src/ai/browserModel.ts. Both read the same
profile spec (shared/event_profiles.json).
"""
from __future__ import annotations

import json
from functools import lru_cache
from typing import Mapping

import numpy as np

from ..config import SHARED_PROFILES


@lru_cache(maxsize=1)
def load_profiles() -> dict:
    with open(SHARED_PROFILES, encoding="utf-8") as fh:
        return json.load(fh)


def sources() -> list[str]:
    return list(load_profiles()["sources"])


def categories() -> list[str]:
    return list(load_profiles()["categories"])


def numeric_features() -> list[str]:
    return list(load_profiles()["numeric_features"])


def feature_names() -> list[str]:
    return [f"src_{s}" for s in sources()] + numeric_features() + ["credential_failed"]


def vectorize(source: str, telemetry: Mapping[str, float], credential_failed: bool | int) -> list[float]:
    """Turn one event into the model's feature vector (fixed order)."""
    srcs = sources()
    if source not in srcs:
        raise ValueError(f"unknown source '{source}'")
    onehot = [1.0 if s == source else 0.0 for s in srcs]
    nums = []
    for name in numeric_features():
        if name not in telemetry:
            raise ValueError(f"missing telemetry feature '{name}'")
        nums.append(float(telemetry[name]))
    return onehot + nums + [1.0 if credential_failed else 0.0]


def matrix(rows: list[list[float]]) -> np.ndarray:
    return np.asarray(rows, dtype=np.float64)
