// Simulation engine. All functions mutate a SimData object in place (the store
// wraps them with immer), which keeps them plain and unit-testable.
//
// Per tick:  advance clock -> weather -> device health/readings -> scripted
// storyline -> stochastic events -> radar tracks -> camera scenes ->
// event pipeline (AI analysis -> fusion -> incident rules).

import { classifyInBrowser } from '../ai/browserModel'
import type { Analysis, Category, CredentialStatus, Personnel, ScenarioId, ServiceBranch, SimEvent, Source } from '../types'
import { CATEGORIES } from '../types'
import { closeStaleClusters, fuseEvent } from './fusion'
import {
  generateCamera,
  generateGround,
  generateRadar,
  runVerification,
  simulateRandomVerification,
  type Ctx,
} from './generators'
import { DAY_MS, fingerprint, makeCredentialRef, nextPersonnelId } from './identity'
import { escalate } from './incidents'
import { clamp, createRng, type Rng } from './rng'
import { SCENARIOS, type ScriptStep } from './scenarios'
import {
  emptyStats,
  initialCameras,
  initialCheckpoints,
  initialEnvironment,
  initialRadar,
  initialSensors,
  logActivity,
  markDirty,
  timelineBucket,
  type SimData,
} from './state'
import { distance } from './world'

const NOMINAL_HEALTH = 0.97

export function withRng<T>(s: SimData, fn: (ctx: Ctx) => T): T {
  const rng = createRng(s.rngState)
  const out = fn({ s, rng })
  s.rngState = rng.getState()
  return out
}

export function usesBackendInference(s: SimData): boolean {
  return s.settings.inference !== 'browser' && s.backend.status === 'online'
}

// --------------------------------------------------------------- tick ------

export function tick(s: SimData, dtRealMs: number): void {
  if (!s.running) return
  // whole milliseconds keep timestamps integral (SQLite/API store integer epoch ms)
  const dt = Math.round(Math.min(Math.max(0, dtRealMs) * s.speed, 2500))
  if (dt <= 0) return
  s.simTime += dt
  s.tickCount++
  withRng(s, (ctx) => {
    updateEnvironment(ctx, dt)
    updateDevices(ctx, dt)
    runScript(ctx)
    generateStochastic(ctx, dt)
    updateRadar(ctx, dt)
  })
  updateCameras(s)
  processPipeline(s)
  closeStaleClusters(s)
  timelineBucket(s, s.simTime)
}

function relax(value: number, target: number, rate: number, dtS: number): number {
  return value + (target - value) * Math.min(1, rate * dtS)
}

function updateEnvironment({ s, rng }: Ctx, dt: number) {
  const target = SCENARIOS[s.scenarioId].environment
  const e = s.environment
  const dtS = dt / 1000
  const n = (sd: number) => rng.normal(0, sd * Math.sqrt(dtS))
  e.windMps = clamp(relax(e.windMps, target.windMps, 0.03, dtS) + n(0.35), 0, 40)
  e.rainMmh = clamp(relax(e.rainMmh, target.rainMmh, 0.03, dtS) + n(target.rainMmh > 0 ? 0.4 : 0.02), 0, 60)
  e.visibilityKm = clamp(relax(e.visibilityKm, target.visibilityKm, 0.03, dtS) + n(0.05), 0.2, 12)
  e.temperatureC = relax(e.temperatureC, target.temperatureC, 0.01, dtS) + n(0.05)
  e.humidityPct = clamp(relax(e.humidityPct, target.humidityPct, 0.02, dtS) + n(0.3), 5, 100)
  e.weatherIndex = Number(clamp((e.windMps / 25) * 0.6 + (e.rainMmh / 20) * 0.4, 0, 1).toFixed(3))
}

function deviceStatus(health: number) {
  return health >= 0.7 ? 'online' : health >= 0.3 ? 'degraded' : 'offline'
}

function updateDevices({ s, rng }: Ctx, dt: number) {
  const sc = SCENARIOS[s.scenarioId]
  const dtS = dt / 1000
  const target = (id: string, faults: Record<string, number>) =>
    id in faults && !s.faultCleared.includes(id) ? faults[id] : NOMINAL_HEALTH
  const avail = (id: string, up: boolean) => {
    const a = (s.stats.availability[id] ??= { up: 0, total: 0 })
    a.total += dtS
    if (up) a.up += dtS
  }

  for (const c of s.cameras) {
    c.health = clamp(relax(c.health, target(c.id, sc.faults), 0.04, dtS) + rng.normal(0, 0.004), 0, 1)
    c.status = deviceStatus(c.health)
    avail(c.id, c.status !== 'offline')
  }

  const e = s.environment
  for (const g of s.sensors) {
    const drain = 0.0009 * dtS * (g.health < 0.5 ? 30 : 1)
    g.battery = clamp(g.battery - drain, 0, 100)
    const t = g.battery <= 0 ? 0 : Math.min(target(g.id, sc.faults), g.battery < 8 ? 0.25 : 1)
    g.health = clamp(relax(g.health, t, 0.04, dtS) + rng.normal(0, 0.004), 0, 1)
    g.status = deviceStatus(g.health)
    avail(g.id, g.status !== 'offline')
    const r = g.reading
    if (g.status === 'offline') continue
    if (g.type === 'motion') r.motionIndex = Math.round(relax(r.motionIndex ?? 3, 3 + e.weatherIndex * 12, 0.15, dtS) + rng.normal(0, 0.6))
    if (g.type === 'vibration')
      r.vibrationMg = Number(Math.max(0, relax(r.vibrationMg ?? 2, 2 + e.windMps * 0.6, 0.15, dtS) + rng.normal(0, 0.3)).toFixed(1))
    if (g.type === 'environmental') {
      r.temperatureC = Number((e.temperatureC + rng.normal(0, 0.15)).toFixed(1))
      r.humidityPct = Math.round(clamp(e.humidityPct + rng.normal(0, 1), 0, 100))
      r.windMps = Number(Math.max(0, relax(r.windMps ?? e.windMps, e.windMps, 0.2, dtS) + rng.normal(0, 0.4)).toFixed(1))
      r.rainMmh = Number(Math.max(0, e.rainMmh + rng.normal(0, 0.2)).toFixed(1))
      r.visibilityKm = Number(e.visibilityKm.toFixed(1))
    }
    if (s.simTime - g.lastUpdate >= 2000) {
      const v = g.type === 'motion' ? r.motionIndex! : g.type === 'vibration' ? r.vibrationMg! : r.windMps!
      g.history.push(v)
      if (g.history.length > 40) g.history.splice(0, g.history.length - 40)
      g.lastUpdate = s.simTime
    }
  }

  const radar = s.radar
  radar.health = clamp(relax(radar.health, target(radar.id, sc.faults), 0.03, dtS) + rng.normal(0, 0.003), 0, 1)
  if (!radar.enabled) radar.status = 'standby'
  else if (s.simTime < s.radarDropoutUntil) radar.status = 'degraded'
  else radar.status = deviceStatus(radar.health)
  if (radar.enabled) avail(radar.id, radar.status !== 'offline' && s.simTime >= s.radarDropoutUntil)

  for (const cp of s.checkpoints) {
    cp.readerHealth = clamp(relax(cp.readerHealth, target(cp.id, sc.readerFaults), 0.05, dtS) + rng.normal(0, 0.003), 0, 1)
    avail(cp.id, cp.readerHealth >= 0.3)
  }
}

function runScript(ctx: Ctx) {
  const { s } = ctx
  const sc = SCENARIOS[s.scenarioId]
  const elapsedS = (s.simTime - s.scenarioStartedAt) / 1000
  const cycle = Math.floor(elapsedS / sc.cycleS)
  if (cycle !== s.scriptCycle) {
    s.scriptCycle = cycle
    s.scriptCursor = 0
  }
  const tIn = elapsedS - cycle * sc.cycleS
  while (s.scriptCursor < sc.script.length && sc.script[s.scriptCursor].at <= tIn) {
    executeStep(ctx, sc.script[s.scriptCursor], cycle)
    s.scriptCursor++
  }
}

function executeStep(ctx: Ctx, step: ScriptStep, cycle: number) {
  const { s, rng } = ctx
  const objectId = step.object ? `OBJ-${s.scenarioId.slice(0, 3).toUpperCase()}${cycle + 1}${step.object}` : undefined
  const cat = step.category ?? 'normal'
  switch (step.kind) {
    case 'radar':
      if (s.simTime >= s.radarDropoutUntil) generateRadar(ctx, cat, { x: step.x, y: step.y, vx: step.vx, vy: step.vy, objectId, origin: 'script' })
      break
    case 'camera':
      generateCamera(ctx, cat, { sensorId: step.sensorId, x: step.x, y: step.y, objectId, origin: 'script', subtype: step.subtype })
      break
    case 'ground':
      generateGround(ctx, cat, { sensorId: step.sensorId, objectId, origin: 'script' })
      break
    case 'credential': {
      const hex = () => rng.int(0, 0xffff).toString(16).toUpperCase().padStart(4, '0')
      const ref =
        step.personnelId === 'UNREGISTERED'
          ? `SID-${hex()}-${hex()}`
          : s.personnel.find((p) => p.id === step.personnelId)?.credentialRef
      if (ref && step.checkpointId) runVerification(ctx, step.checkpointId, ref, 'simulation', 'script')
      break
    }
    case 'fault': {
      const dev = s.cameras.find((c) => c.id === step.sensorId) ?? s.sensors.find((g) => g.id === step.sensorId)
      if (dev && !s.faultCleared.includes(dev.id)) dev.health = step.health ?? 0.1
      break
    }
    case 'radar_dropout':
      if (s.radar.enabled) {
        s.radarDropoutUntil = s.simTime + (step.durationS ?? 15) * 1000
        generateRadar(ctx, 'malfunction', { origin: 'script', x: s.radar.x + 400, y: s.radar.y + 300, vx: 0, vy: 0 })
      }
      break
  }
}

function generateStochastic(ctx: Ctx, dt: number) {
  const { s, rng } = ctx
  const sc = SCENARIOS[s.scenarioId]
  const minutes = dt / 60_000
  const radarUsable = s.radar.enabled && s.simTime >= s.radarDropoutUntil
  for (const source of ['radar', 'camera', 'ground'] as const) {
    if (source === 'radar' && !radarUsable) continue
    const n = rng.poisson(sc.rates[source] * minutes)
    for (let i = 0; i < n; i++) {
      const cat = rng.weighted(sc.mix[source]) as Category
      if (source === 'radar') generateRadar(ctx, cat)
      else if (source === 'camera') generateCamera(ctx, cat)
      else generateGround(ctx, cat)
    }
  }
  const nc = rng.poisson(sc.rates.credential * minutes)
  for (let i = 0; i < nc; i++) simulateRandomVerification(ctx)
}

function updateRadar({ s }: Ctx, dt: number) {
  const r = s.radar
  const dtS = dt / 1000
  r.contacts = r.contacts.filter((c) => c.expiresAt > s.simTime && distance(c, r) < r.range)
  for (const c of r.contacts) {
    c.x += c.vx * dtS
    c.y += c.vy * dtS
  }
  const count = Math.floor((s.simTime - s.sessionStartedAt) / (r.periodS * 1000))
  if (!r.enabled || r.status === 'offline') {
    r.sweepCount = count
    return
  }
  while (r.sweepCount < count) {
    r.sweepCount++
    r.sweepLog.unshift({ n: r.sweepCount, ts: s.simTime, contacts: r.contacts.length })
    if (r.sweepLog.length > 60) r.sweepLog.length = 60
  }
}

function updateCameras(s: SimData) {
  for (const c of s.cameras) if (c.activity && s.simTime > c.activity.until) c.activity = null
}

// ------------------------------------------------------------ pipeline -----

export function applyAnalysis(s: SimData, ev: SimEvent, a: Analysis): void {
  ev.analysis = a
  ev.status = 'classified'
  s.stats.byPredicted[a.category]++
  s.stats.byEngine[a.engine] = (s.stats.byEngine[a.engine] ?? 0) + 1
  s.stats.confusion[CATEGORIES.indexOf(ev.truth)][CATEGORIES.indexOf(a.category)]++
  if (a.isAnomaly) s.stats.anomalies++
  s.stats.confidenceHist[Math.min(9, Math.floor(a.confidence * 10))]++
  markDirty(s, 'events', ev.id)
}

const PIPELINE_WINDOW = 400

export function processPipeline(s: SimData): void {
  const backend = usesBackendInference(s)
  const n = Math.min(s.events.length, PIPELINE_WINDOW)
  // stage 1: AI analysis (oldest first)
  for (let i = n - 1; i >= 0; i--) {
    const ev = s.events[i]
    if (ev.status !== 'received') continue
    if (backend) ev.status = 'analyzing'
    else applyAnalysis(s, ev, classifyInBrowser(ev.source, ev.telemetry, ev.credentialFailed, s.simTime))
  }
  // stage 2: fusion + incident rules
  let index: Map<string, (typeof s.events)[number]> | null = null
  for (let i = n - 1; i >= 0; i--) {
    const ev = s.events[i]
    if (ev.status !== 'classified') continue
    index ??= new Map(s.events.slice(0, PIPELINE_WINDOW).map((e) => [e.id, e]))
    const cluster = fuseEvent(s, ev, index)
    ev.status = 'fused'
    escalate(s, ev, cluster)
    markDirty(s, 'events', ev.id)
  }
}

/** Results returned by the FastAPI backend for events in 'analyzing'. */
export function applyBackendResults(s: SimData, results: { id: string; analysis: Analysis }[]): void {
  const byId = new Map(s.events.slice(0, PIPELINE_WINDOW).map((e) => [e.id, e]))
  for (const r of results) {
    const ev = byId.get(r.id)
    if (ev && ev.status === 'analyzing') applyAnalysis(s, ev, r.analysis)
  }
  processPipeline(s)
}

/** Backend unreachable: classify the waiting events with the browser model instead. */
export function fallbackToBrowser(s: SimData, ids: string[]): void {
  const set = new Set(ids)
  for (const ev of s.events.slice(0, PIPELINE_WINDOW)) {
    if (set.has(ev.id) && ev.status === 'analyzing') {
      applyAnalysis(s, ev, classifyInBrowser(ev.source, ev.telemetry, ev.credentialFailed, s.simTime))
    }
  }
  processPipeline(s)
}

// ----------------------------------------------------- control actions -----

export function setScenario(s: SimData, id: ScenarioId): void {
  s.scenarioId = id
  s.scenarioStartedAt = s.simTime
  s.scriptCycle = 0
  s.scriptCursor = 0
  s.faultCleared = []
  s.radarDropoutUntil = 0
  logActivity(s, 'scenario', 'act.scenario', { scenario: id })
}

export function setRunning(s: SimData, running: boolean): void {
  if (s.running === running) return
  s.running = running
  logActivity(s, 'system', running ? 'act.started' : 'act.paused')
}

export function setSpeed(s: SimData, speed: number): void {
  s.speed = clamp(speed, 0.25, 8)
  logActivity(s, 'system', 'act.speed', { speed: s.speed })
}

/** Restore devices, weather, clock and scenario timers. Logged history is kept. */
export function resetSimulation(s: SimData, now = Date.now()): void {
  s.running = false
  s.simTime = now
  s.sessionStartedAt = now
  s.scenarioStartedAt = now
  s.scriptCycle = 0
  s.scriptCursor = 0
  s.tickCount = 0
  s.rngState = createRng(s.seed).getState()
  s.environment = initialEnvironment()
  const enabled = s.radar.enabled
  s.radar = { ...initialRadar(), enabled }
  s.radarDropoutUntil = 0
  s.cameras = initialCameras()
  s.sensors = initialSensors(now)
  s.checkpoints = initialCheckpoints()
  s.faultCleared = []
  for (const c of s.clusters) c.status = 'closed'
  logActivity(s, 'system', 'act.reset')
}

/** Clear all logged history (events, analyses, fusion, incidents, verifications, statistics). */
export function resetHistory(s: SimData): void {
  s.events = []
  s.verifications = []
  s.clusters = []
  s.incidents = []
  s.activity = []
  s.timeline = []
  s.stats = emptyStats()
  s.radar.contacts = []
  s.radar.sweepLog = []
  for (const c of s.cameras) {
    c.activity = null
    c.lastEventAt = null
  }
  for (const g of s.sensors) {
    g.lastEventAt = null
    g.history = []
  }
  s.dirty = { events: [], incidents: [], personnel: s.dirty.personnel, verifications: [], audit: [] }
  logActivity(s, 'system', 'act.historyReset')
}

export type CredentialKind = 'valid' | 'expired' | 'revoked' | 'suspended' | 'unknown' | 'zone'

export function generateManual(s: SimData, source: Source, category: Category, count: number, credentialKind?: CredentialKind): number {
  let made = 0
  withRng(s, (ctx) => {
    for (let i = 0; i < count; i++) {
      let ev: unknown = null
      if (source === 'radar') ev = s.radar.enabled ? generateRadar(ctx, category, { origin: 'operator' }) : null
      else if (source === 'camera') ev = generateCamera(ctx, category, { origin: 'operator' })
      else if (source === 'ground') ev = generateGround(ctx, category, { origin: 'operator' })
      else ev = forcedVerification(ctx, credentialKind ?? 'valid')
      if (ev) made++
    }
  })
  logActivity(s, 'operator', 'act.manualGenerate', { count: made, source, category: source === 'credential' ? (credentialKind ?? 'valid') : category })
  processPipeline(s)
  return made
}

function forcedVerification(ctx: Ctx, kind: CredentialKind) {
  const { s, rng } = ctx
  const now = s.simTime
  const status = (p: Personnel): CredentialStatus =>
    p.status === 'revoked' || p.status === 'suspended' ? p.status : p.expiresAt < now ? 'expired' : 'active'
  if (kind === 'unknown') {
    const hex = () => rng.int(0, 0xffff).toString(16).toUpperCase().padStart(4, '0')
    return runVerification(ctx, rng.pick(s.checkpoints).id, `SID-${hex()}-${hex()}`, 'simulation', 'operator')
  }
  const want = kind === 'valid' || kind === 'zone' ? 'active' : kind
  const pool = s.personnel.filter((p) => status(p) === want)
  if (!pool.length) return null
  const p = rng.pick(pool)
  let cp = rng.pick(p.zones.length ? p.zones : s.checkpoints.map((c) => c.id))
  if (kind === 'zone') {
    const outside = s.checkpoints.filter((c) => !p.zones.includes(c.id))
    if (!outside.length) return null
    cp = rng.pick(outside).id
  }
  return runVerification(ctx, cp, p.credentialRef, 'simulation', 'operator')
}

/** Generate a mixed burst following the active scenario's rates and category mix. */
export function generateBurst(s: SimData, count: number): number {
  const sc = SCENARIOS[s.scenarioId]
  let made = 0
  withRng(s, (ctx) => {
    for (let i = 0; i < count; i++) {
      const source = ctx.rng.weighted(sc.rates) as Source
      if (source === 'credential') {
        if (simulateRandomVerification(ctx)) made++
        continue
      }
      const cat = ctx.rng.weighted(sc.mix[source]) as Category
      const ev =
        source === 'radar'
          ? s.radar.enabled
            ? generateRadar(ctx, cat, { origin: 'operator' })
            : null
          : source === 'camera'
            ? generateCamera(ctx, cat, { origin: 'operator' })
            : generateGround(ctx, cat, { origin: 'operator' })
      if (ev) made++
    }
  })
  logActivity(s, 'operator', 'act.burst', { count: made })
  processPipeline(s)
  return made
}

export function triggerSensor(s: SimData, sensorId: string, category: Category): boolean {
  const ev = withRng(s, (ctx) => generateGround(ctx, category, { sensorId, origin: 'operator' }))
  if (!ev) return false
  logActivity(s, 'operator', 'act.sensorTrigger', { id: sensorId, category })
  processPipeline(s)
  return true
}

export function triggerCamera(s: SimData, cameraId: string, category: Category): boolean {
  const ev = withRng(s, (ctx) => generateCamera(ctx, category, { sensorId: cameraId, origin: 'operator' }))
  if (!ev) return false
  logActivity(s, 'operator', 'act.cameraTrigger', { id: cameraId, category })
  processPipeline(s)
  return true
}

export function restoreDevice(s: SimData, id: string): void {
  const dev = s.cameras.find((c) => c.id === id) ?? s.sensors.find((g) => g.id === id)
  if (dev) {
    dev.health = NOMINAL_HEALTH
    if ('battery' in dev) dev.battery = 100
  } else if (id === s.radar.id) {
    s.radar.health = NOMINAL_HEALTH
    s.radarDropoutUntil = 0
  } else {
    const cp = s.checkpoints.find((c) => c.id === id)
    if (!cp) return
    cp.readerHealth = NOMINAL_HEALTH
  }
  if (!s.faultCleared.includes(id)) s.faultCleared.push(id)
  logActivity(s, 'sensor', 'act.restore', { id })
}

export function setRadarEnabled(s: SimData, enabled: boolean): void {
  s.radar.enabled = enabled
  s.radar.status = enabled ? (s.radar.health >= 0.7 ? 'online' : s.radar.health >= 0.3 ? 'degraded' : 'offline') : 'standby'
  if (!enabled) s.radar.contacts = []
  logActivity(s, 'operator', enabled ? 'act.radarOn' : 'act.radarOff')
}

// ------------------------------------------------------- SENTINEL ID -------

export interface RegisterInput {
  name: string
  service: ServiceBranch
  department: string
  validDays: number
  zones: string[]
}

export function registerPersonnel(s: SimData, input: RegisterInput): { error?: string; id?: string } {
  const name = input.name.trim()
  if (name.length < 2 || name.length > 60) return { error: 'err.nameLength' }
  if (!input.zones.length) return { error: 'err.zones' }
  if (!(input.validDays >= 1 && input.validDays <= 1825)) return { error: 'err.validity' }
  const id = nextPersonnelId(s.personnel, input.service)
  const ref = withRng(s, ({ rng }) => {
    let r = makeCredentialRef(rng)
    while (s.personnel.some((p) => p.credentialRef === r)) r = makeCredentialRef(rng)
    return r
  })
  const p: Personnel = {
    id,
    name,
    service: input.service,
    department: input.department,
    credentialRef: ref,
    fingerprint: fingerprint(`${ref}:${id}`),
    status: 'active',
    issuedAt: s.simTime,
    expiresAt: s.simTime + input.validDays * DAY_MS,
    zones: [...input.zones],
    updatedAt: s.simTime,
  }
  s.personnel.push(p)
  markDirty(s, 'personnel', id)
  logActivity(s, 'identity', 'act.register', { id, ref })
  return { id }
}

export function updateCredential(s: SimData, id: string, action: 'revoke' | 'reinstate' | 'renew' | 'suspend', reason?: string): string | null {
  const p = s.personnel.find((x) => x.id === id)
  if (!p) return 'err.personNotFound'
  if (action === 'revoke') {
    if (p.status === 'revoked') return 'err.alreadyRevoked'
    p.status = 'revoked'
    p.revokedAt = s.simTime
    p.revokeReason = (reason ?? '').trim().slice(0, 120) || 'Operator decision'
  } else if (action === 'suspend') {
    if (p.status !== 'active') return 'err.notActive'
    p.status = 'suspended'
  } else if (action === 'reinstate') {
    if (p.status !== 'revoked' && p.status !== 'suspended') return 'err.notRevoked'
    p.status = 'active'
    p.revokedAt = undefined
    p.revokeReason = undefined
  } else {
    if (p.status === 'revoked') return 'err.renewRevoked'
    p.expiresAt = Math.max(s.simTime, p.expiresAt) + 365 * DAY_MS
  }
  p.updatedAt = s.simTime
  markDirty(s, 'personnel', id)
  logActivity(s, 'identity', `act.cred.${action}`, { id })
  return null
}

export function operatorVerify(s: SimData, checkpointId: string, presentedRef: string) {
  const v = withRng(s, (ctx) => runVerification(ctx, checkpointId, presentedRef, 'operator', 'operator'))
  processPipeline(s)
  return v
}

export function randomUnregisteredRef(s: SimData): string {
  return withRng(s, ({ rng }: { rng: Rng }) => {
    let r = makeCredentialRef(rng)
    while (s.personnel.some((p) => p.credentialRef === r)) r = makeCredentialRef(rng)
    return r
  })
}
