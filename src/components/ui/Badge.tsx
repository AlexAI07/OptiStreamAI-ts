import type { ReactNode } from 'react'
import type { Severity } from '../../types'

export function Badge({
  variant,
  children,
  dot,
}: {
  variant: string
  children: ReactNode
  dot?: boolean
}) {
  return (
    <span className={`badge badge-${variant}`}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  )
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  return (
    <Badge variant={severity} dot>
      {severity}
    </Badge>
  )
}

const STATUS_VARIANT: Record<string, string> = {
  // anomaly / issue
  open: 'open',
  investigating: 'investigating',
  resolved: 'resolved',
  // incident
  mitigated: 'info',
  // stream
  healthy: 'healthy',
  degraded: 'degraded',
  critical: 'critical',
  offline: 'offline',
  // feedback
  'open-review': 'open',
  'awaiting-retrain': 'info',
  'rule-updated': 'info',
  closed: 'closed',
}

const STATUS_LABEL: Record<string, string> = {
  'open-review': 'open review',
  'awaiting-retrain': 'awaiting retrain',
  'rule-updated': 'rule updated',
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={STATUS_VARIANT[status] ?? 'neutral'}>
      {STATUS_LABEL[status] ?? status}
    </Badge>
  )
}
