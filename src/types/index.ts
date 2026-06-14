// ============================================================
// OptiStreamAI - core domain model
// Shared types used across data generation, services and UI.
// ============================================================

export type RegionCode = 'US-East' | 'US-West' | 'EU' | 'LATAM' | 'Global'
export type StreamType = 'HVOD' | 'Live' | 'FAST' | 'AVOD' | 'Premium'
export type DeliveryPlatform = 'Web' | 'Mobile' | 'CTV' | 'Roku'
export type Severity = 'critical' | 'high' | 'medium' | 'low'
export type StreamStatus = 'healthy' | 'degraded' | 'critical' | 'offline'

/** A logical telemetry stream (one streaming product/surface). */
export interface Stream {
  id: string
  name: string // e.g. "US-East HVOD"
  region: RegionCode
  type: StreamType
  platform: DeliveryPlatform
  /** expected steady-state plays/min - used as forecasting baseline */
  baselinePlays: number
}

/** One minute-level aggregated telemetry + quality point for a stream. */
export interface SeriesPoint {
  ts: number
  plays: number
  validEvents: number
  rejectedEvents: number
  buffer_ms: number
  latency_ms: number
  errors: number
  adBeaconRate: number // 0..1 fraction of impressions that fired a beacon
  throughput: number // events / sec
  lag: number // ingestion lag, seconds
  qualityScore: number // 0..100 derived data-quality score
  // forecasting + scoring (filled by anomaly service)
  forecast: number // ARIMA-style predicted plays
  lower: number // lower confidence bound
  upper: number // upper confidence bound
  anomalyScore: number // 0..1 multivariate anomaly score
}

export const ANOMALY_TYPES = [
  'CDN cache miss',
  'ETL delay',
  'Timestamp gap',
  'Duplicate event',
  'Missing ad beacon',
  'Buffering spike',
  'Regional outage',
  'Schema drift',
] as const
export type AnomalyType = (typeof ANOMALY_TYPES)[number]

export type DetectorModel = 'ARIMA' | 'IsolationForest'
export type AnomalyStatus = 'open' | 'investigating' | 'resolved'

export interface FeatureContribution {
  feature: string
  /** normalized contribution to the anomaly score, 0..1 */
  contribution: number
}

export interface Anomaly {
  id: string
  ts: number
  streamId: string
  type: AnomalyType
  model: DetectorModel
  score: number // 0..1
  severity: Severity
  status: AnomalyStatus
  summary: string
  rootCauseHypothesis: string
  featureContributions: FeatureContribution[]
  /** primary KPI involved (for ARIMA detections) */
  metric: string
  observed: number
  expected: number
  lower: number
  upper: number
  incidentId?: string
}

export type IssueType =
  | 'Missing required field'
  | 'Negative plays'
  | 'Out-of-range buffer_ms'
  | 'Duplicate event'
  | 'Timestamp gap/skew'
  | AnomalyType

export type IssueStatus = 'open' | 'investigating' | 'resolved'

export interface DataIssue {
  id: string
  ts: number
  severity: Severity
  issueType: IssueType
  streamId: string
  rootCause: string
  status: IssueStatus
  source: 'validation' | 'anomaly'
}

export const INCIDENT_LAYERS = [
  'Data Source',
  'Ingestion',
  'Validation',
  'ML Model',
  'API',
  'Dashboard',
] as const
export type IncidentLayer = (typeof INCIDENT_LAYERS)[number]

export type IncidentStatus = 'open' | 'investigating' | 'mitigated' | 'resolved'

export interface Incident {
  id: string
  title: string
  streamId: string
  severity: Severity
  status: IncidentStatus
  openedAt: number
  resolvedAt?: number
  layers: IncidentLayer[]
  anomalyIds: string[]
  alertCount: number
  suspectedCause: string
  relatedCodeChange: string
  remediation: string
}

export type FeedbackStatus =
  | 'open-review'
  | 'awaiting-retrain'
  | 'rule-updated'
  | 'closed'

export interface TimelineEvent {
  label: string
  ts: number
  state: 'done' | 'active' | 'pending'
}

export interface FeedbackItem {
  id: string
  incidentId: string
  streamId: string
  owner: string
  rootCause: string
  resolution: string
  modelUpdateRequired: boolean
  modelUpdate: string
  status: FeedbackStatus
  timeline: TimelineEvent[]
  updatedAt: number
}

export type LogLevel = 'INFO' | 'WARN' | 'CRIT' | 'OK'
export interface LogEntry {
  id: string
  ts: number
  level: LogLevel
  streamId: string
  message: string
}

export interface Filters {
  range: '1h' | '3h' | '6h' | '24h'
  platform: DeliveryPlatform | 'all'
  region: RegionCode | 'all'
  streamType: StreamType | 'all'
}
