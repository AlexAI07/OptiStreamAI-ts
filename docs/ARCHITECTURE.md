# Architecture Guide

## High-level system architecture

OptiStreamAI is a **single-page React application** with no backend. A central
React Context store generates telemetry, runs the detection/correlation/feedback
services, and exposes the result to five page modules. The product-level data flow
(streaming events -> ingestion/normalization -> validation -> time-series storage
-> anomaly scoring/forecasting -> incident correlation -> dashboards -> QA feedback
-> rule/model improvement) is implemented in-process: "ingestion" and "time-series
storage" are the generator plus the in-memory store rather than external systems.

```mermaid
flowchart TB
  subgraph data["src/data (origin + knowledge)"]
    seed["seed.ts (PRNG)"]
    streams["streams.ts (5 streams)"]
    profiles["anomalyProfiles.ts"]
    gen["generators.ts (telemetry + detector pass)"]
  end

  subgraph services["src/services (business logic)"]
    val["validation.ts"]
    det["anomalyDetection.ts"]
    cor["correlation.ts"]
    fb["feedback.ts"]
    met["metrics.ts"]
    store["store.ts (Context + live tick + actions)"]
  end

  subgraph ui["src/components + src/pages (UI)"]
    layout["TopNav / FilterRail / PageHeader"]
    charts["charts (Recharts)"]
    pages["Dashboard / Ingestion / Anomaly / Incidents / Feedback"]
  end

  seed --> gen
  streams --> gen
  profiles --> gen
  gen --> store
  val --> gen
  det --> gen
  store --> det
  store --> cor
  cor --> fb
  store --> met
  store -->|useSim()| pages
  met --> pages
  charts --> pages
  layout --> pages
```

_Rendered PNG: [diagrams/system-architecture.png](diagrams/system-architecture.png)_

## Frontend architecture

- **Entry:** `src/main.tsx` mounts `<App />` wrapped in `<SimulationProvider>`
  (React 18 `createRoot`, `StrictMode`).
- **Shell:** `src/App.tsx` holds the active module in local state and renders one
  of five pages plus `TopNav` and `FilterRail`. There is no router; navigation is
  state-driven.
- **State:** `src/services/store.ts` is the single source of truth. It exposes a
  `useSim()` hook returning telemetry, derived datasets, filters, selections, and
  action functions. Derived datasets (anomalies with status, incidents, feedback)
  are recomputed with `useMemo`; user actions are stored as override maps so they
  survive the live re-derivation on each tick.
- **Presentation:** `src/components/ui` (Card, KpiCard, Badge, StatusDot, Tabs),
  `src/components/charts` (Recharts wrappers), `src/components/layout`. Styling is
  a hand-written CSS design system in `src/index.css` (CSS variables, no
  framework).
- **Pages:** each page reads `useSim()`, applies the active filters with helpers
  from `metrics.ts`, and renders KPIs, charts, and tables.

## Backend / API architecture

**None.** There is no server, no API routes, no database, and no authentication.
All computation happens in the browser. For production source integration, a thin
backend is recommended; see
[CONNECTING_SOURCES.md](CONNECTING_SOURCES.md).

## Data flow from ingestion to dashboard

```mermaid
flowchart LR
  A["Generated telemetry\ngenerators.ts + live tick"] --> B["RawEvent batch"]
  A --> C["SeriesPoint[] per stream"]
  B --> D["validateBatch()\nvalidation rule pack"]
  C --> E["forecastSeries()\nARIMA-style band"]
  C --> F["multivariateScore()\nIsolationForest-style"]
  D --> G["DataIssue[] (validation)"]
  E --> H["Anomaly[]"]
  F --> H
  H --> I["DataIssue[] (anomaly)"]
  H --> J["correlateIncidents()"]
  J --> K["Incident[]"]
  K --> L["buildFeedback()"]
  L --> M["FeedbackItem[]"]
  C --> N["aggregateSeries() + KPI calc\nmetrics.ts"]
  N --> O["Dashboard / Ingestion / Anomaly pages"]
  G --> O
  H --> P["Anomaly Detection page"]
  K --> Q["Incidents page"]
  M --> R["Feedback page"]
```

_Rendered PNG: [diagrams/data-flow.png](diagrams/data-flow.png)_

Notes:

- On load, `generateInitialData()` runs the whole left side once and seeds the
  store. On every tick (`TICK_MS = 4000`), the store creates one new `SeriesPoint`
  per stream, re-runs `forecastSeries` + `multivariateScore` on the new point, and
  may append a new anomaly (and its issue/log).
- Incidents and feedback are **derived** from the current anomaly list each render
  via `useMemo`, so they update automatically as anomalies arrive.

## Validation pipeline

File: `src/services/validation.ts`

1. `generateRawEvents()` (in `generators.ts`) produces a chronologically ordered
   raw-event batch per stream with ~6% deliberately invalid records.
2. `validateBatch(events)` runs `VALIDATION_RULES` in order against each event,
   tracking cross-event context (`seenIds` for duplicates, `lastTsByStream` for
   gaps). The first matching rule rejects the event and records the reason.
3. The result (`valid`, `rejected`, `failures[]`) is converted into `DataIssue`
   records (source `validation`) shown on the Dashboard.

Rules: missing required field, negative plays, out-of-range `buffer_ms`,
duplicate event, timestamp gap/skew. Thresholds are in
[CONFIGURATION.md](CONFIGURATION.md).

## Anomaly detection pipeline

File: `src/services/anomalyDetection.ts`

- **Univariate (ARIMA-style):** `forecastSeries(plays)` returns
  `predicted / lower / upper` using double-exponential smoothing with a residual
  prediction interval. A point outside `[lower, upper]` is a candidate anomaly.
- **Multivariate (IsolationForest-style):** `buildFeatureStats()` builds robust
  per-feature baselines; `multivariateScore(vec, stats)` returns a bounded 0..1
  score plus per-feature contributions (`plays_deviation`, `buffer_ms`,
  `latency_ms`, `error_count`, `ad_beacon_miss`, `ingest_lag`).
- **Decision:** an anomaly is created when the score crosses the threshold or the
  point is out of the forecast band. `severityFromScore()` maps the score to
  critical/high/medium/low. The anomaly type is taken from the active planted
  episode, or inferred from the dominant feature contribution. Type metadata
  (root cause, related code change, remediation, layers, model) comes from
  `src/data/anomalyProfiles.ts`.

## Incident correlation workflow

File: `src/services/correlation.ts`

```mermaid
flowchart TB
  A["Anomaly[]"] --> B["group by streamId"]
  B --> C["sort by ts, cluster anomalies within WINDOW (22 min)"]
  C --> D["per cluster: pick dominant anomaly (severity, score)"]
  D --> E["union affected layers + always add 'ML Model'"]
  D --> F["status from latest-anomaly age\n<18m open / <40m investigating / <75m mitigated / else resolved"]
  D --> G["deterministic id = INC-<hash(streamId+openedAt)>"]
  E --> H["Incident"]
  F --> H
  G --> H
  H --> I["anomalyToIncident map (anomaly.incidentId)"]
```

_Rendered PNG: [diagrams/incident-correlation.png](diagrams/incident-correlation.png)_

The deterministic id keeps a cluster's identity stable as it grows on live ticks,
which is what lets user status changes persist across re-correlation.

## QA feedback / model improvement loop

File: `src/services/feedback.ts`

```mermaid
flowchart LR
  I["Incident"] --> F["buildFeedback()"]
  F --> R{"dominant anomaly type in RETRAIN_TYPES?"}
  R -- yes --> M["modelUpdateRequired = true\n'Retrain model + update rule pack'"]
  R -- no --> N["modelUpdateRequired = false\n'rule thresholds confirmed'"]
  M --> S["status from incident status"]
  N --> S
  S --> T["lifecycle timeline\nopened -> QA assigned -> root cause -> retrain request -> closed"]
  T --> U["Feedback page"]
  U -->|user action| A1["Schedule retrain -> awaiting-retrain"]
  U -->|user action| A2["Update rule pack -> rule-updated"]
  U -->|user action| A3["Mark resolved -> closed + incident resolved"]
  A1 --> O["override maps in store.ts"]
  A2 --> O
  A3 --> O
  O -->|persist across ticks| F
```

_Rendered PNG: [diagrams/feedback-loop.png](diagrams/feedback-loop.png)_

Retrain-driving types are `Schema drift`, `Duplicate event`, `Missing ad beacon`,
and `CDN cache miss`. Feedback actions write to override maps in the store so they
survive the next derivation. Because there is no persistence layer, overrides are
lost on page reload.

## Key design properties

- **Pure services.** `validation`, `anomalyDetection`, `correlation`, `feedback`,
  and `metrics` are pure functions over plain data, making them reusable with a
  real data source and testable in isolation (see `scripts/smoke.ts`).
- **Single store, derived state.** Anomalies -> incidents -> feedback are derived,
  not stored separately, which keeps them consistent as live data arrives.
- **Deterministic baseline.** A fixed seed makes the initial dataset reproducible;
  only the live tick uses real randomness.
