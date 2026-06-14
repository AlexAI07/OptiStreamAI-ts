import {
  Activity,
  AlertTriangle,
  GitBranch,
  LayoutDashboard,
  Radio,
  RefreshCw,
} from 'lucide-react'
import { fmtClock } from '../../services/metrics'
import { useSim } from '../../services/store'

export type PageKey =
  | 'dashboard'
  | 'ingestion'
  | 'anomaly'
  | 'incidents'
  | 'feedback'

const NAV: { key: PageKey; label: string; icon: typeof Activity }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'ingestion', label: 'Ingestion', icon: Radio },
  { key: 'anomaly', label: 'Anomaly Detection', icon: AlertTriangle },
  { key: 'incidents', label: 'Incidents', icon: GitBranch },
  { key: 'feedback', label: 'Feedback', icon: RefreshCw },
]

export function TopNav({
  page,
  onNavigate,
}: {
  page: PageKey
  onNavigate: (p: PageKey) => void
}) {
  const { now } = useSim()
  return (
    <nav className="topnav">
      <div className="brand">
        <span className="brand-mark">
          <Activity size={17} />
        </span>
        <span>
          OptiStream<span className="brand-ai">AI</span>
        </span>
      </div>
      <div className="nav-links">
        {NAV.map((n) => {
          const Icon = n.icon
          return (
            <a
              key={n.key}
              className={`nav-link ${page === n.key ? 'active' : ''}`}
              onClick={() => onNavigate(n.key)}
            >
              <Icon size={15} />
              {n.label}
            </a>
          )
        })}
      </div>
      <div className="topnav-right">
        <span className="mono dim">{fmtClock(now)}</span>
        <span className="live-pill">
          <span className="live-dot" />
          LIVE
        </span>
      </div>
    </nav>
  )
}
