# OptiStreamAI

An operational **data-quality, anomaly-detection & incident-correlation** system
for video-streaming telemetry. It is a complete, working system (not a marketing
site) that runs the full OptiStreamAI workflow end to end:

> streaming-domain validation → ML anomaly detection → business KPI context →
> incident correlation → root-cause / remediation → QA feedback & model improvement

It runs entirely locally on generated telemetry, with **no backend, accounts or
credentials required**.

---

## Quick start

```bash
npm install
npm run dev
```

Then open the URL Vite prints (default <http://localhost:5173>).

Other scripts:

```bash
npm run build     # type-check (tsc) + production build to /dist
npm run preview   # serve the production build
npm run lint      # tsc --noEmit (type check)
```

Requires Node.js 18+.

---

## Modules

The top navigation maps to the five core modules; the left rail filters every
view by **Date Range, Platform, Region, Stream Type**.

| Module | What it shows |
| --- | --- |
| **Dashboard** | Real-time DQ health: valid/rejected events, anomaly rate, data latency, active streams; data-quality score chart; stream health; recent data-issues table. |
| **Ingestion** | Active streams, avg throughput, avg lag, error rate; ingestion-throughput chart; per-stream health table; live ingestion log (healthy / critical). |
| **Anomaly Detection** | Anomalies, critical count, model confidence, streams affected; anomaly-score chart **and** ARIMA forecast/confidence-band chart; anomaly table; side panel with root-cause hypothesis, summary and **feature contributions**. |
| **Incidents** | Open incidents, critical count, avg duration, MTTR; **correlation map** across Data Source → Ingestion → Validation → ML Model → API → Dashboard; correlated-events table; root-cause / related-code-change / remediation panel. |
| **Feedback** | Open reviews, awaiting retrain, model updates, closed loops; lifecycle **timeline** (anomaly opened → QA assigned → root cause → retrain request → closed); feedback table; actions: **Mark resolved**, **Schedule retrain**, **Update rule pack**. |

The five reference streams: **US-East HVOD, EU-Live, LATAM FAST, Mobile AVOD,
CTV Premium**. Detected anomaly types: CDN cache miss, ETL delay, timestamp gap,
duplicate event, missing ad beacon, buffering spike, regional outage, schema drift.

A **LIVE** ticker appends new telemetry every few seconds; the detectors run on
each new point, so new anomalies, incidents and feedback items appear in real time.

---

## Architecture

```
src/
├─ types/                 Domain model (streams, series, anomalies, incidents, feedback)
├─ data/
│  ├─ seed.ts             Deterministic PRNG (stable initial dataset)
│  ├─ streams.ts          The 5 reference streams + filter dimensions
│  ├─ anomalyProfiles.ts  Per-anomaly-type knowledge base (layers, root cause, remediation)
│  └─ generators.ts       Telemetry generation + plants anomalies, then runs detectors
├─ services/              data/business logic, fully separated from UI
│  ├─ validation.ts       Deterministic rule pack (required fields, negative plays,
│  │                       out-of-range buffer_ms, duplicate event, timestamp gap/skew)
│  ├─ anomalyDetection.ts ARIMA forecast + IsolationForest-style multivariate scoring
│  ├─ correlation.ts      Groups anomalies into incidents by stream + time window
│  ├─ feedback.ts         Builds QA feedback items + lifecycle timeline
│  ├─ metrics.ts          Aggregation / filtering helpers
│  └─ store.ts            In-memory store (React context) + live simulation tick + actions
├─ components/            ui/ (cards, badges, tabs), charts/ (Recharts), layout/ (nav, rail)
├─ pages/                 Dashboard, Ingestion, AnomalyDetection, Incidents, Feedback
└─ App.tsx
```

**Stack:** React + TypeScript + Vite · Recharts · lucide-react · hand-rolled CSS
design system (no UI framework dependency).

### Detection engine (pluggable model backends)

The detectors in `services/anomalyDetection.ts` are statistical implementations
computed on the live time series, behind interfaces that mirror production models:

- `forecastSeries()` returns `predicted / lower / upper` exactly like a
  `statsmodels` **ARIMA** `predicted_mean` + `conf_int`. It uses
  double-exponential smoothing with a residual prediction interval, and a trained
  ARIMA backend drops in without changing any caller.
- `multivariateScore()` returns a bounded **IsolationForest**-style score plus
  per-feature contributions (like SHAP attribution). It uses robust per-feature
  z-score aggregation, and a trained `IsolationForest` drops in behind the same
  return shape.

`data/generators.ts` deliberately *plants* anomaly episodes and then lets the
detectors **independently flag them**, so surfaced anomalies are genuine detector
output, not hardcoded.

The deterministic validator (`services/validation.ts`) runs its rule pack over a
generated raw-event batch (with intentionally malformed records) to produce the
rejection counts and validation issues.

---

## Notes

- All data is generated in-memory on load; reloading reseeds the deterministic
  baseline and restarts the live tick.
- The system implements the full operational workflow with clean service/data
  separation, so production model backends, a live ingestion bus (Pub/Sub/Kafka)
  and a warehouse (BigQuery/Snowflake) plug in behind the existing service
  interfaces.
