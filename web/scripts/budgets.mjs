// The journey's budgets as a gate (WEB-24, WEB-PLAN §1 and §3.8). Builds the site, serves it with
// `vite preview`, writes the synthetic recordings into a `mktemp -d` directory (deleted at the end),
// then drives the installed Chrome through the journey on each, reading perf.ts's marks:
//
//   2-chapter   make_journey_gopro.py --chapters 2: real 1080p video → ack, first-lap, scan-done,
//               play → first-frame, export (× real time)
//   3-chapter   make_journey_gopro.py --chapters 3 → ack, first-lap, scan-done, play → first-frame
//   4 GB        make_big_gopro.py: ONE 4.2 GB chapter (sparse), ~26 min of GPMF → ack, first-lap,
//               scan-done (its picture is holes: no playback is measured on it)
//   small       synth_gopro's placeholder-video recording, through OPFS handles → reopen → lap table
//   feed        no recording (WEB-114): Home → first card painted; then, on a feed of 500 sample laps
//               (`?social-scale=500`), a scroll to its end, a tap on a card, and Back
//
// and the drop screen's time to interactive before each 2-chapter run. Every combination of
// cold (a fresh profile) / warm (the second visit, the service worker active) × 1× / 4× CPU
// (CDP Emulation.setCPUThrottlingRate), `--runs` times (5). It judges the MEDIAN against
// budgets.json and prints the max; the table goes to stdout, dist-report/budgets.{json,md} and
// $GITHUB_STEP_SUMMARY. Exits 1 on any ENFORCED budget broken (which are: budgets.json's comment).
//
//   npm run budgets [-- --runs N] [--only 2ch,3ch,4gb,small,feed] [--no-build]
//   PACER_PYTHON=<python with numpy>  (default python3)   PACER_BUDGETS=strict (enforce all)
//
// The 4× throttle slows the page's main thread only; the dedicated workers (scan, proxy, export)
// run at full speed, and CDP refuses to throttle a worker target. The table says so, and adds an
// upper bound for scan-done with the worker slowed too: 4 × its 1× median (report-only).

import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { guardWaits } from './wait-guard.mjs'

const web = new URL('..', import.meta.url).pathname
const root = join(web, '..')
const B = JSON.parse(readFileSync(join(web, 'budgets.json'), 'utf8')).journey
const args = process.argv.slice(2)
let runs = 5
let only = null
let build = true
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--runs') runs = Number(args[++i])
  else if (args[i] === '--only') only = args[++i].split(',')
  else if (args[i] === '--no-build') build = false
}
const strict = process.env.PACER_BUDGETS === 'strict' || !process.env.CI
const python = process.env.PACER_PYTHON || 'python3'
const t00 = Date.now()
const log = (s) => console.log(`[${((Date.now() - t00) / 1000).toFixed(0).padStart(4)} s] ${s}`)

if (build) execFileSync('npm', ['run', 'build'], { cwd: web, stdio: ['ignore', 'ignore', 'inherit'] })

// ---- the recordings ---------------------------------------------------------------------------
const tmp = mkdtempSync(join(tmpdir(), 'pacer-budgets-'))
const freeGB = () => {
  const s = statfsSync(tmpdir())
  return ((s.bavail * s.bsize) / 1e9).toFixed(1)
}
let cleaned = false
const cleanup = () => {
  if (cleaned) return
  cleaned = true
  rmSync(tmp, { recursive: true, force: true })
  log(`removed ${tmp} (${freeGB()} GB free)`)
}
process.on('SIGINT', () => (cleanup(), process.exit(130)))
process.on('SIGTERM', () => (cleanup(), process.exit(143)))

const py = (script, ...a) =>
  execFileSync(python, [join(web, 'scripts', script), ...a], { cwd: root, encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
const lines = (s) => s.split('\n').filter((l) => l.endsWith('.MP4'))
const recs = {}
const want = (k) => !only || only.includes(k)
log(`generating recordings in ${tmp} (${freeGB()} GB free)`)
try {
  if (want('2ch')) recs['2ch'] = { label: '2-chapter', files: lines(py('make_journey_gopro.py', join(tmp, '2ch'), '--chapters', '2')) }
  if (want('3ch')) recs['3ch'] = { label: '3-chapter', files: lines(py('make_journey_gopro.py', join(tmp, '3ch'), '--chapters', '3')) }
  if (want('4gb')) {
    const t = Date.now()
    const meta = JSON.parse(py('make_big_gopro.py', join(tmp, '4gb')).trim().split('\n').at(-1))
    recs['4gb'] = { label: '4 GB chapter', files: [meta.path] }
    log(`4 GB chapter: ${(meta.bytes / 1e9).toFixed(2)} GB apparent, ${(meta.disk_bytes / 1e6).toFixed(0)} MB on disk, ` +
      `${meta.minutes} min of GPMF (${meta.payloads} payloads), written in ${((Date.now() - t) / 1000).toFixed(1)} s`)
  }
  if (want('small')) {
    execFileSync(python, ['-m', 'studio.dev.synth_gopro', '--out', join(tmp, 'small'), '--laps', '6', '--chapters', '2'], { cwd: root, stdio: 'ignore' })
    recs.small = { label: 'small (reopen)', files: ['GX019001.MP4', 'GX029001.MP4'].map((f) => join(tmp, 'small', f)) }
  }
} catch (e) {
  cleanup()
  throw e
}
log(`recordings ready (${freeGB()} GB free)`)

// ---- the server and the browser ---------------------------------------------------------------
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
const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const chrome = browser.version()

const perf = (page) => page.evaluate(() => window.__pacerPerf())
const waitPerf = (page, fn, arg, timeout = 60000) => page.waitForFunction(fn, arg, { timeout, polling: 16 })

async function kept(page, fn) {
  for (const end = Date.now() + 20000; !(await page.evaluate(fn)); await new Promise((ok) => setTimeout(ok, 100))) if (Date.now() > end) throw new Error('the service worker did not keep every file')
}

/** A context (fresh profile), warmed by a first visit when `warm`, and a page at `rate`. */
async function open(warm, rate, query = '?perf', init = null) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await context.addInitScript(() => {
    // The save picker stubbed as journey.mjs does: an OPFS file stands in for the user's pick.
    window.showSaveFilePicker = async (o) => (await navigator.storage.getDirectory()).getFileHandle(o?.suggestedName ?? 'export.mp4', { create: true })
  })
  if (warm) {
    const p0 = guardWaits(await context.newPage())
    await p0.goto(`${origin}/`)
    await p0.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 20000 })
    // An async predicate is a promise, which waitForFunction takes for a yes (WEB-158): asked again here until it is one.
    await kept(p0, async () => {
      const c = (await caches.keys()).find((k) => k.startsWith('pacer-'))
      if (!c) return false
      const src = await (await fetch('./sw.js', { cache: 'no-store' })).text()
      return (await (await caches.open(c)).keys()).length >= JSON.parse(src.match(/const MANIFEST = (\[.*\])/)[1]).length
    })
    await p0.close()
  }
  const page = guardWaits(await context.newPage())
  page.on('pageerror', (e) => console.error(`  page error: ${e.message}`))
  if (init) await page.addInitScript(init)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  await page.goto(`${origin}/${query}`)
  await page.waitForFunction(() => performance.getEntriesByName('pacer:interactive').length > 0)
  const interactive = await page.evaluate(() => performance.getEntriesByName('pacer:interactive')[0].startTime)
  // The idle prefetch runs while a user reads the drop screen, as in journey.mjs.
  await page.waitForTimeout(500)
  return { context, page, cdp, interactive }
}

async function scan(page, files) {
  await page.setInputFiles('#file', files)
  await waitPerf(page, () => window.__pacerPerf()['scan-done'] !== undefined || !!document.querySelector('.error'))
  const err = await page.$('.error')
  if (err) throw new Error(`scan failed: ${await err.textContent()}`)
  return perf(page)
}

async function playLap(page) {
  // Scan end shows the fastest lap's first frame; then a click on another lap plays it.
  await waitPerf(page, () => window.__pacerPerf()['first-frame'] !== undefined, null, 20000)
  const i = await page.$$eval('section.laps tbody tr', (trs) => trs.findIndex((tr) => !tr.classList.contains('fastest') && !tr.classList.contains('invalid')))
  await (await page.$$('section.laps tbody tr'))[Math.max(0, i)].click()
  await waitPerf(page, () => {
    const p = window.__pacerPerf()
    return p.play !== undefined && p['first-frame'] !== undefined && p['first-frame'] > p.play
  }, null, 20000)
  const p = await perf(page)
  await page.keyboard.press('Space')
  return p['first-frame'] - p.play
}

async function exportLap(page) {
  await page.click('text=Export fastest lap')
  await waitPerf(page, () => window.__pacerPerf()['export-done'] !== undefined || !!document.querySelector('[data-export=error]'), null, 300000)
  if (await page.$('[data-export=error]')) throw new Error('export failed')
  const p = await perf(page)
  const lapS = await page.evaluate(() => {
    const m = (document.querySelector('.strip .stat .stat-value')?.textContent ?? '').match(/(?:(\d+):)?(\d+(?:\.\d+)?)/)
    return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : NaN
  })
  return lapS / ((p['export-done'] - p['export-start']) / 1000)
}

async function reopen(page, files) {
  // As journey.mjs --reopen: copy into OPFS, open through the handles, reload, click Recent.
  await page.evaluate(() => {
    const i = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: '__opfs', hidden: true })
    document.body.append(i)
  })
  await page.setInputFiles('#__opfs', files)
  const names = await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    const out = []
    for (const f of document.getElementById('__opfs').files) {
      await f.stream().pipeTo(await (await dir.getFileHandle(f.name, { create: true })).createWritable())
      out.push(f.name)
    }
    return out
  })
  await page.evaluate((n) => void window.__pacerOpenOpfs(n), names)
  await waitPerf(page, () => window.__pacerPerf()['scan-done'] !== undefined)
  // The Recent record and its cached Session are written a frame after the view shows.
  await page.waitForTimeout(500)
  await page.reload()
  await page.waitForSelector('#recent .recent-open', { timeout: 10000 })
  await page.click('#recent .recent-open')
  await waitPerf(page, () => window.__pacerPerf().reopen !== undefined && window.__pacerPerf()['first-lap'] !== undefined, null, 10000)
  return (await perf(page))['first-lap']
}

// ---- the feed (WEB-114) ------------------------------------------------------------------------
const FEED_N = 500
/** In the page, before anything of it runs: `painted(f)` calls back once the frame being made is on screen; the first
 *  card's paint, every task over 50 ms, every gap between frames while `__gaps` is an array. */
const watchFeed = () => {
  window.__painted = (f) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => f(performance.now()); c.port2.postMessage(0) })
  window.__long = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(e.duration) }).observe({ type: 'longtask', buffered: true })
  const see = new MutationObserver(() => {
    if (!document.querySelector('.soc-feed .soc-card canvas')) return
    see.disconnect()
    window.__painted((t) => { window.__card = t })
  })
  see.observe(document, { subtree: true, childList: true })
  let last = 0
  const frame = (t) => { if (window.__gaps && last) window.__gaps.push(t - last); last = window.__gaps ? t : 0; requestAnimationFrame(frame) }
  requestAnimationFrame(frame)
}
const firstCard = async (page) => { await page.waitForFunction(() => window.__card, null, { timeout: 20000 }); return page.evaluate(() => window.__card) }

/** To the last of the 500 at ~10 000 px/s: the longest task and the longest wait for a frame. By the wheel's gesture,
 *  not a finger's (WEB-116): off the Mac Chrome hands DevTools' touches past its gesture recognizer
 *  (synthetic_gesture_target_aura.cc, kFromDebugger), so on Linux the page got them and never scrolled. */
async function scrollFeed(page, cdp) {
  await firstCard(page)
  await page.waitForTimeout(500)
  await page.evaluate(() => { window.__long.length = 0; window.__gaps = []; window.__ids = new Set(); const look = () => { for (const a of document.querySelectorAll('.soc-card .soc-thumb')) window.__ids.add(a.hash); if (window.__gaps) requestAnimationFrame(look) }; look() })
  for (let i = 0; i < 80; i++) {
    await cdp.send('Input.synthesizeScrollGesture', { x: 500, y: 600, yDistance: -12000, speed: 10000, gestureSourceType: 'mouse' })
    if (!await page.evaluate(() => scrollY)) throw new Error('the gesture did not scroll the page')
    if (await page.evaluate(() => !document.querySelector('.soc-more button') && scrollY + innerHeight > document.documentElement.scrollHeight - 4)) break
  }
  const r = await page.evaluate(() => { const g = window.__gaps; window.__gaps = null; return { long: Math.max(0, ...window.__long), n: window.__long.length, gap: Math.max(...g), late: g.filter((x) => x > 25).length, frames: g.length, ids: window.__ids.size, dom: document.getElementsByTagName('*').length } })
  if (r.ids < FEED_N) throw new Error(`the scroll showed ${r.ids} of ${FEED_N} cards`)
  log(`  feed scroll: ${r.n} long tasks (longest ${r.long.toFixed(0)} ms), ${r.late} of ${r.frames} frames late (longest gap ${r.gap.toFixed(0)} ms), ${r.dom} elements at the end`)
  return r
}

const cardsInSight = () => [...document.querySelectorAll('.soc-card')].map((c) => [c.querySelector('.soc-thumb').hash, Math.round(c.getBoundingClientRect().top)]).filter(([, y]) => y > -300 && y < innerHeight).join(' ')
/** From the middle of it: a tap on a card until the lap's page is drawn and painted, then Back until the same cards are
 *  painted at the same places. A skeleton on the way, or another card, is a failure. */
async function openAndBack(page) {
  const late = (what) => async () => { throw new Error(`${what} was not there in 10 s: ${await page.evaluate(() => `${location.hash || '#'}, scrolled ${scrollY} of ${document.documentElement.scrollHeight}, ${document.querySelectorAll('.soc-card').length} cards`)}`) }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2))
  await page.waitForTimeout(700)
  const was = await page.evaluate(cardsInSight), y = await page.evaluate(() => scrollY)
  const box = await page.evaluate(() => { const r = [...document.querySelectorAll('.soc-card .soc-thumb')].map((a) => a.getBoundingClientRect()).find((b) => b.top > 60 && b.bottom < innerHeight); return [r.x + r.width / 3, r.y + r.height / 3] })
  await page.evaluate(() => {
    window.__open = null
    addEventListener('click', (e) => {
      const look = () => (document.querySelector('.soc-lap .soc-chart canvas') && document.querySelector('.soc-lap-map canvas') ? window.__painted((t) => { window.__open = t - e.timeStamp }) : requestAnimationFrame(look))
      look()
    }, { capture: true, once: true })
  })
  await page.mouse.click(...box)
  await page.waitForFunction(() => window.__open, null, { timeout: 10000 }).catch(late('the lap page'))
  await page.waitForTimeout(500)
  await page.evaluate(([y, cards]) => {
    window.__back = null
    const see = new MutationObserver(() => { if (document.querySelector('.soc-feed .soc-skel, .soc-rail .soc-skel')) window.__flash = true })
    see.observe(document.getElementById('social'), { subtree: true, childList: true })
    const t0 = performance.now(), inSight = new Function(`return (${cards})()`)
    const look = () => (Math.abs(scrollY - y) < 2 && document.querySelector('.soc-card') ? window.__painted((t) => { window.__back = { ms: t - t0, cards: inSight(), flash: !!window.__flash } }) : requestAnimationFrame(look))
    history.back()
    look()
  }, [y, String(cardsInSight)])
  await page.waitForFunction(() => window.__back, null, { timeout: 10000 }).catch(late('Back'))
  const back = await page.evaluate(() => window.__back)
  if (back.cards !== was || back.flash) console.error(`  Back in ${back.ms.toFixed(0)} ms: ${back.flash ? 'a skeleton was shown' : `other cards: ${back.cards} for ${was}`}`)
  return { open: await page.evaluate(() => window.__open), back: back.cards === was && !back.flash ? back.ms : NaN }
}

async function feedRun(kind, rate) {
  const { context, page } = await open(kind === 'warm', rate, '?perf', watchFeed)
  try {
    add(`feed-first-${kind}`, 'sample laps', kind, rate, await firstCard(page))
  } finally {
    await context.close()
  }
  if (kind === 'cold') return
  const o = await open(true, rate, `?perf&social-scale=${FEED_N}`, watchFeed), label = `${FEED_N} laps`
  try {
    const s = await scrollFeed(o.page, o.cdp)
    add('feed-long', label, kind, rate, s.long)
    add('feed-gap', label, kind, rate, s.gap)
    const p = await openAndBack(o.page)
    add('feed-open', label, kind, rate, p.open)
    add('feed-back', label, kind, rate, p.back)
  } finally {
    await o.context.close()
  }
}

// ---- the runs ---------------------------------------------------------------------------------
const samples = new Map() // key step|rec|kind|rate → numbers (NaN for a failed run)
const add = (step, rec, kind, rate, v) => {
  const k = [step, rec, kind, rate].join('|')
  if (!samples.has(k)) samples.set(k, [])
  samples.get(k).push(v)
}
let code = 0
const others = [] // WEB-42: report-only passes in other browsers
try {
  for (const rate of [1, 4]) {
    for (const kind of ['cold', 'warm']) {
      for (let r = 0; r < runs; r++) {
        for (const [key, rec] of Object.entries(recs)) {
          const { context, page, interactive } = await open(kind === 'warm', rate)
          try {
            if (key === '2ch' || (!recs['2ch'] && key === Object.keys(recs)[0])) add(`interactive-${kind}`, 'drop screen', kind, rate, interactive)
            if (key === 'small') {
              add('reopen', rec.label, kind, rate, await reopen(page, rec.files))
            } else {
              const p = await scan(page, rec.files)
              for (const s of ['ack', 'first-lap', 'scan-done']) add(s, rec.label, kind, rate, p[s])
              if (key !== '4gb') add('first-frame', rec.label, kind, rate, await playLap(page))
              if (key === '2ch') add('export', rec.label, kind, rate, await exportLap(page))
            }
          } catch (e) {
            console.error(`  ${rec.label} ${kind} ${rate}× run ${r + 1}: ${e.message.split('\n')[0]}`)
            add(key === 'small' ? 'reopen' : 'scan-done', rec.label, kind, rate, NaN)
          } finally {
            await context.close()
          }
        }
        if (want('feed')) {
          await feedRun(kind, rate).catch((e) => {
            console.error(`  feed ${kind} ${rate}× run ${r + 1}: ${e.message.split('\n')[0]}`)
            // Each step that did not come to be measured has failed, under its own budget: CI only reports the scroll's (WEB-177).
            for (const [step, rec] of [[`feed-first-${kind}`, 'sample laps'], ...(kind === 'warm' ? ['feed-long', 'feed-gap', 'feed-open', 'feed-back'].map((s) => [s, `${FEED_N} laps`]) : [])]) {
              if ((samples.get([step, rec, kind, rate].join('|'))?.length ?? 0) <= r) add(step, rec, kind, rate, NaN)
            }
          })
        }
        log(`${kind} ${rate}× run ${r + 1}/${runs} done`)
      }
    }
  }
  // WEB-42: the default journey in Playwright's WebKit and Firefox — drop → laps → lap click →
  // first frame, no export — as REPORT-ONLY rows: neither is the browser a user runs (Safari,
  // Firefox proper), so their numbers inform and never gate. One journey.mjs run each, 10 clicks.
  if (recs['2ch']) {
    for (const name of ['webkit', 'firefox']) {
      let out = ''
      try {
        out = execFileSync('node', [join(web, 'scripts', 'journey.mjs'), '--browser', name, '--full', '--no-export', '--clicks', '10', ...recs['2ch'].files],
          { cwd: web, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 })
      } catch (e) {
        out = String(e.stdout ?? '')   // what it had measured by then
        // The line that names the error, not the last one (a stack's closing brace), and how far it had got.
        const said = `${e.stderr ?? ''}\n${e.message}`.split('\n').filter((l) => l.trim())
        console.error(`  ${name} journey${e.code === 'ETIMEDOUT' ? ' (stopped after 120 s)' : ''}: ${said.find((l) => /Error: /.test(l)) ?? said[0]}; after "${String(e.stdout ?? '').trim().split('\n').at(-1)}"`)
      }
      const perfLine = /perf \(ms from drop\): (\{.*\})/.exec(out)
      const firstLap = perfLine ? JSON.parse(perfLine[1])['first-lap'] : NaN
      const ff = /clicks \d+: +first frame median (\d+) max (\d+)/.exec(out)
      const version = /browser: +\S+ (\S+)/.exec(out)?.[1] ?? '?'
      others.push({ name: `${name === 'webkit' ? 'WebKit' : 'Firefox'} ${version}`, firstLap, ffMed: ff ? +ff[1] : NaN, ffMax: ff ? +ff[2] : NaN })
      log(`${name} journey done`)
    }
  }
} finally {
  await browser.close()
  server.kill()
  cleanup()
}

// ---- the table --------------------------------------------------------------------------------
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const fmt = (v, unit) => (!Number.isFinite(v) ? 'FAILED' : unit === 'x' ? `${v.toFixed(2)}×` : `${v.toFixed(0)} ms`)
const rows = []
const order = Object.keys(B)
const recOrder = Object.values(recs).map((r) => r.label)
const rank = (k) => {
  const [step, rec, kind, rate] = k.split('|')
  return [order.indexOf(step), Number(rate), kind === 'cold' ? 0 : 1, recOrder.indexOf(rec)]
}
const bounds = []
for (const [k, xs] of [...samples].sort(([a], [b]) => {
  const [x, y] = [rank(a), rank(b)]
  return x.map((v, i) => v - y[i]).find((d) => d !== 0) ?? 0
})) {
  const [step, rec, kind, rate] = k.split('|')
  // A per-recording ceiling replaces the step's own (budgets.json: first-lap on the 4 GB chapter).
  const b = { ...B[step], ...(B[step].byRecording?.[rec] !== undefined && { max: B[step].byRecording[rec] }) }
  const med = xs.some((x) => !Number.isFinite(x)) ? NaN : median(xs)
  const worst = b.unit === 'x' ? Math.min(...xs) : Math.max(...xs)
  const ok = Number.isFinite(med) && (b.unit === 'x' ? med > b.min : med < b.max)
  const enforced = (rate === '1' || b.at4x === 'enforce') && (strict || b.ci === 'enforce')
  rows.push({ step: b.label, recording: rec, kind, rate: `${rate}×`, median: med, max: worst, n: xs.length,
    budget: b.unit === 'x' ? `> ${b.min}×` : `< ${b.max} ms`, unit: b.unit, ok, enforced })
  if (step === 'scan-done' && rate === '1') {
    // The worker unthrottled at 4×: the bound if it were slowed as much as the page.
    bounds.push({ step: b.label, recording: rec, kind, rate: '4× worker too (bound)', median: 4 * med, max: 4 * worst, n: xs.length,
      budget: `< ${b.max} ms`, unit: 'ms', ok: 4 * med < b.max, enforced: false })
  }
}
rows.splice(rows.findLastIndex((r) => r.step === B['scan-done'].label) + 1, 0, ...bounds)
for (const o of others) {
  rows.push({ step: B['first-lap'].label, recording: `2-chapter, ${o.name}`, kind: 'cold', rate: '1×', median: o.firstLap, max: o.firstLap, n: 1,
    budget: `< ${B['first-lap'].max} ms`, unit: 'ms', ok: o.firstLap < B['first-lap'].max, enforced: false })
  rows.push({ step: B['first-frame'].label, recording: `2-chapter, ${o.name}`, kind: 'cold', rate: '1×', median: o.ffMed, max: o.ffMax, n: 10,
    budget: `< ${B['first-frame'].max} ms`, unit: 'ms', ok: o.ffMed < B['first-frame'].max, enforced: false })
}
const head = ['step', 'recording', 'cold/warm', '1×/4×', 'median', 'max', 'budget', 'ok']
const cells = rows.map((r) => [r.step, r.recording, r.kind, r.rate, fmt(r.median, r.unit), fmt(r.max, r.unit), r.budget,
  `${r.ok ? 'ok' : 'OVER'}${r.enforced ? '' : ' (reported)'}`])
const w = head.map((h, i) => Math.max(h.length, ...cells.map((c) => c[i].length)))
const line = (c) => c.map((x, i) => x.padEnd(w[i])).join(' | ')
const note = `Chrome ${chrome}, vite preview, median of ${runs} (max = worst), ${strict ? 'strict: every budget its throttle rule allows is enforced' : 'CI: only budgets marked ci=enforce are enforced'}. ` +
  '4× = CDP CPU throttling of the page; the dedicated workers (scan, export) are not throttled by it and CDP refuses a worker target ("Operation is only supported for pages, not workers"); "worker too, bound" = 4 × the 1× figure.'
console.log(`\n${line(head)}\n${w.map((n) => '-'.repeat(n)).join('-|-')}\n${cells.map(line).join('\n')}\n\n${note}`)
const md = `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${cells.map((c) => `| ${c.join(' | ')} |`).join('\n')}\n\n${note}\n`
mkdirSync(join(web, 'dist-report'), { recursive: true })
writeFileSync(join(web, 'dist-report', 'budgets.json'), JSON.stringify({ chrome, runs, strict, rows }, null, 1))
writeFileSync(join(web, 'dist-report', 'budgets.md'), md)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Journey budgets\n\n${md}\n`)
const broken = rows.filter((r) => r.enforced && !r.ok)
if (broken.length) {
  console.error(`\n${broken.length} enforced budget(s) broken:\n  ${broken.map((r) => `${r.step} · ${r.recording} · ${r.kind} · ${r.rate}: median ${fmt(r.median, r.unit)} (${r.budget})`).join('\n  ')}`)
  code = 1
}
if (!rows.some((r) => r.enforced)) {
  console.error('\nnothing was measured that is held to a budget')
  code = 1
}
log('done')
process.exit(code)
