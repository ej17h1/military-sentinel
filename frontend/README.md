# MILITARY SENTINEL — frontend

React 19, Vite, TypeScript, Tailwind CSS 4, React Three Fiber and Recharts.
The whole simulation runs here; the FastAPI backend in `../backend` is
optional and adds scikit-learn Random Forest / Isolation Forest inference,
retraining and SQLite storage.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. `/api` is proxied to http://127.0.0.1:8000; if
nothing answers there, the app runs in browser-only mode with the exported
Logistic Regression model.

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Type check and production build into `dist/` (served by the backend at `/`) |
| `npm test` | Unit tests for the simulation engine, fusion, credentials, incidents and browser model |
| `npm run typecheck` | TypeScript only |
| `npm run e2e` | End-to-end smoke test against http://localhost:8000 (needs Playwright with Chromium) |

See the project [README](../README.md) and
[architecture notes](../docs/ARCHITECTURE.md).
