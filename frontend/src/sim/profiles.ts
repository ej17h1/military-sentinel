// Typed access to shared/event_profiles.json -- the same spec the Python
// training script uses, so the browser simulation emits telemetry drawn from
// exactly the distributions the classifier was trained on.

import spec from '../../../shared/event_profiles.json'
import type { Category, Source, Telemetry } from '../types'
import { clamp, type Rng } from './rng'

type Pair = [number, number]
type FeatureMap = Partial<Record<keyof Telemetry, Pair>>

interface ProfileSpec {
  version: number
  categories: Category[]
  sources: Source[]
  numeric_features: (keyof Telemetry)[]
  bounds: Record<keyof Telemetry, Pair>
  source_categories: Record<Source, Category[]>
  profiles: Record<Category, Record<keyof Telemetry, Pair>>
  source_overrides: Partial<Record<Source, Record<string, FeatureMap>>>
  label_noise: number
}

export const PROFILE_SPEC = spec as unknown as ProfileSpec
export const NUMERIC_FEATURES = PROFILE_SPEC.numeric_features

function param(source: Source, category: Category, feature: keyof Telemetry): Pair {
  const overrides = PROFILE_SPEC.source_overrides[source] ?? {}
  for (const key of [category, '*']) {
    const hit = overrides[key]?.[feature]
    if (hit) return hit
  }
  return PROFILE_SPEC.profiles[category][feature]
}

export function sampleTelemetry(rng: Rng, source: Source, category: Category): Telemetry {
  const out = {} as Telemetry
  for (const f of NUMERIC_FEATURES) {
    const [mean, std] = param(source, category, f)
    const [lo, hi] = PROFILE_SPEC.bounds[f]
    out[f] = Number(clamp(rng.normal(mean, std), lo, hi).toFixed(4))
  }
  return out
}

export function allowedCategories(source: Source): Category[] {
  return PROFILE_SPEC.source_categories[source]
}

/** Rule-based data-quality score (not ML). */
export function dataQuality(t: Telemetry): number {
  const q = 0.45 * t.sensor_health + 0.25 * (1 - t.dropout_rate) + 0.2 * (1 - t.noise_level) + 0.1 * t.track_continuity
  return Number(clamp(q, 0, 1).toFixed(3))
}
