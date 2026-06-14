// ============================================================
// Central in-memory store (React context)
// ------------------------------------------------------------
// Holds generated telemetry + derived datasets, runs a live simulation
// tick (which re-runs the real detectors on each new point), and exposes
// the QA workflow actions. Anomalies -> incidents -> feedback are derived
// reactively; user actions are stored as overrides so they persist across
// the live re-correlation on every tick.
// ============================================================

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  buildFeatureStats,
  forecastSeries,
  multivariateScore,
  severityFromScore,
  type FeatureVector,
} from './anomalyDetection'
import { correlateIncidents } from './correlation'
import { buildFeedback } from './feedback'
import { generateInitialData } from '../data/generators'
import { ANOMALY_PROFILES } from '../data/anomalyProfiles'
import { MINUTE } from '../data/seed'
import { STREAMS, streamName } from '../data/streams'
import type {
  Anomaly,
  AnomalyStatus,
  AnomalyType,
  DataIssue,
  FeedbackItem,
  FeedbackStatus,
  Filters,
  Incident,
  IncidentStatus,
  IssueStatus,
  LogEntry,
  SeriesPoint,
} from '../types'

const TICK_MS = 4000
const WINDOW = 180

interface IncidentOverride {
  status: IncidentStatus
  resolvedAt?: number
}
interface FeedbackOverride {
  status: FeedbackStatus
  modelUpdate?: string
}

export interface SimContextValue {
  now: number
  series: Record<string, SeriesPoint[]>
  anomalies: Anomaly[]
  issues: DataIssue[]
  incidents: Incident[]
  feedback: FeedbackItem[]
  logs: LogEntry[]
  filters: Filters
  selectedAnomalyId: string | null
  selectedIncidentId: string | null
  setFilters: (f: Partial<Filters>) => void
  resetFilters: () => void
  selectAnomaly: (id: string | null) => void
  selectIncident: (id: string | null) => void
  // workflow actions
  resolveAnomaly: (id: string) => void
  setAnomalyStatus: (id: string, status: AnomalyStatus) => void
  setIncidentStatus: (id: string, status: IncidentStatus) => void
  resolveIssue: (id: string) => void
  scheduleRetrain: (feedbackId: string) => void
  updateRulePack: (feedbackId: string) => void
  markFeedbackResolved: (feedbackId: string) => void
}

const SimContext = createContext<SimContextValue | null>(null)

const DEFAULT_FILTERS: Filters = {
  range: '6h',
  platform: 'all',
  region: 'all',
  streamType: 'all',
}

function gauss(mean = 0, sd = 1): number {
  let s = 0
  for (let i = 0; i < 6; i++) s += Math.random()
  return mean + (s - 3) * (sd / 1.2247)
}
function revert(curr: number, base: number, k = 0.25, noise = 0.05): number {
  return curr + (base - curr) * k + gauss(0, base * noise)
}
function seasonalNow(now: number): number {
  const min = (now / MINUTE) % 1440
  return 0.85 + 0.15 * Math.sin((min / 1440) * Math.PI * 2 - Math.PI / 2)
}

interface RawNext {
  plays: number
  buffer_ms: number
  latency_ms: number
  errors: number
  adBeaconRate: number
  lag: number
  rejectRate: number
}

function perturb(raw: RawNext, type: AnomalyType): RawNext {
  const r = { ...raw }
  switch (type) {
    case 'CDN cache miss':
      r.latency_ms *= 2.6
      r.buffer_ms *= 2.1
      r.errors *= 2
      break
    case 'ETL delay':
      r.lag *= 5
      r.latency_ms *= 1.4
      break
    case 'Timestamp gap':
      r.plays *= 0.5
      r.rejectRate += 0.01
      break
    case 'Duplicate event':
      r.plays *= 1.45
      r.rejectRate += 0.02
      break
    case 'Missing ad beacon':
      r.adBeaconRate *= 0.6
      break
    case 'Buffering spike':
      r.buffer_ms *= 3.4
      r.plays *= 0.85
      break
    case 'Regional outage':
      r.plays *= 0.25
      r.errors *= 7
      r.latency_ms *= 1.8
      break
    case 'Schema drift':
      r.errors *= 5
      r.rejectRate += 0.06
      break
  }
  return r
}

/** Score one new point against its stream window using the real detectors. */
function scoreNext(
  pts: SeriesPoint[],
  raw: RawNext,
): {
  point: SeriesPoint
  outOfBounds: boolean
  contributions: { feature: string; contribution: number }[]
  ts: number
} {
  const ts = Date.now()
  const plays = [...pts.map((p) => p.plays), raw.plays]
  const fc = forecastSeries(plays)
  const idx = plays.length - 1

  const playsDevCol = plays.map((p, i) => Math.abs(p - fc.predicted[i]))
  const buffer = [...pts.map((p) => p.buffer_ms), raw.buffer_ms]
  const latency = [...pts.map((p) => p.latency_ms), raw.latency_ms]
  const errors = [...pts.map((p) => p.errors), raw.errors]
  const adMiss = [
    ...pts.map((p) => 1 - p.adBeaconRate),
    1 - raw.adBeaconRate,
  ]
  const lag = [...pts.map((p) => p.lag), raw.lag]

  const stats = buildFeatureStats({
    playsDeviation: playsDevCol,
    buffer_ms: buffer,
    latency_ms: latency,
    errors,
    adBeaconMiss: adMiss,
    lag,
  })
  const vec: FeatureVector = {
    playsDeviation: playsDevCol[idx],
    buffer_ms: raw.buffer_ms,
    latency_ms: raw.latency_ms,
    errors: raw.errors,
    adBeaconMiss: 1 - raw.adBeaconRate,
    lag: raw.lag,
  }
  const ms = multivariateScore(vec, stats)
  const events = Math.round(raw.plays * 6.5)
  const rejected = Math.round(events * raw.rejectRate)
  const valid = events - rejected
  const maxErr = Math.max(...errors, 1)
  let q = 100
  q -= raw.rejectRate * 100 * 6
  q -= ms.score * 30
  q -= (raw.errors / maxErr) * 14
  q = Math.max(38, Math.min(100, +q.toFixed(1)))

  const outOfBounds = raw.plays < fc.lower[idx] || raw.plays > fc.upper[idx]
  const point: SeriesPoint = {
    ts,
    plays: Math.round(raw.plays),
    validEvents: valid,
    rejectedEvents: rejected,
    buffer_ms: Math.round(raw.buffer_ms),
    latency_ms: Math.round(raw.latency_ms),
    errors: Math.round(raw.errors),
    adBeaconRate: +raw.adBeaconRate.toFixed(3),
    throughput: +(events / 60).toFixed(1),
    lag: +raw.lag.toFixed(1),
    qualityScore: q,
    forecast: Math.round(fc.predicted[idx]),
    lower: Math.round(fc.lower[idx]),
    upper: Math.round(fc.upper[idx]),
    anomalyScore: +ms.score.toFixed(3),
  }
  return { point, outOfBounds, contributions: ms.contributions, ts }
}

export function SimulationProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(() => generateInitialData(Date.now()), [])

  const [series, setSeries] = useState<Record<string, SeriesPoint[]>>(
    initial.series,
  )
  const [baseAnomalies, setBaseAnomalies] = useState<Anomaly[]>(
    initial.anomalies,
  )
  const [baseIssues, setBaseIssues] = useState<DataIssue[]>(initial.issues)
  const [logs, setLogs] = useState<LogEntry[]>(initial.logs)
  const [now, setNow] = useState<number>(initial.generatedAt)

  const [filters, setFiltersState] = useState<Filters>(DEFAULT_FILTERS)
  const [selectedAnomalyId, setSelectedAnomalyId] = useState<string | null>(
    initial.anomalies[0]?.id ?? null,
  )
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(
    null,
  )

  // user-action overrides (persist across re-derivation)
  const [anomalyStatus, setAnomStatus] = useState<Record<string, AnomalyStatus>>(
    {},
  )
  const [incidentOverrides, setIncidentOverrides] = useState<
    Record<string, IncidentOverride>
  >({})
  const [feedbackOverrides, setFeedbackOverrides] = useState<
    Record<string, FeedbackOverride>
  >({})
  const [issueStatus, setIssueStatus] = useState<Record<string, IssueStatus>>({})

  const liveCounter = useRef(1000)
  // mirror of series so the interval reads the latest without nesting setState
  const seriesRef = useRef(initial.series)

  // ---- live simulation tick ----
  useEffect(() => {
    const handle = setInterval(() => {
      const t = Date.now()
      {
        const prev = seriesRef.current
        const nextSeries: Record<string, SeriesPoint[]> = {}
        const newAnoms: Anomaly[] = []
        const newIssues: DataIssue[] = []
        const newLogs: LogEntry[] = []

        for (const stream of STREAMS) {
          const pts = prev[stream.id]
          if (!pts || !pts.length) {
            nextSeries[stream.id] = pts ?? []
            continue
          }
          const last = pts[pts.length - 1]
          const base = stream.baselinePlays * seasonalNow(t)
          let raw: RawNext = {
            plays: Math.max(0, last.plays + (base - last.plays) * 0.25 + gauss(0, base * 0.03)),
            buffer_ms: Math.max(50, revert(last.buffer_ms, 470)),
            latency_ms: Math.max(30, revert(last.latency_ms, 95)),
            errors: Math.max(0, revert(last.errors, stream.baselinePlays * 0.0012)),
            adBeaconRate: Math.min(0.999, Math.max(0.4, last.adBeaconRate + (0.985 - last.adBeaconRate) * 0.3 + gauss(0, 0.004))),
            lag: Math.max(0.5, revert(last.lag, 4)),
            rejectRate: Math.min(0.12, 0.003 + Math.abs(gauss(0, 0.001))),
          }
          // occasionally inject a transient anomaly episode
          if (Math.random() < 0.05) {
            const type = ANOMALY_TYPES_RUNTIME[
              Math.floor(Math.random() * ANOMALY_TYPES_RUNTIME.length)
            ]
            raw = perturb(raw, type)
          }

          const { point, outOfBounds, contributions, ts } = scoreNext(pts, raw)
          const windowed = [...pts.slice(pts.length - WINDOW + 1), point]
          nextSeries[stream.id] = windowed

          const isAnom = point.anomalyScore >= 0.6 || outOfBounds
          const recentAnom = newAnoms
            .concat(/* check existing */ [])
            .find((a) => a.streamId === stream.id)
          // debounce vs last stored anomaly for this stream
          if (isAnom && !recentAnom) {
            const type = inferRuntimeType(contributions, outOfBounds)
            const profile = ANOMALY_PROFILES[type]
            const score = Math.max(point.anomalyScore, outOfBounds ? 0.64 : 0)
            const id = `ANM-${++liveCounter.current}`
            newAnoms.push({
              id,
              ts,
              streamId: stream.id,
              type,
              model: profile.model,
              score: +score.toFixed(3),
              severity: severityFromScore(score),
              status: 'open',
              summary: `${type} detected live on ${streamName(stream.id)} (score ${score.toFixed(2)}).`,
              rootCauseHypothesis: profile.rootCause,
              featureContributions: contributions.slice(0, 5).map((c) => ({
                feature: c.feature,
                contribution: +c.contribution.toFixed(3),
              })),
              metric: profile.metric,
              observed: point.plays,
              expected: point.forecast,
              lower: point.lower,
              upper: point.upper,
            })
            newIssues.push({
              id: `ISS-${++liveCounter.current}`,
              ts,
              severity: severityFromScore(score),
              issueType: type,
              streamId: stream.id,
              rootCause: profile.rootCause,
              status: 'open',
              source: 'anomaly',
            })
            newLogs.push({
              id: `log-${++liveCounter.current}`,
              ts,
              level: score >= 0.8 ? 'CRIT' : 'WARN',
              streamId: stream.id,
              message: `${type} detected (${profile.model}, score ${score.toFixed(2)}) — ${id}`,
            })
          } else {
            newLogs.push({
              id: `log-${++liveCounter.current}`,
              ts,
              level: point.qualityScore > 92 ? 'OK' : 'INFO',
              streamId: stream.id,
              message: `ingest ok — ${point.throughput.toLocaleString()} ev/s, lag ${point.lag}s, dq ${point.qualityScore}`,
            })
          }
        }

        seriesRef.current = nextSeries
        setSeries(nextSeries)
        if (newAnoms.length)
          setBaseAnomalies((p) => [...newAnoms, ...p].slice(0, 400))
        if (newIssues.length)
          setBaseIssues((p) => [...newIssues, ...p].slice(0, 400))
        setLogs((p) => [...newLogs, ...p].slice(0, 200))
        setNow(t)
      }
    }, TICK_MS)
    return () => clearInterval(handle)
  }, [])

  // ---- derived datasets (reactive) ----
  const anomaliesWithStatus = useMemo<Anomaly[]>(
    () =>
      baseAnomalies.map((a) =>
        anomalyStatus[a.id] ? { ...a, status: anomalyStatus[a.id] } : a,
      ),
    [baseAnomalies, anomalyStatus],
  )

  const correlation = useMemo(
    () => correlateIncidents(anomaliesWithStatus, now),
    [anomaliesWithStatus, now],
  )

  const anomalies = useMemo<Anomaly[]>(
    () =>
      anomaliesWithStatus.map((a) => ({
        ...a,
        incidentId: correlation.anomalyToIncident[a.id],
      })),
    [anomaliesWithStatus, correlation],
  )

  const incidents = useMemo<Incident[]>(
    () =>
      correlation.incidents.map((inc) => {
        const ov = incidentOverrides[inc.id]
        return ov ? { ...inc, status: ov.status, resolvedAt: ov.resolvedAt ?? inc.resolvedAt } : inc
      }),
    [correlation, incidentOverrides],
  )

  const feedback = useMemo<FeedbackItem[]>(() => {
    const byId = new Map(anomalies.map((a) => [a.id, a]))
    return buildFeedback(incidents, byId).map((fb) => {
      const ov = feedbackOverrides[fb.id]
      return ov ? { ...fb, status: ov.status, modelUpdate: ov.modelUpdate ?? fb.modelUpdate } : fb
    })
  }, [incidents, anomalies, feedbackOverrides])

  const issues = useMemo<DataIssue[]>(
    () =>
      baseIssues.map((i) =>
        issueStatus[i.id] ? { ...i, status: issueStatus[i.id] } : i,
      ),
    [baseIssues, issueStatus],
  )

  // ---- actions ----
  const value: SimContextValue = {
    now,
    series,
    anomalies,
    issues,
    incidents,
    feedback,
    logs,
    filters,
    selectedAnomalyId,
    selectedIncidentId,
    setFilters: (f) => setFiltersState((prev) => ({ ...prev, ...f })),
    resetFilters: () => setFiltersState(DEFAULT_FILTERS),
    selectAnomaly: setSelectedAnomalyId,
    selectIncident: setSelectedIncidentId,
    resolveAnomaly: (id) =>
      setAnomStatus((p) => ({ ...p, [id]: 'resolved' })),
    setAnomalyStatus: (id, status) =>
      setAnomStatus((p) => ({ ...p, [id]: status })),
    setIncidentStatus: (id, status) =>
      setIncidentOverrides((p) => ({
        ...p,
        [id]: { status, resolvedAt: status === 'resolved' ? Date.now() : undefined },
      })),
    resolveIssue: (id) => setIssueStatus((p) => ({ ...p, [id]: 'resolved' })),
    scheduleRetrain: (fid) =>
      setFeedbackOverrides((p) => ({
        ...p,
        [fid]: { status: 'awaiting-retrain' },
      })),
    updateRulePack: (fid) =>
      setFeedbackOverrides((p) => ({
        ...p,
        [fid]: { status: 'rule-updated', modelUpdate: 'Rule pack updated & deployed' },
      })),
    markFeedbackResolved: (fid) => {
      setFeedbackOverrides((p) => ({ ...p, [fid]: { status: 'closed' } }))
      const fb = feedback.find((f) => f.id === fid)
      if (fb)
        setIncidentOverrides((p) => ({
          ...p,
          [fb.incidentId]: { status: 'resolved', resolvedAt: Date.now() },
        }))
    },
  }

  return createElement(SimContext.Provider, { value }, children)
}

export function useSim(): SimContextValue {
  const ctx = useContext(SimContext)
  if (!ctx) throw new Error('useSim must be used within SimulationProvider')
  return ctx
}

// runtime helpers ---------------------------------------------------------
const ANOMALY_TYPES_RUNTIME: AnomalyType[] = [
  'CDN cache miss',
  'ETL delay',
  'Timestamp gap',
  'Duplicate event',
  'Missing ad beacon',
  'Buffering spike',
  'Regional outage',
  'Schema drift',
]

function inferRuntimeType(
  contributions: { feature: string; contribution: number }[],
  outOfBounds: boolean,
): AnomalyType {
  const top = contributions[0]?.feature ?? ''
  if (top.startsWith('latency')) return 'CDN cache miss'
  if (top.startsWith('buffer')) return 'Buffering spike'
  if (top.startsWith('ingest_lag')) return 'ETL delay'
  if (top.startsWith('ad_beacon')) return 'Missing ad beacon'
  if (top.startsWith('error')) return 'Schema drift'
  if (outOfBounds) return 'Regional outage'
  return 'Duplicate event'
}
