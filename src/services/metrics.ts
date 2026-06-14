// Aggregation + filtering helpers shared by the pages.
import { STREAMS } from '../data/streams'
import type {
  Filters,
  SeriesPoint,
  Stream,
  StreamStatus,
} from '../types'

export const RANGE_MS: Record<Filters['range'], number> = {
  '1h': 60 * 60_000,
  '3h': 3 * 60 * 60_000,
  '6h': 6 * 60 * 60_000,
  '24h': 24 * 60 * 60_000,
}

export function filteredStreams(filters: Filters): Stream[] {
  return STREAMS.filter(
    (s) =>
      (filters.platform === 'all' || s.platform === filters.platform) &&
      (filters.region === 'all' || s.region === filters.region) &&
      (filters.streamType === 'all' || s.type === filters.streamType),
  )
}

export function inRange(ts: number, now: number, range: Filters['range']): boolean {
  return ts >= now - RANGE_MS[range]
}

export function slicePoints(
  pts: SeriesPoint[],
  now: number,
  range: Filters['range'],
): SeriesPoint[] {
  const cutoff = now - RANGE_MS[range]
  return pts.filter((p) => p.ts >= cutoff)
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)
export const avg = (xs: number[]): number =>
  xs.length ? sum(xs) / xs.length : 0

/**
 * Aggregate several streams' series into one combined series, by index.
 * Counts are summed; rates/scores are averaged. Assumes equal-length,
 * index-aligned arrays (the generator + tick keep them aligned).
 */
export function aggregateSeries(
  seriesByStream: Record<string, SeriesPoint[]>,
  streamIds: string[],
): SeriesPoint[] {
  const cols = streamIds
    .map((id) => seriesByStream[id])
    .filter((s): s is SeriesPoint[] => !!s && s.length > 0)
  if (!cols.length) return []
  const len = Math.min(...cols.map((c) => c.length))
  const out: SeriesPoint[] = []
  for (let i = 0; i < len; i++) {
    const row = cols.map((c) => c[c.length - len + i])
    out.push({
      ts: Math.max(...row.map((r) => r.ts)),
      plays: sum(row.map((r) => r.plays)),
      validEvents: sum(row.map((r) => r.validEvents)),
      rejectedEvents: sum(row.map((r) => r.rejectedEvents)),
      buffer_ms: Math.round(avg(row.map((r) => r.buffer_ms))),
      latency_ms: Math.round(avg(row.map((r) => r.latency_ms))),
      errors: sum(row.map((r) => r.errors)),
      adBeaconRate: +avg(row.map((r) => r.adBeaconRate)).toFixed(3),
      throughput: +sum(row.map((r) => r.throughput)).toFixed(1),
      lag: +avg(row.map((r) => r.lag)).toFixed(1),
      qualityScore: +avg(row.map((r) => r.qualityScore)).toFixed(1),
      forecast: sum(row.map((r) => r.forecast)),
      lower: sum(row.map((r) => r.lower)),
      upper: sum(row.map((r) => r.upper)),
      anomalyScore: +Math.max(...row.map((r) => r.anomalyScore)).toFixed(3),
    })
  }
  return out
}

/** Latest health status for a stream from its recent points. */
export function streamStatus(pts: SeriesPoint[]): StreamStatus {
  if (!pts.length) return 'offline'
  const recent = pts.slice(-5)
  const q = avg(recent.map((p) => p.qualityScore))
  const a = Math.max(...recent.map((p) => p.anomalyScore))
  if (a >= 0.8 || q < 70) return 'critical'
  if (a >= 0.5 || q < 88) return 'degraded'
  return 'healthy'
}

export function pct(n: number, d: number): number {
  return d > 0 ? (n / d) * 100 : 0
}

export function fmtNum(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + 'M'
  if (n >= 10_000) return (n / 1_000).toFixed(1) + 'k'
  return Math.round(n).toLocaleString()
}

export function fmtTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function fmtClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function fmtDuration(ms: number): string {
  const min = Math.round(ms / 60000)
  if (min < 60) return `${min}m`
  const h = Math.floor(min / 60)
  return `${h}h ${min % 60}m`
}
