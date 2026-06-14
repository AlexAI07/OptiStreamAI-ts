// Runtime smoke test for the data/service layer (not shipped in the app).
import { generateInitialData } from '../src/data/generators'
import { correlateIncidents } from '../src/services/correlation'
import { buildFeedback } from '../src/services/feedback'
import type { Anomaly } from '../src/types'

let failures = 0
function check(name: string, cond: boolean) {
  if (!cond) {
    failures++
    console.log('  FAIL:', name)
  }
}
function finite(n: number) {
  return Number.isFinite(n)
}

const now = Date.now()
const data = generateInitialData(now)

const streamIds = Object.keys(data.series)
check('5 streams generated', streamIds.length === 5)

let badPoints = 0
let qOut = 0
let aOut = 0
for (const id of streamIds) {
  const pts = data.series[id]
  check(`series ${id} has 180 points`, pts.length === 180)
  for (const p of pts) {
    const nums = [
      p.plays, p.validEvents, p.rejectedEvents, p.buffer_ms, p.latency_ms,
      p.errors, p.throughput, p.lag, p.qualityScore, p.forecast, p.lower,
      p.upper, p.anomalyScore, p.adBeaconRate,
    ]
    if (!nums.every(finite)) badPoints++
    if (p.qualityScore < 38 || p.qualityScore > 100) qOut++
    if (p.anomalyScore < 0 || p.anomalyScore > 1) aOut++
  }
}
check('no NaN/Inf in any series point', badPoints === 0)
check('qualityScore within [38,100]', qOut === 0)
check('anomalyScore within [0,1]', aOut === 0)

check('anomalies detected (>0)', data.anomalies.length > 0)
check(
  'every anomaly has finite score & contributions',
  data.anomalies.every(
    (a) => finite(a.score) && a.featureContributions.length > 0,
  ),
)
check('issues produced (>0)', data.issues.length > 0)
check(
  'validation rejected malformed events (>0)',
  (data.rawValidation as { rejected: number }).rejected > 0,
)
check(
  'validation covered multiple rule types',
  new Set(
    data.issues.filter((i) => i.source === 'validation').map((i) => i.issueType),
  ).size >= 3,
)

const { incidents, anomalyToIncident } = correlateIncidents(data.anomalies, now)
check('incidents correlated (>0)', incidents.length > 0)
check(
  'every incident has layers + anomalies',
  incidents.every((i) => i.layers.length > 0 && i.anomalyIds.length > 0),
)
check(
  'every anomaly mapped to an incident',
  data.anomalies.every((a) => !!anomalyToIncident[a.id]),
)

const byId = new Map<string, Anomaly>(data.anomalies.map((a) => [a.id, a]))
const feedback = buildFeedback(incidents, byId)
check('feedback item per incident', feedback.length === incidents.length)
check(
  'feedback timelines populated',
  feedback.every((f) => f.timeline.length === 5),
)

console.log('\n==== OptiStreamAI smoke test ====')
console.log('streams           :', streamIds.length)
console.log('series points/each:', data.series[streamIds[0]].length)
console.log('anomalies         :', data.anomalies.length)
console.log('  by severity     :', countBy(data.anomalies.map((a) => a.severity)))
console.log('  by model        :', countBy(data.anomalies.map((a) => a.model)))
console.log('  by type         :', countBy(data.anomalies.map((a) => a.type)))
console.log('issues            :', data.issues.length, '(',
  countBy(data.issues.map((i) => i.source)), ')')
console.log('raw events checked:', (data.rawValidation as { total: number }).total,
  '/ rejected:', (data.rawValidation as { rejected: number }).rejected)
console.log('incidents         :', incidents.length)
console.log('feedback items    :', feedback.length)
console.log('=================================')
console.log(failures === 0 ? '\nALL CHECKS PASSED ✓' : `\n${failures} CHECK(S) FAILED ✗`)
process.exit(failures === 0 ? 0 : 1)

function countBy(xs: string[]): Record<string, number> {
  const o: Record<string, number> = {}
  for (const x of xs) o[x] = (o[x] ?? 0) + 1
  return o
}
