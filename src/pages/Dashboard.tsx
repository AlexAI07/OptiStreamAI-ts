import { useMemo } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Radio,
  Timer,
  XCircle,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { KpiCard } from '../components/ui/KpiCard'
import { SeverityBadge, StatusBadge } from '../components/ui/Badge'
import { QualityScoreChart } from '../components/charts'
import { streamName } from '../data/streams'
import { useSim } from '../services/store'
import {
  aggregateSeries,
  avg,
  filteredStreams,
  fmtNum,
  fmtTime,
  inRange,
  pct,
  slicePoints,
  streamStatus,
  sum,
} from '../services/metrics'

export function Dashboard() {
  const { series, issues, filters, now, resolveIssue } = useSim()

  const streams = useMemo(() => filteredStreams(filters), [filters])
  const streamIds = useMemo(() => new Set(streams.map((s) => s.id)), [streams])

  const sliced = useMemo(() => {
    const agg = aggregateSeries(series, [...streamIds])
    return slicePoints(agg, now, filters.range)
  }, [series, streamIds, now, filters.range])

  const kpis = useMemo(() => {
    const valid = sum(sliced.map((p) => p.validEvents))
    const rejected = sum(sliced.map((p) => p.rejectedEvents))
    const flagged = sliced.filter((p) => p.anomalyScore >= 0.6).length
    const anomalyRate = pct(flagged, sliced.length || 1)
    const latency = avg(sliced.slice(-5).map((p) => p.latency_ms))
    const active = streams.filter(
      (s) => streamStatus(series[s.id] ?? []) !== 'offline',
    ).length
    const dq = avg(sliced.slice(-5).map((p) => p.qualityScore))
    return { valid, rejected, anomalyRate, latency, active, dq, flagged }
  }, [sliced, streams, series])

  const recentIssues = useMemo(
    () =>
      issues
        .filter((i) => streamIds.has(i.streamId) && inRange(i.ts, now, filters.range))
        .slice(0, 14),
    [issues, streamIds, now, filters.range],
  )

  return (
    <>
      <PageHeader
        title="Data Quality Health"
        sub="Real-time data integrity across monitored streaming telemetry"
      />

      <div className="kpi-grid">
        <KpiCard
          label="Valid Events"
          value={fmtNum(kpis.valid)}
          icon={<CheckCircle2 size={16} color="#22c55e" />}
          foot={<span className="trend-up">{kpis.dq.toFixed(1)} avg DQ score</span>}
        />
        <KpiCard
          label="Rejected Events"
          value={fmtNum(kpis.rejected)}
          icon={<XCircle size={16} color="#ef4444" />}
          foot={
            <span className={kpis.rejected ? 'trend-warn' : 'muted'}>
              {pct(kpis.rejected, kpis.valid + kpis.rejected).toFixed(2)}% of total
            </span>
          }
        />
        <KpiCard
          label="Anomaly Rate"
          value={`${kpis.anomalyRate.toFixed(1)}%`}
          icon={<AlertTriangle size={16} color="#f59e0b" />}
          foot={<span className="muted">{kpis.flagged} flagged minutes</span>}
        />
        <KpiCard
          label="Data Latency"
          value={`${Math.round(kpis.latency)} ms`}
          icon={<Timer size={16} color="#8b5cf6" />}
          foot={<span className="muted">avg, last 5 min</span>}
        />
        <KpiCard
          label="Active Streams"
          value={kpis.active}
          icon={<Radio size={16} color="#2dd4bf" />}
          foot={<span className="muted">of {streams.length} monitored</span>}
        />
      </div>

      <div className="grid-3 section-gap">
        <Card
          title="Data Quality Score"
          subtitle="Composite DQ score (reject rate, anomaly score, errors) over time"
        >
          <QualityScoreChart data={sliced} />
        </Card>
        <Card title="Stream Health" subtitle="Current status per stream">
          <div className="stack" style={{ gap: 8 }}>
            {streams.map((s) => {
              const pts = series[s.id] ?? []
              const st = streamStatus(pts)
              const last = pts[pts.length - 1]
              return (
                <div
                  key={s.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                  }}
                >
                  <div>
                    <div className="cell-strong">{s.name}</div>
                    <div className="dim mono" style={{ fontSize: 11 }}>
                      {s.platform} · {s.region}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div
                      className={`status-dot dot-${st}`}
                      style={{ justifyContent: 'flex-end' }}
                    >
                      <span className={`dot dot-${st}`} />
                      <span style={{ textTransform: 'capitalize' }}>{st}</span>
                    </div>
                    <div className="dim mono" style={{ fontSize: 11 }}>
                      DQ {last ? last.qualityScore : '-'}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <Card
        title="Recent Data Issues"
        subtitle="Validation rejections and detected anomalies"
        flush
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Severity</th>
                <th>Issue Type</th>
                <th>Stream</th>
                <th>Root Cause</th>
                <th>Source</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {recentIssues.map((i) => (
                <tr key={i.id}>
                  <td className="cell-mono">{fmtTime(i.ts)}</td>
                  <td>
                    <SeverityBadge severity={i.severity} />
                  </td>
                  <td className="cell-strong">{i.issueType}</td>
                  <td>{streamName(i.streamId)}</td>
                  <td
                    className="cell-muted"
                    style={{
                      maxWidth: 340,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={i.rootCause}
                  >
                    {i.rootCause}
                  </td>
                  <td>
                    <span className="badge badge-neutral">{i.source}</span>
                  </td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                  <td>
                    {i.status !== 'resolved' && (
                      <button
                        className="btn btn-sm"
                        onClick={() => resolveIssue(i.id)}
                      >
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!recentIssues.length && (
                <tr>
                  <td colSpan={8} className="table-empty">
                    No issues in the selected range/filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
