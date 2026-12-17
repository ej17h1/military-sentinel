// The serialisable simulation state shared by every module, plus its factory.

import type {
  ActivityEntry,
  BackendStatus,
  CameraDevice,
  Category,
  Checkpoint,
  Environment,
  FusionCluster,
  GroundSensor,
  Incident,
  InferenceMode,
  Lang,
  Personnel,
  RadarState,
  ScenarioId,
  Severity,
  SimEvent,
  Source,
  Stats,
  TimelineBucket,
  Verification,
} from '../types'
import { CATEGORIES, SEVERITIES, SOURCES } from '../types'
import { seedPersonnel } from './identity'
import { createRng } from './rng'
import { CAMERA_SPECS, CHECKPOINT_SPECS, GROUND_SENSOR_SPECS, RADAR_SITE, sectorOf } from './world'

export const STATE_VERSION = 3

export const LIMITS = {
  events: 1200,
  verifications: 600,
  clusters: 250,
  incidents: 400,
  activity: 400,
  timeline: 80,
  sweepLog: 60,
  dirty: 4000,
}

export const TIMELINE_BUCKET_MS = 15_000

export interface DirtySets {
  events: string[]
  incidents: string[]
  personnel: string[]
  verifications: string[]
  audit: string[]
}

export interface SimData {
  version: number
  seed: number
  rngState: number
  running: boolean
  speed: number
  scenarioId: ScenarioId
  scenarioStartedAt: number
  scriptCycle: number
  scriptCursor: number
  simTime: number
  sessionStartedAt: number
  tickCount: number
  seq: Record<string, number>
  environment: Environment
  radar: RadarState
  radarDropoutUntil: number
  cameras: CameraDevice[]
  sensors: GroundSensor[]
  checkpoints: Checkpoint[]
  personnel: Personnel[]
  verifications: Verification[]
  events: SimEvent[]
  clusters: FusionCluster[]
  incidents: Incident[]
  activity: ActivityEntry[]
  timeline: TimelineBucket[]
  stats: Stats
  faultCleared: string[]
  dirty: DirtySets
  settings: { inference: InferenceMode; backendAlgorithm: 'random_forest' | 'logistic_regression'; operator: string; lang: Lang }
  backend: { status: BackendStatus; lastCheck: number; modelVersion?: string }
}

const zeroRecord = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>

export function emptyStats(): Stats {
  return {
    eventsTotal: 0,
    bySource: zeroRecord<Source>(SOURCES),
    byTruth: zeroRecord<Category>(CATEGORIES),
    byPredicted: zeroRecord<Category>(CATEGORIES),
    byEngine: {},
    confusion: CATEGORIES.map(() => CATEGORIES.map(() => 0)),
    anomalies: 0,
    confidenceHist: Array.from({ length: 10 }, () => 0),
    verifications: { granted: 0, denied: 0, error: 0, byReason: {} },
    incidents: {
      created: 0,
      acknowledged: 0,
      investigated: 0,
      closed: 0,
      ackTimeSum: 0,
      ackCount: 0,
      resolveTimeSum: 0,
      resolveCount: 0,
      bySeverity: zeroRecord<Severity>(SEVERITIES),
      byCategory: zeroRecord<Category>(CATEGORIES),
    },
    fusion: { links: 0, sameObject: 0, differentObject: 0, unverifiable: 0 },
    availability: {},
  }
}

export function initialEnvironment(): Environment {
  return { windMps: 4, rainMmh: 0, visibilityKm: 9, temperatureC: 21, humidityPct: 38, weatherIndex: 0.1 }
}

export function initialRadar(): RadarState {
  return {
    id: RADAR_SITE.id,
    x: RADAR_SITE.x,
    y: RADAR_SITE.y,
    range: RADAR_SITE.range,
    periodS: RADAR_SITE.periodS,
    enabled: true,
    health: 0.98,
    status: 'online',
    sweepCount: 0,
    contacts: [],
    sweepLog: [],
  }
}

export function initialCameras(): CameraDevice[] {
  return CAMERA_SPECS.map((c) => ({ ...c, health: 0.97, status: 'online', activity: null, lastEventAt: null }))
}

export function initialSensors(now: number): GroundSensor[] {
  return GROUND_SENSOR_SPECS.map((s, i) => ({
    ...s,
    sector: sectorOf(s),
    health: 0.96,
    battery: 92 - i * 3.5,
    status: 'online',
    reading:
      s.type === 'environmental'
        ? { temperatureC: 21, humidityPct: 38, windMps: 4, rainMmh: 0, visibilityKm: 9 }
        : s.type === 'motion'
          ? { motionIndex: 3 }
          : { vibrationMg: 2 },
    history: [],
    lastUpdate: now,
    lastEventAt: null,
  }))
}

export function initialCheckpoints(): Checkpoint[] {
  return CHECKPOINT_SPECS.map((c) => ({ ...c, readerHealth: 0.97 }))
}

export function createInitialState(seed = 20261217, now = Date.now()): SimData {
  const rng = createRng(seed)
  const personnel = seedPersonnel(rng, now)
  return {
    version: STATE_VERSION,
    seed,
    rngState: rng.getState(),
    running: false,
    speed: 1,
    scenarioId: 'normal_ops',
    scenarioStartedAt: now,
    scriptCycle: 0,
    scriptCursor: 0,
    simTime: now,
    sessionStartedAt: now,
    tickCount: 0,
    seq: {},
    environment: initialEnvironment(),
    radar: initialRadar(),
    radarDropoutUntil: 0,
    cameras: initialCameras(),
    sensors: initialSensors(now),
    checkpoints: initialCheckpoints(),
    personnel,
    verifications: [],
    events: [],
    clusters: [],
    incidents: [],
    activity: [],
    timeline: [],
    stats: emptyStats(),
    faultCleared: [],
    dirty: { events: [], incidents: [], personnel: personnel.map((p) => p.id), verifications: [], audit: [] },
    settings: { inference: 'auto', backendAlgorithm: 'random_forest', operator: 'OPERATOR-01', lang: 'en' },
    backend: { status: 'unknown', lastCheck: 0 },
  }
}

export function nextId(s: SimData, prefix: string, width = 4): string {
  const n = (s.seq[prefix] ?? 0) + 1
  s.seq[prefix] = n
  return `${prefix}-${String(n).padStart(width, '0')}`
}

export function markDirty(s: SimData, kind: keyof DirtySets, id: string): void {
  const list = s.dirty[kind]
  if (list[list.length - 1] !== id) list.push(id)
  if (list.length > LIMITS.dirty) list.splice(0, list.length - LIMITS.dirty)
}

export function logActivity(s: SimData, kind: ActivityEntry['kind'], key: string, params?: ActivityEntry['params']): void {
  const entry: ActivityEntry = { id: nextId(s, 'ACT', 6), ts: s.simTime, kind, key, params }
  s.activity.unshift(entry)
  if (s.activity.length > LIMITS.activity) s.activity.length = LIMITS.activity
  markDirty(s, 'audit', entry.id)
}

export function timelineBucket(s: SimData, ts: number): TimelineBucket {
  const t = Math.floor(ts / TIMELINE_BUCKET_MS) * TIMELINE_BUCKET_MS
  let b = s.timeline[s.timeline.length - 1]
  if (!b || b.t < t) {
    // fill gaps so the chart has a continuous axis
    let next = b ? b.t + TIMELINE_BUCKET_MS : t
    if (t - next > TIMELINE_BUCKET_MS * LIMITS.timeline) next = t - TIMELINE_BUCKET_MS * (LIMITS.timeline - 1)
    while (next <= t) {
      b = { t: next, radar: 0, camera: 0, ground: 0, credential: 0, incidents: 0 }
      s.timeline.push(b)
      next += TIMELINE_BUCKET_MS
    }
    if (s.timeline.length > LIMITS.timeline) s.timeline.splice(0, s.timeline.length - LIMITS.timeline)
    return b
  }
  return s.timeline.find((x) => x.t === t) ?? b
}
