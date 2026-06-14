import { useState } from 'react'
import { FilterRail } from './components/layout/FilterRail'
import { TopNav, type PageKey } from './components/layout/TopNav'
import { Dashboard } from './pages/Dashboard'
import { Ingestion } from './pages/Ingestion'
import { AnomalyDetection } from './pages/AnomalyDetection'
import { Incidents } from './pages/Incidents'
import { Feedback } from './pages/Feedback'

export default function App() {
  const [page, setPage] = useState<PageKey>('dashboard')

  return (
    <div className="app-shell">
      <TopNav page={page} onNavigate={setPage} />
      <div className="app-body">
        <FilterRail />
        <main className="content">
          {page === 'dashboard' && <Dashboard />}
          {page === 'ingestion' && <Ingestion />}
          {page === 'anomaly' && <AnomalyDetection />}
          {page === 'incidents' && <Incidents />}
          {page === 'feedback' && <Feedback />}
        </main>
      </div>
    </div>
  )
}
