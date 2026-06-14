import type {
  AnomalyType,
  DetectorModel,
  IncidentLayer,
} from '../types'

// Knowledge base linking each anomaly type to the features it perturbs,
// the affected pipeline layers, a root-cause hypothesis, a (mock) related
// code change, and recommended remediation. This drives detection labels,
// incident correlation and the root-cause / remediation panels.
export interface AnomalyProfile {
  type: AnomalyType
  model: DetectorModel
  /** primary KPI for ARIMA-style detection */
  metric: 'plays' | 'buffer_ms' | 'latency_ms' | 'errors' | 'lag' | 'adBeaconRate'
  layers: IncidentLayer[]
  rootCause: string
  relatedCodeChange: string
  remediation: string
}

export const ANOMALY_PROFILES: Record<AnomalyType, AnomalyProfile> = {
  'CDN cache miss': {
    type: 'CDN cache miss',
    model: 'IsolationForest',
    metric: 'latency_ms',
    layers: ['Data Source', 'Ingestion'],
    rootCause:
      'Edge CDN cache-miss surge is forcing origin re-fetches, raising latency and buffering.',
    relatedCodeChange: 'cdn-config@1487 (TTL lowered for VOD manifests)',
    remediation:
      'Warm/purge affected CDN cache, restore manifest TTL, and fail traffic over to the secondary POP.',
  },
  'ETL delay': {
    type: 'ETL delay',
    model: 'ARIMA',
    metric: 'lag',
    layers: ['Ingestion', 'Validation'],
    rootCause:
      'Dataflow ETL backlog is delaying event availability in BigQuery, inflating ingestion lag.',
    relatedCodeChange: 'etl-pipeline@2231 (windowing/trigger change)',
    remediation:
      'Scale Dataflow workers, drain the backlog, and verify BigQuery slot reservations.',
  },
  'Timestamp gap': {
    type: 'Timestamp gap',
    model: 'ARIMA',
    metric: 'plays',
    layers: ['Data Source', 'Validation'],
    rootCause:
      'A dropped event batch / client clock skew created a gap in the event timeline.',
    relatedCodeChange: 'sdk-clock@884 (client event-time handling)',
    remediation:
      'Enable server-side event time, backfill the missing window, and alert the producer team.',
  },
  'Duplicate event': {
    type: 'Duplicate event',
    model: 'IsolationForest',
    metric: 'plays',
    layers: ['Ingestion', 'Validation'],
    rootCause:
      'At-least-once delivery retries are emitting duplicate events, inflating play counts.',
    relatedCodeChange: 'consumer-dedup@1190 (ack/retry refactor)',
    remediation:
      'Enable idempotency keys and dedup window in the Pub/Sub consumer; reconcile affected KPIs.',
  },
  'Missing ad beacon': {
    type: 'Missing ad beacon',
    model: 'IsolationForest',
    metric: 'adBeaconRate',
    layers: ['Data Source', 'API'],
    rootCause:
      'Ad SDK is not firing impression beacons, threatening ad-delivery compliance and revenue.',
    relatedCodeChange: 'ad-sdk@1322 (VAST beacon refactor)',
    remediation:
      'Validate VAST tags, confirm ad SDK init order, and notify ad-ops of impacted inventory.',
  },
  'Buffering spike': {
    type: 'Buffering spike',
    model: 'IsolationForest',
    metric: 'buffer_ms',
    layers: ['Data Source', 'Ingestion'],
    rootCause:
      'A bitrate-ladder/encoder change is causing rebuffering and dropping concurrent plays.',
    relatedCodeChange: 'abr-ladder@1556 (new rendition set)',
    remediation:
      'Roll back the bitrate ladder, check origin egress, and monitor rebuffer ratio recovery.',
  },
  'Regional outage': {
    type: 'Regional outage',
    model: 'ARIMA',
    metric: 'plays',
    layers: ['Data Source', 'API', 'Ingestion'],
    rootCause:
      'A regional POP / API gateway outage has collapsed plays and spiked errors.',
    relatedCodeChange: 'gateway@1601 (canary rollout)',
    remediation:
      'Fail over the affected region, roll back the gateway canary, and open an SRE incident bridge.',
  },
  'Schema drift': {
    type: 'Schema drift',
    model: 'IsolationForest',
    metric: 'errors',
    layers: ['Validation', 'ML Model'],
    rootCause:
      'A producer changed the event schema (new/renamed field), spiking validation rejections.',
    relatedCodeChange: 'event-schema@1720 (field rename)',
    remediation:
      'Update the schema contract and validation rule pack; coordinate a producer rollback.',
  },
}
