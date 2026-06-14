import { useMemo, useState } from 'react'
import { AlertTriangle, Brain, Crosshair, Layers } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { KpiCard } from '../components/ui/KpiCard'
import { SeverityBadge, StatusBadge } from '../components/ui/Badge'
import { Tabs } from '../components/ui/Tabs'
import { AnomalyScoreChart, ForecastBandChart } from '../components/charts'
import { streamName } from '../data/streams'
import { useSim } from '../services/store'
import {
  aggregateSeries,
  filteredStreams,
  fmtTime,
  inRange,
  slicePoints,
} from '../services/metrics'

type ChartTab = 'score' | 'forecast'

export function AnomalyDetection() {
  const {
    series,
    anomalies,
    filters,
    now,
    selectedAnomalyId,
    selectAnomaly,
    setAnomalyStatus,
    resolveAnomaly,
  } = useSim()
  const [tab, setTab] = useState<ChartTab>('score')

  const streams = useMemo(() => filteredStreams(filters), [filters])
  const streamIds = useMemo(() => new Set(streams.map((s) => s.id)), [streams])

  const filtered = useMemo(
    () =>
      anomalies.filter(
        (a) => streamIds.has(a.streamId) && inRange(a.ts, now, filters.range),
      ),
    [anomalies, streamIds, now, filters.range],
  )

  const selected =
    filtered.find((a) => a.id === selectedAnomalyId) ?? filtered[0] ?? null

  const aggScore = useMemo(
    () => slicePoints(aggregateSeries(series, [...streamIds]), now, filters.range),
    [series, streamIds, now, filters.range],
  )

  const focusStreamId = selected?.streamId ?? streams[0]?.id
  const forecastData = useMemo(
    () =>
      focusStreamId
        ? slicePoints(series[focusStreamId] ?? [], now, filters.range)
        : [],
    [series, focusStreamId, now, filters.range],
  )

  const kpis = useMemo(() => {
    const critical = filtered.filter((a) => a.severity === 'critical').length
    const affected = new Set(filtered.map((a) => a.streamId)).size
    const avgScore = filtered.length
      ? filtered.reduce((s, a) => s + a.score, 0) / filtered.length
      : 0
    const confidence = Math.round(86 + avgScore * 12)
    return { total: filtered.length, critical, affected, confidence }
  }, [filtered])

  return (
    <>
      <PageHeader
        title="Anomaly Detection Console"
        sub="ARIMA forecasting + IsolationForest multivariate scoring on streaming KPIs"
      />

      <div className="kpi-grid">
        <KpiCard
          label="Anomalies (range)"
          value={kpis.total}
          icon={<AlertTriangle size={16} color="#f59e0b" />}
          foot={<span className="muted">across selected streams</span>}
        />
        <KpiCard
          label="Critical"
          value={kpis.critical}
          icon={<Crosshair size={16} color="#ef4444" />}
          foot={
            <span className={kpis.critical ? 'trend-down' : 'trend-up'}>
              {kpis.critical ? 'needs attention' : 'none open'}
            </span>
          }
        />
        <KpiCard
          label="Model Confidence"
          value={`${Math.min(99, kpis.confidence)}%`}
          icon={<Brain size={16} color="#8b5cf6" />}
          foot={<span className="muted">ensemble avg</span>}
        />
        <KpiCard
          label="Streams Affected"
          value={kpis.affected}
          icon={<Layers size={16} color="#2dd4bf" />}
          foot={<span className="muted">of {streams.length} monitored</span>}
        />
      </div>

      <Card
        title={tab === 'score' ? 'Anomaly Score Over Time' : 'ARIMA Forecast vs Observed'}
        subtitle={
          tab === 'score'
            ? 'Max IsolationForest-style score across selected streams'
            : `Plays vs forecast with 95% confidence band - ${
                focusStreamId ? streamName(focusStreamId) : ''
              }`
        }
        actions={
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'score', label: 'Anomaly Score' },
              { value: 'forecast', label: 'ARIMA Forecast' },
            ]}
          />
        }
        className="section-gap"
      >
        {tab === 'score' ? (
          <AnomalyScoreChart data={aggScore} />
        ) : (
          <ForecastBandChart data={forecastData} />
        )}
      </Card>

      <div className="grid-3">
        <Card title="Recent Anomalies" subtitle="Click a row for root-cause detail" flush>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Stream</th>
                  <th>Type</th>
                  <th>Score</th>
                  <th>Severity</th>
                  <th>Model</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 40).map((a) => (
                  <tr
                    key={a.id}
                    className={`clickable ${selected?.id === a.id ? 'selected' : ''}`}
                    onClick={() => selectAnomaly(a.id)}
                  >
                    <td className="cell-mono">{fmtTime(a.ts)}</td>
                    <td>{streamName(a.streamId)}</td>
                    <td className="cell-strong">{a.type}</td>
                    <td className="tabular">{a.score.toFixed(2)}</td>
                    <td>
                      <SeverityBadge severity={a.severity} />
                    </td>
                    <td>
                      <span className="badge badge-info">{a.model}</span>
                    </td>
                    <td>
                      <StatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
                {!filtered.length && (
                  <tr>
                    <td colSpan={7} className="table-empty">
                      No anomalies in the selected range/filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Anomaly Detail" subtitle={selected ? selected.id : undefined}>
          {!selected ? (
            <div className="placeholder">Select an anomaly to inspect.</div>
          ) : (
            <div className="detail-panel" style={{ margin: '-14px -16px' }}>
              <div className="detail-section">
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                  <SeverityBadge severity={selected.severity} />
                  <span className="badge badge-info">{selected.model}</span>
                  <StatusBadge status={selected.status} />
                </div>
                <div className="detail-value cell-strong">{selected.type}</div>
                <div className="muted" style={{ marginTop: 4 }}>
                  {streamName(selected.streamId)} · {fmtTime(selected.ts)}
                </div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Anomaly Summary</div>
                <div className="detail-value">{selected.summary}</div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Root-Cause Hypothesis</div>
                <div className="hint-box warn">{selected.rootCauseHypothesis}</div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Signal</div>
                <div className="kv">
                  <span className="kv-k">Metric</span>
                  <span className="kv-v mono">{selected.metric}</span>
                </div>
                <div className="kv">
                  <span className="kv-k">Observed</span>
                  <span className="kv-v">{selected.observed.toLocaleString()}</span>
                </div>
                <div className="kv">
                  <span className="kv-k">Expected</span>
                  <span className="kv-v">{selected.expected.toLocaleString()}</span>
                </div>
                {selected.model === 'ARIMA' && (
                  <div className="kv">
                    <span className="kv-k">95% band</span>
                    <span className="kv-v">
                      {selected.lower.toLocaleString()} - {selected.upper.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="kv">
                  <span className="kv-k">Score</span>
                  <span className="kv-v">{selected.score.toFixed(3)}</span>
                </div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Feature Contributions</div>
                {selected.featureContributions.map((f) => (
                  <div className="feat-row" key={f.feature}>
                    <div className="feat-top">
                      <span className="feat-name">{f.feature}</span>
                      <span className="tabular">
                        {(f.contribution * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="feat-bar">
                      <span style={{ width: `${Math.min(100, f.contribution * 100)}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="detail-section">
                <div className="row-actions">
                  <button
                    className="btn btn-sm"
                    disabled={selected.status === 'investigating'}
                    onClick={() => setAnomalyStatus(selected.id, 'investigating')}
                  >
                    Mark investigating
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={selected.status === 'resolved'}
                    onClick={() => resolveAnomaly(selected.id)}
                  >
                    Mark resolved
                  </button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </>
  )
}
