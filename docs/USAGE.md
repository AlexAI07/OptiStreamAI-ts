# Usage Guide

This guide explains how to operate OptiStreamAI: navigating modules, using
filters, reading each screen, and running an end-to-end investigation. It reflects
the actual UI in `src/pages` and `src/components`.

## Start the app

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. A **LIVE** indicator in the top bar shows the clock
and confirms the simulation tick is running (new data arrives every ~4 seconds).

## Navigating the modules

The top navigation (`src/components/layout/TopNav.tsx`) switches between five
modules. Selection is in-page state; there are no URLs/bookmarks per module.

1. **Dashboard** - overall data-quality health.
2. **Ingestion** - pipeline health and live log.
3. **Anomaly Detection** - detector output and root-cause detail.
4. **Incidents** - correlated incidents and remediation.
5. **Feedback** - QA loop and model-improvement actions.

## Using filters

The left **filter rail** (`FilterRail.tsx`) applies to every module:

- **Date Range:** Last 1h / 3h / 6h / 24h (default 6h). Controls how much history
  KPIs, charts, and tables include.
- **Platform:** Web / Mobile / CTV / Roku (or All).
- **Region:** US-East / US-West / EU / LATAM / Global (or All).
- **Stream Type:** HVOD / Live / FAST / AVOD / Premium (or All).

Filters are combined with AND. The active filters are echoed in each page header.
Use **Reset filters** to return to defaults. With the five reference streams, each
non-`all` filter typically narrows to a single stream, which is useful for
focusing an investigation.

## Reading the Dashboard

KPI cards (`src/pages/Dashboard.tsx`):

- **Valid Events** - sum of validated events in range; the footer shows the
  average data-quality score.
- **Rejected Events** - sum of rejected events; footer shows reject percentage.
- **Anomaly Rate** - percentage of evaluated minutes with anomaly score >= 0.6.
- **Data Latency** - average latency over the last 5 minutes (ms).
- **Active Streams** - streams currently reporting (not offline).

Below the KPIs:

- **Data Quality Score** chart - composite 0..100 score over time; the dashed line
  marks the 90 target.
- **Stream Health** - per-stream status (healthy / degraded / critical) and latest
  DQ score.
- **Recent Data Issues** table - validation rejections and detected anomalies with
  time, severity, type, stream, root cause, source, and status. Use **Resolve** to
  mark an issue resolved.

## Interpreting ingestion health

On the **Ingestion** page (`src/pages/Ingestion.tsx`):

- KPIs: Active Streams, Avg Throughput (events/sec), Avg Lag (seconds, with a
  within-SLA / above-target hint), Error Rate (errors / total events).
- **Event Ingestion Throughput** chart - aggregate events/sec across selected
  streams.
- **Stream Health** table - per stream: status, events received, errors, lag, last
  updated.
- **Ingestion Log** - live `INFO` / `OK` / `WARN` / `CRIT` lines. Healthy ticks
  log throughput/lag/DQ; detections log the anomaly type, model, and score.

A rising **Avg Lag** or a cluster of `WARN`/`CRIT` log lines for one stream is the
typical first signal of an ingestion problem (for example an ETL delay).

## Investigating anomalies

On the **Anomaly Detection** page (`src/pages/AnomalyDetection.tsx`):

KPIs:

- **Anomalies (range)** - count across selected streams.
- **Critical** - count at critical severity.
- **Model Confidence** - ensemble confidence, computed as
  `round(86 + avgScore * 12)` and capped at 99%. Higher average anomaly scores
  among detections raise displayed confidence.
- **Streams Affected** - distinct streams with anomalies.

Charts (toggle with the tabs):

- **Anomaly Score** - max IsolationForest-style score over time, with a dashed
  detection threshold line (0.6).
- **ARIMA Forecast** - observed plays vs the forecast, with the shaded 95%
  confidence band, for the focused stream (the selected anomaly's stream, or the
  first filtered stream).

Anomaly table and side panel:

- Click a row to load its **root-cause detail**. The panel shows severity, model
  (ARIMA or IsolationForest), status, a plain-language summary, the root-cause
  hypothesis, the signal (metric, observed, expected, 95% band for ARIMA, score),
  and **feature contributions**.

### How to read the detector outputs

- **Anomaly score (0..1):** higher means more anomalous. >= 0.6 high, >= 0.8
  critical.
- **Severity:** derived from the score (low / medium / high / critical).
- **Model:** `ARIMA` (forecast/band based) or `IsolationForest` (multivariate).
- **Feature contributions:** the share each feature contributed to the score
  (`plays_deviation`, `buffer_ms`, `latency_ms`, `error_count`, `ad_beacon_miss`,
  `ingest_lag`). The top feature usually points at the cause: high `latency_ms`
  suggests a CDN cache miss; high `ingest_lag` suggests an ETL delay; high
  `error_count` suggests schema drift; low ad beacon rate suggests missing ad
  beacons.

Actions: **Mark investigating** and **Mark resolved** update the anomaly status.

## Using incident correlation

On the **Incidents** page (`src/pages/Incidents.tsx`):

- KPIs: Open Incidents, Critical, Avg Duration, MTTR.
- **Correlation Map** - the selected incident's flow across six layers
  (Data Source -> Ingestion -> Validation -> ML Model -> API -> Dashboard).
  Impacted layers are highlighted in the severity color.
- **Incidents** table - click a row to inspect it.
- **Root Cause** panel - suspected cause, related code change, recommended
  remediation, affected layers, and status actions (Investigating / Mitigated /
  Resolve).
- **Correlated Events** table - the anomalies grouped into the selected incident.

An incident is a time-clustered group of anomalies on one stream, so it tells you
"these alerts are the same problem" and which layers are involved.

## Using the feedback loop

On the **Feedback** page (`src/pages/Feedback.tsx`):

- KPIs: Open Reviews, Awaiting Retrain, Rule / Model Updates, Closed Loops.
- **Feedback Items** table - per incident: owner, root cause, whether a model
  update is required, and status. Click to select.
- **Improvement Loop** panel - the lifecycle timeline (anomaly opened -> QA
  assigned -> root cause identified -> retrain/rule-pack request -> loop closed),
  the resolution, the model-update decision, and three actions:
  - **Schedule retrain** -> status `awaiting-retrain`.
  - **Update rule pack** -> status `rule-updated`.
  - **Mark resolved** -> status `closed` (also resolves the linked incident).

Because there is no persistence, these actions live in memory and reset on reload.

## Example end-to-end workflow

1. **Detect an ingestion spike.** On **Ingestion**, watch Avg Lag and the log. A
   stream showing rising lag and `WARN`/`CRIT` lines (for example LATAM FAST with
   an ETL delay) is your lead.
2. **Review the anomaly.** Switch to **Anomaly Detection**, optionally filter to
   that stream's region. Click the recent anomaly. Confirm the score/severity and
   check feature contributions (a high `ingest_lag` contribution confirms an ETL
   delay).
3. **Open the correlated incident.** Note the anomaly's incident, switch to
   **Incidents**, select it. The correlation map shows Ingestion + Validation
   impacted; the Correlated Events table lists the grouped anomalies.
4. **Identify the root cause.** Read the Root Cause panel: suspected cause
   (ETL backlog delaying events), related code change, and recommended
   remediation (scale Dataflow workers, drain backlog, check BigQuery slots).
5. **Add QA feedback.** On **Feedback**, select the matching item. Review the
   lifecycle timeline and resolution.
6. **Schedule retraining or update the rule pack.** If the type drives retraining
   (Schema drift, Duplicate event, Missing ad beacon, CDN cache miss), click
   **Schedule retrain**; otherwise **Update rule pack**. Then **Mark resolved** to
   close the loop, which also resolves the incident.

## Tips

- The dataset is deterministic on load, so the same anomalies appear after a
  reload, which is convenient for demos and screenshots; new anomalies then appear
  live as the tick runs.
- Use the date range to widen/narrow what each module shows; 24h gives the fullest
  picture, 1h focuses on the most recent activity.
