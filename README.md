# MILITARY SENTINEL

**Integrated AI Military Surveillance & Situational Awareness System — simulator**

*Intelligence in Every Signal. Awareness in Every Mission.*

MILITARY SENTINEL is an academic engineering prototype. It simulates how a
defensive installation could bring radar, cameras, ground sensors and
personnel credential checks into one command-and-control picture, with AI
classification, multi-sensor data fusion and human-run incident management.

Everything in it is synthetic: the site, the coordinates, the radar
contacts, the camera scenes, the sensor readings and the personnel records.
It contains no weapons, targeting or engagement functions, and it never
tracks individual people.

**Live demo: <https://military-sentinel.pages.dev>.** It runs entirely in the
browser (see [browser-only mode](#browser-only-mode)), so there is nothing
to install, and it works on desktop, tablet and phone. Each visitor's
simulation is their own and is kept in their browser.

![Command Center](docs/screenshots/command-center.png)

More views: [radar](docs/screenshots/radar.png) ·
[cameras](docs/screenshots/cameras.png) ·
[SENTINEL ID](docs/screenshots/sentinel-id.png) ·
[data fusion](docs/screenshots/fusion.png) ·
[AI analytics](docs/screenshots/ai-analytics.png) ·
[incident review](docs/screenshots/incident.png) ·
[reports](docs/screenshots/reports.png) ·
[Arabic interface](docs/screenshots/command-center-ar.png)

---

## What you can do in it

| Module | Route | What works |
|---|---|---|
| Command Center | `#/` | Live status, scenario, counts of sensors, radar detections, camera events, credentials and alerts; 3D situational picture; alerts awaiting acknowledgement; AI summary; activity timeline; recent events; module health; system log |
| 3D Site | `#/site` | Fictional installation in React Three Fiber: perimeter, gates, roads, terrain, buildings, control tower, command center, radar station, camera and ground-sensor markers, fusion groups. Rotate, pan, zoom, reset, click a marker for details |
| Radar Monitoring | `#/radar` | Plan-position display with sweep, synthetic contacts (unknown moving object, vehicle-like object, environmental interference, no detection), start/stop, sweep log, detection history with ML predictions |
| Camera Surveillance | `#/cameras` | Six synthetic camera views (drawn scenes, not video), camera health, event classification, per-camera event history, operator test events |
| Sensor Network | `#/sensors` | Motion, vibration and environmental sensors on a map with reading, battery, health and last update; trigger a sensor event; fault and restore |
| SENTINEL ID | `#/sentinel-id` | Passive NFC-style credential simulation: directory, badge registration with unique credential reference, active/expired/revoked/suspended states, simulated checkpoint verification, invalid-credential handling, revoke/suspend/renew/reinstate, verification history |
| AI Analytics | `#/ai` | Live classifications with confidence and anomaly score, confusion matrix against synthetic ground truth, held-out model metrics, retraining, a feature playground, rule monitors |
| Data Fusion | `#/fusion` | Incoming observation stream, processing pipeline, correlation groups with explicit association levels and uncertainty, sector picture |
| Incidents | `#/incidents` | Queue and history; review, acknowledge, mark investigated, close with a resolution, operator notes, full audit trail |
| Simulation Control | `#/simulation` | Start, pause, reset, speed 0.5×–8×, six scenarios, manual event generator, bursts, device faults, reset history |
| Reports | `#/reports` | Totals, events by category/source/severity, sensor availability, credential and incident statistics, AI metrics; JSON and CSV export (browser) and SQLite export (backend) |
| Documentation | `#/docs` | In-app architecture, honesty legend, ethics constraints, run commands, backend-dependent features |

All modules read and write one shared simulation state. Starting a scenario
changes the radar, cameras, sensors, AI analysis, fusion, alerts and
incidents together.

English is the default language; the switch in the top bar changes the whole
interface to Arabic with right-to-left layout.

### Scenarios

1. **Normal Operations** – routine vehicles, staff badge taps, quiet sensors.
2. **Unknown Event** – an unidentified object approaches the north-east fence; radar, camera and ground sensor observe it independently.
3. **Environmental Disturbance** – weather raises clutter, wind-driven vibration and camera noise.
4. **Sensor Malfunction** – a camera degrades, a ground sensor drops out, readings become erratic.
5. **Multiple Independent Events** – several unrelated events in different sectors at once.
6. **Credential Verification Test** – expired, revoked, unregistered and wrong-checkpoint badge presentations.

Each scenario sets event rates, weather and a timed script of observations.
Changing it changes the data every module shows.

---

## Honesty: ML, rules and synthetic data

The interface labels every result with one of three badges, and the code
keeps them apart.

| Badge | Meaning | Where |
|---|---|---|
| **ML** | A prediction by a trained scikit-learn model | Event category and confidence (Random Forest on the backend, or Logistic Regression exported to the browser); anomaly score (Isolation Forest on the backend, diagonal Gaussian in the browser) |
| **RULE-BASED** | Deterministic logic written by hand | Severity, incident creation, checkpoint verification decisions, fusion gating and scoring, health monitors |
| **SYNTHETIC DATA** | Generated by the simulator | All radar, camera, sensor, credential and personnel data |

Model metrics are measured, never typed in. `python -m app.ml.train` writes
them to `backend/models/metrics.json` from a stratified 75/25 hold-out split
of a 6,000-row synthetic dataset that includes deliberate label noise. With
the default seed (20261217) the current files report:

| Model | Held-out result |
|---|---|
| Random Forest (backend) | accuracy 0.961, macro-F1 0.961 |
| Logistic Regression (browser and backend) | accuracy 0.948, macro-F1 0.948 |
| Isolation Forest anomaly detector (backend) | AUROC 0.907; flags 0.9% of normal and 72.4% of non-normal rows |
| Diagonal Gaussian anomaly detector (browser) | AUROC 0.988; flags 0.9% of normal and 80.5% of non-normal rows |

These numbers describe performance on synthetic data generated from the same
profiles the models were trained on. They say nothing about real sensors.
The AI page also shows live agreement between the models' predictions and the
synthetic ground truth of each generated event.

Categories: Normal activity, Unknown event, Environmental disturbance,
Sensor malfunction, Credential verification failure.

---

## Ethics constraints built into the design

- **No weapons, targeting or engagement.** The system observes, classifies and alerts; nothing acts on its own.
- **Human in the loop.** Incidents are opened by rules, but only the operator reviews, acknowledges, investigates or closes them. Close is disabled until an incident is acknowledged. Every decision is logged with the operator ID.
- **No tracking of people.** A badge is read only when presented at a checkpoint. There is no location history between verifications.
- **No identity association.** Credential verifications are never linked to radar or camera detections. Fusion shows them side by side with the label "Identity association: not established".
- **Uncertainty shown as uncertainty.** Fusion groups carry an association level (probable, possible, weak) computed from distance and time; the simulator's ground truth is shown only as a check of the fusion engine, and credential members are always "unverifiable".
- **Fictional everything.** Local grid coordinates (SIM E/N) on an invented site; names such as "Officer Demo 2"; credential references are random demo values, not cryptographic.

---

## Requirements

- Python 3.11 or later (developed on 3.13)
- Node.js 20.19 or later, or 22.12 or later (developed on 22)
- No paid APIs, no internet access at runtime

## Installation and running

### 1. Backend (FastAPI + scikit-learn + SQLite)

```bash
cd backend
```

```bash
python3 -m venv .venv
```

```bash
.venv/bin/pip install -r requirements.txt
```

On Windows use `.venv\Scripts\pip` and `.venv\Scripts\python` in place of
`.venv/bin/...`.

Trained models and the dataset are included. To regenerate them (about ten
seconds):

```bash
.venv/bin/python -m app.ml.train
```

Options: `--seed N`, `--samples-per-source N`, `--no-browser-export`.
Training also rewrites `frontend/src/ai/browser_model.json`, so rebuild the
frontend afterwards.

Start the API:

```bash
.venv/bin/uvicorn app.main:app --port 8000
```

The SQLite database is `backend/data/sentinel.db` unless the `SENTINEL_DB`
environment variable names another file. API docs: <http://localhost:8000/docs>.

### 2. Frontend (React + Vite)

```bash
cd frontend
```

```bash
npm install
```

Development server with hot reload (proxies `/api` to port 8000):

```bash
npm run dev
```

Open <http://localhost:5173>.

### 3. One-process mode

Build the frontend once and the backend serves it:

```bash
cd frontend && npm run build
```

```bash
cd ../backend && .venv/bin/uvicorn app.main:app --port 8000
```

Open <http://localhost:8000>.

### Browser-only mode

The frontend runs without the backend. It detects that the API is offline,
switches inference to the exported Logistic Regression model and the
Gaussian anomaly detector, and keeps state in the browser's localStorage.
The top bar shows which mode is active. Features that need the backend:

| Feature | Without backend |
|---|---|
| Random Forest and Isolation Forest inference | Browser Logistic Regression and Gaussian detector are used |
| Retraining and dataset regeneration | Unavailable; the AI page says the backend is needed |
| "Classify on backend" in the model playground | Disabled; the browser model still answers live |
| SQLite persistence and SQLite CSV/JSON export | Browser JSON/CSV export still works |
| `/api/reports/summary` and `/api/records/*` | Not needed by the UI; the Reports page computes from the shared state |

### Publishing online

The live demo is a static build of the frontend in browser-only mode,
hosted on Cloudflare Pages. To build the same thing:

```bash
cd frontend && VITE_BACKEND=none npm run build
```

`VITE_BACKEND=none` makes the app skip the API entirely, so a static host
never sees requests to `/api`. The app uses hash routes (`#/radar`), so no
rewrite rules are needed. Upload `frontend/dist` to any static host, for
example with Cloudflare's CLI:

```bash
npx wrangler pages deploy dist --project-name military-sentinel --branch main
```

`netlify.toml` holds the same build settings for Netlify.

---

## Tests

Backend API and model tests:

```bash
cd backend && .venv/bin/python -m pytest -q
```

Frontend unit tests (simulation engine, fusion, identity rules, browser
model parity) and type check:

```bash
cd frontend && npm test
```

```bash
cd frontend && npm run typecheck
```

End-to-end smoke test (58 checks across every page, button group, scenario,
credential state, export, Arabic RTL, persistence and console errors). It
needs Playwright with Chromium, and it resets history and registers a test
badge, so point the backend at a throwaway database:

```bash
cd frontend && npm install --no-save playwright && npx playwright install chromium
```

```bash
cd frontend && npm run build
```

```bash
cd backend && SENTINEL_DB=/tmp/sentinel-e2e.db .venv/bin/uvicorn app.main:app --port 8000
```

```bash
cd frontend && npm run e2e
```

---

## Architecture

```
 shared/event_profiles.json  ── one spec for synthetic feature distributions
        │                                  │
        ▼                                  ▼
 backend/app/ml/dataset.py          frontend/src/sim/generators.ts
 (training data)                     (live events, same profiles)
        │
        ▼
 backend/app/ml/train.py ──► models/*.joblib, metrics.json, browser_model.json

 Browser                                                     Backend (optional)
 ┌──────────────────────────────────────────────┐            ┌────────────────────┐
 │ sim/engine.ts  5 Hz tick, scenario scripts   │            │ FastAPI            │
 │   generators → event pipeline:               │  /api/ai   │  RandomForest      │
 │   received → analyzing → classified ─────────┼──────────► │  IsolationForest   │
 │   → fused (sim/fusion.ts)                    │            │                    │
 │   → escalated (sim/incidents.ts rules)       │  /api/sync │ SQLite             │
 │   identity.ts (SENTINEL ID rules)            │ ─────────► │  events, incidents,│
 │ store/useSim.ts  Zustand + immer + persist   │            │  personnel, verifs,│
 │ pages/*  read the one shared state           │            │  audit log         │
 └──────────────────────────────────────────────┘            └────────────────────┘
```

Details, data model, fusion maths and design decisions are in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Project layout

```
military-sentinel/
├── README.md
├── docs/ARCHITECTURE.md
├── shared/event_profiles.json      synthetic feature profiles (single source of truth)
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                 FastAPI app, health, serves frontend/dist
│   │   ├── config.py               paths, SENTINEL_DB, defaults
│   │   ├── schemas.py              Pydantic models
│   │   ├── db.py                   SQLite storage (idempotent upserts)
│   │   ├── routers/ai.py           /api/ai/model, classify, retrain, dataset
│   │   ├── routers/data.py         /api/sync, reports/summary, export, records, admin/reset-history
│   │   └── ml/                     features, dataset generator, training, inference service
│   ├── data/synthetic_events.csv   generated training dataset (6,000 rows)
│   ├── models/                     trained models and measured metrics.json
│   └── tests/test_api.py
└── frontend/
    ├── e2e/smoke.cjs               Playwright end-to-end smoke test
    └── src/
        ├── sim/                    simulation engine: world, scenarios, generators, fusion, identity, incidents
        ├── store/                  shared state (Zustand), simulation clock
        ├── ai/                     browser model and its exported parameters
        ├── services/               API client, backend bridge, exports
        ├── components/             UI kit, shell, 3D scene, radar scope, camera feed, maps, charts
        ├── pages/                  one file per module
        ├── i18n/                   English and Arabic strings
        └── lib/                    colors, formatting, summaries, activity text
```

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status, database counts, loaded model version |
| GET | `/api/ai/model` | Model card and held-out metrics |
| POST | `/api/ai/classify` | Classify feature vectors (`random_forest` or `logistic_regression`) with anomaly scores |
| POST | `/api/ai/retrain` | Regenerate the dataset with a seed and retrain |
| GET | `/api/ai/dataset` | Dataset summary and sample rows |
| POST | `/api/sync` | Upsert events, incidents, personnel, verifications and audit records |
| GET | `/api/reports/summary` | Aggregates from SQLite |
| GET | `/api/export/{table}?format=csv\|json` | Export a table |
| GET | `/api/records/{table}` | Read recent records |
| POST | `/api/admin/reset-history` | Clear event history (personnel kept) |

---

## Limitations

- All data is synthetic; the models have never seen real sensor output and their metrics do not transfer to it.
- Camera views are drawn scenes, not video, and no computer-vision model runs on them; camera events are classified from synthetic telemetry features like every other source.
- The SENTINEL ID badge is simulated. No radio, NFC or cryptographic protocol is implemented; fingerprints are demo hashes.
- The 3D site is a stylised fictional layout, not a survey of any real place.
- Single operator, no authentication. It is a demonstration, not a deployable system.
