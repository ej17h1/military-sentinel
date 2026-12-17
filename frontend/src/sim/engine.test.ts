import { describe, expect, it } from 'vitest'
import { BROWSER_MODEL, gaussianScore, predictProba } from '../ai/browserModel'
import type { ScenarioId } from '../types'
import { generateManual, operatorVerify, processPipeline, registerPersonnel, resetHistory, setScenario, tick, updateCredential } from './engine'
import { associationScore, FUSION_PARAMS } from './fusion'
import { effectiveStatus, evaluateCredential } from './identity'
import { applyOperatorAction } from './incidents'
import { createInitialState, type SimData } from './state'

const T0 = Date.UTC(2026, 11, 17, 9, 0, 0)

function run(scenario: ScenarioId, seconds: number, seed = 42): SimData {
  const s = createInitialState(seed, T0)
  setScenario(s, scenario)
  s.running = true
  s.speed = 1
  for (let i = 0; i < seconds * 5; i++) tick(s, 200)
  return s
}

describe('browser model (exported scikit-learn logistic regression)', () => {
  it('reproduces sklearn predict_proba on the parity vectors', () => {
    for (const v of BROWSER_MODEL.parity_vectors) {
      const p = predictProba(v.x)
      p.forEach((pi, k) => expect(pi).toBeCloseTo(v.proba[k], 4))
      expect(gaussianScore(v.x)).toBeCloseTo(v.gaussian_score, 3)
    }
  })
})

describe('simulation engine', () => {
  it('is deterministic for a given seed', () => {
    const a = run('normal_ops', 120, 7)
    const b = run('normal_ops', 120, 7)
    expect(a.events.map((e) => [e.id, e.truth, e.sensorId])).toEqual(b.events.map((e) => [e.id, e.truth, e.sensorId]))
  })

  it('runs every event through analysis, fusion and incident rules', () => {
    const s = run('normal_ops', 300)
    expect(s.events.length).toBeGreaterThan(30)
    for (const e of s.events) {
      expect(['escalated', 'logged']).toContain(e.status)
      expect(e.analysis?.engine).toBe('browser:logistic_regression')
      expect(e.clusterId).toBeTruthy()
    }
    const confusionTotal = s.stats.confusion.flat().reduce((a, b) => a + b, 0)
    expect(confusionTotal).toBe(s.stats.eventsTotal)
  })

  it('scenario selection changes the generated data', () => {
    const calm = run('normal_ops', 400)
    const unknown = run('unknown_event', 400)
    const env = run('environmental', 400)
    const share = (s: SimData, c: string) => s.events.filter((e) => e.truth === c).length / s.events.length
    expect(share(unknown, 'unknown')).toBeGreaterThan(share(calm, 'unknown') * 2)
    expect(share(env, 'environmental')).toBeGreaterThan(0.4)
    expect(env.environment.windMps).toBeGreaterThan(calm.environment.windMps + 8)
    const fault = run('sensor_malfunction', 200)
    expect(fault.cameras.find((c) => c.id === 'CAM-04')!.status).toBe('offline')
    const cred = run('credential_test', 200)
    expect(cred.stats.verifications.denied).toBeGreaterThan(5)
  })

  it('live predictions agree with synthetic ground truth at a plausible rate', () => {
    const s = run('multiple_events', 600)
    const diag = s.stats.confusion.reduce((a, row, i) => a + row[i], 0)
    const acc = diag / s.stats.eventsTotal
    expect(acc).toBeGreaterThan(0.8)
  })

  it('reset history clears logs but keeps personnel', () => {
    const s = run('unknown_event', 120)
    const people = s.personnel.length
    resetHistory(s)
    expect(s.events).toHaveLength(0)
    expect(s.incidents).toHaveLength(0)
    expect(s.stats.eventsTotal).toBe(0)
    expect(s.personnel).toHaveLength(people)
  })
})

describe('fusion', () => {
  it('association decays with distance and time and is bounded', () => {
    expect(associationScore(0, 0)).toBe(1)
    expect(associationScore(100, 10_000)).toBeGreaterThan(associationScore(200, 10_000))
    expect(associationScore(FUSION_PARAMS.maxDistanceM + 1, 0)).toBe(0)
  })

  it('never links credential verifications to an object identity', () => {
    const s = run('unknown_event', 900)
    for (const c of s.clusters) for (const m of c.members) if (m.source === 'credential') expect(m.truthLink).toBe('unverifiable')
    expect(s.stats.fusion.sameObject).toBeGreaterThan(0)
  })

  it('keeps independent situations in separate groups', () => {
    const s = run('multiple_events', 600)
    expect(s.stats.fusion.differentObject).toBeLessThanOrEqual(s.stats.fusion.sameObject)
  })
})

describe('SENTINEL ID credentials', () => {
  it('derives states and verification outcomes', () => {
    const s = createInitialState(1, T0)
    const byId = (id: string) => s.personnel.find((p) => p.id === id)!
    expect(effectiveStatus(byId('OFF-1025'), T0)).toBe('active')
    expect(effectiveStatus(byId('OFF-1030'), T0)).toBe('expired')
    expect(effectiveStatus(byId('ENL-2099'), T0)).toBe('revoked')
    const ev = (ref: string, cp: string, health = 1) => evaluateCredential(s.personnel, ref, cp, health, T0)
    expect(ev(byId('OFF-1025').credentialRef, 'CP-GA').reason).toBe('ok')
    expect(ev(byId('OFF-1025').credentialRef, 'CP-RS').reason).toBe('zone_not_authorized')
    expect(ev(byId('OFF-1030').credentialRef, 'CP-GA').reason).toBe('expired')
    expect(ev(byId('ENL-2099').credentialRef, 'CP-GA').reason).toBe('revoked')
    expect(ev('SID-0000-0000', 'CP-GA').reason).toBe('unknown_credential')
    expect(ev(byId('OFF-1025').credentialRef, 'CP-GA', 0.1).result).toBe('error')
  })

  it('registers, verifies, revokes and reinstates through the pipeline', () => {
    const s = createInitialState(3, T0)
    const r = registerPersonnel(s, { name: 'Recruit Demo', service: 'enlisted', department: 'Logistics', validDays: 90, zones: ['CP-GA'] })
    expect(r.error).toBeUndefined()
    const p = s.personnel.find((x) => x.id === r.id)!
    expect(operatorVerify(s, 'CP-GA', p.credentialRef)!.result).toBe('granted')
    expect(updateCredential(s, p.id, 'revoke', 'test')).toBeNull()
    const denied = operatorVerify(s, 'CP-GA', p.credentialRef)!
    expect(denied.reason).toBe('revoked')
    const evt = s.events.find((e) => e.verificationId === denied.id)!
    expect(evt.truth).toBe('credential_failure')
    expect(evt.analysis).toBeTruthy()
    expect(updateCredential(s, p.id, 'reinstate')).toBeNull()
    expect(registerPersonnel(s, { name: '', service: 'officer', department: 'x', validDays: 10, zones: ['CP-GA'] }).error).toBe('err.nameLength')
  })
})

describe('incident management (human-in-the-loop)', () => {
  it('enforces the operator workflow', () => {
    const s = createInitialState(5, T0)
    generateManual(s, 'radar', 'unknown', 6)
    processPipeline(s)
    const inc = s.incidents[0]
    expect(inc).toBeTruthy()
    expect(inc.status).toBe('new')
    expect(applyOperatorAction(s, inc.id, { type: 'investigate' })).toBe('err.actionNotAllowed')
    expect(applyOperatorAction(s, inc.id, { type: 'acknowledge' })).toBeNull()
    expect(applyOperatorAction(s, inc.id, { type: 'note', text: 'Checked camera coverage' })).toBeNull()
    expect(applyOperatorAction(s, inc.id, { type: 'investigate' })).toBeNull()
    expect(applyOperatorAction(s, inc.id, { type: 'close', resolution: 'false_alarm' })).toBeNull()
    expect(inc.status).toBe('closed')
    expect(inc.notes).toHaveLength(1)
    expect(inc.history.map((h) => h.action)).toEqual(expect.arrayContaining(['create', 'acknowledge', 'note', 'investigate', 'close']))
  })
})
