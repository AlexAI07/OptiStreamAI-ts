import type { ReactNode } from 'react'

interface KpiCardProps {
  label: string
  value: ReactNode
  icon?: ReactNode
  foot?: ReactNode
  footClass?: string
}

export function KpiCard({ label, value, icon, foot, footClass }: KpiCardProps) {
  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span>{label}</span>
        {icon && <span className="kpi-icon">{icon}</span>}
      </div>
      <div className="kpi-value">{value}</div>
      {foot && <div className={`kpi-foot ${footClass ?? ''}`}>{foot}</div>}
    </div>
  )
}
