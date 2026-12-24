// The social journey on a recording of your own (WEB-125), in the installed Chrome on the built app:
// drop → laps, the library, a pass on Loop and Slow, laps and the session shared with their video, Home's preview,
// Watch, Learn, two videos side by side, goals and progress, a lap file into a second browser, the
// delete of everything. Prints counts, bytes, ms and equal / not equal ONLY: no place, date, name, lap
// time or picture, so its output can be quoted for a real recording. The recording is only read.
//
//   npm run build && node scripts/social-walk.mjs --profile DIR [--only step,step] [--repeat 5] [--port N] FILE.MP4 [...]
//
// DIR is an empty directory of yours: Chrome's profiles go there, so the clips are on disk as a user's
// are (an off-the-record context keeps them in memory). Delete it afterwards: it holds the shared laps.
// Steps after `share` need it: the walk is one story. --headed shows it.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { loadavg } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { guardWaits } from './wait-guard.mjs'

const args = process.argv.slice(2), files = []
let profile = null, only = null, repeat = 5, port = 0, headed = false
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--profile') profile = args[++i]
  else if (args[i] === '--only') only = new Set(args[++i].split(','))
  else if (args[i] === '--repeat') repeat = Number(args[++i])
  else if (args[i] === '--port') port = Number(args[++i])
  else if (args[i] === '--headed') headed = true
  else files.push(args[i])
}
if (!files.length || !profile) {
  console.error('usage: node scripts/social-walk.mjs --profile DIR FILE.MP4 [...]')
  process.exit(2)
}

const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2 }
const stat = (a) => (a.length ? `median ${med(a).toFixed(0)} max ${Math.max(...a).toFixed(0)} ms of ${a.length}` : 'none')
let failed = 0
const verdict = (name, pass, detail) => { if (!pass) failed++; console.log(`${pass ? 'pass' : 'FAIL'}  ${name}: ${detail}`) }
/** Digits masked: a sentence of the app's may hold a lap time or a speed. */
const masked = (s) => String(s).split('\n')[0].replace(/\d/g, '#').slice(0, 220)

if (!port) port = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)) }) })
const web = new URL('..', import.meta.url).pathname
const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'], detached: true })
const stopServer = () => { try { process.kill(-server.pid) } catch { /* gone already */ } }
await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes(String(port)) && ok()); server.on('exit', (c) => no(new Error(`vite preview exited ${c}`))) })
const base = `http://127.0.0.1:${port}/`

/** In every page from its start: long tasks; ms from an action to the first frame in which `holds`. */
const INIT = () => {
  window.__long = []
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ entryTypes: ['longtask'] })
  window.__until = (act, holds, arg, ms = 60000) => new Promise((ok, no) => {
    const t0 = performance.now(), f = new Function('a', `return (${holds})(a)`)
    const look = () => { let r; try { r = f(arg) } catch { r = null } if (r) ok(performance.now() - t0); else if (performance.now() - t0 > ms) no(new Error('not in time')); else requestAnimationFrame(look) }
    new Function('a', `return (${act})(a)`)(arg)
    look()
  })
  const fill = CanvasRenderingContext2D.prototype.fillText, clear = CanvasRenderingContext2D.prototype.clearRect, said = new WeakMap()
  CanvasRenderingContext2D.prototype.clearRect = function (...a) { said.set(this.canvas, ''); return clear.apply(this, a) }
  CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { said.set(this.canvas, (said.get(this.canvas) ?? '') + t); return fill.call(this, t, ...a) }
  window.__hud = () => { const m = (said.get(document.querySelector('.w-lap:not([inert]) .w-hud')) ?? '').match(/(\d):(\d\d\.\d{3})/); return m ? 60 * m[1] + +m[2] : null }
  window.showSaveFilePicker = async (o) => { window.__savedAs = o?.suggestedName ?? 'x'; return (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs, { create: true }) }
}

async function launch(name) {
  const ctx = await chromium.launchPersistentContext(join(profile, name), { channel: 'chrome', headless: !headed, viewport: { width: 1400, height: 900 }, acceptDownloads: true })
  await ctx.addInitScript(INIT)
  const page = guardWaits(ctx.pages()[0] ?? await ctx.newPage())
  page.out = 0
  page.bad = 0
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin) page.out++ })
  page.on('pageerror', (e) => { page.bad++; console.log('      page error:', masked(e.message), String(e.stack).split('\n').slice(1, 5).map((l) => l.trim().replace(/https?:.*\/assets\//, '')).join(' < ')) })
  page.on('console', (m) => { if (m.type() === 'error') { page.bad++; console.log('      console error:', masked(m.text())) } })
  page.cdp = await ctx.newCDPSession(page)
  await page.cdp.send('Performance.enable')
  return page
}

const LAPS = 'section.laps tbody tr'
const hash = (h) => page.evaluate((x) => { location.hash = x }, h)
const until = (act, holds, arg, ms) => page.evaluate(([a, h, x, m]) => window.__until(a, h, x, m), [String(act), String(holds), arg, ms])
/** From Home (settled) to the page `h`: ms until `holds` there, Home's cards gone. */
async function goto(h, holds, ms) {
  if (h === '#/') return until(() => { location.hash = '#/' }, () => document.querySelector('.soc-card canvas, .soc-card img'), null, ms)
  await goto('#/')
  await page.waitForTimeout(200)
  return page.evaluate(([h, f, ms]) => window.__until((a) => { location.hash = a }, `() => !document.querySelector('.soc-card') && (${f})()`, h, ms), [h, String(holds), ms])
}
/** JS heap after a collection, what this origin has in OPFS, and the long tasks since the last call. */
async function cost(p = page) {
  await p.cdp.send('HeapProfiler.collectGarbage')
  const heap = (await p.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576
  const [opfs, files, clips, usage, long] = await p.evaluate(async () => {
    let bytes = 0, n = 0, clips = 0
    const walk = async (d, at) => { for await (const [name, h] of d.entries()) if (h.kind === 'directory') await walk(h, at + name + '/'); else { bytes += (await h.getFile()).size; n++; if (at === 'clips/') clips++ } }
    await walk(await navigator.storage.getDirectory(), '')
    return [bytes, n, clips, (await navigator.storage.estimate()).usage, window.__long.splice(0)]
  })
  return { heap, opfs, files, clips, usage, long, line: `heap ${heap.toFixed(0)} MB, OPFS ${(opfs / 1e6).toFixed(1)} MB in ${files} files (${(usage / 1e6).toFixed(1)} MB used in all), ${long.length} long tasks${long.length ? ` (max ${Math.max(...long).toFixed(0)} ms)` : ''}` }
}
/** A shared lap as it is kept: its line has a record of its own (WEB-148), and none is a fault. */
const record = (p, id) => p.evaluate((i) => new Promise((ok, no) => {
  const o = indexedDB.open('pacer')
  o.onsuccess = () => { const st = o.result.transaction('social').objectStore('social'), g = st.get(`post:${i}`), l = st.get(`~trace:${i}`)
    l.onsuccess = () => { o.result.close(); const post = g.result?.post, trace = post?.trace ?? l.result?.trace; if (post && !trace) no(new Error('a lap kept without its line')); else ok(post ? { ...post, trace } : null) } }
}), id)

const interp = (v, f) => { const p = Math.min(1, Math.max(0, f)) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(p)); return v[i] + (v[i + 1] - v[i]) * (p - i) }
const inverse = (v, x) => { if (x <= v[0]) return 0; if (x >= v.at(-1)) return 1; const i = v.findIndex((y) => y > x) - 1; return (i + (x - v[i]) / (v[i + 1] - v[i])) / (v.length - 1) }

let page = await launch('one')
const shared = []   // {id, n, video}
let laps = null

/** The recording open, its first frame up. */
async function drop(query) {
  await page.goto(`${base}?perf&${query}`)
  await page.waitForTimeout(400)
  await page.setInputFiles('#file', files)
  await page.waitForSelector(LAPS, { timeout: 60000 })
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['scan-done'] !== undefined && window.__pacerProxy?.sync?.()?.session.stats }, null, { timeout: 90000 })
  return page.evaluate(() => window.__pacerPerf())
}

const steps = {
  async drop() {
    const all = []
    for (let i = 0; i < repeat; i++) all.push(await drop(`d${i}`))
    for (const k of ['ack', 'first-lap', 'scan-done']) console.log(`      drop → ${k}: ${stat(all.map((p) => p[k]).filter((x) => x !== undefined))}`)
    laps = await page.evaluate(() => { const s = window.__pacerProxy.sync().session; return { fastest: s.summary.fastestN, starts: [...s.raw.chapterMediaStartS], all: s.laps.map((l) => ({ n: l.n, valid: l.valid, timeS: l.timeS, a: l.startMediaT, b: l.endMediaT })) } })
    const ch = (t) => laps.starts.filter((x) => x <= t + 1e-6).length
    laps.rows = await page.$$eval(LAPS, (r) => r.map((x) => parseInt(x.querySelector('td').textContent, 10)))   // the laps left out are under the table (WEB-161)
    laps.good = laps.all.filter((l) => l.valid).sort((a, b) => a.timeS - b.timeS)
    laps.over = laps.good.find((l) => ch(l.a) !== ch(l.b)) ?? null
    const spoilt = laps.all.filter((l) => !l.valid && ch(l.a) !== ch(l.b)).length
    verdict('drop → laps', laps.good.length > 2 && laps.good.every((l) => laps.rows.includes(l.n)), `${laps.all.length} laps, ${laps.good.length} valid, ${laps.rows.length} in the table, ${laps.over ? 'one of them runs' : 'none of them runs'} across a chapter join (${spoilt} of the others); ${(await cost()).line}`)
  },

  // WEB-127's library: one row however often the recording was dropped, and the way back from it. Dropped by the browser itself here, not
  // through the <input>, so that the files' handles are kept with it, as a user's drop keeps them.
  async library() {
    const kept = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { o.result.close(); ok(g.result.map((r) => [r.savedAt, r.chapters.filter((c) => c.handle).length])) } } }))
    await page.goto(`${base}?perf&lib`)
    await page.waitForTimeout(400)
    /** Dropped, and kept; ms until it was. */
    const put = async (list) => {
      const t0 = Date.now(), data = { items: [], files: list.map((f) => resolve(f)), dragOperationsMask: 1 }
      for (const type of ['dragEnter', 'dragOver', 'drop']) await page.cdp.send('Input.dispatchDragEvent', { type, x: 700, y: 400, data })
      for (;;) {
        const all = await kept(), rec = all.find(([at]) => at > t0)
        if (rec) return [Date.now() - t0, rec[1], all.length]
        if (Date.now() > t0 + 60000) throw new Error('not kept in time')
        await page.waitForTimeout(100)
      }
    }
    const [keptMs, links, rows] = await put(files)
    // One chapter alone leaves the row of the whole as it is (WEB-172): opened before each way back, so that each is a reopen from what was kept.
    const two = files.length > 1
    const count = () => page.$$eval(LAPS, (r) => r.length), scans = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /scan\.worker/.test(e.name) && e.initiatorType === 'other').length)
    const ms = [], pic = []
    let states = '', all = rows, more = 0, wrong = 0
    for (let i = 0; two && i < repeat; i++) {
      await hash('#/analyse')
      all = Math.max(all, (await put(files.slice(1, 2)))[2])
      await page.waitForFunction(([sel, n]) => { const r = document.querySelectorAll(sel).length; return r && r !== n }, [LAPS, laps.rows.length], { timeout: 30000 })
      const was = await count(), before = await scans()
      await hash('#/library')
      await page.waitForFunction((n) => document.querySelectorAll('.lib-list > li .lib-open').length === n && document.querySelector('.lib-list [data-files]'), all)
      states = (await page.$$eval('.lib-list [data-files]', (l) => l.map((e) => e.dataset.files))).join(', ')
      ms.push(await until(() => document.querySelector('.lib-list > li .lib-open').click(),
        (was) => { const r = document.querySelectorAll('section.laps tbody tr'); return r.length && r.length !== was && r[0].getClientRects().length > 0 }, was, 30000))
      if (await count() !== laps.rows.length) wrong++
      const t1 = Date.now()
      await page.waitForFunction(() => { const v = document.querySelector('.slot-video video'); return v && v.readyState >= 2 && !v.seeking }, null, { timeout: 30000 })
      pic.push(Date.now() - t1)
      more += await scans() - before
    }
    verdict('the library', rows === 1 && links === files.length && all === 1 && !wrong && ms.length === (two ? repeat : 0) && !more,
      `${rows} row however often it was dropped, kept ${keptMs} ms after the last time with ${links} file links of ${files.length}; ${two ? `still ${all} with one chapter opened alone in between, the row clicked → its ${laps.rows.length} rows ${stat(ms)}, a picture ${stat(pic)} after, files said to be: ${states}; ${more} more scans` : 'one file: no way back tried'}; ${(await cost()).line}`)
    await drop('lib')
  },

  async pass() {
    await page.click('details.stats > summary')
    await page.click('#stats-tab-corners')
    await page.waitForSelector('.slot-video .pass select', { timeout: 15000 })
    const n = await page.$$eval('table.stats-quickest tbody tr', (r) => r.length)
    const ms = [], wraps = []
    let worst = 0, dropped = 0, frames = 0
    for (let i = 0; i < Math.min(n, 6); i++) {
      ms.push(await until((i) => document.querySelectorAll('table.stats-quickest tbody th button')[i].click(), () => { const S = window.__pacerProxy.sync(); return S.playing && !S.seekBusy && !S.loading && document.querySelector('.slot-chart canvas').__view.win }, i, 15000))
      if (i > 1) { await page.waitForTimeout(500); continue }
      await page.evaluate(() => scrollTo(0, 0))   // Chrome counts every frame of a video out of sight as dropped
      await page.keyboard.press('l')
      const r = await page.evaluate(async () => {
        const S = window.__pacerProxy.sync(), v = () => document.querySelector('.slot-video video').getVideoPlaybackQuality(), got = [], t0 = performance.now()
        const off = S.onFrame((_, t) => { const q = v(); got.push([t, performance.now(), q.droppedVideoFrames, q.totalVideoFrames]) })
        const back = () => got.flatMap((g, k) => (k && g[0] < got[k - 1][0] - 0.5 ? [k] : []))
        while (back().length < 3 && performance.now() - t0 < 90000) await new Promise((ok) => setTimeout(ok, 50))
        off()
        // The frames a seek decodes on its way from the keyframe count as dropped: only what is lost in play is.
        const b = back(), q = [2, 3].map((j) => got.reduce((n, g, k) => n + (k > 10 && !b.some((x) => k >= x && k < x + 10) ? Math.max(0, g[j] - got[k - 1][j]) : 0), 0)), outs = b.map((k) => got[k - 1][0]), ins = b.map((k) => got[k][0])
        return { n: b.length, gap: b.map((k) => got[k][1] - got[k - 1][1]), out: Math.max(...outs) - Math.min(...outs), in: Math.max(...ins) - Math.min(...ins), dt: S.frameDt, q }
      })
      wraps.push(...r.gap)
      worst = Math.max(worst, r.out / r.dt, r.in / r.dt)
      dropped += Math.max(0, r.q[0])
      frames += Math.max(0, r.q[1])
      if (r.n < 3) verdict('pass, Loop', false, `${r.n} times round in 90 s`)
      await page.click('.pass-ctl >> text=Slow')
      await page.waitForTimeout(1500)
      const slow = await page.evaluate(async () => { const S = window.__pacerProxy.sync(), a = S.currentT, t = performance.now(); await new Promise((ok) => setTimeout(ok, 1000)); return (S.currentT - a) / ((performance.now() - t) / 1000) })
      if (slow >= 0) verdict('pass, Slow', slow > 0.17 && slow < 0.33, `it runs at ${slow.toFixed(2)}×`)
      await page.keyboard.press('Escape')
    }
    verdict('a pass', n > 0 && wraps.length > 0 && worst < 2.1, `${n} corners; click → playing ${stat(ms)}; round again ${stat(wraps)}, the turn within ${worst.toFixed(1)} frames of the same place; ${dropped} of ${frames} frames dropped`)
    const marks = await page.evaluate(() => { const M = window.__pacerMarks; return M ? 1 : 0 })
    verdict('the marks band', marks === 1, `drawn: ${!!marks}; ${(await cost()).line}`)
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); if (S.playing) document.querySelector('.slot-video video').pause() })
  },

  async share() {
    // Three laps and the session at a track of its own, and the best lap where sample laps are, to be put beside one.
    const third = laps.over && !laps.good.slice(0, 2).includes(laps.over) ? laps.over : laps.good.at(-1)
    for (const [k, [L, sample]] of [[laps.good[0]], [laps.good[1]], [third], [null], [laps.good[0], true]].entries()) {
      await hash('#/analyse')
      await page.evaluate(() => { window.__long.length = 0 })
      const best = laps.all.find((l) => l.n === laps.fastest), row = laps.rows.indexOf((L ?? best).n) + 1   // a session's lap: the quickest that is not spoilt
      await page.click(`${LAPS}:nth-child(${row}) td:nth-child(2)`)
      await page.click(`#nav >> text=Share ${L ? 'lap' : 'session'}`)
      await page.waitForFunction(() => document.querySelector('.soc-fields select')?.options.length > 1)
      const field = (l) => page.locator('.soc-sheet label', { hasText: l }).locator('select')
      // The first names the track; the others find it chosen already: the one this recording was shared to last.
      if (sample) await field(/^Track(?! name)/).selectOption({ label: 'Tinder Hollow' })
      else if (!k) await page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input').fill('Walked Loop')
      else if (await field(/^Track(?! name)/).evaluate((e) => e.selectedOptions[0].textContent) !== 'Walked Loop') verdict('  its track', false, 'the recording\'s track is not chosen for the next lap')
      await field(/^Class/).selectOption('Shifter')
      if (await page.locator('.soc-check input').count()) await page.setChecked('.soc-check input', true)
      const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 600000 }).catch(() => null)
      const t0 = Date.now()
      const posted = await until(() => document.querySelector('.soc-sheet button.primary').click(), () => /Shared on this browser/.test(document.querySelector('.soc-sheet')?.textContent))
      const id = (await page.locator('.soc-sheet a', { hasText: 'See it' }).getAttribute('href')).split('/')[2]
      await page.click('.soc-sheet >> text="Done"')
      const line = (await said)?.text() ?? ''
      const made = (Date.now() - t0) / 1000, post = await record(page, id), v = post?.media?.video
      const lap = L ?? best, x = Number(/([\d.]+)x real time/.exec(line)?.[1])
      shared.push({ id, n: lap.n, lap, session: !L, over: !!L && L === laps.over, sample: !!sample })
      verdict(`share ${sample ? 'the best lap at a sample track' : L ? `lap ${k + 1}${L === laps.over ? ' (across a chapter join)' : k === 2 ? ' (the slowest)' : ''}` : 'the session'}`, post?.media?.state === 'ready' && posted < 1000 && x > 1,
        `posted in ${posted.toFixed(0)} ms, the clip after ${made.toFixed(1)} s, ${x}× real time; ${v ? `${v.width}×${v.height} at ${v.fps?.toFixed(3)} fps, ${(v.bytes / 1e6 / v.durationS * 60).toFixed(1)} MB a minute, its length ${((v.durationS - (lap.b - lap.a)) * 1000).toFixed(0)} ms off the lap's on the camera's clock` : masked(post?.media?.line ?? line)}; ${(await cost()).line}`)
      if (v) verdict('  its clock', v.t[0] < 2 / v.fps && Math.abs(v.t.at(-1) - v.durationS) < 2 / v.fps && v.t.every((t, i) => !i || t >= v.t[i - 1]), `starts ${(v.t[0] * v.fps).toFixed(2)} frames in, ends ${((v.t.at(-1) - v.durationS) * v.fps).toFixed(2)} frames off the clip's end, ${v.t.length} samples, never back`)
    }
  },

  async home() {
    await page.goto(`${base}?home`)
    await page.waitForSelector('.soc-card canvas, .soc-card img')
    const first = [], play = []
    for (const s of shared) {
      const href = s.session ? `#/session/${s.id}` : `#/lap/${s.id}`
      // Only the cards near the window are in the page: gone down to it first.
      await page.evaluate(async (h) => { const two = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); scrollTo(0, 0); await two(); await two(); for (let i = 0; i < 100 && !document.querySelector(`.soc-card .soc-thumb[href="${h}"]`); i++) { scrollBy(0, 300); await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))) } }, href)
      const ms = await until((h) => { const c = document.querySelector(`.soc-card .soc-thumb[href="${h}"]`).closest('.soc-card'); c.scrollIntoView({ block: 'center' }) },
        (h) => { const v = document.querySelector('.soc-feed video.live'); return v && !v.paused && v.currentTime > 0.05 && v.closest('.soc-card').querySelector('.soc-thumb').hash === h }, href, 15000).catch(() => null)
      if (ms === null) verdict('Home, a preview', false, 'it does not play in 15 s')
      else play.push(ms)
      const q = await page.evaluate(async () => { const v = document.querySelector('.soc-feed video.live'); if (!v) return null; const a = v.getVideoPlaybackQuality(), n = [a.droppedVideoFrames, a.totalVideoFrames]; await new Promise((ok) => setTimeout(ok, 2000)); const b = v.getVideoPlaybackQuality(); return [b.droppedVideoFrames - n[0], b.totalVideoFrames - n[1]] })
      first.push(q)
    }
    for (let i = 0; i < repeat; i++) { await page.reload(); await page.waitForSelector('.soc-card') }
    const paint = []
    for (let i = 0; i < repeat; i++) { await page.goto(`${base}?h${i}`); paint.push(await page.waitForFunction(() => document.querySelector('.soc-card img')?.complete && performance.now()).then((h) => h.jsonValue())) }
    verdict('Home', shared.length > 0 && play.length === shared.length, `first card with its picture ${stat(paint)} after the page's start; card in sight → its video ${stat(play)}; dropped/frames in 2 s: ${first.map((q) => q?.join('/')).join(' ')}; ${(await cost()).line}`)
  },

  async lap() {
    const open = [], read = async (id) => {
      return goto(`#/lap/${id}`, () => document.querySelector('.soc-lap video')?.readyState >= 2)
    }
    for (const s of shared) for (let i = 0; i < 2; i++) open.push(await read(s.id))
    const off = []
    for (const s of shared.filter((x) => !x.session && !x.sample)) {
      await goto(`#/lap/${s.id}`, () => document.querySelector('.soc-lap video')?.readyState >= 2)
      const post = await record(page, s.id), v = post.media.video
      const got = await page.evaluate(async () => {
        const v = document.querySelector('.soc-lap video'), all = [], clock = () => { const [m, s] = document.querySelector('.soc-controls .tnum').textContent.split(':'); return 60 * m + +s }
        const q0 = v.getVideoPlaybackQuality().droppedVideoFrames
        document.querySelector('.soc-controls button').click()
        await new Promise((ok) => {
          const next = (_, m) => { setTimeout(() => all.push([m.mediaTime, clock()])); v.requestVideoFrameCallback(next) }
          v.requestVideoFrameCallback(next)
          v.addEventListener('ended', () => setTimeout(ok, 300), { once: true })
          setTimeout(ok, 200000)
        })
        return { all, ended: v.ended, clock: clock(), dropped: v.getVideoPlaybackQuality().droppedVideoFrames - q0 }
      })
      const err = got.all.slice(2, -1).map(([mt, c]) => (interp(v.t, inverse(post.trace.t, c)) - mt) * v.fps)
      off.push(Math.max(...err.map(Math.abs)))
      const last = got.all.at(-1)[0]
      verdict(`a lap's page, all of it${s.over ? ', across the join' : ''}`, got.ended && off.at(-1) <= 1.1 && Math.abs(got.clock - post.lapTimeS) < 0.0015, `${got.all.length} frames, ${got.dropped} dropped; the clock at most ${off.at(-1).toFixed(2)} frames off the picture; at the end the clock is the lap's time: ${Math.abs(got.clock - post.lapTimeS) < 0.0015}, the last frame ${((v.durationS - last) * v.fps).toFixed(2)} frames from the end`)
    }
    verdict('a lap opened', open.length > 0 && Math.max(...open) < 300, `Home → its video's first frame ${stat(open)}; ${(await cost()).line}`)
  },

  async session() {
    const s = shared.find((x) => x.session), ms = []
    for (let i = 0; i < repeat; i++) ms.push(await goto(`#/session/${s.id}`, () => document.querySelector('.soc-session-laps tbody tr')))
    const d = await page.evaluate(() => { const t = (x) => { const m = x.match(/(\d+):(\d\d\.\d{3})/); return m ? Math.round(60000 * m[1] + 1000 * m[2]) : NaN }, th = (x) => Math.round(1000 * +x)
      return [...document.querySelectorAll('.soc-session-laps tbody tr')].map((r) => { const c = [...r.children].map((x) => x.textContent); return { t: t(c[1]), sum: c.slice(3).reduce((a, x) => a + th(x), 0), off: r.classList.contains('off'), best: r.classList.contains('best') } }) })
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    const good = d.filter((l) => !l.off).map((l) => l.t)
    verdict('the session\'s page', d.length === laps.good.length && d.every((l) => l.t === l.sum) && d.filter((l) => l.best).length === 1 && d.find((l) => l.best).t === Math.min(...good) && wide <= 0, `there in ${stat(ms)}; ${d.length} laps of ${laps.good.length}, ${d.filter((l) => l.off).length} said to be spoilt; every lap's thirds are its time: ${d.every((l) => l.t === l.sum)}`)
    const study = await goto(`#/lap/${shared[1].id}/analysis/vs/${shared[0].id}`, () => document.querySelector('.soc-study canvas') && document.querySelector('.soc-study video')?.readyState >= 2).catch(() => NaN)
    verdict('the analysis page', study < 2000, `there in ${study.toFixed(0)} ms; ${(await cost()).line}`)
  },

  /** The recording dropped again: a lap against one of the open session, and a clip cut short by a reload made again. */
  async reopen() {
    await drop('again')
    const vs = await goto(`#/lap/${shared[1].id}`, () => /Compare with my (other )?lap/.test(document.querySelector('.soc-acts')?.textContent) || document.querySelector('.soc-acts select')).catch(() => NaN)
    verdict('reopened', vs < 2000, `a shared lap's page in ${vs.toFixed(0)} ms with the recording open`)
    await hash('#/analyse')
    await page.click(`${LAPS}:nth-child(${laps.rows.indexOf(laps.good[3].n) + 1}) td:nth-child(2)`)
    await page.click('#nav >> text=Share lap')
    await page.waitForFunction(() => document.querySelector('.soc-fields select')?.options.length > 1)
    const at = await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').evaluate((e) => e.selectedOptions[0].textContent)
    await page.setChecked('.soc-check input', true)
    await page.click('.soc-sheet button.primary')
    await page.waitForSelector('text=Shared on this browser')
    const id = (await page.locator('.soc-sheet a', { hasText: 'See it' }).getAttribute('href')).split('/')[2]
    await page.waitForTimeout(1500)
    await page.goto(`${base}?cut#/lap/${id}`)
    const cut = await page.waitForSelector('.soc-wait >> text=Try again', { timeout: 20000 }).then(() => true, () => false)
    const kept = async () => page.evaluate(async (i) => { let n = 0; for await (const [k, h] of (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).entries()) if (k.startsWith(i) && k.endsWith('.mp4')) n += (await h.getFile()).size; return n }, id)
    const left = await kept()
    await drop('retry')
    await goto(`#/lap/${id}`, () => document.querySelector('.soc-wait button'))
    const t0 = Date.now()
    await page.click('.soc-wait >> text=Try again')
    const again = await page.waitForSelector('.soc-lap video', { timeout: 120000 }).then(() => true, () => false)
    shared.push({ id, lap: laps.good[3] })
    verdict('a clip cut short', cut && again && at === 'Tinder Hollow', `the track chosen after a reload is the one of the last share: ${at === 'Tinder Hollow'}; it says so and offers another try: ${cut} (${left} bytes left meanwhile); made again off the reopened recording: ${again}, in ${((Date.now() - t0) / 1000).toFixed(1)} s; ${(await cost()).line}`)
  },

  async watch() {
    await page.goto(`${base}?w#/`)
    await page.waitForSelector('.soc-card')
    await page.click('text="Watch"')
    const cur = () => page.evaluate(() => document.querySelector('.w-lap:not([inert])')?.dataset.id)
    const up = () => page.waitForFunction(() => { const v = document.querySelector('.w-lap:not([inert]) video'); return v && !v.paused && v.currentTime > 0.2 }, null, { timeout: 60000 })
    await up()
    const swipes = [], seen = []
    let worst = 0
    for (let i = 0; i < shared.length; i++) {
      const id = await cur(), post = await record(page, id)
      if (post) {
        const v = post.media.video
        const r = await page.evaluate(() => new Promise((ok) => {
          const v = document.querySelector('.w-lap:not([inert]) video'), all = [], q = v.getVideoPlaybackQuality(), n = [q.droppedVideoFrames, q.totalVideoFrames], t0 = performance.now()
          const next = (_, m) => { setTimeout(() => all.push([m.mediaTime, window.__hud()])); if (performance.now() - t0 < 6000) v.requestVideoFrameCallback(next); else setTimeout(() => { const e = v.getVideoPlaybackQuality(); ok([all, e.droppedVideoFrames - n[0], e.totalVideoFrames - n[1]]) }, 60) }
          v.requestVideoFrameCallback(next)
        }))
        const err = r[0].filter((x) => x[1] !== null).map(([mt, c]) => (interp(v.t, inverse(post.trace.t, c)) - mt) * v.fps)
        worst = err.length > 30 ? Math.max(worst, ...err.map(Math.abs)) : NaN   // no clock read off the picture is no clock that agrees
        seen.push(`${r[1]}/${r[2]}`)
      }
      if (i === shared.length - 1) break
      await page.waitForTimeout(400)
      swipes.push(await page.evaluate(() => new Promise((ok, no) => {
        setTimeout(() => no(new Error('no frame in 20 s')), 20000)
        const n = +document.querySelector('.w-lap:not([inert])').ariaPosInSet + 1, t0 = performance.now()
        document.querySelector('.w').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
        const look = () => { const v = document.querySelector(`.w-lap[aria-posinset="${n}"] video`); if (v?.readyState >= 2 && !v.paused) v.requestVideoFrameCallback(() => ok(performance.now() - t0)); else requestAnimationFrame(look) }
        look()
      })))
      await up()
    }
    // back up through them, and down again
    for (let i = 0; i < 2 * (shared.length - 1); i++) {
      const key = i < shared.length - 1 ? 'ArrowUp' : 'ArrowDown'
      await page.waitForTimeout(600)
      swipes.push(await until((a) => document.querySelector('.w').dispatchEvent(new KeyboardEvent('keydown', { key: a[0], bubbles: true, cancelable: true })),
        (a) => { const l = document.querySelector('.w-lap:not([inert])'), v = l?.querySelector('video'); return l && l.dataset.id !== a[1] && v?.readyState >= 2 && !v.paused && !v.seeking }, [key, await cur()], 20000))
    }
    // Over the end of a lap and on from its start, the clock with it.
    const last = await record(page, await cur()), v = last?.media.video
    if (!v) console.log('skip  Watch, round again: the lap there now is none of mine')
    else {
      await page.$eval('.w-bar input', (e) => { e.value = 960; e.dispatchEvent(new Event('input', { bubbles: true })) })
      const turn = await page.evaluate(() => new Promise((ok) => {
        const v = document.querySelector('.w-lap:not([inert]) video'), all = [], t0 = performance.now()
        const next = (_, m) => { setTimeout(() => all.push([m.mediaTime, window.__hud()])); if (performance.now() - t0 < 5000) v.requestVideoFrameCallback(next); else setTimeout(() => ok(all), 60) }
        v.requestVideoFrameCallback(next)
      }))
      const k = turn.findIndex((x, i) => i && x[0] < turn[i - 1][0] - 1), told = turn.slice(3).filter((x) => x[1] !== null), off = Math.max(...told.map(([mt, c]) => Math.abs(interp(v.t, inverse(last.trace.t, c)) - mt) * v.fps))
      verdict('Watch, round again', told.length > 30 && k > 0 && turn[k][0] < 0.2 && off <= 1.6, `it starts again at the line: ${k > 0 && turn[k][0] < 0.2}, the clock at most ${off.toFixed(2)} frames off the picture over the end`)
    }
    verdict('Watch', seen.length > 0 && swipes.length > 0 && Math.max(...swipes) < 300 && worst <= 1.6, `${seen.length} of my laps; press → the next video's first frame ${stat(swipes)}; the clock over the picture at most ${worst.toFixed(2)} frames off it; dropped/frames in 6 s: ${seen.join(' ')}; ${(await cost()).line}`)
    await page.keyboard.press('Escape')
  },

  async learn() {
    const [a, b, c] = shared.filter((s) => !s.session && !s.sample)
    for (const [x, y] of [[b, a], [c, a]]) {
      const post = await record(page, x.id), v = post.media.video
      const ms = await goto(`#/learn/${x.id}/vs/${y.id}`, () => document.querySelector('.soc-step h2') && [...document.querySelectorAll('.soc-pane video')].length === 2 && [...document.querySelectorAll('.soc-pane video')].every((e) => e.readyState >= 2 && !e.seeking))
      await page.click('.soc-steps >> text="Track order"').catch(() => {})
      const n = await page.$$eval('.soc-steps nav button', (e) => e.length)
      const bad = [], turn = []
      let blind = 0, ends = 0, none = 0
      let played = false
      for (let k = 0; k < n; k++) {
        await page.click(`.soc-steps nav button:nth-child(${k + 1})`)
        if (!played) { await page.click('.soc-pair button[aria-label^="Play"]'); played = true }
        const r = await page.evaluate(async () => {
          const s = document.querySelector('.soc-scrub'), v = [...document.querySelectorAll('.soc-pane video')], until = performance.now() + 60000
          await new Promise((ok) => setTimeout(ok, 500))
          let back = 0, was = v[0].currentTime, lo = Infinity, hi = 0, stuck = 0, gap = 0, at = performance.now(), lastMove = at
          while (back < 2 && performance.now() < until) {
            await new Promise((ok) => requestAnimationFrame(ok))
            const t = v[0].currentTime, now = performance.now()
            if (t !== was) { if (t < was - 0.3) { back++; gap = Math.max(gap, now - lastMove) } lastMove = now; if (back) { lo = Math.min(lo, t); hi = Math.max(hi, t) } was = t }
            stuck = Math.max(stuck, now - lastMove)
          }
          return { back, lo, hi, min: +s.min / 1000, max: +s.max / 1000, stuck, gap, end: v[0].duration }
        })
        const said = await page.evaluate(() => document.querySelector('.soc-learn').textContent)
        if (/The GPS dropped out/.test(said)) blind++
        if (/none found/.test(said)) none++
        if (r.max === 1) ends++
        const lo = interp(v.t, r.min), hi = interp(v.t, r.max)
        turn.push(r.gap)
        if (r.back < 2 || Math.abs(r.lo - lo) > 0.12 || Math.abs(r.hi - Math.min(hi, r.end)) > 0.12 || r.stuck > 1000) bad.push(`step ${k + 1} of ${n}: ${r.back} times round, starts ${((r.lo - lo) * 1000).toFixed(0)} ms and ends ${((r.hi - hi) * 1000).toFixed(0)} ms off, longest rest ${r.stuck.toFixed(0)} ms, its end ${((r.end - hi) * 1000).toFixed(0)} ms before the clip's`)
      }
      await page.click('.soc-pair button[aria-label^="Pause"]').catch(() => {})
      verdict(`Learn, two of my laps${x.over ? ', one across the join' : ''}`, n > 0 && !bad.length, `opened in ${ms.toFixed(0)} ms; ${n} corners looped twice (${ends} to the clip's end; ${blind} said to have no GPS, ${none} no braking), back at the start in ${stat(turn)}${bad.length ? `; ${bad.join('; ')}` : ''}; ${(await cost()).line}`)
    }
    // one video alone: nothing to be compared with
    await goto(`#/learn/${a.id}`, () => document.querySelector('.soc-step h2') && document.querySelector('.soc-learn video')?.readyState >= 2)
    await page.click('.soc-steps nav button:last-child')
    await page.click('.soc-controls button[aria-label="Play"]')
    const back = await page.waitForFunction(() => { const v = document.querySelector('.soc-learn video'), w = window; if (w.__p !== undefined && v.currentTime < w.__p - 0.3) w.__b = (w.__b ?? 0) + 1; w.__p = v.currentTime; return w.__b >= 2 }, null, { timeout: 60000 }).then(() => true, () => false)
    verdict('Learn, one video', back, `the last corner round and round: ${back}`)
  },

  async pair() {
    const mine = shared.filter((s) => !s.session && !s.sample), there = shared.find((s) => s.sample)
    await goto('#/track/tinder-hollow?class=Shifter', () => document.querySelector('.soc-board tbody a[href^="#/lap/"]'))
    const theirs = (await page.$$eval('.soc-board tbody tr:not(.mine) a[href^="#/lap/"]', (a) => a.map((x) => x.hash.slice(6))))[0]
    for (const [what, a, b] of [['two of my laps', mine[1].id, mine[0].id], [mine[2].over ? 'one across the join' : 'the slowest and the best', mine[2].id, mine[0].id], ['against a sample lap', there.id, theirs], ['a sample lap against mine', theirs, there.id]]) {
      const ms = await goto(`#/lap/${a}/vs/${b}`, () => document.querySelector('.soc-pane video') || document.querySelector('.soc-pair-on')).catch(() => null)
      if (ms === null) { verdict(`side by side, ${what}`, false, `its page is not there in 60 s: ${masked(await page.evaluate(() => document.querySelector('main, #social')?.textContent ?? ''))}`); continue }
      if (await page.$('.soc-pair-on')) await page.click('.soc-pair-on')
      const both = await page.waitForFunction(() => { const v = [...document.querySelectorAll('.soc-pane video')]; return v.length === 2 && v.every((x) => x.readyState >= 2 && !x.seeking) }, null, { timeout: 120000 }).then(() => true, () => false)
      if (!both) { verdict(`side by side, ${what}`, false, 'the two videos are not there'); continue }
      const [pa, pb] = [await record(page, a), await record(page, b)]
      const r = await page.evaluate(() => new Promise((ok) => {
        const v = [...document.querySelectorAll('.soc-pane video')], seen = [null, null], all = [], q0 = v.map((x) => x.getVideoPlaybackQuality().droppedVideoFrames)
        v.forEach((x, i) => { const next = (_, m) => { seen[i] = [m.mediaTime, m.expectedDisplayTime]; x.requestVideoFrameCallback(next) }; x.requestVideoFrameCallback(next) })
        const s = document.querySelector('.soc-scrub')
        s.value = 0; s.dispatchEvent(new Event('input', { bubbles: true }))
        setTimeout(() => {
          const t0 = performance.now()
          document.querySelector('.soc-pair [aria-label=Play]').click()
          const look = () => {
            const now = performance.now()
            if (!v[0].paused && !v[1].paused && seen.every(Boolean) && !v.some((x) => x.seeking)) all.push([now - t0, seen[0][0] + Math.max(0, now - seen[0][1]) / 1000, seen[1][0] + (Math.max(0, now - seen[1][1]) / 1000) * v[1].playbackRate, v[1].playbackRate])
            if (v[0].ended || (now - t0 > 3000 && v[0].paused) || now - t0 > 150000) ok({ all, dropped: v.map((x, i) => x.getVideoPlaybackQuality().droppedVideoFrames - q0[i]), ended: v[0].duration - seen[0][0] < 0.1 })
            else requestAnimationFrame(look)
          }
          look()
        }, 700)
      }))
      // A sample lap's clock is not in the store: there, only the rates are told.
      const ta = pa?.media.video.t, tb = ta && pb ? pb.media.video.t : null, fps = pb?.media.video.fps ?? 30
      const err = tb ? r.all.filter((x) => x[0] > 600).map((x) => (x[2] - interp(tb, inverse(ta, x[1]))) * fps) : []
      const abs = err.map(Math.abs).sort((x, y) => x - y)
      await page.waitForTimeout(500)
      const rest = await page.evaluate(() => [...document.querySelectorAll('.soc-pane video')].map((v) => [v.paused, v.duration - v.currentTime]))
      verdict(`side by side, ${what}`, r.ended && rest.every((x) => x[0]) && (!tb || (abs[Math.floor(0.99 * abs.length)] <= 2)), `there in ${ms.toFixed(0)} ms; the whole lap played${tb ? `, the two apart ${abs[abs.length >> 1]?.toFixed(2)} frames at the median, ${abs[Math.floor(0.99 * abs.length)]?.toFixed(2)} at p99, ${abs.at(-1)?.toFixed(2)} at most` : ` (rates ${Math.min(...r.all.map((x) => x[3])).toFixed(2)}–${Math.max(...r.all.map((x) => x[3])).toFixed(2)}×)`}; dropped ${r.dropped.join(' and ')}; both at rest at the end: ${rest.every((x) => x[0])}, ${rest.map((x) => (x[1] * 30).toFixed(1)).join(' and ')} frames from their ends; ${(await cost()).line}`)
    }
  },

  async goals() {
    const t = [], never = []
    await goto('#/lap/s1', () => document.querySelector('.soc-lap h1'))   // another's: one's own is no goal (WEB-145)
    await page.locator('.soc-acts >> text=Beat this lap').click({ timeout: 5000 }).catch(() => {})
    const set = await page.waitForSelector('.soc-acts [aria-pressed=true]:has-text("Goal set")', { timeout: 5000 }).then(() => true, () => false)
    const track = await page.evaluate((id) => [...document.querySelectorAll('.soc-lap a[href^="#/track/"]')][0].hash, shared[0].id)
    for (const h of ['#/me?goals', '#/me?progress', '#/me', '#/activity', `${track}?class=Shifter`, '#/records', '#/explore']) {
      const ms = []
      for (let i = 0; i < repeat; i++) { ms.push(await goto(h, () => document.querySelector('main h1')?.textContent && !document.querySelector('main [aria-busy=true]'), 10000).catch(() => NaN)) }
      if (!ms.every(Number.isFinite)) never.push(h.replace(/track\/.*/, 'track/…'))
      t.push(`${h.replace(/track\/.*/, 'track/…')} ${stat(ms)}`)
    }
    await goto('#/me?progress', () => document.querySelector('.soc-progress details tbody tr'))
    const n = await page.$$eval('.soc-progress details tbody tr', (r) => r.length)
    verdict('goals and progress', set && n > 0 && n >= shared.length && !never.length, `${never.length ? `not there in 10 s: ${never.join(', ')}; ` : ''}a goal set on a lap: ${set}; ${n} laps in my progress; ${t.join('; ')}; ${(await cost()).line}`)
  },

  async file() {
    const s = shared[0]
    await goto(`#/lap/${s.id}`, () => document.querySelector('.soc-lap video')?.readyState >= 2)
    await page.click('.soc-fold')   // "More" (WEB-145)
    await page.click('.soc-acts >> text=Save as file…')
    await page.waitForSelector('.soc-sheet button.primary')
    await page.evaluate(() => { window.showSaveFilePicker = undefined })
    const t0 = Date.now()
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click('.soc-sheet button.primary')])
    const path = join(profile, 'one.pacerlap')
    await d.saveAs(path)
    const saved = Date.now() - t0
    await page.click('.soc-sheet >> text=Done')
    const sum = (p, id) => p.evaluate(async (i) => { const f = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle(`${i}.mp4`)).getFile(); return [f.size, [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].join()] }, id)
    const mine = await sum(page, s.id), post = await record(page, s.id), one = page
    page = await launch('two')
    try {
      await page.goto(base)
      await page.waitForSelector('text=Open a lap file…')
      const pick = page.waitForEvent('filechooser')
      await page.click('text=Open a lap file…')
      const t1 = Date.now()
      await (await pick).setFiles(path)
      await page.waitForFunction(() => /^#\/lap\//.test(location.hash) && document.querySelector('.soc-lap video')?.readyState >= 2, null, { timeout: 60000 })
      const opened = Date.now() - t1, id = await page.evaluate(() => location.hash.split('/')[2]), theirs = await sum(page, id), got = await record(page, id)
      verdict('a lap file', mine[0] > 0 && post.trace.t.length > 1 && post.media.video.t.length > 1 && mine[1] === theirs[1] && JSON.stringify(got.trace) === JSON.stringify(post.trace) && JSON.stringify(got.media.video.t) === JSON.stringify(post.media.video.t), `${(mine[0] / 1e6).toFixed(1)} MB of video, saved in ${saved} ms, opened in a fresh browser in ${opened} ms, its video there; the video, the trace and the clock are the same: ${mine[1] === theirs[1]}, ${JSON.stringify(got.trace) === JSON.stringify(post.trace)}, ${JSON.stringify(got.media.video.t) === JSON.stringify(post.media.video.t)}; ${(await cost()).line}`)
      verdict('  its browser', !page.out && !page.bad, `${page.out} requests beyond the origin, ${page.bad} errors`)
    } finally {
      await page.context().close()
      page = one
    }
  },

  async delete() {
    await page.goto(`${base}?del#/me?privacy`)
    await page.waitForSelector('.soc-privacy')
    const was = await cost(), all = page.locator('.soc-privacy section[aria-labelledby=soc-all] button')
    await all.press('Enter')
    await page.waitForFunction(() => /for good\?/.test(document.querySelector('[aria-labelledby=soc-all] button').textContent))
    const t0 = Date.now()
    await all.press('Enter')
    await page.waitForSelector('.soc-privacy >> text=/^Deleted: /')
    const ms = Date.now() - t0
    // A sample lap's video, drawn here when it was asked for, is not the user's: it may stay.
    const mine = () => page.evaluate(async (ids) => { let n = 0; for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).keys()) if (ids.some((i) => k.startsWith(i))) n++; return n }, shared.map((s) => s.id))
    let now, left
    for (let i = 0; i < 40; i++) { now = await cost(); left = await mine(); if (!left) break; await page.waitForTimeout(250) }
    verdict('everything deleted', left === 0 && now.usage < was.usage - 0.9 * (was.opfs - now.opfs), `in ${ms} ms; ${was.clips} files of clips before, ${now.clips} after, ${left} of them mine; in use ${(was.usage / 1e6).toFixed(1)} → ${(now.usage / 1e6).toFixed(1)} MB; ${now.line}`)
  },
}

try {
  console.log(`      Chrome ${page.context().browser()?.version() ?? ''}, ${files.length} files`)
  for (const [name, f] of Object.entries(steps)) {
    if (only && !only.has(name)) continue
    const t0 = Date.now()
    try { await f() } catch (e) { verdict(name, false, `stopped at ${String(e.stack).match(/social-walk\.mjs:\d+/)?.[0]}: ${masked(e.message)}`) }
    console.log(`      (${name}: ${((Date.now() - t0) / 1000).toFixed(0)} s; load ${loadavg()[0].toFixed(1)})`)
  }
  verdict('the page', !page.out && !page.bad, `${page.out} requests beyond the origin, ${page.bad} errors`)
} finally {
  await page.context().close().catch(() => {})
  stopServer()
}
process.exit(failed ? 1 : 0)
