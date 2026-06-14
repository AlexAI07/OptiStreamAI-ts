// ============================================================
// Deterministic data-validation rules
// ------------------------------------------------------------
// Streaming events are validated against a fixed rule pack before they
// enter the analytics pipeline. Each rule is pure and explainable, mirrors
// the SQL/Python rule packs described in the OptiStreamAI design, and
// produces a precise reason on failure. Rules run in order; the first
// failure rejects the record (and is the reported issue type).
// ============================================================

import type { IssueType, Severity } from '../types'

/** A raw (pre-validation) telemetry event as received from the bus. */
export interface RawEvent {
  eventId: string
  streamId: string
  timestamp: number | null
  receivedAt: number
  eventType: string | null
  plays: number | null
  buffer_ms: number
  latency_ms: number
}

export interface ValidationRule {
  id: string
  issueType: Extract<
    IssueType,
    | 'Missing required field'
    | 'Negative plays'
    | 'Out-of-range buffer_ms'
    | 'Duplicate event'
    | 'Timestamp gap/skew'
  >
  severity: Severity
  describe: (e: RawEvent) => string
  /** stateful check: `ctx` carries cross-event state (seen ids, last ts) */
  check: (e: RawEvent, ctx: ValidationContext) => boolean // true => violation
}

export interface ValidationContext {
  seenIds: Set<string>
  lastTsByStream: Map<string, number>
}

const BUFFER_MAX_MS = 15_000
const SKEW_MAX_MS = 120_000 // |timestamp - receivedAt| tolerance
const GAP_MAX_MS = 300_000 // gap vs previous event for same stream

export const VALIDATION_RULES: ValidationRule[] = [
  {
    id: 'REQUIRED_FIELDS',
    issueType: 'Missing required field',
    severity: 'critical',
    describe: () =>
      'Required field missing (stream_id, timestamp, event_type or plays)',
    check: (e) =>
      !e.streamId ||
      e.timestamp == null ||
      !e.eventType ||
      e.plays == null,
  },
  {
    id: 'NEGATIVE_PLAYS',
    issueType: 'Negative plays',
    severity: 'high',
    describe: (e) => `plays=${e.plays} is negative (must be >= 0)`,
    check: (e) => e.plays != null && e.plays < 0,
  },
  {
    id: 'BUFFER_RANGE',
    issueType: 'Out-of-range buffer_ms',
    severity: 'medium',
    describe: (e) =>
      `buffer_ms=${e.buffer_ms} outside accepted range [0, ${BUFFER_MAX_MS}]`,
    check: (e) => e.buffer_ms < 0 || e.buffer_ms > BUFFER_MAX_MS,
  },
  {
    id: 'DUPLICATE_EVENT',
    issueType: 'Duplicate event',
    severity: 'medium',
    describe: (e) => `event_id ${e.eventId} already ingested (duplicate)`,
    check: (e, ctx) => ctx.seenIds.has(e.eventId),
  },
  {
    id: 'TIMESTAMP_SKEW',
    issueType: 'Timestamp gap/skew',
    severity: 'high',
    describe: (e) =>
      `timestamp skew/gap exceeds tolerance (skew ${
        e.timestamp != null ? Math.round((e.receivedAt - e.timestamp) / 1000) : '?'
      }s)`,
    check: (e, ctx) => {
      if (e.timestamp == null) return false
      const skew = Math.abs(e.receivedAt - e.timestamp)
      if (skew > SKEW_MAX_MS) return true
      const last = ctx.lastTsByStream.get(e.streamId)
      if (last != null && e.timestamp - last > GAP_MAX_MS) return true
      return false
    },
  },
]

export interface ValidationResult {
  total: number
  valid: number
  rejected: number
  failures: {
    eventId: string
    streamId: string
    ts: number
    ruleId: string
    issueType: ValidationRule['issueType']
    severity: Severity
    reason: string
  }[]
}

/** Run the rule pack across a batch of raw events. */
export function validateBatch(events: RawEvent[]): ValidationResult {
  const ctx: ValidationContext = {
    seenIds: new Set(),
    lastTsByStream: new Map(),
  }
  const failures: ValidationResult['failures'] = []
  let valid = 0

  for (const e of events) {
    let rejected = false
    for (const rule of VALIDATION_RULES) {
      if (rule.check(e, ctx)) {
        failures.push({
          eventId: e.eventId,
          streamId: e.streamId,
          ts: e.timestamp ?? e.receivedAt,
          ruleId: rule.id,
          issueType: rule.issueType,
          severity: rule.severity,
          reason: rule.describe(e),
        })
        rejected = true
        break
      }
    }
    if (!rejected) valid++
    // update context (only track well-formed ids/timestamps)
    ctx.seenIds.add(e.eventId)
    if (e.timestamp != null) ctx.lastTsByStream.set(e.streamId, e.timestamp)
  }

  return {
    total: events.length,
    valid,
    rejected: failures.length,
    failures,
  }
}
