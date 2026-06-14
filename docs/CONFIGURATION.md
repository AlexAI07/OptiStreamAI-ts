# Configuration Guide

OptiStreamAI has **no runtime configuration system today**: no environment
variables are read, there is no `.env` file, and there is no settings UI. All
behavior is controlled by constants in source. This guide lists every meaningful
tunable, its current value, the file it lives in, and how to change it safely.

## Environment variables

**None.** The app does not reference `import.meta.env`, `process.env`, or any
`.env` file. It runs with zero configuration after `npm install`.

### Adding environment variables (proposed / future)

Vite exposes variables prefixed with `VITE_` to client code. To make a value
configurable:

1. Create a `.env` (or `.env.local`) file in the project root:

   ```bash
   VITE_TICK_MS=4000
   ```

2. Read it in code with a typed fallback:

   ```ts
   const TICK_MS = Number(import.meta.env.VITE_TICK_MS ?? 4000)
   ```

3. Restart `npm run dev` (Vite only reads `.env` at startup).

Until you do this, treat all variables below as **build-time constants**.

## Dev server / ports

File: `vite.config.ts`

| Setting | Default | Notes |
| --- | --- | --- |
| `server.port` | `5173` | Dev server port. Override per run: `npm run dev -- --port 3000`. |
| `server.open` | `true` | Auto-opens the browser on `npm run dev`. |

`npm run preview` (production preview) uses Vite's default preview port (commonly
`4173`); change it with `npm run preview -- --port 5000`.

## Live simulation (refresh interval, retention, default filters)

File: `src/services/store.ts`

| Constant | Default | Meaning |
| --- | --- | --- |
| `TICK_MS` | `4000` | Milliseconds between live ticks. Lower = faster updates, more CPU. |
| `WINDOW` | `180` | Max number of minute-points retained per stream in the live store. |
| `DEFAULT_FILTERS` | `{ range: '6h', platform: 'all', region: 'all', streamType: 'all' }` | Initial filter state shown on load. |

Other live-tick behavior in the same file:

- **Spike injection probability:** `if (Math.random() < 0.05)` inside the tick
  loop. Raise to make live anomalies more frequent.
- **Live anomaly threshold:** an anomaly is created when
  `point.anomalyScore >= 0.6 || outOfBounds`.
- **Mean reversion:** `revert(curr, base, k = 0.25, noise = 0.05)` controls how
  quickly each metric returns to baseline and how noisy it is.

## Anomaly detection model settings

File: `src/services/anomalyDetection.ts`

| Setting | Default | Meaning |
| --- | --- | --- |
| `forecastSeries(series, z = 1.96)` | `z = 1.96` | Confidence-band half-width in residual standard deviations (1.96 approximates 95%). |
| `alpha` (in `forecastSeries`) | `0.4` | Level smoothing for the double-exponential forecast. |
| `beta` (in `forecastSeries`) | `0.15` | Trend smoothing for the forecast. |
| residual window | `24` | Number of recent residuals used for the prediction interval. |
| `multivariateScore` squashing | `1 - Math.exp(-z / 2.2)` | Per-feature saturation curve. |
| `multivariateScore` aggregate | `Math.min(1, Math.sqrt(agg / keys) * 1.35)` | Final bounded 0..1 score. |
| `severityFromScore` thresholds | `>= 0.8` critical, `>= 0.6` high, `>= 0.4` medium, else low | Maps a score to severity. |

Feature labels (used in the UI side panel) are in the `FEATURE_LABELS` map:
`plays_deviation`, `buffer_ms`, `latency_ms`, `error_count`, `ad_beacon_miss`,
`ingest_lag`.

To swap in a trained model, replace the body of `forecastSeries` and/or
`multivariateScore` and keep their return shapes. See
[EXTENDING_OPTISTREAMAI.md](EXTENDING_OPTISTREAMAI.md).

## Validation rules and thresholds

File: `src/services/validation.ts`

| Constant | Default | Rule |
| --- | --- | --- |
| `BUFFER_MAX_MS` | `15000` | `buffer_ms` must be within `[0, 15000]`. |
| `SKEW_MAX_MS` | `120000` | `|receivedAt - timestamp|` tolerance (120s). |
| `GAP_MAX_MS` | `300000` | Max allowed gap from the previous event of a stream (5 min). |

Rules and their severities are defined in `VALIDATION_RULES`:

| Rule id | Severity | Trigger |
| --- | --- | --- |
| `REQUIRED_FIELDS` | critical | missing `streamId`, `timestamp`, `eventType`, or `plays` |
| `NEGATIVE_PLAYS` | high | `plays < 0` |
| `BUFFER_RANGE` | medium | `buffer_ms` out of `[0, BUFFER_MAX_MS]` |
| `DUPLICATE_EVENT` | medium | `eventId` already seen |
| `TIMESTAMP_SKEW` | high | skew `> SKEW_MAX_MS` or gap `> GAP_MAX_MS` |

To add or change a rule, edit `VALIDATION_RULES` (each rule has `check` and
`describe` functions). Rules run in order; the first match rejects the event.

## Stream definitions

File: `src/data/streams.ts`

The five reference streams are defined in the `STREAMS` array. Each entry sets
`id`, `name`, `region`, `type`, `platform`, and `baselinePlays` (the expected
steady-state plays/min used as the forecasting baseline):

| id | name | region | type | platform | baselinePlays |
| --- | --- | --- | --- | --- | --- |
| `us-east-hvod` | US-East HVOD | US-East | HVOD | Web | 9200 |
| `eu-live` | EU-Live | EU | Live | CTV | 6400 |
| `latam-fast` | LATAM FAST | LATAM | FAST | Roku | 4100 |
| `mobile-avod` | Mobile AVOD | Global | AVOD | Mobile | 11800 |
| `ctv-premium` | CTV Premium | US-West | Premium | CTV | 5200 |

The filter dimensions (`PLATFORMS`, `REGIONS`, `STREAM_TYPES`) are also exported
here. Add a stream by appending to `STREAMS`; the generator and all pages pick it
up automatically.

## Generated telemetry settings

File: `src/data/generators.ts`

| Constant | Default | Meaning |
| --- | --- | --- |
| `SEED` | `20260614` | Seed for the deterministic baseline (stable across reloads). |
| `POINTS` | `180` | Minutes of history generated per stream on load. |
| `PLANTED` | per-stream map | Which anomaly episodes are planted (type + recent flag). |
| `eventsPerPlay` | `6 + rng.range(0, 1.5)` | Events emitted per play (drives throughput). |
| raw-event batch | `perStream = 110` | Raw events per stream fed to the validator. |
| invalid-injection rate | ~6% (see `roll` thresholds) | Fraction of raw events deliberately made invalid. |
| validation issues kept | `slice(0, 24)` | Validation failures surfaced as data issues. |

Initial-pass anomaly creation threshold (in `generateInitialData`):
`(ms.score >= 0.45 || outOfBounds) && i - lastAnomalyIdx >= 4` (the `>= 4`
debounces repeated flags within a window).

Data-quality score weights (in `qualityScore`):

```
score = 100
      - rejectRatio * 100 * 6
      - anomalyScore * 30
      - (errors / maxErrors) * 14   // clamped to [38, 100]
```

## Incident correlation settings

File: `src/services/correlation.ts`

| Setting | Default | Meaning |
| --- | --- | --- |
| `WINDOW` | `22 * MINUTE` | Anomalies within this window on the same stream join one incident. |
| status by age | `<18m` open, `<40m` investigating, `<75m` mitigated, else resolved | Auto-status from the latest anomaly age. |
| `resolvedAt` | `lastTs + 12 * MINUTE` | Synthetic resolution time for resolved incidents. |
| `alertCount` | `cluster.length * 3` | Displayed alert count. |
| layers | union of anomaly-type layers, plus always `ML Model` | Affected pipeline layers. |

`MINUTE` is defined in `src/data/seed.ts` (`60_000`).

## Feedback loop settings

File: `src/services/feedback.ts`

| Setting | Default | Meaning |
| --- | --- | --- |
| `OWNERS` | 5-name list | QA owners assigned (hash of incident id). |
| `RETRAIN_TYPES` | `Schema drift`, `Duplicate event`, `Missing ad beacon`, `CDN cache miss` | Anomaly types that mark `modelUpdateRequired = true`. |
| timeline offsets | `0, 6, 18, 32, 48` minutes | Lifecycle step timestamps. |

## Time ranges and status thresholds (UI)

File: `src/services/metrics.ts`

| Setting | Default | Meaning |
| --- | --- | --- |
| `RANGE_MS` | `1h/3h/6h/24h` in ms | Date-range filter options. |
| `streamStatus` | `anomaly >= 0.8 || quality < 70` -> critical; `>= 0.5 || < 88` -> degraded; else healthy | Per-stream health badge logic. |

## Chart appearance and thresholds

File: `src/components/charts/index.tsx`

| Setting | Default | Meaning |
| --- | --- | --- |
| `C` palette | hex map | Chart colors (accent, blue, amber, red, green, purple, grid, axis). |
| `QualityScoreChart` y-domain | `[40, 100]` with reference line at `90` | DQ score chart scale + target line. |
| `AnomalyScoreChart` threshold | prop `threshold = 0.6` | Dashed detection-threshold line. |

## Changing configuration safely

1. **Edit the constant in the file listed above**, not the call sites.
2. Run `npm run lint` to confirm types still pass.
3. Run `npm run dev` and verify the affected module behaves as expected.
4. For data-shape changes (new metric, new field), update `src/types/index.ts`
   first so the type-checker guides the rest of the change.
5. If you want any of these to be runtime-configurable, lift the constant to a
   `VITE_`-prefixed env variable as shown at the top of this guide.
