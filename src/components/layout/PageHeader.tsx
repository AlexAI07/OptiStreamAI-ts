import type { ReactNode } from 'react'
import { useSim } from '../../services/store'

export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: string
  sub?: string
  actions?: ReactNode
}) {
  const { filters } = useSim()
  const summary = [
    `range=${filters.range}`,
    `platform=${filters.platform}`,
    `region=${filters.region}`,
    `type=${filters.streamType}`,
  ].join('  ·  ')
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      <div style={{ textAlign: 'right' }}>
        {actions}
        <div className="filter-summary">{summary}</div>
      </div>
    </div>
  )
}
