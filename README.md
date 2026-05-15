# OptiStreamAI

**AI-Powered Data Quality and Observability for Video Streaming**

OptiStreamAI is a streaming-native data quality and observability platform built for
U.S. video streaming companies. It catches data-quality regressions that generic
observability tools (Datadog, New Relic, Splunk) and rule-based DQ tools
(Great Expectations, Soda) miss — using an ensemble of Isolation Forest, ARIMA,
and Prophet models tuned for streaming workloads.

> Built and maintained by **Ronex Solutions LLC d/b/a OptiStreamAI** · Florida, USA
> · Founder: Alexander Motylev

---

## Live demo

Open `index.html` in any modern browser, or serve it locally:

```bash
git clone https://github.com/AlexCUzz/OptiStreamAI.git
cd OptiStreamAI
python3 -m http.server 8000
# → http://localhost:8000
```

Direct deep links to each view:

- <http://localhost:8000/?view=dashboard>
- <http://localhost:8000/?view=ingestion>
- <http://localhost:8000/?view=anomaly>
- <http://localhost:8000/?view=incidents>
- <http://localhost:8000/?view=feedback>

Press **`T`** anywhere in the app to start the 2-minute auto Demo Tour
(or click the **▶ Demo Tour** button in the header).
Press **`Esc`** to stop. The tour cycles through all 5 views with
on-screen narration captions — designed for screen-recording demos.

---

## What's in the box

This repo contains a complete, dependency-free, single-page web prototype of
the OptiStreamAI platform with five interactive views:

| View | What it shows |
|---|---|
| **Dashboard** | Real-time data-quality KPIs, composite quality score over time, recent data issues |
| **Ingestion** | Throughput / lag / error rate across 28 active streams, terminal-style live logs |
| **Anomaly Detection** | Ensemble anomaly scoring (Isolation Forest + ARIMA + Prophet), feature contribution analysis, suspected root cause |
| **Incidents** | Pipeline correlation map, root-cause analysis, suggested runbooks |
| **Feedback** | Investigation timeline, model retraining feedback loop |

All data is **deterministic synthetic data** — no PII, no customer data, no
external API calls. Safe for public demos.

Reference design screenshots from the production platform are in
[`docs/screenshots/`](docs/screenshots/).

---

## File structure

```
OptiStreamAI/
├── index.html      # All 5 views (single page, hash-routed)
├── styles.css      # Design system + layout
├── app.js          # Logic, synthetic data, Chart.js rendering, demo tour
├── README.md       # This file
└── docs/
    └── screenshots/    # Original platform design screenshots (Dec 2024)
        ├── OptiStreamAI_Data_Quality_Dashboard_clean_v7.png
        ├── OptiStreamAI_Ingestion_clean.png
        ├── OptiStreamAI_Anomaly_clean.png
        ├── OptiStreamAI_Incidents_clean.png
        └── OptiStreamAI_Feedback_clean.png
```

No build step. No package manager. No backend. The only dependency is
[Chart.js 4.4.1](https://www.chartjs.org/) loaded from jsDelivr CDN.

---

## Tech stack

- **Front-end:** Vanilla HTML5 + CSS3 + ES6 JavaScript (no React, Vue, or Angular)
- **Charts:** Chart.js 4.4.1 (MIT licensed, public CDN)
- **Fonts:** System UI stack (no web-font dependencies)
- **Data:** Client-side deterministic PRNG (seed = 42)

The **production** OptiStreamAI platform extends this UI with:

- **Python 3.11** backend (FastAPI) implementing the actual ML models:
  - Isolation Forest anomaly detection (scikit-learn)
  - ARIMA time-series modeling (statsmodels)
  - Prophet forecasting (Meta open source)
- **Data layer:** BigQuery (primary), Snowflake / Databricks adapters
- **Streaming ingestion:** Kafka / Kinesis / Pub/Sub consumers
- **Deployment:** Docker + Kubernetes (cloud-agnostic — AWS, GCP, Azure, hybrid)

---

## Deployment

This is a 100% static site. It hosts trivially on any of the following — pick whichever
you prefer:

### Vercel (recommended)
```bash
npm i -g vercel
vercel
```

### Netlify
Drag the repo folder onto <https://app.netlify.com/drop>.

### GitHub Pages
Repository → Settings → Pages → Source = `main` branch / root. Done.

### Cloudflare Pages
Connect the repo. Build command: (none). Build output: `/`.

### Self-hosted
```bash
python3 -m http.server 8000           # quickest
caddy file-server --listen :8000      # production-y
nginx -p . -c nginx.conf              # if you have nginx
```

---

## Demo tour

The app includes a built-in 2-minute auto-tour that walks through all 5 views
with synchronized on-screen narration captions, designed for screen-recording
product demos.

**To start the tour:**
- Click the **▶ Demo Tour** button in the top-right of the header, **or**
- Press the **`T`** key anywhere, **or**
- Open the app with `?tour=1` in the URL (auto-starts on page load — useful for
  programmatic screen capture)

**To stop:** press **`Esc`** or click the **Stop** button on the caption bar.

Tour beats (13 captions, ~120 seconds total):

| Time | View | Caption |
|---|---|---|
| 0:00 | Dashboard | Intro |
| 0:08 | Dashboard | KPIs |
| 0:16 | Dashboard | The 11 AM deploy dip |
| 0:24 | Ingestion | 28 active streams |
| 0:32 | Ingestion | LATAM FAST spike + auto-recovery |
| 0:40 | Anomaly Detection | Ensemble model intro |
| 0:49 | Anomaly Detection | 0.92 score at 11:05 UTC |
| 1:00 | Anomaly Detection | Feature contributions + root cause |
| 1:10 | Incidents | Correlation map |
| 1:21 | Incidents | Suspect deployment + suggested runbook |
| 1:32 | Feedback | Investigation timeline |
| 1:42 | Feedback | Closed loops + continuous learning |
| 1:48 | Dashboard | CTA + 14-day evaluation invite |

---

## Customization

### Branding
Edit the `:root` CSS variables at the top of `styles.css`:

```css
:root {
  --primary: #3B5BDB;
  --primary-2: #5C7CFA;
  --bg: #F4F6FB;
  /* ... */
}
```

### Synthetic data
Edit the data arrays at the top of `app.js`:

- `dqIssues` — Dashboard table
- `streams` — Ingestion streams
- `ingestionLogs` — Terminal log lines
- `anomalies` — Anomaly table
- `corrEvents` — Incident correlation events
- `feedback` — Feedback items

### Tour script
Edit the `TOUR_BEATS` array in `app.js` to change caption text or timing.

---

## Roadmap

- [ ] **v1.1** — Animated counters on KPI tile load
- [ ] **v1.2** — Real-time data simulation (auto-update every 5s)
- [ ] **v1.3** — Dark mode toggle
- [ ] **v1.4** — Mobile responsive breakpoints
- [ ] **v2.0** — Live API backend (FastAPI + BigQuery)
- [ ] **v2.1** — Multi-tenant authentication (SSO)
- [ ] **v2.2** — SOC 2 Type I readiness

---

## License

This source is published for evaluation and demonstration purposes by
Ronex Solutions LLC d/b/a OptiStreamAI. All rights reserved.
Contact `hello@optistreamai.com` for commercial licensing inquiries.

---

## Contact

- **Founder:** Alexander Motylev
- **Email:** hello@optistreamai.com
- **Calendly:** calendly.com/optistreamai
- **LinkedIn:** linkedin.com/in/alexandermotylev
- **Ronex Solutions LLC** d/b/a OptiStreamAI · Florida, USA

---

Built with focus on streaming-data observability. Production-validated approach.
Open to pilot conversations with U.S. streaming companies.
