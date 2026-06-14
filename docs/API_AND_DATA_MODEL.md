# API and Data Model

## There is no HTTP API

OptiStreamAI has **no backend, no REST/GraphQL endpoints, and no routes**. The
frontend does not perform any network requests for data. Instead, the UI consumes
**internal service functions** and a **React Context store**. This document covers
the TypeScript types (the data model) and the service functions that act as the
internal "API".

All types below are from `src/types/index.ts` unless noted.

## Enumerations

```ts
type RegionCode = 'US-East' | 'US-West' | 'EU' | 'LATAM' | 'Global'
type StreamType = 'HVOD' | 'Live' | 'FAST' | 'AVOD' | 'Premium'
type DeliveryPlatform = 'Web' | 'Mobile' | 'CTV' | 'Roku'
type Severity = 'critical' | 'high' | 'medium' | 'low'
type StreamStatus = 'healthy' | 'degraded' | 'critical' | 'offline'

const ANOMALY_TYPES = [
  'CDN cache miss', 'ETL delay', 'Timestamp gap', 'Duplicate event',
  'Missing ad beacon', 'Buffering spike', 'Regional outage', 'Schema drift',
] as const
type AnomalyType = (typeof ANOMALY_TYPES)[number]

type DetectorModel = 'ARIMA' | 'IsolationForest'
type AnomalyStatus = 'open' | 'investigating' | 'resolved'

const INCIDENT_LAYERS = [
  'Data Source', 'Ingestion', 'Validation', 'ML Model', 'API', 'Dashboard',
] as const
type IncidentLayer = (typeof INCIDENT_LAYERS)[number]

type IncidentStatus = 'open' | 'investigating' | 'mitigated' | 'resolved'
type FeedbackStatus = 'open-review' | 'awaiting-retrain' | 'rule-updated' | 'closed'
type IssueStatus = 'open' | 'investigating' | 'resolved'
type LogLevel = 'INFO' | 'WARN' | 'CRIT' | 'OK'
```

## Stream

```ts
interface Stream {
  id: string                 // e.g. "us-east-hvod"
  name: string               // e.g. "US-East HVOD"
  region: RegionCode
  type: StreamType
  platform: DeliveryPlatform
  baselinePlays: number      // expected steady-state plays/min (forecast baseline)
}
```

Defined in `src/data/streams.ts` (`STREAMS`). Example:

```json
{ "id": "latam-fast", "name": "LATAM FAST", "region": "LATAM",
  "type": "FAST", "platform": "Roku", "baselinePlays": 4100 }
```

## Telemetry event schema (`RawEvent`)

Per-event input to validation. Defined in `src/services/validation.ts`.

```ts
interface RawEvent {
  eventId: string
  streamId: string
  timestamp: number | null   // event time, epoch ms
  receivedAt: number         // ingestion time, epoch ms
  eventType: string | null   // 'play' | 'pause' | 'heartbeat' | 'error' | 'ad_start' | 'ad_complete'
  plays: number | null
  buffer_ms: number
  latency_ms: number
}
```

Example:

```json
{ "eventId": "evt-us-east-hvod-8a3f", "streamId": "us-east-hvod",
  "timestamp": 1750000000000, "receivedAt": 1750000001200,
  "eventType": "play", "plays": 1, "buffer_ms": 420, "latency_ms": 88 }
```

## Aggregated time-series point (`SeriesPoint`)

One minute-bucket per stream. Consumed by charts, KPIs, and detectors.

```ts
interface SeriesPoint {
  ts: number
  plays: number
  validEvents: number
  rejectedEvents: number
  buffer_ms: number
  latency_ms: number
  errors: number
  adBeaconRate: number   // 0..1
  throughput: number     // events/sec
  lag: number            // seconds
  qualityScore: number   // 0..100
  forecast: number       // ARIMA-style predicted plays
  lower: number          // lower confidence bound
  upper: number          // upper confidence bound
  anomalyScore: number   // 0..1 multivariate score
}
```

## Stream health

There is no dedicated "StreamHealth" type. Health is computed on demand by
`streamStatus(points: SeriesPoint[]): StreamStatus` in `src/services/metrics.ts`:

- `critical` if max recent anomalyScore >= 0.8 or avg recent qualityScore < 70
- `degraded` if anomalyScore >= 0.5 or qualityScore < 88
- `healthy` otherwise; `offline` if there are no points

The Ingestion page derives a row per stream: `{ stream, status, events, errors,
lag, updated }`.

## Anomaly schema

```ts
interface FeatureContribution { feature: string; contribution: number } // 0..1

interface Anomaly {
  id: string                 // "ANM-0001" (initial) or "ANM-<n>" (live)
  ts: number
  streamId: string
  type: AnomalyType
  model: DetectorModel
  score: number              // 0..1
  severity: Severity
  status: AnomalyStatus
  summary: string
  rootCauseHypothesis: string
  featureContributions: FeatureContribution[]
  metric: string             // primary KPI (e.g. 'plays', 'latency_ms')
  observed: number
  expected: number
  lower: number
  upper: number
  incidentId?: string        // set by correlation
}
```

Example:

```json
{ "id": "ANM-0003", "ts": 1750000000000, "streamId": "latam-fast",
  "type": "ETL delay", "model": "ARIMA", "score": 0.71, "severity": "high",
  "status": "open", "summary": "Ingestion lag 21s on LATAM FAST ...",
  "rootCauseHypothesis": "Dataflow ETL backlog is delaying event availability ...",
  "featureContributions": [{ "feature": "ingest_lag", "contribution": 0.62 }],
  "metric": "lag", "observed": 21, "expected": 4, "lower": 3800, "upper": 4400 }
```

## Data issue schema (`DataIssue`)

Unified row for the Dashboard issues table; comes from validation or anomalies.

```ts
type IssueType =
  | 'Missing required field' | 'Negative plays' | 'Out-of-range buffer_ms'
  | 'Duplicate event' | 'Timestamp gap/skew' | AnomalyType

interface DataIssue {
  id: string
  ts: number
  severity: Severity
  issueType: IssueType
  streamId: string
  rootCause: string
  status: IssueStatus
  source: 'validation' | 'anomaly'
}
```

## Incident schema

```ts
interface Incident {
  id: string                 // "INC-<hash>" (deterministic)
  title: string              // e.g. "ETL delay - LATAM FAST"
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
```

## Feedback item schema

```ts
interface TimelineEvent {
  label: string
  ts: number
  state: 'done' | 'active' | 'pending'
}

interface FeedbackItem {
  id: string                 // "FB-<incident-suffix>"
  incidentId: string
  streamId: string
  owner: string
  rootCause: string
  resolution: string
  modelUpdateRequired: boolean
  modelUpdate: string
  status: FeedbackStatus
  timeline: TimelineEvent[]  // 5 lifecycle steps
  updatedAt: number
}
```

## Validation rule schema

Defined in `src/services/validation.ts`.

```ts
interface ValidationRule {
  id: string
  issueType: 'Missing required field' | 'Negative plays'
           | 'Out-of-range buffer_ms' | 'Duplicate event' | 'Timestamp gap/skew'
  severity: Severity
  describe: (e: RawEvent) => string
  check: (e: RawEvent, ctx: ValidationContext) => boolean // true => violation
}

interface ValidationContext {
  seenIds: Set<string>
  lastTsByStream: Map<string, number>
}

interface ValidationResult {
  total: number
  valid: number
  rejected: number
  failures: {
    eventId: string; streamId: string; ts: number
    ruleId: string
    issueType: ValidationRule['issueType']
    severity: Severity
    reason: string
  }[]
}
```

## Log entry and filters

```ts
interface LogEntry { id: string; ts: number; level: LogLevel; streamId: string; message: string }

interface Filters {
  range: '1h' | '3h' | '6h' | '24h'
  platform: DeliveryPlatform | 'all'
  region: RegionCode | 'all'
  streamType: StreamType | 'all'
}
```

## Internal service functions (the "API")

### Validation - `src/services/validation.ts`

```ts
function validateBatch(events: RawEvent[]): ValidationResult
const VALIDATION_RULES: ValidationRule[]
```

### Detection - `src/services/anomalyDetection.ts`

```ts
function forecastSeries(series: number[], z?: number): { predicted: number[]; lower: number[]; upper: number[] }
function buildFeatureStats(rows: Record<keyof FeatureVector, number[]>): Record<keyof FeatureVector, FeatureStats>
function multivariateScore(vec: FeatureVector, stats: ...): { score: number; contributions: { feature: string; contribution: number }[] }
function severityFromScore(score: number): Severity

interface FeatureVector {
  playsDeviation: number; buffer_ms: number; latency_ms: number
  errors: number; adBeaconMiss: number; lag: number
}
```

### Correlation - `src/services/correlation.ts`

```ts
function correlateIncidents(anomalies: Anomaly[], now: number): {
  incidents: Incident[]
  anomalyToIncident: Record<string, string>  // anomalyId -> incidentId
}
```

### Feedback - `src/services/feedback.ts`

```ts
function buildFeedback(incidents: Incident[], anomaliesById: Map<string, Anomaly>): FeedbackItem[]
```

### Data origin - `src/data/generators.ts`

```ts
function generateInitialData(now: number): {
  series: Record<string, SeriesPoint[]>
  anomalies: Anomaly[]
  issues: DataIssue[]
  logs: LogEntry[]
  rawValidation: { sampleCount: number } & ValidationResult
  generatedAt: number
}
function generateRawEvents(now: number): RawEvent[]
```

### Aggregation / formatting - `src/services/metrics.ts`

```ts
const RANGE_MS: Record<Filters['range'], number>
function filteredStreams(filters: Filters): Stream[]
function slicePoints(pts: SeriesPoint[], now: number, range: Filters['range']): SeriesPoint[]
function aggregateSeries(seriesByStream: Record<string, SeriesPoint[]>, streamIds: string[]): SeriesPoint[]
function streamStatus(pts: SeriesPoint[]): StreamStatus
function fmtNum/fmtTime/fmtClock/fmtDuration(...): string
```

## How the frontend consumes the data

The store exposes everything through one hook, `useSim()`
(`src/services/store.ts`):

```ts
interface SimContextValue {
  now: number
  series: Record<string, SeriesPoint[]>
  anomalies: Anomaly[]
  issues: DataIssue[]
  incidents: Incident[]
  feedback: FeedbackItem[]
  logs: LogEntry[]
  filters: Filters
  selectedAnomalyId: string | null
  selectedIncidentId: string | null
  // setters / actions
  setFilters(f: Partial<Filters>): void
  resetFilters(): void
  selectAnomaly(id: string | null): void
  selectIncident(id: string | null): void
  resolveAnomaly(id: string): void
  setAnomalyStatus(id: string, status: AnomalyStatus): void
  setIncidentStatus(id: string, status: IncidentStatus): void
  resolveIssue(id: string): void
  scheduleRetrain(feedbackId: string): void
  updateRulePack(feedbackId: string): void
  markFeedbackResolved(feedbackId: string): void
}
```

Pages call `const { ... } = useSim()`, filter with `metrics.ts` helpers, and
render. `incidents` and `feedback` are derived from `anomalies` on each render; the
action functions write to override maps so user changes persist across the live
tick (until page reload, since there is no persistence).
