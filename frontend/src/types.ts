// Domain types shared by the simulation engine, AI layer, store and UI.
// Everything described here is SYNTHETIC simulation data.

export type Source = 'radar' | 'camera' | 'ground' | 'credential'
export const SOURCES: Source[] = ['radar', 'camera', 'ground', 'credential']

export type Category = 'normal' | 'unknown' | 'environmental' | 'malfunction' | 'credential_failure'
export const CATEGORIES: Category[] = ['normal', 'unknown', 'environmental', 'malfunction', 'credential_failure']

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical'
export const SEVERITIES: Severity[] = ['info', 'low', 'medium', 'high', 'critical']

export type ScenarioId =
  | 'normal_ops'
  | 'unknown_event'
  | 'environmental'
  | 'sensor_malfunction'
  | 'multiple_events'
  | 'credential_test'

export type SectorId = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'INT'

export interface Telemetry {
  signal_strength: number
  noise_level: number
  duration_s: number
  speed_mps: number
  size_m: number
  track_continuity: number
  sensor_health: number
  dropout_rate: number
  weather_index: number
  perimeter_proximity: number
}

export type EventSubtype =
  | 'radar_unknown_moving'
  | 'radar_vehicle_like'
  | 'radar_env_interference'
  | 'radar_fault'
  | 'cam_person'
  | 'cam_vehicle'
  | 'cam_environmental'
  | 'cam_unknown'
  | 'cam_signal_fault'
  | 'gs_motion'
  | 'gs_vibration'
  | 'gs_environmental'
  | 'gs_fault'
  | 'cred_granted'
  | 'cred_denied'
  | 'cred_read_error'

/** Pipeline stage of an event inside the central event-processing system. */
export type EventStatus = 'received' | 'analyzing' | 'classified' | 'fused' | 'escalated' | 'logged'

export type Engine = 'backend:random_forest' | 'backend:logistic_regression' | 'browser:logistic_regression'

export interface Analysis {
  category: Category
  confidence: number
  probabilities: Record<Category, number>
  anomalyScore: number
  isAnomaly: boolean
  anomalyModel: 'isolation_forest' | 'diagonal_gaussian'
  engine: Engine
  modelVersion: string
  at: number
}

export type EventOrigin = 'scenario' | 'script' | 'operator'

export interface SimEvent {
  id: string
  ts: number
  source: Source
  subtype: EventSubtype
  sensorId: string
  sector: SectorId
  x: number
  y: number
  telemetry: Telemetry
  credentialFailed: boolean
  /** Synthetic ground truth: the category the generator drew this event from. */
  truth: Category
  scenario: ScenarioId
  origin: EventOrigin
  /** Set only when the simulator itself generated several observations from one synthetic object. */
  syntheticObjectId?: string
  verificationId?: string
  /** Rule-based data-quality score 0..1 */
  quality: number
  status: EventStatus
  analysis?: Analysis
  clusterId?: string
  association?: number
  incidentId?: string
  severity?: Severity
}

export type DeviceStatus = 'online' | 'degraded' | 'offline' | 'standby'

export interface Point {
  x: number
  y: number
}

export interface CameraActivity {
  eventId: string
  kind: EventSubtype
  startedAt: number
  until: number
  seed: number
  objects: number
}

export interface CameraDevice {
  id: string
  name: string
  x: number
  y: number
  heading: number
  fov: number
  range: number
  health: number
  status: DeviceStatus
  activity: CameraActivity | null
  lastEventAt: number | null
}

export type GroundSensorType = 'motion' | 'vibration' | 'environmental'

export interface GroundReading {
  motionIndex?: number
  vibrationMg?: number
  temperatureC?: number
  humidityPct?: number
  windMps?: number
  rainMmh?: number
  visibilityKm?: number
}

export interface GroundSensor {
  id: string
  name: string
  type: GroundSensorType
  x: number
  y: number
  sector: SectorId
  health: number
  battery: number
  status: DeviceStatus
  reading: GroundReading
  history: number[]
  lastUpdate: number
  lastEventAt: number | null
}

export interface RadarContact {
  id: string
  eventId: string
  kind: EventSubtype
  x: number
  y: number
  vx: number
  vy: number
  size: number
  spawnedAt: number
  expiresAt: number
  syntheticObjectId?: string
}

export interface SweepLogEntry {
  n: number
  ts: number
  contacts: number
}

export interface RadarState {
  id: string
  x: number
  y: number
  range: number
  periodS: number
  enabled: boolean
  health: number
  status: DeviceStatus
  sweepCount: number
  contacts: RadarContact[]
  sweepLog: SweepLogEntry[]
}

export interface Environment {
  windMps: number
  rainMmh: number
  visibilityKm: number
  temperatureC: number
  humidityPct: number
  weatherIndex: number
}

export type ServiceBranch = 'officer' | 'enlisted'
export type CredentialStatus = 'active' | 'expired' | 'revoked' | 'suspended'

export interface Personnel {
  id: string
  name: string
  service: ServiceBranch
  department: string
  credentialRef: string
  fingerprint: string
  status: CredentialStatus
  issuedAt: number
  expiresAt: number
  revokedAt?: number
  revokeReason?: string
  zones: string[]
  updatedAt: number
}

export interface Checkpoint {
  id: string
  name: string
  x: number
  y: number
  readerHealth: number
}

export type VerificationResult = 'granted' | 'denied' | 'error'
export type VerificationReason =
  | 'ok'
  | 'expired'
  | 'revoked'
  | 'suspended'
  | 'unknown_credential'
  | 'zone_not_authorized'
  | 'reader_fault'

export interface Verification {
  id: string
  ts: number
  checkpointId: string
  presentedRef: string
  personnelId: string | null
  result: VerificationResult
  reason: VerificationReason
  initiatedBy: 'operator' | 'simulation'
  eventId?: string
}

export type AssociationLevel = 'probable' | 'possible' | 'weak' | 'origin'
export type TruthLink = 'same_object' | 'different_object' | 'unverifiable'

export interface ClusterMember {
  eventId: string
  source: Source
  sensorId: string
  ts: number
  association: number
  level: AssociationLevel
  truthLink: TruthLink
}

export interface FusionCluster {
  id: string
  createdAt: number
  updatedAt: number
  status: 'open' | 'closed'
  members: ClusterMember[]
  centroid: Point
  sector: SectorId
  sources: Source[]
  votes: Record<Category, number>
  fusedCategory: Category
  fusedConfidence: number
  credentialCoLocated: boolean
}

export type IncidentStatus = 'new' | 'acknowledged' | 'investigated' | 'closed'
export type IncidentAction = 'create' | 'evidence' | 'review' | 'acknowledge' | 'investigate' | 'close' | 'note' | 'escalate'
export type ResolutionCode = 'false_alarm' | 'environmental' | 'maintenance' | 'authorized_activity' | 'credential_handled' | 'other'

export interface IncidentNote {
  id: string
  ts: number
  author: string
  text: string
}

export interface IncidentHistoryEntry {
  ts: number
  action: IncidentAction
  actor: string
  detail?: string
}

export interface Incident {
  id: string
  createdAt: number
  updatedAt: number
  category: Category
  severity: Severity
  status: IncidentStatus
  source: Source | 'fusion'
  sensorId: string
  sector: SectorId
  clusterId?: string
  eventIds: string[]
  notes: IncidentNote[]
  history: IncidentHistoryEntry[]
  resolution?: ResolutionCode
  reviewedAt?: number
  acknowledgedAt?: number
  investigatedAt?: number
  closedAt?: number
  newEvidence: boolean
}

export interface ActivityEntry {
  id: string
  ts: number
  kind: 'system' | 'scenario' | 'operator' | 'ai' | 'incident' | 'identity' | 'sensor'
  key: string
  params?: Record<string, string | number>
}

export interface TimelineBucket {
  t: number
  radar: number
  camera: number
  ground: number
  credential: number
  incidents: number
}

export interface Stats {
  eventsTotal: number
  bySource: Record<Source, number>
  byTruth: Record<Category, number>
  byPredicted: Record<Category, number>
  byEngine: Record<string, number>
  confusion: number[][]
  anomalies: number
  confidenceHist: number[]
  verifications: { granted: number; denied: number; error: number; byReason: Record<string, number> }
  incidents: {
    created: number
    acknowledged: number
    investigated: number
    closed: number
    ackTimeSum: number
    ackCount: number
    resolveTimeSum: number
    resolveCount: number
    bySeverity: Record<Severity, number>
    byCategory: Record<Category, number>
  }
  fusion: { links: number; sameObject: number; differentObject: number; unverifiable: number }
  availability: Record<string, { up: number; total: number }>
}

export type InferenceMode = 'auto' | 'browser' | 'backend'
export type BackendStatus = 'unknown' | 'online' | 'offline'
export type Lang = 'en' | 'ar'
