// In-browser inference with the scikit-learn model exported by
// backend/app/ml/train.py. This is a genuine trained model (multinomial
// logistic regression + diagonal-Gaussian anomaly detector); only the
// parameters were exported, the arithmetic below reproduces sklearn's
// predict_proba exactly (verified by browserModel.test.ts parity vectors).

import model from './browser_model.json'
import type { Analysis, Category, Source, Telemetry } from '../types'
import { CATEGORIES, SOURCES } from '../types'
import { NUMERIC_FEATURES } from '../sim/profiles'

interface Report {
  accuracy: number
  macro_f1: number
  per_class: Record<string, { precision: number; recall: number; f1: number; support: number }>
  confusion_matrix: { labels: string[]; matrix: number[][] }
}

export interface BrowserModelSpec {
  model: string
  description: string
  trained_at: string
  feature_names: string[]
  classes: Category[]
  scaler: { mean: number[]; scale: number[] }
  coef: number[][]
  intercept: number[]
  metrics: Report
  anomaly: {
    model: string
    feature_offset: number
    features: string[]
    mean: number[]
    std: number[]
    threshold: number
    metrics: { auroc_normal_vs_other: number; flag_rate_on_normal: number; flag_rate_on_non_normal: number }
  }
  dataset: {
    seed: number
    samples_per_source: number
    total_samples: number
    train_samples: number
    test_samples: number
    label_noise_rows: number
    class_counts: Record<string, number>
    source_counts: Record<string, number>
    csv_sha256: string
    file: string
  }
  parity_vectors: { x: number[]; proba: number[]; gaussian_score: number }[]
}

export const BROWSER_MODEL = model as unknown as BrowserModelSpec

export function featureVector(source: Source, t: Telemetry, credentialFailed: boolean): number[] {
  return [...SOURCES.map((s) => (s === source ? 1 : 0)), ...NUMERIC_FEATURES.map((f) => t[f]), credentialFailed ? 1 : 0]
}

export function predictProba(x: number[]): number[] {
  const { mean, scale } = BROWSER_MODEL.scaler
  const z = BROWSER_MODEL.coef.map((row, k) => {
    let acc = BROWSER_MODEL.intercept[k]
    for (let i = 0; i < row.length; i++) acc += row[i] * ((x[i] - mean[i]) / scale[i])
    return acc
  })
  const m = Math.max(...z)
  const e = z.map((v) => Math.exp(v - m))
  const s = e.reduce((a, b) => a + b, 0)
  return e.map((v) => v / s)
}

export function gaussianScore(x: number[]): number {
  const a = BROWSER_MODEL.anomaly
  const xs = x.slice(a.feature_offset)
  let acc = 0
  for (let i = 0; i < xs.length; i++) {
    const z = (xs[i] - a.mean[i]) / a.std[i]
    acc += z * z
  }
  return acc / xs.length
}

export function classifyInBrowser(source: Source, t: Telemetry, credentialFailed: boolean, at: number): Analysis {
  const x = featureVector(source, t, credentialFailed)
  const p = predictProba(x)
  const probabilities = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>
  BROWSER_MODEL.classes.forEach((c, i) => (probabilities[c] = Number(p[i].toFixed(4))))
  let best = 0
  for (let i = 1; i < p.length; i++) if (p[i] > p[best]) best = i
  const score = gaussianScore(x)
  return {
    category: BROWSER_MODEL.classes[best],
    confidence: Number(p[best].toFixed(4)),
    probabilities,
    anomalyScore: Number(score.toFixed(3)),
    isAnomaly: score > BROWSER_MODEL.anomaly.threshold,
    anomalyModel: 'diagonal_gaussian',
    engine: 'browser:logistic_regression',
    modelVersion: BROWSER_MODEL.trained_at,
    at,
  }
}
