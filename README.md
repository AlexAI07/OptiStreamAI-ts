# OptiStreamAI

An operational **data-quality, anomaly-detection, and incident-correlation system**
for video-streaming telemetry. It monitors events such as plays, errors, buffering,
latency, ad beacons, ingestion lag, and data-quality issues, then runs the full
operational workflow end to end:

> streaming-domain validation -> ML anomaly detection -> business KPI context ->
> incident correlation -> root-cause / remediation -> QA feedback -> rule/model improvement

The system runs entirely locally on generated telemetry, with **no backend,
accounts, or credentials required**.

---

## What it is

OptiStreamAI is a single-page web application (React + TypeScript + Vite) that
implements a complete data-quality and observability workflow for streaming
platforms. The data/business logic is fully separated from the UI under
`src/services/` and `src/data/`, so real model backends, a real ingestion bus,
and a real warehouse can be connected behind the existing interfaces.

## Problems it solves

- **Data integrity at scale.** Streaming platforms emit high-volume telemetry
  where malformed, duplicated, or late events corrupt KPIs. OptiStreamAI runs a
  deterministic validation rule pack on incoming events.
- **Late anomaly detection.** Traditional checks flag problems after they hurt
  users. OptiStreamAI forecasts expected KPI ranges (ARIMA-style) and scores
  multivariate deviations (IsolationForest-style) to surface issues early.
- **Alert noise / no correlation.** Individual anomalies are noisy.
  OptiStreamAI correlates related anomalies into incidents across pipeline layers.
- **No closed loop.** Investigations are usually lost. OptiStreamAI captures QA
  outcomes and feeds them back into rule-pack / model retraining decisions.

## Main features

- Real-time data-quality KPIs and a data-quality score over time.
- Ingestion-pipeline health monitoring with a live log.
- ARIMA-style forecasting with confidence bands and IsolationForest-style
  multivariate anomaly scoring, with per-feature contributions.
- Incident correlation across six pipeline layers with a correlation map.
- A QA feedback loop with lifecycle timeline and retrain / rule-pack actions.
- A global filter rail (date range, platform, region, stream type) applied to
  every module.
- A live simulation tick that appends new telemetry and re-runs the detectors
  every few seconds.

## Screens / modules

| Module | Route key | What it shows |
| --- | --- | --- |
| **Dashboard** | `dashboard` | Valid/rejected events, anomaly rate, data latency, active streams; data-quality score chart; per-stream health; recent data-issues table. |
| **Ingestion Monitoring** | `ingestion` | Active streams, avg throughput, avg lag, error rate; ingestion-throughput chart; per-stream health table; live ingestion log. |
| **Anomaly Detection Console** | `anomaly` | Anomaly counts, critical count, model confidence, streams affected; anomaly-score chart and ARIMA forecast/band chart; anomaly table; root-cause side panel with feature contributions. |
| **Incident Correlation Center** | `incidents` | Open incidents, critical count, avg duration, MTTR; correlation map across pipeline layers; correlated-events table; root-cause and remediation panel. |
| **Feedback Loop & Model Improvement** | `feedback` | Open reviews, awaiting retrain, model updates, closed loops; lifecycle timeline; feedback table; Mark resolved / Schedule retrain / Update rule pack actions. |

Navigation is in-page state (`src/App.tsx`); there is no router library and there
are no URL routes.

## Tech stack (actually used)

- **React 18.3.1** + **React DOM 18.3.1**
- **TypeScript 5.5.4**
- **Vite 5.4.8** with **@vitejs/plugin-react 4.3.1**
- **Recharts 2.12.7** (charts)
- **lucide-react 0.439.0** (icons)
- Hand-written CSS design system in `src/index.css` (no CSS framework)
- State via React Context + hooks (`src/services/store.ts`); no Redux/Zustand

There is **no backend, no database, and no external service dependency**. See
[docs/TECH_STACK.md](docs/TECH_STACK.md).

## Quick start

```bash
npm install
npm run dev
```

Open the URL Vite prints (default <http://localhost:5173>). The dev server is
configured to open the browser automatically (`vite.config.ts`).

Requires Node.js 18 or newer (built and verified on Node 24.16.0, npm 11.13.0).
Full steps and troubleshooting: [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Local development commands

| Command | Script (`package.json`) | Purpose |
| --- | --- | --- |
| `npm run dev` | `vite` | Start the dev server with HMR. |
| `npm run build` | `tsc && vite build` | Type-check, then build to `dist/`. |
| `npm run preview` | `vite preview` | Serve the production build locally. |
| `npm run lint` | `tsc --noEmit` | Type-check only. |
| `npm run typecheck` | `tsc --noEmit` | Same as lint (type-check only). |

There is **no unit-test runner configured** (no Jest/Vitest). A manual
data-layer smoke test exists at `scripts/smoke.ts`; see
[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) for how to run it.

## Build commands

```bash
npm run build     # tsc (strict) then vite build -> dist/
npm run preview   # serve dist/ locally
```

## Project folder structure

```
optistreamai/
├─ index.html                 Vite HTML entry
├─ package.json               Scripts + dependencies
├─ vite.config.ts             Vite config (port 5173, auto-open)
├─ tsconfig.json              TypeScript config (strict)
├─ tsconfig.node.json         TS config for vite.config.ts
├─ public/favicon.svg
├─ scripts/smoke.ts           Manual data-layer smoke test (not an npm script)
├─ docs/                      This documentation
└─ src/
   ├─ main.tsx                React entry; wraps App in SimulationProvider
   ├─ App.tsx                 Shell + in-page module switching
   ├─ index.css               Full CSS design system
   ├─ types/index.ts          All shared TypeScript types
   ├─ data/
   │  ├─ seed.ts              Deterministic PRNG (mulberry32)
   │  ├─ streams.ts           The 5 reference streams + filter dimensions
   │  ├─ anomalyProfiles.ts   Per-anomaly-type knowledge base
   │  └─ generators.ts        Telemetry generation + detector pass
   ├─ services/
   │  ├─ validation.ts        Deterministic validation rule pack
   │  ├─ anomalyDetection.ts  ARIMA forecast + IsolationForest scoring
   │  ├─ correlation.ts       Anomaly -> incident correlation
   │  ├─ feedback.ts          QA feedback items + lifecycle
   │  ├─ metrics.ts           Aggregation/filtering helpers
   │  └─ store.ts             React context store + live tick + actions
   ├─ components/
   │  ├─ ui/                  Card, KpiCard, Badge, StatusDot, Tabs
   │  ├─ charts/index.tsx     Recharts chart components
   │  └─ layout/              TopNav, FilterRail, PageHeader
   └─ pages/                  Dashboard, Ingestion, AnomalyDetection,
                              Incidents, Feedback
```

## Documentation

- [docs/INSTALLATION.md](docs/INSTALLATION.md) - prerequisites, install, run, build, fixes
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md) - all tunable values and where they live
- [docs/CONNECTING_SOURCES.md](docs/CONNECTING_SOURCES.md) - mock data today, real connectors (proposed)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - system design + Mermaid diagrams
- [docs/USAGE.md](docs/USAGE.md) - operating the app, example investigation workflow
- [docs/TECH_STACK.md](docs/TECH_STACK.md) - libraries and why
- [docs/API_AND_DATA_MODEL.md](docs/API_AND_DATA_MODEL.md) - types, schemas, service functions
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) - common problems and fixes
- [docs/EXTENDING_OPTISTREAMAI.md](docs/EXTENDING_OPTISTREAMAI.md) - add rules, detectors, widgets, connectors
- [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) - captured page/workflow screenshots ([docs/screenshots/](docs/screenshots/))

## Current limitations

- **Generated data only.** All telemetry is produced in-memory by
  `src/data/generators.ts` and the live tick in `src/services/store.ts`. There
  are no real data-source connectors (BigQuery, Pub/Sub, Kafka, etc.). See
  [docs/CONNECTING_SOURCES.md](docs/CONNECTING_SOURCES.md).
- **Statistical detectors, not trained models.** `forecastSeries` and
  `multivariateScore` are statistical implementations behind model-shaped
  interfaces. No trained ARIMA or IsolationForest is loaded.
- **No persistence.** State is in memory. Reloading the page reseeds the
  deterministic baseline; user actions (resolve, retrain, etc.) are not saved.
- **No backend or API**, no authentication, no multi-user support.
- **No automated tests** beyond the manual `scripts/smoke.ts` data-layer check.
- **No environment variables** are read by the app today; configuration is in
  source. See [docs/CONFIGURATION.md](docs/CONFIGURATION.md).
- **Notifications are visual only** (in-app log/badges); no Slack/email/webhook
  integration is implemented.
- **Desktop/laptop oriented** layout; not optimized for small screens.

## Research benchmark

The detection method, a labeled synthetic fault dataset generator and a
benchmark against standard baselines live in the Python repository
([AlexAI07/OptiStreamAI](https://github.com/AlexAI07/OptiStreamAI), see
`docs/BENCHMARK.md`).

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
