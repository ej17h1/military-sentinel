// Synthetic event generators for each independent source. Each generator
// draws telemetry from the shared category-conditioned profiles, places the
// observation on the fictional site, updates the device that produced it and
// publishes a SimEvent onto the central event bus (state.events).

import type { CameraDevice, Category, EventOrigin, EventSubtype, GroundSensor, SimEvent, Source, Telemetry } from '../types'
import { effectiveStatus, evaluateCredential, verificationToTruth } from './identity'
import { dataQuality, sampleTelemetry } from './profiles'
import { clamp, type Rng } from './rng'
import { SCENARIOS } from './scenarios'
import { LIMITS, logActivity, markDirty, nextId, timelineBucket, type SimData } from './state'
import { bearing, distance, fenceDistance, SECTOR_BEARING, sectorOf } from './world'

export interface Ctx {
  s: SimData
  rng: Rng
}

interface EventInit {
  source: Source
  subtype: EventSubtype
  sensorId: string
  x: number
  y: number
  truth: Category
  origin: EventOrigin
  telemetry: Telemetry
  credentialFailed?: boolean
  syntheticObjectId?: string
  verificationId?: string
}

export function publishEvent(ctx: Ctx, init: EventInit): SimEvent {
  const { s } = ctx
  const ev: SimEvent = {
    id: nextId(s, 'EVT', 6),
    ts: s.simTime,
    source: init.source,
    subtype: init.subtype,
    sensorId: init.sensorId,
    sector: sectorOf(init),
    x: Math.round(init.x),
    y: Math.round(init.y),
    telemetry: init.telemetry,
    credentialFailed: init.credentialFailed ?? false,
    truth: init.truth,
    scenario: s.scenarioId,
    origin: init.origin,
    syntheticObjectId: init.syntheticObjectId,
    verificationId: init.verificationId,
    quality: dataQuality(init.telemetry),
    status: 'received',
  }
  s.events.unshift(ev)
  if (s.events.length > LIMITS.events) s.events.length = LIMITS.events
  s.stats.eventsTotal++
  s.stats.bySource[ev.source]++
  s.stats.byTruth[ev.truth]++
  timelineBucket(s, ev.ts)[ev.source]++
  markDirty(s, 'events', ev.id)
  return ev
}

// ---------------------------------------------------------------- radar ----

const RADAR_SUBTYPE: Record<Exclude<Category, 'credential_failure'>, Partial<Record<EventSubtype, number>>> = {
  normal: { radar_vehicle_like: 0.75, radar_unknown_moving: 0.25 },
  unknown: { radar_unknown_moving: 0.75, radar_vehicle_like: 0.25 },
  environmental: { radar_env_interference: 1 },
  malfunction: { radar_fault: 1 },
}

export interface RadarOpts {
  x?: number
  y?: number
  vx?: number
  vy?: number
  objectId?: string
  origin?: EventOrigin
}

export function generateRadar(ctx: Ctx, category: Category, opts: RadarOpts = {}): SimEvent | null {
  const { s, rng } = ctx
  const radar = s.radar
  if (!radar.enabled || radar.status === 'offline') return null
  const cat = category === 'credential_failure' ? 'unknown' : category
  const telemetry = sampleTelemetry(rng, 'radar', cat)
  const subtype = rng.weighted(RADAR_SUBTYPE[cat])
  const sc = SCENARIOS[s.scenarioId]

  let x = opts.x
  let y = opts.y
  if (x === undefined || y === undefined) {
    let b: number
    if (cat === 'unknown' && sc.hotSectors.length && rng.next() < sc.hotBias) {
      const sec = rng.pick(sc.hotSectors)
      b = (sec === 'INT' ? rng.next() * 360 : SECTOR_BEARING[sec] + rng.normal(0, 14) + 360) % 360
    } else {
      b = rng.next() * 360
    }
    const r = fenceDistance(b) + (telemetry.perimeter_proximity - 0.5) * 2 * 260
    x = Math.sin((b * Math.PI) / 180) * r
    y = Math.cos((b * Math.PI) / 180) * r
  }
  // keep inside instrumented range
  const d = distance({ x, y }, radar)
  if (d > radar.range * 0.95) {
    const k = (radar.range * 0.95) / d
    x = radar.x + (x - radar.x) * k
    y = radar.y + (y - radar.y) * k
  }

  let vx = opts.vx
  let vy = opts.vy
  if (vx === undefined || vy === undefined) {
    const sp = telemetry.speed_mps
    let heading: number
    if (cat === 'unknown') heading = bearing({ x, y }, { x: 0, y: 0 }) + rng.normal(0, 30)
    else if (cat === 'normal') heading = bearing({ x: 0, y: 0 }, { x, y }) + 90 * (rng.next() < 0.5 ? 1 : -1)
    else heading = rng.next() * 360
    vx = cat === 'malfunction' ? 0 : Math.sin((heading * Math.PI) / 180) * sp
    vy = cat === 'malfunction' ? 0 : Math.cos((heading * Math.PI) / 180) * sp
  }

  const ev = publishEvent(ctx, {
    source: 'radar',
    subtype,
    sensorId: radar.id,
    x,
    y,
    truth: cat,
    origin: opts.origin ?? 'scenario',
    telemetry,
    syntheticObjectId: opts.objectId,
  })
  const life = clamp(telemetry.duration_s, 10, 80) * 1000
  const add = (cx: number, cy: number, cvx: number, cvy: number, kind: EventSubtype, size: number, lifeMs: number) => {
    radar.contacts.push({
      id: nextId(s, 'TRK', 4),
      eventId: ev.id,
      kind,
      x: cx,
      y: cy,
      vx: cvx,
      vy: cvy,
      size,
      spawnedAt: s.simTime,
      expiresAt: s.simTime + lifeMs,
      syntheticObjectId: opts.objectId,
    })
  }
  add(x, y, vx, vy, subtype, Math.max(0.6, telemetry.size_m), life)
  if (subtype === 'radar_env_interference') {
    // clutter patch around the primary return
    const n = rng.int(3, 7)
    for (let i = 0; i < n; i++) {
      add(x + rng.normal(0, 45), y + rng.normal(0, 45), rng.normal(0, 1.5), rng.normal(0, 1.5), subtype, 0.5, life * (0.4 + rng.next() * 0.5))
    }
  }
  if (radar.contacts.length > 80) radar.contacts.splice(0, radar.contacts.length - 80)
  return ev
}

// --------------------------------------------------------------- camera ----

const CAMERA_SUBTYPE: Record<Exclude<Category, 'credential_failure'>, Partial<Record<EventSubtype, number>>> = {
  normal: { cam_person: 0.55, cam_vehicle: 0.45 },
  unknown: { cam_unknown: 0.6, cam_person: 0.25, cam_vehicle: 0.15 },
  environmental: { cam_environmental: 1 },
  malfunction: { cam_signal_fault: 1 },
}

function pickDevice<T extends { id: string; health: number; x: number; y: number }>(
  ctx: Ctx,
  devices: T[],
  category: Category,
): T | null {
  const { s, rng } = ctx
  if (category === 'malfunction') {
    const weakest = [...devices].sort((a, b) => a.health - b.health)[0]
    if (weakest && weakest.health < 0.75 && rng.next() < 0.8) return weakest
    return rng.pick(devices)
  }
  const online = devices.filter((d) => d.health >= 0.3)
  if (!online.length) return null
  const sc = SCENARIOS[s.scenarioId]
  if ((category === 'unknown' || category === 'environmental') && sc.hotSectors.length && rng.next() < sc.hotBias) {
    const hot = online.filter((d) => sc.hotSectors.includes(sectorOf(d)))
    if (hot.length) return rng.pick(hot)
  }
  return rng.pick(online)
}

export interface DeviceOpts {
  sensorId?: string
  x?: number
  y?: number
  objectId?: string
  origin?: EventOrigin
  subtype?: EventSubtype
}

export function generateCamera(ctx: Ctx, category: Category, opts: DeviceOpts = {}): SimEvent | null {
  const { s, rng } = ctx
  const cam: CameraDevice | null | undefined = opts.sensorId
    ? s.cameras.find((c) => c.id === opts.sensorId)
    : pickDevice(ctx, s.cameras, category)
  if (!cam) return null
  if (cam.health < 0.3 && category !== 'malfunction') return null
  const cat = category === 'credential_failure' ? 'unknown' : category
  const telemetry = sampleTelemetry(rng, 'camera', cat)
  const subtype = opts.subtype ?? rng.weighted(CAMERA_SUBTYPE[cat])
  let x = opts.x
  let y = opts.y
  if (x === undefined || y === undefined) {
    const b = cam.heading + (rng.next() - 0.5) * cam.fov
    const r = cam.range * (0.3 + rng.next() * 0.6)
    x = cam.x + Math.sin((b * Math.PI) / 180) * r
    y = cam.y + Math.cos((b * Math.PI) / 180) * r
  }
  const ev = publishEvent(ctx, {
    source: 'camera',
    subtype,
    sensorId: cam.id,
    x,
    y,
    truth: cat,
    origin: opts.origin ?? 'scenario',
    telemetry,
    syntheticObjectId: opts.objectId,
  })
  cam.activity = {
    eventId: ev.id,
    kind: subtype,
    startedAt: s.simTime,
    until: s.simTime + clamp(telemetry.duration_s, 8, 30) * 1000,
    seed: rng.int(1, 1e9),
    objects: subtype === 'cam_environmental' || subtype === 'cam_signal_fault' ? 0 : rng.int(1, subtype === 'cam_vehicle' ? 2 : 3),
  }
  cam.lastEventAt = s.simTime
  return ev
}

// --------------------------------------------------------------- ground ----

export function generateGround(ctx: Ctx, category: Category, opts: DeviceOpts = {}): SimEvent | null {
  const { s, rng } = ctx
  let pool: GroundSensor[] = s.sensors
  if (!opts.sensorId && category === 'unknown') pool = s.sensors.filter((g) => g.type !== 'environmental')
  if (!opts.sensorId && category === 'environmental' && rng.next() < 0.35) pool = s.sensors.filter((g) => g.type === 'environmental')
  const sensor = opts.sensorId ? s.sensors.find((g) => g.id === opts.sensorId) : pickDevice(ctx, pool, category)
  if (!sensor) return null
  if (sensor.health < 0.3 && category !== 'malfunction') return null
  const cat = category === 'credential_failure' ? 'unknown' : category
  const telemetry = sampleTelemetry(rng, 'ground', cat)
  const subtype: EventSubtype =
    cat === 'malfunction'
      ? 'gs_fault'
      : sensor.type === 'motion'
        ? 'gs_motion'
        : sensor.type === 'vibration'
          ? 'gs_vibration'
          : 'gs_environmental'
  const outward = bearing({ x: 0, y: 0 }, sensor)
  const off = rng.normal(18, 10)
  const ev = publishEvent(ctx, {
    source: 'ground',
    subtype,
    sensorId: sensor.id,
    x: opts.x ?? sensor.x + Math.sin((outward * Math.PI) / 180) * off,
    y: opts.y ?? sensor.y + Math.cos((outward * Math.PI) / 180) * off,
    truth: cat,
    origin: opts.origin ?? 'scenario',
    telemetry,
    syntheticObjectId: opts.objectId,
  })
  // reading spike reflecting the event
  const amp = telemetry.signal_strength
  if (sensor.type === 'motion') sensor.reading.motionIndex = Math.round(20 + amp * 75)
  if (sensor.type === 'vibration') sensor.reading.vibrationMg = Number((10 + amp * 70).toFixed(1))
  if (sensor.type === 'environmental' && cat === 'environmental') {
    sensor.reading.windMps = Number(((sensor.reading.windMps ?? 4) + 6 + amp * 8).toFixed(1))
  }
  sensor.lastEventAt = s.simTime
  return ev
}

// ---------------------------------------------------------- credentials ----

export function runVerification(
  ctx: Ctx,
  checkpointId: string,
  presentedRef: string,
  initiatedBy: 'operator' | 'simulation',
  origin: EventOrigin,
) {
  const { s, rng } = ctx
  const cp = s.checkpoints.find((c) => c.id === checkpointId)
  if (!cp) return null
  const outcome = evaluateCredential(s.personnel, presentedRef, checkpointId, cp.readerHealth, s.simTime)
  const v = {
    id: nextId(s, 'VER', 6),
    ts: s.simTime,
    checkpointId,
    presentedRef,
    personnelId: outcome.personnel?.id ?? null,
    result: outcome.result,
    reason: outcome.reason,
    initiatedBy,
  } as const
  const truth = verificationToTruth(v)
  const telemetry = sampleTelemetry(rng, 'credential', truth)
  const ev = publishEvent(ctx, {
    source: 'credential',
    subtype: v.result === 'granted' ? 'cred_granted' : v.result === 'denied' ? 'cred_denied' : 'cred_read_error',
    sensorId: checkpointId,
    x: cp.x,
    y: cp.y,
    truth,
    origin,
    telemetry,
    credentialFailed: v.result === 'denied',
    verificationId: v.id,
  })
  const record = { ...v, eventId: ev.id }
  s.verifications.unshift(record)
  if (s.verifications.length > LIMITS.verifications) s.verifications.length = LIMITS.verifications
  s.stats.verifications[v.result]++
  s.stats.verifications.byReason[v.reason] = (s.stats.verifications.byReason[v.reason] ?? 0) + 1
  markDirty(s, 'verifications', v.id)
  if (initiatedBy === 'operator') {
    logActivity(s, 'identity', 'act.verification', { id: v.id, cp: checkpointId, result: v.result, reason: v.reason })
  }
  return record
}

/** Picks a presented credential according to the active scenario's credential mix. */
export function simulateRandomVerification(ctx: Ctx) {
  const { s, rng } = ctx
  const mix = SCENARIOS[s.scenarioId].credentialMix
  const kind = rng.weighted(mix as unknown as Record<string, number>)
  const now = s.simTime
  const byStatus = (st: string) => s.personnel.filter((p) => effectiveStatus(p, now) === st)
  let person = null as (typeof s.personnel)[number] | null
  let cpId = rng.pick(s.checkpoints).id
  let ref: string
  if (kind === 'unknown') {
    const hex = () => rng.int(0, 0xffff).toString(16).toUpperCase().padStart(4, '0')
    ref = `SID-${hex()}-${hex()}`
  } else {
    const pool = kind === 'valid' || kind === 'zone' ? byStatus('active') : byStatus(kind)
    person = pool.length ? rng.pick(pool) : rng.pick(byStatus('active').length ? byStatus('active') : s.personnel)
    ref = person.credentialRef
    if (kind === 'valid' && person.zones.length) cpId = rng.pick(person.zones)
    if (kind === 'zone') {
      const outside = s.checkpoints.filter((c) => !person!.zones.includes(c.id))
      if (outside.length) cpId = rng.pick(outside).id
    }
  }
  return runVerification(ctx, cpId, ref, 'simulation', 'scenario')
}
