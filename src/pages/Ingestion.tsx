import { useMemo } from 'react'
import { Activity, AlertOctagon, Gauge, Radio } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { KpiCard } from '../components/ui/KpiCard'
import { StatusDot } from '../components/ui/StatusDot'
import { ThroughputChart } from '../components/charts'
import { streamName } from '../data/streams'
import { useSim } from '../services/store'
import {
  aggregateSeries,
  avg,
  filteredStreams,
  fmtClock,
  fmtNum,
  fmtTime,
  inRange,
  pct,
  slicePoints,
  streamStatus,
  sum,
} from '../services/metrics'

export function Ingestion() {
  const { series, logs, filters, now } = useSim()
  const streams = useMemo(() => filteredStreams(filters), [filters])
  const streamIds = useMemo(() => new Set(streams.map((s) => s.id)), [streams])

  const sliced = useMemo(
    () => slicePoints(aggregateSeries(series, [...streamIds]), now, filters.range),
    [series, streamIds, now, filters.range],
  )

  const kpis = useMemo(() => {
    const recent = sliced.slice(-5)
    const throughput = avg(recent.map((p) => p.throughput))
    const lag = avg(recent.map((p) => p.lag))
    const valid = sum(sliced.map((p) => p.validEvents))
    const rejected = sum(sliced.map((p) => p.rejectedEvents))
    const errors = sum(sliced.map((p) => p.errors))
    const errorRate = pct(errors, valid + rejected)
    const active = streams.filter(
      (s) => streamStatus(series[s.id] ?? []) !== 'offline',
    ).length
    return { throughput, lag, errorRate, active }
  }, [sliced, streams, series])

  const rows = useMemo(
    () =>
      streams.map((s) => {
        const pts = slicePoints(series[s.id] ?? [], now, filters.range)
        const last = pts[pts.length - 1]
        return {
          stream: s,
          status: streamStatus(series[s.id] ?? []),
          events: sum(pts.map((p) => p.validEvents + p.rejectedEvents)),
          errors: sum(pts.map((p) => p.errors)),
          lag: last?.lag ?? 0,
          updated: last?.ts ?? now,
        }
      }),
    [streams, series, now, filters.range],
  )

  const logRows = useMemo(
    () =>
      logs
        .filter((l) => streamIds.has(l.streamId) && inRange(l.ts, now, filters.range))
        .slice(0, 60),
    [logs, streamIds, now, filters.range],
  )

  return (
    <>
      <PageHeader
        title="Ingestion Monitoring"
        sub="Operational health of the streaming telemetry ingestion pipeline"
      />

      <div className="kpi-grid">
        <KpiCard
          label="Active Streams"
          value={kpis.active}
          icon={<Radio size={16} color="#2dd4bf" />}
          foot={<span className="muted">consuming Pub/Sub partitions</span>}
        />
        <KpiCard
          label="Avg Throughput"
          value={`${fmtNum(kpis.throughput)} ev/s`}
          icon={<Activity size={16} color="#3b82f6" />}
          foot={<span className="muted">aggregate, last 5 min</span>}
        />
        <KpiCard
          label="Avg Lag"
          value={`${kpis.lag.toFixed(1)} s`}
          icon={<Gauge size={16} color="#8b5cf6" />}
          foot={
            <span className={kpis.lag > 8 ? 'trend-warn' : 'trend-up'}>
              {kpis.lag > 8 ? 'above target' : 'within SLA'}
            </span>
          }
        />
        <KpiCard
          label="Error Rate"
          value={`${kpis.errorRate.toFixed(2)}%`}
          icon={<AlertOctagon size={16} color="#ef4444" />}
          foot={<span className="muted">errors / total events</span>}
        />
      </div>

      <Card
        title="Event Ingestion Throughput"
        subtitle="Aggregate events/sec across selected streams"
        className="section-gap"
      >
        <ThroughputChart data={sliced} />
      </Card>

      <div className="grid-2">
        <Card title="Stream Health" subtitle="Per-stream ingestion status" flush>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Stream</th>
                  <th>Status</th>
                  <th>Events Recv</th>
                  <th>Errors</th>
                  <th>Lag</th>
                  <th>Last Updated</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.stream.id}>
                    <td className="cell-strong">{r.stream.name}</td>
                    <td>
                      <StatusDot status={r.status} />
                    </td>
                    <td className="tabular">{fmtNum(r.events)}</td>
                    <td className="tabular">{fmtNum(r.errors)}</td>
                    <td className="tabular">{r.lag.toFixed(1)}s</td>
                    <td className="cell-mono">{fmtClock(r.updated)}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={6} className="table-empty">
                      No streams match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Ingestion Log"
          subtitle="Live healthy / critical ingestion events"
          flush
        >
          <div className="log-list">
            {logRows.map((l) => (
              <div className="log-row" key={l.id}>
                <span className="log-ts">{fmtTime(l.ts)}</span>
                <span className={`log-level ${l.level}`}>{l.level}</span>
                <span className="log-msg">
                  [{streamName(l.streamId)}] {l.message}
                </span>
              </div>
            ))}
            {!logRows.length && (
              <div className="placeholder">No log entries in range.</div>
            )}
          </div>
        </Card>
      </div>
    </>
  )
}
