"""Train, evaluate and export the MILITARY SENTINEL event classifiers.

Run:  python -m app.ml.train            (from backend/)

Produces
  data/synthetic_events.csv          synthetic labelled dataset
  models/random_forest.joblib        backend classifier (served by FastAPI)
  models/logreg.joblib               multinomial logistic regression
  models/iforest.joblib              IsolationForest anomaly detector
  models/metrics.json                held-out metrics, measured -- never hand-written
  ../frontend/src/ai/browser_model.json
                                     logistic-regression + Gaussian anomaly parameters
                                     for in-browser inference when the backend is offline
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_recall_fscore_support,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ..config import (
    BROWSER_MODEL_JSON,
    DATASET_CSV,
    DEFAULT_SAMPLES_PER_SOURCE,
    DEFAULT_SEED,
    METRICS_JSON,
    MODELS_DIR,
)
from .dataset import generate_rows, write_csv
from .features import categories, feature_names, numeric_features, vectorize

ANOMALY_FEATURES_OFFSET = 4  # skip the source one-hot columns


def _xy(rows: list[dict]) -> tuple[np.ndarray, np.ndarray, list[str]]:
    X = np.asarray(
        [vectorize(r["source"], r, r["credential_failed"]) for r in rows], dtype=np.float64
    )
    y = np.asarray([r["label"] for r in rows])
    srcs = [r["source"] for r in rows]
    return X, y, srcs


def _classification_report(y_true, y_pred, labels: list[str]) -> dict:
    p, r, f, s = precision_recall_fscore_support(
        y_true, y_pred, labels=labels, zero_division=0, average=None
    )
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "macro_f1": round(float(f1_score(y_true, y_pred, labels=labels, average="macro")), 4),
        "per_class": {
            lab: {
                "precision": round(float(p[i]), 4),
                "recall": round(float(r[i]), 4),
                "f1": round(float(f[i]), 4),
                "support": int(s[i]),
            }
            for i, lab in enumerate(labels)
        },
        "confusion_matrix": {
            "labels": labels,
            "matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
        },
    }


def _logreg() -> LogisticRegression:
    """L2 strength 1.0. scikit-learn >= 1.10 renamed C to alpha (= 1/C)."""
    try:
        return LogisticRegression(max_iter=3000, alpha=1.0)
    except TypeError:
        return LogisticRegression(max_iter=3000, C=1.0)


def _gaussian_scores(X: np.ndarray, mean: np.ndarray, std: np.ndarray) -> np.ndarray:
    z = (X - mean) / std
    return np.mean(z * z, axis=1)


def train(seed: int = DEFAULT_SEED, samples_per_source: int = DEFAULT_SAMPLES_PER_SOURCE,
          export_browser: bool = True, models_dir: Path = MODELS_DIR,
          dataset_csv: Path = DATASET_CSV, browser_json: Path = BROWSER_MODEL_JSON) -> dict:
    rows = generate_rows(samples_per_source, seed)
    sha = write_csv(rows, dataset_csv)
    X, y, srcs = _xy(rows)
    labels = categories()

    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, random_state=seed, stratify=y)

    # --- Classifiers -----------------------------------------------------
    rf = RandomForestClassifier(
        n_estimators=120, max_depth=10, min_samples_leaf=3, random_state=seed, n_jobs=-1
    )
    rf.fit(X_tr, y_tr)
    rf_report = _classification_report(y_te, rf.predict(X_te), labels)

    lr = Pipeline([("scaler", StandardScaler()), ("clf", _logreg())])
    lr.fit(X_tr, y_tr)
    lr_report = _classification_report(y_te, lr.predict(X_te), labels)

    # --- Anomaly detectors (fitted on normal-class training rows only) ----
    normal_tr = X_tr[y_tr == "normal"][:, ANOMALY_FEATURES_OFFSET:]
    is_abnormal_te = (y_te != "normal").astype(int)
    X_te_anom = X_te[:, ANOMALY_FEATURES_OFFSET:]

    iforest = IsolationForest(n_estimators=200, contamination=0.02, random_state=seed)
    iforest.fit(normal_tr)
    if_scores = -iforest.score_samples(X_te_anom)  # higher = more anomalous
    if_flags = (iforest.predict(X_te_anom) == -1).astype(int)
    iforest_report = {
        "auroc_normal_vs_other": round(float(roc_auc_score(is_abnormal_te, if_scores)), 4),
        "flag_rate_on_normal": round(float(if_flags[is_abnormal_te == 0].mean()), 4),
        "flag_rate_on_non_normal": round(float(if_flags[is_abnormal_te == 1].mean()), 4),
    }

    g_mean = normal_tr.mean(axis=0)
    g_std = normal_tr.std(axis=0)
    g_std = np.where(g_std < 1e-6, 1e-6, g_std)
    g_train_scores = _gaussian_scores(normal_tr, g_mean, g_std)
    g_threshold = float(np.percentile(g_train_scores, 99))
    g_te_scores = _gaussian_scores(X_te_anom, g_mean, g_std)
    g_flags = (g_te_scores > g_threshold).astype(int)
    gaussian_report = {
        "auroc_normal_vs_other": round(float(roc_auc_score(is_abnormal_te, g_te_scores)), 4),
        "flag_rate_on_normal": round(float(g_flags[is_abnormal_te == 0].mean()), 4),
        "flag_rate_on_non_normal": round(float(g_flags[is_abnormal_te == 1].mean()), 4),
    }

    trained_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    dataset_info = {
        "seed": seed,
        "samples_per_source": samples_per_source,
        "total_samples": len(rows),
        "train_samples": int(len(y_tr)),
        "test_samples": int(len(y_te)),
        "label_noise_rows": int(sum(r["label_noise_applied"] for r in rows)),
        "class_counts": {c: int((y == c).sum()) for c in labels},
        "source_counts": {s: srcs.count(s) for s in sorted(set(srcs))},
        "csv_sha256": sha,
        "file": "backend/data/synthetic_events.csv",
    }

    metrics = {
        "trained_at": trained_at,
        "feature_names": feature_names(),
        "classes": labels,
        "dataset": dataset_info,
        "evaluation": "Stratified 75/25 hold-out split of the synthetic dataset. Labels include deliberate label noise.",
        "models": {
            "random_forest": {
                "algorithm": "sklearn.ensemble.RandomForestClassifier(n_estimators=120, max_depth=10, min_samples_leaf=3)",
                "test": rf_report,
                "feature_importance": {
                    n: round(float(v), 4) for n, v in zip(feature_names(), rf.feature_importances_)
                },
            },
            "logistic_regression": {
                "algorithm": "sklearn Pipeline(StandardScaler, LogisticRegression(multinomial, L2 strength 1.0))",
                "test": lr_report,
            },
            "isolation_forest": {
                "algorithm": "sklearn.ensemble.IsolationForest(n_estimators=200, contamination=0.02), fitted on normal-class rows",
                "test": iforest_report,
            },
            "gaussian_anomaly": {
                "algorithm": "Diagonal Gaussian on normal-class rows; score = mean squared z-score; threshold = 99th percentile of training scores",
                "threshold": round(g_threshold, 6),
                "test": gaussian_report,
            },
        },
    }

    models_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(rf, models_dir / "random_forest.joblib")
    joblib.dump(lr, models_dir / "logreg.joblib")
    joblib.dump(iforest, models_dir / "iforest.joblib")
    with open(models_dir / "metrics.json", "w", encoding="utf-8") as fh:
        json.dump(metrics, fh, indent=2)

    if export_browser:
        scaler: StandardScaler = lr.named_steps["scaler"]
        clf: LogisticRegression = lr.named_steps["clf"]
        parity_idx = list(range(0, len(X_te), max(1, len(X_te) // 12)))[:12]
        parity = [
            {
                "x": [round(float(v), 6) for v in X_te[i]],
                "proba": [round(float(p), 6) for p in lr.predict_proba(X_te[i : i + 1])[0]],
                "gaussian_score": round(float(_gaussian_scores(X_te_anom[i : i + 1], g_mean, g_std)[0]), 6),
            }
            for i in parity_idx
        ]
        browser = {
            "model": "logistic_regression",
            "description": "Multinomial logistic regression trained with scikit-learn on the synthetic dataset; parameters exported for in-browser inference.",
            "trained_at": trained_at,
            "feature_names": feature_names(),
            "classes": [str(c) for c in clf.classes_],
            "scaler": {
                "mean": [round(float(v), 8) for v in scaler.mean_],
                "scale": [round(float(v), 8) for v in scaler.scale_],
            },
            "coef": [[round(float(v), 8) for v in row] for row in clf.coef_],
            "intercept": [round(float(v), 8) for v in clf.intercept_],
            "metrics": lr_report,
            "anomaly": {
                "model": "diagonal_gaussian",
                "feature_offset": ANOMALY_FEATURES_OFFSET,
                "features": numeric_features() + ["credential_failed"],
                "mean": [round(float(v), 8) for v in g_mean],
                "std": [round(float(v), 8) for v in g_std],
                "threshold": round(g_threshold, 6),
                "metrics": gaussian_report,
            },
            "dataset": dataset_info,
            "parity_vectors": parity,
        }
        browser_json.parent.mkdir(parents=True, exist_ok=True)
        with open(browser_json, "w", encoding="utf-8") as fh:
            json.dump(browser, fh, indent=1)

    return metrics


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=DEFAULT_SEED)
    ap.add_argument("--samples-per-source", type=int, default=DEFAULT_SAMPLES_PER_SOURCE)
    ap.add_argument("--no-browser-export", action="store_true")
    args = ap.parse_args()
    m = train(args.seed, args.samples_per_source, export_browser=not args.no_browser_export)
    for name in ("random_forest", "logistic_regression"):
        t = m["models"][name]["test"]
        print(f"{name:22s} accuracy={t['accuracy']:.4f} macro_f1={t['macro_f1']:.4f}")
    for name in ("isolation_forest", "gaussian_anomaly"):
        t = m["models"][name]["test"]
        print(f"{name:22s} auroc={t['auroc_normal_vs_other']:.4f} fpr={t['flag_rate_on_normal']:.4f} tpr={t['flag_rate_on_non_normal']:.4f}")
    print(f"dataset sha256={m['dataset']['csv_sha256'][:16]}... rows={m['dataset']['total_samples']}")


if __name__ == "__main__":
    main()
