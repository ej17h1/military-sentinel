// Connects the browser simulation to the FastAPI backend when it is running:
//  * health polling (online/offline detection)
//  * ML inference: events in 'analyzing' are classified by scikit-learn
//    (RandomForest / LogisticRegression + IsolationForest) on the server
//  * write-through persistence of events, incidents, credentials,
//    verifications and the audit log into SQLite (idempotent upserts)
// If the backend is unreachable, events are classified in the browser instead.

import { usesBackendInference } from '../sim/engine'
import type { DirtySets, SimData } from '../sim/state'
import { useSim } from '../store/useSim'
import type { Analysis, Category, Engine } from '../types'
import { CATEGORIES } from '../types'
import { api, STATIC_DEPLOY } from './api'

let inferenceInFlight = false
let syncInFlight = false

async function checkHealth() {
  try {
    const h = await api.health()
    useSim.getState().setBackend(h.status === 'ok' && h.model.loaded ? 'online' : 'offline', h.model.version)
  } catch {
    useSim.getState().setBackend('offline')
  }
}

async function runInference() {
  if (inferenceInFlight) return
  const s = useSim.getState()
  const waiting = s.events.slice(0, 400).filter((e) => e.status === 'analyzing')
  if (!waiting.length) return
  if (!usesBackendInference(s)) {
    s.fallbackToBrowser(waiting.map((e) => e.id))
    return
  }
  const batch = waiting.slice(-200)
  inferenceInFlight = true
  try {
    const { results } = await api.classify(
      batch.map((e) => ({ id: e.id, source: e.source, features: e.telemetry, credential_failed: e.credentialFailed })),
      s.settings.backendAlgorithm,
    )
    const at = useSim.getState().simTime
    useSim.getState().applyBackendResults(
      results.map((r) => {
        const probabilities = Object.fromEntries(CATEGORIES.map((c) => [c, r.probabilities[c] ?? 0])) as Record<Category, number>
        const analysis: Analysis = {
          category: r.category as Category,
          confidence: r.confidence,
          probabilities,
          anomalyScore: r.anomaly_score,
          isAnomaly: r.is_anomaly,
          anomalyModel: 'isolation_forest',
          engine: r.engine as Engine,
          modelVersion: r.model_version,
          at,
        }
        return { id: r.id, analysis }
      }),
    )
  } catch {
    useSim.getState().setBackend('offline')
    useSim.getState().fallbackToBrowser(batch.map((e) => e.id))
  } finally {
    inferenceInFlight = false
  }
}

function buildBatch(s: SimData) {
  const take = (ids: string[]) => [...new Set(ids)].slice(-500)
  const sent: DirtySets = {
    events: take(s.dirty.events),
    incidents: take(s.dirty.incidents),
    personnel: take(s.dirty.personnel),
    verifications: take(s.dirty.verifications),
    audit: take(s.dirty.audit),
  }
  const evMap = new Map(s.events.map((e) => [e.id, e]))
  const incMap = new Map(s.incidents.map((i) => [i.id, i]))
  const pMap = new Map(s.personnel.map((p) => [p.id, p]))
  const vMap = new Map(s.verifications.map((v) => [v.id, v]))
  const aMap = new Map(s.activity.map((a) => [a.id, a]))
  const batch = {
    events: sent.events
      .map((id) => evMap.get(id))
      .filter((e) => e && e.status !== 'received' && e.status !== 'analyzing')
      .map((e) => ({
        id: e!.id,
        ts: Math.round(e!.ts),
        source: e!.source,
        subtype: e!.subtype,
        sensor_id: e!.sensorId,
        scenario: e!.scenario,
        truth: e!.truth,
        x: e!.x,
        y: e!.y,
        features: e!.telemetry,
        predicted: e!.analysis?.category ?? null,
        confidence: e!.analysis?.confidence ?? null,
        engine: e!.analysis?.engine ?? null,
        anomaly_score: e!.analysis?.anomalyScore ?? null,
        is_anomaly: e!.analysis?.isAnomaly ?? null,
        quality: e!.quality,
        cluster_id: e!.clusterId ?? null,
        status: e!.status,
      })),
    incidents: sent.incidents
      .map((id) => incMap.get(id))
      .filter(Boolean)
      .map((i) => ({
        id: i!.id,
        created_ts: Math.round(i!.createdAt),
        updated_ts: Math.round(i!.updatedAt),
        title: `${i!.category} / ${i!.sensorId}`,
        category: i!.category,
        severity: i!.severity,
        status: i!.status,
        source: i!.source,
        cluster_id: i!.clusterId ?? null,
        event_ids: i!.eventIds,
        notes: i!.notes,
        history: i!.history,
        resolution: i!.resolution ?? null,
      })),
    personnel: sent.personnel
      .map((id) => pMap.get(id))
      .filter(Boolean)
      .map((p) => ({
        id: p!.id,
        name: p!.name,
        service: p!.service,
        department: p!.department,
        credential_ref: p!.credentialRef,
        fingerprint: p!.fingerprint,
        status: p!.status,
        issued_ts: Math.round(p!.issuedAt),
        expires_ts: Math.round(p!.expiresAt),
        revoked_ts: p!.revokedAt ? Math.round(p!.revokedAt) : null,
        revoke_reason: p!.revokeReason ?? null,
        zones: p!.zones,
        updated_ts: Math.round(p!.updatedAt),
      })),
    verifications: sent.verifications
      .map((id) => vMap.get(id))
      .filter(Boolean)
      .map((v) => ({
        id: v!.id,
        ts: Math.round(v!.ts),
        checkpoint_id: v!.checkpointId,
        presented_ref: v!.presentedRef,
        personnel_id: v!.personnelId,
        result: v!.result,
        reason: v!.reason,
        initiated_by: v!.initiatedBy,
      })),
    audit: sent.audit
      .map((id) => aMap.get(id))
      .filter(Boolean)
      .map((a) => ({ id: a!.id, ts: Math.round(a!.ts), actor: s.settings.operator, action: a!.key, target: null, detail: a!.params ? JSON.stringify(a!.params) : null })),
  }
  // events still being processed stay dirty until they settle
  const settled = new Set(batch.events.map((e) => e.id))
  sent.events = sent.events.filter((id) => settled.has(id) || !evMap.has(id))
  return { batch, sent }
}

async function runSync() {
  if (syncInFlight) return
  const s = useSim.getState()
  if (s.backend.status !== 'online') return
  const total = Object.values(s.dirty).reduce((a, l) => a + l.length, 0)
  if (!total) return
  syncInFlight = true
  try {
    const { batch, sent } = buildBatch(s)
    await api.sync(batch)
    useSim.getState().clearDirty(sent)
  } catch {
    /* keep dirty ids; retried on next cycle */
  } finally {
    syncInFlight = false
  }
}

export function startBackendBridge(): () => void {
  if (STATIC_DEPLOY) {
    useSim.getState().setBackend('offline')
    return () => {}
  }
  void checkHealth()
  const h = setInterval(checkHealth, 8000)
  const i = setInterval(runInference, 400)
  const y = setInterval(runSync, 2500)
  return () => {
    clearInterval(h)
    clearInterval(i)
    clearInterval(y)
  }
}

export { checkHealth }
