"""Synthetic training dataset generator.

Every row is generated from the category-conditioned distributions in
shared/event_profiles.json -- the same distributions the browser simulator uses.
No real sensor data is involved. A small fraction of labels is deliberately
flipped (label_noise) so the task is not trivially separable.
"""
from __future__ import annotations

import csv
import hashlib
from pathlib import Path

import numpy as np

from .features import load_profiles, numeric_features


def _param(profiles: dict, source: str, category: str, feature: str) -> tuple[float, float]:
    overrides = profiles.get("source_overrides", {}).get(source, {})
    for key in (category, "*"):
        if feature in overrides.get(key, {}):
            m, s = overrides[key][feature]
            return float(m), float(s)
    m, s = profiles["profiles"][category][feature]
    return float(m), float(s)


def sample_telemetry(rng: np.random.Generator, source: str, category: str) -> dict[str, float]:
    profiles = load_profiles()
    out: dict[str, float] = {}
    for feat in numeric_features():
        mean, std = _param(profiles, source, category, feat)
        lo, hi = profiles["bounds"][feat]
        value = rng.normal(mean, std) if std > 0 else mean
        out[feat] = float(np.clip(value, lo, hi))
    return out


def generate_rows(samples_per_source: int, seed: int) -> list[dict]:
    profiles = load_profiles()
    rng = np.random.default_rng(seed)
    rows: list[dict] = []
    idx = 0
    for source in profiles["sources"]:
        mix = profiles["training_mix"][source]
        cats = list(mix.keys())
        probs = np.asarray([mix[c] for c in cats], dtype=float)
        probs = probs / probs.sum()
        for _ in range(samples_per_source):
            true_cat = str(rng.choice(cats, p=probs))
            telemetry = sample_telemetry(rng, source, true_cat)
            credential_failed = int(source == "credential" and true_cat == "credential_failure")
            label = true_cat
            noisy = False
            if rng.random() < profiles.get("label_noise", 0.0):
                alternatives = [c for c in profiles["source_categories"][source] if c != true_cat]
                label = str(rng.choice(alternatives))
                noisy = True
            idx += 1
            rows.append(
                {
                    "sample_id": f"SYN-{idx:05d}",
                    "source": source,
                    **{k: round(v, 5) for k, v in telemetry.items()},
                    "credential_failed": credential_failed,
                    "generating_category": true_cat,
                    "label": label,
                    "label_noise_applied": int(noisy),
                }
            )
    order = rng.permutation(len(rows))
    return [rows[i] for i in order]


def write_csv(rows: list[dict], path: Path) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    fields = list(rows[0].keys())
    with open(path, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_csv(path: Path) -> list[dict]:
    with open(path, newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    nums = set(numeric_features()) | {"credential_failed", "label_noise_applied"}
    for r in rows:
        for k in nums:
            r[k] = float(r[k])
    return rows
