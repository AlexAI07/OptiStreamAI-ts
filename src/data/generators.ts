// ============================================================
// Telemetry generation
// ------------------------------------------------------------
// Produces realistic minute-level streaming telemetry for the five
// reference streams, plants a handful of anomaly episodes, then runs the
// statistical detectors (anomalyDetection.ts) over the data so that the
// surfaced anomalies are the genuine output of detection — not hand-typed.
// Also emits raw events for the deterministic validator and ingestion logs.
// ============================================================

import {
  buildFeatureStats,
  forecastSeries,
  multivariateScore,
  severityFromScore,
  type FeatureVector,
} from '../services/anomalyDetection'
import { ANOMALY_PROFILES } from './anomalyProfiles'
import { makeRng, MINUTE, type Rng } from './seed'
import { STREAMS } from './streams'
import { validateBatch, type RawEvent } from '../services/validation'
import type {
  Anomaly,
  AnomalyType,
  DataIssue,
  LogEntry,
  LogLevel,
  SeriesPoint,
  Stream,
} from '../types'

const SEED = 20260614
const POINTS = 180 // minutes of history

// Which anomaly episodes to plant per stream (type + how recent).
const PLANTED: Record<string, { type: AnomalyType; recent: boolean }[]> = {
  'us-east-hvod': [
    { type: 'CDN cache miss', recent: true },
    { type: 'Duplicate event', recent: false },
  ],
  'eu-live': [
    { type: 'Regional outage', recent: true },
    { type: 'Buffering spike', recent: false },
  ],
  'latam-fast': [
    { type: 'ETL delay', recent: true },
    { type: 'Missing ad beacon', recent: false },
  ],
  'mobile-avod': [
    { type: 'Schema drift', recent: true },
    { type: 'Buffering spike', recent: false },
  ],
  'ctv-premium': [
    { type: 'Timestamp gap', recent: true },
    { type: 'CDN cache miss', recent: false },
  ],
}

interface Episode {
  type: AnomalyType
  start: number // index
  end: number // index (inclusive)
}

interface FeatureColumns {
  plays: number[]
  buffer_ms: number[]
  latency_ms: number[]
  errors: number[]
  adBeaconRate: number[]
  lag: number[]
  rejectRate: number[]
  events: number[]
}

function seasonal(tsMin: number): number {
  // gentle daily-ish curve so charts look alive
  const phase = (tsMin % 1440) / 1440
  return 0.82 + 0.18 * Math.sin(phase * Math.PI * 2 - Math.PI / 2)
}

function rampWeight(i: number, ep: Episode): number {
  // triangular intensity peaking mid-episode
  const span = ep.end - ep.start || 1
  const t = (i - ep.start) / span
  return Math.sin(t * Math.PI) // 0..1..0
}

function buildEpisodes(stream: Stream, rng: Rng): Episode[] {
  const planned = PLANTED[stream.id] ?? []
  return planned.map(({ type, recent }) => {
    const len = rng.int(7, 14)
    const start = recent
      ? POINTS - rng.int(len + 4, len + 22)
      : rng.int(20, POINTS - 70)
    return { type, start, end: Math.min(POINTS - 2, start + len) }
  })
}

function buildColumns(stream: Stream, rng: Rng, episodes: Episode[]): FeatureColumns {
  const cols: FeatureColumns = {
    plays: [],
    buffer_ms: [],
    latency_ms: [],
    errors: [],
    adBeaconRate: [],
    lag: [],
    rejectRate: [],
    events: [],
  }
  const baseLatency = 70 + rng.range(0, 50)
  const baseBuffer = 380 + rng.range(0, 220)
  const baseLag = 3 + rng.range(0, 2.5)

  for (let i = 0; i < POINTS; i++) {
    const tsMin = i
    let plays = stream.baselinePlays * seasonal(tsMin) * (1 + rng.gauss(0, 0.03))
    let buffer = baseBuffer * (1 + rng.gauss(0, 0.08))
    let latency = baseLatency * (1 + rng.gauss(0, 0.07))
    let errors = Math.max(0, rng.gauss(stream.baselinePlays * 0.0012, 4))
    let adBeacon = 0.985 - Math.abs(rng.gauss(0, 0.004))
    let lag = baseLag * (1 + rng.gauss(0, 0.12))
    let rejectRate = 0.0025 + Math.abs(rng.gauss(0, 0.001))

    // apply any active planted episode
    for (const ep of episodes) {
      if (i < ep.start || i > ep.end) continue
      const w = rampWeight(i, ep)
      switch (ep.type) {
        case 'CDN cache miss':
          latency *= 1 + 1.9 * w
          buffer *= 1 + 1.3 * w
          errors *= 1 + 1.4 * w
          break
        case 'ETL delay':
          lag *= 1 + 5.5 * w
          latency *= 1 + 0.5 * w
          break
        case 'Timestamp gap':
          plays *= 1 - 0.5 * w
          adBeacon -= 0.05 * w
          rejectRate += 0.01 * w
          break
        case 'Duplicate event':
          plays *= 1 + 0.5 * w
          rejectRate += 0.02 * w
          break
        case 'Missing ad beacon':
          adBeacon -= 0.42 * w
          break
        case 'Buffering spike':
          buffer *= 1 + 3.0 * w
          plays *= 1 - 0.16 * w
          break
        case 'Regional outage':
          plays *= 1 - 0.78 * w
          errors *= 1 + 7 * w
          latency *= 1 + 0.9 * w
          break
        case 'Schema drift':
          errors *= 1 + 5 * w
          rejectRate += 0.06 * w
          break
      }
    }

    plays = Math.max(0, Math.round(plays))
    const eventsPerPlay = 6 + rng.range(0, 1.5)
    const events = Math.round(plays * eventsPerPlay)
    cols.plays.push(plays)
    cols.buffer_ms.push(Math.round(buffer))
    cols.latency_ms.push(Math.round(latency))
    cols.errors.push(Math.round(errors))
    cols.adBeaconRate.push(Math.max(0.3, Math.min(0.999, adBeacon)))
    cols.lag.push(Math.max(0.5, +lag.toFixed(1)))
    cols.rejectRate.push(Math.min(0.12, rejectRate))
    cols.events.push(events)
  }
  return cols
}

function qualityScore(
  rejectRatio: number,
  anomalyScore: number,
  errors: number,
  maxErrors: number,
): number {
  let s = 100
  s -= rejectRatio * 100 * 6
  s -= anomalyScore * 30
  s -= maxErrors > 0 ? (errors / maxErrors) * 14 : 0
  return Math.max(38, Math.min(100, +s.toFixed(1)))
}

export interface GeneratedData {
  series: Record<string, SeriesPoint[]>
  anomalies: Anomaly[]
  issues: DataIssue[]
  logs: LogEntry[]
  rawValidation: ReturnType<typeof summarizeRaw>
  generatedAt: number
}

function summarizeRaw(events: RawEvent[]) {
  return { sampleCount: events.length }
}

/** Build per-stream series, run detectors, and assemble derived datasets. */
export function generateInitialData(now: number): GeneratedData {
  const rng = makeRng(SEED)
  const series: Record<string, SeriesPoint[]> = {}
  const anomalies: Anomaly[] = []
  const issues: DataIssue[] = []
  let anomalyCounter = 0
  let issueCounter = 0

  for (const stream of STREAMS) {
    const episodes = buildEpisodes(stream, rng)
    const cols = buildColumns(stream, rng, episodes)

    // --- ARIMA-style forecast on the primary KPI (plays) ---
    const fc = forecastSeries(cols.plays)

    // --- feature stats for multivariate (IsolationForest-style) scoring ---
    const playsDevCol = cols.plays.map((p, i) => Math.abs(p - fc.predicted[i]))
    const stats = buildFeatureStats({
      playsDeviation: playsDevCol,
      buffer_ms: cols.buffer_ms,
      latency_ms: cols.latency_ms,
      errors: cols.errors,
      adBeaconMiss: cols.adBeaconRate.map((r) => 1 - r),
      lag: cols.lag,
    })

    const maxErrors = Math.max(...cols.errors, 1)
    const points: SeriesPoint[] = []
    let lastAnomalyIdx = -10

    for (let i = 0; i < POINTS; i++) {
      const vec: FeatureVector = {
        playsDeviation: playsDevCol[i],
        buffer_ms: cols.buffer_ms[i],
        latency_ms: cols.latency_ms[i],
        errors: cols.errors[i],
        adBeaconMiss: 1 - cols.adBeaconRate[i],
        lag: cols.lag[i],
      }
      const ms = multivariateScore(vec, stats)
      const rejected = Math.round(cols.events[i] * cols.rejectRate[i])
      const valid = cols.events[i] - rejected
      const ts = now - (POINTS - 1 - i) * MINUTE

      const point: SeriesPoint = {
        ts,
        plays: cols.plays[i],
        validEvents: valid,
        rejectedEvents: rejected,
        buffer_ms: cols.buffer_ms[i],
        latency_ms: cols.latency_ms[i],
        errors: cols.errors[i],
        adBeaconRate: +cols.adBeaconRate[i].toFixed(3),
        throughput: +(cols.events[i] / 60).toFixed(1),
        lag: cols.lag[i],
        qualityScore: qualityScore(
          cols.rejectRate[i],
          ms.score,
          cols.errors[i],
          maxErrors,
        ),
        forecast: Math.round(fc.predicted[i]),
        lower: Math.round(fc.lower[i]),
        upper: Math.round(fc.upper[i]),
        anomalyScore: +ms.score.toFixed(3),
      }
      points.push(point)

      // --- decide whether this point is an anomaly ---
      const outOfBounds =
        cols.plays[i] < fc.lower[i] || cols.plays[i] > fc.upper[i]
      const isAnom = (ms.score >= 0.45 || outOfBounds) && i - lastAnomalyIdx >= 4
      if (isAnom) {
        lastAnomalyIdx = i
        const ep = episodes.find((e) => i >= e.start && i <= e.end)
        const type: AnomalyType = ep ? ep.type : inferType(ms.contributions)
        const profile = ANOMALY_PROFILES[type]
        const score = Math.max(ms.score, outOfBounds ? 0.62 : 0)
        anomalies.push({
          id: `ANM-${String(++anomalyCounter).padStart(4, '0')}`,
          ts,
          streamId: stream.id,
          type,
          model: profile.model,
          score: +score.toFixed(3),
          severity: severityFromScore(score),
          status: 'open',
          summary: buildSummary(type, stream, cols, i, fc.predicted[i]),
          rootCauseHypothesis: profile.rootCause,
          featureContributions: ms.contributions.slice(0, 5).map((c) => ({
            feature: c.feature,
            contribution: +c.contribution.toFixed(3),
          })),
          metric: profile.metric,
          observed: readMetric(profile.metric, cols, i),
          expected: profile.metric === 'plays' ? Math.round(fc.predicted[i]) : baselineOf(profile.metric, cols),
          lower: Math.round(fc.lower[i]),
          upper: Math.round(fc.upper[i]),
        })

        issues.push({
          id: `ISS-${String(++issueCounter).padStart(4, '0')}`,
          ts,
          severity: severityFromScore(score),
          issueType: type,
          streamId: stream.id,
          rootCause: profile.rootCause,
          status: 'open',
          source: 'anomaly',
        })
      }
    }
    series[stream.id] = points
  }

  // --- deterministic validation over a raw-event batch -> validation issues ---
  const rawEvents = generateRawEvents(now)
  const vres = validateBatch(rawEvents)
  for (const f of vres.failures.slice(0, 24)) {
    issues.push({
      id: `ISS-${String(++issueCounter).padStart(4, '0')}`,
      ts: f.ts,
      severity: f.severity,
      issueType: f.issueType,
      streamId: f.streamId,
      rootCause: f.reason,
      status: 'open',
      source: 'validation',
    })
  }

  anomalies.sort((a, b) => b.ts - a.ts)
  issues.sort((a, b) => b.ts - a.ts)

  const logs = generateLogs(series, anomalies, now)

  return {
    series,
    anomalies,
    issues,
    logs,
    rawValidation: { ...summarizeRaw(rawEvents), ...vres },
    generatedAt: now,
  }
}

function inferType(
  contributions: { feature: string; contribution: number }[],
): AnomalyType {
  const top = contributions[0]?.feature ?? ''
  if (top.startsWith('latency')) return 'CDN cache miss'
  if (top.startsWith('buffer')) return 'Buffering spike'
  if (top.startsWith('ingest_lag')) return 'ETL delay'
  if (top.startsWith('ad_beacon')) return 'Missing ad beacon'
  if (top.startsWith('error')) return 'Schema drift'
  return 'Regional outage'
}

function readMetric(metric: string, cols: FeatureColumns, i: number): number {
  switch (metric) {
    case 'plays':
      return cols.plays[i]
    case 'buffer_ms':
      return cols.buffer_ms[i]
    case 'latency_ms':
      return cols.latency_ms[i]
    case 'errors':
      return cols.errors[i]
    case 'lag':
      return cols.lag[i]
    case 'adBeaconRate':
      return +(cols.adBeaconRate[i] * 100).toFixed(1)
    default:
      return cols.plays[i]
  }
}

function baselineOf(metric: string, cols: FeatureColumns): number {
  const arr = (cols as unknown as Record<string, number[]>)[metric] ?? cols.plays
  const sorted = [...arr].sort((a, b) => a - b)
  const med = sorted[Math.floor(sorted.length / 2)]
  return metric === 'adBeaconRate' ? +(med * 100).toFixed(1) : Math.round(med)
}

function buildSummary(
  type: AnomalyType,
  stream: Stream,
  cols: FeatureColumns,
  i: number,
  forecastPlays: number,
): string {
  const m = ANOMALY_PROFILES[type].metric
  switch (type) {
    case 'CDN cache miss':
      return `Latency ${cols.latency_ms[i]}ms (≈${Math.round(
        cols.latency_ms[i] / Math.max(1, baselineOf('latency_ms', cols)),
      )}× baseline) with rising rebuffering on ${stream.name}.`
    case 'ETL delay':
      return `Ingestion lag ${cols.lag[i]}s on ${stream.name} — events arriving late to BigQuery.`
    case 'Timestamp gap':
      return `Plays ${cols.plays[i]} vs forecast ${Math.round(
        forecastPlays,
      )} — gap in the event timeline on ${stream.name}.`
    case 'Duplicate event':
      return `Plays ${cols.plays[i]} above forecast ${Math.round(
        forecastPlays,
      )} — duplicate-event inflation on ${stream.name}.`
    case 'Missing ad beacon':
      return `Ad beacon rate ${(cols.adBeaconRate[i] * 100).toFixed(
        1,
      )}% on ${stream.name} — impressions firing without beacons.`
    case 'Buffering spike':
      return `Buffer ${cols.buffer_ms[i]}ms on ${stream.name} with plays dipping below forecast.`
    case 'Regional outage':
      return `Plays collapsed to ${cols.plays[i]} (forecast ${Math.round(
        forecastPlays,
      )}) with error surge on ${stream.name}.`
    case 'Schema drift':
      return `Error/reject surge on ${stream.name} — ${cols.errors[i]} errors/min, likely schema change.`
    default:
      return `Anomaly on ${stream.name} (metric ${m}).`
  }
}

// ---- raw events for the deterministic validator -------------------------
// Generated chronologically per stream (≈1/min) so the timestamp-gap rule
// only fires on deliberately injected gaps, and reject rates stay realistic.
export function generateRawEvents(now: number): RawEvent[] {
  const rng = makeRng(SEED + 7)
  const events: RawEvent[] = []
  const types = ['play', 'pause', 'heartbeat', 'error', 'ad_start', 'ad_complete']
  const perStream = 110
  let counter = 0

  for (const stream of STREAMS) {
    let ts = now - perStream * MINUTE
    for (let k = 0; k < perStream; k++) {
      ts += MINUTE + rng.int(-6000, 6000) // ~1 min cadence with jitter
      const id = `evt-${stream.id}-${(counter++).toString(36)}`
      const e: RawEvent = {
        eventId: id,
        streamId: stream.id,
        timestamp: ts,
        receivedAt: ts + rng.int(200, 4000),
        eventType: rng.pick(types),
        plays: rng.int(0, 4),
        buffer_ms: rng.int(0, 1200),
        latency_ms: rng.int(40, 220),
      }
      // inject ~6% invalid records, distributed across every rule
      const roll = rng.next()
      if (roll < 0.012) e.eventType = null // missing required field
      else if (roll < 0.022) e.streamId = '' // missing required field
      else if (roll < 0.034) e.plays = -rng.int(1, 5) // negative plays
      else if (roll < 0.046) e.buffer_ms = rng.int(16000, 42000) // out of range
      else if (roll < 0.056) e.receivedAt = ts + rng.int(150000, 400000) // clock skew
      else if (roll < 0.062) {
        ts += rng.int(360000, 600000) // real timeline gap (>5min)
        e.timestamp = ts
        e.receivedAt = ts + rng.int(200, 4000)
      }
      events.push(e)
      // a rare exact duplicate (at-least-once delivery)
      if (roll > 0.99) events.push({ ...e, receivedAt: e.receivedAt + 40 })
    }
  }
  return events
}

// ---- ingestion logs -----------------------------------------------------
function generateLogs(
  series: Record<string, SeriesPoint[]>,
  anomalies: Anomaly[],
  now: number,
): LogEntry[] {
  const rng = makeRng(SEED + 13)
  const logs: LogEntry[] = []
  let c = 0
  const push = (ts: number, level: LogLevel, streamId: string, message: string) =>
    logs.push({ id: `log-${c++}`, ts, level, streamId, message })

  // anomaly-driven critical/warn lines
  for (const a of anomalies.slice(0, 16)) {
    push(
      a.ts,
      a.severity === 'critical' ? 'CRIT' : 'WARN',
      a.streamId,
      `${a.type} detected (${a.model}, score ${a.score.toFixed(2)}) — ${a.id}`,
    )
  }
  // healthy heartbeat lines
  for (const [sid, pts] of Object.entries(series)) {
    for (let k = 0; k < 4; k++) {
      const p = pts[pts.length - 1 - rng.int(0, 12)]
      push(
        p.ts,
        p.qualityScore > 92 ? 'OK' : 'INFO',
        sid,
        `ingest ok — ${p.throughput.toLocaleString()} ev/s, lag ${p.lag}s, dq ${p.qualityScore}`,
      )
    }
  }
  push(now, 'INFO', STREAMS[0].id, 'consumer group rebalanced, partitions=24')
  return logs.sort((a, b) => b.ts - a.ts)
}
