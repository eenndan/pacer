// How quick the app feels on a slow phone (SRV-92), measured, as a table. Chrome of this machine made slow, NOT a phone: the page's own thread runs `--cpu` times slower, but films are
// decoded and pictures put together at the machine's own speed, and the line (line.mjs: 1.6 Mbit/s, 150 ms there and back) loses no packets and speaks HTTP/1.1.
//   PACER_SERVER=http://127.0.0.1:8800 PACER_FFMPEG=<ffmpeg> PACER_PYTHON=<python with numpy> node scripts/online/quick.mjs
//   PACER_SERVER=before=http://127.0.0.1:8801,after=http://127.0.0.1:8800 ...     two builds, one visit each in turn: only so are two told apart
//   --only home,lap,watch,compare,recording,explore,messages    --times 5    --cpu 6    --jobs 1    --json <file>    --look <folder for pictures>
//   --minutes 10    instead: goes round the pages for so long at the line's full speed, and says what the page's process holds at each fifth
//   --drop 20       instead: the line is dead for so many seconds in the middle of each page (`--cut`: and what is open breaks off): what the page says, keeps and does after it
//   --order         instead, and a check: on a first visit the app's other files are asked for only once the page's film has come, and the lap beside its page's files
// A server that has been asked once keeps the made-up drivers `quick_…`, their laps and films. `first`: a browser that was never here. `return`: the same one with the app kept.
// The server here speaks HTTP/1.1, six questions at a time, and Cloudflare HTTP/2: each file more costs here what it does not there. A lap's film came 100 ms later for three files more, and over HTTP/2 not at all (SRV-96).
// Each visit takes 15 to 40 s, for a film at 1.6 Mbit/s takes that; with everything asked for some 20 minutes. Figures to read; `--drop` and `--order` fail where the page does.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { line } from './line.mjs'

const args = process.argv.slice(2), has = (k) => args.includes(k), of = (k, d) => (has(k) ? args[args.indexOf(k) + 1] : d), web = fileURLToPath(new URL('../..', import.meta.url))
const PAGES = ['home', 'lap', 'watch', 'compare', 'recording', 'explore', 'messages'], only = of('--only', PAGES.join()).split(','), times = Number(of('--times', 5)), cpu = Number(of('--cpu', 6)), jobs = Number(of('--jobs', 1)), look = of('--look', ''), ffmpeg = process.env.PACER_FFMPEG ?? 'ffmpeg'
const servers = (process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').split(',').map((s) => { const [, name = 'now', url] = /^(?:(\w+)=)?(.+)$/.exec(s); return { name, url: url.replace(/\/$/, '') } })
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), dir = mkdtempSync(join(tmpdir(), 'pacer-quick-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))

// ---- who and what is there ------------------------------------------------------------------------------------
/** Two films as the app's own encoder makes them: 720p at 4 Mb/s and 360p at 0.9, a key frame a second, the index first. A pattern that moves, with grain. */
function films() {
  const big = join(dir, 'big.mp4'), small = join(dir, 'small.mp4'), poster = join(dir, 'poster.jpg'), run = (...a) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a]), src = ['-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30000/1001:d=60,noise=alls=9:allf=t', '-f', 'lavfi', '-i', 'sine=180:r=48000:d=60']
  const x = (rate, vf) => [...(vf ? ['-vf', vf] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-bf', '0', '-g', '30', '-b:v', rate, '-maxrate', rate, '-bufsize', rate, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart']
  run(...src, ...x('4M'), big); run(...src, ...x('900k', 'scale=640:360'), small); run('-i', big, '-frames:v', '1', '-vf', 'scale=960:-2', '-q:v', '5', poster)
  const cut = (f, s) => { const to = `${f}.${s}.mp4`; if (!existsSync(to)) run('-i', f, '-t', String(s), '-c', 'copy', '-movflags', '+faststart', to); return readFileSync(to) }
  const long = (b) => { const i = b.indexOf('mvhd') + 16; return b.readUInt32BE(i + 4) / b.readUInt32BE(i) }
  return { big: (s) => cut(big, s), small: (s) => cut(small, s), poster: readFileSync(poster), long }
}
async function people(server) {
  process.env.PACER_SERVER = server.url
  const { as } = await import(`../../../server/scripts/client.mjs?${server.name}`), me = await as('quick_me'), laps = async (h) => (await me.raw('social/userLaps', h)).value?.items ?? []
  const names = [1, 2, 3, 4, 5, 6].map((n) => `quick_${n}`), had = (await Promise.all(names.map(laps))).map((x) => x[0]).filter(Boolean)
  if (had.length < names.length || had.some((p) => p.media?.state !== 'ready')) {
    if (had.length) throw new Error(`${server.url} has the half of it: start a server on a new state`)
    const film = films(), all = (await Promise.all(Array.from({ length: 60 }, (_, i) => me.ask('social/post', `s${i + 1}`).catch(() => null)))).filter((p) => p && p.lapTimeS > 40 && p.lapTimeS < 50 && !p.trace.logger), one = all[0]
    // The second lap goes the very same way round and is quicker here, slower there, so a place on one is the same sample on the other: how well two films keep step can be measured from outside.
    const other = (() => { const { t, speed, ...more } = one.trace, pace = (i) => 1.012 + 0.07 * Math.sin((i / (t.length - 1)) * 6 * Math.PI), out = [0]; for (let i = 1; i < t.length; i++) out.push(out[i - 1] + (t[i] - t[i - 1]) * pace(i)); const v = speed.map((s, i) => s / pace(i)); return { ...more, t: out.map((s) => Math.round(s * 1000) / 1000), speed: v, minSpeed: Math.min(...v), maxSpeed: Math.max(...v) } })()
    const given = [{ ...one, trace: other }, one, ...all.filter((p) => p.track.id !== one.track.id).slice(0, 4)]
    for (const [i, p] of given.entries()) {
      const who = await as(names[i]), { openMs: _, ...trace } = p.trace, S = trace.t.at(-1), seconds = Math.ceil(S) + 1, b = film.big(seconds), c = film.small(seconds), durationS = film.long(b)
      const lap = await who.ask('social/share', { track: { id: p.track.id }, lapTimeS: S, trace, vehicleClass: one.vehicleClass, conditions: 'Dry', caption: `Quick ${i + 1}, a made-up film`, visibility: 'public', video: true })
      await who.ask('social/setMedia', lap.id, { state: 'preparing', poster: await who.put(film.poster) })
      await who.ask('social/setMedia', lap.id, { state: 'ready', video: await who.put(b), bytes: b.length, width: 1280, height: 720, durationS, fps: 29.97, t: trace.t.map((s) => s + 0.25), small: { video: await who.put(c), bytes: c.length, width: 640, height: 360 } })
    }
  }
  if (!(await me.ask('community/messages/threads')).items.length) {
    const ann = await as(names[0]), talk = await ann.ask('community/messages/startThread', ['quick_me'])
    for (let i = 0; i < 24; i++) await (i % 3 === 2 ? me : ann).ask('community/messages/send', talk.id, { text: `Word ${i + 1}: later on the brakes, and look at the exit` })
  }
  const [a, b, c] = await Promise.all(names.map(async (h) => me.ask('social/post', (await laps(h))[0].id)))
  Object.assign(server, { a, b, c, me })
}
/** A recording as a GoPro writes it, made up. */
function recording() {
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nsg.generate(sys.argv[2], laps=6, chapters=1, ffmpeg=sys.argv[3])', join(web, '..'), join(dir, 'rec'), ffmpeg], { env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' }, stdio: ['ignore', 'ignore', 'inherit'] })
  return readdirSync(join(dir, 'rec')).filter((f) => /\.mp4$/i.test(f)).map((f) => join(dir, 'rec', f))
}

// ---- the pages -------------------------------------------------------------------------------------------------
/** `read`: something there to read. `press`: what is touched as soon as it is, and `done`: how it shows that. `gone`: what goes instead; `late`: only once its film plays. `film`: the <video>s; `on`: they are to be seen. */
const pages = (s) => ({
  home: { hash: '#/', read: 'article .fd-facts', press: 'article .fd-acts button[aria-pressed]', film: '.k-media video', on: '.k-media.live video', scroll: true },
  lap: { hash: `#/lap/${s.a.id}`, read: '.ls-foot', press: 'main .lp-acts button[aria-pressed]', film: '.ls-pic video', scroll: true },
  watch: { hash: `#/watch/${s.c.id}`, read: '.w-item:not([inert]) .w-time', press: '.w-item:not([inert]) .w-acts button[aria-pressed]', film: '.w-item:not([inert]) .w-pic video', on: '.w-item:not([inert]) video.seen', next: 3 },
  compare: { hash: `#/compare/${s.b.id}/${s.a.id}`, read: '.cmp .now', press: '.cmp-opt', done: 'dialog.cmp-sheet[open]', film: '.cmp-film video', two: true, scroll: true },
  recording: { hash: '#/analyse', file: true, read: 'dialog.debrief[open] .db-lead', press: '.db-acts button', says: 'Open analysis', gone: 'dialog.debrief[open]', late: true, film: 'dialog.debrief video', scroll: true,
    // Known by its second time: the lap's story is not told again, and it stands still.
    again: { read: '.side-tabs', press: '.player-btn[aria-label="Play"]', done: '.player-btn[aria-label="Pause"]', says: '', gone: '', late: false, back: true, stay: true, film: 'video.player-pic' } },
  explore: { hash: '#/explore', read: 'main .soc-tabs ~ * a[href^="#/lap/"]', press: '.soc-tabs a[href="#/explore?drivers"]', done: '.soc-tabs a[href="#/explore?drivers"][aria-current]', back: true, scroll: true },
  messages: { hash: '#/messages', read: 'main a[href^="#/messages/"]', press: 'main a[href^="#/messages/"]', done: 'main textarea, main [contenteditable]', scroll: true, up: true },
})

/** In the page, from its first line on. */
function watchIt({ read, press, says, done, gone, late, film, on, two }) {
  if (window.__q) return
  const q = (window.__q = { long: [], gaps: [], scrolling: false, films: [], read: 0, press: 0, down: 0, answered: 0, first: 0, play: 0, stop: false }), seen = new WeakMap()
  new PerformanceObserver((l) => { for (const e of l.getEntries()) q.long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  addEventListener('pointerdown', (e) => { if (q.press && !q.down) q.down = e.timeStamp }, true)
  const there = (e) => { if (!e?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null; const r = e.getBoundingClientRect(); return r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? r : null }
  const one = (sel) => { for (const e of document.querySelectorAll(sel)) { const r = there(e); if (r && e.textContent.trim()) return [e, r] } return null }
  let target = null, was = '', last = 0
  /** From the page's start, or from when it was set to nought (a file chosen, the next film). */
  q.again = () => { q.films = []; q.first = q.play = 0; q.from = performance.now() }
  q.from = 0
  const frame = (t) => {
    if (q.scrolling && last) q.gaps.push(t - last)
    last = t
    if (q.stop) return
    const now = performance.now()
    if (!q.read && one(read)) q.read = now - q.from
    if (q.read && press && !q.press && (!late || q.play || now - q.from > q.read + 8000)) {
      const e = [...document.querySelectorAll(press)].find((x) => there(x) && (!says || x.textContent.trim() === says)), r = e && there(e), x = r && r.left + r.width / 2, y = r && r.top + r.height / 2
      // Under the bar at the foot it cannot be touched yet.
      if (e && e.contains(document.elementFromPoint(x, y))) { target = e; was = e.getAttribute('aria-pressed'); q.press = now; window.__press(x, y) }
    }
    if (q.down && !q.answered && (gone ? !document.querySelector(gone) : done ? one(done) || document.querySelector(done)?.checkVisibility() : target.getAttribute('aria-pressed') !== was)) { q.answered = -1; requestAnimationFrame((n) => { q.answered = Math.max(n, performance.now()) }) }
    if (film) {
      for (const v of document.querySelectorAll(film)) if (seen.get(v) !== q.from) {
        seen.set(v, q.from)
        const from = q.from, f = { v, at: [], shown: 0, plays: 0, q0: v.getVideoPlaybackQuality?.() }
        q.films.push(f)
        const tell = (n, m) => { if (q.from !== from) return; f.at.push([n, m.mediaTime]); v.requestVideoFrameCallback(tell) }
        v.requestVideoFrameCallback(tell)
      }
      const is = q.films.filter((f) => f.v.isConnected && (!on || f.v.matches(on)) && there(f.v))
      for (const f of is) {
        const n = f.at.length
        if (!f.shown && (n || (f.v.readyState >= 2 && !f.v.seeking))) f.shown = now
        if (!f.plays && n > 1 && !f.v.paused && f.at[n - 1][1] - f.at[Math.max(0, n - 6)][1] > 0.06) f.plays = now
      }
      const need = two ? 2 : 1
      if (!q.first && is.filter((f) => f.shown).length >= need) q.first = Math.max(...is.map((f) => f.shown)) - q.from
      if (!q.play && is.filter((f) => f.plays).length >= need) q.play = Math.max(...is.map((f) => f.plays)) - q.from
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB' }
const chrome = () => chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--js-flags=--expose-gc'] })
async function tab(ctx, p) {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) })
  page.setDefaultTimeout(60_000)
  page.on('pageerror', (e) => console.log(`     thrown in the page: ${e.message.split('\n')[0]}`))
  await page.exposeFunction('__press', (x, y) => touch('touchStart', [x, y]).then(() => touch('touchEnd')))
  await page.addInitScript(watchIt, { ...p, scroll: undefined, again: undefined })
  const fling = async (by = -420, y = 640) => { await touch('touchStart', [195, y]); for (let k = 1; k <= 10; k++) { await touch('touchMove', [195, y + (by * k) / 10]); await wait(8) } await touch('touchEnd') }
  return { page, cdp, touch, fling }
}
const pic = async (page, name) => { if (look) { mkdirSync(look, { recursive: true }); await page.screenshot({ path: join(look, `${name}.png`) }).catch(() => {}) } }
const until = (page, f, ms, arg) => page.waitForFunction(f, arg, { polling: 100, timeout: ms }).then(() => true, () => false)

/** One look at one page. */
async function visit(ctx, server, l, name, p, files, tag) {
  const { page, cdp, touch, fling } = await tab(ctx, p), r = {}
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  const sent = l.down.bytes
  await page.goto(`${l.url}${p.hash}`, { waitUntil: 'commit' })
  if (p.file) {
    // The page to choose a file on is what is read first; the rest counts from the file.
    await page.locator('input[type=file]').first().waitFor({ state: 'attached' })
    await until(page, () => performance.getEntriesByType('mark').some((m) => m.name === 'pacer:interactive'), 60_000)
    await page.evaluate(() => { __q.again(); __q.read = 0 })
    await page.locator('input[type=file]').first().setInputFiles(files)
  }
  await until(page, () => __q.read, 60_000)
  if (p.press) await until(page, () => __q.answered > 0, 60_000)
  // What it opened over the page is put away again, for the films under it.
  if (p.done && !p.back) { await page.keyboard.press('Escape'); await wait(200) }
  if (p.film) { await until(page, () => __q.play, 60_000); if (await page.evaluate(() => __q.play)) await wait(10_000) } else await wait(3000)
  await pic(page, `${name}-${tag}`)
  const q = await page.evaluate(() => ({ read: __q.read, press: __q.answered > 0 ? __q.answered - __q.down : 0, first: __q.first, play: __q.play, long: __q.long,
    films: __q.films.filter((f) => f.at.length > 1 && f.plays).map((f) => { const z = f.v.getVideoPlaybackQuality(), w = f.v.videoWidth; return { at: f.at, src: f.v.currentSrc, w, shown: f.v.getBoundingClientRect().width * devicePixelRatio, lost: z.droppedVideoFrames - f.q0.droppedVideoFrames, all: z.totalVideoFrames - f.q0.totalVideoFrames } }) }))
  Object.assign(r, { read: q.read, ...(p.press ? { press: q.press } : {}), ...(p.film ? { first: q.first, play: q.play } : {}), busy: Math.max(0, ...q.long.map((x) => x[1])), blocked: q.long.reduce((s, x) => s + x[1] - 50, 0), kb: (l.down.bytes - sent) / 1024 })
  // A film that goes with what was pressed has no ten seconds.
  if (q.films.length && !p.gone) Object.assign(r, filmed(q, p, server))
  if (p.back && !p.stay) { await page.goBack(); await wait(1500) }
  if (p.next) {
    const all = []
    for (let i = 0; i < p.next; i++) {
      await page.evaluate(() => { __q.id = document.querySelector('.w-item:not([inert])')?.dataset.id; __q.stop = false })
      await fling()
      await page.evaluate(() => __q.again())
      const ok = await until(page, () => __q.play, 40_000), v = await page.evaluate(() => [__q.first, __q.play, document.querySelector('.w-item:not([inert])')?.dataset.id !== __q.id])
      all.push(ok && v[2] ? v : [40_000, 40_000])
      await wait(4000)
    }
    r.nextFirst = middle(all.map((x) => x[0])); r.nextPlay = middle(all.map((x) => x[1])); r.nextWorst = Math.max(...all.map((x) => x[1]))
  }
  if (p.scroll) {
    await page.evaluate(() => { __q.stop = true; __q.gaps = []; __q.long = []; const f = (t) => { if (__q.t0) __q.gaps.push(t - __q.t0); __q.t0 = t; if (__q.scrolling) requestAnimationFrame(f) }; __q.t0 = 0; __q.scrolling = true; requestAnimationFrame(f) })
    for (let i = 0; i < 6; i++) { await fling(p.up ? 400 : -420, p.up ? 260 : 640); await wait(600) }
    const { gaps, long } = await page.evaluate(() => { __q.scrolling = false; return { gaps: __q.gaps, long: __q.long } }), lost = gaps.reduce((s, g) => s + Math.max(0, Math.round(g / 16.67) - 1), 0)
    Object.assign(r, { scrollLost: (100 * lost) / (gaps.length + lost), scrollWorst: Math.max(...gaps), scrollBusy: Math.max(0, ...long.map((x) => x[1])) })
  }
  await pic(page, `${name}-${tag}-end`)
  return { r, page }
}
/** What came of the films in the ten seconds after they began: frames not shown, how long they stood still, and how far apart two were on the lap. */
function filmed(q, p, server) {
  const out = { lost: (100 * q.films.reduce((s, f) => s + f.lost, 0)) / Math.max(1, q.films.reduce((s, f) => s + f.all, 0)), width: q.films[0].w }
  const from = q.play, stood = (f) => { const t = f.at.map((x) => x[0]).filter((x) => x >= from); return t.slice(1).reduce((s, x, i) => s + (x - t[i] > 250 ? x - t[i] : 0), 0) + Math.max(0, from + 10_000 - (t.at(-1) ?? from) - 250) }
  out.stood = Math.max(...q.films.map(stood))
  if (p.two && q.films.length === 2) {
    const [fa, fb] = q.films, times = (post) => post.media.video.t, at = (xs, v) => { let i = 1; while (i < xs.length - 1 && xs[i] < v) i++; return i - 1 + (v - xs[i - 1]) / (xs[i] - xs[i - 1] || 1) }
    // Which lap each film is of, by its file.
    const post = (f) => [server.a, server.b].find((x) => [x.media.video.url, x.media.video.small?.url].some((u) => f.src.endsWith(u))) ?? server.a, ta = times(post(fa)), tb = times(post(fb)), off = []
    for (const [n, m] of fb.at) { if (n < from) continue; const k = fa.at.findIndex((x) => x[0] >= n); if (k < 1) continue; const [n0, m0] = fa.at[k - 1], [n1, m1] = fa.at[k], place = at(ta, m0 + ((m1 - m0) * (n - n0)) / (n1 - n0 || 1)), i = Math.min(ta.length - 2, Math.max(0, Math.floor(place))); off.push(1000 * Math.abs(tb[i] + (place - i) * (tb[i + 1] - tb[i]) - m)) }
    off.sort((x, y) => x - y)
    if (off.length) Object.assign(out, { apart: off[off.length >> 1], apart95: off[Math.floor(off.length * 0.95)] })
  }
  return out
}
const middle = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 }

/** A browser that was never here, and then the same one again. */
async function twice(server, name, files, i) {
  const browser = await chrome(), l = await line(server.url), p = pages(server)[name], tag = `${server.name}-${i + 1}`
  try {
    const ctx = await browser.newContext(PHONE)
    l.open = true
    const j = await (await ctx.request.post(`${l.url}api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: l.url.slice(0, -1) } })).json()
    if (j.error) throw new Error(j.error.message)
    l.open = false
    const one = await visit(ctx, server, l, name, p, files, `${tag}-first`)
    // The app is kept whole before it is opened again: that is not what is measured, so it may go quickly.
    l.open = true
    await one.page.evaluate(() => navigator.serviceWorker.ready.then(() => {})).catch(() => {})
    await one.page.close()
    await wait(500)
    l.open = false
    const two = await visit(ctx, server, l, name, { ...p, ...p.again }, files, `${tag}-return`)
    return { first: one.r, again: two.r }
  } finally { l.close(); await browser.close() }
}

// ---- the table --------------------------------------------------------------------------------------------------
const ROWS = [['read', 'something to read', 'ms'], ['press', 'answers a press after', 'ms'], ['first', "film's first picture", 'ms'], ['play', 'film plays', 'ms'], ['stood', 'film stood still, of 10 s', 'ms'], ['lost', "film's frames not shown", '%'], ['apart', 'two films apart, middle', 'ms'], ['apart95', 'two films apart, 95 of 100', 'ms'],
  ['nextFirst', 'next film: first picture', 'ms'], ['nextPlay', 'next film: plays', 'ms'], ['nextWorst', 'next film: slowest of three', 'ms'], ['busy', 'longest it does not answer', 'ms'], ['blocked', 'all that is past 50 ms', 'ms'], ['scrollLost', 'scrolled: frames lost', '%'], ['scrollWorst', 'scrolled: longest gap', 'ms'], ['kb', 'came over the line', 'KB'], ['width', "film's width", 'px']]
function table(all) {
  const out = [`| | ${servers.flatMap((s) => [`${s.name}, first`, `${s.name}, return`]).join(' | ')} |`, `|---|${servers.map(() => '---:|---:|').join('')}`]
  for (const name of PAGES.filter((n) => only.includes(n))) {
    out.push(`| **${name}** | ${servers.map(() => ' | ').join('| ')} |`)
    for (const [k, says, unit] of ROWS) {
      const cells = servers.flatMap((s) => ['first', 'again'].map((w) => { const xs = all.filter((r) => r.server === s.name && r.page === name).map((r) => r[w][k]).filter((x) => x !== undefined), f = (x) => (unit === '%' ? x.toFixed(1) : String(Math.round(x))); return xs.length ? `${xs.includes(0) && /^(read|press|first|play)$/.test(k) ? 'not each time: ' : ''}${f(middle(xs))} (${f(Math.max(...xs))})` : '' }))
      if (cells.some(Boolean)) out.push(`| ${says}, ${unit} | ${cells.join(' | ')} |`)
    }
  }
  return out.join('\n')
}

// ---- what it is asked for ----------------------------------------------------------------------------------------
for (const s of servers) await people(s)
const files = only.includes('recording') ? recording() : []
let bad = 0
if (!has('--minutes') && !has('--drop') && !has('--order')) {
  const work = Array.from({ length: times }, (_, i) => PAGES.filter((n) => only.includes(n)).flatMap((page) => (i % 2 ? [...servers].reverse() : servers).map((server) => ({ page, server, i })))).flat(), all = [], total = work.length, from = Date.now()
  await Promise.all(Array.from({ length: jobs }, async () => { for (let w; (w = work.shift());) { try { all.push({ page: w.page, server: w.server.name, ...(await twice(w.server, w.page, files, w.i)) }) } catch (e) { console.log(`FAIL ${w.page} on ${w.server.name}: ${e.message.split('\n')[0]}`) } console.error(`${all.length} of ${total}, ${Math.round((Date.now() - from) / 1000)} s: ${w.page} ${w.server.name} ${JSON.stringify(all.at(-1)?.first, (_, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))}`) } }))
  if (has('--json')) writeFileSync(of('--json'), JSON.stringify(all, null, 1))
  console.log(`Chrome on this machine with its page's thread ${cpu} times slower, 390x844, 1.6 Mbit/s and 150 ms; ${times} times each, the middle and (the worst)\n\n${table(all)}`)
}

// ---- ten minutes -------------------------------------------------------------------------------------------------
/** The page's process: what it holds of memory that is its own, MB. */
async function holds(browser, cdp, page) {
  await cdp.send('HeapProfiler.collectGarbage')
  const bs = await browser.newBrowserCDPSession(), all = (await bs.send('SystemInfo.getProcessInfo')).processInfo.filter((x) => x.type === 'renderer').map((x) => { try { return Number(/RssAnon:\s+(\d+)/.exec(readFileSync(`/proc/${x.id}/status`, 'utf8'))?.[1] ?? 0) / 1024 } catch { return 0 } })
  await bs.detach()
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  return { process: Math.max(...all), heap: m.JSHeapUsedSize / 1e6, nodes: m.Nodes, listeners: m.JSEventListeners, videos: await page.evaluate(() => document.querySelectorAll('video').length) }
}
async function round(server, minutes) {
  const browser = await chrome(), ctx = await browser.newContext(PHONE), { page, cdp, fling } = await tab(ctx, { read: 'nothing' }), url = `${server.url.replace('127.0.0.1', 'localhost')}/`, rows = []
  await ctx.request.post(`${url}api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: url.slice(0, -1) } })
  await cdp.send('Performance.enable')
  await page.goto(`${url}#/`)
  await wait(4000)
  const from = Date.now(), end = from + minutes * 60_000, s = pages(server), go = async (h, ms) => { await page.evaluate((x) => { location.hash = x }, h); await wait(ms) }
  let next = from, n = 0
  const note = async () => { await go('#/about', 2500); rows.push({ min: Math.round((Date.now() - from) / 6000) / 10, rounds: n, ...(await holds(browser, cdp, page)) }) }
  while (Date.now() < end) {
    if (Date.now() >= next) { await note(); next += minutes * 12_000 }
    for (const [h, ms, flings] of [['#/', 1500, 6], [s.lap.hash, 3000, 2], ['#/watch', 2000, 5], [s.compare.hash, 5000, 1], ['#/explore', 1500, 3], ['#/messages', 1000, 0]]) { await go(h, ms); for (let i = 0; i < flings; i++) { await fling(); await wait(900) } }
    n++
  }
  await note()
  await browser.close()
  return rows
}
if (has('--minutes')) for (const [i, rows] of (await Promise.all(servers.map((s) => round(s, Number(of('--minutes')))))).entries()) {
  console.log(`\n**${servers[i].name}**, going round the pages\n\n| minutes | rounds | the page's process, MB | scripts' own, MB | nodes | listeners | videos |\n|---:|---:|---:|---:|---:|---:|---:|`)
  for (const r of rows) console.log(`| ${r.min} | ${r.rounds} | ${r.process.toFixed(0)} | ${r.heap.toFixed(1)} | ${r.nodes} | ${r.listeners} | ${r.videos} |`)
}

// ---- what comes first ------------------------------------------------------------------------------------------------
async function order(server, name) {
  const browser = await chrome(), l = await line(server.url), p = pages(server)[name]
  try {
    const ctx = await browser.newContext(PHONE), at = {}
    l.open = true
    await ctx.request.post(`${l.url}api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: l.url.slice(0, -1) } })
    l.open = false
    const { page, cdp } = await tab(ctx, { ...p, press: undefined }), t0 = Date.now(), note = (k) => { at[k] ??= Date.now() - t0 }
    ctx.on('request', (r) => { const u = new URL(r.url()).pathname; if (u === '/sw.js') note('app'); else if (u === '/api/social/post') note('lap'); else if (/\/(LapPage|Watch|ComparePage)-[\w-]+\.js$/.test(u)) note('files') })
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await page.goto(`${l.url}${p.hash}`, { waitUntil: 'commit' })
    await until(page, () => __q.play, 60_000)
    note('play')
    for (let i = 0; i < 120 && !at.app; i++) await wait(500)
    const ok = at.app > at.play && (name === 'home' || at.lap - at.files < 400)
    if (!ok) bad++
    return `${ok ? 'ok   ' : 'FAIL '} ${name} on ${server.name}: the film plays at ${at.play} ms, the app's other files are asked for at ${at.app}${name === 'home' ? '' : `; the page's own at ${at.files}, its lap at ${at.lap}`}`
  } finally { l.close(); await browser.close() }
}
if (has('--order')) for (const server of servers) for (const name of ['home', 'lap', 'watch', 'compare'].filter((n) => only.includes(n))) console.log(await order(server, name))

// ---- the line gone -------------------------------------------------------------------------------------------------
const WORDS = 'Later on the brakes there'
/** What a person does while there is no line, and how it must stand after it. */
const without = {
  home: { does: async (t) => { await t.fling(); await wait(800); await t.fling() } },
  lap: { type: async (t) => { await t.page.locator('main button[aria-label*="omment"]').first().tap({ timeout: 5000 }).catch(() => {}); await wait(1500); return t.page.locator('dialog[open] textarea, dialog[open] [contenteditable], main textarea, [role=combobox]').filter({ visible: true }).first() } },
  watch: { does: async (t) => { await t.fling() } },
  compare: { does: async () => {} },
  recording: { does: async () => {} },
  explore: { does: async (t) => { await t.page.locator('.soc-tabs a[href="#/tracks"]').tap({ timeout: 5000 }).catch(() => {}) } },
  messages: { type: async (t) => t.page.locator('main textarea, main [contenteditable]').filter({ visible: true }).first(), send: true },
}
async function dropped(server, name, seconds, cut) {
  const browser = await chrome(), l = await line(server.url), p = pages(server)[name], out = []
  let said = []
  try {
    const ctx = await browser.newContext(PHONE)
    l.open = true
    await ctx.request.post(`${l.url}api/more/account/local`, { data: { 0: 'quick_me' }, headers: { Origin: l.url.slice(0, -1) } })
    const t = await tab(ctx, p), { page, cdp } = t
    // Every line the page puts up of itself, and when.
    await page.addInitScript(() => { const said = (window.__said = []), look = () => { for (const e of document.querySelectorAll('.off-line, .k-toast, [role=alert], .soc-err, .k-empty')) { const s = e.checkVisibility() ? e.textContent.trim().replace(/\s+/g, ' ').slice(0, 90) : ''; if (s && e.__was !== s) { e.__was = s; said.push([performance.now(), s]) } } }; setInterval(look, 100) })
    if (name === 'recording') { await page.goto(`${l.url}#/analyse`); await page.locator('input[type=file]').first().setInputFiles(files) } else { await page.goto(`${l.url}#/`); await wait(2000); l.open = false; await page.evaluate((h) => { location.hash = h }, p.hash) }
    l.open = false
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    await until(page, () => __q.read, 60_000)
    if (p.film && name !== 'recording') await until(page, () => __q.play, 60_000)
    await wait(1500)
    const { does, type, send } = without[name], clock = () => page.evaluate((f) => [...document.querySelectorAll(f)].filter((v) => v.checkVisibility()).map((v) => [v.currentTime, v.paused, v.error?.code ?? 0]), p.on ?? p.film ?? 'none'), box = await type?.(t)
    if (type && box) await box.pressSequentially(WORDS.slice(0, 12), { timeout: 5000 }).catch((e) => out.push(`could not type: ${e.message.split('\n')[0]}`))
    const t0 = await page.evaluate(() => performance.now()), gone = l.drop(seconds * 1000, cut)
    if (type && box) { await box.pressSequentially(WORDS.slice(12), { timeout: 5000 }).catch(() => {}); if (send) await page.locator('main button[aria-label="Send"]').filter({ visible: true }).last().tap({ timeout: 5000 }).catch((e) => out.push(`could not press Send: ${e.message.split('\n')[0]}`)) } else await does(t)
    await wait(12_000)
    await pic(page, `drop-${name}-gone`)
    await gone
    const back = await page.evaluate(() => performance.now()), was = await clock()
    let on = 0
    for (let i = 0; i < 80 && !on; i++) { await wait(500); const now = await clock(); if (!was.length || (now.filter((v) => !v[1] && !was.some((w) => w[0] === v[0])).length >= (p.two ? 2 : 1))) on = await page.evaluate(() => performance.now()) - back }
    await wait(6000)
    said = await page.evaluate((from) => __said.filter((x) => x[0] >= from), t0)
    const text = type && box ? await page.evaluate(() => [...document.querySelectorAll('textarea, [contenteditable], input')].map((e) => e.value ?? e.textContent).join(' | ')) : '', shown = await page.evaluate(() => document.body.innerText)
    await pic(page, `drop-${name}-back`)
    out.push(`says: ${said.length ? said.map(([at, s]) => `"${s}" at ${((at - t0) / 1000).toFixed(1)} s`).join(', ') : 'nothing'}`, `still says at the end: ${await page.evaluate(() => document.querySelector('.off-line')?.textContent ?? 'nothing')}`)
    if (p.film && name !== 'recording') out.push(on ? `the film goes on ${(on / 1000).toFixed(1)} s after the line` : `the film does NOT go on in 40 s: ${JSON.stringify(await clock())}`)
    if (type) out.push(box && (text.includes(WORDS) || shown.includes(WORDS)) ? `"${WORDS}" is ${text.includes(WORDS) ? 'still in its box' : 'sent'}` : `what was typed is GONE (${text.slice(0, 80)})`)
    if (name === 'explore' || name === 'home') out.push(`stands not loaded at the end: ${await page.evaluate(() => document.querySelectorAll('main [aria-busy=true]').length)}`)
  } finally { l.close(); await browser.close() }
  const wrong = out.filter((x) => /NOT|GONE|could not/.test(x)), once = said.every(([, s], i) => said.findIndex((x) => x[1] === s) === i)
  if (wrong.length || !once) bad++
  return `${wrong.length || !once ? 'FAIL  ' : 'ok    '}${name} on ${server.name}\n${out.map((x) => `  ${x}`).join('\n')}`
}
if (has('--drop')) for (const server of servers) { const work = PAGES.filter((n) => only.includes(n)); await Promise.all(Array.from({ length: jobs }, async () => { for (let n; (n = work.shift());) console.log(await dropped(server, n, Number(of('--drop')), has('--cut')).catch((e) => { bad++; return `${n}: FAIL ${e.message.split('\n')[0]}` })) })) }
process.exit(bad ? 1 : 0)
