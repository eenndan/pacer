// What a full browser feels like (WEB-257): fills a throwaway Chrome profile with a made-up season, then takes the steps a person takes and measures them.
// Synthetic only: the sample world's own laps, made the user's, and the made-up GoPro of the tests.
//
//   npm run build && node --import tsx scripts/season.mjs [--dist DIR] [--cpu 1,4] [--rounds 3] [--out FILE.json] [--only home,picker] [--trace DIR] [--pictures DIR] [--empty] [--profile DIR --port N]
//
// --profile keeps the filled profile there for the next run, which needs the same port: what a page keeps belongs to its address.
//
// Not a gate: a figure is of this Mac at this moment, so the load is printed with it. Compare two builds by turns, one after the other.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, cpSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { loadavg, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const web = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), after = (k, none) => { const i = args.indexOf(k); return i < 0 ? none : args[i + 1] }
const dist = after('--dist', join(web, 'dist')), CPU = after('--cpu', '1,4').split(',').map(Number), ROUNDS = Number(after('--rounds', 3)), only = after('--only', '').split(',').filter(Boolean), traces = after('--trace', ''), pictures = after('--pictures', ''), empty = args.includes('--empty')
const OWN = 300, RECORDINGS = 100, LAPS = 15, COMPARISONS = 50, CHATS = 30, SAID = 20, DAY = 864e5
const RECORDING = ['GX019001.MP4', 'GX029001.MP4'].map((n) => join(web, 'src/demux/fixtures', n))
const root = mkdtempSync(join(tmpdir(), 'pacer-season-')), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** The records: 300 laps of the user's over the sample's tracks, 50 comparisons, 30 chats. */
async function season() {
  const { NEWEST, POSTS, SEED, worldInSteps } = await import('../src/social/synthetic.ts')
  const full = new Map(), g = worldInSteps(SEED, full, POSTS, NEWEST)
  let s; do s = g.next(); while (!s.done)
  const laps = s.value.posts, now = Date.now(), social = [], community = [], mine = []
  for (let i = 0; i < OWN; i++) {
    const p = laps[i % laps.length], id = `season-${String(i).padStart(4, '0')}`, by = 1.004 + (i % 23) / 400, lapTimeS = Math.round(p.lapTimeS * by * 1000) / 1000, k = lapTimeS / p.lapTimeS, r3 = (v) => Math.round(v * 1000) / 1000
    const sectorsS = p.sectorsS.map((v) => r3(v * k)), at = now - DAY / 2 - i * DAY * 0.8
    sectorsS[2] = r3(lapTimeS - sectorsS[0] - sectorsS[1])
    const slow = (t) => ({ ...t, t: t.t.map((v, j, a) => (j === a.length - 1 ? lapTimeS : v * k)), speed: t.speed.map((v) => v / k), minSpeed: t.minSpeed / k, maxSpeed: t.maxSpeed / k })
    mine.push({ id, trackId: p.track.id, cls: p.vehicleClass })
    social.push({ id: `post:${id}`, post: { id, trackId: p.track.id, lapTimeS, createdAt: at, vehicleClass: p.vehicleClass, conditions: p.conditions, caption: `Season lap ${i}, ${p.track.name}`, visibility: 'public', sectorsS, open: [at] } },
      { id: `~trace:${id}`, trace: slow(p.trace) }, { id: `~tele:${id}`, telemetry: slow(full.get(p.id)()) })
  }
  social.push({ id: 'profile', user: { id: 'me', handle: 'season', name: 'Season Driver', avatarSeed: 7, homeTrackId: null, bio: '' } })
  for (const p of laps.slice(0, 60)) social.push({ id: `like:${p.id}`, at: now - DAY })
  for (const u of s.value.users.slice(0, 12)) social.push({ id: `follow:${u.id}`, at: now - 30 * DAY })
  social.push({ id: 'rev', rev: 'season', log: [] })
  const put = (c, v) => community.push({ c, id: v.id, v })
  for (let i = 0; i < COMPARISONS; i++) {
    const a = mine[i], b = laps.find((p) => p.track.id === a.trackId && p.vehicleClass === a.cls)
    put('analyses', { id: `an-season-${i}`, by: 'me', a: a.id, b: b.id, title: `Where the time went, ${i}`, text: 'Braking later here.', notes: [{ id: 'n1', atM: 120, text: 'Later' }], at: now - DAY / 3 - i * DAY, visibility: 'public' })
  }
  for (let i = 0; i < CHATS; i++) {
    const u = s.value.users[i % s.value.users.length], v = s.value.users[(i + 7) % s.value.users.length], id = `th-season-${i}`
    put('threads', { id, by: 'me', people: i < s.value.users.length ? [u.id] : [u.id, v.id], at: now - 40 * DAY })
    for (let j = 0; j < SAID; j++) put('messages', { id: `ms-season-${i}-${j}`, by: j % 2 ? 'me' : u.id, thread: id, at: now - 20 * DAY + i * 3600e3 + j * 60e3, text: `Line ${j} of chat ${i}`, ...(j === 5 ? { attach: { kind: 'lap', id: mine[i].id } } : {}) })
  }
  return { social, community, tracks: s.value.tracks.map((t) => t.name) }
}

const port = Number(after('--port', 0)) || await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })
const server = spawn(join(web, 'node_modules/.bin/vite'), ['preview', '--outDir', dist, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: web, stdio: 'ignore' })
const url = `http://127.0.0.1:${port}/`
for (let i = 0; ; i++) { if (await fetch(url).then((r) => r.ok, () => false)) break; if (i > 100) throw new Error('no preview'); await wait(100) }
const open = (dir) => chromium.launchPersistentContext(dir, { channel: 'chrome', headless: true, viewport: { width: 1440, height: 900 }, locale: 'en-GB', serviceWorkers: 'block', args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc'] })

const seeded = after('--profile', join(root, 'seeded'))
async function seed() {
  const ctx = await open(seeded), page = await ctx.newPage()
  page.setDefaultTimeout(60_000)
  if (!empty) {
    await page.goto(`${url}#/analyse`)
    await page.locator('input[type=file]').first().setInputFiles(RECORDING)
    await page.getByRole('grid', { name: 'Laps' }).waitFor()
    await wait(1500)
    const { social, community, tracks } = await season()
    const say = await page.evaluate(async ({ tracks, RECORDINGS, LAPS }) => {
      const db = await new Promise((ok, no) => { const q = indexedDB.open('pacer'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }), of = (q) => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
      const [rec] = await of(db.transaction('sessions').objectStore('sessions').getAll()), c = await of(db.transaction('cache').objectStore('cache').get(rec.id))
      const size = (v) => (ArrayBuffer.isView(v) ? v.byteLength : v && typeof v === 'object' ? Object.values(v).reduce((n, x) => n + size(x), 8) : typeof v === 'string' ? 2 * v.length : 8), was = size(c)
      const pad = new Float64Array(Math.max(0, 3e6 - was) / 8).map((_, i) => Math.sin(i))   // a real recording's is a few MB (store/sessions.ts)
      for (let i = 0; i < RECORDINGS; i++) {
        const tx = db.transaction(['sessions', 'cache'], 'readwrite'), key = `GX${String(100 + i).padStart(6, '0')}`, date = rec.date - i * 3.1 * 864e5, id = `${key}:${rec.bytes}:${date}`, cached = i < 60, best = 41 + (i * 7 % 31) / 10
        const lapTimes = Array.from({ length: LAPS }, (_, n) => best + (n * 5 % 13) / 9)
        tx.objectStore('sessions').put({ ...rec, id, key, name: key, date, wall: date, savedAt: rec.savedAt - i * 1e6, cached, track: tracks[i % tracks.length], provisional: false, lapCount: LAPS, lapTimes, fastestS: best, chapters: rec.chapters.map((x) => ({ ...x, name: x.name.replace('9001', String(1000 + i)), handle: undefined })) })
        if (cached) tx.objectStore('cache').put({ ...c, id, session: { ...c.session, key, name: key, pad } })
        await new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = () => no(tx.error) })
      }
      db.close()
      return `a kept session: ${(was / 1e6).toFixed(2)} MB, padded to 3`
    }, { tracks, RECORDINGS, LAPS })
    console.log(say)
    // In parts: a message of a few MB each.
    const fill = async (name, store, rows, n) => { for (let i = 0; i < rows.length; i += n) await page.evaluate(async ({ name, store, rows }) => {
      const db = await new Promise((ok, no) => { const q = indexedDB.open(name); q.onupgradeneeded = () => q.result.createObjectStore('records', { keyPath: ['c', 'id'] }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) })
      const tx = db.transaction(store, 'readwrite')
      for (const r of rows) tx.objectStore(store).put(r)
      await new Promise((ok, no) => { tx.oncomplete = ok; tx.onabort = () => no(tx.error) })
      db.close()
    }, { name, store, rows: rows.slice(i, i + n) }) }
    await fill('pacer', 'social', social, 100)
    await fill('pacer-community', 'records', community, 400)
  }
  // The films of the pair are made and the posters drawn once: what is measured is a browser that was used before.
  for (const r of ['#/', '#/library', '#/compare/s156/s1']) { await page.goto('about:blank'); await page.goto(url + r); await wait(r === '#/library' ? 8000 : 25_000) }
  await ctx.close()
}

/** In every page: the long tasks, and the frames when asked. */
const watch = () => {
  window.__long = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  window.__until = (f, ms = 90_000) => new Promise((ok, no) => { const from = performance.now(), look = () => { let v; try { v = f() } catch { v = false } if (v) requestAnimationFrame(() => ok(performance.now())); else if (performance.now() - from > ms) no(new Error('not within the time')); else requestAnimationFrame(look) }; look() })
  window.__drawn = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = e.getBoundingClientRect(); if (r.width < 100 || r.height < 100 || r.top > innerHeight || r.bottom < 0) continue; if (e.tagName !== 'CANVAS') { if (e.naturalWidth || e.readyState >= 2) return true; continue } if (!e.width) continue; const c = (window.__c ??= new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true })); c.clearRect(0, 0, 8, 8); c.drawImage(e, 0, 0, 8, 8); if (c.getImageData(0, 0, 8, 8).data.some((v, i) => i % 4 === 3 && v > 20)) return true } return false }
  window.__scroll = async (px, n) => { const gaps = []; let was = await new Promise(requestAnimationFrame); for (let i = 0; i < n; i++) { scrollBy(0, px); const t = await new Promise(requestAnimationFrame); gaps.push(t - was); was = t } return gaps }
}
/** From `act` until `f` holds in the page; the long tasks within. */
async function timed(page, act, f, arg) {
  const t0 = await page.evaluate(() => performance.now())
  const done = page.evaluate(`window.__until(() => (${f})(${JSON.stringify(arg)}))`)
  await act()
  const t1 = await done, long = await page.evaluate(([a, b]) => window.__long.filter(([s, d]) => s + d > a && s < b).map(([, d]) => d), [t0, t1])
  return { ms: t1 - t0, blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) }
}
const goTo = (page, hash) => () => page.evaluate((h) => { location.hash = h }, hash)
const fresh = async (page, hash, f, arg) => {
  await page.goto('about:blank')
  await page.goto(url + hash, { waitUntil: 'commit' })
  const t = await page.evaluate(`window.__until(() => (${f})(${JSON.stringify(arg)}))`), long = await page.evaluate(() => window.__long.map(([, d]) => d))
  return { ms: t, blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) }
}
const has = (sel) => `() => document.querySelector(${JSON.stringify(sel)})`   // the page's own policy forbids eval: a step's question goes in as text

const STEPS = {
  home: async (page) => {
    const first = await fresh(page, '#/', () => window.__drawn('article canvas, article img, article video'))
    await wait(2500)
    const from = await page.evaluate(() => performance.now()), gaps = await page.evaluate(() => window.__scroll(45, 300)), long = await page.evaluate((a) => window.__long.filter(([s]) => s > a).map(([, d]) => d), from)
    return { 'home first picture': first, 'home scroll': { ms: Math.max(...gaps), dropped: gaps.reduce((n, g) => n + Math.max(0, Math.round(g / 16.7) - 1), 0), blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) } }
  },
  me: async (page) => { await fresh(page, '#/about', has('main h1')); await wait(800); return { 'me': await timed(page, goTo(page, '#/me?laps'), () => location.hash === '#/me?laps' && document.querySelectorAll('main a[href*="#/lap/season-"]').length > 5) } },
  library: async (page) => {
    await fresh(page, '#/about', has('main h1')); await wait(800)
    const opened = await timed(page, goTo(page, '#/library'), has('.lib-poster canvas, .lib-poster svg, .lib-poster img'))
    await wait(1500)
    const search = page.getByRole('searchbox').first(), typed = await search.count() ? await timed(page, () => search.fill('GX000105'), () => document.querySelectorAll('.lib-poster').length === 1) : null
    return { library: opened, ...(typed ? { 'library search': typed } : {}) }
  },
  search: async (page) => {
    await fresh(page, '#/about', has('main h1')); await wait(800)
    const explore = await timed(page, goTo(page, '#/explore'), () => location.hash === '#/explore' && document.querySelectorAll('main a[href*="#/lap/"], main a[href*="#/track/"]').length > 3)
    await timed(page, goTo(page, '#/search'), has('main input'))
    await wait(500)
    const box = page.locator('main input').first(); await box.focus()
    const from = await page.evaluate(() => { window.__slow = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown' || e.name === 'input') window.__slow.push(e.duration) }).observe({ type: 'event', durationThreshold: 16 }); return performance.now() })
    await page.keyboard.type('quillmere', { delay: 90 })
    const t = await page.evaluate(() => window.__until(() => document.querySelector('main a[href*="quillmere"]'))), slow = await page.evaluate(() => Math.max(0, ...window.__slow)), long = await page.evaluate((a) => window.__long.filter(([s]) => s > a).map(([, d]) => d), from)
    return { explore, 'search typing': { ms: t - from - 9 * 90, key: slow, blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) } }
  },
  track: async (page) => { await fresh(page, '#/about', has('main h1')); await wait(800); return { track: await timed(page, goTo(page, '#/track/quillmere'), () => document.querySelectorAll('main ol li, main table tr, main [role=listitem]').length > 5) } },
  studio: async (page) => {
    await fresh(page, '#/about', has('main h1')); await wait(800)
    const ready = () => { const v = [...document.querySelectorAll('video')]; return v.length === 2 && v.every((x) => x.readyState >= 3) && window.__drawn('main canvas') && document.querySelector('.cs-add') }
    return { 'studio ready': await timed(page, goTo(page, '#/compare/s156/s1'), ready) }
  },
  picker: async (page) => {
    await fresh(page, '#/compare/s156/s1', has('.cs-add')); await wait(3000)
    const add = page.getByRole('button', { name: 'Add a lap' }).first()
    const opened = await timed(page, () => add.click(), () => document.querySelectorAll('.cp .cp-row').length > 3)
    const whole = await page.evaluate(async () => { const from = performance.now(); let n = -1, at = from; while (performance.now() - at < 1500 && performance.now() - from < 40_000) { const m = document.querySelectorAll('.cp .cp-row').length; if (m !== n) { n = m; at = performance.now() } await new Promise((ok) => setTimeout(ok, 30)) } return { at: at - from, long: window.__long.filter(([s]) => s > from).map(([, d]) => d) } })
    const filter = await timed(page, () => page.locator('.cp input').fill('season'), () => [...document.querySelectorAll('.cp .cp-row b')].every((b) => /season|you/i.test(b.textContent)))
    return { 'picker open': opened, 'picker whole': { ms: opened.ms + whole.at, blocked: whole.long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...whole.long) }, 'picker filter': filter }
  },
  messages: async (page) => { await fresh(page, '#/about', has('main h1')); await wait(800); return { messages: await timed(page, goTo(page, '#/messages'), () => document.querySelectorAll('main a[href*="#/messages/"]').length > 3), comparisons: await timed(page, goTo(page, '#/analysis'), () => location.hash === '#/analysis' && document.querySelectorAll('main a[href*="#/analysis/"]').length > 3) } },
  start: async (page) => {
    await fresh(page, '#/about', has('main h1')); await wait(800)
    const compare = await timed(page, goTo(page, '#/compare'), has('.cv-card'))
    await wait(700)
    const mine = await timed(page, () => page.getByRole('button', { name: 'Pick two laps' }).click(), () => [...document.querySelectorAll('.cp-tracks button')].some((b) => /My recordings/.test(b.textContent)))
    return { 'compare page': compare, 'my recordings to pick': mine }
  },
  activity: async (page) => { await fresh(page, '#/about', has('main h1')); await wait(800); return { activity: await timed(page, goTo(page, '#/activity'), () => location.hash === '#/activity' && document.querySelectorAll('main li').length > 5), 'open a chat': await timed(page, goTo(page, '#/messages/th-season-3'), () => /Line 19 of chat 3/.test(document.querySelector('main').textContent)) } },
  like: async (page) => {
    await fresh(page, '#/', () => window.__drawn('article canvas, article img, article video')); await wait(2500)
    const b = page.getByRole('article').first().getByRole('button', { name: /^Like, / }), was = await b.getAttribute('aria-pressed')
    const seen = await timed(page, () => b.click(), (was) => document.querySelector('article button[aria-label^="Like, "], article button[aria-pressed]').getAttribute('aria-pressed') !== was, was), from = await page.evaluate(() => performance.now())
    await wait(1500)
    const long = await page.evaluate((a) => window.__long.filter(([s]) => s > a - 200).map(([, d]) => d), from)
    return { like: { ms: seen.ms, blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) } }
  },
  /** What the page does by itself once it is open and nobody touches it: ten seconds of it. */
  rest: async (page) => { await fresh(page, '#/', () => window.__drawn('article canvas, article img, article video')); await wait(12_500); const long = await page.evaluate(() => window.__long.map(([, d]) => d)); return { 'home, left alone': { blocked: long.reduce((n, d) => n + d - 50, 0), longest: Math.max(0, ...long) } } },
  round: async (page) => {
    await fresh(page, '#/', () => window.__drawn('article canvas, article img, article video')); await wait(1500)
    const to = ['#/explore', '#/me', '#/messages', '#/track/quillmere', '#/'], ms = [], blocked = []
    for (const h of [...to, ...to]) { const r = await timed(page, goTo(page, h), (h) => location.hash === h && !document.querySelector('main [aria-busy=true]') && document.querySelectorAll('main a').length > 4, h); ms.push(r.ms); blocked.push(r.blocked); await wait(700) }
    return { 'page to page (mean of the second round)': { ms: ms.slice(5).reduce((a, b) => a + b) / 5, blocked: blocked.slice(5).reduce((a, b) => a + b) } }
  },
  memory: async (page, ctx) => {
    const c = await ctx.newCDPSession(page), at = async () => { for (let i = 0; i < 3; i++) { await c.send('HeapProfiler.collectGarbage'); await wait(100) } const { metrics } = await c.send('Performance.getMetrics'), of = (n) => metrics.find((m) => m.name === n).value; return [of('JSHeapUsedSize') / 1e6, of('Nodes')] }
    await c.send('Performance.enable')
    await page.goto('about:blank'); await page.goto(url + '#/')
    let one
    for (let i = 1; i <= 10; i++) { for (const r of ['#/', '#/library', '#/explore', '#/track/quillmere', '#/compare/s156/s1', '#/messages', '#/me', '#/about']) { await page.evaluate((h) => { location.hash = h }, r); await wait(600) } if (i === 1) one = await at() }
    const ten = await at()
    return { 'memory after 10 rounds': { ms: 0, 'heap MB, round 1': one[0], 'heap MB, round 10': ten[0], 'nodes 1': one[1], 'nodes 10': ten[1] } }
  },
}

const out = {}, end = async (code) => { server.kill(); await wait(200); rmSync(root, { recursive: true, force: true }); process.exit(code) }
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => void end(130))
try {
  if (!existsSync(join(seeded, 'filled'))) { await seed(); writeFileSync(join(seeded, 'filled'), '') }
  console.log(`load ${loadavg().map((n) => n.toFixed(1)).join(' ')}`)
  for (const cpu of CPU) for (const [name, step] of Object.entries(STEPS)) {
    if (only.length && !only.includes(name)) continue
    if (name === 'memory' && cpu !== CPU[0]) continue
    for (let i = 0; i < (name === 'memory' ? 1 : ROUNDS); i++) {
      const dir = join(root, `run`)
      rmSync(dir, { recursive: true, force: true }); cpSync(seeded, dir, { recursive: true })
      const ctx = await open(dir)
      try {
        await ctx.addInitScript(watch)
        const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
        page.setDefaultTimeout(100_000)
        page.on('pageerror', (e) => console.log(`  page error: ${e.message}`))
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
        await cdp.send('Performance.enable', { timeDomain: 'threadTicks' })   // the page's own thread, not what else this Mac does: compare builds by it
        if (traces && !i) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start') }
        const got = await step(page, ctx), { metrics } = await cdp.send('Performance.getMetrics')
        got[`${name}, all of it`] = { 'thread ms': metrics.find((m) => m.name === 'TaskDuration').value * 1000 }
        if (pictures && !i) await page.screenshot({ path: join(pictures, `${name}-${cpu}x.png`) })
        for (const [k, v] of Object.entries(got)) for (const [m, n] of Object.entries(v)) ((out[`${cpu}x`] ??= {})[k] ??= {})[m] = [...(out[`${cpu}x`][k][m] ?? []), n]
        if (traces && !i) writeFileSync(join(traces, `${name}-${cpu}x.cpuprofile`), JSON.stringify((await cdp.send('Profiler.stop')).profile))
      } catch (e) { console.log(`  ${name} ${cpu}x: ${String(e.message).split('\n')[0]}`) } finally { await ctx.close() }
    }
  }
  const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
  for (const [cpu, rows] of Object.entries(out)) { console.log(`\n${cpu}  (median of ${ROUNDS}; load ${loadavg()[0].toFixed(1)})`); for (const [k, v] of Object.entries(rows)) console.log(`  ${k.padEnd(42)}${Object.entries(v).map(([m, a]) => `${m} ${Math.round(mid(a))}`).join('  ')}`) }
  if (after('--out', '')) writeFileSync(after('--out', ''), JSON.stringify({ load: loadavg(), out }, null, 1))
  await end(0)
} catch (e) { console.error(e); await end(1) }
