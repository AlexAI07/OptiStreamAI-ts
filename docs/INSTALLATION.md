# Installation Guide

This guide covers installing and running OptiStreamAI locally and building it for
production. The app is a frontend-only Vite project with no backend, no database,
and no external service dependencies.

## Prerequisites

- **Node.js 18 or newer.** Vite 5 requires Node 18+. The project was built and
  verified on **Node 24.16.0**.
- **npm** (ships with Node). Verified on **npm 11.13.0**. `package-lock.json` is
  committed, so `npm` is the expected package manager.
- A modern browser (Chrome, Edge, Firefox, or Safari).
- Git (only needed if you are cloning from a remote).

There is no `engines` field in `package.json`, so the Node version is not enforced
by the tooling; treat "Node 18+" as the supported floor.

Check your versions:

```bash
node -v
npm -v
```

## Get the project

If the repository is hosted on GitHub:

```bash
git clone https://github.com/AlexAI07/OptiStreamAI.git
cd OptiStreamAI
```

Note: the `main` branch contains this React/TypeScript system. An earlier
HTML/JS version is preserved on the `legacy-html-prototype` branch.

If you already have the folder locally, just open it:

```bash
cd path/to/optistreamai
```

## Install dependencies

```bash
npm install
```

This installs everything listed in `package.json`:

- Runtime: `react`, `react-dom`, `recharts`, `lucide-react`
- Dev: `typescript`, `vite`, `@vitejs/plugin-react`, `@types/react`,
  `@types/react-dom`

A successful install may print a few audit warnings from transitive dependencies;
these do not block development.

## Configure environment variables

**None are required.** The app does not read any environment variables today, and
there is no `.env` file in the repository. You can run it immediately after
`npm install`.

If you want to introduce configuration later (for example a future API URL or
refresh interval), use Vite's convention: variables prefixed with `VITE_` placed
in a `.env` file are exposed as `import.meta.env.VITE_*`. See
[CONFIGURATION.md](CONFIGURATION.md) for current (hardcoded) settings and how to
make them configurable.

## Start the app locally

```bash
npm run dev
```

- Starts the Vite dev server with hot module replacement.
- Default URL: <http://localhost:5173> (configured in `vite.config.ts`).
- `vite.config.ts` sets `server.open: true`, so a browser tab opens automatically.

To change the port, edit `server.port` in `vite.config.ts`, or run:

```bash
npm run dev -- --port 3000
```

## Build for production

```bash
npm run build
```

This runs `tsc` (strict type-check) and then `vite build`, producing static
assets in `dist/`. To preview the production build:

```bash
npm run preview
```

`vite preview` serves `dist/` on a local port (it prints the URL, commonly
<http://localhost:4173>). Because the output is fully static, you can also host
`dist/` on any static file host (Netlify, Vercel, GitHub Pages, S3, nginx).

## Type-check / lint

```bash
npm run lint        # tsc --noEmit
npm run typecheck   # tsc --noEmit (same)
```

There is no ESLint config and no unit-test runner in this repository.

## Common installation errors and fixes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `npm : command not found` / `node : command not found` | Node not installed or not on PATH | Install Node 18+; restart the shell so PATH refreshes. |
| `Unsupported engine` or syntax errors during build | Node version too old | Upgrade to Node 18+ (20 LTS or newer recommended). |
| `EADDRINUSE: address already in use 5173` | Port 5173 taken | `npm run dev -- --port 3000`, or change `server.port` in `vite.config.ts`. |
| `Cannot find module` after pulling changes | Stale/partial `node_modules` | Delete `node_modules` and `package-lock.json`, then `npm install`. |
| Native dependency / rollup binary error on install | Corrupted cache or OS-arch mismatch | `npm cache clean --force` then reinstall; ensure the OS architecture matches. |
| Corporate proxy blocks `npm install` | Network policy | Configure `npm config set proxy/https-proxy`, or use an internal registry mirror. |
| Build fails with TypeScript errors | Type error in source | Run `npm run lint` to see the exact file/line; fix the type, then rebuild. |

More runtime issues (blank screen, charts not rendering, etc.) are covered in
[TROUBLESHOOTING.md](TROUBLESHOOTING.md).
