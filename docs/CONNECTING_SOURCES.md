# Connecting Data Sources

## Status: no real connectors are implemented

OptiStreamAI currently runs **entirely on generated, in-memory telemetry**. There
is no networking code, no SDK, and no credentials handling anywhere in the
repository. Specifically:

- Initial data is produced by `generateInitialData()` in `src/data/generators.ts`.
- Live data is produced by the tick loop in `src/services/store.ts`.
- The validator (`src/services/validation.ts`) runs on a generated raw-event batch.

This document describes (1) the canonical schemas the system already uses, (2) the
current mock-data approach, and (3) a concrete, per-source plan for adding real
connectors. Everything under "Future connector implementation" is **proposed**,
not present in the code.

## Canonical schemas (these exist in code)

There are two data shapes you must produce when connecting a real source.

### 1. `RawEvent` (per-event, validation input)

Defined in `src/services/validation.ts`. This is what the deterministic rule pack
consumes.

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `eventId` | `string` | yes | Used for duplicate detection. |
| `streamId` | `string` | yes | Must match a `STREAMS[].id`. |
| `timestamp` | `number \| null` | yes | Event time, epoch ms. |
| `receivedAt` | `number` | yes | Ingestion time, epoch ms (for skew). |
| `eventType` | `string \| null` | yes | e.g. `play`, `pause`, `error`, `ad_start`. |
| `plays` | `number \| null` | yes | Must be `>= 0`. |
| `buffer_ms` | `number` | yes | Must be within `[0, 15000]`. |
| `latency_ms` | `number` | yes | Used by aggregation/detectors. |

Example:

```json
{
  "eventId": "evt-us-east-hvod-8a3f",
  "streamId": "us-east-hvod",
  "timestamp": 1750000000000,
  "receivedAt": 1750000001200,
  "eventType": "play",
  "plays": 1,
  "buffer_ms": 420,
  "latency_ms": 88
}
```

### 2. `SeriesPoint` (minute-aggregated, analytics input)

Defined in `src/types/index.ts`. This is what charts, KPIs, and the detectors
consume. The current generator produces `SeriesPoint`s directly. A real connector
must **aggregate raw events into one `SeriesPoint` per stream per minute**.

| Field | Type | Notes |
| --- | --- | --- |
| `ts` | `number` | Bucket time, epoch ms. |
| `plays` | `number` | Sum of plays in the minute. |
| `validEvents` | `number` | Events passing validation. |
| `rejectedEvents` | `number` | Events failing validation. |
| `buffer_ms` | `number` | Avg buffer for the minute. |
| `latency_ms` | `number` | Avg latency for the minute. |
| `errors` | `number` | Error count. |
| `adBeaconRate` | `number` | 0..1 fraction of impressions that fired a beacon. |
| `throughput` | `number` | Events/sec. |
| `lag` | `number` | Ingestion lag, seconds. |
| `qualityScore` | `number` | 0..100 derived DQ score. |
| `forecast` / `lower` / `upper` | `number` | Filled by `forecastSeries`. |
| `anomalyScore` | `number` | Filled by `multivariateScore`. |

Note: `errors`, `adBeaconRate`, and `lag` are not present on `RawEvent`. A real
pipeline either derives them from event types (e.g. `errors` = count of
`eventType === 'error'`), or ingests them as separate metrics. This aggregation
step does not exist yet and must be written.

## Current mock-data approach

```mermaid
flowchart LR
  G["generateInitialData()\nsrc/data/generators.ts"] --> S["SimulationProvider state\nsrc/services/store.ts"]
  T["live tick (setInterval, TICK_MS=4000)\nsrc/services/store.ts"] --> S
  G --> V["validateBatch()\nsrc/services/validation.ts"]
  S --> P["Pages read via useSim()"]
```

- `generateInitialData()` builds 180 minute-points per stream, plants anomaly
  episodes, runs `forecastSeries` + `multivariateScore`, and emits anomalies,
  issues, and logs.
- The tick appends one new `SeriesPoint` per stream every `TICK_MS`, re-running
  the detectors on the new point.
- All pages read this state through the `useSim()` hook.

## Where a real connector should plug in

A real source must end up producing the same state the store holds today. The
cleanest integration point is to **replace the data origin**, not the downstream
logic:

```mermaid
flowchart LR
  SRC["Real source\n(BigQuery / Pub/Sub / Kafka / files / REST)"] --> N["Normalize to RawEvent[]"]
  N --> VAL["validateBatch() (existing)"]
  N --> AGG["Aggregate to SeriesPoint[] per minute (new)"]
  AGG --> FC["forecastSeries() (existing)"]
  AGG --> MS["multivariateScore() (existing)"]
  FC --> AN["Anomaly[]"]
  MS --> AN
  AN --> COR["correlateIncidents() (existing)"]
  COR --> FB["buildFeedback() (existing)"]
  AN --> STORE["store state -> pages"]
  COR --> STORE
  FB --> STORE
```

Recommended approach: introduce a thin "data provider" abstraction in
`src/services/store.ts` that either calls `generateInitialData()` (mock) or a new
`fetchFromSource()` (real), selected by a `VITE_`-prefixed env flag. The
detectors, correlation, and feedback code are already pure and reusable.

---

# Future connector implementation

The sections below are **not implemented**. They give the expected schema,
example payload, connection steps, and auth notes for each source.

## Google BigQuery (recommended primary source)

BigQuery is the warehouse the product design targets. Use it for both historical
backfill and minute-level aggregation.

- **Expected input:** rows of streaming events, or a pre-aggregated minute table.
- **Required fields (event table):** `event_id`, `stream_id`, `event_timestamp`,
  `event_type`, `plays`, `buffer_ms`, `latency_ms`.
- **Example aggregation query (proposed):**

  ```sql
  SELECT
    TIMESTAMP_TRUNC(event_timestamp, MINUTE) AS ts,
    stream_id,
    COUNTIF(event_type = 'play')             AS plays,
    AVG(buffer_ms)                           AS buffer_ms,
    AVG(latency_ms)                          AS latency_ms,
    COUNTIF(event_type = 'error')            AS errors
  FROM `project.dataset.streaming_events`
  WHERE event_timestamp >= TIMESTAMP_SUB(CURRENT_TIMESTAMP(), INTERVAL 3 HOUR)
  GROUP BY ts, stream_id
  ORDER BY ts
  ```

- **Connection steps (proposed):**
  1. Do **not** query BigQuery directly from the browser. Add a small backend
     (Node/Express or a serverless function) that runs the query with the
     `@google-cloud/bigquery` SDK.
  2. Expose a `GET /api/series?range=3h` endpoint returning `SeriesPoint[]` per
     stream.
  3. In the frontend, replace `generateInitialData()` with a `fetch()` to that
     endpoint.
- **Authentication:** service-account JSON via `GOOGLE_APPLICATION_CREDENTIALS`
  on the backend. Never ship credentials to the client.
- **Data flow:** query result -> map to `SeriesPoint[]` -> `forecastSeries` +
  `multivariateScore` -> anomalies -> `correlateIncidents` -> `buildFeedback` ->
  store -> dashboards.

## Google Pub/Sub (streaming ingestion)

- **Expected input:** one message per event; message body is JSON matching
  `RawEvent`.
- **Required fields:** as in `RawEvent` (`eventId`, `streamId`, `timestamp`,
  `eventType`, `plays`, `buffer_ms`, `latency_ms`).
- **Example payload:** see the `RawEvent` example above.
- **Connection steps (proposed):**
  1. Backend subscriber using `@google-cloud/pubsub`.
  2. On each message, normalize to `RawEvent`, push through `validateBatch`
     (batched per second), aggregate into the current minute bucket.
  3. Stream results to the frontend via WebSocket or Server-Sent Events; the
     store appends them in place of the synthetic tick.
- **Authentication:** service account with `roles/pubsub.subscriber`.
- **Data flow:** message -> `RawEvent` -> validation -> minute aggregation ->
  detectors -> store.

## Apache Kafka

- **Expected input:** records on a topic (for example `streaming.telemetry`),
  value = JSON `RawEvent`.
- **Connection steps (proposed):**
  1. Backend consumer using `kafkajs`.
  2. Same normalize -> validate -> aggregate path as Pub/Sub.
  3. Push to the frontend over WebSocket/SSE.
- **Authentication:** SASL/SSL (`SASL_USERNAME`, `SASL_PASSWORD`) or mTLS,
  configured on the backend consumer.
- **Data flow:** identical to Pub/Sub after normalization.

## Cloud Storage or raw log files

- **Expected input:** newline-delimited JSON (`.ndjson`) or CSV, one event per
  line, fields matching `RawEvent`.
- **Connection steps (proposed):**
  1. Backend reads the object/file (GCS `@google-cloud/storage`, S3 SDK, or local
     `fs`).
  2. Parse each line to `RawEvent`, validate, aggregate to minute buckets.
  3. Serve as `SeriesPoint[]` to the frontend.
- **Authentication:** cloud storage IAM on the backend; none for local files.

## REST APIs / webhooks

- **Inbound webhook (events pushed to you):** add a backend `POST /ingest`
  endpoint that accepts `RawEvent` (or an array), validates, and buffers into the
  current minute.
- **Outbound polling (you pull a vendor API):** a backend job polls on a schedule,
  maps the response to `RawEvent[]`, then aggregates.
- **Authentication:** API key or bearer token, stored server-side; verify
  webhook signatures (HMAC) on inbound calls.

## CSV / JSON local files (easiest to add)

This is the simplest first connector and can be done **frontend-only** for a demo:

1. Add a file input or place a JSON file in `public/`.
2. Parse it into `SeriesPoint[]` (or `RawEvent[]` then aggregate).
3. Seed `SimulationProvider` from the parsed data instead of
   `generateInitialData()`.

Because Vite serves `public/` statically, a fetch like
`fetch('/sample-series.json')` works with no backend. This is a good way to load
real exported data without standing up a service.

## Summary

| Source | Implemented? | Needs backend? | Normalize to |
| --- | --- | --- | --- |
| Generated mock | Yes (current) | No | `SeriesPoint` directly |
| Local CSV/JSON | No (easy) | No | `SeriesPoint` / `RawEvent` |
| BigQuery | No | Yes | `SeriesPoint` (aggregated) |
| Pub/Sub | No | Yes | `RawEvent` -> aggregate |
| Kafka | No | Yes | `RawEvent` -> aggregate |
| Cloud Storage / files | No | Yes | `RawEvent` -> aggregate |
| REST / webhook | No | Yes | `RawEvent` -> aggregate |

See [EXTENDING_OPTISTREAMAI.md](EXTENDING_OPTISTREAMAI.md) for a step-by-step
walkthrough of wiring a BigQuery/Pub/Sub connector behind the existing services.
