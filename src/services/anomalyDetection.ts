// ============================================================
// Anomaly detection service
// ------------------------------------------------------------
// Two detectors operate on generated time-series telemetry:
//
//  1. ArimaForecastDetector  - univariate forecast + confidence bounds
//     on a primary KPI (plays). A point that falls outside the predicted
//     interval is a candidate anomaly. Implemented here with a clean
//     statistical surrogate (Holt-style exponential smoothing + residual
//     prediction interval). The public interface mirrors what a real
//     statsmodels ARIMA(p,d,q) call returns (predicted_mean, conf_int),
//     so a true ARIMA backend can be dropped in behind `forecastSeries`.
//
//  2. IsolationForestDetector - multivariate scoring across several
//     features (plays deviation, buffer_ms, latency_ms, errors, ad beacon
//     rate, lag). Implemented as a normalized robust z-score aggregation
//     (a clean statistical stand-in for sklearn IsolationForest), exposing
//     per-feature contributions like SHAP/feature-attribution would.
//
// Both are pure functions over numeric series - no external services.
// Swap the internals for trained models without touching callers.
// ============================================================

export interface Forecast {
  predicted: number[]
  lower: number[]
  upper: number[]
}

function mean(xs: number[]): number {
  if (!xs.length) return 0
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

function std(xs: number[], mu = mean(xs)): number {
  if (xs.length < 2) return 0
  const v = xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1)
  return Math.sqrt(v)
}

/**
 * ARIMA-style one-step-ahead forecast with prediction interval.
 * Uses double exponential smoothing (level + trend) and derives the
 * interval from the rolling residual standard deviation.
 *
 * @param series  observed KPI values (chronological)
 * @param z       interval half-width in residual std-devs (1.96 ≈ 95%)
 */
export function forecastSeries(series: number[], z = 1.96): Forecast {
  const n = series.length
  const predicted = new Array<number>(n)
  const lower = new Array<number>(n)
  const upper = new Array<number>(n)
  if (n === 0) return { predicted, lower, upper }

  const alpha = 0.4 // level smoothing
  const beta = 0.15 // trend smoothing
  let level = series[0]
  let trend = n > 1 ? series[1] - series[0] : 0
  const residuals: number[] = []

  for (let i = 0; i < n; i++) {
    const pred = level + trend // one-step-ahead forecast
    predicted[i] = pred
    const resid = series[i] - pred
    residuals.push(resid)
    if (residuals.length > 24) residuals.shift()
    const sd = std(residuals)
    const band = z * Math.max(sd, Math.abs(pred) * 0.04 + 1)
    lower[i] = pred - band
    upper[i] = pred + band
    // update state
    const prevLevel = level
    level = alpha * series[i] + (1 - alpha) * (level + trend)
    trend = beta * (level - prevLevel) + (1 - beta) * trend
  }
  return { predicted, lower, upper }
}

export interface FeatureVector {
  playsDeviation: number // |observed - forecast| normalized externally
  buffer_ms: number
  latency_ms: number
  errors: number
  adBeaconMiss: number // 1 - adBeaconRate
  lag: number
}

export interface FeatureStats {
  mean: number
  std: number
}

/** Build robust baseline stats (mean/std) for each feature column. */
export function buildFeatureStats(
  rows: Record<keyof FeatureVector, number[]>,
): Record<keyof FeatureVector, FeatureStats> {
  const keys = Object.keys(rows) as (keyof FeatureVector)[]
  const out = {} as Record<keyof FeatureVector, FeatureStats>
  for (const k of keys) {
    const col = rows[k]
    const mu = mean(col)
    out[k] = { mean: mu, std: Math.max(std(col, mu), 1e-6) }
  }
  return out
}

export interface MultivariateScore {
  score: number // 0..1
  contributions: { feature: string; contribution: number }[]
}

const FEATURE_LABELS: Record<keyof FeatureVector, string> = {
  playsDeviation: 'plays_deviation',
  buffer_ms: 'buffer_ms',
  latency_ms: 'latency_ms',
  errors: 'error_count',
  adBeaconMiss: 'ad_beacon_miss',
  lag: 'ingest_lag',
}

/**
 * IsolationForest-style multivariate anomaly score.
 * Robust per-feature z-scores are squashed and aggregated; the squashed
 * magnitudes double as feature contributions (attribution). Returns a
 * bounded 0..1 score comparable to an isolation-forest anomaly score.
 */
export function multivariateScore(
  vec: FeatureVector,
  stats: Record<keyof FeatureVector, FeatureStats>,
): MultivariateScore {
  const keys = Object.keys(vec) as (keyof FeatureVector)[]
  const squashed: { feature: string; raw: number }[] = []
  let agg = 0
  for (const k of keys) {
    const s = stats[k]
    const zRaw = (vec[k] - s.mean) / s.std
    const z = Math.max(0, zRaw) // only positive deviations are anomalous here
    const contrib = 1 - Math.exp(-z / 2.2) // 0..1 saturating
    squashed.push({ feature: FEATURE_LABELS[k], raw: contrib })
    agg += contrib * contrib
  }
  // RMS aggregation -> bounded score
  const score = Math.min(1, Math.sqrt(agg / keys.length) * 1.35)
  const total = squashed.reduce((a, b) => a + b.raw, 0) || 1
  const contributions = squashed
    .map((s) => ({ feature: s.feature, contribution: s.raw / total }))
    .sort((a, b) => b.contribution - a.contribution)
  return { score, contributions }
}

export function severityFromScore(
  score: number,
): 'critical' | 'high' | 'medium' | 'low' {
  if (score >= 0.8) return 'critical'
  if (score >= 0.6) return 'high'
  if (score >= 0.4) return 'medium'
  return 'low'
}
