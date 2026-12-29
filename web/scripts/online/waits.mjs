// What one waits for (SRV-96): ten ways through the app that people go most, each from the press to what it was made for, on a middling phone: NOT a phone, but Chrome of this machine `--cpu` times slower, behind
// a line of 1.5 Mbit/s and 150 ms (line.mjs) that speaks HTTP/2 (front.mjs). `new`: a browser that was never here, the way gone from the page before it once that is at rest. `kept`: the app is on the phone already.
//   PACER_SERVER=before=http://127.0.0.1:8801,after=http://127.0.0.1:8800 npx tsx scripts/online/waits.mjs [--only lap,chat] [--times 5] [--cpu 4] [--mbit 1.5] [--as new,kept] [--json <file>] [--look <folder>] [--detail] [--files <folder>] [--memory]
//   --files: a recording in a folder (../make_big_gopro.py writes one of many GB), read cold from the disk. --memory: what the page has of it, Linux only.
//   --detail: of the first time also what was asked for on the way, ms from the press: when it went out, when it was all there, KB. The server is one that quick.mjs has filled; what is missing for these ways is put there at the first start.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { front } from './front.mjs'
import { line } from './line.mjs'

const args = process.argv.slice(2), has = (k) => args.includes(k), of = (k, d) => (has(k) ? args[args.indexOf(k) + 1] : d), wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), web = fileURLToPath(new URL('../..', import.meta.url))
const times = Number(of('--times', 5)), cpu = Number(of('--cpu', 4)), mbit = Number(of('--mbit', 1.5)), kinds = of('--as', 'new,kept').split(','), look = of('--look', ''), own = of('--files', ''), DAY = 864e5
const servers = (process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').split(',').map((s) => { const [, name = 'now', url] = /^(?:(\w+)=)?(.+)$/.exec(s); return { name, url: url.replace(/\/$/, '').replace('127.0.0.1', 'localhost') } })
const middle = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1]

/** Mia has driven for a month and has a film of her best; Rob writes to her, has told her what to try, and their club has raced. */
async function fill(server) {
  process.env.PACER_SERVER = server.url
  const { as, monthOld } = await import(`../../../server/scripts/client.mjs?waits${server.name}`), [mia, rob] = await Promise.all([as('waits_mia'), as('waits_rob')]), mine = async (h) => (await mia.ask('social/userLaps', h)).items
  const film = (await mine('quick_1'))[0]
  let laps = await mine('waits_mia')
  if (!laps.length) {
    await monthOld(mia, rob)
    const at = `${server.url}/cdn-cgi/local/explorer/api/d1/database`, uuid = (await (await fetch(at)).json()).result[0].uuid, db = async (sql) => { const a = await (await fetch(`${at}/${uuid}/raw`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql }) })).json(); if (!a.success) throw new Error(a.errors[0].message) }
    const d = await mia.ask('social/post', film.id), { openMs: _, drift: __, ...trace } = d.trace
    for (let i = 0; i < 12; i++) {
      const f = 1.09 - 0.006 * i + (i % 3) * 0.004, x = await (i % 4 === 3 ? rob : mia).ask('social/share', { track: { id: d.track.id }, lapTimeS: trace.t.at(-1) * f, trace: { ...trace, t: trace.t.map((s) => s * f), speed: trace.speed.map((v) => v / f), minSpeed: trace.minSpeed / f, maxSpeed: trace.maxSpeed / f }, vehicleClass: d.vehicleClass, conditions: 'Dry', caption: i % 2 ? '' : `Day ${i + 1}`, visibility: 'public' })
      const day = new Date(Date.now() - (28 - 2 * i) * DAY).setHours(12, 0, 0, 0); await db(`UPDATE laps SET created_at = ${day}, open_at = ${day} WHERE id = '${x.id}'`)
    }
    const t = await rob.ask('community/messages/startThread', ['waits_mia'])
    for (let i = 0; i < 24; i++) await (i % 3 === 2 ? mia : rob).ask('community/messages/send', t.id, { text: `Word ${i + 1}: later on the brakes, and look at the exit` })
    const q = await mia.ask('community/reviews/askReview', { postId: (laps = await mine('waits_mia'))[0].id, ask: 'Where do I lose it?', corners: [], to: { handles: ['waits_rob'] }, key: 'waits-ask' })
    await rob.ask('community/reviews/sendReview', q.id, { key: 'waits-answer', notes: [80, 240, 420].map((atM, i) => ({ atM, kind: 'try', text: ['Brake once and later.', 'Wait for the apex.', 'Let it run out.'][i] })), first: 1, summary: 'Three corners, the first above all.' })
    const club = await rob.ask('social/makeClub', { name: 'Waits', about: '' }); await mia.ask('social/joinClub', club.id)
    const some = Array.from({ length: 30 }, (_, i) => String(i + 1)), put = (...ops) => rob.ask('more/races/put', club.id, 'rc-waits00001', ops)
    await put({ k: 'day', title: 'Round 4', on: new Date().toISOString().slice(0, 10), heats: 3 }, ...some.map((id) => ({ k: 'driver', id, kart: id, name: id === '7' ? 'Mia' : `Guest ${id}` })))
    for (const heat of [1, 2, 3]) await put(...some.map((driver, k) => ({ k: 'time', driver, heat, ms: 43_000 + ((k * 7 + heat * 11) % 40) * 137 })))
    await put({ k: 'final', on: true })
  }
  const all = await mia.ask('more/clubs/page', '', null)
  Object.assign(server, { film, club: all.items.find((c) => c.name === 'Waits'), track: film.track.id })
}
const recs = new Map()
function recording(laps, chapters) {
  if (recs.has(laps)) return recs.get(laps)
  const dir = mkdtempSync(join(tmpdir(), 'pacer-waits-')); process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
  execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import sys; sys.path.insert(0, sys.argv[1])\nfrom studio.dev import synth_gopro as sg\nsg.generate(sys.argv[2], laps=int(sys.argv[4]), chapters=int(sys.argv[5]), ffmpeg=sys.argv[3])', join(web, '..'), dir, process.env.PACER_FFMPEG ?? 'ffmpeg', `${laps}`, `${chapters}`], { env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' }, stdio: 'ignore' })
  const files = readdirSync(dir).filter((f) => /\.mp4$/i.test(f)).map((f) => join(dir, f))
  recs.set(laps, files)
  return files
}
/** `from`: the page before, and `ready` on it; `press`: what is touched; `there`: what was wanted, to be read; `seen`: a picture or film that belongs to it (`n` of them). */
const ways = (s) => ({
  open: { there: 'article .fd-facts', seen: 'article .k-media video, article .k-media img, article .k-media canvas' },
  lap: { from: '#/', press: `article:has(a[href="#/lap/${s.film.id}"]) .k-media-hit, article .k-media-hit`, there: '.ls-foot', seen: '.ls-pic video' },
  compare: { from: `#/lap/${s.film.id}`, press: 'main a[href^="#/compare/"]', there: '.cmp .now', seen: '.cmp-film video', n: 1 },
  // The first true lap time, and the first page of it whole. `straight`: from Home, by somebody who has the file at hand. `hour`: four chapters.
  recording: { from: '#/analyse', file: [6, 1], pause: 3000, there: '#ack-best, dialog.debrief[open] .db-lead', seen: 'dialog.debrief[open] .db-lead' },
  straight: { from: '#/', file: [6, 1], pause: 0, there: '#ack-best, dialog.debrief[open] .db-lead', seen: 'dialog.debrief[open] .db-lead' },
  hour: { from: '#/analyse', file: [80, 4], pause: 3000, there: '#ack-best, dialog.debrief[open] .db-lead', seen: 'dialog.debrief[open] .db-lead' },
  // `--files <folder>`: a recording of one's own choosing, as make_big_gopro.py writes one of many GB. Each time from the disk, not from what the system still has of it.
  ...(own ? { files: { from: '#/analyse', own, pause: 3000, there: '#ack-best, dialog.debrief[open] .db-lead', seen: 'dialog.debrief[open] .db-lead' } } : {}),
  chat: { from: '#/messages', press: 'main a[href^="#/messages/"]', there: '.ms-chat li, .ms-chat .ms-b' },
  board: { from: '#/tracks', press: `main :has(> a[href="#/track/${s.track}"])`, there: '.bd-podium li, .bd-rows li' },
  me: { from: '#/', press: '#nav a[href="#/me"]', there: 'section:has(#myt-h) a' },
  progress: { from: '#/me', press: 'main a[href="#/me?progress"]', there: '.soc-progress :is(h2, h3, li)' },
  review: { from: '#/reviews', press: 'main a[href^="#/review/"]', there: '.rn-one, .rn-what, .ra' },
  race: { from: `#/club/${s.club?.id}`, press: 'main a[href^="#/race/"]', there: '.rd-rows li' },
})
/** The files of a folder, with nothing of them kept in memory by the system. */
const cold = (dir) => { const all = readdirSync(dir).filter((f) => /\.mp4$/i.test(f)).sort().map((f) => join(dir, f)); execFileSync(process.env.PACER_PYTHON ?? 'python3', ['-c', 'import os, sys\nfor p in sys.argv[1:]:\n    f = os.open(p, os.O_RDONLY); os.fsync(f); os.posix_fadvise(f, 0, 0, os.POSIX_FADV_DONTNEED)', ...all]); return all }
/** What a process has of the memory for itself, MB; of what it shares its part. */
const has_ = (pid) => { try { return +/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1] / 1024 } catch { return 0 } }
const only = of('--only', ''), names = Object.keys(ways({ film: {}, club: {} })).filter((n) => !only || only.split(',').includes(n))

/** In each page from its first line on: when what was wanted was first there to be seen, from the press. */
function watch() {
  if (window.__w) return
  const w = (window.__w = { from: 0, there: 0, seen: 0, want: null })
  w.busy = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) w.busy.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  const on = (e) => { if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }
  const drawn = (e) => (e instanceof HTMLVideoElement ? e.readyState >= 2 && !e.seeking : e instanceof HTMLImageElement ? e.complete && e.naturalWidth > 0 : e instanceof HTMLCanvasElement ? e.width > 0 : !!e.textContent.trim())
  addEventListener('pointerup', (e) => { if (w.armed && !w.from) w.from = e.timeStamp }, true)
  const look = () => {
    if (w.want && (w.from || w.want.start)) {
      const now = performance.now() - w.from
      if (!w.there && [...document.querySelectorAll(w.want.there)].some((e) => on(e) && e.textContent.trim())) w.there = now
      if (w.want.seen && !w.seen && [...document.querySelectorAll(w.want.seen)].some((e) => on(e) && drawn(e))) w.seen = now
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
/** `--whole`: not the page's thread alone, as Chrome's own slowing has it, but its process with all of its workers, stopped for (cpu - 1) of every `cpu` parts of 20 ms. Of a recording most of the work is a worker's. */
const whole = has('--whole'), SLOW = `import os, sys, time, signal
on = .02 / float(sys.argv[1])
try:
    while True:
        for p in sys.argv[2:]: os.kill(int(p), signal.SIGSTOP)
        time.sleep(.02 - on)
        for p in sys.argv[2:]: os.kill(int(p), signal.SIGCONT)
        time.sleep(on)
except ProcessLookupError: pass`
async function go(server, name, kind, k) {
  const over = [], h2 = await front(server.url, has('--detail') ? (x) => over.push(x) : undefined), l = await line(server.url, { into: h2.into, down: mbit * 1e6, up: (mbit * 1e6) / 3, ms: 150 }), w = ways(server)[name]
  l.url = l.url.replace('http:', 'https:')
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [...h2.flags, '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
  let brake = null
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB' })
    l.open = true
    await ctx.request.post(`${l.url}api/more/account/local`, { data: { 0: 'waits_mia' }, headers: { Origin: l.url.slice(0, -1) }, ignoreHTTPSErrors: true })
    if (kind === 'kept') {
      // Here before, as quick as may be: the app is on the phone, and so is what this way showed the last time but one.
      const p = await ctx.newPage(); await p.goto(`${l.url}#/`); await p.evaluate(() => navigator.serviceWorker.ready.then((r) => new Promise((ok) => { const a = r.active; a.state === 'activated' ? ok() : a.addEventListener('statechange', ok) }))); await wait(3000); await p.close()
    }
    l.open = false
    await ctx.addInitScript(watch)
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), asked = new Map(), all = []
    page.setDefaultTimeout(60_000)
    page.on('pageerror', (e) => console.log(`     thrown in the page: ${e.message.split('\n')[0]}`))
    await cdp.send('Network.enable')
    cdp.on('Network.requestWillBeSent', (e) => { if (!e.request.url.startsWith('data:') && !e.request.url.startsWith('blob:')) asked.set(e.requestId, { url: e.request.url.replace(l.url, ''), body: e.request.postData?.slice(0, 60) ?? '', from: e.wallTime * 1000, at: e.timestamp }) })
    cdp.on('Network.loadingFinished', (e) => { const r = asked.get(e.requestId); if (r) { r.ms = (e.timestamp - r.at) * 1000; r.kb = e.encodedDataLength / 1024; all.push(r) } })
    if (!whole) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
    const want = { there: w.there, seen: w.seen, start: !w.from }
    if (!w.from) await page.addInitScript((x) => { window.__w.want = x }, want)
    await page.goto(`${l.url}${w.from ?? '#/'}`, { waitUntil: 'commit' })
    let pids = [], base = 0, most = 0, last = 0, sampler
    const size = () => pids.reduce((n, p) => n + has_(p), 0)
    if (w.file || w.own) {
      await page.locator('input[type=file]').first().waitFor({ state: 'attached' }); await page.waitForFunction(() => performance.getEntriesByType('mark').some((m) => m.name === 'pacer:interactive'))
      const files = w.own ? cold(w.own) : recording(...w.file)
      await wait(w.pause)   // no look after it: so long somebody is about finding the file
      if (has('--memory')) {
        pids = (await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').map((p) => p.id)
        base = size(); sampler = setInterval(() => { last = size(); most = Math.max(most, last) }, 50)
      }
      if (whole) {
        const all = (await (await browser.newBrowserCDPSession()).send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').map((p) => `${p.id}`)
        brake = spawn(process.env.PACER_PYTHON ?? 'python3', ['-c', SLOW, `${cpu}`, ...all], { stdio: 'ignore' })
      }
      await page.evaluate((x) => { __w.want = { ...x, start: true }; __w.from = performance.now() }, want); await page.locator('input[type=file]').first().setInputFiles(files)
    } else if (w.press) {
      const on = page.locator(w.press).filter({ visible: true }).first(); await on.waitFor(); await wait(4000); await on.scrollIntoViewIfNeeded()
      let b = await on.boundingBox(), was
      do {   // where it is once it is still
        was = b.y
        await wait(200)
        b = await on.boundingBox()
      } while (b.y !== was)
      const p = [{ x: b.x + b.width / 2, y: b.y + Math.min(b.height / 2, 300) }]
      await page.evaluate((x) => { __w.want = x; __w.armed = true }, want)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p }); await wait(50); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const end = await page.waitForFunction((s) => __w.there && (!s || __w.seen), !!w.seen, { polling: 50, timeout: 45_000 }).then(() => true, () => false)
    if (sampler) { await wait(12_000); clearInterval(sampler) }   // the rest of it is worked out, and its film plays
    const r = await page.evaluate(() => ({ there: Math.round(__w.there), seen: Math.round(__w.seen), zero: performance.timeOrigin + __w.from, at: location.hash,
      busy: __w.busy.map(([a, n]) => [Math.round(a - __w.from), Math.round(n)]).filter(([a, n]) => a + n > 0), marks: performance.getEntriesByType('mark').filter((m) => m.startTime > __w.from).map((m) => [Math.round(m.startTime - __w.from), m.name]) }))
    if (look) { mkdirSync(look, { recursive: true }); await page.screenshot({ path: join(look, `${name}-${kind}-${server.name}-${k + 1}.png`) }) }
    if (!end) console.log(`FAIL ${name} ${kind} ${server.name}: ${r.there ? 'its picture' : 'what was wanted'} is not there after 45 s, at ${r.at}`)
    if (sampler) r.mb = [base, most, last].map(Math.round)
    r.over = over.map((x) => ({ ...x, from: x.from - r.zero, to: x.to - r.zero })).filter((x) => x.to > 0 && x.from < r.there)
    r.asked = all.map((x) => ({ url: x.url, body: x.body, from: Math.round(x.from - r.zero), to: Math.round(x.from - r.zero + x.ms), kb: Math.round(x.kb * 10) / 10 })).filter((x) => x.to > 0 && x.from < Math.max(r.there, r.seen)).sort((a, b) => a.from - b.from)
    return r
  } finally { brake?.kill(); l.close(); await browser.close() }
}
for (const s of servers) await fill(s)
const rows = [], kept = []
for (const name of names) for (const kind of kinds) {
  if (kind === 'kept' && name === 'recording' && kinds.length > 1 && has('--short')) continue
  const by = new Map(servers.map((s) => [s, []]))
  for (let k = 0; k < times; k++) for (const s of k % 2 ? [...servers].reverse() : servers) try { by.get(s).push(await go(s, name, kind, k)) } catch (e) { console.log(`FAIL ${name} ${kind} ${s.name}: ${e.message.split('\n')[0]}`) }
  for (const [s, all] of by) {
    if (!all.length) continue
    const cell = (k) => { const x = all.map((r) => r[k]).filter(Boolean); return x.length ? `${middle(x)} (${Math.min(...x)}–${Math.max(...x)})` : '' }
    rows.push(`| ${name}, ${kind}${servers.length > 1 ? `, ${s.name}` : ''} | ${cell('there')} | ${cell('seen')} | ${middle(all.map((r) => r.asked.length))} | ${middle(all.map((r) => Math.round(r.asked.reduce((n, x) => n + x.kb, 0))))} |`)
    console.error(rows.at(-1)); kept.push({ name, kind, server: s.name, all })
    if (all.some((r) => r.mb)) console.log(`   memory of the page, MB (before, at most, at the end): ${all.map((r) => r.mb?.join(' ')).join(' · ')}`)
    if (has('--detail')) console.log(`   busy ${all[0].busy.map((x) => x.join('+')).join(' ')}\n   ${all[0].marks.map((x) => x.join(' ')).join(' · ')}`)
    if (has('--detail')) for (const x of all[0].over) if (!all[0].asked.some((y) => y.url === x.url)) console.log(`   ${String(Math.round(x.from)).padStart(6)} ${String(Math.round(x.to)).padStart(6)} ${x.kb.toFixed(1).padStart(7)}  ${x.url.slice(0, 70)} (not the page's)`)
    if (has('--detail')) for (const x of all[0].asked) console.log(`   ${String(x.from).padStart(6)} ${String(x.to).padStart(6)} ${String(x.kb).padStart(7)}  ${x.url.slice(0, 70)} ${x.url.includes('api/') ? x.body : ''}`)
  }
}
console.log(`\n| ${cpu}x, ${mbit} Mbit/s, ms: the middle of ${times} (the least and the most) | there to be read | its picture | asked for on the way | KB |\n|---|---:|---:|---:|---:|\n${rows.join('\n')}`)
if (of('--json')) writeFileSync(of('--json'), JSON.stringify(kept))
process.exit(0)
