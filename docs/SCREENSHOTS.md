# Screenshots

Documentation screenshots of every implemented OptiStreamAI page and the main
workflow states, captured with Playwright.

## How to run the app

```bash
npm install
npm run dev        # dev server at http://localhost:5173
```

For stable capture (no HMR), the screenshots were taken against the production
preview build:

```bash
npm run build
npm run preview    # serves the production build (used at http://localhost:5173)
```

## How to capture screenshots

```bash
npm install -D playwright      # one time (uses system Chrome; no browser download)
# with the app running on http://localhost:5173:
npm run screenshots            # = node scripts/capture-screenshots.js
```

- Script: `scripts/capture-screenshots.js`
- Output: `docs/screenshots/desktop/` and `docs/screenshots/mobile/`
- Override the target URL with `BASE_URL`, e.g. `BASE_URL=http://localhost:4173 npm run screenshots`.

The app has no URL routes; navigation is in-page React state. The script clicks
the real top-nav tabs and exercises workflows (changing a filter, selecting an
anomaly, switching the forecast tab, selecting an incident, and scheduling a
retrain). Captures are full-page so tables and side panels below the fold are
included; desktop width is 1600px, mobile width is 390px.

## Desktop screenshots (1600px wide, full page)

| File | Page / workflow | Viewport | Description |
| --- | --- | --- | --- |
| `desktop/01-dashboard.png` | Dashboard | 1600x900 | Default filters: DQ KPIs, data-quality score chart, stream health, recent issues. |
| `desktop/02-dashboard-filtered.png` | Dashboard (filtered) | 1600x900 | Platform filter set to CTV; KPIs and stream health update. |
| `desktop/03-ingestion.png` | Ingestion Monitoring | 1600x900 | Throughput chart, per-stream health table, live ingestion log. |
| `desktop/04-anomaly-detection-overview.png` | Anomaly Detection | 1600x900 | Anomaly score chart, anomaly table, detail panel. |
| `desktop/05-anomaly-detection-selected-anomaly.png` | Anomaly Detection (selected) | 1600x900 | Selected anomaly row with root-cause hypothesis and feature contributions. |
| `desktop/06-anomaly-detection-forecast-tab.png` | Anomaly Detection (forecast tab) | 1600x900 | ARIMA forecast vs observed plays with the 95% confidence band. |
| `desktop/07-incidents.png` | Incident Correlation | 1600x900 | Correlation map across pipeline layers, incidents table, root-cause panel. |
| `desktop/08-incidents-selected.png` | Incident Correlation (selected) | 1600x900 | Selected incident: impacted layers highlighted, remediation, correlated events. |
| `desktop/09-feedback.png` | Feedback Loop | 1600x900 | Feedback table and lifecycle timeline. |
| `desktop/10-feedback-retrain-scheduled.png` | Feedback (action) | 1600x900 | After "Schedule retrain": the item status changes to awaiting retrain. |

## Mobile screenshots (390px wide, full page)

| File | Page | Viewport | Description |
| --- | --- | --- | --- |
| `mobile/01-dashboard-mobile.png` | Dashboard | 390x844 | Dashboard at a mobile viewport. |
| `mobile/02-ingestion-mobile.png` | Ingestion | 390x844 | Ingestion at a mobile viewport. |
| `mobile/03-anomaly-detection-mobile.png` | Anomaly Detection | 390x844 | Anomaly Detection at a mobile viewport. |
| `mobile/04-incidents-mobile.png` | Incidents | 390x844 | Incidents at a mobile viewport. |
| `mobile/05-feedback-mobile.png` | Feedback | 390x844 | Feedback at a mobile viewport. |

## Notes and limitations

- **Pages captured:** all five implemented modules (Dashboard, Ingestion, Anomaly
  Detection, Incidents, Feedback). There are no other pages in the app.
- **No URL routes:** navigation is React component state, so screenshots are taken
  by clicking nav tabs, not by visiting paths.
- **Global filters:** the filter rail state is global. The capture script changes
  the Platform filter for `02-dashboard-filtered.png` and resets it afterward.
- **Not separately captured (not implemented as distinct, reachable states):**
  dedicated loading and error screens. Data is generated synchronously on load, so
  there is no standalone loading screen; there is no error route. An "empty" state
  exists only when a filter excludes all data (an inline "No ... in the selected
  range/filters" message), which is not a separate page.
- **Mobile is not responsive (finding):** the app is desktop-oriented. At 390px the
  fixed 232px filter rail stays in place and squeezes the content column, so KPI
  cards, charts, and tables are cramped and tables clip horizontally. There is no
  responsive/hamburger navigation. The mobile screenshots document this current
  behavior rather than a dedicated mobile layout.

## Recommended fixes (from capture review)

- Add a responsive breakpoint: collapse or hide the filter rail behind a toggle
  below ~900px, and let the content column use full width.
- Allow tables to scroll within their card on narrow screens (or switch to a
  stacked/card layout) so columns are not clipped.
- Optional: add explicit loading skeletons for the charts/tables to make a clean
  loading-state screenshot possible.
