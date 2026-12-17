// Rule-based summaries and system-condition monitors computed from the live
// simulation state. These are deterministic rules, not machine learning.

import { SCENARIOS } from '../sim/scenarios'
import type { SimData } from '../sim/state'
import type { Category } from '../types'
import { CATEGORIES } from '../types'

export interface Monitor {
  id: string
  ok: boolean
  key: string
  params?: Record<string, string | number>
}

export function windowStats(s: SimData, windowMs: number) {
  const since = s.simTime - windowMs
  const recent = s.events.filter((e) => e.ts >= since)
  const byCat = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>
  let analyzed = 0
  let agree = 0
  let anomalies = 0
  let confSum = 0
  for (const e of recent) {
    if (!e.analysis) continue
    analyzed++
    byCat[e.analysis.category]++
    confSum += e.analysis.confidence
    if (e.analysis.category === e.truth) agree++
    if (e.analysis.isAnomaly) anomalies++
  }
  let top: Category = 'normal'
  for (const c of CATEGORIES) if (byCat[c] > byCat[top]) top = c
  const nonNormal = analyzed - byCat.normal
  return { recent, analyzed, agree, anomalies, byCat, top, nonNormal, meanConf: analyzed ? confSum / analyzed : 0 }
}

export function systemMonitors(s: SimData): Monitor[] {
  const devices = [...s.cameras.map((c) => c.status), ...s.sensors.map((g) => g.status), s.radar.enabled ? s.radar.status : 'online']
  const up = devices.filter((d) => d !== 'offline').length / devices.length
  const sc = SCENARIOS[s.scenarioId]
  const expectedPerMin = Object.values(sc.rates).reduce((a, b) => a + b, 0)
  const lastMin = s.events.filter((e) => e.ts >= s.simTime - 60_000 && e.origin !== 'operator').length
  const elapsed = (s.simTime - s.scenarioStartedAt) / 1000
  const backlog = s.events.slice(0, 400).filter((e) => e.status === 'analyzing' || e.status === 'received').length
  const unacked = s.incidents.filter((i) => i.status === 'new').length
  const w = windowStats(s, 120_000)
  const anomalyRate = w.analyzed ? w.anomalies / w.analyzed : 0
  const out: Monitor[] = [
    { id: 'availability', ok: up >= 0.8, key: up >= 0.8 ? 'mon.availabilityOk' : 'mon.availabilityLow', params: { pct: (up * 100).toFixed(0) } },
    {
      id: 'rate',
      ok: !(elapsed > 60 && s.running && (lastMin > expectedPerMin * 2.2 || lastMin < expectedPerMin * 0.25)),
      key: elapsed <= 60 || !s.running ? 'mon.rateWarmup' : lastMin > expectedPerMin * 2.2 ? 'mon.rateSpike' : lastMin < expectedPerMin * 0.25 ? 'mon.rateLow' : 'mon.rateOk',
      params: { n: lastMin, expected: expectedPerMin },
    },
    { id: 'alerts', ok: unacked <= 5, key: unacked <= 5 ? 'mon.alertsOk' : 'mon.alertsHigh', params: { n: unacked } },
    { id: 'backlog', ok: backlog <= 40, key: backlog <= 40 ? 'mon.backlogOk' : 'mon.backlogHigh', params: { n: backlog } },
    { id: 'anomaly', ok: anomalyRate <= 0.35, key: anomalyRate <= 0.35 ? 'mon.anomalyOk' : 'mon.anomalyHigh', params: { pct: (anomalyRate * 100).toFixed(0) } },
    {
      id: 'backend',
      ok: !(s.settings.inference === 'backend' && s.backend.status !== 'online'),
      key: s.backend.status === 'online' ? 'mon.backendOk' : s.settings.inference === 'backend' ? 'mon.backendFallback' : 'mon.backendBrowser',
    },
  ]
  return out
}
