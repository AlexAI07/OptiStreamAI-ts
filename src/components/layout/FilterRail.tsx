import { Check, SlidersHorizontal } from 'lucide-react'
import { PLATFORMS, REGIONS, STREAM_TYPES } from '../../data/streams'
import { useSim } from '../../services/store'
import type { Filters } from '../../types'

const RANGES: Filters['range'][] = ['1h', '3h', '6h', '24h']

export function FilterRail() {
  const { filters, setFilters, resetFilters } = useSim()

  return (
    <aside className="filter-rail">
      <div className="rail-title">
        <SlidersHorizontal size={13} />
        Filters
      </div>

      <div className="filter-group">
        <label>Date Range</label>
        <div className="chip-list">
          {RANGES.map((r) => (
            <button
              key={r}
              className={`chip ${filters.range === r ? 'active' : ''}`}
              onClick={() => setFilters({ range: r })}
            >
              {filters.range === r && <Check className="chip-check" size={14} />}
              Last {r}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <label>Platform</label>
        <select
          className="select"
          value={filters.platform}
          onChange={(e) =>
            setFilters({ platform: e.target.value as Filters['platform'] })
          }
        >
          <option value="all">All platforms</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label>Region</label>
        <select
          className="select"
          value={filters.region}
          onChange={(e) =>
            setFilters({ region: e.target.value as Filters['region'] })
          }
        >
          <option value="all">All regions</option>
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label>Stream Type</label>
        <select
          className="select"
          value={filters.streamType}
          onChange={(e) =>
            setFilters({ streamType: e.target.value as Filters['streamType'] })
          }
        >
          <option value="all">All types</option>
          {STREAM_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <button className="rail-reset" onClick={resetFilters}>
        Reset filters
      </button>
    </aside>
  )
}
