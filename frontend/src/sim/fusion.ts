// MULTI-SENSOR DATA FUSION ENGINE (rule-based, deterministic).
//
// Independent classified events are grouped into "correlation groups" by
// spatiotemporal proximity. A group says only that observations occurred close
// in time and space. It never asserts that they describe the same object or
// person. The only same-object claim the UI may show comes from the simulator's
// own ground truth (syntheticObjectId), and it is labelled as synthetic.
// Credential verifications can sit in a group but are never identity-linked.

import type { AssociationLevel, Category, FusionCluster, SimEvent, TruthLink } from '../types'
import { CATEGORIES } from '../types'
import { LIMITS, nextId, type SimData } from './state'
import { distance, sectorOf } from './world'

export const FUSION_PARAMS = {
  maxDistanceM: 220,
  maxGapMs: 90_000,
  distanceScaleM: 180,
  timeScaleMs: 60_000,
  minScore: 0.2,
  closeAfterMs: 120_000,
}

export function associationScore(d: number, dtMs: number): number {
  if (d > FUSION_PARAMS.maxDistanceM || dtMs > FUSION_PARAMS.maxGapMs) return 0
  return Math.exp(-d / FUSION_PARAMS.distanceScaleM) * Math.exp(-dtMs / FUSION_PARAMS.timeScaleMs)
}

export function associationLevel(score: number): AssociationLevel {
  if (score >= 0.6) return 'probable'
  if (score >= 0.35) return 'possible'
  return 'weak'
}

/**
 * Attribute gate on top of the spatiotemporal score:
 *  - device-fault observations only correlate with faults of the same device
 *  - credential verifications correlate by co-location only (0.8) and are never identity-linked
 *  - matching AI categories correlate fully; differing ones are down-weighted
 */
export function compatibility(ev: SimEvent, c: FusionCluster): number {
  const a = ev.analysis?.category ?? 'normal'
  const b = c.fusedCategory
  if (a === 'malfunction' || b === 'malfunction') {
    return a === b && c.members.some((m) => m.sensorId === ev.sensorId) ? 1 : 0
  }
  if (ev.source === 'credential' || c.sources.every((x) => x === 'credential')) return 0.8
  if (a === b) return 1
  if (a === 'credential_failure' || b === 'credential_failure') return 0.8
  if ((a === 'unknown' && b === 'environmental') || (a === 'environmental' && b === 'unknown')) return 0.6
  return 0.5
}

function truthLink(ev: SimEvent, cluster: FusionCluster, events: Map<string, SimEvent>): TruthLink {
  if (ev.source === 'credential' || !ev.syntheticObjectId) return 'unverifiable'
  const objectIds = cluster.members
    .map((m) => events.get(m.eventId)?.syntheticObjectId)
    .filter((x): x is string => Boolean(x))
  if (!objectIds.length) return 'unverifiable'
  return objectIds.includes(ev.syntheticObjectId) ? 'same_object' : 'different_object'
}

function recompute(cluster: FusionCluster, events: Map<string, SimEvent>) {
  const votes = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>
  let sx = 0
  let sy = 0
  let n = 0
  for (const m of cluster.members) {
    const ev = events.get(m.eventId)
    if (!ev?.analysis) continue
    const w = ev.analysis.confidence * ev.quality * (m.level === 'origin' ? 1 : m.association)
    votes[ev.analysis.category] += w
    sx += ev.x
    sy += ev.y
    n++
  }
  const total = Object.values(votes).reduce((a, b) => a + b, 0) || 1
  let best: Category = 'normal'
  for (const c of CATEGORIES) if (votes[c] > votes[best]) best = c
  cluster.votes = votes
  cluster.fusedCategory = best
  cluster.fusedConfidence = Number((votes[best] / total).toFixed(3))
  if (n) cluster.centroid = { x: Math.round(sx / n), y: Math.round(sy / n) }
  cluster.sector = sectorOf(cluster.centroid)
  cluster.sources = [...new Set(cluster.members.map((m) => m.source))]
  cluster.credentialCoLocated = cluster.sources.includes('credential') && cluster.sources.length > 1
}

/** Fuse one classified event into the situational picture. Returns the cluster it joined or created. */
export function fuseEvent(s: SimData, ev: SimEvent, eventIndex: Map<string, SimEvent>): FusionCluster {
  let best: FusionCluster | null = null
  let bestScore = 0
  for (const c of s.clusters) {
    if (c.status !== 'open') continue
    const score = associationScore(distance(ev, c.centroid), Math.abs(ev.ts - c.updatedAt)) * compatibility(ev, c)
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }
  if (best && bestScore >= FUSION_PARAMS.minScore) {
    const link = truthLink(ev, best, eventIndex)
    best.members.push({
      eventId: ev.id,
      source: ev.source,
      sensorId: ev.sensorId,
      ts: ev.ts,
      association: Number(bestScore.toFixed(3)),
      level: associationLevel(bestScore),
      truthLink: link,
    })
    best.updatedAt = Math.max(best.updatedAt, ev.ts)
    ev.clusterId = best.id
    ev.association = Number(bestScore.toFixed(3))
    recompute(best, eventIndex)
    s.stats.fusion.links++
    if (link === 'same_object') s.stats.fusion.sameObject++
    else if (link === 'different_object') s.stats.fusion.differentObject++
    else s.stats.fusion.unverifiable++
    return best
  }
  const cluster: FusionCluster = {
    id: nextId(s, 'FUS', 4),
    createdAt: ev.ts,
    updatedAt: ev.ts,
    status: 'open',
    members: [
      { eventId: ev.id, source: ev.source, sensorId: ev.sensorId, ts: ev.ts, association: 1, level: 'origin', truthLink: 'unverifiable' },
    ],
    centroid: { x: ev.x, y: ev.y },
    sector: ev.sector,
    sources: [ev.source],
    votes: Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>,
    fusedCategory: ev.analysis?.category ?? 'normal',
    fusedConfidence: ev.analysis?.confidence ?? 0,
    credentialCoLocated: false,
  }
  ev.clusterId = cluster.id
  ev.association = 1
  recompute(cluster, eventIndex)
  s.clusters.unshift(cluster)
  if (s.clusters.length > LIMITS.clusters) s.clusters.length = LIMITS.clusters
  return cluster
}

export function closeStaleClusters(s: SimData): void {
  for (const c of s.clusters) {
    if (c.status === 'open' && s.simTime - c.updatedAt > FUSION_PARAMS.closeAfterMs) c.status = 'closed'
  }
}
