import type { StreamStatus } from '../../types'

export function StatusDot({ status }: { status: StreamStatus }) {
  return (
    <span className="status-dot">
      <span className={`dot dot-${status}`} />
      {status}
    </span>
  )
}
