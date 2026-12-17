// Client-side report export (works without the backend). The backend offers
// the same tables from SQLite at /api/export/{table} when it is running.

import { BROWSER_MODEL } from '../ai/browserModel'
import { SCENARIOS } from '../sim/scenarios'
import type { SimData } from '../sim/state'
import { CATEGORIES } from '../types'

export type ExportTable = 'events' | 'incidents' | 'verifications' | 'personnel' | 'activity'

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n')
}

const iso = (ts: number | undefined) => (ts ? new Date(ts).toISOString() : '')

export function tableRows(s: SimData, table: ExportTable): Record<string, unknown>[] {
  switch (table) {
    case 'events':
      return s.events.map((e) => ({
        id: e.id,
        timestamp: iso(e.ts),
        source: e.source,
        subtype: e.subtype,
        sensor_id: e.sensorId,
        sector: e.sector,
        x_m: e.x,
        y_m: e.y,
        scenario: e.scenario,
        origin: e.origin,
        synthetic_truth: e.truth,
        data_quality: e.quality,
        status: e.status,
        predicted_category: e.analysis?.category ?? '',
        confidence: e.analysis?.confidence ?? '',
        anomaly_score: e.analysis?.anomalyScore ?? '',
        is_anomaly: e.analysis?.isAnomaly ?? '',
        engine: e.analysis?.engine ?? '',
        fusion_group: e.clusterId ?? '',
        association_score: e.association ?? '',
        incident_id: e.incidentId ?? '',
        severity: e.severity ?? '',
        ...Object.fromEntries(Object.entries(e.telemetry).map(([k, v]) => [`f_${k}`, v])),
      }))
    case 'incidents':
      return s.incidents.map((i) => ({
        id: i.id,
        created: iso(i.createdAt),
        updated: iso(i.updatedAt),
        category: i.category,
        severity: i.severity,
        status: i.status,
        source: i.source,
        sensor_id: i.sensorId,
        sector: i.sector,
        fusion_group: i.clusterId ?? '',
        evidence_events: i.eventIds.length,
        acknowledged: iso(i.acknowledgedAt),
        investigated: iso(i.investigatedAt),
        closed: iso(i.closedAt),
        resolution: i.resolution ?? '',
        notes: i.notes.map((n) => `[${n.author}] ${n.text}`).join(' | '),
      }))
    case 'verifications':
      return s.verifications.map((v) => ({
        id: v.id,
        timestamp: iso(v.ts),
        checkpoint: v.checkpointId,
        presented_ref: v.presentedRef,
        personnel_id: v.personnelId ?? '',
        result: v.result,
        reason: v.reason,
        initiated_by: v.initiatedBy,
        event_id: v.eventId ?? '',
      }))
    case 'personnel':
      return s.personnel.map((p) => ({
        id: p.id,
        name: p.name,
        service: p.service,
        department: p.department,
        credential_ref: p.credentialRef,
        status: p.status,
        issued: iso(p.issuedAt),
        expires: iso(p.expiresAt),
        revoked: iso(p.revokedAt),
        zones: p.zones.join(' '),
      }))
    case 'activity':
      return s.activity.map((a) => ({ id: a.id, timestamp: iso(a.ts), kind: a.kind, key: a.key, params: a.params ?? '' }))
  }
}

export function buildReport(s: SimData) {
  const analyzed = Object.values(s.stats.byPredicted).reduce((a, b) => a + b, 0)
  const agree = s.stats.confusion.reduce((a, row, i) => a + row[i], 0)
  const perClass = Object.fromEntries(
    CATEGORIES.map((c, i) => {
      const tp = s.stats.confusion[i][i]
      const predicted = s.stats.confusion.reduce((a, row) => a + row[i], 0)
      const actual = s.stats.confusion[i].reduce((a, b) => a + b, 0)
      return [c, { precision: predicted ? tp / predicted : null, recall: actual ? tp / actual : null, support: actual }]
    }),
  )
  const inc = s.stats.incidents
  return {
    report: 'MILITARY SENTINEL simulation report',
    notice: 'All data in this report is synthetic simulation data generated for an academic prototype.',
    generated_at: new Date().toISOString(),
    simulation: {
      scenario: s.scenarioId,
      scenario_rates_per_min: SCENARIOS[s.scenarioId].rates,
      seed: s.seed,
      sim_time: new Date(s.simTime).toISOString(),
      session_started: new Date(s.sessionStartedAt).toISOString(),
      speed: s.speed,
    },
    events: {
      total_generated: s.stats.eventsTotal,
      retained_in_view: s.events.length,
      by_source: s.stats.bySource,
      by_synthetic_truth: s.stats.byTruth,
      by_predicted_category: s.stats.byPredicted,
    },
    ai: {
      kind: 'Machine-learning predictions scored against synthetic ground truth',
      analyzed,
      live_agreement_with_synthetic_truth: analyzed ? agree / analyzed : null,
      per_class: perClass,
      confusion_matrix: { labels: CATEGORIES, rows_truth_cols_predicted: s.stats.confusion },
      anomalies_flagged: s.stats.anomalies,
      by_engine: s.stats.byEngine,
      browser_model_offline_test: { accuracy: BROWSER_MODEL.metrics.accuracy, macro_f1: BROWSER_MODEL.metrics.macro_f1, trained_at: BROWSER_MODEL.trained_at },
    },
    fusion: { kind: 'Rule-based spatiotemporal correlation', ...s.stats.fusion, groups_retained: s.clusters.length },
    credentials: {
      kind: 'Simulated credential verification (no radio transmission, no tracking)',
      registered: s.personnel.length,
      by_status: s.personnel.reduce<Record<string, number>>((a, p) => ((a[p.status] = (a[p.status] ?? 0) + 1), a), {}),
      verifications: s.stats.verifications,
    },
    incidents: {
      kind: 'Rule-based escalation; all state changes by a human operator',
      created: inc.created,
      acknowledged: inc.acknowledged,
      investigated: inc.investigated,
      closed: inc.closed,
      mean_time_to_acknowledge_s: inc.ackCount ? inc.ackTimeSum / inc.ackCount / 1000 : null,
      mean_time_to_resolve_s: inc.resolveCount ? inc.resolveTimeSum / inc.resolveCount / 1000 : null,
      by_severity: inc.bySeverity,
      by_category: inc.byCategory,
    },
    sensor_availability: Object.fromEntries(
      Object.entries(s.stats.availability).map(([id, a]) => [id, { uptime: a.total ? a.up / a.total : null, observed_s: Math.round(a.total) }]),
    ),
  }
}

export function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}
