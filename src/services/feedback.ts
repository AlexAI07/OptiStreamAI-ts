// ============================================================
// Feedback loop & model improvement
// ------------------------------------------------------------
// Turns correlated incidents into QA feedback items with a lifecycle
// timeline (anomaly opened -> QA assigned -> root cause identified ->
// retrain requested -> closed). Whether retraining is required depends on
// the anomaly type (ML/validation-affecting types feed model/rule updates).
// ============================================================

import { ANOMALY_PROFILES } from '../data/anomalyProfiles'
import { MINUTE } from '../data/seed'
import type {
  Anomaly,
  FeedbackItem,
  FeedbackStatus,
  Incident,
  TimelineEvent,
} from '../types'

const OWNERS = [
  'A. Petrova (QA)',
  'M. Chen (Data QA)',
  'R. Gomez (DTE)',
  'S. Ahmed (MLOps)',
  'L. Novak (QA)',
]

// anomaly types that should drive a model retrain / rule-pack update
const RETRAIN_TYPES = new Set([
  'Schema drift',
  'Duplicate event',
  'Missing ad beacon',
  'CDN cache miss',
])

function ownerFor(id: string): string {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return OWNERS[h % OWNERS.length]
}

function statusFor(incident: Incident, retrain: boolean): FeedbackStatus {
  switch (incident.status) {
    case 'open':
      return 'open-review'
    case 'investigating':
      return 'open-review'
    case 'mitigated':
      return retrain ? 'awaiting-retrain' : 'rule-updated'
    case 'resolved':
      return retrain ? 'awaiting-retrain' : 'closed'
  }
}

function buildTimeline(
  incident: Incident,
  status: FeedbackStatus,
): TimelineEvent[] {
  const t0 = incident.openedAt
  const steps: { label: string; offset: number }[] = [
    { label: 'Anomaly opened', offset: 0 },
    { label: 'QA assigned', offset: 6 },
    { label: 'Root cause identified', offset: 18 },
    { label: 'Retrain / rule-pack request', offset: 32 },
    { label: 'Loop closed', offset: 48 },
  ]
  const reached: Record<FeedbackStatus, number> = {
    'open-review': 2,
    'awaiting-retrain': 4,
    'rule-updated': 4,
    closed: 5,
  }
  const done = reached[status]
  return steps.map((s, i) => ({
    label: s.label,
    ts: t0 + s.offset * MINUTE,
    state: i < done ? 'done' : i === done ? 'active' : 'pending',
  }))
}

export function buildFeedback(
  incidents: Incident[],
  anomaliesById: Map<string, Anomaly>,
): FeedbackItem[] {
  return incidents.map((inc) => {
    const dom =
      inc.anomalyIds
        .map((id) => anomaliesById.get(id))
        .filter((a): a is Anomaly => !!a)
        .sort((a, b) => b.score - a.score)[0]
    const type = dom?.type ?? 'Schema drift'
    const profile = ANOMALY_PROFILES[type]
    const retrain = RETRAIN_TYPES.has(type)
    const status = statusFor(inc, retrain)
    return {
      id: `FB-${inc.id.replace('INC-', '')}`,
      incidentId: inc.id,
      streamId: inc.streamId,
      owner: ownerFor(inc.id),
      rootCause: profile.rootCause,
      resolution: profile.remediation,
      modelUpdateRequired: retrain,
      modelUpdate: retrain
        ? `Retrain anomaly model + update rule pack for "${type}"`
        : 'No model change — rule thresholds confirmed',
      status,
      timeline: buildTimeline(inc, status),
      updatedAt: inc.resolvedAt ?? inc.openedAt,
    }
  })
}
