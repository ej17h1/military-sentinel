# MILITARY SENTINEL — Architecture

This document explains how the simulator is put together: where data comes
from, how one event travels through the system, which parts are machine
learning and which are rules, and why the main design decisions were made.
For installation and running, see the [README](../README.md).

## 1. Design goals

1. **One shared state.** Every page reads the same simulation state, so a
   scenario change is visible everywhere at once.
2. **Data tied to state.** Every number on screen comes from a generated
   event, a device, a record or a measured metric. Randomness exists only
   inside the generators, drawn from a seeded RNG that is stored in the state.
3. **Honest AI.** Trained models are labelled ML; hand-written logic is labelled
   rule-based; generated data is labelled synthetic. Metrics come from a
   held-out test set and are written by the training script.
4. **Human decisions.** The system raises and orders incidents; only the
   operator changes their status.
5. **No tracking of people.** Credential checks are point events at a
   checkpoint, never linked to sensor detections.
6. **Works offline.** The frontend runs on its own; the backend adds stronger
   models, SQLite persistence and server exports.

## 2. Components

```
┌──────────────────────────── Browser (React 19 + Vite) ────────────────────────────┐
│                                                                                     │
│  pages/*  ──read──►  store/useSim.ts (Zustand + immer, persisted to localStorage)   │
│     │                     ▲                                                         │
│     └── operator actions ─┘ (store actions call pure engine functions)             │
│                                                                                     │
│  sim/engine.ts   tick() at 5 Hz × speed                                             │
│   ├─ scenarios.ts    rates, weather and timed scripts for the six scenarios         │
│   ├─ generators.ts   synthetic radar / camera / ground / credential observations    │
│   ├─ world.ts        fictional site: buildings, devices, sectors, local grid        │
│   ├─ identity.ts     SENTINEL ID rules: status, checkpoint verification             │
│   ├─ fusion.ts       correlation groups (rule-based)                                │
│   └─ incidents.ts    severity rules, incident creation, operator workflow           │
│                                                                                     │
│  ai/browserModel.ts  Logistic Regression + Gaussian anomaly (weights exported       │
│                      from scikit-learn into browser_model.json)                     │
│  services/bridge.ts  health polling, backend inference, record sync                 │
│  services/export.ts  JSON / CSV reports generated in the browser                    │
└──────────────────────────────────────┬──────────────────────────────────────────────┘
                                       │ HTTP (optional)
┌──────────────────────────── Backend (FastAPI + Pydantic) ───────────────────────────┐
│  routers/ai.py    model card, classify, retrain, dataset                            │
│  routers/data.py  sync (idempotent upserts), summary, export, records, reset        │
│  ml/service.py    loads RandomForest, LogisticRegression, IsolationForest           │
│  db.py            SQLite: events, incidents, personnel, verifications, audit_log    │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

## 3. Synthetic data: one specification, two users

`shared/event_profiles.json` describes, for each source and category, the
distribution of every telemetry feature (signal strength, noise level,
duration, speed, size, track continuity, sensor health, dropout rate, weather
index, perimeter proximity, credential failure).

- `backend/app/ml/dataset.py` samples it to build the training set
  (`backend/data/synthetic_events.csv`, 1,500 rows per source, 6,000 in total,
  with a small share of deliberately flipped labels).
- `frontend/src/sim/generators.ts` samples the same profiles to create live
  events, shifted by the scenario's conditions (for example weather).

Every generated event carries its **synthetic ground truth** (`truth`
category, and for physical objects a `syntheticObjectId`). The models never
see it. It is used only to score predictions and to check the fusion engine,
and the interface labels it as synthetic truth.

## 4. The life of an event

```
generated ─► received ─► analyzing ─► classified ─► fused ─┬─► escalated (incident opened or updated)
                                                            └─► logged
```

1. **Generated.** On each tick the engine accumulates simulated time
   (real time × speed, whole milliseconds) and asks each scenario and device
   whether to emit. A radar sweep, a camera activity, a sensor trigger, a badge
   tap or a scripted scenario step produces an observation with telemetry,
   location (local grid metres) and truth.
2. **Analyzing.** If the backend is online and inference mode allows it, the
   bridge sends waiting events (up to 200 at a time, every 400 ms) to
   `POST /api/ai/classify`. Otherwise, or if a request fails, the browser model
   classifies them immediately. The result records which engine produced it.
3. **Classified.** Category, class probabilities, confidence and anomaly score
   are attached.
4. **Fused.** `fusion.ts` assigns the event to a correlation group (section 6).
5. **Escalated or logged.** `incidents.ts` computes a severity by rule and
   opens or updates an incident for anything above *info*.

Devices have health. A faulted camera or sensor emits malfunction telemetry;
an offline one emits nothing, which shows up in availability statistics.

## 5. AI analysis

| Model | Where it runs | Role | Labelled |
|---|---|---|---|
| RandomForestClassifier (120 trees, depth 10) | Backend | Event category | ML · Random Forest |
| Multinomial Logistic Regression (with standard scaling) | Backend and browser | Event category | ML · Logistic Regression / ML · Browser LR |
| IsolationForest (200 trees), fitted on normal rows | Backend | Anomaly score | ML |
| Diagonal Gaussian on normal rows, threshold at the 99th percentile | Browser | Anomaly score | ML |

The browser model is the same scikit-learn Logistic Regression: training
exports its coefficients, intercepts and scaler to
`frontend/src/ai/browser_model.json`, and `browserModel.ts` reproduces the
prediction. A unit test checks that it matches scikit-learn's own predictions
on exported reference rows.

Metrics in `backend/models/metrics.json` come from a stratified 75/25
hold-out split. The AI page shows them next to live figures: a confusion
matrix and agreement rate of recent predictions against synthetic truth.

What is **not** ML, and is labelled rule-based: severity, incident creation,
checkpoint decisions, fusion, and the health monitors on the AI page (event
rate, alert rate, analysis backlog).

## 6. Multi-sensor data fusion

Fusion is deterministic and rule-based. For an incoming event and each open
group:

```
score = exp(−distance / 180 m) × exp(−time gap / 60 s) × compatibility
```

- Gates: no association beyond 220 m or 90 s.
- Compatibility: 1.0 for matching AI categories; 0.6 for unknown versus
  environmental; 0.5 for other mismatches; 0.8 for credential verifications
  (co-location only); malfunctions only join a group about the same device.
- The event joins the best-scoring group if the score is at least 0.2;
  otherwise it starts a new one. Groups close after 120 s without new members.

Each membership records an **association level**: *probable* (score ≥ 0.6),
*possible* (≥ 0.35) or *weak*; the first member is the *origin*. A group's
fused category is the confidence-weighted vote of its members.

A group means "these observations happened close together in space and
time". It never means "these observations are the same object or person".
To show how good the grouping is, each membership also carries a
**truth link** computed from the simulator's ground truth: *same object*,
*different object* or *unverifiable*. It is shown as a check of the engine,
marked synthetic. Credential members are always *unverifiable*, and the
interface states "Identity association: not established" for them.

## 7. SENTINEL ID

A badge holds a credential reference such as `SID-3689-275E`. It is a passive
NFC-style card with no battery, so it can only be read when presented to a
reader. The simulator models exactly that and nothing more.

Checkpoint verification (`identity.ts → evaluateCredential`), in order:

1. Reader health below 30% → **error** (reader fault).
2. Reference not registered → **denied** (unknown credential).
3. Credential expired, revoked or suspended → **denied** with that reason.
   Expiry is computed from the expiry date and the simulation clock.
4. Checkpoint not in the badge's authorised list → **denied** (zone not authorised).
5. Otherwise → **granted**.

Each verification becomes a credential-source event. Denials are classified
as *Credential verification failure*; reader faults as *Sensor malfunction*.
Operators can register badges (unique reference and demo fingerprint), revoke,
suspend, renew and reinstate; every change is written to the audit log.

There is deliberately no location history, no continuous badge signal and no
link from a verification to any radar or camera detection.

## 8. Incidents and the human in the loop

Severity rules:

| Category | Severity |
|---|---|
| Normal activity | info; low if the anomaly detector flags it |
| Environmental disturbance | low; medium if the weather index exceeds 0.85 |
| Sensor malfunction | medium; high if the device's health is below 30% |
| Credential verification failure | medium; high if a revoked credential was presented |
| Unknown event | medium; high near the fence with confidence above 0.6; critical if its group spans three or more sensor sources |

Events above *info* open an incident or update a matching open one (same
fusion group, same faulty device, or repeated failures at the same checkpoint
within two minutes). Severity only rises while an incident is open.

Operator workflow, enforced in `incidents.ts`:

```
new ──acknowledge──► acknowledged ──investigate──► investigated
                          │                              │
                          └──────────── close ◄──────────┘
```

Review and notes are allowed at any time. Close requires a resolution code.
Every action is stored in the incident history with the operator ID and in
the audit log. Nothing in the system changes an incident's status by itself.

## 9. State, persistence and synchronisation

- **Store.** `useSim.ts` holds the whole simulation in one Zustand store with
  immer. Engine functions are pure mutations of that state, which keeps them
  unit-testable without React.
- **Clock.** The simulation clock advances by whole milliseconds; pausing
  freezes it, and speed scales it.
- **Browser persistence.** The state is saved to localStorage, debounced by
  2.5 s and flushed when the page is hidden or closed, so a reload continues
  where it left off. Lists are capped (for example the most recent events) to
  keep the state small.
- **Backend sync.** Every 2.5 s the bridge posts new or changed events,
  incidents, personnel, verifications and audit records to `POST /api/sync`.
  The server upserts by ID, so repeating a batch is harmless. Timestamps are
  stored as whole epoch milliseconds.
- **Reset.** "Reset history" clears events, incidents, verifications and
  fusion groups in the browser and in SQLite, and keeps personnel and devices.
  "Reset simulation" stops the run and restores the devices, clock, weather
  and random seed; logged history stays until history is reset.

## 10. Frontend structure

| Folder | Contents |
|---|---|
| `sim/` | Engine, world model, scenarios, generators, fusion, identity, incidents, seeded RNG |
| `store/` | Shared Zustand store and simulation clock |
| `ai/` | Browser model and its exported parameters |
| `services/` | API client, backend bridge, export helpers |
| `components/ui` | Panels, badges, tags, buttons, segmented controls, empty states, drawer |
| `components/layout` | Shell: navigation, top bar, status footer, toasts |
| `components/three` | React Three Fiber site scene (lazy-loaded) with WebGL fallback to a 2D map |
| `components/radar`, `camera`, `map`, `charts` | Canvas radar scope, synthetic camera scenes, 2D maps, chart styles |
| `pages/` | One file per module |
| `i18n/` | English and Arabic dictionaries; Arabic is type-checked to have every English key |

Arabic switches the document to `dir="rtl"`, uses IBM Plex Sans Arabic, mirrors
the layout with logical CSS properties, and keeps identifiers, times and
instrument overlays left-to-right.

## 11. Verification

| Suite | Command | Covers |
|---|---|---|
| Backend | `cd backend && .venv/bin/python -m pytest -q` | Health, classification and input validation, measured model metrics, sync and report round trip, fractional browser timestamps, dataset determinism, browser-export maths |
| Frontend unit | `cd frontend && npm test` | Browser model parity with scikit-learn, engine determinism, full pipeline, scenario effects, agreement with synthetic truth, history reset, fusion decay and grouping, credentials never identity-linked, credential states and lifecycle, incident workflow |
| Types | `cd frontend && npm run typecheck` | TypeScript across the app and the i18n dictionaries |
| End to end | `node e2e/smoke.cjs http://localhost:8000` | 58 checks in a real browser: every route, scenario switching, shared state, ML engine, credential states, registration, incident workflow, exports, Arabic RTL, history reset, persistence, console errors |
