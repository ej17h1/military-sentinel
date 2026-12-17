// Scenario definitions. A scenario changes the real simulation inputs: event
// rates per source, the ground-truth category mix, where unknown activity
// concentrates, weather targets, device fault targets, credential test mix,
// and a scripted storyline that repeats every `cycleS` simulated seconds.

import type { Category, EventSubtype, ScenarioId, SectorId, Source } from '../types'

export interface ScriptStep {
  at: number
  kind: 'radar' | 'camera' | 'ground' | 'credential' | 'fault' | 'radar_dropout'
  category?: Category
  sensorId?: string
  object?: string
  subtype?: EventSubtype
  x?: number
  y?: number
  vx?: number
  vy?: number
  checkpointId?: string
  personnelId?: string | 'UNREGISTERED'
  health?: number
  durationS?: number
}

export interface CredentialMix {
  valid: number
  expired: number
  revoked: number
  suspended: number
  unknown: number
  zone: number
}

export interface EnvironmentTarget {
  windMps: number
  rainMmh: number
  visibilityKm: number
  temperatureC: number
  humidityPct: number
}

export interface ScenarioDef {
  id: ScenarioId
  /** Events per simulated minute. */
  rates: Record<Source, number>
  mix: Record<Exclude<Source, 'credential'>, Partial<Record<Category, number>>>
  credentialMix: CredentialMix
  hotSectors: SectorId[]
  hotBias: number
  environment: EnvironmentTarget
  /** Device health targets (device id -> 0..1). Devices not listed trend to nominal. */
  faults: Record<string, number>
  readerFaults: Record<string, number>
  script: ScriptStep[]
  cycleS: number
}

const calm: EnvironmentTarget = { windMps: 4, rainMmh: 0, visibilityKm: 9, temperatureC: 21, humidityPct: 38 }
const routineMix = { normal: 0.86, unknown: 0.05, environmental: 0.06, malfunction: 0.03 }
const routineCred: CredentialMix = { valid: 0.92, expired: 0.03, revoked: 0.01, suspended: 0.01, unknown: 0.02, zone: 0.01 }

export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {
  normal_ops: {
    id: 'normal_ops',
    rates: { radar: 3, camera: 4, ground: 3, credential: 4 },
    mix: { radar: routineMix, camera: routineMix, ground: routineMix },
    credentialMix: routineCred,
    hotSectors: [],
    hotBias: 0,
    environment: calm,
    faults: {},
    readerFaults: {},
    script: [
      { at: 10, kind: 'credential', checkpointId: 'CP-GA', personnelId: 'ENL-2048' },
      { at: 25, kind: 'camera', sensorId: 'CAM-01', category: 'normal', subtype: 'cam_vehicle' },
      { at: 40, kind: 'radar', category: 'normal', x: 0, y: 760, vx: 0, vy: -9 },
    ],
    cycleS: 120,
  },
  unknown_event: {
    id: 'unknown_event',
    rates: { radar: 5, camera: 5, ground: 5, credential: 3 },
    mix: {
      radar: { normal: 0.5, unknown: 0.4, environmental: 0.07, malfunction: 0.03 },
      camera: { normal: 0.55, unknown: 0.35, environmental: 0.07, malfunction: 0.03 },
      ground: { normal: 0.5, unknown: 0.4, environmental: 0.07, malfunction: 0.03 },
    },
    credentialMix: routineCred,
    hotSectors: ['N', 'NE'],
    hotBias: 0.75,
    environment: { ...calm, windMps: 5, visibilityKm: 7 },
    faults: {},
    readerFaults: {},
    // One synthetic object approaches the north fence near Gate Alpha.
    // The simulator knows these observations share one synthetic object (verified link).
    // The credential tap at Gate Alpha is an UNRELATED routine verification:
    // fusion shows it side by side but never links identity.
    script: [
      { at: 6, kind: 'radar', category: 'unknown', object: 'A', x: 150, y: 470, vx: -0.8, vy: -3.4 },
      { at: 24, kind: 'ground', category: 'unknown', object: 'A', sensorId: 'GS-N2' },
      { at: 31, kind: 'credential', checkpointId: 'CP-GA', personnelId: 'OFF-1025' },
      { at: 36, kind: 'camera', category: 'unknown', object: 'A', sensorId: 'CAM-01', x: 120, y: 372 },
      { at: 70, kind: 'radar', category: 'unknown', x: 520, y: 520, vx: -2.2, vy: -1.8 },
    ],
    cycleS: 150,
  },
  environmental: {
    id: 'environmental',
    rates: { radar: 5, camera: 5, ground: 6, credential: 3 },
    mix: {
      radar: { normal: 0.3, unknown: 0.05, environmental: 0.6, malfunction: 0.05 },
      camera: { normal: 0.32, unknown: 0.05, environmental: 0.58, malfunction: 0.05 },
      ground: { normal: 0.25, unknown: 0.05, environmental: 0.65, malfunction: 0.05 },
    },
    credentialMix: routineCred,
    hotSectors: ['W', 'NW', 'SW'],
    hotBias: 0.5,
    environment: { windMps: 19, rainMmh: 14, visibilityKm: 1.4, temperatureC: 12, humidityPct: 91 },
    faults: {},
    readerFaults: {},
    script: [
      { at: 5, kind: 'ground', category: 'environmental', sensorId: 'ENV-01' },
      { at: 9, kind: 'radar', category: 'environmental', x: -620, y: 420 },
      { at: 14, kind: 'camera', category: 'environmental', sensorId: 'CAM-04' },
      { at: 18, kind: 'ground', category: 'environmental', sensorId: 'GS-W1' },
    ],
    cycleS: 90,
  },
  sensor_malfunction: {
    id: 'sensor_malfunction',
    rates: { radar: 4, camera: 4, ground: 4, credential: 4 },
    mix: {
      radar: { normal: 0.5, unknown: 0.03, environmental: 0.04, malfunction: 0.43 },
      camera: { normal: 0.5, unknown: 0.03, environmental: 0.04, malfunction: 0.43 },
      ground: { normal: 0.45, unknown: 0.03, environmental: 0.04, malfunction: 0.48 },
    },
    credentialMix: routineCred,
    hotSectors: [],
    hotBias: 0,
    environment: calm,
    faults: { 'CAM-04': 0.12, 'GS-W1': 0.2, 'GS-E2': 0.5, 'RDR-01': 0.55 },
    readerFaults: { 'CP-GB': 0.15 },
    script: [
      { at: 4, kind: 'fault', sensorId: 'CAM-04', health: 0.1 },
      { at: 8, kind: 'camera', category: 'malfunction', sensorId: 'CAM-04' },
      { at: 16, kind: 'ground', category: 'malfunction', sensorId: 'GS-W1' },
      { at: 26, kind: 'radar_dropout', durationS: 18 },
      { at: 34, kind: 'credential', checkpointId: 'CP-GB', personnelId: 'ENL-2120' },
    ],
    cycleS: 120,
  },
  multiple_events: {
    id: 'multiple_events',
    rates: { radar: 6, camera: 6, ground: 6, credential: 4 },
    mix: {
      radar: { normal: 0.4, unknown: 0.35, environmental: 0.2, malfunction: 0.05 },
      camera: { normal: 0.45, unknown: 0.3, environmental: 0.2, malfunction: 0.05 },
      ground: { normal: 0.4, unknown: 0.35, environmental: 0.2, malfunction: 0.05 },
    },
    credentialMix: { ...routineCred, valid: 0.85, expired: 0.06, unknown: 0.05 },
    hotSectors: ['NW', 'E', 'S', 'W'],
    hotBias: 0.7,
    environment: { ...calm, windMps: 9, rainMmh: 2, visibilityKm: 5 },
    faults: { 'GS-S2': 0.55 },
    readerFaults: {},
    // Four independent situations in different sectors. Fusion must keep them apart.
    script: [
      { at: 5, kind: 'radar', category: 'unknown', object: 'NW', x: -640, y: 520, vx: 2, vy: -2 },
      { at: 9, kind: 'ground', category: 'unknown', object: 'E', sensorId: 'GS-E2' },
      { at: 12, kind: 'camera', category: 'environmental', sensorId: 'CAM-05' },
      { at: 16, kind: 'camera', category: 'unknown', object: 'W', sensorId: 'CAM-04', x: -560, y: 30 },
      { at: 21, kind: 'ground', category: 'unknown', object: 'W', sensorId: 'GS-W1' },
      { at: 26, kind: 'radar', category: 'unknown', object: 'E', x: 610, y: -230, vx: -2.5, vy: 0.4 },
      { at: 30, kind: 'credential', checkpointId: 'CP-GB', personnelId: 'UNREGISTERED' },
    ],
    cycleS: 140,
  },
  credential_test: {
    id: 'credential_test',
    rates: { radar: 2, camera: 3, ground: 2, credential: 14 },
    mix: { radar: routineMix, camera: routineMix, ground: routineMix },
    credentialMix: { valid: 0.55, expired: 0.14, revoked: 0.1, suspended: 0.05, unknown: 0.1, zone: 0.06 },
    hotSectors: [],
    hotBias: 0,
    environment: calm,
    faults: {},
    readerFaults: {},
    script: [
      { at: 3, kind: 'credential', checkpointId: 'CP-GA', personnelId: 'OFF-1030' },
      { at: 7, kind: 'credential', checkpointId: 'CP-CC', personnelId: 'ENL-2099' },
      { at: 11, kind: 'credential', checkpointId: 'CP-GB', personnelId: 'UNREGISTERED' },
      { at: 15, kind: 'credential', checkpointId: 'CP-RS', personnelId: 'ENL-2048' },
      { at: 19, kind: 'credential', checkpointId: 'CP-CC', personnelId: 'OFF-1025' },
      { at: 23, kind: 'credential', checkpointId: 'CP-LD', personnelId: 'ENL-2156' },
    ],
    cycleS: 60,
  },
}

export const SCENARIO_ORDER: ScenarioId[] = [
  'normal_ops',
  'unknown_event',
  'environmental',
  'sensor_malfunction',
  'multiple_events',
  'credential_test',
]
