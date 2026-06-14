import { useMemo } from 'react'
import { Clock, GitBranch, Timer, Zap } from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { KpiCard } from '../components/ui/KpiCard'
import { SeverityBadge, StatusBadge } from '../components/ui/Badge'
import { streamName } from '../data/streams'
import { useSim } from '../services/store'
import {
  avg,
  filteredStreams,
  fmtDuration,
  fmtTime,
  inRange,
} from '../services/metrics'
import { INCIDENT_LAYERS, type Incident, type IncidentLayer } from '../types'

export function Incidents() {
  const {
    incidents,
    anomalies,
    filters,
    now,
    selectedIncidentId,
    selectIncident,
    setIncidentStatus,
  } = useSim()

  const streams = useMemo(() => filteredStreams(filters), [filters])
  const streamIds = useMemo(() => new Set(streams.map((s) => s.id)), [streams])

  const filtered = useMemo(
    () =>
      incidents.filter(
        (i) =>
          streamIds.has(i.streamId) && inRange(i.openedAt, now, filters.range),
      ),
    [incidents, streamIds, now, filters.range],
  )

  const selected =
    filtered.find((i) => i.id === selectedIncidentId) ?? filtered[0] ?? null

  const correlatedAnoms = useMemo(
    () => (selected ? anomalies.filter((a) => a.incidentId === selected.id) : []),
    [anomalies, selected],
  )

  const kpis = useMemo(() => {
    const open = filtered.filter(
      (i) => i.status === 'open' || i.status === 'investigating',
    ).length
    const critical = filtered.filter((i) => i.severity === 'critical').length
    const durations = filtered.map((i) =>
      i.resolvedAt ? i.resolvedAt - i.openedAt : now - i.openedAt,
    )
    const resolved = filtered.filter((i) => i.resolvedAt)
    const mttr = avg(resolved.map((i) => (i.resolvedAt as number) - i.openedAt))
    return { open, critical, avgDur: avg(durations), mttr }
  }, [filtered, now])

  return (
    <>
      <PageHeader
        title="Incident Correlation Center"
        sub="Anomalies & alerts correlated across pipeline layers into incidents"
      />

      <div className="kpi-grid">
        <KpiCard
          label="Open Incidents"
          value={kpis.open}
          icon={<GitBranch size={16} color="#f59e0b" />}
          foot={<span className="muted">{filtered.length} total in range</span>}
        />
        <KpiCard
          label="Critical"
          value={kpis.critical}
          icon={<Zap size={16} color="#ef4444" />}
          foot={
            <span className={kpis.critical ? 'trend-down' : 'trend-up'}>
              {kpis.critical ? 'active' : 'none'}
            </span>
          }
        />
        <KpiCard
          label="Avg Duration"
          value={kpis.avgDur ? fmtDuration(kpis.avgDur) : '-'}
          icon={<Clock size={16} color="#8b5cf6" />}
          foot={<span className="muted">open + resolved</span>}
        />
        <KpiCard
          label="MTTR"
          value={kpis.mttr ? fmtDuration(kpis.mttr) : '-'}
          icon={<Timer size={16} color="#2dd4bf" />}
          foot={<span className="muted">mean time to resolve</span>}
        />
      </div>

      <Card
        title="Correlation Map"
        subtitle={
          selected
            ? `${selected.title} - layers touched by ${correlatedAnoms.length} correlated anomalies`
            : 'Select an incident'
        }
        className="section-gap"
      >
        {selected ? (
          <CorrelationMap incident={selected} anomalyCount={correlatedAnoms.length} />
        ) : (
          <div className="placeholder">No incident selected.</div>
        )}
      </Card>

      <div className="grid-3">
        <Card title="Incidents" subtitle="Click a row to inspect correlation" flush>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Opened</th>
                  <th>Incident</th>
                  <th>Severity</th>
                  <th>Layers</th>
                  <th>Alerts</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((i) => (
                  <tr
                    key={i.id}
                    className={`clickable ${selected?.id === i.id ? 'selected' : ''}`}
                    onClick={() => selectIncident(i.id)}
                  >
                    <td className="cell-mono">{fmtTime(i.openedAt)}</td>
                    <td className="cell-strong">{i.title}</td>
                    <td>
                      <SeverityBadge severity={i.severity} />
                    </td>
                    <td className="cell-muted">{i.layers.length}</td>
                    <td className="tabular">{i.alertCount}</td>
                    <td>
                      <StatusBadge status={i.status} />
                    </td>
                  </tr>
                ))}
                {!filtered.length && (
                  <tr>
                    <td colSpan={6} className="table-empty">
                      No incidents in the selected range/filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Root Cause" subtitle={selected ? selected.id : undefined}>
          {!selected ? (
            <div className="placeholder">Select an incident.</div>
          ) : (
            <div className="detail-panel" style={{ margin: '-14px -16px' }}>
              <div className="detail-section">
                <div className="detail-label">Suspected Cause</div>
                <div className="hint-box crit">{selected.suspectedCause}</div>
              </div>
              <div className="detail-section">
                <div className="detail-label">Related Code Change</div>
                <div className="detail-value mono">{selected.relatedCodeChange}</div>
              </div>
              <div className="detail-section">
                <div className="detail-label">Recommended Remediation</div>
                <div className="hint-box">{selected.remediation}</div>
              </div>
              <div className="detail-section">
                <div className="detail-label">Affected Layers</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {selected.layers.map((l) => (
                    <span key={l} className="badge badge-info">
                      {l}
                    </span>
                  ))}
                </div>
              </div>
              <div className="detail-section">
                <div className="detail-label">Update Status</div>
                <div className="row-actions">
                  <button
                    className="btn btn-sm"
                    disabled={selected.status === 'investigating'}
                    onClick={() => setIncidentStatus(selected.id, 'investigating')}
                  >
                    Investigating
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={selected.status === 'mitigated'}
                    onClick={() => setIncidentStatus(selected.id, 'mitigated')}
                  >
                    Mitigated
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={selected.status === 'resolved'}
                    onClick={() => setIncidentStatus(selected.id, 'resolved')}
                  >
                    Resolve
                  </button>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Correlated Events"
        subtitle={
          selected
            ? `Anomalies grouped into ${selected.id}`
            : 'Select an incident'
        }
        className="section-gap"
        flush
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Anomaly</th>
                <th>Type</th>
                <th>Stream</th>
                <th>Score</th>
                <th>Severity</th>
                <th>Model</th>
              </tr>
            </thead>
            <tbody>
              {correlatedAnoms.map((a) => (
                <tr key={a.id}>
                  <td className="cell-mono">{fmtTime(a.ts)}</td>
                  <td className="cell-mono">{a.id}</td>
                  <td className="cell-strong">{a.type}</td>
                  <td>{streamName(a.streamId)}</td>
                  <td className="tabular">{a.score.toFixed(2)}</td>
                  <td>
                    <SeverityBadge severity={a.severity} />
                  </td>
                  <td>
                    <span className="badge badge-info">{a.model}</span>
                  </td>
                </tr>
              ))}
              {!correlatedAnoms.length && (
                <tr>
                  <td colSpan={7} className="table-empty">
                    No correlated events.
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

function CorrelationMap({
  incident,
  anomalyCount,
}: {
  incident: Incident
  anomalyCount: number
}) {
  const affected = new Set<IncidentLayer>(incident.layers)
  const width = 920
  const height = 170
  const n = INCIDENT_LAYERS.length
  const boxW = 118
  const boxH = 54
  const gap = (width - n * boxW) / (n - 1)
  const y = 78

  const sevColor =
    incident.severity === 'critical'
      ? '#ef4444'
      : incident.severity === 'high'
        ? '#f59e0b'
        : '#2dd4bf'

  const x = (i: number) => i * (boxW + gap)

  return (
    <div className="corr-map">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: 760 }}
      >
        {/* connectors */}
        {INCIDENT_LAYERS.slice(0, -1).map((_, i) => {
          const active = affected.has(INCIDENT_LAYERS[i]) && affected.has(INCIDENT_LAYERS[i + 1])
          return (
            <line
              key={i}
              x1={x(i) + boxW}
              y1={y + boxH / 2}
              x2={x(i + 1)}
              y2={y + boxH / 2}
              stroke={active ? sevColor : '#283449'}
              strokeWidth={active ? 2.4 : 1.4}
              strokeDasharray={active ? '0' : '4 4'}
            />
          )
        })}

        {/* source label */}
        <text x={0} y={28} className="corr-node-text">
          {streamName(incident.streamId)}
        </text>
        <text x={0} y={44} className="corr-node-sub">
          {anomalyCount} correlated anomalies · {incident.alertCount} alerts
        </text>

        {/* layer nodes */}
        {INCIDENT_LAYERS.map((layer, i) => {
          const on = affected.has(layer)
          return (
            <g key={layer}>
              <rect
                x={x(i)}
                y={y}
                width={boxW}
                height={boxH}
                rx={9}
                fill={on ? '#15212f' : '#0e1623'}
                stroke={on ? sevColor : '#233047'}
                strokeWidth={on ? 1.8 : 1}
              />
              <circle
                cx={x(i) + 14}
                cy={y + 17}
                r={4}
                fill={on ? sevColor : '#3a475e'}
              />
              <text x={x(i) + boxW / 2} y={y + 22} textAnchor="middle" className="corr-node-text">
                {layer}
              </text>
              <text x={x(i) + boxW / 2} y={y + 39} textAnchor="middle" className="corr-node-sub">
                {on ? 'impacted' : 'nominal'}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
