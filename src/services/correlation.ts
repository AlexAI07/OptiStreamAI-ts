// ============================================================
// Incident correlation
// ------------------------------------------------------------
// Groups anomalies (and their implied alerts) into incidents by
// stream + time window, then infers the affected pipeline layers,
// severity, suspected cause and remediation from the dominant anomaly.
// This is the logic behind the Incident Correlation Center.
// ============================================================

import { ANOMALY_PROFILES } from '../data/anomalyProfiles'
import { streamName } from '../data/streams'
import { MINUTE } from '../data/seed'
import type {
  Anomaly,
  Incident,
  IncidentLayer,
  IncidentStatus,
  Severity,
} from '../types'

const WINDOW = 22 * MINUTE // correlation window
const SEV_RANK: Record<Severity, number> = {
  critical: 3,
  high: 2,
  medium: 1,
  low: 0,
}

function maxSeverity(items: { severity: Severity }[]): Severity {
  return items.reduce<Severity>(
    (acc, it) => (SEV_RANK[it.severity] > SEV_RANK[acc] ? it.severity : acc),
    'low',
  )
}

export interface CorrelationResult {
  incidents: Incident[]
  anomalyToIncident: Record<string, string>
}

/** Cluster anomalies into correlated incidents. */
export function correlateIncidents(
  anomalies: Anomaly[],
  now: number,
): CorrelationResult {
  const byStream = new Map<string, Anomaly[]>()
  for (const a of anomalies) {
    const arr = byStream.get(a.streamId) ?? []
    arr.push(a)
    byStream.set(a.streamId, arr)
  }

  const incidents: Incident[] = []
  const anomalyToIncident: Record<string, string> = {}

  for (const [streamId, list] of byStream) {
    const sorted = [...list].sort((a, b) => a.ts - b.ts)
    let cluster: Anomaly[] = []
    const flush = () => {
      if (!cluster.length) return
      // deterministic id from stream + cluster start, so a cluster keeps the
      // same id as it grows on live ticks (lets user actions persist).
      const openedAt = Math.min(...cluster.map((a) => a.ts))
      const id = `INC-${shortHash(`${streamId}-${openedAt}`)}`
      incidents.push(buildIncident(id, streamId, cluster, now))
      for (const a of cluster) anomalyToIncident[a.id] = id
      cluster = []
    }
    for (const a of sorted) {
      if (!cluster.length) {
        cluster.push(a)
        continue
      }
      const last = cluster[cluster.length - 1]
      if (a.ts - last.ts <= WINDOW) cluster.push(a)
      else {
        flush()
        cluster.push(a)
      }
    }
    flush()
  }

  incidents.sort((a, b) => b.openedAt - a.openedAt)
  return { incidents, anomalyToIncident }
}

function dominant(cluster: Anomaly[]): Anomaly {
  return [...cluster].sort(
    (a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || b.score - a.score,
  )[0]
}

function buildIncident(
  id: string,
  streamId: string,
  cluster: Anomaly[],
  now: number,
): Incident {
  const dom = dominant(cluster)
  const profile = ANOMALY_PROFILES[dom.type]
  const layerSet = new Set<IncidentLayer>()
  for (const a of cluster)
    for (const l of ANOMALY_PROFILES[a.type].layers) layerSet.add(l)
  // ML model + dashboard are always in the loop as consumers of correlated signal
  layerSet.add('ML Model')

  const openedAt = Math.min(...cluster.map((a) => a.ts))
  const lastTs = Math.max(...cluster.map((a) => a.ts))
  const ageMin = (now - lastTs) / MINUTE

  let status: IncidentStatus
  let resolvedAt: number | undefined
  if (ageMin < 18) status = 'open'
  else if (ageMin < 40) status = 'investigating'
  else if (ageMin < 75) {
    status = 'mitigated'
  } else {
    status = 'resolved'
    resolvedAt = lastTs + 12 * MINUTE
  }

  return {
    id,
    title: `${dom.type} — ${streamName(streamId)}`,
    streamId,
    severity: maxSeverity(cluster),
    status,
    openedAt,
    resolvedAt,
    layers: orderLayers(layerSet),
    anomalyIds: cluster.map((a) => a.id),
    alertCount: cluster.length * 2 + cluster.length,
    suspectedCause: profile.rootCause,
    relatedCodeChange: profile.relatedCodeChange,
    remediation: profile.remediation,
  }
}

const LAYER_ORDER: IncidentLayer[] = [
  'Data Source',
  'Ingestion',
  'Validation',
  'ML Model',
  'API',
  'Dashboard',
]

function orderLayers(set: Set<IncidentLayer>): IncidentLayer[] {
  return LAYER_ORDER.filter((l) => set.has(l))
}

function shortHash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36).slice(0, 6).toUpperCase()
}
