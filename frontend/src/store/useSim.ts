// Global simulation store. Every page reads the same state, and every action
// goes through the pure engine functions in src/sim, so radar, cameras,
// sensors, AI, fusion, incidents and reports always agree with each other.

import { create } from 'zustand'
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import * as engine from '../sim/engine'
import { applyOperatorAction, type OperatorAction } from '../sim/incidents'
import { createInitialState, LIMITS, logActivity, STATE_VERSION, type DirtySets, type SimData } from '../sim/state'
import type { Analysis, BackendStatus, Category, InferenceMode, Lang, ScenarioId, Source } from '../types'
import { clock } from './clock'

export interface Actions {
  tick: (dtRealMs: number) => void
  setRunning: (running: boolean) => void
  setSpeed: (speed: number) => void
  setScenario: (id: ScenarioId) => void
  resetSimulation: () => void
  resetHistory: () => void
  generateManual: (source: Source, category: Category, count: number, credentialKind?: engine.CredentialKind) => number
  generateBurst: (count: number) => number
  triggerSensor: (id: string, category: Category) => boolean
  triggerCamera: (id: string, category: Category) => boolean
  restoreDevice: (id: string) => void
  setRadarEnabled: (enabled: boolean) => void
  registerPersonnel: (input: engine.RegisterInput) => { error?: string; id?: string }
  updateCredential: (id: string, action: 'revoke' | 'reinstate' | 'renew' | 'suspend', reason?: string) => string | null
  operatorVerify: (checkpointId: string, ref: string) => ReturnType<typeof engine.operatorVerify>
  randomUnregisteredRef: () => string
  incidentAction: (id: string, action: OperatorAction) => string | null
  setInference: (mode: InferenceMode) => void
  setBackendAlgorithm: (alg: 'random_forest' | 'logistic_regression') => void
  setOperator: (name: string) => void
  setLang: (lang: Lang) => void
  setBackend: (status: BackendStatus, modelVersion?: string) => void
  applyBackendResults: (results: { id: string; analysis: Analysis }[]) => void
  fallbackToBrowser: (ids: string[]) => void
  clearDirty: (sent: DirtySets) => void
  markAllPersonnelDirty: () => void
}

export type Store = SimData & Actions

// Debounced localStorage writer: serialising ~1 MB on every 200 ms tick would be
// wasteful, so the latest state is written at most every 2.5 s and on page hide.
function throttledStorage(): PersistStorage<SimData> {
  let pending: { name: string; value: StorageValue<SimData> } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const flush = () => {
    timer = null
    if (!pending) return
    const { name, value } = pending
    pending = null
    try {
      localStorage.setItem(name, JSON.stringify(value))
    } catch {
      // quota exceeded: keep a slimmer copy rather than nothing
      try {
        const slim = { ...value, state: { ...value.state, events: value.state.events.slice(0, 250), activity: value.state.activity.slice(0, 100) } }
        localStorage.setItem(name, JSON.stringify(slim))
      } catch {
        /* storage unavailable (private mode / sandbox): run in memory only */
      }
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  }
  return {
    getItem: (name) => {
      try {
        const raw = localStorage.getItem(name)
        return raw ? (JSON.parse(raw) as StorageValue<SimData>) : null
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      pending = { name, value }
      if (!timer) timer = setTimeout(flush, 2500)
    },
    removeItem: (name) => {
      try {
        localStorage.removeItem(name)
      } catch {
        /* ignore */
      }
    },
  }
}

const S = (d: unknown) => d as SimData

export const useSim = create<Store>()(
  persist(
    immer((set) => ({
      ...createInitialState(),
      tick: (dt) =>
        set((d) => {
          engine.tick(S(d), dt)
        }),
      setRunning: (running) => set((d) => engine.setRunning(S(d), running)),
      setSpeed: (speed) => set((d) => engine.setSpeed(S(d), speed)),
      setScenario: (id) => set((d) => engine.setScenario(S(d), id)),
      resetSimulation: () => set((d) => engine.resetSimulation(S(d))),
      resetHistory: () => set((d) => engine.resetHistory(S(d))),
      generateManual: (source, category, count, kind) => {
        let n = 0
        set((d) => {
          n = engine.generateManual(S(d), source, category, count, kind)
        })
        return n
      },
      generateBurst: (count) => {
        let n = 0
        set((d) => {
          n = engine.generateBurst(S(d), count)
        })
        return n
      },
      triggerSensor: (id, category) => {
        let ok = false
        set((d) => {
          ok = engine.triggerSensor(S(d), id, category)
        })
        return ok
      },
      triggerCamera: (id, category) => {
        let ok = false
        set((d) => {
          ok = engine.triggerCamera(S(d), id, category)
        })
        return ok
      },
      restoreDevice: (id) => set((d) => engine.restoreDevice(S(d), id)),
      setRadarEnabled: (enabled) => set((d) => engine.setRadarEnabled(S(d), enabled)),
      registerPersonnel: (input) => {
        let out: { error?: string; id?: string } = {}
        set((d) => {
          out = engine.registerPersonnel(S(d), input)
        })
        return out
      },
      updateCredential: (id, action, reason) => {
        let err: string | null = null
        set((d) => {
          err = engine.updateCredential(S(d), id, action, reason)
        })
        return err
      },
      operatorVerify: (cp, ref) => {
        let v: ReturnType<typeof engine.operatorVerify> = null
        set((d) => {
          v = engine.operatorVerify(S(d), cp, ref)
        })
        return v ? JSON.parse(JSON.stringify(v)) : null
      },
      randomUnregisteredRef: () => {
        let r = ''
        set((d) => {
          r = engine.randomUnregisteredRef(S(d))
        })
        return r
      },
      incidentAction: (id, action) => {
        let err: string | null = null
        set((d) => {
          err = applyOperatorAction(S(d), id, action)
        })
        return err
      },
      setInference: (mode) =>
        set((d) => {
          d.settings.inference = mode
          logActivity(S(d), 'ai', 'act.inference', { mode })
        }),
      setBackendAlgorithm: (alg) =>
        set((d) => {
          d.settings.backendAlgorithm = alg
          logActivity(S(d), 'ai', 'act.algorithm', { alg })
        }),
      setOperator: (name) =>
        set((d) => {
          d.settings.operator = name.trim().slice(0, 24) || 'OPERATOR-01'
        }),
      setLang: (lang) =>
        set((d) => {
          d.settings.lang = lang
        }),
      setBackend: (status, modelVersion) =>
        set((d) => {
          const was = d.backend.status
          d.backend.status = status
          d.backend.lastCheck = Date.now()
          if (modelVersion) d.backend.modelVersion = modelVersion
          if (was !== status && was !== 'unknown') logActivity(S(d), 'system', status === 'online' ? 'act.backendOnline' : 'act.backendOffline')
          // (re)connected: push the full credential registry so SQLite mirrors it
          if (status === 'online' && was !== 'online') d.dirty.personnel = d.personnel.map((p) => p.id)
        }),
      applyBackendResults: (results) => set((d) => engine.applyBackendResults(S(d), results)),
      fallbackToBrowser: (ids) => set((d) => engine.fallbackToBrowser(S(d), ids)),
      clearDirty: (sent) =>
        set((d) => {
          for (const k of Object.keys(sent) as (keyof DirtySets)[]) {
            const done = new Set(sent[k])
            d.dirty[k] = d.dirty[k].filter((id) => !done.has(id))
          }
        }),
      markAllPersonnelDirty: () =>
        set((d) => {
          d.dirty.personnel = d.personnel.map((p) => p.id)
        }),
    })),
    {
      name: 'military-sentinel-state',
      version: STATE_VERSION,
      storage: throttledStorage(),
      partialize: (s) => {
        // functions are dropped by JSON; backend status is transient
        const { backend: _backend, ...rest } = s as Store
        void _backend
        return rest as unknown as SimData
      },
      migrate: () => createInitialState() as never,
      merge: (persisted, current) => {
        const p = persisted as Partial<SimData> | undefined
        if (!p || p.version !== STATE_VERSION) return current
        return { ...current, ...p, backend: current.backend, dirty: { ...current.dirty, ...p.dirty } }
      },
    },
  ),
)

// First visit: start the default scenario so the command center is live.
if (typeof window !== 'undefined') {
  const first = (() => {
    try {
      return !localStorage.getItem('military-sentinel-state')
    } catch {
      return true
    }
  })()
  if (first) {
    useSim.setState((d) => {
      d.running = true
      logActivity(S(d), 'system', 'act.boot')
    })
  }
}

// Read-only snapshot hook for the end-to-end test (e2e/smoke.cjs) and for
// inspecting the shared state from the browser console.
if (typeof window !== 'undefined') {
  ;(window as unknown as { __sentinel: unknown }).__sentinel = {
    snapshot: () => JSON.parse(JSON.stringify(useSim.getState())) as SimData,
  }
}

/** Simulation loop: 5 Hz fixed real-time tick; animations interpolate between ticks via clock. */
export function startSimulationLoop(): () => void {
  let last = performance.now()
  const id = setInterval(() => {
    const now = performance.now()
    const dt = now - last
    last = now
    const st = useSim.getState()
    st.tick(dt)
    const after = useSim.getState()
    clock.lastTickWall = now
    clock.simTimeAtTick = after.simTime
    clock.running = after.running
    clock.speed = after.speed
  }, 200)
  return () => clearInterval(id)
}

export const EVENT_LIMIT = LIMITS.events
