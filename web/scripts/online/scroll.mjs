// Where the time goes while a page is scrolled (SRV-96): what quick.mjs counts as a lost frame, beside what Chrome's own compositor says it showed, and the work of each thread by name. The same
// slow Chrome as there (a page thread `--cpu` times slower, NOT a phone). Beside the app's pages two that hold nothing of ours, as tall: `plain` (grey boxes) and `pictures` (the same with stills).
//   PACER_SERVER=before=http://127.0.0.1:8801,after=http://127.0.0.1:8800 npx tsx scripts/online/scroll.mjs [--only explore,lap,home,plain,pictures] [--times 3] [--cpu 6] [--again] [--no-gl] [--trace <folder>] [--detail]
//   --check: instead, whether a lap scrolled away from its film is at rest, and a finger that scrolls loads no page (fails where not)
//   --chip: through Chrome's graphics path, played by the processor (Mesa's llvmpipe): the page's thread does what it does on a phone, and only drawing is slow. Without it Chrome copies every canvas at each frame, a phone does not: half of that thread's work on Home and Explore is this machine's (SRV-96).
//   --again: a browser that was here before. --no-gl: the made-up laps' stills cannot be drawn (their lines stand there). --detail: the events of each thread, longest first. --profile: the scripts' own stacks in the traces too.
// The server is one that quick.mjs has filled. The line is not slowed: what is asked here is what drawing costs.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const args = process.argv.slice(2), has = (k) => args.includes(k), of = (k, d) => (has(k) ? args[args.indexOf(k) + 1] : d), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const only = of('--only', 'explore,lap,home,plain,pictures').split(','), times = Number(of('--times', 3)), cpu = Number(of('--cpu', 6)), folder = of('--trace', '')
const servers = (process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').split(',').map((s) => { const [, name = 'now', url] = /^(?:(\w+)=)?(.+)$/.exec(s); return { name, url: url.replace(/\/$/, '').replace('127.0.0.1', 'localhost') } })
const PLAIN = ['plain', 'pictures', 'canvases', 'bitmaps']
const middle = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1]
const CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking', 'disabled-by-default-devtools.timeline.stack', 'cc', 'benchmark', 'viz', 'gpu', 'toplevel', 'blink', '__metadata']

function plain(what) {
  const pictures = what === 'pictures'
  document.documentElement.style.background = '#0b0b0d'
  const cv = document.createElement('canvas'); cv.width = 720; cv.height = 960
  const g = cv.getContext('2d'), urls = []
  for (let k = 0; k < 24 && pictures; k++) { const p = g.createLinearGradient(0, 0, 720, 960); p.addColorStop(0, `hsl(${k * 15} 60% 30%)`); p.addColorStop(1, `hsl(${k * 40} 60% 60%)`); g.fillStyle = p; g.fillRect(0, 0, 720, 960); for (let i = 0; i < 900; i++) { g.fillStyle = `hsl(${i * 7} 50% 50%)`; g.fillRect((i * 97) % 720, (i * 57) % 960, 22, 14) } urls.push(cv.toDataURL('image/jpeg', 0.84)) }
  document.body.innerHTML = `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2px">${Array.from({ length: 90 }, (_, i) => (pictures ? `<img decoding="async" style="width:100%;aspect-ratio:3/4;object-fit:cover" src="${urls[i % 24]}">` : `<div style="aspect-ratio:3/4;background:#222;color:#fff">${i}</div>`)).join('')}</div>`
  if (what !== 'canvases' && what !== 'bitmaps') return
  // Six still canvases as large as Home's, and one dot that moves at every frame.
  for (const [k, box] of [...document.querySelectorAll('div > div')].slice(0, 90).entries()) if (k % 15 === 4) {
    const c = document.createElement('canvas'); c.width = 780; c.height = 480; c.style.cssText = 'width:100%;height:100%'
    if (what === 'canvases') { const x = c.getContext('2d'); x.fillStyle = '#a30'; x.fillRect(9, 9, 400, 300) } else { const o = new OffscreenCanvas(780, 480), x = o.getContext('2d'); x.fillStyle = '#a30'; x.fillRect(9, 9, 400, 300); c.getContext('bitmaprenderer').transferFromImageBitmap(o.transferToImageBitmap()) }
    box.replaceChildren(c)
  }
  const dot = document.createElement('i'); dot.style.cssText = 'position:fixed;left:0;top:0;width:9px;height:9px;background:#fff;will-change:transform'; document.body.append(dot)
  const go = (t) => { dot.style.transform = `translateX(${(t / 9) % 300}px)`; requestAnimationFrame(go) }; requestAnimationFrame(go)
}

/** `--keep`: without a graphics chip Chrome copies every 2D canvas of the page again at each commit, moved or not (`canvases` against `bitmaps`). Here each is drawn aside and handed over only when it was drawn on. */
function keep() {
  const get = HTMLCanvasElement.prototype.getContext, had = new WeakMap(), dirty = new Set()
  const flush = () => { for (const o of dirty) { dirty.delete(o); if (o.aside.width && o.aside.height) void createImageBitmap(o.aside).then((b) => o.shown.transferFromImageBitmap(b)) } }
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    if (kind !== '2d' || !this.isConnected) return get.call(this, kind, ...more)
    let o = had.get(this)
    if (!o) {
      const aside = new OffscreenCanvas(this.width, this.height), real = aside.getContext('2d', ...more), canvas = this
      had.set(this, (o = { aside, shown: get.call(this, 'bitmaprenderer') }))
      const touched = () => { if (aside.width !== canvas.width || aside.height !== canvas.height) { aside.width = canvas.width; aside.height = canvas.height } if (!dirty.size) queueMicrotask(flush); dirty.add(o) }
      const calls = {}
      o.c = new Proxy(real, { get: (t, k) => { if (k === 'canvas') return canvas; const v = t[k]; return typeof v === 'function' ? (calls[k] ??= (...a) => { touched(); return v.apply(t, a) }) : v }, set: (t, k, v) => { touched(); t[k] = v; return true } })
    }
    return o.c
  }
}

/** With `--again` one browser for all of its times: it is made ready once. */
const warmed = new Map()
async function look(server, name, k) {
  const flags = ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required', ...(has('--chip') ? ['--enable-gpu', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] : [])]
  const key = `${server.name} ${name}`, was = warmed.get(key), browser = was?.browser ?? await chromium.launch({ channel: 'chrome', headless: true, args: flags })
  try {
    const ctx = was?.ctx ?? await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB' })
    await ctx.request.post(`${server.url}/api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: server.url } })
    const lap = async () => { const r = await ctx.request.post(`${server.url}/api/social/userLaps`, { data: { 0: 'quick_1' }, headers: { Origin: server.url } }); return (await r.json()).value.items[0].id }
    const hash = { explore: '#/explore', home: '#/', lap: name === 'lap' ? `#/lap/${await lap()}` : '' }[name], ours = hash !== undefined
    const open = async () => {
      const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
      page.on('pageerror', (e) => console.log(`     thrown in the page: ${e.message.split('\n')[0]}`))
      if (has('--keep')) await page.addInitScript(keep)
      if (has('--no-gl')) await page.addInitScript(() => { delete window.OffscreenCanvas })
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
      await page.goto(ours ? `${server.url}/${hash}` : 'about:blank')
      if (!ours) await page.evaluate(plain, name)
      else await page.locator({ explore: '.pt', lap: '.ls-foot', home: 'article .fd-facts' }[name]).first().waitFor()
      return { page, cdp }
    }
    if (has('--again') && ours && !was) { warmed.set(key, { browser, ctx }); const p = await open(); await wait(6000); for (let i = 0; i < 8; i++) { await p.page.mouse.wheel(0, 700); await wait(400) }
      // Until the painter has nothing left to draw: what is on the way would be drawn while it is measured.
      for (let was = -1, n = 0; n !== was; await wait(2500)) { was = n; n = await p.page.evaluate(async () => (await (await caches.open('world-pictures')).keys()).length) }
      await p.page.close() }
    const { page, cdp } = await open()
    await wait(name === 'explore' ? 1000 : 4000)
    const events = []
    cdp.on('Tracing.dataCollected', (e) => events.push(...e.value))
    const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok))
    await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: has('--profile') ? [...CATS, 'disabled-by-default-v8.cpu_profiler'] : CATS, excludedCategories: ['*'] } })
    await page.evaluate(() => { const s = (window.__s = { gaps: [], on: true, last: 0 }), f = (t) => { if (s.last) s.gaps.push(t - s.last); s.last = t; if (s.on) requestAnimationFrame(f) }; requestAnimationFrame(f); console.timeStamp('from') })
    const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) })
    for (let i = 0; i < 6; i++) { await touch('touchStart', [195, 640]); for (let j = 1; j <= 10; j++) { await touch('touchMove', [195, 640 - 42 * j]); await wait(8) } await touch('touchEnd'); await wait(600) }
    const { gaps, y, high } = await page.evaluate(() => { __s.on = false; console.timeStamp('to'); return { gaps: __s.gaps, y: scrollY, high: document.documentElement.scrollHeight } })
    await cdp.send('Tracing.end'); await done
    if (folder) { mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `${name}-${server.name}-${k}.json`), JSON.stringify({ traceEvents: events })) }
    const lost = gaps.reduce((s, g) => s + Math.max(0, Math.round(g / 16.67) - 1), 0)
    await page.close()
    return { lost: (100 * lost) / (gaps.length + lost), worst: Math.max(...gaps), y, high, ...read(events) }
  } finally { if (!warmed.has(key) || k === times - 1) await browser.close() }
}

/** Of a trace: the frames Chrome showed, showed in part (the page's thread was late: what moved is there, what changed is not) and did not show; each thread's own time by event, ms. */
function read(events) {
  const names = new Map(), procs = new Map(), stamp = (m) => events.find((e) => e.name === 'TimeStamp' && e.args?.data?.message === m)?.ts, from = stamp('from') ?? 0, to = stamp('to') ?? Infinity
  for (const e of events) { if (e.name === 'thread_name') names.set(`${e.pid}:${e.tid}`, e.args.name); if (e.name === 'process_name') procs.set(e.pid, e.args.name) }
  const frames = { all: 0, part: 0, none: 0 }
  const mine = events.find((e) => e.name === 'TimeStamp')?.pid
  for (const e of events) if (e.name === 'PipelineReporter' && e.ph === 'b' && e.pid === mine && e.ts >= from && e.ts <= to) { const r = e.args?.frame_reporter; if (!r?.affects_smoothness && r?.state !== 'STATE_PRESENTED_ALL' || r.state === 'STATE_NO_UPDATE_DESIRED') continue; frames[r.state === 'STATE_DROPPED' ? 'none' : r.state === 'STATE_PRESENTED_PARTIAL' ? 'part' : 'all']++ }
  const by = new Map(), rows = new Map()
  for (const e of events) if (e.ph === 'X' && e.dur && e.ts + e.dur > from && e.ts < to) { const k = `${e.pid}:${e.tid}`; if (!by.has(k)) by.set(k, []); by.get(k).push(e) }
  const threads = {}, tasks = []
  for (const [k, es] of by) {
    const p = procs.get(Number(k.split(':')[0])) ?? '', t = `${p}/${(names.get(k) ?? k).replace(/\d+$/, '')}`, own = (rows.get(t) ?? rows.set(t, new Map()).get(t)), stack = []
    es.sort((a, b) => a.ts - b.ts || b.dur - a.dur)
    for (const e of es) {
      while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop()
      const up = stack.at(-1)
      if (up) own.set(up.name, own.get(up.name) - e.dur / 1000); else { threads[t] = (threads[t] ?? 0) + e.dur / 1000; if (/CrRendererMain/.test(t)) tasks.push(e.dur / 1000) }
      own.set(e.name, (own.get(e.name) ?? 0) + e.dur / 1000)
      stack.push(e)
    }
  }
  const all = frames.all + frames.part + frames.none
  return { seconds: (to - from) / 1e6, frames: all, none: (100 * frames.none) / all, part: (100 * frames.part) / all, threads, rows, task: Math.max(0, ...tasks) }
}

/** Counted, not timed, so that it says the same on any machine. */
async function check(server) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }), said = []
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB', serviceWorkers: 'block' }), post = async (at, d) => (await ctx.request.post(`${server.url}/api/${at}`, { data: { 0: d }, headers: { Origin: server.url } })).json()
    await post('more/account/local', 'quick_me')
    const { id } = (await post('social/userLaps', 'quick_1')).value.items[0], open = async (hash) => { const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); await page.goto(`${server.url}/${hash}`); return { page, cdp, touch: (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) }) } }
    const lap = await open(`#/lap/${id}`), film = '.ls-pic video', now = () => lap.page.evaluate((f) => document.querySelector(f).currentTime, film), hud = () => lap.page.locator('.ls-hud span').textContent()
    await lap.page.waitForFunction((f) => document.querySelector(f)?.currentTime > 0.3, film)
    await lap.cdp.send('Performance.enable')
    const laid = async () => { const n = async () => (await lap.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'LayoutCount').value, a = await n(), t = await now(); await wait(2000); return [(await n()) - a, (await now()) - t] }
    // The page grows as its parts come: only once it is long enough is it at 1500 px, with nothing that follows the film in sight.
    await lap.page.waitForFunction(() => { scrollTo(0, 1500); return scrollY > 1490 }, null, { polling: 200 }); await wait(2500)
    const old = await hud(), [n, ran] = await laid()
    said.push([ran > 1 && n < 15 && (await lap.page.evaluate(() => scrollY)) > 1490, `a lap scrolled 1500 px away from its film: laid out ${n} times while the film ran ${ran.toFixed(1)} s`])
    await lap.page.evaluate(() => scrollTo(0, 0)); await wait(400)
    said.push([(await hud()) !== old, `back at the film its clock goes on: ${old}, then ${await hud()}`])
    const asked = [], ex = await open('#/explore'), at = async () => { const b = await ex.page.locator('a.pt[href^="#/lap/"]').nth(4).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
    ex.page.on('request', (r) => { if (/\/LapPage-[\w-]+\.js$/.test(r.url())) asked.push(r.url()) })
    await ex.page.locator('a.pt[href^="#/lap/"]').nth(4).waitFor(); await wait(1500)
    let [x, y] = await at()
    await ex.touch('touchStart', [x, y]); for (let k = 1; k <= 10; k++) { await ex.touch('touchMove', [x, y - 30 * k]); await wait(8) } await ex.touch('touchEnd'); await wait(1000)
    said.push([!asked.length && (await ex.page.evaluate(() => scrollY)) > 100, `a finger that scrolls from a lap in Explore: the lap's page asked for ${asked.length} times`]);
    await ex.page.evaluate(() => scrollTo(0, 0)); await wait(700); [x, y] = await at()
    await ex.touch('touchStart', [x, y]); await wait(40); await ex.touch('touchEnd')
    await ex.page.locator('.ls-foot').waitFor({ timeout: 10_000 }).catch(() => {})
    said.push([asked.length === 1 && (await ex.page.locator('.ls-foot').count()) === 1, `a tap on it: asked for ${asked.length} times, and open`])
    // Lines are drawn by a worker: one whose file hangs, or does not come, is not waited for.
    for (const how of ['hangs', 'fails']) {
      const p = await ctx.newPage()
      await p.route(/\/art\.worker-[\w-]+\.js$/, (r) => (how === 'fails' ? r.abort() : undefined))
      await p.goto(`${server.url}/#/explore`)
      await p.locator('a.pt[href^="#/lap/"]').nth(8).waitFor()
      const blank = () => p.evaluate(() => [...document.querySelectorAll('.k-art > canvas')].filter((c) => { const r = c.getBoundingClientRect(); return r.width && r.top < innerHeight && r.bottom > 0 && !c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] }).length)
      await p.evaluate(() => scrollTo(0, 1200))
      const t = Date.now()
      let n, ms = 0
      while ((n = await blank()) && Date.now() - t < 6000) { await wait(50); ms = Date.now() - t }
      const all = await p.locator('.k-art > canvas').count()
      said.push([n === 0 && all > 0 && ms < 2000, `the worker's file ${how}: ${n ? `${n} of the lines in sight are never drawn` : `all lines in sight are drawn after ${ms} ms`} (${all} on the page)`])
      await p.close()
    }
  } finally { await browser.close() }
  for (const [ok, line] of said) console.log(`${ok ? 'ok   ' : 'FAIL '} ${server.name}: ${line}`)
  return said.every(([ok]) => ok)
}
if (has('--check')) process.exit((await Promise.all(servers.map(check))).every(Boolean) ? 0 : 1)

const out = []
for (const name of only) {
 const mine = PLAIN.includes(name) ? servers.slice(0, 1) : servers, seen = new Map(mine.map((s) => [s, []]))
 // In turn, the first of them another each time: what the machine does beside it falls on all.
 for (let k = 0; k < times; k++) for (const s of k % 2 ? [...mine].reverse() : mine) seen.get(s).push(await look(s, name, k))
 for (const [s, all] of seen) {
  const m = (f) => middle(all.map(f)), main = (t) => m((r) => Object.entries(r.threads).filter(([n]) => n.includes(t)).reduce((a, [, v]) => a + v, 0) / r.seconds / 10)
  out.push(`| ${name}${PLAIN.includes(name) ? '' : `, ${s.name}`} | ${[m((r) => r.lost), m((r) => r.worst), m((r) => r.none), m((r) => r.part), main('CrRendererMain'), m((r) => r.task), main('Compositor'), main('Worker'), main('CrGpuMain'), main('VizCompositor'), m((r) => r.y)].map((x) => x.toFixed(0)).join(' | ')} |`)
  if (has('--detail')) for (const [t, own] of [...all[times >> 1].rows].sort((a, b) => [...b[1].values()].reduce((x, y) => x + y, 0) - [...a[1].values()].reduce((x, y) => x + y, 0)).slice(0, 8)) console.log(`${name} ${s.name} ${t}: ${[...own].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([n, v]) => `${n} ${v.toFixed(0)}`).join(', ')}`)
 }
}
console.log(`\n| ${cpu}x${has('--chip') ? ', graphics chip played' : ''}${has('--again') ? ', return' : ''}${has('--no-gl') ? ', no WebGL' : ''}${has('--keep') ? ', canvases kept' : ''} | page's frames lost, % | longest gap, ms | not shown, % | shown in part, % | page's thread, % | its longest task, ms | compositor, % | raster, % | GPU process, % | its display, % | scrolled, px |\n|---|${'---:|'.repeat(11)}\n${out.join('\n')}`)
