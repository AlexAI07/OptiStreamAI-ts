# Troubleshooting Guide

Practical fixes for common problems. Commands assume you are in the project root.

## Dependency install problems

**`npm install` fails or hangs**

- Confirm Node 18+ and npm are installed: `node -v`, `npm -v`.
- Clear a corrupt cache and reinstall:

  ```bash
  npm cache clean --force
  rm -rf node_modules package-lock.json   # Windows PowerShell: Remove-Item -Recurse -Force node_modules, package-lock.json
  npm install
  ```

- Behind a corporate proxy, set `npm config set proxy http://host:port` and
  `npm config set https-proxy http://host:port`, or point npm at an internal
  registry mirror.

**`Cannot find module '...'` after pulling changes**

A dependency was added or `node_modules` is partial. Run `npm install` again.

**Rollup/native binary error on install (for example
`Cannot find module @rollup/rollup-...`)**

Known npm optional-dependency issue. Delete `node_modules` and
`package-lock.json`, then `npm install`.

## Port already in use

`EADDRINUSE: address already in use 5173` (dev) or `4173` (preview):

```bash
npm run dev -- --port 3000
npm run preview -- --port 5000
```

Or change `server.port` in `vite.config.ts`. To free the port instead, find and
stop the process using it (Windows: `netstat -ano | findstr :5173` then
`taskkill /PID <pid> /F`).

## Blank screen

1. Open the browser devtools console (F12) and read the first error.
2. Common causes:
   - A runtime error in a component or in `generateInitialData()`. The console
     stack trace points to the file.
   - Opening `index.html` directly from the filesystem instead of through Vite.
     Always use `npm run dev` or serve the built `dist/` (do not double-click the
     HTML file).
   - A stale build. Stop the dev server, delete `dist/`, run `npm run dev` again.
3. Verify the build is healthy: `npm run build`. If `tsc` reports an error, fix it;
   a failed type-check means the app will not run correctly.

## Charts not rendering

- Recharts charts need a sized container. The chart components use
  `ResponsiveContainer` with fixed heights; if you embedded one in a `0`-height
  parent, give the parent a height.
- If a chart is empty, the filtered dataset is probably empty. Widen the **Date
  Range** or reset filters (a narrow filter can select a stream with no data in
  the window).
- Confirm `recharts` is installed (`npm ls recharts`); if missing, `npm install`.

## Mock data not loading / no anomalies

- All data is generated in memory by `src/data/generators.ts`; there is nothing
  external to "load". If the Dashboard is empty, check the filters first.
- The initial dataset is deterministic (seed `20260614`), so the same anomalies
  appear on every load. New ones appear over time from the live tick.
- If you see no live updates, confirm the tab is focused and that `TICK_MS` in
  `src/services/store.ts` is reasonable (default 4000 ms). Background tabs may
  throttle timers.
- To verify the data pipeline independently, run the smoke test:

  ```bash
  node node_modules/esbuild/bin/esbuild scripts/smoke.ts --bundle --platform=node --format=cjs --outfile=scripts/smoke.cjs
  node scripts/smoke.cjs
  ```

  It should print "ALL CHECKS PASSED".

## Environment variable issues

The app does **not** read any environment variables, so missing env vars cannot
break it. If you added a `VITE_`-prefixed variable:

- It must start with `VITE_` to be exposed to the client.
- It is read at dev-server start; restart `npm run dev` after editing `.env`.
- Access it via `import.meta.env.VITE_NAME` (not `process.env`).

## Build failures

- `npm run build` runs `tsc` first. A TypeScript error fails the build before
  bundling. Run `npm run lint` to see the file and line, fix the type, rebuild.
- "Some chunks are larger than 500 kB" is a **warning**, not an error (Recharts is
  large). The build still succeeds. To silence it, set
  `build.chunkSizeWarningLimit` in `vite.config.ts` or split chunks with
  `build.rollupOptions.output.manualChunks`.
- If the build worked before and now fails after editing, check the most recent
  change; the type-checker error message names the location.

## Browser compatibility notes

- Target modern evergreen browsers (Chrome, Edge, Firefox, Safari current
  versions). Vite's default build targets browsers with native ES modules.
- The layout is designed for desktop/laptop widths; very small screens are not
  optimized.
- No polyfills are bundled for legacy browsers (for example IE11 is not
  supported).

## React StrictMode double effects (development only)

In development, React StrictMode intentionally mounts effects twice. The live
tick is written to be safe under this (a `seriesRef` mirror avoids nested state
updates). You may still see brief double log lines in the console on first mount;
this does not occur in the production build.

## Still stuck

- Re-read the exact error in the terminal (`npm run dev` / `npm run build`) and in
  the browser console.
- Confirm a clean install resolves it: remove `node_modules` + `package-lock.json`
  and `npm install`.
- Check [INSTALLATION.md](INSTALLATION.md) and [CONFIGURATION.md](CONFIGURATION.md)
  for prerequisites and tunables.
