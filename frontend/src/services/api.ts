// HTTP client for the optional FastAPI backend (backend/). Every call has a
// timeout; callers treat any failure as "backend offline" and fall back to the
// in-browser model and localStorage.

import type { Source, Telemetry } from '../types'

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

/**
 * Static hosting (for example Netlify) has no FastAPI backend. A build with
 * VITE_BACKEND=none never calls the API, so the browser console stays free of
 * failed requests, and the app runs on the in-browser model from the start.
 */
export const STATIC_DEPLOY: boolean = (import.meta.env.VITE_BACKEND as string | undefined) === 'none'

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 4000): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    })
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
    const type = res.headers.get('content-type') ?? ''
    if (!type.includes('application/json')) throw new Error('not a JSON API response')
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

export interface HealthResponse {
  status: string
  version: string
  database: { engine: string; path: string; records: Record<string, number> }
  model: { loaded: boolean; version: string; algorithms: string[]; anomaly: string }
  synthetic_data_only: boolean
}

export interface ClassifyResult {
  id: string
  category: string
  confidence: number
  probabilities: Record<string, number>
  anomaly_score: number
  is_anomaly: boolean
  engine: string
  model_version: string
}

export interface ModelReport {
  accuracy: number
  macro_f1: number
  per_class: Record<string, { precision: number; recall: number; f1: number; support: number }>
  confusion_matrix: { labels: string[]; matrix: number[][] }
}

export interface ModelCard {
  kind: string
  note?: string
  trained_at: string
  feature_names: string[]
  classes: string[]
  dataset: Record<string, unknown> & { total_samples: number; test_samples: number; seed: number; csv_sha256: string }
  evaluation: string
  models: {
    random_forest: { algorithm: string; test: ModelReport; feature_importance: Record<string, number> }
    logistic_regression: { algorithm: string; test: ModelReport }
    isolation_forest: { algorithm: string; test: Record<string, number> }
    gaussian_anomaly: { algorithm: string; threshold: number; test: Record<string, number> }
  }
}

export const api = {
  health: () => request<HealthResponse>('/api/health', {}, 2500),
  classify: (items: { id: string; source: Source; features: Telemetry; credential_failed: boolean }[], algorithm: string) =>
    request<{ results: ClassifyResult[] }>('/api/ai/classify', { method: 'POST', body: JSON.stringify({ items, algorithm }) }, 6000),
  modelCard: () => request<ModelCard>('/api/ai/model'),
  retrain: (seed: number, samplesPerSource: number) =>
    request<ModelCard>('/api/ai/retrain', { method: 'POST', body: JSON.stringify({ seed, samples_per_source: samplesPerSource }) }, 60000),
  dataset: (limit = 25) => request<{ columns: string[]; rows: Record<string, unknown>[]; info: Record<string, unknown> }>(`/api/ai/dataset?limit=${limit}`),
  sync: (batch: unknown) => request<{ written: Record<string, number>; totals: Record<string, number> }>('/api/sync', { method: 'POST', body: JSON.stringify(batch) }, 8000),
  summary: () => request<Record<string, unknown>>('/api/reports/summary'),
  resetHistory: () => request<{ removed: Record<string, number> }>('/api/admin/reset-history', { method: 'POST' }),
  exportUrl: (table: string, format: 'csv' | 'json') => `${API_BASE}/api/export/${table}?format=${format}`,
}
