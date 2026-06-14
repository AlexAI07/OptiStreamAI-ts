// Capture documentation screenshots of every OptiStreamAI page + key workflow
// states. Navigation is in-page React state (no URL routes), so we click the
// real nav tabs. Uses system Chrome via Playwright's channel="chrome" so no
// browser download is required.
//
// Prereq: app running (npm run preview), and `npm install -D playwright`.
// Run: node scripts/capture-screenshots.js   (or: npm run screenshots)

import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BASE = process.env.BASE_URL || 'http://localhost:5173'
const OUT = join(ROOT, 'docs', 'screenshots')

const HEADINGS = {
  Dashboard: 'Data Quality Health',
  Ingestion: 'Ingestion Monitoring',
  'Anomaly Detection': 'Anomaly Detection Console',
  Incidents: 'Incident Correlation Center',
  Feedback: 'Feedback Loop',
}

const results = []

function launch() {
  const tries = [
    { channel: 'chrome' },
    { executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
    {},
  ]
  return (async () => {
    let lastErr
    for (const opt of tries) {
      try {
        return await chromium.launch({ headless: true, args: ['--no-sandbox'], ...opt })
      } catch (e) {
        lastErr = e
        console.log('  launch fallback:', e.message)
      }
    }
    throw lastErr
  })()
}

async function settle(page) {
  // charts (recharts) render synchronously; tolerate pages without charts
  await page.waitForSelector('.recharts-surface', { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(1500)
}

async function navTo(page, label) {
  await page.locator('.nav-link', { hasText: label }).first().click()
  const heading = HEADINGS[label]
  await page.waitForFunction(
    (h) => {
      const el = document.querySelector('.page-head h1')
      return !!el && el.textContent.trim().startsWith(h)
    },
    heading,
    { timeout: 20000 },
  )
  await settle(page)
}

async function shot(page, sub, name, viewport, desc) {
  const path = join(OUT, sub, name)
  mkdirSync(dirname(path), { recursive: true })
  await page.screenshot({ path, fullPage: true })
  results.push({ file: `${sub}/${name}`, viewport, desc })
  console.log('  OK', `${sub}/${name}`)
}

async function captureDesktop(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 2,
  })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!document.querySelector('.page-head h1'),
    null, { timeout: 20000 })
  await settle(page)

  // Dashboard (default)
  await navTo(page, 'Dashboard')
  await shot(page, 'desktop', '01-dashboard.png', '1600x900', 'Dashboard, default filters')

  // Dashboard after a filter change (Platform = CTV)
  const platform = page.locator('.filter-group', {
    has: page.locator('label', { hasText: 'Platform' }),
  }).locator('select')
  await platform.selectOption('CTV')
  await settle(page)
  await shot(page, 'desktop', '02-dashboard-filtered.png', '1600x900',
    'Dashboard filtered to Platform = CTV')
  await platform.selectOption('all') // reset global filter
  await settle(page)

  // Ingestion
  await navTo(page, 'Ingestion')
  await shot(page, 'desktop', '03-ingestion.png', '1600x900',
    'Ingestion monitoring: stream health table + live log')

  // Anomaly Detection overview
  await navTo(page, 'Anomaly Detection')
  await shot(page, 'desktop', '04-anomaly-detection-overview.png', '1600x900',
    'Anomaly Detection: score chart + anomaly table + detail panel')

  // Anomaly Detection with a selected anomaly
  await page.locator('tr.clickable').nth(2).click().catch(() => {})
  await settle(page)
  await shot(page, 'desktop', '05-anomaly-detection-selected-anomaly.png', '1600x900',
    'Anomaly Detection with a selected anomaly (root-cause + feature contributions)')

  // Anomaly Detection ARIMA forecast tab
  await page.locator('.tab', { hasText: 'ARIMA Forecast' }).click().catch(() => {})
  await page.waitForTimeout(1500)
  await shot(page, 'desktop', '06-anomaly-detection-forecast-tab.png', '1600x900',
    'Anomaly Detection: ARIMA forecast vs observed with confidence band')

  // Incidents
  await navTo(page, 'Incidents')
  await shot(page, 'desktop', '07-incidents.png', '1600x900',
    'Incident Correlation: correlation map + incidents table + root cause')

  // Incidents with a selected incident
  await page.locator('tr.clickable').nth(1).click().catch(() => {})
  await settle(page)
  await shot(page, 'desktop', '08-incidents-selected.png', '1600x900',
    'Incident selected: root-cause / remediation panel + correlated events')

  // Feedback
  await navTo(page, 'Feedback')
  await shot(page, 'desktop', '09-feedback.png', '1600x900',
    'Feedback loop: feedback table + lifecycle timeline')

  // Feedback action: schedule retrain
  await page.locator('tr.clickable').nth(0).click().catch(() => {})
  await settle(page)
  await page.locator('button', { hasText: 'Schedule retrain' }).click().catch(() => {})
  await page.waitForTimeout(1200)
  await shot(page, 'desktop', '10-feedback-retrain-scheduled.png', '1600x900',
    'Feedback item after Schedule retrain (status -> awaiting retrain)')

  await ctx.close()
}

async function captureMobile(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  const page = await ctx.newPage()
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => !!document.querySelector('.page-head h1'),
    null, { timeout: 20000 })
  await settle(page)

  const pages = [
    ['Dashboard', '01-dashboard-mobile.png'],
    ['Ingestion', '02-ingestion-mobile.png'],
    ['Anomaly Detection', '03-anomaly-detection-mobile.png'],
    ['Incidents', '04-incidents-mobile.png'],
    ['Feedback', '05-feedback-mobile.png'],
  ]
  for (const [label, name] of pages) {
    try {
      await navTo(page, label)
      await shot(page, 'mobile', name, '390x844', `${label} (mobile viewport)`)
    } catch (e) {
      console.log('  FAIL mobile', label, e.message)
    }
  }
  await ctx.close()
}

const browser = await launch()
try {
  await captureDesktop(browser)
  await captureMobile(browser)
} finally {
  await browser.close()
}

console.log('\nCaptured', results.length, 'screenshots into docs/screenshots/')
for (const r of results) console.log(' -', r.file, `(${r.viewport})`, '-', r.desc)
