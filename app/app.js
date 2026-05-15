/* ============================================================
   OptiStreamAI — Application Logic + Synthetic Data
   Single-page interactive prototype.
   Ronex Solutions LLC d/b/a OptiStreamAI · 2026
   ============================================================ */

/* ---------- Deterministic synthetic data ---------- */
// Use a seeded PRNG so the demo looks the same every time
let _seed = 42;
function srand() {
  _seed = (_seed * 9301 + 49297) % 233280;
  return _seed / 233280;
}
function reseed(n) { _seed = n; }

function timeSeries(numPoints, base, variance, anomalyAt=null, anomalyMag=0) {
  reseed(42 + base);
  const points = [];
  for (let i = 0; i < numPoints; i++) {
    let v = base + (srand() - 0.5) * variance;
    if (anomalyAt !== null && i === anomalyAt) v += anomalyMag;
    points.push(Math.max(0, v));
  }
  return points;
}

function hours24Labels(stepMin=60) {
  // Returns 24 labels like "00:00", "01:00", ...
  const labels = [];
  for (let h = 0; h < 24; h++) {
    labels.push(`${String(h).padStart(2, '0')}:00`);
  }
  return labels;
}

/* ---------- Page navigation ---------- */
const views = {
  dashboard: document.getElementById('view-dashboard'),
  ingestion: document.getElementById('view-ingestion'),
  anomaly: document.getElementById('view-anomaly'),
  incidents: document.getElementById('view-incidents'),
  feedback: document.getElementById('view-feedback')
};
const navLinks = document.querySelectorAll('.topnav a');
const chartRegistry = {};  // track Chart instances so we don't double-render

function showView(name) {
  for (const k of Object.keys(views)) {
    views[k].hidden = (k !== name);
  }
  navLinks.forEach(a => {
    a.classList.toggle('active', a.dataset.view === name);
  });
  // Initialize charts for the active view (idempotent)
  if (name === 'dashboard') initDashboardChart();
  if (name === 'ingestion') initIngestionChart();
  if (name === 'anomaly') initAnomalyChart();
}

navLinks.forEach(a => {
  a.addEventListener('click', e => {
    e.preventDefault();
    showView(a.dataset.view);
    history.replaceState(null, '', `#${a.dataset.view}`);
  });
});

// Deep-link support — navigate to ?view=anomaly or #anomaly
function viewFromUrl() {
  const hash = (location.hash || '').replace('#', '').trim();
  if (hash && views[hash]) return hash;
  const qs = new URLSearchParams(location.search);
  const q = qs.get('view');
  if (q && views[q]) return q;
  return 'dashboard';
}

/* ---------- Filters (just visual / smooth UX) ---------- */
document.getElementById('apply-filters').addEventListener('click', () => {
  const btn = document.getElementById('apply-filters');
  btn.textContent = 'Applied ✓';
  btn.style.background = '#10B981';
  setTimeout(() => {
    btn.textContent = 'Apply';
    btn.style.background = '';
  }, 1500);
});

/* ============================================================
   DASHBOARD VIEW
   ============================================================ */
const dqIssues = [
  { ts: '2026-05-14 14:23', sev: 'high', issue: 'Integrity Drift', stream: 'US-East HVOD', rc: 'CDN cache miss', status: 'investigating' },
  { ts: '2026-05-14 13:52', sev: 'medium', issue: 'Late Arrival', stream: 'EU-Live', rc: 'ETL delay', status: 'mitigated' },
  { ts: '2026-05-14 12:40', sev: 'medium', issue: 'Schema Drift', stream: 'US-West Ad', rc: 'Upstream rename', status: 'mitigated' },
  { ts: '2026-05-14 11:05', sev: 'critical', issue: 'Volume Anomaly', stream: 'US-East HVOD', rc: 'Misconfigured CDN', status: 'investigating' },
  { ts: '2026-05-14 10:18', sev: 'low', issue: 'Range Violation', stream: 'LATAM FAST', rc: 'Geo outlier', status: 'mitigated' },
  { ts: '2026-05-14 08:46', sev: 'medium', issue: 'Freshness SLA', stream: 'APAC Live', rc: 'Network jitter', status: 'mitigated' },
];

function renderDashboardTable() {
  const tbody = document.getElementById('tbl-recent-issues');
  tbody.innerHTML = '';
  dqIssues.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${r.ts}</td>
      <td><span class="sev sev-${r.sev}">${r.sev.charAt(0).toUpperCase()+r.sev.slice(1)}</span></td>
      <td>${r.issue}</td>
      <td>${r.stream}</td>
      <td>${r.rc}</td>
      <td><span class="status status-${r.status.replace(/\s+/g,'-')}">${r.status.charAt(0).toUpperCase()+r.status.slice(1)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function initDashboardChart() {
  if (chartRegistry.dq) return;
  const ctx = document.getElementById('chart-dq-score');
  if (!ctx) return;
  const labels = hours24Labels();
  const scores = timeSeries(24, 96, 6).map((v, i) => i === 11 ? v - 22 : v);
  chartRegistry.dq = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Data Quality Score',
        data: scores,
        borderColor: '#3B5BDB',
        backgroundColor: 'rgba(59,91,219,0.08)',
        borderWidth: 2.5,
        tension: 0.35,
        pointRadius: 0,
        pointHoverRadius: 5,
        fill: true,
      }]
    },
    options: chartOpts(60, 100, '%')
  });
}

/* ============================================================
   INGESTION VIEW
   ============================================================ */
const streams = [
  { name: 'US-East HVOD',   status: 'healthy', events: '1.25M', errors: 210, lag: 180, updated: '14:10:02' },
  { name: 'US-West HVOD',   status: 'healthy', events: '1.18M', errors: 142, lag: 165, updated: '14:10:02' },
  { name: 'EU-Live',        status: 'healthy', events: '720K',  errors: 58,  lag: 210, updated: '14:10:01' },
  { name: 'LATAM FAST',     status: 'healthy', events: '410K',  errors: 96,  lag: 240, updated: '14:10:01' },
  { name: 'APAC Live',      status: 'healthy', events: '385K',  errors: 71,  lag: 195, updated: '14:10:00' },
  { name: 'US-East Ad',     status: 'healthy', events: '520K',  errors: 33,  lag: 145, updated: '14:10:00' },
];

const ingestionLogs = [
  { time: '14:10:05', cls: 'ok',   msg: 'US-East HVOD batch 4821 committed (51,234 rows) [healthy]' },
  { time: '14:10:04', cls: 'info', msg: 'EU-Live schema validator passed (98 columns)' },
  { time: '14:10:03', cls: 'ok',   msg: 'US-West HVOD checkpoint 3120 saved' },
  { time: '14:10:01', cls: 'crit', msg: 'LATAM FAST spike detected, retry scheduled [critical]' },
  { time: '14:10:00', cls: 'ok',   msg: 'APAC Live freshness check passed (lag 195ms)' },
  { time: '14:09:58', cls: 'warn', msg: 'US-East Ad partition 7 lag >250ms (auto-recovered)' },
  { time: '14:09:55', cls: 'info', msg: 'Backfill job ingestion-r4 started (range: 2026-05-13)' },
  { time: '14:09:52', cls: 'ok',   msg: 'US-East HVOD batch 4820 committed (49,872 rows) [healthy]' },
  { time: '14:09:48', cls: 'info', msg: 'BigQuery sink optistreamai.streaming_events rotated' },
  { time: '14:09:45', cls: 'ok',   msg: 'LATAM FAST recovered, throughput 410K/s [healthy]' },
];

function renderStreamsTable() {
  const tbody = document.getElementById('tbl-streams');
  tbody.innerHTML = '';
  streams.forEach(s => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${s.name}</strong></td>
      <td><span class="status status-${s.status}">${s.status.charAt(0).toUpperCase()+s.status.slice(1)}</span></td>
      <td>${s.events}</td>
      <td>${s.errors}</td>
      <td>${s.lag}</td>
      <td>${s.updated}</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderIngestionLogs() {
  const box = document.getElementById('ingestion-logs');
  box.innerHTML = '';
  ingestionLogs.forEach(l => {
    const line = document.createElement('div');
    line.className = 'log-line';
    line.innerHTML = `<span class="log-time">${l.time}</span><span class="log-msg ${l.cls}">${l.msg}</span>`;
    box.appendChild(line);
  });
}

function initIngestionChart() {
  if (chartRegistry.ing) return;
  const ctx = document.getElementById('chart-ingestion');
  if (!ctx) return;
  const labels = hours24Labels();
  const playback = timeSeries(24, 1100, 200);
  const ad       = timeSeries(24, 850,  180);
  const userEng  = timeSeries(24, 520,  120);
  chartRegistry.ing = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        seriesDataset('Playback', playback, '#3B82F6', false),
        seriesDataset('Ad Telemetry', ad, '#F59E0B', false),
        seriesDataset('User Engagement', userEng, '#10B981', false),
      ]
    },
    options: chartOpts(0, 1500, ' K/s', false)
  });
}

/* ============================================================
   ANOMALY DETECTION VIEW
   ============================================================ */
const anomalies = [
  { ts: '11:05', stream: 'US-East HVOD', score: 0.92, sev: 'critical', model: 'ARIMA v2',    status: 'investigating' },
  { ts: '11:40', stream: 'EU-Live',      score: 0.71, sev: 'high',     model: 'Prophet v1',  status: 'triaged' },
  { ts: '09:22', stream: 'LATAM FAST',   score: 0.66, sev: 'high',     model: 'Isolation Forest', status: 'triaged' },
  { ts: '08:51', stream: 'US-West Ad',   score: 0.58, sev: 'medium',   model: 'ARIMA v2',    status: 'mitigated' },
  { ts: '07:14', stream: 'APAC Live',    score: 0.42, sev: 'medium',   model: 'Prophet v1',  status: 'mitigated' },
  { ts: '03:47', stream: 'US-East HVOD', score: 0.38, sev: 'low',      model: 'Isolation Forest', status: 'closed' },
];

function renderAnomaliesTable() {
  const tbody = document.getElementById('tbl-anomalies');
  tbody.innerHTML = '';
  anomalies.forEach(a => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${a.ts}</td>
      <td><strong>${a.stream}</strong></td>
      <td>${a.score.toFixed(2)}</td>
      <td><span class="sev sev-${a.sev}">${a.sev.charAt(0).toUpperCase()+a.sev.slice(1)}</span></td>
      <td>${a.model}</td>
      <td><span class="status status-${a.status.replace(/\s+/g,'-')}">${a.status.charAt(0).toUpperCase()+a.status.slice(1)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function initAnomalyChart() {
  if (chartRegistry.an) return;
  const ctx = document.getElementById('chart-anomaly-score');
  if (!ctx) return;
  const labels = hours24Labels();
  // Mostly low score (0.1–0.3), with spikes
  reseed(101);
  const scores = [];
  for (let i = 0; i < 24; i++) {
    let s = 0.18 + (srand() - 0.5) * 0.18;
    if (i === 11) s = 0.92;
    if (i === 16) s = 0.71;
    if (i === 9)  s = 0.66;
    scores.push(Math.max(0, Math.min(1, s)));
  }
  chartRegistry.an = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Anomaly Score',
        data: scores,
        borderColor: '#F59E0B',
        backgroundColor: 'rgba(245,158,11,0.10)',
        borderWidth: 2.5,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 5,
        pointBackgroundColor: scores.map(s => s > 0.85 ? '#EF4444' : (s > 0.6 ? '#F59E0B' : '#FCD34D')),
        pointBorderColor: 'white',
        pointBorderWidth: 1.5,
        fill: true,
      }]
    },
    options: chartOpts(0, 1, '', false, true)
  });
}

/* ============================================================
   INCIDENTS VIEW
   ============================================================ */
const corrEvents = [
  { ts: '2026-05-14 10:55', comp: 'Ingestion',  type: 'Throughput Spike', impact: 'High',     notes: 'Shard 12 retries' },
  { ts: '2026-05-14 11:02', comp: 'Validation', type: 'Freshness Breach', impact: 'High',     notes: 'Ad-impressions table lag 410ms' },
  { ts: '2026-05-14 11:05', comp: 'ML Model',   type: 'Anomaly Score 0.92', impact: 'Critical', notes: 'Play count divergence' },
  { ts: '2026-05-14 11:08', comp: 'API',        type: 'Latency Surge',    impact: 'Critical', notes: 'p99 jumped from 180ms → 720ms' },
  { ts: '2026-05-14 11:14', comp: 'Dashboard',  type: 'User-Visible Error', impact: 'Medium', notes: 'Catalog rendering errors on US-East' },
];

function renderCorrEventsTable() {
  const tbody = document.getElementById('tbl-corr-events');
  tbody.innerHTML = '';
  corrEvents.forEach(e => {
    const tr = document.createElement('tr');
    const imp = e.impact.toLowerCase();
    tr.innerHTML = `
      <td>${e.ts}</td>
      <td>${e.comp}</td>
      <td>${e.type}</td>
      <td><span class="sev sev-${imp}">${e.impact}</span></td>
      <td>${e.notes}</td>
    `;
    tbody.appendChild(tr);
  });
}

/* ============================================================
   FEEDBACK VIEW
   ============================================================ */
const feedback = [
  { id: 'INC-2317', owner: 'A. Rivera', rc: 'CDN cache miss',     resolution: 'Rolled back 12:05',   update: 'Not required',    status: 'closed' },
  { id: 'INC-2319', owner: 'L. Chen',   rc: 'ETL delay',           resolution: 'Retry at 13:20',      update: 'Retrain scheduled', status: 'open' },
  { id: 'INC-2320', owner: 'S. Patel',  rc: 'Regional outage',     resolution: 'Pending vendor update', update: 'Pending',       status: 'in progress' },
  { id: 'INC-2321', owner: 'A. Rivera', rc: 'Schema rename',       resolution: 'Self-healed by validator', update: 'Not required', status: 'closed' },
  { id: 'INC-2322', owner: 'L. Chen',   rc: 'Late-arriving events',resolution: 'Adjusted freshness SLO', update: 'Threshold tuned', status: 'closed' },
];

function renderFeedbackTable() {
  const tbody = document.getElementById('tbl-feedback');
  tbody.innerHTML = '';
  feedback.forEach(f => {
    const tr = document.createElement('tr');
    const statusClass = f.status.replace(/\s+/g,'-');
    const updateClass = f.update.toLowerCase() === 'not required' ? 'not-required'
                     : (f.update.toLowerCase() === 'pending' ? 'pending' : '');
    tr.innerHTML = `
      <td><strong>${f.id}</strong></td>
      <td>${f.owner}</td>
      <td>${f.rc}</td>
      <td>${f.resolution}</td>
      <td><span class="status status-${updateClass}">${f.update}</span></td>
      <td><span class="status status-${statusClass}">${f.status.charAt(0).toUpperCase()+f.status.slice(1)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

/* ============================================================
   CHART OPTIONS HELPER
   ============================================================ */
function chartOpts(min, max, unit='', stacked=false, percentScore=false) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0F172A',
        titleColor: '#F1F5F9',
        bodyColor: '#E2E8F0',
        padding: 10,
        cornerRadius: 6,
        displayColors: true,
        callbacks: {
          label: ctx => {
            const v = ctx.parsed.y;
            const formatted = percentScore ? v.toFixed(2) : (v >= 1000 ? (v/1000).toFixed(2)+'K' : v.toFixed(0));
            return `${ctx.dataset.label}: ${formatted}${unit}`;
          }
        }
      }
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#9CA3AF', font: { size: 10 }, maxRotation: 0, autoSkipPadding: 14 }
      },
      y: {
        min, max,
        grid: { color: '#F1F3F8', drawBorder: false },
        ticks: {
          color: '#9CA3AF', font: { size: 10 },
          callback: (v) => percentScore ? v.toFixed(1) : (v >= 1000 ? (v/1000).toFixed(0)+'K' : v.toFixed(0))
        },
        stacked
      }
    }
  };
}

function seriesDataset(label, data, color, fill=true) {
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: hexToRgba(color, 0.08),
    borderWidth: 2,
    tension: 0.35,
    pointRadius: 0,
    pointHoverRadius: 4,
    fill,
  };
}

function hexToRgba(hex, a) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${a})`;
}

/* ============================================================
   DEMO TOUR — auto-walks through 5 views with on-screen captions
   Timed to match the 2:00 Loom script.
   ============================================================ */

// Each beat: { startSec, view, caption }
// Total: 120 seconds = 2:00
const TOUR_BEATS = [
  { t: 0,   view: 'dashboard',
    caption: "Welcome to OptiStreamAI — the data quality and observability platform built for U.S. video streaming." },
  { t: 6,   view: 'dashboard',
    caption: "On the Dashboard we ingest 5.2 million valid events today. Anomaly rate sits at 1.8%, latency at 240 ms." },
  { t: 14,  view: 'dashboard',
    caption: "But notice this dip in the quality score at 11 AM. A deploy quietly broke our session tracking — let's see how the platform caught it." },
  { t: 22,  view: 'ingestion',
    caption: "Ingestion Monitoring shows 28 active streams in real time. Throughput, lag, and error rate by stream." },
  { t: 30,  view: 'ingestion',
    caption: "Down in the logs you can see LATAM FAST spiked at 14:10 and auto-recovered. Every event is tracked from source to sink." },
  { t: 38,  view: 'anomaly',
    caption: "This is the marquee module — Anomaly Detection. Our ensemble model fires Isolation Forest, ARIMA, and Prophet in parallel." },
  { t: 47,  view: 'anomaly',
    caption: "It flagged a 0.92 anomaly score at 11:05 UTC with 94% confidence — three minutes after the deploy, before any user-facing metric moved." },
  { t: 58,  view: 'anomaly',
    caption: "The right sidebar names the root cause: misconfigured CDN cache in US-East. Plays dropped 42%, buffering up 33%." },
  { t: 68,  view: 'incidents',
    caption: "The Incident Correlation Center maps how the failure propagated — Data Source through Ingestion, Validation, ML Model, API, to the Dashboard View." },
  { t: 79,  view: 'incidents',
    caption: "The platform identified deployment #5487 as the suspect change and suggested a runbook: roll back, purge CDN, rerun validation." },
  { t: 90,  view: 'feedback',
    caption: "Finally, the Feedback Loop. Every investigation feeds back into model improvement — opened, triaged, root cause, retrain." },
  { t: 100, view: 'feedback',
    caption: "Seven closed loops this week. The platform learns from every incident — that's the difference from rule-based DQ tools." },
  { t: 108, view: 'dashboard',
    caption: "Two minutes. OptiStreamAI deploys as a Python library or BigQuery ML. Running 14-day technical evaluations now — calendly.com/optistreamai." },
  { t: 120, view: 'dashboard', stop: true,
    caption: "" },
];

const tour = {
  running: false,
  startedAt: 0,
  pauseTimer: null,
  rafId: null,
};

function fmtMs(ms) {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
}

function startTour() {
  if (tour.running) return;
  tour.running = true;
  tour.startedAt = performance.now();
  document.body.classList.add('tour-running');
  document.getElementById('tour-overlay').hidden = false;
  document.getElementById('btn-tour').textContent = '■ Stop Tour';
  document.getElementById('btn-tour').classList.add('running');

  // schedule all beats
  tour.timers = [];
  TOUR_BEATS.forEach((beat, i) => {
    const tm = setTimeout(() => fireBeat(beat, i), beat.t * 1000);
    tour.timers.push(tm);
  });
  // progress + clock updater
  function tick() {
    if (!tour.running) return;
    const elapsed = performance.now() - tour.startedAt;
    const pct = Math.min(100, (elapsed / 120000) * 100);
    document.getElementById('tour-progress-bar').style.width = pct + '%';
    document.getElementById('tour-time').textContent = `${fmtMs(elapsed)} / 2:00`;
    tour.rafId = requestAnimationFrame(tick);
  }
  tick();
}

function fireBeat(beat, index) {
  if (!tour.running) return;
  if (beat.stop) {
    stopTour();
    return;
  }
  // Switch view
  if (beat.view) {
    showView(beat.view);
    history.replaceState(null, '', `#${beat.view}`);
  }
  // Animate caption swap
  const textEl = document.getElementById('tour-text');
  textEl.classList.add('swap');
  setTimeout(() => {
    textEl.textContent = beat.caption;
    textEl.classList.remove('swap');
    // re-trigger fade-in animation
    void textEl.offsetWidth;
    textEl.style.animation = 'none';
    setTimeout(() => textEl.style.animation = '', 10);
  }, 200);
}

function stopTour() {
  if (!tour.running) return;
  tour.running = false;
  (tour.timers || []).forEach(t => clearTimeout(t));
  if (tour.rafId) cancelAnimationFrame(tour.rafId);
  document.body.classList.remove('tour-running');
  document.getElementById('tour-overlay').hidden = true;
  document.getElementById('btn-tour').textContent = '▶ Demo Tour';
  document.getElementById('btn-tour').classList.remove('running');
  document.getElementById('tour-progress-bar').style.width = '0%';
}

document.getElementById('btn-tour').addEventListener('click', () => {
  tour.running ? stopTour() : startTour();
});
document.getElementById('tour-stop').addEventListener('click', stopTour);

// Keyboard: press 'T' to start tour, 'Esc' to stop
document.addEventListener('keydown', e => {
  if (e.key === 't' && !e.ctrlKey && !e.metaKey && !e.altKey &&
      !['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)) {
    tour.running ? stopTour() : startTour();
  }
  if (e.key === 'Escape' && tour.running) stopTour();
});

// Auto-start tour if URL has ?tour=1 (used for video capture)
function maybeAutoStartTour() {
  const qs = new URLSearchParams(location.search);
  if (qs.get('tour') === '1') {
    setTimeout(startTour, 800);
  }
}

/* ============================================================
   BOOTSTRAP
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  renderDashboardTable();
  renderStreamsTable();
  renderIngestionLogs();
  renderAnomaliesTable();
  renderCorrEventsTable();
  renderFeedbackTable();
  showView(viewFromUrl());
  maybeAutoStartTour();
});
