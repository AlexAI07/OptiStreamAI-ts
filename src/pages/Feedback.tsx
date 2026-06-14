import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { PageHeader } from '../components/layout/PageHeader'
import { Card } from '../components/ui/Card'
import { KpiCard } from '../components/ui/KpiCard'
import { StatusBadge } from '../components/ui/Badge'
import { streamName } from '../data/streams'
import { useSim } from '../services/store'
import { filteredStreams, fmtTime, inRange } from '../services/metrics'

export function Feedback() {
  const {
    feedback,
    filters,
    now,
    scheduleRetrain,
    updateRulePack,
    markFeedbackResolved,
  } = useSim()
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const streams = useMemo(() => filteredStreams(filters), [filters])
  const streamIds = useMemo(() => new Set(streams.map((s) => s.id)), [streams])

  const filtered = useMemo(
    () =>
      feedback.filter(
        (f) =>
          streamIds.has(f.streamId) && inRange(f.updatedAt, now, filters.range),
      ),
    [feedback, streamIds, now, filters.range],
  )

  const selected =
    filtered.find((f) => f.id === selectedId) ?? filtered[0] ?? null

  const kpis = useMemo(() => {
    const openReviews = filtered.filter((f) => f.status === 'open-review').length
    const awaitingRetrain = filtered.filter(
      (f) => f.status === 'awaiting-retrain',
    ).length
    const modelUpdates = filtered.filter((f) => f.status === 'rule-updated').length
    const closed = filtered.filter((f) => f.status === 'closed').length
    return { openReviews, awaitingRetrain, modelUpdates, closed }
  }, [filtered])

  return (
    <>
      <PageHeader
        title="Feedback Loop & Model Improvement"
        sub="QA investigation outcomes feeding rule-pack and model retraining"
      />

      <div className="kpi-grid">
        <KpiCard
          label="Open Reviews"
          value={kpis.openReviews}
          icon={<ClipboardList size={16} color="#f59e0b" />}
          foot={<span className="muted">QA in progress</span>}
        />
        <KpiCard
          label="Awaiting Retrain"
          value={kpis.awaitingRetrain}
          icon={<RefreshCw size={16} color="#8b5cf6" />}
          foot={<span className="muted">queued for MLOps</span>}
        />
        <KpiCard
          label="Rule / Model Updates"
          value={kpis.modelUpdates}
          icon={<Wrench size={16} color="#3b82f6" />}
          foot={<span className="muted">rule packs updated</span>}
        />
        <KpiCard
          label="Closed Loops"
          value={kpis.closed}
          icon={<CheckCircle2 size={16} color="#22c55e" />}
          foot={<span className="trend-up">feedback applied</span>}
        />
      </div>

      <div className="grid-3">
        <Card title="Feedback Items" subtitle="QA resolutions & model-update decisions" flush>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Incident</th>
                  <th>Owner</th>
                  <th>Root Cause</th>
                  <th>Model Update</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((f) => (
                  <tr
                    key={f.id}
                    className={`clickable ${selected?.id === f.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(f.id)}
                  >
                    <td className="cell-mono">{f.incidentId}</td>
                    <td>{f.owner}</td>
                    <td
                      className="cell-muted"
                      style={{
                        maxWidth: 260,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={f.rootCause}
                    >
                      {f.rootCause}
                    </td>
                    <td>
                      {f.modelUpdateRequired ? (
                        <span className="badge badge-info">required</span>
                      ) : (
                        <span className="badge badge-neutral">none</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={f.status} />
                    </td>
                  </tr>
                ))}
                {!filtered.length && (
                  <tr>
                    <td colSpan={5} className="table-empty">
                      No feedback items in the selected range/filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card
          title="Improvement Loop"
          subtitle={selected ? `${selected.id} · ${selected.incidentId}` : undefined}
        >
          {!selected ? (
            <div className="placeholder">Select a feedback item.</div>
          ) : (
            <div className="detail-panel" style={{ margin: '-14px -16px' }}>
              <div className="detail-section">
                <div className="detail-label">Lifecycle</div>
                <div className="timeline">
                  {selected.timeline.map((t, idx) => (
                    <div
                      key={idx}
                      className={`tl-item ${
                        t.state === 'done' ? 'done' : t.state === 'pending' ? 'pending' : ''
                      }`}
                    >
                      <span className="tl-dot" />
                      <div className="tl-title">{t.label}</div>
                      <div className="tl-meta">
                        {streamName(selected.streamId)} · {fmtTime(t.ts)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Resolution</div>
                <div className="hint-box">{selected.resolution}</div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Model Update</div>
                <div className="detail-value">{selected.modelUpdate}</div>
              </div>

              <div className="detail-section">
                <div className="detail-label">Actions</div>
                <div className="row-actions">
                  <button
                    className="btn btn-sm"
                    disabled={selected.status === 'awaiting-retrain' || selected.status === 'closed'}
                    onClick={() => scheduleRetrain(selected.id)}
                  >
                    <RefreshCw size={13} /> Schedule retrain
                  </button>
                  <button
                    className="btn btn-sm"
                    disabled={selected.status === 'closed'}
                    onClick={() => updateRulePack(selected.id)}
                  >
                    <Wrench size={13} /> Update rule pack
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={selected.status === 'closed'}
                    onClick={() => markFeedbackResolved(selected.id)}
                  >
                    <CheckCircle2 size={13} /> Mark resolved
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
