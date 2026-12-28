// A phone of five years ago (SRV-99), one person's way through the app in one browser: opened from a link, a lap with its film, Compare, a minute of Home, a comment, Activity, back, and ten laps. NOT a phone:
// Chrome of this machine with the page's own threads `--cpu` times slower behind a slow line (line.mjs) that speaks HTTP/2 as Cloudflare does (front.mjs); films are decoded at the machine's own speed, and memory is what Chrome holds here.
//   PACER_SERVER=before=http://127.0.0.1:8801,after=http://127.0.0.1:8800 node scripts/online/oldphone.mjs [--times 3] [--cpu 6] [--mbit 4] [--minute 60] [--laps 10] [--only open,lap,compare,home,comment,activity,back,ten] [--json <file>] [--profile <folder>]
// The server is one that quick.mjs has filled (`--only messages --times 1`). A row a step: what was asked for is there and answers; the longest the page stood still, and all beyond 50 ms of each; beside it `ruler`, the
// time a piece of work that never changes took just before, for another machine's figures are read by it; bytes over the line and questions; frames while it scrolls or plays. `--only` leaves out figures, not steps.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { FLAGS, front } from './front.mjs'
import { line } from './line.mjs'

const args = process.argv.slice(2), has = (k) => args.includes(k), of = (k, d) => (has(k) ? args[args.indexOf(k) + 1] : d), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const times = Number(of('--times', 3)), cpu = Number(of('--cpu', 6)), mbit = Number(of('--mbit', 4)), minute = Number(of('--minute', 60)), laps = Number(of('--laps', 10)), only = of('--only', '').split(',').filter(Boolean), folder = of('--profile', '')
const servers = (process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').split(',').map((s) => { const [, name = 'now', url] = /^(?:(\w+)=)?(.+)$/.exec(s); return { name, url: url.replace(/\/$/, '').replace('127.0.0.1', 'localhost') } })
const middle = (xs) => { const l = xs.filter((x) => x !== undefined && x !== null).sort((a, b) => a - b); return l.length ? l[l.length >> 1] : undefined }

/** In every page from its first line on: what stood still, from when; each press, how long until the page showed anything of it. */
function watch() {
  if (window.__o) return
  const o = (window.__o = { long: [], events: [], gaps: [], on: false, last: 0 })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) o.long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) o.events.push([e.startTime, e.duration, e.name]) }).observe({ type: 'event', durationThreshold: 16, buffered: true })
  const f = (t) => { if (o.on && o.last) o.gaps.push(t - o.last); o.last = t; requestAnimationFrame(f) }
  requestAnimationFrame(f)
  o.ruler = () => { const t = performance.now(); let s = 0; const m = new Map(); for (let i = 0; i < 60_000; i++) { m.set(`k${i % 997}`, (s = (s * 31 + i) % 1_000_003)); s += Math.sqrt(i) } return performance.now() - t + (s < 0 ? 1 : 0) }
}
async function person(server, k) {
  const h2 = await front(server.url), l = await line(server.url, { into: h2.into, down: mbit * 1e6, up: (mbit * 1e6) / 4, ms: 150 }), rows = {}
  l.url = l.url.replace('http:', 'https:')
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...FLAGS, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--js-flags=--expose-gc'] })
  try {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB' })
    const ask = async (at, ...a) => (await (await ctx.request.post(`${server.url}/api/${at}`, { data: Object.fromEntries(a.map((v, i) => [i, v])), headers: { Origin: server.url } })).json()).value
    // Signed in, by the slow line's own address.
    await ctx.request.post(`${l.url}api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: l.url.slice(0, -1) } })
    const first = async (h) => (await ask('social/userLaps', h)).items[0].id, [a, b] = [await first('quick_1'), await first('quick_2')], feed = []; for (let at = null, n = 0; n < 6 && feed.length < laps + 2; n++) { const p = await ask('social/feed', at); feed.push(...p.items.map((x) => x.id)); if (!(at = p.next)) break }
    await ctx.addInitScript(watch)
    // Of a server on this machine Chrome learns nothing about a line: it says what a phone behind this one would hear.
    await ctx.addInitScript((downlink) => Object.defineProperty(navigator, 'connection', { value: Object.assign(new EventTarget(), { saveData: false, effectiveType: '4g', downlink, rtt: 150 }) }), mbit)
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] })
    page.setDefaultTimeout(60_000)
    page.on('pageerror', (e) => console.log(`     thrown in the page: ${e.message.split('\n')[0]}`))
    let asked = 0, api = 0
    ctx.on('request', (r) => { asked++; if (/\/api\//.test(r.url())) api++ })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    const now = () => page.evaluate(() => performance.now())
    /** One step: `do_` does it and may answer with more figures. */
    const step = async (name, do_, fresh = false) => {
      const wants = !only.length || only.includes(name), ruler = fresh ? 0 : middle(await page.evaluate(() => [0, 1, 2].map(() => __o.ruler()))), bytes = l.down.bytes, n = asked, q = api, from = fresh ? 0 : await now()
      if (wants && folder && k === 0) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start') }
      const more = (await do_(from)) ?? {}
      if (wants && folder && k === 0) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `${name}-${server.name}.cpuprofile`), JSON.stringify((await cdp.send('Profiler.stop')).profile)) }
      const seen = await page.evaluate((from) => ({ long: __o.long.filter(([t]) => t >= from).map((x) => x[1]), worst: Math.max(0, ...__o.events.filter(([t]) => t >= from).map((x) => x[1])), ruler: __o.ruler() }), from)
      if (wants) rows[name] = { ...more, still: Math.round(Math.max(0, ...seen.long)), over: Math.round(seen.long.reduce((s, d) => s + d - 50, 0)), answer: seen.worst, ruler: Math.round(ruler || seen.ruler), kb: Math.round((l.down.bytes - bytes) / 1000), asked: asked - n, api: api - q }
    }
    /** From the finger's coming up to `sel` being there, ms. */
    const press = async (on, sel, at = page.locator(on).filter({ visible: true }).first()) => {
      await at.scrollIntoViewIfNeeded(); await wait(400)
      const box = await at.boundingBox(), p = [box.x + box.width / 2, box.y + Math.min(box.height / 2, 300)], from = await now()
      await touch('touchStart', p); await wait(50); await touch('touchEnd')
      await page.locator(sel).filter({ visible: true }).first().waitFor()
      return Math.round((await now()) - from - 50)
    }
    /** Frames shown of those there could be, %, and the longest between two. */
    const frames = async (f) => {
      await page.evaluate(() => { __o.gaps = []; __o.last = 0; __o.on = true })
      await f()
      const g = await page.evaluate(() => { __o.on = false; return __o.gaps }), s = g.reduce((x, y) => x + y, 0) / 1000
      return { fps: Math.round(g.length / s), gap: Math.round(Math.max(0, ...g)) }
    }
    /** Of each film that is there: pictures shown a second, and how far it ran. */
    const films = async (sel, s) => {
      await page.evaluate((sel) => { __o.films = [...document.querySelectorAll(sel)].filter((v) => v.checkVisibility() && v.readyState > 0).map((v) => { const q = v.getVideoPlaybackQuality(); return [v, q.totalVideoFrames - q.droppedVideoFrames, v.currentTime] }) }, sel)
      const f = await frames(() => wait(s * 1000)), is = await page.evaluate((s) => __o.films.map(([v, n, t]) => { const q = v.getVideoPlaybackQuality(), ran = v.currentTime - t; return [Math.round((q.totalVideoFrames - q.droppedVideoFrames - n) / s), (ran < -1 ? ran + v.duration : ran).toFixed(1), `${v.videoWidth}x${v.videoHeight}`] }), s)
      return { ...f, films: is.map((x) => x[0]).join('+'), ran: is.map((x) => x[1]).join('+'), size: is.map((x) => x[2]).join('+') }
    }
    const plays = (sel, n = 1) => page.waitForFunction(([sel, n]) => [...document.querySelectorAll(sel)].filter((v) => !v.paused && v.currentTime > 0.1).length >= n, [sel, n], { polling: 100 })
    const fling = async (by = -420) => { await touch('touchStart', [195, by < 0 ? 640 : 220]); for (let j = 1; j <= 10; j++) { await touch('touchMove', [195, (by < 0 ? 640 : 220) + (by * j) / 10]); await wait(8) } await touch('touchEnd') }

    await step('open', async () => {
      await page.goto(`${l.url}#/lap/${a}`, { waitUntil: 'commit' })
      await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length)
      const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0].startTime)
      await page.locator('.ls-foot').waitFor(); const read = await now()
      // As a finger does: where it is, as soon as it is there; the page may still grow.
      const at = await (await page.waitForFunction(() => { const b = document.querySelector('main .lp-acts button[aria-pressed]'), q = b?.getBoundingClientRect(); if (!q?.width) return false; const x = q.x + q.width / 2, y = q.y + q.height / 2; __o.was = b.getAttribute('aria-pressed'); return y < innerHeight && b.contains(document.elementFromPoint(x, y)) && [x, y] }, undefined, { polling: 30 })).jsonValue()
      await touch('touchStart', at); await wait(50); await touch('touchEnd')
      await page.waitForFunction(() => document.querySelector('main .lp-acts button[aria-pressed]').getAttribute('aria-pressed') !== __o.was, undefined, { polling: 30 })
      return { paint: Math.round(paint), there: Math.round(read), pressed: Math.round(await now()) }
    }, true)
    await step('lap', async () => { await plays('.ls-pic video'); const there = Math.round(await now()); return { there, ...await films('.ls-pic video', 6) } })
    await step('compare', async () => {
      // The lap's own link where it leads to that pair (which one it is held to is for the store to say); one pair put in the place of another while it runs stands still.
      const pair = `#/compare/${b}/${a}`, from = await now(), there = await page.locator(`main a[href^="${pair}"]`).count() ? await press(`main a[href^="${pair}"]`, '.cmp .now') : (await page.evaluate((h) => { location.hash = h }, pair), await page.locator('.cmp .now').first().waitFor(), Math.round((await now()) - from))
      await plays('.cmp-film video', 2); return { there, ...await films('.cmp-film video', 5) } })
    await wait(3000)
    await step('home', async () => {
      const there = await press('#nav a[href="#/"]:not(.nav-brand), #topbar a[href="#/"]', 'article .fd-facts')
      await wait(2500)
      const f = await frames(async () => { for (const end = Date.now() + minute * 1000; Date.now() < end;) { for (let i = 0; i < 5; i++) { await fling(); await wait(700) } await wait(1500) } })
      return { there, ...f, laps: await page.locator('article').count(), y: await page.evaluate(() => Math.round(scrollY)) }
    })
    await step('comment', async () => {
      await page.evaluate((h) => { location.hash = h }, `#/lap/${b}`); await page.locator('.ls-foot').waitFor(); await wait(1500)
      const from = await now(), field = page.locator('main textarea, main .cm [contenteditable]').first()
      await page.locator('main .lp-acts').first().waitFor()
      if (!(await field.count())) await page.locator('main .lp-acts').getByRole('button', { name: /comment/i }).or(page.locator('main .lp-acts').getByRole('link', { name: /comment/i })).first().tap()
      const box = page.locator('textarea:visible').first(); await box.waitFor(); await box.tap(); const open = Math.round((await now()) - from)
      await page.evaluate(() => { __o.events = [] })
      for (const c of 'late on the brakes') { await page.keyboard.press(c === ' ' ? 'Space' : c); await wait(150) }
      await wait(500); const letter = await page.evaluate(() => Math.max(16, ...__o.events.map((e) => e[1])))
      const words = `late on the brakes`, had = await page.getByText(words, { exact: true }).count(), at = await now()
      await page.getByRole('button', { name: /^(send|post|comment)$/i }).filter({ visible: true }).last().tap()
      await page.waitForFunction(([w, n]) => [...document.querySelectorAll('p, span, q, div')].filter((e) => !e.childElementCount && e.textContent.trim() === w).length > n, [words, had], { polling: 50 })
      return { there: open, letter, sent: Math.round((await now()) - at) }
    })
    await wait(1500)
    await step('activity', async () => { await page.keyboard.press('Escape'); await page.evaluate(() => { location.hash = '#/' }); await page.locator('#topbar .activity').waitFor(); await wait(1500); await page.evaluate(() => scrollTo(0, 0)); await wait(800); return { there: await press('#topbar .activity', '.ac ol li') } })
    await wait(1500)
    await step('back', async () => { const at = await now(); await page.evaluate(() => history.back()); await page.locator('article .fd-facts').first().waitFor(); return { there: Math.round((await now()) - at) } })
    const held = async () => {
      await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('Performance.enable')
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
      const pid = (await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').map((p) => p.id), rss = (id) => { try { return Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${id}/smaps_rollup`, 'utf8'))?.[1] ?? 0) / 1000 } catch { return 0 } }
      return { heap: Math.round(m.JSHeapUsedSize / 1e6), nodes: m.Nodes, listeners: m.JSEventListeners, mb: Math.round(Math.max(0, ...pid.map(rss))) }
    }
    const was = await held(), on = []
    await step('ten', async () => { const all = []; for (const id of [a, b, ...feed.filter((x) => x !== a && x !== b)].slice(0, laps)) { const t = await now(); await page.evaluate((h) => { location.hash = h }, `#/lap/${id}`); await page.waitForFunction((id) => location.hash.includes(id) && !!document.querySelector('.ls-foot'), id)   /* never the element itself: Playwright holds what is answered, and with it the page that was closed */; await wait(300); await page.locator('.ls-foot').waitFor(); all.push((await now()) - t - 300); await wait(3000); await fling(); await wait(1200); if (all.length % 5 === 0) on.push(await held()) } return { there: Math.round(middle(all)) } })
    if (rows.ten) Object.assign(rows.ten, Object.fromEntries(Object.keys(was).map((k) => [k, [was, ...on].map((x) => x[k]).join('>')])))
    return rows
  } catch (e) { if (of('--look')) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: of('--look') }).catch(() => {}); throw e } finally { l.close(); await browser.close() }
}
/** Something in the person's Activity: a lap of theirs that forty said something of. */
async function fill(server) {
  process.env.PACER_SERVER = server.url
  const { as } = await import(`../../../server/scripts/client.mjs?old${server.name}`), me = await as('quick_me')
  if ((await me.ask('social/activity', null)).items.length > 9) return
  const d = await me.ask('social/post', (await me.ask('social/userLaps', 'quick_1')).items[0].id), { openMs: _, ...trace } = d.trace, lap = await me.ask('social/share', { track: { id: d.track.id }, lapTimeS: trace.t.at(-1), trace, vehicleClass: d.vehicleClass, conditions: 'Dry', caption: '', visibility: 'public' })
  for (let i = 0; i < 40; i++) { const who = await as(`quick_fan_${i % 14}`); if (i < 14) await who.ask('social/like', lap.id); else if (i < 28) await who.ask('social/follow', 'quick_me'); else await who.ask('social/comment', lap.id, `Word ${i}: which gear in the hairpin?`) }
}
for (const s of servers) await fill(s)
const all = {}
for (let k = 0; k < times; k++) for (const s of servers) { try { const r = await person(s, k); (all[s.name] ??= []).push(r); console.log(`     ${s.name} ${k + 1} of ${times}: ${Object.entries(r).map(([n, x]) => `${n} ${x.there} ms, still ${x.still}`).join(' · ')}`) } catch (e) { console.log(`     ${s.name} ${k + 1}: ${e.message.split('\n').slice(0, 4).join(' | ')}`) } }
for (const n of Object.keys(Object.values(all)[0]?.[0] ?? {})) for (const s of servers) {
  const l = (all[s.name] ?? []).map((r) => r[n]).filter(Boolean), keys = [...new Set(l.flatMap(Object.keys))]
  console.log(`${n.padEnd(9)}${servers.length > 1 ? s.name.padEnd(8) : ''}${keys.map((k) => `${k} ${typeof l[0][k] === 'number' ? middle(l.map((x) => x[k])) : l.map((x) => x[k])[l.length >> 1]}`).join('  ')}`)
}
if (of('--json')) writeFileSync(of('--json'), JSON.stringify(all))
process.exit(0)
