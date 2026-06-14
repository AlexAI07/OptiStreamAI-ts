import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { SeriesPoint } from '../../types'
import { fmtTime } from '../../services/metrics'

export const C = {
  accent: '#2dd4bf',
  blue: '#3b82f6',
  amber: '#f59e0b',
  red: '#ef4444',
  green: '#22c55e',
  purple: '#8b5cf6',
  grid: '#1b2536',
  axis: '#5f6c82',
}

const axisProps = {
  stroke: C.axis,
  tick: { fill: C.axis, fontSize: 11 },
  tickLine: false,
  axisLine: { stroke: C.grid },
}

function timeTick(ts: number) {
  return fmtTime(ts)
}

interface BaseProps {
  data: SeriesPoint[]
  height?: number
}

/** Data-quality score over time (0-100). */
export function QualityScoreChart({ data, height = 230 }: BaseProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id="gQuality" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.accent} stopOpacity={0.35} />
            <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="ts" tickFormatter={timeTick} {...axisProps} minTickGap={48} />
        <YAxis domain={[40, 100]} {...axisProps} width={40} />
        <Tooltip
          labelFormatter={(v) => timeTick(v as number)}
          formatter={(v: number) => [`${v}`, 'DQ score']}
        />
        <ReferenceLine y={90} stroke={C.amber} strokeDasharray="4 4" />
        <Area
          type="monotone"
          dataKey="qualityScore"
          stroke={C.accent}
          strokeWidth={2}
          fill="url(#gQuality)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Event ingestion throughput over time. */
export function ThroughputChart({ data, height = 230 }: BaseProps) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id="gThru" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.blue} stopOpacity={0.35} />
            <stop offset="100%" stopColor={C.blue} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="ts" tickFormatter={timeTick} {...axisProps} minTickGap={48} />
        <YAxis {...axisProps} width={48} />
        <Tooltip
          labelFormatter={(v) => timeTick(v as number)}
          formatter={(v: number) => [`${v.toLocaleString()} ev/s`, 'Throughput']}
        />
        <Area
          type="monotone"
          dataKey="throughput"
          stroke={C.blue}
          strokeWidth={2}
          fill="url(#gThru)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

/** Multivariate anomaly score over time with detection threshold. */
export function AnomalyScoreChart({
  data,
  height = 230,
  threshold = 0.6,
}: BaseProps & { threshold?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="ts" tickFormatter={timeTick} {...axisProps} minTickGap={48} />
        <YAxis domain={[0, 1]} {...axisProps} width={36} />
        <Tooltip
          labelFormatter={(v) => timeTick(v as number)}
          formatter={(v: number) => [v.toFixed(2), 'Anomaly score']}
        />
        <ReferenceLine
          y={threshold}
          stroke={C.red}
          strokeDasharray="4 4"
          label={{ value: 'threshold', fill: C.red, fontSize: 10, position: 'right' }}
        />
        <Line
          type="monotone"
          dataKey="anomalyScore"
          stroke={C.amber}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

/** ARIMA-style forecast band: observed plays vs forecast with conf interval. */
export function ForecastBandChart({ data, height = 250 }: BaseProps) {
  // recharts stacks areas: render lower as transparent base, then band height
  const banded = data.map((d) => ({
    ...d,
    band: Math.max(0, d.upper - d.lower),
  }))
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart
        data={banded}
        margin={{ top: 8, right: 12, bottom: 0, left: -4 }}
      >
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="ts" tickFormatter={timeTick} {...axisProps} minTickGap={48} />
        <YAxis {...axisProps} width={52} />
        <Tooltip
          labelFormatter={(v) => timeTick(v as number)}
          formatter={(v: number, n: string) => {
            if (n === 'band') return [null, null] as unknown as [string, string]
            const label =
              n === 'plays' ? 'Observed' : n === 'forecast' ? 'Forecast' : n
            return [Math.round(v).toLocaleString(), label]
          }}
        />
        <Area
          type="monotone"
          dataKey="lower"
          stackId="band"
          stroke="none"
          fill="none"
          isAnimationActive={false}
        />
        <Area
          type="monotone"
          dataKey="band"
          stackId="band"
          stroke="none"
          fill={C.blue}
          fillOpacity={0.13}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="forecast"
          stroke={C.blue}
          strokeWidth={1.6}
          strokeDasharray="5 4"
          dot={false}
          isAnimationActive={false}
        />
        <Line
          type="monotone"
          dataKey="plays"
          stroke={C.accent}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

/** Generic single-metric line (latency, lag, buffer, errors...). */
export function MetricLineChart({
  data,
  dataKey,
  color = C.purple,
  label,
  height = 230,
  unit = '',
}: BaseProps & {
  dataKey: keyof SeriesPoint
  color?: string
  label: string
  unit?: string
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="ts" tickFormatter={timeTick} {...axisProps} minTickGap={48} />
        <YAxis {...axisProps} width={44} />
        <Tooltip
          labelFormatter={(v) => timeTick(v as number)}
          formatter={(v: number) => [`${v.toLocaleString()}${unit}`, label]}
        />
        <Line
          type="monotone"
          dataKey={dataKey as string}
          stroke={color}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
