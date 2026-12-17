// Incident management. Severity assignment and escalation are RULE-BASED
// (documented below) and only open incidents for a human operator. The system
// takes no autonomous action: every state change after creation is an
// explicit operator decision recorded in the incident history.

import type { FusionCluster, Incident, IncidentAction, ResolutionCode, Severity, SimEvent } from '../types'
import { SEVERITIES } from '../types'
import { LIMITS, logActivity, markDirty, nextId, timelineBucket, type SimData } from './state'

export const SEVERITY_RANK: Record<Severity, number> = { info: 0, low: 1, medium: 2, high: 3, critical: 4 }

/**
 * Rule table:
 *  normal              -> info (low if the anomaly detector flags it)
 *  environmental       -> low; medium if weather index > 0.85
 *  malfunction         -> medium; high if the reporting device is offline
 *  credential_failure  -> medium; high when a revoked credential was presented
 *  unknown             -> medium; high near the fence with confidence > 0.6;
 *                         critical when its correlation group spans >= 3 sources
 */
export function severityFor(s: SimData, ev: SimEvent, cluster?: FusionCluster): Severity {
  const a = ev.analysis
  if (!a) return 'info'
  switch (a.category) {
    case 'normal':
      return a.isAnomaly ? 'low' : 'info'
    case 'environmental':
      return ev.telemetry.weather_index > 0.85 ? 'medium' : 'low'
    case 'malfunction': {
      const dev =
        s.cameras.find((c) => c.id === ev.sensorId) ??
        s.sensors.find((g) => g.id === ev.sensorId) ??
        (s.radar.id === ev.sensorId ? s.radar : undefined)
      return dev && dev.health < 0.3 ? 'high' : 'medium'
    }
    case 'credential_failure': {
      const v = s.verifications.find((x) => x.id === ev.verificationId)
      return v?.reason === 'revoked' ? 'high' : 'medium'
    }
    case 'unknown': {
      if (cluster && cluster.fusedCategory === 'unknown' && cluster.sources.filter((x) => x !== 'credential').length >= 3) return 'critical'
      return ev.telemetry.perimeter_proximity > 0.7 && a.confidence > 0.6 ? 'high' : 'medium'
    }
  }
}

function findMergeTarget(s: SimData, ev: SimEvent): Incident | undefined {
  const cat = ev.analysis!.category
  return s.incidents.find((inc) => {
    if (inc.status === 'closed' || inc.category !== cat) return false
    if (ev.clusterId && inc.clusterId === ev.clusterId) return true
    if (cat === 'malfunction' && inc.sensorId === ev.sensorId) return true
    if (cat === 'credential_failure' && inc.sensorId === ev.sensorId && ev.ts - inc.updatedAt < 120_000) return true
    return false
  })
}

/** Apply escalation rules to a fused event. Returns the incident touched, if any. */
export function escalate(s: SimData, ev: SimEvent, cluster?: FusionCluster): Incident | null {
  const sev = severityFor(s, ev, cluster)
  ev.severity = sev
  if (SEVERITY_RANK[sev] < SEVERITY_RANK.medium) {
    ev.status = 'logged'
    return null
  }
  ev.status = 'escalated'
  const target = findMergeTarget(s, ev)
  if (target) {
    target.eventIds.push(ev.id)
    target.updatedAt = ev.ts
    target.newEvidence = true
    if (!target.clusterId && ev.clusterId) target.clusterId = ev.clusterId
    if (SEVERITY_RANK[sev] > SEVERITY_RANK[target.severity]) {
      target.history.push({ ts: ev.ts, action: 'escalate', actor: 'RULES', detail: `${target.severity}→${sev}` })
      target.severity = sev
    }
    target.history.push({ ts: ev.ts, action: 'evidence', actor: 'SYSTEM', detail: ev.id })
    ev.incidentId = target.id
    markDirty(s, 'incidents', target.id)
    return target
  }
  const inc: Incident = {
    id: nextId(s, 'INC', 4),
    createdAt: ev.ts,
    updatedAt: ev.ts,
    category: ev.analysis!.category,
    severity: sev,
    status: 'new',
    source: cluster && cluster.sources.length > 1 ? 'fusion' : ev.source,
    sensorId: ev.sensorId,
    sector: ev.sector,
    clusterId: ev.clusterId,
    eventIds: [ev.id],
    notes: [],
    history: [{ ts: ev.ts, action: 'create', actor: 'RULES', detail: ev.id }],
    newEvidence: false,
  }
  s.incidents.unshift(inc)
  trimIncidents(s)
  ev.incidentId = inc.id
  s.stats.incidents.created++
  s.stats.incidents.bySeverity[sev]++
  s.stats.incidents.byCategory[inc.category]++
  timelineBucket(s, ev.ts).incidents++
  markDirty(s, 'incidents', inc.id)
  logActivity(s, 'incident', 'act.incidentCreated', { id: inc.id, severity: sev, category: inc.category })
  return inc
}

function trimIncidents(s: SimData) {
  if (s.incidents.length <= LIMITS.incidents) return
  // drop the oldest closed incidents first
  for (let i = s.incidents.length - 1; i >= 0 && s.incidents.length > LIMITS.incidents; i--) {
    if (s.incidents[i].status === 'closed') s.incidents.splice(i, 1)
  }
  if (s.incidents.length > LIMITS.incidents) s.incidents.length = LIMITS.incidents
}

// ----------------------------------------------------- operator actions ----

export type OperatorAction =
  | { type: 'review' }
  | { type: 'acknowledge' }
  | { type: 'investigate' }
  | { type: 'close'; resolution: ResolutionCode }
  | { type: 'note'; text: string }

export const ALLOWED: Record<Exclude<OperatorAction['type'], 'note' | 'review'>, Incident['status'][]> = {
  acknowledge: ['new'],
  investigate: ['acknowledged'],
  close: ['acknowledged', 'investigated'],
}

export function canApply(inc: Incident, action: OperatorAction['type']): boolean {
  if (action === 'note' || action === 'review') return true
  return ALLOWED[action].includes(inc.status)
}

export function applyOperatorAction(s: SimData, incidentId: string, action: OperatorAction): string | null {
  const inc = s.incidents.find((i) => i.id === incidentId)
  if (!inc) return 'err.incidentNotFound'
  if (!canApply(inc, action.type)) return 'err.actionNotAllowed'
  const actor = s.settings.operator || 'OPERATOR'
  const now = s.simTime
  const push = (a: IncidentAction, detail?: string) => inc.history.push({ ts: now, action: a, actor, detail })
  switch (action.type) {
    case 'review':
      inc.reviewedAt = now
      inc.newEvidence = false
      push('review')
      break
    case 'acknowledge':
      inc.status = 'acknowledged'
      inc.acknowledgedAt = now
      s.stats.incidents.acknowledged++
      s.stats.incidents.ackTimeSum += now - inc.createdAt
      s.stats.incidents.ackCount++
      push('acknowledge')
      break
    case 'investigate':
      inc.status = 'investigated'
      inc.investigatedAt = now
      s.stats.incidents.investigated++
      push('investigate')
      break
    case 'close':
      inc.status = 'closed'
      inc.closedAt = now
      inc.resolution = action.resolution
      s.stats.incidents.closed++
      s.stats.incidents.resolveTimeSum += now - inc.createdAt
      s.stats.incidents.resolveCount++
      push('close', action.resolution)
      break
    case 'note': {
      const text = action.text.trim().slice(0, 1000)
      if (!text) return 'err.emptyNote'
      inc.notes.push({ id: nextId(s, 'NOTE', 5), ts: now, author: actor, text })
      push('note')
      break
    }
  }
  inc.updatedAt = now
  markDirty(s, 'incidents', inc.id)
  logActivity(s, 'operator', `act.incident.${action.type}`, { id: inc.id, operator: actor })
  return null
}

export function activeAlerts(incidents: Incident[]): Incident[] {
  return incidents.filter((i) => i.status === 'new')
}

export function maxSeverity(list: Incident[]): Severity {
  let best: Severity = 'info'
  for (const i of list) if (SEVERITY_RANK[i.severity] > SEVERITY_RANK[best]) best = i.severity
  return best
}

export { SEVERITIES }
