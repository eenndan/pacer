// Step 1's budget (WEB-PLAN §1, WEB-21): "interactive < 1 s cold, < 300 ms warm", measured in
// the installed Chrome against `vite preview` of the built site.
//
//   cold  a fresh profile (a new browser context): nothing cached, no service worker
//   warm  the second load in that profile, the service worker active and its precache full
//
// each at 1× and at 4× CPU throttling (CDP Emulation.setCPUThrottlingRate). Per load it reports
// the time to interactive (the `pacer:interactive` mark: the entry module evaluated and the
// drop handler attached — DOMContentLoaded comes before it for a module script), FCP, and the
// bytes transferred over the network up to interactive (navigation + resources; 0 for what the
// service worker served).
// Then the OFFLINE check: after the first visit, setOffline(true), reload, and the drop screen
// must come back and — given recordings, as for journey.mjs — a scan must still reach the lap table.
//
//   npm run build && node scripts/startup.mjs [--runs N] [FILE.MP4 ...]
//
// Prints a table of medians; exits 1 if cold ≥ 1000 ms or warm ≥ 300 ms at 1×, or offline fails.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium } from 'playwright'
import { guardWaits } from './wait-guard.mjs'

const args = process.argv.slice(2)
let runs = 5
const files = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--runs') runs = Number(args[++i])
  else files.push(args[i])
}

const freePort = () =>
  new Promise((res, rej) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
    s.on('error', rej)
  })

const port = await freePort()
const origin = `http://127.0.0.1:${port}`
const web = new URL('..', import.meta.url).pathname
const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: web,
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})

/** One load of the page: navigation-relative ms for interactive and FCP, network bytes. */
async function load(page) {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await page.waitForFunction(() => performance.getEntriesByName('pacer:interactive').length > 0)
  // FCP is reported a little after the paint.
  await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0, null, { timeout: 5000 }).catch(() => {})
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const interactive = performance.getEntriesByName('pacer:interactive')[0].startTime
    // What the drop screen needed: the idle prefetch that follows is not part of step 1.
    const res = performance.getEntriesByType('resource').filter((r) => r.startTime < interactive)
    return {
      interactive,
      dcl: nav.domContentLoadedEventEnd,
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
      bytes: nav.transferSize + res.reduce((s, r) => s + (r.transferSize || 0), 0),
      controlled: !!navigator.serviceWorker?.controller,
    }
  })
}

/** Waits until the service worker controls the page and its precache holds every file. */
async function swReady(page) {
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 })
  // The late entry (the export worker) is put after the essentials: wait for the whole list.
  // An async predicate is a promise, which waitForFunction takes for a yes (WEB-158): asked again here until it is one.
  const kept = async () => {
    const keys = await caches.keys()
    const c = keys.find((k) => k.startsWith('pacer-'))
    if (!c) return false
    const src = await (await fetch('./sw.js', { cache: 'no-store' })).text()
    const n = JSON.parse(src.match(/const MANIFEST = (\[.*\])/)[1]).length
    return (await (await caches.open(c)).keys()).length >= n
  }
  for (const end = Date.now() + 20000; !(await page.evaluate(kept)); await new Promise((ok) => setTimeout(ok, 100))) if (Date.now() > end) throw new Error('the service worker did not keep every file')
}

async function throttled(context, page, rate) {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const samples = { '1': { cold: [], warm: [] }, '4': { cold: [], warm: [] } }
let code = 0
const offline = {}
try {
  for (const rate of [1, 4]) {
    for (let i = 0; i < runs; i++) {
      const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
      const p1 = guardWaits(await context.newPage())
      await throttled(context, p1, rate)
      samples[rate].cold.push(await load(p1))
      await swReady(p1)
      await p1.close()
      // The second visit: a new tab in the same profile, as a user coming back.
      const p2 = await context.newPage()
      await throttled(context, p2, rate)
      const w = await load(p2)
      if (!w.controlled) throw new Error('warm load not served by the service worker')
      samples[rate].warm.push(w)
      await context.close()
    }
  }

  // ---- offline --------------------------------------------------------------------------
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  const page = guardWaits(await context.newPage())
  let errors = 0
  page.on('pageerror', (e) => { errors++; console.error('page error:', e.message) })
  await page.goto(`${origin}/?perf`)
  await swReady(page)
  await context.setOffline(true)
  // A request that leaves the browser while offline is a file the precache missed.
  const missed = []
  page.on('requestfailed', (r) => r.url().startsWith('blob:') || missed.push(r.url()))
  await page.reload()
  await page.waitForSelector('#choose', { state: 'visible', timeout: 5000 })
  offline.page = await page.evaluate(() => ({
    isolated: crossOriginIsolated,
    controlled: !!navigator.serviceWorker.controller,
  }))
  if (files.length) {
    await page.setInputFiles('#file', files)
    const outcome = await Promise.race([
      page.waitForSelector('section.laps tbody tr', { timeout: 30000 }).then(() => 'laps'),
      page.waitForSelector('.error', { timeout: 30000 }).then(() => 'error'),
    ])
    await page.waitForFunction(() => window.__pacerPerf()['scan-done'] !== undefined || !!document.querySelector('.error'), null, { timeout: 5000 })
    offline.scan = outcome === 'laps'
      ? `${await page.$$eval('section.laps tbody tr', (r) => r.length)} laps, scan-done ${Math.round((await page.evaluate(() => window.__pacerPerf()))['scan-done'])} ms`
      : `error: ${await page.textContent('.error')}`
    offline.ok = outcome === 'laps'
    // The video plays from the dropped file (a blob: URL the service worker never sees).
    offline.video = await page
      .waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
      .then(() => 'first frame shown')
      .catch(() => 'no first frame')
    offline.ok &&= offline.video === 'first frame shown'
  } else {
    offline.scan = 'not run (no recording given)'
    offline.ok = true
  }
  offline.missed = missed
  offline.ok &&= offline.page.isolated && offline.page.controlled && !missed.length && !errors
  await context.close()
} catch (e) {
  console.error(e)
  code = 1
} finally {
  await browser.close()
  server.kill()
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[(s.length - 1) >> 1] : NaN
}
const ms = (v) => (Number.isFinite(v) ? `${v.toFixed(0)} ms` : '—')
console.log(`\nstartup, median of ${runs} (Chrome, vite preview, ${origin})`)
console.log('load   CPU   interactive   DCL        FCP        transferred to interactive')
for (const rate of ['1', '4']) {
  for (const kind of ['cold', 'warm']) {
    const s = samples[rate][kind]
    if (!s.length) continue
    const m = (k) => median(s.map((x) => x[k]))
    console.log(
      `${kind.padEnd(7)}${(rate + '×').padEnd(6)}${ms(m('interactive')).padEnd(14)}${ms(m('dcl')).padEnd(11)}${ms(m('fcp')).padEnd(11)}${(m('bytes') / 1024).toFixed(1)} KB`,
    )
  }
}
if (offline.page) {
  console.log(`offline: drop screen back (crossOriginIsolated=${offline.page.isolated}, controlled=${offline.page.controlled}); ` +
    `scan: ${offline.scan}${offline.video ? `; video: ${offline.video}` : ''}; requests missed: ${offline.missed.length ? offline.missed.join(', ') : 'none'}`)
}
const cold = median(samples['1'].cold.map((x) => x.interactive))
const warm = median(samples['1'].warm.map((x) => x.interactive))
if (!(cold < 1000)) (console.error(`cold interactive ${ms(cold)} at 1× (budget 1000 ms)`), (code = 1))
if (!(warm < 300)) (console.error(`warm interactive ${ms(warm)} at 1× (budget 300 ms)`), (code = 1))
if (!offline.ok) (console.error('offline check failed'), (code = 1))
process.exit(code)
