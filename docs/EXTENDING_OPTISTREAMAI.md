# Extending OptiStreamAI

How to add common things. Each section lists the files to touch and a minimal,
correct example. After any change, run `npm run lint` then `npm run dev`.

The services (`validation`, `anomalyDetection`, `correlation`, `feedback`,
`metrics`) are pure functions over plain data, so most extensions are local and
type-checked.

## Add a new telemetry stream

File: `src/data/streams.ts`

Append to `STREAMS`. The generator and all pages pick it up automatically.

```ts
export const STREAMS: Stream[] = [
  // ...existing...
  {
    id: 'apac-live',
    name: 'APAC Live',
    region: 'Global',        // must be a RegionCode in src/types/index.ts
    type: 'Live',            // must be a StreamType
    platform: 'Mobile',      // must be a DeliveryPlatform
    baselinePlays: 5000,
  },
]
```

To plant an anomaly episode for it, add an entry to `PLANTED` in
`src/data/generators.ts`:

```ts
const PLANTED = {
  // ...
  'apac-live': [{ type: 'Buffering spike', recent: true }],
}
```

If you need a new region/platform/type value, add it to the union in
`src/types/index.ts` and to the corresponding array (`REGIONS`, `PLATFORMS`,
`STREAM_TYPES`) in `src/data/streams.ts`.

## Add a new validation rule

File: `src/services/validation.ts`

Add a rule to `VALIDATION_RULES`. Rules run in order; the first match rejects the
event. Use `ctx` for cross-event state.

```ts
{
  id: 'HIGH_LATENCY',
  issueType: 'Out-of-range buffer_ms', // or add a new IssueType union member first
  severity: 'medium',
  describe: (e) => `latency_ms=${e.latency_ms} exceeds 2000ms`,
  check: (e) => e.latency_ms > 2000,
}
```

If you introduce a brand-new issue category, extend the `issueType` union on
`ValidationRule` and the `IssueType` type in `src/types/index.ts` so the table
rendering stays type-safe.

## Add a new anomaly detector

File: `src/services/anomalyDetection.ts`

Detectors are plain functions. To add a detector, export a function with a clear
return shape and call it where scoring happens (`generateInitialData` in
`src/data/generators.ts` and `scoreNext` in `src/services/store.ts`).

Example: a simple rate-of-change detector.

```ts
export function rocScore(series: number[]): number {
  if (series.length < 2) return 0
  const last = series[series.length - 1]
  const prev = series[series.length - 2]
  const delta = Math.abs(last - prev) / Math.max(1, Math.abs(prev))
  return Math.min(1, delta) // 0..1
}
```

Then blend it into the decision (for example take the max of `multivariateScore`
and `rocScore`) in both scoring sites. To replace the ARIMA surrogate with a real
model, keep `forecastSeries`'s signature
(`(series: number[]) => { predicted; lower; upper }`) and swap the body; callers
do not change. Same for `multivariateScore` (keep `{ score, contributions }`).

## Add a new anomaly type (with root cause / remediation)

1. Add the string to `ANOMALY_TYPES` in `src/types/index.ts`.
2. Add a matching entry to `ANOMALY_PROFILES` in `src/data/anomalyProfiles.ts`
   (model, primary `metric`, affected `layers`, `rootCause`, `relatedCodeChange`,
   `remediation`). TypeScript enforces that every `AnomalyType` has a profile.
3. Optionally add it to `RETRAIN_TYPES` in `src/services/feedback.ts` if it should
   drive a retrain.

## Add a new incident correlation rule

File: `src/services/correlation.ts`

Correlation currently groups anomalies by `streamId` within a time `WINDOW`. To
change grouping (for example also group by shared layer, or merge across streams
that share infrastructure):

- Adjust the clustering loop in `correlateIncidents` (the `WINDOW` comparison).
- Adjust `buildIncident` to set `layers`, `severity`, `suspectedCause`, etc.
- Keep incident ids deterministic (`INC-<hash(streamId+openedAt)>`) so user status
  changes persist across live re-correlation. If you change the id basis, make
  sure it is still stable as a cluster grows.

## Add a new dashboard widget

1. If it needs a new metric, add the field to `SeriesPoint` in
   `src/types/index.ts`, populate it in `src/data/generators.ts` (and in
   `scoreNext` in `src/services/store.ts` for live points), and aggregate it in
   `aggregateSeries` (`src/services/metrics.ts`).
2. Add a chart component in `src/components/charts/index.tsx` (reuse the `C`
   palette and `axisProps`), or reuse `MetricLineChart`:

   ```tsx
   <MetricLineChart data={sliced} dataKey="latency_ms" label="Latency" unit="ms" color={C.purple} />
   ```

3. Place it on a page (`src/pages/*.tsx`) inside a `<Card>`, reading data via
   `useSim()` and filtering with `metrics.ts` helpers.

To add a KPI card, use `<KpiCard label value icon foot />` from
`src/components/ui/KpiCard.tsx`.

## Add a real BigQuery / Pub/Sub connector

Real cloud connectors require a backend; do not put credentials in the browser.
Recommended shape:

1. **Create a backend** (separate `server/` with Express, or serverless
   functions). Add the SDK there: `@google-cloud/bigquery` or
   `@google-cloud/pubsub`. Authenticate with a service account
   (`GOOGLE_APPLICATION_CREDENTIALS`).
2. **Normalize and aggregate** on the backend:
   - Map source rows/messages to `RawEvent` (same fields as
     `src/services/validation.ts`).
   - Run the validation logic (you can lift `validateBatch` into a shared package,
     or reimplement server-side).
   - Aggregate raw events into one `SeriesPoint` per stream per minute (this
     aggregation step does not exist yet; see
     [CONNECTING_SOURCES.md](CONNECTING_SOURCES.md)).
3. **Expose an endpoint** such as `GET /api/series?range=3h` returning
   `Record<streamId, SeriesPoint[]>`, and optionally a WebSocket/SSE stream for
   live points.
4. **Swap the data origin in the frontend.** In `src/services/store.ts`, replace
   `generateInitialData(Date.now())` with a `fetch()` to the endpoint (guard with
   a `VITE_DATA_SOURCE` env flag so mock mode still works), and replace the
   synthetic tick with messages from the WebSocket/SSE. The detection,
   correlation, and feedback code is reused unchanged because it operates on
   `SeriesPoint[]` and `Anomaly[]`.

```ts
// sketch in store.ts
const initial = USE_REMOTE
  ? await fetch('/api/series?range=6h').then(r => r.json())
  : generateInitialData(Date.now())
```

## Add a real notification integration (Slack / email)

Today notifications are visual only (the ingestion log and badges). To send real
alerts:

1. This must run server-side (browsers cannot hold Slack/SMTP secrets). Add the
   integration to the backend introduced above.
2. When the backend creates an anomaly/incident (after running detection +
   `correlateIncidents`), POST to a Slack incoming webhook or send email
   (Nodemailer/SES):

   ```ts
   // backend
   await fetch(process.env.SLACK_WEBHOOK_URL!, {
     method: 'POST',
     headers: { 'content-type': 'application/json' },
     body: JSON.stringify({
       text: `[${incident.severity}] ${incident.title} - ${incident.remediation}`,
     }),
   })
   ```

3. Store secrets in backend environment variables, never in `VITE_` client vars.
4. Add a debounce/dedup keyed on incident id so a growing incident does not spam
   the channel (mirror the deterministic incident id used in `correlation.ts`).

## Persisting state (optional)

User actions (resolve, retrain, rule-pack) currently live in memory and reset on
reload. To persist them without a backend, serialize the override maps in
`src/services/store.ts` to `localStorage` on change and rehydrate on init. For
multi-user/shared state, store them via the backend instead.

## Checklist for any change

- Update `src/types/index.ts` first when the data shape changes.
- Keep service functions pure where possible.
- Run `npm run lint` (type-check) and `npm run dev` (smoke check the UI).
- Optionally run `scripts/smoke.ts` to validate the data pipeline (see
  [TROUBLESHOOTING.md](TROUBLESHOOTING.md)).
