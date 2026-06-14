# Technical Stack Guide

Everything below is taken from `package.json`, the config files, and the source.
Versions are the exact pinned versions in this repository.

## Overview

| Area | Choice | Version |
| --- | --- | --- |
| UI library | React | 18.3.1 |
| DOM renderer | React DOM | 18.3.1 |
| Language | TypeScript | 5.5.4 |
| Build tool / dev server | Vite | 5.4.8 |
| React plugin | @vitejs/plugin-react | 4.3.1 |
| Charts | Recharts | 2.12.7 |
| Icons | lucide-react | 0.439.0 |
| Types | @types/react 18.3.5, @types/react-dom 18.3.0 | - |
| Styling | Hand-written CSS (`src/index.css`) | - |
| State | React Context + hooks | - |

There is **no** backend framework, database client, CSS framework, component
library, router, form library, data-fetching library, or test framework in this
project.

## Frontend libraries

- **React 18.3.1 / React DOM 18.3.1** - component model and rendering. Mounted via
  `createRoot` in `src/main.tsx` with `StrictMode`. Chosen for its component model
  and ecosystem; React 18 (not 19) is used for Recharts 2.x compatibility.
- **Recharts 2.12.7** - charting. Used in `src/components/charts/index.tsx` for the
  data-quality score (Area), throughput (Area), anomaly score (Line + reference
  line), the ARIMA forecast band (ComposedChart with stacked Areas for the band),
  and generic metric lines. Chosen because it is declarative, React-native, and
  supports composed charts (lines + bands) needed for the forecast view.
- **lucide-react 0.439.0** - icon set. Used across nav, KPI cards, and panels.
  Chosen for a consistent, lightweight, tree-shakeable SVG icon set.

## Backend libraries

None. The application is fully client-side. See
[CONNECTING_SOURCES.md](CONNECTING_SOURCES.md) for the recommended backend if real
sources are added.

## Charting library

Recharts (see above). Chart components are centralized in
`src/components/charts/index.tsx`, which also defines the shared color palette
`C` and axis styling, so all charts stay visually consistent and animation is
disabled for snappy live updates.

## Styling approach

A single hand-written CSS design system in `src/index.css`:

- CSS custom properties (variables) for the dark theme palette, spacing, radii,
  and severity colors.
- Component classes (`.card`, `.kpi-card`, `.table`, `.badge`, `.tabs`,
  `.timeline`, `.corr-map`, etc.) used directly in JSX `className`s.
- No Tailwind, no CSS-in-JS, no CSS modules. This avoids a build/config dependency
  and keeps the bundle small. The trade-off is that styles are global.

## State management approach

React Context + hooks, centralized in `src/services/store.ts`:

- `SimulationProvider` holds all state (`series`, `baseAnomalies`, `baseIssues`,
  `logs`, `now`, `filters`, selections, and override maps).
- A `setInterval` tick (every `TICK_MS = 4000`) appends new telemetry and runs the
  detectors; a `seriesRef` mirror keeps the interval reading the latest series
  without nesting state updates (so it is safe under React StrictMode).
- Derived datasets (anomalies with status, incidents, feedback, filtered issues)
  are computed with `useMemo`. User actions write to override maps so they persist
  across re-derivation.
- Consumers use the `useSim()` hook.

No external state library (Redux, Zustand, Jotai, etc.) is used; the app's state
is small and centralized enough that Context is sufficient.

## Mock data generation approach

- `src/data/seed.ts` - `mulberry32` deterministic PRNG plus a small `Rng` helper
  (`range`, `int`, `pick`, `bool`, `gauss`). A fixed seed makes the initial
  dataset reproducible.
- `src/data/streams.ts` - the five reference streams and filter dimensions.
- `src/data/anomalyProfiles.ts` - per-anomaly-type metadata (model, primary
  metric, affected layers, root cause, related code change, remediation).
- `src/data/generators.ts` - builds per-stream feature columns, plants anomaly
  episodes, runs `forecastSeries` + `multivariateScore` so the surfaced anomalies
  are genuine detector output, generates the raw-event batch for validation, and
  emits issues and logs.
- The live tick in `src/services/store.ts` continues the simulation with
  mean-reverting metrics and occasional injected spikes.

## Detection / analytics code

Pure TypeScript, no ML runtime:

- `src/services/anomalyDetection.ts` - `forecastSeries` (double-exponential
  smoothing with a residual prediction interval, ARIMA-shaped interface),
  `buildFeatureStats`, `multivariateScore` (robust z-score aggregation,
  IsolationForest-shaped interface), `severityFromScore`.
- `src/services/validation.ts` - the deterministic rule pack.
- `src/services/correlation.ts` - clustering anomalies into incidents.
- `src/services/feedback.ts` - QA feedback items and lifecycle.
- `src/services/metrics.ts` - aggregation, filtering, formatting.

## Build and tooling

- **Vite 5.4.8** + **@vitejs/plugin-react 4.3.1** - dev server (HMR) and
  production build (esbuild transform, Rollup bundle).
- **TypeScript 5.5.4** in strict mode (`tsconfig.json`); `npm run build` runs
  `tsc` before `vite build`, so type errors fail the build.
- `tsconfig.node.json` type-checks `vite.config.ts`.

### Testing

There is **no unit-test runner** (no Jest/Vitest) and **no ESLint** config.
`npm run lint` and `npm run typecheck` both run `tsc --noEmit`.

A manual data-layer smoke test lives at `scripts/smoke.ts`. It is **not** an npm
script. To run it, bundle with the esbuild that ships inside Vite, then run with
Node:

```bash
node node_modules/esbuild/bin/esbuild scripts/smoke.ts --bundle --platform=node --format=cjs --outfile=scripts/smoke.cjs
node scripts/smoke.cjs
```

It verifies the data pipeline (stream count, no NaN, anomaly/issue/incident/
feedback generation, validation reject rate) and prints a summary.

## Why this stack

- **Zero external services / credentials** keeps the app instantly runnable and
  demonstrable.
- **Pure, separated services** make the detection/correlation/feedback logic
  reusable with a real data source and testable in isolation.
- **Vite + React + TypeScript** is a fast, conventional SPA toolchain with strict
  typing as the main correctness guardrail (in the absence of unit tests).
- **Recharts** covers the composed forecast-band visualization without custom SVG.
