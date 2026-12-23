// The edge cases (WEB-41): one case per defect an independent verifier found on the built page,
// each the verifier's own repro made a check. Starts `vite preview` on a free port (so the page
// runs under the preview's COOP/COEP and Content-Security-Policy headers), drives the installed
// Chrome, and exits non-zero if any case fails. Synthetic recordings only, written into a
// `mktemp -d` directory that is deleted at the end: studio/dev/synth_gopro.py (numpy + ffmpeg)
// for the GoPro files, ffmpeg for a clip with no GPS.
//
//   npm run build && npm run edge [-- --only name,name] [--dist DIR] [--repeat N] [--throttle X]
//                                 [--jobs N] [--shard I/N] [--list] [--record]
//   PACER_PYTHON=<python with numpy>  (default python3)
//
// --dist previews another build (e.g. the base branch's, to see a case fail before its fix).
// --repeat runs each chosen case N times, --throttle slows each page's CPU X× (CDP): a flake that
// shows only on a slow runner (CI's 3-core software decode) is reproduced with both, as WEB-46's.
// --jobs runs N cases side by side, --shard one part of the suite, --list neither: edge-runner.mjs, which
// also turns a failure into the line and the wait it happened on.
// --browser webkit (WEB-49) drives Playwright's WebKit instead (no --throttle: that is CDP). Its Linux
// build decodes through GStreamer, not the Mac's AVFoundation: CI runs a few cases that need no film in it
// and only reports them (WEB-133); the rest is a Mac's, where the WebKit-only checks (compare-video-pane's) were measured on.
// --browser firefox (WEB-147) drives Playwright's Firefox, likewise. It lacks CDP and isMobile, tells of no half pixels, and no
// dialogs for files: `no-file-dialogs` is how a person's Firefox saves, the other cases keep the stand-in of newPage().

import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { basename, dirname, join } from 'node:path'
import { lapId, seedSocial } from './scale-seed.mjs'
import { chromium, firefox, webkit } from 'playwright'
import { complaints, walk } from './a11y.mjs'
import { options, runAll, serve, shared } from './edge-runner.mjs'

const args = process.argv.slice(2)
let only = null
let dist = null
let repeat = 1
let throttle = 1
let browserName = 'chrome'
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--only') only = new Set(args[++i].split(','))
  else if (args[i] === '--dist') dist = args[++i]
  else if (args[i] === '--repeat') repeat = Number(args[++i])
  else if (args[i] === '--throttle') throttle = Number(args[++i])
  else if (args[i] === '--browser') browserName = args[++i]
}
const web = new URL('..', import.meta.url).pathname
const root = join(web, '..')
const python = process.env.PACER_PYTHON || 'python3'
// WEB-130: this file is the parent (no browser, no directory: it hands out the cases) or one of its workers.
const worker = JSON.parse(process.env.PACER_EDGE_WORKER ?? 'null')
const tmp = worker?.tmp, fixtures = worker?.fixtures   // the worker's own; the recordings, made once for all of them

// ---- the recordings -----------------------------------------------------------------------------

// synth_gopro with its flat placeholder picture; `still` pins every fix to the first one's
// position (a kart parked with the camera on), speeds left as they were.
const GEN = `
import os, struct, sys
sys.path.insert(0, sys.argv[1])
from studio.dev import synth_gopro as sg
out, laps, chapters, still = sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5] == '1'
park = float(sys.argv[6]) if len(sys.argv) > 6 else 0.0
kw = {'origin': (46.0, -31.0)} if park or os.environ.get('EDGE_KNOWN') else {}
if park:
    # WEB-68: the kart parks part-way round its one lap (that fix's place, speeds 0 from there):
    # the trace ends before a second pass of the demo circuit's verified line, no lap.
    orig = sg._gps_rows
    def parked(*a, **k):
        media, rows = orig(*a, **k)
        cut = int(len(rows) * park)
        f0 = struct.unpack('>7i2H', rows[cut])
        return media, rows[:cut] + [struct.pack('>7i2H', f0[0], f0[1], f0[2], 0, 0, *struct.unpack('>7i2H', r)[5:])
                                    for r in rows[cut:]]
    sg._gps_rows = parked
if still:
    orig = sg._gps_rows
    def pinned(*a, **k):
        media, rows = orig(*a, **k)
        f0 = struct.unpack('>7i2H', rows[0])
        return media, [struct.pack('>7i2H', f0[0], f0[1], *struct.unpack('>7i2H', r)[2:]) for r in rows]
    sg._gps_rows = pinned
if os.environ.get('EDGE_DAMAGE'):
    # WEB-82: dropouts the gate cannot fill (0.6 s and 6 s of fixes removed), 2D fixes, a poor DOP
    # (dump_oracle.damage's windows, written into the file itself so the browser reads them too)
    orig2 = sg._gps_rows
    def damaged(*a, **k):
        media, rows = orig2(*a, **k)
        out_m, out_r = [], []
        for t, r in zip(media, rows):
            if 160.0 <= t < 160.6 or 300.0 <= t < 306.0:
                continue
            f = list(struct.unpack('>7i2H', r))
            if abs(t - 120.0) < 0.25: f[8] = 2
            if abs(t - 250.0) < 0.15: f[7] = 1500
            out_m.append(t); out_r.append(struct.pack('>7i2H', *f))
        import numpy as np
        return np.asarray(out_m), out_r
    sg._gps_rows = damaged
if os.environ.get('EDGE_SLOW'):
    # WEB-96: more slow laps, "lap:corner:grip factor,...": that lap's grip cut through that corner (0: all)
    drive = sg._driver
    def slowed(*a, **k):
        nearest, grip, brake = drive(*a, **k)
        for lap, cid, f in (x.split(':') for x in os.environ['EDGE_SLOW'].split(',')):
            grip[int(lap), int(cid) - 1 if int(cid) else slice(None)] *= float(f)
        return nearest, grip, brake
    sg._driver = slowed
if os.environ.get('EDGE_LINE_CORNER'):
    # WEB-125: the lap's last corner ends at the line (a kink on the main straight, the line just past it)
    kw['layout'] = [('S', 30.0), *sg.LAYOUT[1:-1], ('C', -45.0, 24.0), ('S', 330.0), ('C', -55.0, 52.0)]
if os.environ.get('EDGE_DAY'):
    # WEB-113.17: recorded that many days later
    import datetime
    sg.START_UTC += datetime.timedelta(days=int(os.environ['EDGE_DAY']))
if os.environ.get('EDGE_MARKED'):
    # WEB-97: a picture that says which frame it is: the chained frame number in 16 black or white
    # columns across the middle of the frame (clear of the overlay's pills), and a sound track.
    import subprocess
    import numpy as np
    def marked(path, truth, first_payload, n_payloads, ffmpeg):
        k = first_payload * sg.FRAMES_PER_PAYLOAD + np.arange(n_payloads * sg.FRAMES_PER_PAYLOAD)
        enc = subprocess.Popen([ffmpeg, '-nostdin', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '320x180',
                                '-r', '30000/1001', '-i', 'pipe:0', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
                                '-x264-params', 'keyint=30:min-keyint=30:scenecut=0:bframes=0', '-video_track_timescale', '30000',
                                '-n', path], stdin=subprocess.PIPE)
        for n in k:
            row = np.repeat(np.where((n >> np.arange(16)) & 1, 235, 20).astype(np.uint8), 20)
            f = np.full((180, 320), 90, np.uint8)
            f[60:120] = row
            enc.stdin.write(f.tobytes())
        enc.stdin.close()
        assert enc.wait() == 0
    kw = {'video': marked, 'audio': True}
for p in sg.generate(out, laps=laps, chapters=chapters, **kw).paths:
    print(p)
`
const gen = (name, laps, chapters, still = false, park = 0, env = {}) =>
  execFileSync(python, ['-c', GEN, root, join(fixtures, name), String(laps), String(chapters), still ? '1' : '0',
    ...(park ? [String(park)] : [])], { encoding: 'utf8', env: { ...process.env, ...env } })
    .trim().split('\n').filter(Boolean)
const ffmpeg = process.env.PACER_FFMPEG || execFileSync(python, ['-c',
  "import os, shutil, sys; print(shutil.which('ffmpeg') or shutil.which('ffmpeg', path=os.path.join(sys.prefix, 'bin')) or '')"],
{ encoding: 'utf8' }).trim()
if (!ffmpeg && !args.includes('--list')) throw new Error('ffmpeg not found (PACER_FFMPEG, PATH or the python env)')

const rec = {}
const need = (k, f) => (rec[k] ??= shared(fixtures, k, f))
const gp = () => need('gp', () => gen('gp', 6, 2))                 // two chapters, laps to time
const short = () => need('short', () => gen('short', 2, 1))        // one or two laps: the texts
const gp3 = () => need('gp3', () => gen('gp3', 10, 3))             // three chapters: one goes missing
const still = () => need('still', () => gen('still', 2, 1, true))  // every fix at one point
const long = () => need('long', () => gen('long', 13, 2))     // WEB-84: past 10 minutes (the clock's digit)
const hurt = () => need('hurt', () => gen('hurt', 6, 2, false, 0, { EDGE_DAMAGE: '1' }))  // WEB-82: dropouts
const slow = () => need('slow', () => gen('slow', 16, 2, false, 0, { EDGE_SLOW: '3:2:0.35,9:0:0.9,14:7:0.45' }))  // WEB-96: laps 3, 6, 14 cued, 9 not
const marked = () => need('marked', () => gen('marked', 6, 2, false, 0, { EDGE_MARKED: '1' }))  // WEB-97: each frame numbered
const known = () => need('known', () => gen('known', 6, 2, false, 0, { EDGE_KNOWN: '1' }))  // WEB-93: on the demo circuit's verified line
const lineCorner = () => need('lineCorner', () => gen('lineCorner', 4, 1, false, 0, { EDGE_LINE_CORNER: '1' }))  // WEB-125: a corner that ends at the line
const lineCornerLong = () => need('lineCornerLong', () => gen('lineCornerLong', 8, 1, false, 0, { EDGE_LINE_CORNER: '1' }))  // WEB-150: the same, with laps enough to play that corner
const slower = () => need('slower', () => gen('slower', 4, 1, false, 0, { EDGE_KNOWN: '1', EDGE_DAY: '-2', EDGE_SLOW: [0, 1, 2, 3, 4].map((k) => `${k}:0:0.95`).join() }))  // WEB-113.17: two days before known(), every lap slower
const parked = () => need('parked', () => gen('parked', 1, 1, false, 0.6))  // WEB-68: no lap
const clip = () => need('clip', () => {
  // A phone clip: H.264, no GoPro metadata track. Newer than every GoPro file in the drop.
  const p = join(fixtures, 'VID_20261219.mp4')
  execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30', '-t', '4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', p])
  const later = new Date(Date.now() + 3600e3)
  utimesSync(p, later, later)
  return [p]
})
const cut = () => need('cut', () => {
  // The first chapter, copied to 60 % of its bytes under its own name (the card pulled mid-copy).
  const src = gp()[0]
  const dir = join(fixtures, 'cut')
  execFileSync('mkdir', ['-p', dir])
  const b = readFileSync(src)
  writeFileSync(join(dir, basename(src)), b.subarray(0, Math.floor(b.length * 0.6)))
  return [join(dir, basename(src))]
})
// WEB-74: the three-chapter recording with chapter 2 cut to 60 % of its bytes (an incomplete copy
// between two good ones), and — `desync` — with chapter 1's GPMF track stretched 5 % past its
// video (each gpmd stts delta scaled: its fixes laid over longer payload spans, as a camera fault
// that drops the sync would leave them).
function stretchGpmd(b, factor) {
  const u32 = (o) => b.readUInt32BE(o), type = (o) => b.toString('latin1', o + 4, o + 8)
  const kids = function* (s, e) { for (let p = s; p + 8 <= e;) { const z = u32(p); if (z < 8) return; yield [p, p + z]; p += z } }
  const find = (s, e, t) => { for (const [a, z] of kids(s, e)) if (type(a) === t) return [a, z]; return null }
  const moov = find(0, b.length, 'moov')
  for (const [a, z] of kids(moov[0] + 8, moov[1])) {
    if (type(a) !== 'trak') continue
    const mdia = find(a + 8, z, 'mdia'), hdlr = mdia && find(mdia[0] + 8, mdia[1], 'hdlr')
    if (!hdlr || b.toString('latin1', hdlr[0] + 16, hdlr[0] + 20) !== 'meta') continue
    const minf = find(mdia[0] + 8, mdia[1], 'minf'), stbl = find(minf[0] + 8, minf[1], 'stbl'), stts = find(stbl[0] + 8, stbl[1], 'stts')
    for (let k = 0, n = u32(stts[0] + 12); k < n; k++) b.writeUInt32BE(Math.round(u32(stts[0] + 20 + 8 * k) * factor), stts[0] + 20 + 8 * k)
    return b
  }
  throw new Error('no meta trak')
}
const damaged = (name, edit) => need(name, () => {
  const dir = join(fixtures, name)
  execFileSync('mkdir', ['-p', dir])
  return gp3().map((src, k) => {
    const b = edit(k, readFileSync(src))
    writeFileSync(join(dir, basename(src)), b)
    return join(dir, basename(src))
  })
})
const unread = () => damaged('unread', (k, b) => k === 1 ? b.subarray(0, Math.floor(b.length * 0.6)) : b)
const desync = () => damaged('desync', (k, b) => k === 0 ? stretchGpmd(b, 1.05) : b)

// WEB-151: what else a card holds, {name: [paths]}
const odd = () => need('odd', () => JSON.parse(execFileSync(python, [join(web, 'scripts', 'make_odd_gopro.py'), join(fixtures, 'odd-files')],
  { encoding: 'utf8', env: { ...process.env, PACER_FFMPEG: ffmpeg } })))
/** WEB-151: the desktop's answer for each of `sets` (how many valid laps, or its load failure) and for each of `drops`
 *  ([[recordings opened first], [skip codes of the refused, by name]]); null where it cannot be imported. */
function desktopOdd(sets, drops) {
  try {
    return JSON.parse(execFileSync(python, ['-c', `
import json, logging, os, sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio import chapters, ingest
from studio.app import StudioWindow
from studio.session import Session
logging.disable(50)
sets, drops = json.loads(sys.argv[2])
def one(paths):
    try:
        return len(Session.load(paths).valid_lap_ids())
    except Exception as e:
        return StudioWindow._load_failure_message(paths, e)
def many(paths):
    c = chapters.open_candidates(chapters.group_into_recordings(paths), list, ingest.load_refusals)
    order = [i for i, x in enumerate(c) if x.refused is None]
    return chapters.opened_notice(c, order[0], {}) if order else chapters.none_opened_message(c, {})
print(json.dumps([{k: one(v) for k, v in sets.items()}, {k: many(v) for k, v in drops.items()}], ensure_ascii=False))
`, root, JSON.stringify([sets, drops])], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
  } catch (e) {
    if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    return null
  }
}
/** WEB-151: drops on the page as it stands, and waits for what the drop comes to: the valid laps, the lines, and how long it took. */
async function dropped(page, act) {
  await page.evaluate(() => { document.querySelector('.session')?.setAttribute('data-was', ''); window.__at = performance.now() })
  await act()
  const h = await page.waitForFunction(() => {
    const s = document.querySelector('.session:not([data-was])')
    if (!s?.querySelector('section.laps, .error, .video-only-line')) return null
    const line = (q) => s.querySelector(q)?.textContent ?? null
    return { ms: Math.round(performance.now() - window.__at), laps: s.querySelectorAll('section.laps tbody tr:not(.invalid)').length,
      file: line('.track .file'), error: line('.error span'), video: line('.video-only-line span'),
      notices: [...s.querySelectorAll('.notice:not(.video-only-line) span')].map((e) => e.textContent) }
  }, null, { timeout: 30000, polling: 20 })
  return h.jsonValue()
}

/** WEB-74: the desktop's own answer for `files` — its valid laps, its status-line skip and desync
 *  clauses, and its DATA TRUST rows named `terms` — or null where the desktop cannot be imported
 *  (CI's journey Python has numpy only: the case then holds the web to its kept answer). */
function desktopChapters(files, terms) {
  try {
    return JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio.session import Session
from studio import chapters
from studio.stats_trust import TrustSection
s = Session.load(sys.argv[3:])
sec = TrustSection()
sec.refresh(s)
loaded = [c.path for c in s.chapters.chapters]
terms = json.loads(sys.argv[2])
print(json.dumps({"laps": len(s.valid_lap_ids()),
  "notice": [chapters.skipped_notice(s.skipped_chapters, reasons=s.skip_reasons, loaded=loaded), chapters.desync_notice(s.chapters)],
  "rows": [[t, v, bool(c)] for t, v, c in sec.card.rows() if t in terms]}, ensure_ascii=False))
`, root, JSON.stringify(terms), ...files], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
  } catch (e) {
    if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    return null
  }
}

/** The DATA TRUST rows on the page, as (term, value, caveat). */
async function trustOnPage(page) {
  await page.click('details.stats > summary')
  await page.waitForSelector('#stats-tab-trust', { timeout: 30000 })
  await page.click('#stats-tab-trust')
  return page.$$eval('table.stats-trust tbody tr', (r) => r.map((x) => {
    const th = x.querySelector('th').textContent
    return [th.replace(/^⚠ /, ''), x.querySelector('td').textContent, th.startsWith('⚠ ')]
  }))
}

/** The first <video> plays: readyState ≥ 2, and once played its clock moves on by itself. */
async function videoPlays(page) {
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2, null, { timeout: 15000 })
  const t0 = await page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; void v.play(); return v.currentTime })
  await page.waitForFunction((a) => !document.querySelector('video').seeking && document.querySelector('video').currentTime > a + 0.3, t0, { timeout: 10000 })
  return page.evaluate(() => document.querySelector('video').currentTime)
}

// ---- the page -----------------------------------------------------------------------------------

const freePort = () =>
  new Promise((res, rej) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
    s.on('error', rej)
  })

async function preview(outDir) {
  const port = await freePort()
  const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1',
    ...(outDir ? ['--outDir', outDir] : [])], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((res, rej) => {
    server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
    server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
  })
  return { url: `http://127.0.0.1:${port}/`, server }
}

/** Waits until `fn` says yes in the page. For what has to be awaited there: `waitForFunction` takes the promise of an async
 *  function for a yes, and waits for nothing (WEB-158). */
async function until(page, fn, what, timeout = 30000) {
  for (const end = Date.now() + timeout; !(await page.evaluate(fn)); await new Promise((ok) => setTimeout(ok, 50))) if (Date.now() > end) throw new Error(what)
}
let deploys = 0
/** The site at an address of its own, to deploy anew under an open page: each deploy takes every hashed file of the one before off the
 *  server, and has another core.wasm. */
async function deployed() {
  const copy = join(tmp, `site-${++deploys}`)
  cpSync(dist ?? join(web, 'dist'), copy, { recursive: true })
  const own = await preview(copy), sw = readFileSync(join(copy, 'sw.js'), 'utf8')
  const manifest = JSON.parse(sw.match(/const MANIFEST = (\[.*?\])\n/)[1]), assets = manifest.map((e) => e.url).filter((u) => u.startsWith('assets/'))
  const sha = (f) => createHash('sha256').update(readFileSync(join(copy, f))).digest('hex')
  const core = manifest.find((e) => e.url.startsWith('core.wasm')).url
  const files = [...assets, core].map((u) => [u, sha(u.split('?')[0]), u.endsWith('.css') ? 'css' : u.startsWith('core') ? 'wasm' : 'javascript'])
  return { ...own, assets, files,
    /** The first version is kept whole: until then there is nothing of it but what the server has. */
    kept: (page) => until(page, async () => {
      if (!navigator.serviceWorker.controller) return false
      const n = JSON.parse((await (await fetch('./sw.js', { cache: 'no-store' })).text()).match(/const MANIFEST = (\[.*?\])\n/)[1]).length
      return (await (await caches.open((await caches.keys()).find((k) => k.startsWith('pacer-')))).keys()).length >= n
    }, 'the first version was not kept'),
    async deploy(page, n) {
      for (const f of assets) rmSync(join(copy, f), { force: true })
      writeFileSync(join(copy, 'core.wasm'), `core ${n}`)
      const next = manifest.filter((e) => !assets.includes(e.url)).map((e) => (e.url === core ? { ...e, url: `core.wasm?v=0000000${n}` } : e))
      writeFileSync(join(copy, 'sw.js'), sw.replace(/const MANIFEST = \[.*?\]\n/, `const MANIFEST = ${JSON.stringify(next)}\n`).replace(/"pacer-[0-9a-f]{12}"/, `"pacer-deploy0000${n}"`))
      await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => { window.__was = r.active; return r.update() }).then(() => {}))
      await until(page, async () => { const r = await navigator.serviceWorker.getRegistration(); return r.active !== window.__was && r.active.state === 'activated' && navigator.serviceWorker.controller === r.active && !r.installing && !r.waiting }, `deploy ${n} did not take over`)
    } }
}

const LAPS = 'section.laps tbody tr'
if (!['chrome', 'webkit', 'firefox'].includes(browserName)) throw new Error(`--browser chrome|webkit|firefox, not ${browserName}`)
if (browserName !== 'chrome' && throttle > 1) throw new Error('--throttle is Chrome-only (CDP)')
// Firefox keeps the isolated pages of a site in one process, and there, in Playwright's, a second tab takes the first one's Enter and Space
// for good: a button has the key and is not pressed (seen on a page of two lines too). A process each, as two sites have.
const browser = !worker ? null : browserName === 'webkit' ? await webkit.launch({ headless: true })
  : browserName === 'firefox' ? await firefox.launch({ headless: true, firefoxUserPrefs: { 'dom.ipc.processCount.webCOOP+COEP': 8 } }) : await chromium.launch({ channel: 'chrome', headless: true })
const site = worker && { url: worker.url }

/** The same server at a port of its own. */
function ownOrigin(base) {
  const to = new URL(base), open = new Set()
  return new Promise((ok, no) => {
    const s = createServer((a) => {
      const b = connect(to.port, to.hostname)
      for (const [x, y] of [[a, b], [b, a]]) { open.add(x); x.on('error', () => y.destroy()); x.on('close', () => { open.delete(x); y.destroy() }); x.pipe(y) }
    }).listen(0, '127.0.0.1', () => ok({ url: Object.assign(new URL(base), { port: s.address().port }).href, close: () => { s.close(); for (const x of open) x.destroy() } }))
    s.on('error', no)
  })
}

/** An error the page logged. In Firefox two are told of a page that is being left, and are nothing of the page's: Playwright's own script
 *  on a worker it was reading, and what the service worker was still answering (25 pages left once at rest: none; at once: 13, each whole). */
const isError = (m) => m.type() === 'error' && !(browserName === 'firefox' && /chrome:\/\/juggler\/|A ServiceWorker intercepted the request and encountered an unexpected error/.test(m.text()))

/** A fresh context (its own OPFS, caches and service worker) with the save picker stubbed into
 *  OPFS, as journey.mjs does, and every CSP violation recorded. Dates read the same on every machine (en-GB). */
async function newPage(base = site.url, ctxOpts = {}) {
  const opts = { viewport: { width: 1400, height: 900 }, hasTouch: true, locale: 'en-GB', ...ctxOpts }
  if (browserName === 'firefox') delete opts.isMobile   // Playwright's Firefox has no phone to be: the window and the finger stay
  // WebKit's own contexts are private windows, which have no private file system (WEB-123): a profile on disk is an ordinary one.
  // But all its profiles share one private file system for an origin, kept under ~/Library: a case met the last one's videos, and
  // hundreds of MB stayed behind. So there each context has an origin of its own (WEB-133), emptied as it closes.
  const door = browserName === 'webkit' ? await ownOrigin(base) : null
  base = door?.url ?? base
  const ctx = browserName === 'webkit' ? await webkit.launchPersistentContext(mkdtempSync(join(tmp, 'profile-')), { headless: true, ...opts }) : await browser.newContext(opts)
  const page = await ctx.newPage()
  if (door) {
    const close = ctx.close.bind(ctx)
    ctx.close = async () => {
      const last = await ctx.newPage().catch(() => null)
      for (const p of ctx.pages()) if (p !== last) await p.close().catch(() => {})   // or a video still being made comes back
      await last?.goto(`${base}manifest.webmanifest`).then(() => last.evaluate(async () => { const d = await navigator.storage.getDirectory(); for await (const n of d.keys()) await d.removeEntry(n, { recursive: true }).catch(() => {}) })).catch(() => {})
      await close()
      door.close()
    }
  }
  if (throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
  // Every uncaught page error and console error fails the case (checked after it, and after a
  // short settle so a late one from a just-mounted view is not missed). Nothing is allow-listed:
  // a case that provokes an error on purpose catches it in the page instead.
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(`page error: ${e.message} ${(e.stack ?? '').split('\n')[1]?.trim() ?? ''}`))
  page.on('console', (m) => isError(m) && page.errors.push(`console error: ${m.text()} @ ${m.location().url}:${m.location().lineNumber}`))
  await page.addInitScript(() => {
    window.__csp = []
    addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`))
    window.showSaveFilePicker = async (o) => {
      const dir = await navigator.storage.getDirectory()
      window.__savedAs = o?.suggestedName ?? 'export.mp4'
      return dir.getFileHandle(window.__savedAs, { create: true })
    }
  })
  page.base = base
  return page
}

/** WEB-123: an iPhone's window under Safari's bars, and its pointer. */
const PHONE = { viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
/** A finger put down at `from`, moved by `by` and lifted: the browser's own touch, that may scroll (CDP, so Chrome alone). */
async function finger(page, [x, y], [dx, dy], steps = 12) {
  const cdp = await page.context().newCDPSession(page), send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', [{ x, y }])
  for (let i = 1; i <= steps; i++) { await send('touchMove', [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }]); await page.waitForTimeout(16) }
  await send('touchEnd', [])
  await cdp.detach()
}

/** The clipboard, to be read by copied(): Chrome can be allowed it; no other lets a page read it unasked, so there what the page hands over is read. */
const clipboard = (page) => (browserName === 'chrome' ? page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.base).origin })
  : page.addInitScript(() => { const c = navigator.clipboard, write = c.writeText.bind(c); c.writeText = (s) => write(s).then(() => { window.__copied = s }) }))
const copied = (page) => page.evaluate(() => window.__copied ?? navigator.clipboard.readText())
/** Counts the scans started, in `window.__scans`. */
const countScans = (page) => page.addInitScript(() => {
  window.__scans = 0
  const W = window.Worker
  window.Worker = class extends W { constructor(u, o) { super(u, o); if (/scan\.worker/.test(u)) window.__scans++ } }
})

/** Opens `files` through the file input; resolves to what the page showed. */
async function open(page, files, query = '?perf') {
  await page.goto(page.base + query)
  await page.setInputFiles('#file', files)
  return Promise.race([
    page.waitForSelector(LAPS, { timeout: 30000 }).then(() => 'laps'),
    page.waitForSelector('.error', { timeout: 30000 }).then(() => 'error'),
    page.waitForSelector('.video-only-line', { timeout: 30000 }).then(() => 'video-only'),
  ])
}

const text = (page, sel) => page.$eval(sel, (e) => e.textContent.trim()).catch(() => null)
const lapCount = (page) => page.$$eval(LAPS, (r) => r.length)
const selected = (page) => page.$eval('section.laps tr.sel td', (td) => td.firstChild.textContent.trim()).catch(() => null)

/** Stages a drop of `files` in the page: `window.__fireDrop()` then dispatches it synchronously,
 *  so a case can drop in the same task as a click (drop() needs a round trip first). */
async function stageDrop(page, files) {
  await page.evaluate(() => {
    const i = document.createElement('input')
    i.type = 'file'
    i.multiple = true
    i.id = '__stage'
    i.hidden = true
    document.body.append(i)
  })
  await page.setInputFiles('#__stage', files)
  await page.evaluate(() => {
    const dt = new DataTransfer()
    for (const f of document.getElementById('__stage').files) dt.items.add(f)
    document.getElementById('__stage').remove()
    window.__fireDrop = () => document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
}

/** WEB-102: keeps `files` in the page's OPFS, for dropsAs() to drop in a later document of the context. */
async function keepFiles(page, files) {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: '__keep', hidden: true })))
  await page.setInputFiles('#__keep', files)
  await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    for (const f of document.getElementById('__keep').files) await f.stream().pipeTo(await (await dir.getFileHandle(f.name, { create: true })).createWritable())
  })
}
/** In every later document: the kept files dropped in the first frame, or the first change of the page, in
 *  which `?when=` holds. No round trip to this script, so a drop can land before the first idle moment. */
const dropsAs = (names) => {
  const when = new URLSearchParams(location.search).get('when')
  if (!when) return
  const cards = () => document.querySelectorAll('.soc-card').length
  const holds = { // Firefox may paint the page a moment before its script runs: then, as nobody's hand is so quick, with the script.
    paint: () => performance.getEntriesByType('paint').length && performance.getEntriesByName('pacer:interactive').length, nav: () => document.getElementById('nav'),
    skeletons: () => document.querySelector('.soc-skel.card'), answers: () => document.querySelector('.soc-skel.card'), cards }[when]
  const files = navigator.storage.getDirectory().then((d) => Promise.all(names.map((n) => d.getFileHandle(n).then((h) => h.getFile()))))
  void files.then((fs) => {
    const go = () => {
      if (!holds()) return
      see.disconnect()
      clearInterval(poll)
      const dt = new DataTransfer()
      for (const f of fs) dt.items.add(f)
      window.__at = { nav: !!document.getElementById('nav'), cards: cards(), ms: Math.round(performance.now()) }
      dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
    }
    const see = new MutationObserver(go), poll = setInterval(go, 1)
    see.observe(document, { subtree: true, childList: true })
  })
}

/** A drop of `files` built inside the page (a DataTransfer of File objects, no handles). */
async function drop(page, files) {
  await page.evaluate(() => {
    const i = document.createElement('input')
    i.type = 'file'
    i.multiple = true
    i.id = '__drop'
    i.hidden = true
    document.body.append(i)
  })
  await page.setInputFiles('#__drop', files)
  await page.evaluate(() => {
    const dt = new DataTransfer()
    for (const f of document.getElementById('__drop').files) dt.items.add(f)
    document.getElementById('__drop').remove()
    dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
}

function expect(cond, what) {
  if (!cond) throw new Error(what)
}

async function exportStart(page) {
  await page.click('text=Export fastest lap')
  await page.waitForSelector('[data-export=running]', { timeout: 10000 })
}

// ---- WEB-98: the social pages -------------------------------------------------------------------

/** Every request the page makes that is not to its own origin (or its own blob:/data:). */
function foreign(page) {
  const out = [], own = new URL(page.base).origin
  page.on('request', (r) => { if (!/^(blob|data):/.test(r.url()) && new URL(r.url()).origin !== own) out.push(r.url()) })
  return out
}
/** Runs one part of a case; a failure in it says which. */
const step = async (label, f) => {
  try {
    return await f()
  } catch (e) {
    throw new Error(`[${label}] ${e.message}`, { cause: e })
  }
}
const hash = (page, h) => page.evaluate((x) => { location.hash = x }, h)
/** How many colours a canvas shows: a blank one has 1, an antialiased coloured line dozens. */
const inksOf = (c) => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set()
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) seen.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4)
  return seen.size
}
const inks = (page, sel) => page.$eval(sel, inksOf)
/** Drawn: more than `n` colours, within the few frames a just-mounted canvas takes. */
const drawn = async (page, sel, n, what) => {
  await page.waitForSelector(sel)
  let got = 0
  for (let i = 0; i < 40 && (got = await inks(page, sel)) <= n; i++) await page.waitForTimeout(50)
  expect(got > n, `${what} is blank (${got} colours)`)
}
/** Nothing past the right edge of a phone's page, in the page's own font and in a wide one (WEB-103: a
 *  Linux system font is a sixth wider than the Mac's, and a table fitted only the Mac's). Verdana, or
 *  DejaVu Sans, which has its widths, is on every machine this runs on; checked, or the second pass
 *  would prove nothing. A failure names the outermost of the widest elements: what a box of its own
 *  clips or scrolls does not count. A table stays inside its panel too, or it is drawn over the next. */
const WIDE = 'Verdana, "DejaVu Sans"'
/** Every text on the page or its open sheet readable and every control named (WEB-124); a sheet's main button in sight on a phone and on a desk. */
const readable = async (page, what) => {
  for (const [width, height] of [[390, 700], [1280, 720]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    const bad = await complaints(page, browserName === 'chrome')
    expect(!bad.length, `${what} at ${width}: ${bad.slice(0, 4).join('; ')}`)
    const low = await page.evaluate(() => { const b = document.querySelector('dialog[open] .primary'); b?.closest('dialog').scrollTo(0, 0); return b ? b.getBoundingClientRect().bottom - innerHeight : 0 })
    expect(low <= 0, `${what} at ${width}: its main button is ${Math.round(low)} px under the window`)
    if (width === 390 && await page.$('dialog[open]')) {   // WEB-149: the Tab key's way through the sheet
      const size = page.viewportSize()
      await page.setViewportSize({ width, height: 600 })   // so that it scrolls
      const w = await walk(page, { key: browserName === 'webkit' ? 'Alt+Tab' : 'Tab' })
      await page.setViewportSize(size)
      expect(w.n > 1 && !w.bad.length, `${what}, by the keyboard: ${w.n} stops; ${w.bad.slice(0, 3).join('; ')}`)
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 })
}
const fits = async (page, what) => {
  // The navigation takes its place for a new width a moment after the resize (nav.ts): under load, after any fixed wait (WEB-136).
  await page.waitForFunction(() => { const n = document.getElementById('nav'); return !n || n.classList.contains('dock') === matchMedia('(max-width: 700px)').matches }, null, { timeout: 5000 }).catch(() => {})
  for (const font of ['', WIDE]) {
    const [w, vw, worst, ratio] = await page.evaluate((f) => {
      const root = document.documentElement
      f ? root.style.setProperty('--font', f) : root.style.removeProperty('--font')
      const c = document.createElement('canvas').getContext('2d')
      const width = (x) => { c.font = `16px ${x}`; return c.measureText('This lap (s) Record').width }
      const boxed = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false }
      let worst = null, right = innerWidth + 0.5
      for (const e of document.body.querySelectorAll('*')) {
        const r = e.getBoundingClientRect()
        if (r.width && r.right > right && !boxed(e)) { right = r.right; worst = `<${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> "${e.textContent.trim().slice(0, 40)}" ends at ${right.toFixed(1)}` }
      }
      const out = [root.scrollWidth, innerWidth, worst, f ? width(f) / width('Arial, "Liberation Sans"') : 1]
      for (const t of document.querySelectorAll('.soc-panel > .soc-table')) {
        const p = t.parentElement, over = t.getBoundingClientRect().right - (p.getBoundingClientRect().right - parseFloat(getComputedStyle(p).paddingRight))
        if (over > 1.5) out[2] ??= `<table class="${t.className}"> "${t.textContent.slice(0, 40)}" ${over.toFixed(1)} px past its panel`
      }
      root.style.removeProperty('--font')
      return out
    }, font)
    // CI's Ubuntu measures its DejaVu Sans at 1.10× Arial, the Mac its Verdana at more: 1.05 still proves a wider font.
    expect(!font || ratio > 1.05, `no wide font on this machine: ${ratio.toFixed(2)}× Arial`)
    expect(w <= vw && !worst, `${what}, ${font ? 'a wide font' : 'its own font'}: ${w} px wide at ${vw}: ${worst ?? 'no element found past the edge'}`)
  }
}
/** Inside a phone's, a tablet's and a desk's width, each once the navigation has taken its place there. */
const fitsAll = async (page, what) => {
  for (const w of [360, 768, 1280]) {
    await page.setViewportSize({ width: w, height: 800 })
    await page.waitForFunction((phone) => !!document.querySelector('#nav.dock') === phone, w <= 700)
    await page.waitForTimeout(80)
    await fits(page, what(w))
  }
}
// WEB-154: what the page shows of its start/finish line: the table, the words on the map, the lap and the place in the video.
const lineState = (page) => page.evaluate(() => {
  const y = window.__pacerProxy.sync(), s = y.session, rows = [...document.querySelectorAll('section.laps tbody tr:not(.invalid)')], all = [...document.querySelectorAll('section.laps tbody tr')]
  const t = y.currentT, q = (c) => document.querySelector(c)?.textContent ?? null, cell = (r, k) => r.children[k]
  const quick = document.querySelector('section.laps tr.fastest')
  return { hover: matchMedia('(hover: hover)').matches, provisional: s.track.provisional, confirmed: !!s.track.confirmed, line: [...s.track.line], stars: document.querySelectorAll('section.laps .star').length,
    best: rows.filter((r) => cell(r, 2).textContent === 'best').length, gaps: rows.map((r) => cell(r, 2).textContent), times: all.map((r) => cell(r, 1).textContent).join(' '), timesFirst: all[1] ? cell(all[1], 1).textContent : '',
    muted: rows.length > 0 && rows.every((r) => [1, 2].every((k) => getComputedStyle(cell(r, k)).fontStyle === 'italic')) && (!quick || Number(getComputedStyle(cell(quick, 1)).fontWeight) < 600),
    tip: rows[0] ? cell(rows[0], 2).title : '', cue: q('.start-cue'), why: q('.start-why'), say: q('.map-say'), head: q('.track'), cols: document.querySelectorAll('section.laps thead th.s').length,
    shown: [...document.querySelectorAll('.sector-h.start')].map((h) => getComputedStyle(h).opacity), t, sel: Number(document.querySelector('section.laps tr.sel td')?.firstChild.textContent) || null,
    under: s.laps.find((l) => l.valid && t >= l.startMediaT && t < l.endMediaT)?.n ?? null }
})
/** Undo and Revert are whole and on top: no menu or other control of the map over any corner of them (WEB-154: the Line menu was). */
const lineEditClear = async (page, n, what) => {
  const got = await page.$$eval('.line-edit button', (bs) => bs.map((b) => {
    b.scrollIntoView({ block: 'center' })
    const r = b.getBoundingClientRect(), m = document.querySelector('.slot-map').getBoundingClientRect()
    const at = [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4]].every(([x, y]) => document.elementFromPoint(x, y) === b)
    return [b.textContent, at && r.left >= m.left && r.right <= m.right]
  }))
  expect(got.length === n && got.every((g) => g[1]), `${what}: a button for the line is covered or cut: ${JSON.stringify(got)}`)
}
/** The late message is in, and no cut is on its way. */
const lineSettled = (page) => page.waitForFunction(() => { const s = window.__pacerProxy?.sync()?.session, h = document.querySelector('.sector-hs'); return !!s?.stats?.trust && !!h && h.dataset.cutting === undefined })
/** The window this wide, and its media queries asked again: they are with the next frame, not with the size. */
const sized = async (page, width) => {
  await page.setViewportSize({ width, height: 800 })
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
}
/** The Share sheet with its tracks in. Share waits for them itself (WEB-109, `social-share-early`), but a field
 *  can only be set once it is there (WEB-108: a wait on every `<option>` of the sheet was over before they came). */
const sheetReady = (page) => page.waitForFunction(() => document.querySelector('.soc-fields select')?.options.length > 1)
/** Shares the open recording's lap `n` as `who` (null: as the sheet starts), at `track` or at a new one called `name`; resolves to its id. */
const shareLap = async (page, n, { track, name, who = null, caption = '' }) => {
  await hash(page, '#/analyse')
  await page.click(`${LAPS}:nth-child(${n}) td:nth-child(2)`)
  await page.click('#nav >> text=Share lap')
  await sheetReady(page)
  const field = (l) => page.locator('.soc-sheet label', { hasText: l })
  await field(/^Track(?! name)/).locator('select').selectOption({ label: track ?? 'New track…' })
  if (name) await field('Track name').locator('input').fill(name)
  if (who) await field('Who can see it').locator('select').selectOption(who)
  const was = await field('Who can see it').locator('select').inputValue()
  await field('Caption').locator('input').fill(caption)
  await page.click('.soc-sheet button.primary')
  await page.waitForSelector('text=Shared on this browser')
  const to = await page.locator('.soc-sheet a', { hasText: 'See it' }).getAttribute('href')
  await page.click('.soc-sheet >> text="Done"')
  return { id: to.slice('#/lap/'.length), was }
}
/** What is behind "More" on one's own lap or session, and behind "Settings" on Me (WEB-145), in sight. */
const more = async (page) => {
  const b = page.locator('.soc-fold')
  if (await b.getAttribute('aria-expanded') === 'false') await b.click()
  await page.waitForSelector('.soc-own')
}
/** The page as `handle` reads it, in the same browser (WEB-111: `?social-as`). */
const reader = async (page, handle, more = '', at = '#/', there = '.soc-card') => {
  const p = await page.context().newPage()
  p.errors = page.errors
  p.on('pageerror', (e) => page.errors.push(`page error (${handle}): ${e.message}`))
  p.on('console', (m) => isError(m) && page.errors.push(`console error (${handle}): ${m.text()}`))
  p.base = `${page.base}?social-as=${handle}${more}`
  p.out = foreign(p)
  await p.goto(p.base + at)
  await p.waitForSelector(there)
  return p
}
/** Its author changes, on its own page, who sees lap `id`. */
const seenBy = async (page, id, v) => {
  await hash(page, `#/lap/${id}`)
  await page.waitForSelector('.soc-lap-head .soc-fold')
  await more(page)
  const pick = page.locator('.soc-lap-head select[aria-label="Who can see it"]')
  await pick.waitFor()
  await pick.selectOption(v)
  await page.waitForFunction((w) => { const t = document.querySelector('.soc-lap-what').textContent; return w === 'public' ? !/Only me|Followers/.test(t) : t.includes(w === 'private' ? 'Only me' : 'Followers') }, v)
}
/** Opens `h` afresh and waits for what settles it; whether it links to lap `id`. */
const linksTo = async (page, h, settled, id) => {
  await page.goto(page.base + h)
  await page.reload()
  await page.waitForSelector(settled)
  await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'))
  return page.evaluate((x) => !!document.querySelector(`a[href="#/lap/${x}"]`), id)
}
/** The sheet to mute, block and report, opened from `sel` and ready. */
const moderate = async (page, sel) => {
  await page.locator(sel).first().click()
  await page.waitForSelector('.soc-mod li button:not(:disabled)')
  await page.waitForFunction(() => !document.querySelector('.soc-mod li:nth-child(2) button').disabled)
}
/** The page's day is the one after the newest sample lap, whenever this runs; `days` later. */
const dayAfter = (page, days = 0) => page.addInitScript((d) => { const Real = Date, off = Date.UTC(2026, 11, 21 + d, 12) - Real.now(), now = () => Real.now() + off
  window.Date = new Proxy(Real, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [now()], N), get: (T, k) => (k === 'now' ? now : Reflect.get(T, k)) }) }, days)
/** Opens the synthetic recording and shares its `n` quickest laps at a sample track, slowest of them first. */
/** Opens `files` again and the sheet, and says who would see the lap. */
async function shareAgain(page, files) {
  expect(await open(page, files, '?again') === 'laps', 'no laps')
  await page.click('#nav >> text=Share lap')
  await sheetReady(page)
  return page.locator('.soc-sheet label', { hasText: 'Who can see it' }).locator('select').inputValue()
}
async function shareSome(page, n, track, cls) {
  expect(await open(page, gp(), '?r') === 'laps', 'no laps')
  const order = (await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map((t, i) => [secs(t), i + 1]).sort((a, b) => a[0] - b[0]).slice(0, n).reverse()
  for (const [, lap] of order) {
    await page.click('#nav >> text=Share lap')
    await sheetReady(page)
    const field = (name) => page.locator('.soc-sheet label', { hasText: name }).locator('select')
    await field(/^Lap/).selectOption(String(lap))
    await field(/^Track(?! name)/).selectOption({ label: track })
    await field('Class').selectOption(cls)
    if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
    await page.click('.soc-sheet button.primary')
    await page.waitForSelector('text=Shared on this browser')
    await page.click('.soc-sheet >> text=Done')
  }
  return order.map(([ms]) => ms)
}
/** Signed seconds as printed, in ms. */
const thouOf = (t) => Math.round(+t.replace('−', '-').replace(' s', '') * 1000)
const secs = (t) => { const m = t.match(/(\d+):(\d\d\.\d{3})/); return m ? Math.round((60 * m[1] + +m[2]) * 1000) : NaN }

/** WEB-114: only the cards near the window are in the page. Every card of Home's list, `read` off it as the page is
 *  gone down from its top, in the order each says it has. */
const everyCard = (page, read) => page.evaluate(async (src) => {
  const read = new Function(`return (${src})`)(), got = new Map()
  scrollTo(0, 0)
  for (let waited = 0; waited < 400;) {
    await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)))
    for (const c of document.querySelectorAll('.soc-card')) if (!got.has(c.ariaPosInSet)) got.set(c.ariaPosInSet, read(c))
    if (scrollY + innerHeight < document.documentElement.scrollHeight - 2) { scrollBy(0, innerHeight * 0.7); waited = 0 }
    else if (document.querySelector('.soc-end, .soc-empty')) break
    else waited++
  }
  return [...got].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
}, String(read))
/** Scrolls Home until the card of `href` is in the middle of the window. */
const toCard = (page, href) => step(`the card of ${href}`, () => page.evaluate(async (h) => {
  scrollTo(0, 0)
  for (let i = 0; i < 2000; i++) {
    await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)))
    const a = document.querySelector(`.soc-card .soc-thumb[href="${h}"]`)
    if (a) return a.closest('.soc-card').scrollIntoView({ block: 'center' })
    scrollBy(0, innerHeight * 0.7)
  }
  throw new Error('is not on Home')
}, href))
/** In the page from its start: Chrome's layout-shift score, and what every frame shows of Home's list. */
const watchList = () => {
  window.__cls = 0
  window.__seen = { cards: 0, videos: 0, blank: 0, skeletons: 0 }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__cls += e.value; window.__moved = e.sources?.map((s) => s.node?.className || s.node?.nodeName).join() } }).observe({ type: 'layout-shift', buffered: true }) } catch { /* WebKit has none */ }
  const look = () => {
    const w = window.__seen, list = document.querySelector('.soc-list[role=feed]'), cards = [...document.querySelectorAll('.soc-card')]
    w.cards = Math.max(w.cards, cards.length)
    w.videos = Math.max(w.videos, document.querySelectorAll('.soc-feed video').length)
    w.skeletons += document.querySelectorAll('.soc-home .soc-skel').length
    if (list) {
      // What of the window the list has, less the cards and the 16 px between them.
      const L = list.getBoundingClientRect(), a = Math.max(0, L.top), b = Math.min(innerHeight, L.bottom)
      const full = cards.reduce((n, c) => { const r = c.getBoundingClientRect(); return n + Math.max(0, Math.min(b, r.bottom + 16) - Math.max(a, r.top)) }, 0)
      w.blank = Math.max(w.blank, b - a - full)
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
/** WEB-118. In the page from its start: what is written on a canvas since it was last cleared, which frame a sample lap's
 *  video shows (its strip of 16 cells), and every <video> ever made, held here so that one taken off the page is seen too. */
const WATCHED = () => {
  const said = new WeakMap(), P = CanvasRenderingContext2D.prototype, { clearRect, fillText } = P, films = []
  P.clearRect = function (...a) { said.set(this.canvas, ''); return clearRect.apply(this, a) }
  P.fillText = function (t, ...a) { said.set(this.canvas, (said.get(this.canvas) ?? '') + t); return fillText.call(this, t, ...a) }
  const hud = () => document.querySelector('.w-lap:not([inert]) .w-hud')
  window.__hud = () => said.get(hud()) ?? ''
  window.__clock = () => { const m = window.__hud().match(/(\d):(\d\d\.\d{3})/); return m ? Math.round(60000 * m[1] + 1000 * m[2]) : null }
  window.__lapsNow = () => [location.hash, ...[...document.querySelectorAll('.w-lap')].map((l) => { const v = l.querySelector('video'); return `${l.inert ? '' : '*'}${l.ariaPosInSet}:${v ? [v.paused, v.currentTime.toFixed(2), v.readyState].join() : '-'}` })].join(' ')
  const c = new OffscreenCanvas(320, 6), g = c.getContext('2d', { willReadFrequently: true })
  window.__frame = () => {
    const v = document.querySelector('.w-lap:not([inert]) video')
    g.drawImage(v, 0, v.videoHeight - 11, v.videoWidth, 8, 0, 0, 320, 6)
    const px = g.getImageData(0, 3, 320, 1).data
    return Array.from({ length: 16 }, (_, k) => (px[4 * (20 * k + 10)] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0)
  }
  let most = 0
  const make = Document.prototype.createElementNS, alive = (v) => !!v.getAttribute('src') || v.readyState > 0 || !v.paused
  Document.prototype.createElementNS = function (ns, tag, ...a) { const e = make.call(this, ns, tag, ...a); if (tag === 'video') films.push(e); return e }
  const plain = Document.prototype.createElement
  Document.prototype.createElement = function (tag, ...a) { const e = plain.call(this, tag, ...a); if (tag === 'video') films.push(e); return e }
  const look = () => { most = Math.max(most, films.filter(alive).length); requestAnimationFrame(look) }
  requestAnimationFrame(look)
  // `off`: only those no page shows any more (Home may play a preview of its own).
  window.__films = (off = false) => { const on = films.filter((v) => alive(v) && !(off && v.isConnected)); return { made: films.length, most, alive: on.length, playing: on.filter((v) => !v.paused).length } }
}
const CLOCK = (t) => { const m = t.match(/(\d):(\d\d\.\d{3})/); return m ? Math.round(60000 * m[1] + 1000 * m[2]) : NaN }
const inSight = () => [...document.querySelectorAll('.soc-card')].map((c) => [c.ariaPosInSet, c.querySelector('.soc-thumb').hash, Math.round(c.getBoundingClientRect().top)]).filter((c) => c[2] > -300 && c[2] < innerHeight).sort((a, b) => a[0] - b[0]).join(' ')
// ---- WEB-115: lap files ---------------------------------------------------------------------------

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
/** The hash at the end of a lap file, from web/docs/social/LAPFILE.md and not from the app's code. */
const sealOf = (b) => { const all = []; for (let i = 0; i < b.length; i += 2 ** 20) all.push(createHash('sha256').update(b.subarray(i, i + 2 ** 20)).digest()); return createHash('sha256').update(Buffer.concat(all)).digest() }
/** One made here: `m` its text (an object, or as it is), `parts` by name; `asIs`: the text says what it likes of the parts. */
function pacerlap(m, parts = {}, { major = 1, minor = 0, asIs = false } = {}) {
  const list = Object.entries(parts), said = typeof m === 'string' || m === null || asIs || !m.lap ? m : { ...m, parts: list.map(([name, b]) => ({ name, bytes: b.length })) }
  const t = Buffer.from(typeof said === 'string' ? said : JSON.stringify(said)), head = Buffer.alloc(16)
  head.write('PACERLAP', 'latin1')
  head.writeUInt16LE(major, 8)
  head.writeUInt16LE(minor, 10)
  head.writeUInt32LE(t.length, 12)
  const body = Buffer.concat([head, t, ...list.map(([, b]) => b)])
  return Buffer.concat([body, sealOf(body)])
}
function readPacerlap(b) {
  expect(b.toString('latin1', 0, 8) === 'PACERLAP' && b.readUInt16LE(8) === 1 && b.readUInt16LE(10) === 0, `not a lap file: ${b.subarray(0, 16).toString('hex')}`)
  expect(sealOf(b.subarray(0, b.length - 32)).equals(b.subarray(b.length - 32)), 'its hash is not that of what is in it')
  let at = 16 + b.readUInt32LE(12)
  const m = JSON.parse(b.toString('utf8', 16, at)), parts = {}
  for (const p of m.parts) parts[p.name] = b.subarray(at, (at += p.bytes))
  expect(at === b.length - 32, `its parts end at ${at} of ${b.length - 32}`)
  return { m, parts }
}
/** A lap (or the whole session) of `files` shared at Tinder Hollow by Anna Öz, its page open and its video made. */
async function lapToSave(page, files, { session = false, video = false, caption = '', lapN = 2, kart = '', latency = 0 } = {}) {
  await page.goto(`${page.base}#/me`)
  await page.click('text=Edit profile')
  await page.fill('input[name=name]', 'Anna Öz')
  await page.fill('input[name=handle]', 'anna_oz')
  await page.click('.soc-form >> text=Save')
  await page.waitForFunction(() => document.querySelector('.soc-profile h1')?.textContent === 'Anna Öz' && !document.querySelector('.soc-form'))
  expect(await open(page, files, `?tosave&social-latency=${latency}`) === 'laps', 'no laps')
  if (!session) await page.click(`${LAPS}:nth-child(${lapN}) td:nth-child(2)`)
  await page.click(`#nav >> text=Share ${session ? 'session' : 'lap'}`)
  await sheetReady(page)
  await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
  if (kart) await page.locator('.soc-sheet label', { hasText: 'Class' }).locator('select').selectOption(kart)
  await page.locator('.soc-sheet label', { hasText: 'Caption' }).locator('input').fill(caption)
  await page.setChecked('.soc-check input', video)
  const made = video ? page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 60000 }) : null
  await page.click('.soc-sheet button.primary')
  // Its whole text: "Who can see it" is there from the start, and pressed while the lap was still being shared it opened nothing (WEB-139).
  await page.click('.soc-sheet >> text="See it"')
  await made
  const id = await page.evaluate(() => location.hash.split('/')[2])
  await hash(page, `#/lap/${id}`)
  await page.waitForSelector(video ? '.soc-lap video' : '.soc-lap h1')
  return { id, film: video ? await page.waitForFunction(() => document.querySelector('.soc-lap video')?.duration || 0).then((h) => h.jsonValue()) : 0 }
}
/** Makes a lap's video longer by `pad` bytes: an MP4's own padding, after its end. */
async function padClip(page, id, pad) {
  await page.evaluate(async ([id, pad]) => {
    const h = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle(`${id}.mp4`), at = (await h.getFile()).size, box = new Uint8Array(pad)
    new DataView(box.buffer).setUint32(0, pad)
    box.set(new TextEncoder().encode('free'), 4)
    const w = await h.createWritable({ keepExistingData: true })
    await w.write({ type: 'write', position: at, data: box })
    await w.close()
    await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'), s = t.objectStore('social'), g = s.get(`post:${id}`); g.onsuccess = () => { g.result.post.media.video.bytes = at + pad; s.put(g.result) }; t.oncomplete = () => { o.result.close(); ok() } } })
  }, [id, pad])
}
async function openSaving(page) {
  await more(page)
  await page.click('.soc-acts >> text=Save as file…')
  await page.waitForSelector('.soc-sheet button.primary')
}
/** The page's lap saved where there is no save dialog: the browser's own download, as bytes. */
async function download(page) {
  await openSaving(page)
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('.soc-sheet button.primary')])
  const b = readFileSync(await d.path())
  expect(/^Tinder Hollow \d\.\d\d\.\d{3}\.pacerlap$/.test(d.suggestedFilename()), `it is called ${d.suggestedFilename()}`)
  await page.click('.soc-sheet >> text=Done')
  return b
}
/** A file the stubbed save dialog wrote (newPage). */
async function fromStore(page, name) {
  const all = []
  for (let at = 0; ; at += 6e6) {
    const s = await page.evaluate(async ([n, at]) => {
      const f = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile(), r = new FileReader()
      return new Promise((ok) => { r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(f.slice(at, at + 6e6)) })
    }, [name, at])
    if (!s || s === 'data:') return Buffer.concat(all)
    all.push(Buffer.from(s, 'base64'))
  }
}
/** What is kept: the social records' keys (and, asked, their text) and the clips' files. */
const stored = (page, all = false) => page.evaluate(async (all) => {
  const files = [], d = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
  for await (const n of d.keys()) files.push(n)
  const recs = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(); g.onsuccess = () => { o.result.close(); ok(g.result) } } })
  return { files: files.sort(), keys: recs.map((r) => r.id).sort(), ...(all ? { text: JSON.stringify(recs) } : {}) }
}, all)
/** All that is kept of a lap but who it is here: its fields by name, its telemetry, its track, the hashes of its files. */
const lapKept = async (page, id) => {
  const r = await page.evaluate(async (id) => {
    const get = (k) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').get(k); g.onsuccess = () => { o.result.close(); ok(g.result) } } })
    const hash = async (n) => { const f = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle(n)).getFile(); return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('') }
    const { post } = await get(`post:${id}`), { telemetry } = await get(`~tele:${id}`)
    return { post, telemetry, track: post.trackId, files: { mp4: await hash(`${id}.mp4`), jpg: await hash(`${id}.jpg`) } }
  }, id)
  const { id: _, by: __, source: ___, trackId: ____, ...post } = r.post, byName = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, byName(o[k])])) : Array.isArray(o) ? o.map(byName) : o)
  return byName({ ...r, post })
}
// ---- a backup (WEB-157), by web/docs/social/BACKUP.md and not by the app's code ----
/** `parts`: [kind, name, bytes or a list]. */
function pacerbackup(parts, { major = 1, end = true } = {}) {
  const head = Buffer.alloc(16), out = [head]
  head.write('PACERBAK', 'latin1')
  head.writeUInt16LE(major, 8)
  for (const [kind, name, b] of [...parts, ...(end ? [['END ', '', Buffer.alloc(0)]] : [])]) {
    const body = Buffer.isBuffer(b) ? b : Buffer.from(typeof b === 'string' ? b : JSON.stringify(b)), h = Buffer.alloc(16), n = Buffer.from(name)
    h.write(kind, 'latin1')
    h.writeUInt32LE(n.length, 4)
    h.writeBigUInt64LE(BigInt(body.length), 8)
    out.push(h, n, body)
  }
  const body = Buffer.concat(out)
  return Buffer.concat([body, sealOf(body)])
}
function readBackup(b) {
  expect(b.toString('latin1', 0, 8) === 'PACERBAK' && b.readUInt16LE(8) === 1, `not a backup: ${b.subarray(0, 16).toString('hex')}`)
  expect(sealOf(b.subarray(0, b.length - 32)).equals(b.subarray(b.length - 32)), 'its hash is not that of what is in it')
  const rows = [], laps = [], files = {}
  for (let at = 16, kind = ''; kind !== 'END ';) {
    kind = b.toString('latin1', at, at + 4)
    const n = b.readUInt32LE(at + 4), size = Number(b.readBigUInt64LE(at + 8)), name = b.toString('utf8', at + 16, at + 16 + n), body = b.subarray(at + 16 + n, (at += 16 + n + size))
    if (kind === 'RECS') rows.push(...JSON.parse(body))
    if (kind === 'LAPS') laps.push(...JSON.parse(body))
    if (kind === 'FILE') files[name] = body
    if (kind === 'END ') expect(at === b.length - 32, `it ends at ${at} of ${b.length - 32}`)
  }
  return { rows, laps, files }
}
/** All that is kept, but for what is this browser's own: the marks of its changes, the ways to files and the computed Sessions. */
const allKept = async (page) => {
  const r = await page.evaluate(async () => {
    const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) })
    const of = (s) => new Promise((ok) => { const g = db.transaction(s).objectStore(s).getAll(); g.onsuccess = () => ok(g.result) })
    const social = await of('social'), sessions = await of('sessions'), pbs = await of('pbs'), files = {}
    db.close()
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
    for await (const [n, h] of dir.entries()) if (/^[uf]-/.test(n)) files[n] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await h.getFile()).arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    return { social: social.filter((x) => !/^(key:|rev$)/.test(x.id)), sessions: sessions.map(({ dir: _, cached: __, ...x }) => ({ ...x, chapters: x.chapters.map(({ handle: ___, ...c }) => c) })), pbs, files, settings: Object.fromEntries(['pacer.units', 'pacer.previews'].map((k) => [k, localStorage.getItem(k)])) }
  })
  const byName = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, byName(o[k])])) : Array.isArray(o) ? o.map(byName) : o)
  // A lap's trace is in its record or beside it (WEB-148); one of no lap is left to be seen.
  const recs = new Map(r.social.map((x) => [x.id, x]))
  for (const x of r.social) { const t = x.post && !x.post.trace && recs.get(`~trace:${x.post.id}`); if (t) { x.post.trace = t.trace; recs.delete(t.id) } }
  return { ...byName(r), social: Object.fromEntries([...recs.values()].map((x) => [x.id, byName(x)])) }
}
/** The library's sheet for a backup, open and with its figures in. */
async function openBackingUp(page) {
  await hash(page, '#/library')
  await page.click('.lib-keep >> text=Back up…')
  await page.waitForSelector('.soc-sheet [data-size], .soc-sheet .bak-what:has-text("No library")')
}
async function savedBackup(page, { films = true } = {}) {
  await openBackingUp(page)
  if (await page.$('.soc-sheet .soc-check input')) await page.setChecked('.soc-sheet .soc-check input', films)
  await page.click('.soc-sheet button.primary')
  await page.waitForSelector('.soc-sheet h2 >> text=Backed up', { timeout: 60000 })
  const name = await page.evaluate(() => window.__savedAs)
  await page.click('.soc-sheet >> text=Done')
  return fromStore(page, name)
}
/** Restore… with this file: resolves once it says what it holds, or why it can't be read. */
async function openRestoring(page, path) {
  if (!(await page.$('.lib-keep'))) { await hash(page, '#/library'); await page.waitForSelector('.lib-keep') }
  const pick = page.waitForEvent('filechooser')
  await page.click('.lib-keep >> text=Restore…')
  await (await pick).setFiles(path)
  await page.waitForSelector('.soc-sheet [data-adds], .soc-sheet .soc-err', { timeout: 60000 })
}
const restoring = async (page) => {
  await page.click('.soc-sheet button.primary')
  await page.waitForSelector('.soc-sheet h2:text-is("Restored"), .soc-sheet .soc-err', { timeout: 60000 })
  expect(await text(page, '.soc-sheet h2') === 'Restored', await text(page, '.soc-sheet .soc-err'))
  const said = await text(page, '.soc-sheet [role=status]')
  await page.click('.soc-sheet >> text=Done')
  await page.waitForSelector('.soc-dialog', { state: 'detached' })
  return said
}
/** Puts these into the store as they are, or changes what is there. */
const putRecs = (page, recs) => page.evaluate((recs) => new Promise((ok, no) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction([...o.result.objectStoreNames], 'readwrite'); for (const [s, r] of [...recs, ['social', { id: 'rev', rev: String(Math.random()) }]]) t.objectStore(s).put(r); t.oncomplete = () => { o.result.close(); ok() }; t.onabort = () => no(t.error) } }), recs)
/** A lap as a backup has it, round a circle `r` metres wide; `more`: over the post's own fields. */
function lapRow(id, { r = 100, timeS = 50, n = 101, ...more } = {}) {
  const k = [...Array(n).keys()], col = (f) => k.map((i) => f(i / (n - 1))), at = Date.UTC(2026, 11, 1)
  const trace = { lengthM: 2 * Math.PI * r, t: col((q) => q * timeS), speed: col(() => 12), x: col((q) => r * Math.cos(2 * Math.PI * q)), y: col((q) => r * Math.sin(2 * Math.PI * q)), minSpeed: 12, maxSpeed: 12 }
  return { post: { id, trackId: 'tinder-hollow', lapTimeS: timeS, createdAt: at, vehicleClass: 'Junior', conditions: 'Dry', caption: `lap ${id}`, visibility: 'public', sectorsS: [timeS / 3, timeS / 3, timeS / 3], trace, ...more } }
}
const trackRow = (id, name, r = 100) => ['social', { id: `track:${id}`, track: { id, name, country: '', lengthM: 2 * Math.PI * r, outline: [...Array(60).keys()].map((i) => [r * Math.cos(i / 60 * 2 * Math.PI), r * Math.sin(i / 60 * 2 * Math.PI)]) } }]
const driveRow = (n, more = {}) => { const at = Date.UTC(2026, 10, n), c = { name: `GX01${n}000.MP4`, size: 1000 + n, lastModified: at }; return ['recording', { id: `GX${n}000:${c.size}:${at}`, key: `GX${n}000`, name: c.name, date: at, bytes: c.size, track: 'Known', lapCount: 1, fastestS: 50, fastestN: 1, lapTimes: [50], chapters: [c], savedAt: at, cached: false, ...more }] }
const firstUnlike = (a, b, at = '') => {
  if (JSON.stringify(a) === JSON.stringify(b)) return null
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return `${at}: ${JSON.stringify(a)?.slice(0, 80)} became ${JSON.stringify(b)?.slice(0, 80)}`
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstUnlike(a[k], b[k], `${at}.${k}`); if (d) return d }
  return `${at}: in another order`
}
/** What a lap's page says against the record: the Δ, every corner, the thirds, and two videos at four places. */
async function lapSays(page) {
  await page.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
  const more = await page.$('.soc-corners tr:not(.go) button')
  if (more) await more.click()
  const rows = (sel) => page.$$eval(`${sel} tbody tr`, (r) => r.map((x) => [...x.children].map((c) => c.innerText).join(' ')))
  const says = { time: await text(page, '.soc-lap h1'), delta: await text(page, '.soc-legend b'), corners: await rows('.soc-corners'), thirds: await rows('.soc-lap-sectors'), pair: [] }
  await page.click('.soc-pair-on', { timeout: 60000 })
  await page.waitForFunction(() => document.querySelectorAll('.soc-pane video').length === 2, null, { timeout: 60000 })
  for (const u of [120, 400, 655, 930]) {
    await page.$eval('.soc-scrub', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, u)
    says.pair.push(await page.evaluate(async () => {
      const v = [...document.querySelectorAll('.soc-pane video')], until = performance.now() + 20000
      for (let still = 0, was = ''; still < 6;) {
        await new Promise((ok) => requestAnimationFrame(ok))
        const now = v.map((x) => x.currentTime).join()
        still = v.every((x) => x.paused && !x.seeking && x.readyState >= 2) && now === was ? still + 1 : 0
        was = now
        if (performance.now() > until) throw new Error('the videos do not come to rest')
      }
      return [...v.map((x) => x.currentTime.toFixed(3)), ...[...document.querySelectorAll('.soc-pane .now')].map((e) => e.textContent)].join(' ')
    }))
  }
  await page.click('.soc-pair-off')
  return says
}

// ---- the cases ----------------------------------------------------------------------------------

// WEB-61: on the Corners tab, Quickest passes under the CORNERS table and its note: a row per corner
// (C1…, track order) with a legend; a row click selects its quickest lap and moves the marker, the
// same row again moves to the next level lap ("lap N (t) · 2 of M") and selects it.
// WEB-65: the Moments tab's rows (label, value) — a row click selects its lap — then the Ideal lap
// tab's two tiles, its decomposition rows and note, a row click moving the marker; at 360 px.
async function momentsAndIdeal(page) {
  const m = await page.$$eval('table.stats-moments tbody tr', (r) => r.map((x) => [x.querySelector('th').textContent, x.querySelector('td').textContent]))
  expect(m.length >= 1 && m.every(([l, v]) => l && v), `Moments rows: ${JSON.stringify(m)}`)
  const want = Number(/^Laps? (\d+)/.exec(m[0][1])?.[1])
  await page.click('table.stats-moments tbody tr:nth-child(1) th button')
  await page.waitForTimeout(150)
  const sel = await page.evaluate(() => document.querySelector('section.laps tr.sel td')?.textContent?.match(/\d+/)?.[0] ?? null)
  expect(Number.isFinite(want) && sel === String(want), `Moments row 1 (${m[0][1]}) selected lap ${sel}`)
  await page.click('#stats-tab-ideal')
  const id = await page.evaluate(() => ({ tiles: [...document.querySelectorAll('table.stats-ideal-tiles tbody tr')].map((x) => x.textContent),
    rows: document.querySelectorAll('table.stats-ideal tbody tr').length, note: document.getElementById('stats-note-ideal')?.textContent ?? '',
    sample: document.getElementById('stats-cap-ideal')?.textContent ?? '', wide: document.documentElement.scrollWidth }))
  expect(id.tiles.length === 2 && /^ideal lap · \d+ laps\d+:\d\d\.\d{3}$/.test(id.tiles[0]) && /^on the table · vs your best\d+\.\d\d s$/.test(id.tiles[1]),
    `Ideal lap tiles: ${JSON.stringify(id.tiles)}`)
  expect(/^Stitched from \d+ of your \d+ clean laps/.test(id.sample) && /^(This|These|No segment)/.test(id.note) && id.wide <= 360, `Ideal lap: ${JSON.stringify(id)}`)
  let moved = 'no row over the floor'
  if (id.rows) {
    const before = await page.evaluate(() => window.__pacerMarkerIdx?.() ?? null)
    await page.click('table.stats-ideal tbody tr:nth-child(1) th button')
    await page.waitForTimeout(150)
    const after = await page.evaluate(() => window.__pacerMarkerIdx?.() ?? null)
    expect(after != null && after !== before, `Ideal lap row click moved the marker ${before} → ${after}`)
    moved = 'a row click moved the marker'
  }
  await page.click('#stats-tab-moments')
  return `Moments ${m.length} rows (row 1 selected lap ${want}); Ideal lap 2 tiles, ${id.rows} rows (${moved})`
}

async function quickestPasses(page) {
  const sel = () => page.evaluate(() => document.querySelector('section.laps tr.sel td')?.textContent?.match(/\d+/)?.[0] ?? null)
  const state = () => page.evaluate(() => {
    const t = document.querySelector('table.stats-quickest'), under = document.getElementById('stats-note-corners')
    const rows = [...(t?.querySelectorAll('tbody tr') ?? [])].map((r) => [...r.querySelectorAll('th, td')].map((c) => c.textContent.trim()))
    return { rows, legend: document.querySelector('#stats-cap-quickest .stats-level')?.textContent ?? null,
      afterNote: !!t && !!under && !!(under.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING),
      minH: Math.min(...[...(t?.querySelectorAll('tbody tr') ?? [])].map((r) => r.getBoundingClientRect().height)),
      marker: window.__pacerMarkerIdx?.() }
  })
  const a = await state()
  expect(a.rows.length >= 1 && a.rows.every((r, i) => r[0].startsWith(`C${i + 1}`) && /^(\d+\.\d\d( ★)?|–)$/.test(r[1])), `Quickest rows ${JSON.stringify(a.rows)}`)
  expect(a.legend === 'Level = within 0.07 s' && a.afterNote && a.minH >= 44, `Quickest legend/place/height ${JSON.stringify([a.legend, a.afterNote, a.minH])}`)
  const k = a.rows.findIndex((r) => /more laps?$/.test(r[3]))
  expect(k >= 0, `no Quickest row with a level lap: ${JSON.stringify(a.rows)}`)
  await page.click(`table.stats-quickest tbody tr:nth-child(${k + 1}) th button`)
  await page.waitForTimeout(150)
  const b = await state(), lap1 = await sel()
  expect(lap1 === a.rows[k][2] && b.marker != null, `first click selected lap ${lap1}, quickest ${a.rows[k][2]}, marker ${b.marker}`)
  await page.click(`table.stats-quickest tbody tr:nth-child(${k + 1}) th button`)
  await page.waitForTimeout(150)
  const c = await state(), lap2 = await sel()
  const m = c.rows[k][3].match(/^lap (\d+) \(\d+\.\d\d\) · 2 of (\d+)$/)
  expect(!!m && m[1] === lap2 && lap2 !== lap1 && c.marker !== b.marker, `second click: "${c.rows[k][3]}", selected ${lap2}, marker ${b.marker} -> ${c.marker}`)
  return `Quickest passes ${a.rows.length} rows (${a.rows.filter((r) => r[1].endsWith('★')).length} ★), ${a.rows[k][0]} click → lap ${lap1}, again → "${c.rows[k][3]}"`
}

// ---- WEB-127: the library -----------------------------------------------------------------------
/** `files` into a folder of the page's OPFS, whose handles stand for the user's own. */
const keepIn = async (page, dir, files) => {
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: '__keep', hidden: true })))
  await page.setInputFiles('#__keep', files)
  await page.evaluate(async (name) => {
    const i = document.getElementById('__keep'), dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(name, { create: true })
    for (const f of i.files) await f.stream().pipeTo(await (await dir.getFileHandle(f.name, { create: true })).createWritable())
    i.remove()
  }, dir)
}
/** That folder dropped with its handle on a page opened anew, and kept in the library. */
const openFrom = async (page, dir) => {
  await page.goto(`${page.base}?from=${dir}`)
  await page.evaluate(async (name) => {
    const h = await (await navigator.storage.getDirectory()).getDirectoryHandle(name), e = new DragEvent('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(e, 'dataTransfer', { value: { files: [], types: ['Files'], items: [{ kind: 'file', getAsFileSystemHandle: async () => h }] } })
    window.__t0 = Date.now()
    dispatchEvent(e)
  }, dir)
  await page.waitForSelector(LAPS, { timeout: 30000 })
  // kept: its record is newer than the drop
  await page.evaluate(async () => {
    const newest = () => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { o.result.close(); ok(Math.max(0, ...g.result.map((r) => r.savedAt))) } } })
    for (const until = Date.now() + 30000; await newest() < window.__t0;) { if (Date.now() > until) throw new Error('not kept'); await new Promise((ok) => setTimeout(ok, 50)) }
  })
  return { laps: await lapCount(page), valid: await page.$$eval(`${LAPS}:not(.invalid)`, (r) => r.length), track: await text(page, '.track-name') }
}
/** known() and slower(), two days at one named track, and hurt(), whose track has no name. */
/** Every C1… last written on a track map (its layer, a canvas that is not in the page), with how far it is from the line drawn there, px (WEB-143). Before the page is loaded. */
const watchNames = (page) => page.addInitScript(() => {
  const P = CanvasRenderingContext2D.prototype, { lineTo, strokeText, clearRect } = P
  P.clearRect = function (...a) { this.canvas.__line = []; this.canvas.__names = {}; return clearRect.apply(this, a) }
  P.lineTo = function (x, y) { (this.canvas.__line ??= []).push([x, y]); return lineTo.call(this, x, y) }
  const to = Path2D.prototype.lineTo
  Path2D.prototype.lineTo = function (x, y) { (this.__line ??= []).push([x, y]); return to.call(this, x, y) }
  const stroke = P.stroke
  P.stroke = function (...a) { if (a[0]?.__line) (this.canvas.__line ??= []).push(...a[0].__line); return stroke.apply(this, a) }
  P.strokeText = function (t, x, y, ...r) { if (/^C\d+$/.test(t)) { (this.canvas.__names ??= {})[t] = [x, y]; window.__named = this.canvas }; return strokeText.call(this, t, x, y, ...r) }
})
const namesOff = (page, what) => page.evaluate(() => Object.entries(window.__named?.__names ?? {}).map(([n, [x, y]]) => ({ n, off: Math.round(Math.min(...window.__named.__line.map(([a, b]) => Math.hypot(a - x, b - y)))) }))).then((all) => {
  expect(all.length >= 4 && all.every((c) => c.off >= 8), `${what}: names on the line, px from it: ${JSON.stringify(all)}`)
  return Math.min(...all.map((c) => c.off))
})
/** The text of the page alone enlarged, as a browser's text-only zoom does: each stated size and line, and no other length. */
const enlarge = (page, k) => page.evaluate((k) => {
  const px = (v) => /^[\d.]+px$|^(clamp|max|min)\(/.test(v)
  const go = (rules) => { for (const r of rules) {
    if (r.style) {
      for (const n of [...r.style]) if (n.startsWith('--t-')) r.style.setProperty(n, `calc(${r.style.getPropertyValue(n)} * ${k})`)
      for (const n of ['font-size', 'line-height']) { const v = r.style.getPropertyValue(n); if (px(v)) r.style.setProperty(n, `calc(${v} * ${k})`, r.style.getPropertyPriority(n)) }
    }
    if (r.cssRules) go(r.cssRules)
  } }
  for (const s of document.styleSheets) if (!s.__larger) { s.__larger = true; go(s.cssRules) }
}, k)
const threeKept = async (page) => {
  await page.goto(page.base)
  const got = []
  for (const [dir, files] of [['known', known()], ['slower', slower()], ['hurt', hurt()]]) { await keepIn(page, dir, files); got.push(await openFrom(page, dir)) }
  expect(got[0].track === got[1].track && got[0].laps !== got[1].laps, `two recordings at one track, told apart by their laps: ${JSON.stringify(got)}`)
  return { track: got[0].track, laps: got.map((g) => g.laps) }
}
/** `n` recordings in the library, each one's files looked for and its Session read. */
const listed = (page, n) => page.waitForFunction((n) => document.querySelectorAll('.lib-list > li').length === n && !document.querySelector('.lib-list [data-files=""], .lib-list span:not([data-files])[title=""]')
  && /used by Pacer/.test(document.querySelector('.lib-count').textContent), n, { timeout: 20000 })
/** What the store has of the recordings: each record without what is derived, whose Session is there, the best times. */
const kept127 = (page) => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => {
  const tx = o.result.transaction(['sessions', 'cache', 'pbs']), s = tx.objectStore('sessions').getAll(), c = tx.objectStore('cache').getAllKeys(), p = tx.objectStore('pbs').getAll()
  tx.oncomplete = () => { o.result.close(); ok({ sessions: Object.fromEntries(s.result.map((r) => [r.id, JSON.stringify({ ...r, lib: undefined })])), cache: c.result, pbs: JSON.stringify(p.result) }) } } }))

const cases = {
  // 1. A GoPro recording plus a NEWER clip with no GPS: the GoPro one opens.
  async 'mixed-drop-newer-clip'(page) {
    const got = await open(page, [...gp(), ...clip()])
    expect(got === 'laps', `showed ${got}: ${await text(page, '.error')}`)
    const line = await text(page, '.notice span')
    expect(line === 'Opened recording 9001 · 2 chapters; set aside VID_20261219.mp4 (no GoPro telemetry).', `notice: ${line}`)
    return `${await lapCount(page)} laps from ${basename(gp()[0])}; "${line}"`
  },

  // 2. No GPS: the line, and the video it promises — no numbers, no export, a way out.
  async 'no-gps-video-only'(page) {
    const got = await open(page, clip())
    expect(got === 'video-only', `showed ${got}: ${await text(page, '.error')}`)
    const line = await text(page, '.video-only-line span')
    expect(line === "VID_20261219.mp4: This doesn't look like a GoPro recording with GPS metadata — open the original .MP4 the camera wrote. The video still plays.", `line: ${line}`)
    await page.waitForFunction(() => document.querySelector('.slot-video video')?.duration > 0, null, { timeout: 15000 })
    expect(!(await page.$('.strip')) && !(await page.$('[data-export]')), 'summary or export shown')
    expect(await page.isVisible('.video-only-line .again'), '"Choose another file" not visible')
    return `"${line}"; the video loaded (${await page.$eval('.slot-video video', (v) => v.duration.toFixed(1))} s)`
  },

  // 3. A deploy while a tab is open: its export worker (gone from the server and from the new
  //    manifest) still comes from the previous cache.
  async 'sw-old-deploy-export'() {
    const own = await deployed()
    const page = await newPage(own.url)
    try {
      await page.goto(own.url + '?perf')
      await own.kept(page)
      await page.setInputFiles('#file', gp())
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await own.deploy(page, 1)
      await page.click('text=Export fastest lap')
      await page.waitForFunction(() => window.__pacerPerf()['export-done'] !== undefined || !!document.querySelector('[data-export=error]'),
        null, { timeout: 120000 })
      const err = await text(page, '[data-export=error] [role=alert]')
      expect(!err, `export after the deploy: ${err}`)
      return `${own.assets.length} files deleted and dropped from the new manifest; the open tab still exported`
    } finally {
      await page.context().close()
      own.server.kill()
    }
  },

  // WEB-158. Three deploys while a tab stays open: every file of its own build, each lazy chunk, style and worker, and the core.wasm
  // its code was made for, still comes, byte for byte, and a recording dropped then opens. Another tab opened beside it takes nothing
  // away. Once both are closed, the next page opened leaves two versions kept, not four.
  async 'sw-old-tab-keeps-all'() {
    const own = await deployed()
    let page = await newPage(own.url)
    const context = page.context()
    try {
      await page.goto(own.url)
      await own.kept(page)
      for (const n of [1, 2, 3]) await own.deploy(page, n)
      const two = await context.newPage()
      await two.goto(own.url)
      await page.waitForTimeout(300)   // a tidying it began is over; none is what is checked
      const wrong = await page.evaluate(async (files) => {
        const bad = []
        for (const [url, hash, type] of files) {
          const r = await fetch(url), got = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
          if (got !== hash || !(r.headers.get('content-type') ?? '').includes(type)) bad.push(url)
        }
        return bad
      }, own.files)
      expect(!wrong.length, `${wrong.length} of ${own.files.length} files of the open tab's build are gone or another's: ${wrong.slice(0, 4).join(' ')}`)
      // Workers are asked for in another way than a fetch: each is started.
      const dead = await page.evaluate((urls) => Promise.all(urls.map((u) => new Promise((ok) => {
        const w = new Worker(u, { type: 'module' }), end = (v) => { w.terminate(); ok(v) }
        w.onerror = (e) => end(e.message ? null : u)   // a script that did not come has no message
        setTimeout(() => end(null), 3000)
      }))), own.assets.filter((f) => /\.worker-/.test(f)))
      expect(!dead.filter(Boolean).length, `workers that did not start: ${dead.filter(Boolean)}`)
      await page.setInputFiles('#file', gp())
      await page.waitForSelector(`${LAPS}, .error`, { timeout: 30000 })
      expect(await page.$(LAPS), `a recording dropped after the deploys: ${await text(page, '.error')}`)
      const versions = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('pacer-')).length)
      expect(await versions() === 4, `${await versions()} versions kept while the tab is open`)
      await two.close()
      await page.close()
      page = await context.newPage()
      await page.goto(own.url)
      await until(page, async () => (await caches.keys()).filter((k) => k.startsWith('pacer-')).length === 2, 'the old versions are not tidied away')
      return `three deploys: ${own.files.length} files of the open tab's build still there, ${dead.length} workers start, a drop opens; closed, 4 versions become 2`
    } finally {
      await context.close()
      own.server.kill()
    }
  },

  // WEB-158. A recording whose telemetry reads but puts the kart nowhere on the globe: the file is what is wrong, not the app.
  async 'damaged-scale'(page) {
    const says = []
    for (const [what, at, to] of [['height over nought', 2, 0], ['degrees by the ten million', 0, 1]]) {
      const b = Buffer.from(readFileSync(short()[0])), path = join(mkdtempSync(join(tmp, 'scale-')), 'GX010158.MP4')
      let n = 0
      for (const key of ['GPS9', 'GPS5']) for (let i = b.indexOf(key, 0, 'latin1'); i >= 0; i = b.indexOf(key, i + 4, 'latin1')) {
        const s = b.lastIndexOf('SCAL', i, 'latin1')
        if (s > 0 && i - s < 200) { b.writeInt32BE(to, s + 8 + 4 * at); n++ }
      }
      expect(n > 1, `${n} scales found`)
      writeFileSync(path, b)
      await page.goto(page.base)
      expect(await open(page, [path]) === 'error', `${what}: opened`)
      const line = await text(page, '.error span')
      expect(/^GX010158\.MP4: This is a GoPro file, but its telemetry track couldn't be read/.test(line), `${what}: "${line}"`)
      says.push(what)
    }
    return `${says.join(', ')}: its telemetry could not be read`
  },

  // 4 + 6. A drop while an export runs: one line, not opened. Then Cancel: no empty file left, and
  //    the held drop opens (WEB-69).
  async 'export-cancel-and-drop'(page) {
    // WEB-39: the dropped recording is made BEFORE the export starts. short() is lazy and its
    // first call runs synth_gopro synchronously, which blocked this script for as long as a CI
    // runner's whole export took: the export was saved, the drop rightly accepted, no line shown.
    short()
    expect((await open(page, gp())) === 'laps', 'no laps')
    const before = await lapCount(page)
    await exportStart(page)
    await drop(page, short())
    await page.waitForSelector('.error', { timeout: 5000 })
    const line = await text(page, '.error span')
    expect(line === 'Export in progress — the new recording opens when it finishes or you cancel.', `line: ${line}`)
    expect((await lapCount(page)) === before && (await page.$('[data-export=running]')), 'the drop replaced the session')
    await page.click('[data-export=running] button')
    await page.waitForSelector('[data-export=running]', { state: 'detached', timeout: 10000 })
    await page.waitForTimeout(300)
    const left = await page.evaluate(async () => {
      try {
        const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()
        return `${f.size} bytes`
      } catch {
        return null
      }
    })
    expect(left === null, `a cancelled export left ${await page.evaluate(() => window.__savedAs)} (${left})`)
    // WEB-69: the line's promise kept — the held drop opens once the export ends, the line goes.
    const opened = await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length !== n &&
      !document.querySelector('.error'), [LAPS, before], { timeout: 15000 }).then(() => true, () => false)
    expect(opened, `after Cancel the dropped recording did not open (${await lapCount(page)} laps, was ${before}; line: ${await text(page, '.error span')})`)
    return `"${line}"; after Cancel no file is left, and the dropped recording opens (${before} → ${await lapCount(page)} laps)`
  },

  // 4a. WEB-39: the export counts as in progress from the click that starts it — a drop at 0, 10,
  //    50 or 200 ms after the click, on a CPU throttled 8x, is refused with the line. Each delay
  //    runs twice: on the real button, and on the lazy stand-in whose chunk is held back
  //    (its click only queues the export, which the chunk starts on mount). Service workers are
  //    blocked here: a cached chunk would not pass through the route that holds it back.
  async 'export-drop-right-after-click'() {
    short()
    const page = await newPage(site.url, { serviceWorkers: 'block' })
    const seen = []
    const bad = []
    for (const standIn of [false, true]) {
      for (const ms of [0, 10, 50, 200]) {
        // Held until the drop is made, however slow the page is (WEB-136: 1.5 s was over before the click at load 30).
        let release
        const dropped = new Promise((ok) => { release = ok })
        await page.unrouteAll({ behavior: 'ignoreErrors' })
        if (standIn) await page.route(/ExportPanel-[^/]*\.js$/, async (r) => { await dropped; await r.continue().catch(() => {}) })
        expect((await open(page, gp())) === 'laps', 'no laps')
        const before = await lapCount(page)
        // The real button is a chunk of its own, a moment behind the laps when others share the machine (WEB-130).
        if (!standIn) await page.waitForSelector('.export[data-export] button.primary', { timeout: 15000 })
        const cdp = browserName === 'chrome' ? await page.context().newCDPSession(page) : null
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 8 })
        expect(!!(await page.$('.export:not([data-export]) button.primary')) === standIn, `stand-in shown: ${!standIn}`)
        await stageDrop(page, short())
        await page.evaluate(async (wait) => {
          document.querySelector('.export button.primary').click()
          if (wait) await new Promise((ok) => setTimeout(ok, wait))
          window.__fireDrop()
        }, ms)
        release()
        await page.waitForSelector('.error', { timeout: 10000 }).catch(() => null)
        const line = await text(page, '.error span')
        const at = `${standIn ? 's' : 'b'}${ms}`
        if (line !== 'Export in progress — the new recording opens when it finishes or you cancel.') bad.push(`${at}: line ${line}`)
        else {
          // Cancel is pressed in the task that finds it (WEB-130): a pointer's way there could take longer than the export.
          const laps = await page.waitForFunction((sel) => {
            const b = document.querySelector('[data-export=running] button'), n = document.querySelectorAll(sel).length
            b?.click()
            return b && { n }
          }, LAPS, { timeout: 15000 }).then((h) => h.jsonValue(), () => null)
          if (!laps) bad.push(`${at}: no export running`)
          else if (laps.n !== before) bad.push(`${at}: the drop replaced the session`)
          else {
            await page.waitForSelector('[data-export=running]', { state: 'detached', timeout: 15000 })
            seen.push(at)
          }
        }
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 1 })
        await cdp?.detach()
      }
    }
    await page.context().close()
    expect(!bad.length, bad.join('; '))
    expect(!page.errors.length, page.errors.join(' | '))
    return `refused at ${seen.join(' ')} ms after the click (8x CPU throttle; s = the lazy stand-in)`
  },

  // 4b. A reload mid-export (WEB-42): the picked file is never left PARTIAL. The writable writes
  //    to a swap file that only replaces the picked one on close, so what can be left is the empty
  //    file the picker created (when the pagehide removal does not finish) — or nothing.
  async 'reload-mid-export'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await exportStart(page)
    await page.waitForFunction(() => /\d+%/.test(document.querySelector('[data-export=running]')?.textContent ?? ''), null, { timeout: 15000 })
    const name = await page.evaluate(() => window.__savedAs)
    await page.reload()
    await page.waitForTimeout(500)
    const left = await page.evaluate(async (n) => {
      const dir = await navigator.storage.getDirectory()
      const names = []
      for await (const k of dir.keys()) names.push(k)
      try {
        return { size: (await (await dir.getFileHandle(n)).getFile()).size, names }
      } catch {
        return { size: null, names }
      }
    }, name)
    expect(left.size === null || left.size === 0, `a reload left ${name} at ${left.size} bytes`)
    expect(!left.names.some((k) => k.endsWith('.crswap')), `a swap file was left: ${left.names.join(', ')}`)
    return `after the reload ${name} is ${left.size === null ? 'gone' : 'empty (0 bytes)'}; no swap file`
  },

  // 5. A touch that scrolls the lap table (pointerdown, no click) selects nothing.
  async 'touch-scroll-no-select'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    const sel = await selected(page)
    const rows = await page.$$(`${LAPS}:not(.sel)`)
    await rows[0].dispatchEvent('pointerdown', { button: 0, pointerType: 'touch', isPrimary: true })
    await page.waitForTimeout(300)
    expect((await selected(page)) === sel, `pointerdown selected lap ${await selected(page)}`)
    await rows[0].click()
    expect((await selected(page)) !== sel, 'a click did not select')
    return `pointerdown kept lap ${sel}; a click selected lap ${await selected(page)}`
  },

  // 6. A drop on an open session opens the new recording.
  async 'drop-on-open-session'(page) {
    expect((await open(page, short())) === 'laps', 'no laps')
    const was = await text(page, '.track .file')
    await drop(page, gp())
    await page.waitForFunction((w) => document.querySelector('.track .file')?.textContent.trim() !== w &&
      document.querySelectorAll('section.laps tbody tr').length > 0, was, { timeout: 30000 })
    const now = await text(page, '.track .file')
    expect(now.includes(basename(gp()[0])), `opened ${now}`)
    return `${was} → ${now}`
  },

  // 8. A cut-short GoPro file says so, in the desktop's words (WEB-151).
  async 'incomplete-file'(page) {
    const got = await open(page, cut())
    const line = await text(page, '.error span')
    const want = `${basename(cut()[0])}: This is a GoPro file, but its telemetry track couldn't be read — the copy is probably incomplete. Copy it off the SD card again.`
    expect(got === 'error' && line === want, `showed ${got}: ${line}`)
    return `"${line}"`
  },

  // 9. Every fix at one point: no laps, the line, the video — not a technical error.
  async 'never-moved'(page) {
    const got = await open(page, still())
    const line = await text(page, '.video-only-line span')
    expect(got === 'video-only' && line === 'The kart never moved in this recording, so there are no laps.',
      `showed ${got}: ${line ?? (await text(page, '.error'))}`)
    return `"${line}"`
  },

  // 9c. WEB-68: a recording with no complete lap (the kart parks part-way round): the Stats page's
  //    banner and its prose, string-equal to the desktop's own load of the same file
  //    (stats_panel.NO_LAPS_BANNER, data_quality.no_laps_body_for), and no Pace tab.
  async 'no-laps-prose'(page) {
    const files = parked()
    // The desktop's own answer for this recording, kept here because CI's journey job has numpy but not
    // the desktop's dependencies (pyqtgraph): where the desktop can be imported it is asked and must
    // still say exactly this; where it cannot, the web is held to these lines.
    const KEPT = ['0', 'No complete laps in this recording. There are no lap statistics to show.',
      'The GPS trace ends before a second pass of the start/finish line, so it holds no complete lap. If it is the wrong recording, open another with ⌘O.']
    let desk = null
    try {
      desk = execFileSync(python, ['-c', `
import sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from studio.session import Session
from studio import data_quality as dq, stats_panel as sp
s = Session.load(sys.argv[2:])
print(len(s.valid_lap_ids()))
print(sp.NO_LAPS_BANNER)
print(dq.no_laps_body_for(s))
`, root, ...files], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } })
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const asked = desk === null ? KEPT : desk.trim().split('\n').slice(-3)
    expect(asked.every((x, k) => x === KEPT[k]), `the desktop now says ${JSON.stringify(asked)}: update KEPT`)
    const [n, banner, body] = asked
    expect(n === '0', `the desktop finds ${n} valid laps in the parked recording`)
    await page.goto(page.base + '?perf')
    await page.setInputFiles('#file', files)
    await page.waitForSelector('.stats-nolaps', { state: 'attached', timeout: 30000 })
    await page.click('details.stats > summary')
    const got = [await text(page, '.stats-nolaps-banner'), await text(page, '.stats-nolaps .note')]
    const pace = await page.$('#stats-tab-pace')
    expect(got[0] === banner && got[1] === body && !pace,
      `web "${got.join(' | ')}"${pace ? ' (with a Pace tab)' : ''} ≠ desktop "${banner} | ${body}"`)
    return `"${body}"${desk === null ? ' (the desktop not importable here: its kept answer)' : ''}`
  },

  // 9e. WEB-88: the desktop's File ▸ Export ▸ "Copy stats summary" (export_data.stats_summary_text) as
  //    the Stats page's Copy stats summary: present once laps are timed, and the clipboard then holds
  //    the desktop's text for the same recording (asked where the desktop can be imported, else held
  //    to its kept answer, a sha-256 of the text: CI's journey Python has numpy only) — read back
  //    through the context's clipboard permission, both sides in UTC (the date and "on track" are the
  //    machine's local day and clock). A recording with no valid lap has no control: the desktop
  //    greys the action out (_sync_export_menu) and copies nothing (_no_laps_to_export).
  async 'stats-summary'(page) {
    const files = gp()
    const KEPT = { sha: '9bfe8908aa4fcb29', lines: 43 }
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from studio.session import Session
from studio import chapters, export_data
import pacer
if not hasattr(pacer, 'GPMFSource'):   # the repo's C++ folder, not the bindings: no desktop here
    raise ModuleNotFoundError('pacer bindings')
s = Session.load(sys.argv[2:])
print(json.dumps(export_data.stats_summary_text(s, None, title=chapters.loaded_label(s.chapters, sys.argv[2:])), ensure_ascii=False))
`, root, ...files], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const sha = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16)
    if (desk) expect(sha(desk) === KEPT.sha && desk.split('\n').length === KEPT.lines, `the desktop's summary is now sha ${sha(desk)}, ${desk.split('\n').length} lines: update KEPT`)
    await clipboard(page)
    expect((await open(page, files)) === 'laps', 'no laps')
    await page.click('details.stats > summary')
    await page.waitForSelector('[data-report="copy"]', { timeout: 30000 })
    const t0 = Date.now()
    await page.click('[data-report="copy"]')
    await page.waitForFunction(() => document.querySelector('[data-report="said"]')?.textContent, null, { timeout: 10000 })
    const wall = Date.now() - t0
    const said = await text(page, '[data-report="said"]')
    const ms = await page.evaluate(() => window.__pacerReportMs)
    const got = await copied(page)
    expect(said === 'stats summary copied — paste it into a chat', `said "${said}"`)
    const same = desk ? got === desk : sha(got) === KEPT.sha
    if (!same) {
      const g = got.split('\n'), w = desk ? desk.split('\n') : []
      const k = w.findIndex((l, i) => g[i] !== l)
      expect(false, desk ? `line ${k + 1}: web ${JSON.stringify(g[k])} ≠ desktop ${JSON.stringify(w[k])}` : `web sha ${sha(got)} ≠ kept ${KEPT.sha}`)
    }
    // a second click: the chunk is in, the text is rebuilt
    await page.evaluate(() => { document.querySelector('[data-report="said"]').textContent = ''; window.__pacerReportMs = undefined })
    await page.click('[data-report="copy"]')
    await page.waitForFunction(() => window.__pacerReportMs !== undefined, null, { timeout: 10000 })
    const again = await page.evaluate(() => window.__pacerReportMs)
    // no valid lap: no control
    await page.goto(page.base + '?perf')
    await page.setInputFiles('#file', parked())
    await page.waitForSelector('.stats-nolaps', { state: 'attached', timeout: 30000 })
    await page.click('details.stats > summary')
    await page.waitForTimeout(300)
    expect(!(await page.$('[data-report="copy"]')), 'a Copy stats summary control on a recording with no valid lap')
    return `${got.split('\n').length} lines equal${desk === null ? ' (the desktop not importable here: its kept answer)' : ''}; ` +
      `click → copied ${ms.toFixed(1)} ms (first, chunk fetched; ${wall} ms to the status line), ${again.toFixed(1)} ms (again); no laps: no control`
  },

  // WEB-113.17: the report's lap card says NEW PB when this browser knows an earlier session it beat: two
  // recordings of one circuit (the same GoPro number, two days apart), the slower first. The first card has
  // none, the second the gap between the two bests as printed and the earlier day, drawn on the card in its
  // green; with an older build's record (no rows) the same mark comes from the kept Sessions; and the
  // earlier session, opened again once the later one is known, still has none.
  async 'report-pb'(page) {
    const out = foreign(page)
    const rows = () => page.evaluate(() => new Promise((ok) => {
      const q = indexedDB.open('pacer')
      q.onsuccess = () => { const g = q.result.transaction('pbs').objectStore('pbs').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result[0]?.rows ?? null) } }
    }))
    const report = async (files, n) => {
      expect((await open(page, files)) === 'laps', 'no laps')
      await page.click('details.stats > summary')
      await page.waitForSelector('[data-report="save"]', { timeout: 30000 })
      let got = null
      for (let i = 0; i < 100 && (got = await rows())?.length !== n; i++) await page.waitForTimeout(100)
      expect(got?.length === n, `${got?.length ?? 'no'} recordings kept at the track, not ${n}`)
      await page.evaluate(() => { window.__pacerReportDoc = undefined })
      await page.click('[data-report="save"]')
      await page.waitForFunction(() => window.__pacerReportDoc || /failed/.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 60000 })
      // the card's top right, where the mark is: how much of it is in the mark's green
      const green = await page.evaluate(async () => {
        const html = await (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()).text()
        const i = new DOMParser().parseFromString(html, 'text/html').querySelector('img[alt="Lap card"]')
        const img = new Image(); img.src = i.src; await img.decode()
        const c = document.createElement('canvas'); c.width = 1080; c.height = 1350
        const g = c.getContext('2d'); g.drawImage(img, 0, 0)
        const d = g.getImageData(540, 230, 540, 60).data
        let k = 0
        for (let p = 0; p < d.length; p += 4) if (d[p + 1] > 150 && d[p + 1] > d[p] + 60 && d[p + 1] > d[p + 2] + 30) k++
        return k
      })
      const best = Math.min(...(await page.$$eval(`${LAPS} td:nth-child(2)`, (t) => t.map((x) => x.textContent))).map(secs).filter(Number.isFinite))
      return { pb: await page.evaluate(() => window.__pacerReportDoc?.pb), green, best }
    }
    const a = await report(slower(), 1)
    expect(a.pb === '' && !a.green, `the first session's card: "${a.pb}", ${a.green} green pixels`)
    const b = await report(known(), 2), want = `NEW PB · −${((a.best - b.best) / 1000).toFixed(2)} s vs 30 May`
    expect(a.best - b.best > 100 && b.pb === want && b.green > 200, `"${b.pb}", not "${want}" (${b.green} green pixels)`)
    // an older build's record: the standing best alone
    await page.evaluate(() => new Promise((ok) => {
      const q = indexedDB.open('pacer')
      q.onsuccess = () => {
        const t = q.result.transaction('pbs', 'readwrite'), s = t.objectStore('pbs'), g = s.getAll()
        g.onsuccess = () => { const { rows: _, ...r } = g.result[0]; s.put(r) }
        t.oncomplete = () => { q.result.close(); ok() }
      }
    }))
    const c = await report(known(), 2)
    expect(c.pb === want, `from an older build's record: "${c.pb}", not "${want}"`)
    const d = await report(slower(), 2)
    expect(d.pb === '' && !d.green, `the earlier session with a later one known: "${d.pb}", ${d.green} green pixels`)
    expect(!out.length, `asked ${out.slice(0, 3)}`)
    return `${want}: on the second session's card (${b.green} green pixels) and again from an older build's record; none on the first, before or after`
  },

  // 9f. WEB-93: the desktop's "Session report (HTML)…" as the Stats page's Save session report…: one
  //    self-contained file (opened in a fresh page with the network blocked it asks for nothing),
  //    the desktop's sections in order and its text word for word (asked where the desktop can be
  //    imported, else held to its kept answer), four pictures of the desktop's sizes with something
  //    drawn on each, no main-thread task over 200 ms at 1×; a cancelled picker says nothing; no
  //    valid lap, no control.
  async 'report-save'(page) {
    const files = known()
    const KEPT = { sha: '1e35d91801b80690', words: 333 }
    const words = (h) => h.slice(h.indexOf('<body')).replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean)
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/src/analysis']
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
import pacer
if not hasattr(pacer, 'GPMFSource'):   # the repo's C++ folder, not the bindings: no desktop here
    raise ModuleNotFoundError('pacer bindings')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio.session import Session
import dump_report_doc as d
s = Session.load(sys.argv[2:])
print(json.dumps(d.page(s, d.dr.loaded_names(s), d.figures(s))[0], ensure_ascii=False))
`, root, ...files], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, TZ: 'UTC', QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const sha = (w) => createHash('sha256').update(w.join('\n')).digest('hex').slice(0, 16)
    const dw = desk && words(desk)
    if (dw) expect(sha(dw) === KEPT.sha && dw.length === KEPT.words, `the desktop's report is now sha ${sha(dw)}, ${dw.length} text blocks: update KEPT`)
    const cdp = browserName === 'chrome' ? await page.context().newCDPSession(page) : null
    expect((await open(page, files)) === 'laps', 'no laps')
    await page.click('details.stats > summary')
    await page.waitForSelector('[data-report="save"]', { timeout: 30000 })
    // a closed picker: nothing is said or written
    await page.evaluate(() => { window.__pick = window.showSaveFilePicker; window.showSaveFilePicker = async (o) => { window.__asked = o; throw new DOMException('closed', 'AbortError') } })
    await page.click('[data-report="save"]')
    await page.waitForFunction(() => window.__asked)
    expect(!(await text(page, '[data-report="said"]')), 'a closed picker said something')
    const asked = await page.evaluate(() => { window.showSaveFilePicker = window.__pick; return window.__asked })
    const stem = basename(files[0]).replace(/\.[^.]*$/, '')
    expect(asked.suggestedName === `${stem}_report.html` && asked.startIn === 'documents', `asked ${JSON.stringify(asked)}`)
    await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ entryTypes: ['longtask'] }) })
    const save = async (rate) => {
      if (rate > 1) await cdp?.send('Emulation.setCPUThrottlingRate', { rate })
      await page.evaluate(() => { window.__long.length = 0; window.__pacerReportDoc = undefined })
      const t0 = Date.now()
      await page.click('[data-report="save"]')
      await page.waitForFunction(() => window.__pacerReportDoc || /failed/.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 60000 })
      const wall = Date.now() - t0
      await page.waitForTimeout(100)
      const r = await page.evaluate(() => ({ doc: window.__pacerReportDoc, long: Math.max(0, ...window.__long), said: document.querySelector('[data-report="said"]').textContent }))
      if (rate > 1) await cdp?.send('Emulation.setCPUThrottlingRate', { rate: throttle })
      expect(r.said === `exported ${stem}_report.html`, `said "${r.said}"`)
      return { ...r, wall }
    }
    const first = await save(1), again = await save(1), slow = await save(4)
    if (throttle === 1) for (const r of [first, again]) expect(r.long <= 200, `a main-thread task of ${r.long.toFixed(0)} ms`)
    const html = await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()).text())
    const gw = words(html)
    if (dw) { const k = dw.findIndex((l, i) => gw[i] !== l); expect(k < 0 && gw.length === dw.length, `text ${k}: web ${JSON.stringify(gw[k])} ≠ desktop ${JSON.stringify(dw[k])}`) }
    else expect(sha(gw) === KEPT.sha, `web text sha ${sha(gw)} ≠ kept ${KEPT.sha}`)
    // opened on its own, the network blocked
    const alone = await page.context().newPage()
    const asks = []
    await alone.route('**/*', (r) => { asks.push(r.request().url()); return r.abort() })
    alone.on('request', (r) => { if (!r.url().startsWith('data:')) asks.push(r.url()) })
    alone.on('pageerror', (e) => page.errors.push(`report page error: ${e.message}`))
    await alone.setContent(html, { waitUntil: 'load' })
    const seen = await alone.evaluate(async () => {
      const imgs = []
      for (const i of document.images) {
        await i.decode()
        const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight
        const g = c.getContext('2d'); g.drawImage(i, 0, 0)
        const d = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer), n = new Map()
        for (const v of d) n.set(v, (n.get(v) ?? 0) + 1)
        imgs.push({ at: `${i.alt} ${i.naturalWidth}x${i.naturalHeight} @${i.getAttribute('width')}`, ink: 1 - Math.max(...n.values()) / d.length, colours: n.size })
      }
      return { imgs, heads: [...document.querySelectorAll('h2')].map((h) => h.textContent), outside: [...document.querySelectorAll('script, link, iframe, [href], [src]:not([src^="data:"])')].length }
    })
    const shots = process.env.PACER_REPORT_OUT
    if (shots) { writeFileSync(join(shots, 'report.html'), html); await alone.screenshot({ path: join(shots, 'report.png'), fullPage: true }) }
    await alone.close()
    expect(!asks.length && !seen.outside, `the file asks for ${asks.slice(0, 3)} (${seen.outside} outside references)`)
    const sizes = seen.imgs.map((i) => i.at).join(' | ')
    expect(sizes === 'Lap card 1080x1350 @360 | Track map 960x600 @960 | Speed · Δ to ideal 960x480 @960 | Lap strip 1080x1350 @540', `pictures: ${sizes}`)
    for (const i of seen.imgs) expect(i.ink > 0.02 && i.colours > 50, `${i.at} is blank: ${(i.ink * 100).toFixed(1)} % drawn, ${i.colours} colours`)
    // no valid lap: no control
    await page.goto(page.base + '?perf')
    await page.setInputFiles('#file', parked())
    await page.waitForSelector('.stats-nolaps', { state: 'attached', timeout: 30000 })
    await page.click('details.stats > summary')
    await page.waitForTimeout(300)
    expect(!(await page.$('[data-report="save"]')), 'a Save session report control on a recording with no valid lap')
    return `${gw.length} text blocks equal${dw ? '' : ' (the desktop not importable here: its kept answer)'}, ${seen.heads.length} sections, 4 pictures, 0 requests; ` +
      `${(first.doc.bytes / 1024).toFixed(0)} KB; click → written ${first.wall} ms (first), ${again.doc.ms.toFixed(0)} ms (again), ${slow.doc.ms.toFixed(0)} ms (4×); ` +
      `longest task ${first.long.toFixed(0)}/${again.long.toFixed(0)}/${slow.long.toFixed(0)} ms; no laps: no control`
  },

  // 9d. WEB-76: the Stats page's hovers, in the desktop's words. The DATA TRUST card's tooltip on a
  //    mouse rest and on keyboard focus, the PER LAP table's and (WEB-77) the slowest-point tile's
  //    on keyboard focus, each
  //    string-equal to the desktop widget's own (asked where the
  //    desktop can be imported; else held to its kept answer, a sha-256 of the text, since CI's
  //    journey Python has numpy only); the tooltip moves nothing and takes no click: with it up, a
  //    PER LAP row still selects its lap. WEB-79: a plain PER LAP cell shows the table's explanation and a
  //    flagged cell (the desktop picks it: its first cell with an item tooltip) its own words; a click
  //    on that row with the tooltip up selects its lap.
  async 'stats-hovers'(page) {
    const files = gp()
    const KEPT = { trust: '8f91364d8c485272', perlap: '308c6f289a273323', vmin: 'c29cccdabc078d00', cell: '39db0edec4bf3b4c', flagAt: ['perlap', 0, 1], more: 'dc2bdab158cd43fc' }
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio.session import Session
from studio.stats_trust import TrustSection
s = Session.load(sys.argv[2:])
from studio.stats_panel import StatsView
sec = TrustSection()
sec.refresh(s)
v = StatsView(s)
v.refresh()
flag = next(([k, r, c, t.item(r, c).toolTip()] for k, t in (("perlap", v.lap_table), ("bylap", v.corner_grid_table))
             for r in range(t.rowCount()) for c in range(t.columnCount()) if t.item(r, c) is not None and t.item(r, c).toolTip()), None)
plain = v.lap_table.item(0, 2).toolTip()
more = v.corners.table.item(0, 3).toolTip()
print(json.dumps({"trust": sec.card.toolTip(), "perlap": v.lap_table.toolTip(), "vmin": v.t_vmin.toolTip(), "flag": flag, "plain": plain, "more": more}, ensure_ascii=False))
`, root, ...files], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const sha = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16)
    if (desk) expect(JSON.stringify(desk.flag?.slice(0, 3)) === JSON.stringify(KEPT.flagAt) && desk.plain === '', `the desktop's flagged cell is now ${JSON.stringify(desk.flag?.slice(0, 3))} (plain "${desk.plain}"): update KEPT`)
    if (desk) desk.cell = desk.flag[3]
    for (const k of ['trust', 'perlap', 'vmin', 'cell', 'more']) if (desk) expect(sha(desk[k]) === KEPT[k], `the desktop's ${k} tooltip is now sha ${sha(desk[k])}: update KEPT`)
    const same = (got, k = 'trust') => desk ? got === desk[k] : sha(got) === KEPT[k]
    // WEB-89: each wait is named, and a timeout says what the page held then — the tooltip, the focus,
    // the hover chunks fetched, and the last pointer/focus/scroll events (a flake once hid behind a
    // bare "waitForFunction: Timeout"; it was a pointerover from the focus's own scroll)
    const chunks = []
    page.on('request', (r) => /[Hh]over/.test(r.url()) && chunks.push(`req ${r.url().split('/').at(-1)}`))
    page.on('requestfinished', (r) => /[Hh]over/.test(r.url()) && chunks.push(`fin ${r.url().split('/').at(-1)}`))
    await page.addInitScript(() => {
      window.__ht = []
      const d = (el) => !el?.tagName ? String(el) : el.tagName + (el.id ? '#' + el.id : '') + (el.dataset?.hover ? `[${el.dataset.hover}]` : '')
      for (const t of ['pointerover', 'focusin', 'pointerdown', 'scroll', 'keydown'])
        addEventListener(t, (e) => window.__ht.push(`${Math.round(performance.now())} ${t} ${d(e.target)}`), true)
    })
    const step = async (label, p) => {
      try { return await p } catch (e) {
        const st = await page.evaluate(() => {
          const t = document.getElementById('stats-hover'), a = document.activeElement
          return { tip: !t ? 'none' : t.hidden ? 'hidden' : `shown: ${t.textContent.slice(0, 60)}`, active: a?.tagName + (a?.dataset?.hover ? `[${a.dataset.hover}]` : ''),
            now: Math.round(performance.now()), events: window.__ht.slice(-12) }
        }).catch((x) => String(x))
        throw new Error(`${label}: ${e.message.split('\n')[0]} ${JSON.stringify({ chunks, ...st })}`)
      }
    }
    expect((await open(page, files)) === 'laps', 'no laps')
    await page.click('details.stats > summary')
    await step('the Stats tabs', page.waitForSelector('#stats-tab-perlap', { timeout: 30000 }))
    await page.click('#stats-tab-trust')
    const card = page.locator('[data-hover="trust"]')
    await card.scrollIntoViewIfNeeded()
    const before = await card.boundingBox()
    // a mouse rest: nothing until the delay, then the tooltip, described by the card
    await card.hover()
    await page.waitForTimeout(150)
    expect(!(await page.isVisible('#stats-hover')), 'the tooltip showed before the hover delay')
    await step('the card shown by a mouse rest', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    const byMouse = await text(page, '#stats-hover')
    expect(same(byMouse), `mouse: web "${byMouse.slice(0, 120)}…" (${byMouse.length} chars, sha ${sha(byMouse)}) ≠ the desktop's`)
    expect((await card.getAttribute('aria-describedby'))?.split(' ').includes('stats-hover'), 'the card is not described by the tooltip')
    const after = await card.boundingBox()
    expect(JSON.stringify(before) === JSON.stringify(after), `the tooltip moved the card: ${JSON.stringify(before)} → ${JSON.stringify(after)}`)
    await page.mouse.move(0, 0)
    await step('hidden as the mouse leaves', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 3000 }))
    // the keyboard: focus shows it at once, Escape hides it
    await card.focus()
    await step('the card shown on focus', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 1000 }))
    const byKey = await text(page, '#stats-hover')
    expect(byKey === byMouse, 'keyboard focus showed other words')
    await page.keyboard.press('Escape')
    await step('hidden on Escape', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 1000 }))
    // a lap row under a shown tooltip still selects its lap
    await card.hover()
    await step('the card shown again by a mouse rest', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    await page.click('#stats-tab-perlap')
    // the PER LAP table's explanation on keyboard focus (the tooltip moves to the focused box)
    const box = page.locator('[data-hover="perlap"]')
    await box.focus()
    await step('PER LAP shown on focus', page.waitForFunction(() => document.getElementById('stats-hover')?.hidden === false && document.querySelector('[data-hover="perlap"]')?.getAttribute('aria-describedby')?.includes('stats-hover'), null, { timeout: 3000 }))
    const perlap = await text(page, '#stats-hover')
    expect(same(perlap, 'perlap'), `PER LAP: web "${perlap.slice(0, 120)}…" (${perlap.length} chars, sha ${sha(perlap)}) ≠ the desktop's`)
    // WEB-89: the pointer over a plain part of the panel leaves the focus's tooltip up — the focus's
    // own scroll moved the page under the resting pointer, and that pointerover hid it 3 ms later
    await page.hover('#stats-tab-session')
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    expect(await page.evaluate(() => !document.getElementById('stats-hover').hidden && document.querySelector('[data-hover="perlap"]').getAttribute('aria-describedby')?.includes('stats-hover')),
      'the pointer over a plain tab hid the focused PER LAP box\'s tooltip')
    // WEB-79: a plain cell (PER LAP's Vmax) shows the table's explanation, as the desktop's item with
    // no tooltip does; a flagged cell its own words, by a mouse rest (its chunk fetched then)
    await box.blur()
    await page.mouse.move(0, 0)
    await step('hidden on blur and the mouse away', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 3000 }))
    const rows = page.locator('#stats-panel-perlap tbody tr')
    await rows.nth(0).locator('td').nth(1).hover()
    await step('a plain cell shown by a mouse rest', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    const plain = await text(page, '#stats-hover')
    expect(same(plain, 'perlap'), `a plain cell: web "${plain.slice(0, 120)}…" ≠ the desktop's table explanation`)
    const [ft, fr, fc] = KEPT.flagAt
    if (ft !== 'perlap') await page.click(`#stats-tab-${ft}`)
    const fcell = page.locator(`#stats-panel-${ft} tbody tr`).nth(fr).locator('th, td').nth(fc)
    await page.mouse.move(0, 0)
    await step('hidden as the mouse leaves the plain cell', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 3000 }))
    await fcell.hover()
    await step('the flagged cell shown by a mouse rest', page.waitForFunction((t) => { const el = document.getElementById('stats-hover'); return el && !el.hidden && el.textContent !== t }, plain, { timeout: 3000 }))
    const flagged = await text(page, '#stats-hover')
    expect(same(flagged, 'cell'), `the flagged ${ft} cell [${fr}][${fc}]: web "${flagged.slice(0, 160)}…" (sha ${sha(flagged)}) ≠ the desktop's`)
    // ...and with it up, a click on its row still selects that row's lap
    const frow = page.locator(`#stats-panel-${ft} tbody tr`).nth(fr)
    const sel0 = await selected(page)
    const lapN = (await frow.locator('th').first().textContent()).replace(/\D+$/, '').replace(/^\D+/, '').trim()
    await fcell.click()
    await page.waitForTimeout(200)
    const sel1 = await selected(page)
    expect(sel1 === lapN, `a ${ft} row click with its cell's tooltip up selected lap ${sel1} (row lap ${lapN}, before ${sel0})`)
    // WEB-81: that press focused the table's box, and the pointer's focus must not swap the cell's
    // own words for the table's explanation (a tap showed the explanation, never the cell's hover)
    const kept = await text(page, '#stats-hover')
    expect(kept === flagged, `the click on the flagged cell swapped its tooltip for "${kept.slice(0, 80)}…"`)
    // WEB-81: Escape dismisses a mouse-rest tooltip with the focus outside the Stats panel
    await page.evaluate(() => document.activeElement?.blur())
    await page.mouse.move(0, 0)
    await step('hidden before the Escape check', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 3000 }))
    await fcell.hover()
    await step('the flagged cell shown again', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    await page.keyboard.press('Escape')
    await page.waitForTimeout(100)
    expect(!(await page.isVisible('#stats-hover')), 'Escape left a mouse-rest tooltip up (focus on the page, not the panel)')
    // WEB-81: a tap on that cell shows its own words (the tap's focus on the box showed the table's
    // explanation instead), and a second tap hides them
    await fcell.tap()
    await page.waitForTimeout(250)
    const tapped = (await page.isVisible('#stats-hover')) ? await text(page, '#stats-hover') : ''
    expect(tapped === flagged, `a tap on the flagged cell showed "${tapped.slice(0, 80)}…", not its own words`)
    await fcell.tap()
    await page.waitForTimeout(250)
    expect(!(await page.isVisible('#stats-hover')), 'a second tap on the cell left its tooltip up')
    // WEB-80: a computed cell from the fourth chunk — CORNERS' first σ cell (its middle half, a
    // worker figure on the late message), by a mouse rest
    await page.click('#stats-tab-corners')
    await page.mouse.move(0, 0)
    await step('hidden before CORNERS', page.waitForSelector('#stats-hover', { state: 'hidden', timeout: 3000 }))
    await page.locator('#stats-panel-corners tbody tr').nth(0).locator('th, td').nth(3).hover()
    await step('CORNERS\' σ cell shown by a mouse rest', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    const more = await text(page, '#stats-hover')
    expect(same(more, 'more'), `CORNERS' σ cell [0][3]: web "${more.slice(0, 160)}…" (sha ${sha(more)}) ≠ the desktop's`)
    // WEB-77: a tile — SPEED · G's slowest point (its minimum and lap ride the late message), from
    // the second lazy chunk, on keyboard focus once it has arrived
    await page.click('#stats-tab-session')
    const tile = page.locator('[data-hover="tile:slowest point · typical lap"]')
    await tile.focus()
    await step('the slowest-point tile shown on focus', page.waitForFunction(() => document.getElementById('stats-hover')?.hidden === false && document.querySelector('[data-hover="tile:slowest point · typical lap"]')?.getAttribute('aria-describedby')?.includes('stats-hover'), null, { timeout: 3000 }))
    const vmin = await text(page, '#stats-hover')
    expect(same(vmin, 'vmin'), `slowest point: web "${vmin.slice(0, 160)}…" (${vmin.length} chars, sha ${sha(vmin)}) ≠ the desktop's`)
    // WEB-81: at 360 x 480 the DATA TRUST card's tooltip is taller than the viewport: pinned to the
    // page from the viewport's top, so scrolling reaches its end (fixed, its end was never on screen)
    await page.setViewportSize({ width: 360, height: 480 })
    await page.mouse.move(0, 0)
    await page.click('#stats-tab-trust')
    await page.locator('[data-hover="trust"]').focus()
    await step('the tall card shown on focus at 360 px', page.waitForSelector('#stats-hover', { state: 'visible', timeout: 3000 }))
    const tall = await page.evaluate(() => {
      const t = document.getElementById('stats-hover'), r = t.getBoundingClientRect(), vh = document.documentElement.clientHeight
      const pos = getComputedStyle(t).position
      return { h: Math.round(r.height), vh, pos, ok: r.top >= 0 && (r.bottom <= vh + 0.5 || (pos === 'absolute' && r.bottom + scrollY <= document.documentElement.scrollHeight + 1)) }
    })
    expect(tall.h > tall.vh, `the card's tooltip (${tall.h} px) now fits a ${tall.vh} px viewport: this check needs a taller one`)
    expect(tall.ok, `a ${tall.h} px tooltip in a ${tall.vh} px viewport (${tall.pos}): its end cannot be brought on screen`)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1400, height: 900 })
    return `DATA TRUST tooltip (${byMouse.length} chars) by mouse and keyboard, PER LAP's (${perlap.length}) and the slowest-point tile's (${vmin.length}) by keyboard, a plain and a flagged ${ft} cell's and CORNERS' σ cell's (${more.length}) by mouse, ${desk ? 'string-equal to the desktop' : 'equal to the desktop\'s kept answer (the desktop not importable here)'}; no layout shift; a ${ft} row under its cell's tooltip selected lap ${sel1}, its tooltip kept; Escape with the focus outside; a tap shows the cell's words and a second hides them; a ${tall.h} px tooltip in a ${tall.vh} px viewport reachable`
  },

  // 9b. A session with no chapter files (?fixture=): the video slot mounts with nothing to load
  //    and must not read files[0] (it threw "reading 'file'" from VideoSync.pump; the error gate
  //    after every case now fails it).
  async 'fixture-no-files'(page) {
    await page.goto(page.base + '?fixture=invalid')
    await page.waitForSelector(LAPS, { timeout: 10000 })
    await page.click(`${LAPS}:nth-child(2)`)
    await page.waitForTimeout(300)
    return `${await lapCount(page)} laps, a lap clicked, no page error`
  },

  // 10 + 12. The strip's words agree with its numbers: the consistency minimum is stats.ts's,
  //    and a session with laps none of which passed says "No timed lap" with the reason.
  async 'strip-texts'(page) {
    expect((await open(page, short())) === 'laps', 'no laps')
    const whys = await page.$$eval('.strip .stat', (s) => s.map((e) => [e.querySelector('.stat-label').textContent,
      e.querySelector('.stat-value').textContent, e.querySelector('.stat-why')?.textContent ?? '']))
    const by = Object.fromEntries(whys.map(([l, v, w]) => [l, { v, w }]))
    const clean = Number(by.Laps.v.split('/')[0])
    expect(clean >= 3 || by.Consistency.w === 'needs three clean laps', `Consistency with ${clean} clean: "${by.Consistency.w}"`)
    expect(by['Gap to 2nd'].v !== '—' || by['Gap to 2nd'].w === 'only one timed lap', `Gap to 2nd: ${JSON.stringify(by['Gap to 2nd'])}`)
    await page.goto(page.base + '?fixture=invalid')
    await page.waitForSelector(LAPS, { timeout: 10000 })
    const hero = await text(page, '.strip .stat.hero .stat-value')
    const why = await text(page, '.strip .stat.hero .stat-why')
    const gapWhy = await page.$$eval('.strip .stat', (s) => s[1].querySelector('.stat-why').textContent)
    expect(hero === 'No timed lap' && /^\d+ laps found, none passed the checks$/.test(why) && gapWhy === 'no timed lap',
      `no valid lap: "${hero}" / "${why}" / "${gapWhy}"`)
    expect(!(await page.$('.strip-action button')), 'an export button with no timed lap')
    return `${clean} clean: "${by.Consistency.w}"; none valid: "${hero}" — "${why}"`
  },

  // 11. Space on a focused button is the button's; ↑/↓ in a scrollable box are the box's.
  async 'keys-leave-controls'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    const r = await page.evaluate(() => {
      const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
      const btn = document.querySelector('.strip-action button') ?? document.querySelector('button')
      const box = document.createElement('div')
      box.style.cssText = 'overflow:auto;height:40px'
      box.tabIndex = 0
      box.append(Object.assign(document.createElement('div'), { style: 'height:400px' }))
      document.body.append(box)
      const out = { space: key(btn, ' '), arrow: key(box, 'ArrowDown'), table: key(document.querySelector('section.laps'), 'ArrowDown') }
      box.remove()
      return out
    })
    expect(r.space && r.arrow && !r.table, `not prevented: ${JSON.stringify(r)} (want space, arrow true; table false)`)
    return 'Space on a button and ↓ in a scrollable box left alone; ↓ on the lap table still selects'
  },

  // 13. GX01 + GX03: the gap is named, and a lap timed across it is not counted. WEB-48: in the
  //    desktop's words (studio/chapters.py missing_notice).
  async 'missing-chapter'(page) {
    const [a, , c] = gp3()
    expect((await open(page, [a, c])) === 'laps', 'no laps')
    const line = await text(page, '.notice span')
    const b = basename(gp3()[1])
    expect(line === `Chapter 2 (${b}) is not among these files, so the recording jumps across it and a lap timed across the gap is wrong.`, `notice: ${line}`)
    const marks = await page.$$eval(LAPS, (r) => r.filter((t) => /chapter gap/.test(t.textContent) || t.classList.contains('invalid'))
      .map((t) => t.querySelector('td').firstChild.textContent))
    const fastest = await page.$eval(`${LAPS}.fastest td`, (td) => td.firstChild.textContent).catch(() => null)
    expect(!marks.includes(fastest), `the fastest lap ${fastest} is one around the gap`)
    return `"${line}"; laps not counted: ${marks.join(', ') || 'none'}; fastest ${fastest}`
  },

  // 13b. WEB-48: GX02 + GX03, chapter 1 not dropped: the desktop's "starts at chapter 2" line,
  //    and the laps still come (no lap is timed across anything: the chain has no hole).
  async 'missing-first-chapter'(page) {
    const [a, b, c] = gp3()
    expect((await open(page, [b, c])) === 'laps', 'no laps')
    const line = await text(page, '.notice span')
    expect(line === `This recording starts at chapter 2: chapter 1 (${basename(a)}) is not among these files, so the first minutes are missing.`, `notice: ${line}`)
    const n = await lapCount(page)
    const gapped = await page.$$eval(LAPS, (r) => r.filter((t) => /chapter gap/.test(t.textContent)).length)
    expect(n > 0 && gapped === 0, `${n} laps, ${gapped} marked across a gap`)
    return `"${line}"; ${n} laps, none across a gap`
  },

  // 13d. WEB-74: chapter 2 of three cut short (an incomplete copy between two good ones). As the
  //    desktop's Session.load: chapters 1 and 3 still give laps, the skipped one is named in one
  //    line, a lap timed across the gap is kept out, and the video of the readable ones plays; DATA
  //    TRUST's Break in series (and Missing chapter) rows string-equal to the desktop's own card on
  //    the same files — asked where the desktop imports, else its kept answer.
  async 'unread-middle-chapter'(page) {
    const files = unread(), terms = ['Missing chapter', 'Break in series', 'Chapter not read']
    const KEPT = { laps: 6,
      notice: ['Skipped GX029001.MP4 (incomplete copy): the recording jumps across it, so a lap timed across the gap is wrong', null],
      rows: [['Missing chapter', 'lap 3 was timed across a missing chapter — flagged ⚠ and left out of bests, σ, pace, g peaks, braking, coasting and grip envelope', true],
        ['Break in series', "1 chapter could not be read and was left out (chapter 2, GX029001.MP4: its telemetry track couldn't be read, so the copy is probably incomplete), " +
          'so the recording closes over the gap: a lap timed across it is wrong, and no personal best is judged until chapter 2 can be read — compare times across it with that in mind', true]] }
    const desk = desktopChapters(files, terms)
    const want = desk ?? KEPT
    expect(desk === null || JSON.stringify(desk) === JSON.stringify(KEPT), `the desktop now says ${JSON.stringify(desk)}: update KEPT`)
    expect((await open(page, files)) === 'laps', `showed no laps: ${await text(page, '.error')}`)
    const line = await text(page, '.notice span')
    expect(line === `${want.notice[0]}.`, `notice: ${line}`)
    const n = await page.$$eval(LAPS, (r) => r.filter((t) => !t.classList.contains('invalid')).length)
    expect(n === want.laps, `${n} valid laps, the desktop ${want.laps}`)
    const at = await videoPlays(page)
    const rows = (await trustOnPage(page)).filter(([t]) => terms.includes(t))
    expect(JSON.stringify(rows) === JSON.stringify(want.rows), `DATA TRUST web ${JSON.stringify(rows)} ≠ desktop ${JSON.stringify(want.rows)}`)
    return `"${line}"; ${n} laps shown (desktop ${want.laps} valid); video at ${at.toFixed(1)} s; ${rows.map(([t]) => t).join(', ')} string-equal${desk === null ? ' (kept answer)' : ''}`
  },

  // 13e. WEB-74: chapter 1's GPMF track runs 5 % past its video (a non-last chapter: the desync
  //    GoPro's contract rules out). The desktop's desync clause in the line, and its Break in series
  //    row, string-equal; the laps still come.
  async 'desynced-chapter'(page) {
    const files = desync(), terms = ['Break in series', 'Chapter not read']
    const KEPT = { laps: 10,
      notice: [null, 'GX019001.MP4 carries 9.2 s more telemetry than video — timing after that chapter may not line up with the picture'],
      rows: [['Break in series', '1 chapter carries more or less telemetry than video, so the timing after it stops matching the picture — compare times across it with that in mind', true]] }
    const desk = desktopChapters(files, terms)
    const want = desk ?? KEPT
    expect(desk === null || JSON.stringify(desk) === JSON.stringify(KEPT), `the desktop now says ${JSON.stringify(desk)}: update KEPT`)
    expect((await open(page, files)) === 'laps', `showed no laps: ${await text(page, '.error')}`)
    const line = await text(page, '.notice span')
    expect(line === `${want.notice[1]}.`, `notice: ${line}`)
    const rows = (await trustOnPage(page)).filter(([t]) => terms.includes(t))
    expect(JSON.stringify(rows) === JSON.stringify(want.rows), `DATA TRUST web ${JSON.stringify(rows)} ≠ desktop ${JSON.stringify(want.rows)}`)
    return `"${line}"; ${await lapCount(page)} laps; Break in series string-equal${desk === null ? ' (kept answer)' : ''}`
  },

  // 13c. WEB-48: the whole recording (GX01 + GX02 + GX03) says nothing about chapters.
  async 'complete-chapters'(page) {
    expect((await open(page, gp3())) === 'laps', 'no laps')
    await page.waitForTimeout(300)
    const line = await text(page, '.notice span')
    expect(line === null, `notice on a whole recording: ${line}`)
    return `${await lapCount(page)} laps, no notice`
  },

  // 13f. WEB-151: one file of each kind a card can hold, dropped one after another on the same page: the desktop's laps for
  //    it, or its sentence with the file's name before it; the video plays on where there is one. Nothing hangs.
  async 'odd-files'(page) {
    const o = odd(), out = foreign(page)
    const NOT = "This doesn't look like a GoPro recording with GPS metadata — open the original .MP4 the camera wrote."
    const WHOLE = 'This is a complete video, but it carries no GoPro telemetry — it may be an edited or exported copy. Open the original .MP4 the camera wrote.'
    const CUT = "This is a GoPro file, but its telemetry track couldn't be read — the copy is probably incomplete. Copy it off the SD card again."
    // the desktop's: how many valid laps, or its sentence
    const KEPT = { hero7: 4, twelve: 4, renamed: 3, late: 2, jump: 2, standstill: 1, fps24: 3, tall240: 3, big: 3, unplayable: 3, nolock: 0, gpsoff: 0,
      timelapse: WHOLE, phone: NOT, pcm: NOT, cut: CUT, cutmoov: CUT, copying: CUT, noise: WHOLE, apple: NOT,
      empty: "That file is empty (0 bytes) — copy it off the camera's SD card again.",
      junk: "That file has a GoPro chapter name but its contents aren't video — it has been overwritten or replaced. Open another chapter of this recording." }
    const desk = desktopOdd(Object.fromEntries(Object.keys(KEPT).map((k) => [k, o[k]])), {})?.[0]
    expect(!desk || Object.keys(KEPT).every((k) => desk[k] === KEPT[k]), `the desktop now says ${JSON.stringify(desk)}: update KEPT`)
    await page.goto(page.base + '?perf')
    await drop(page, o.photo)
    await page.waitForFunction(() => document.getElementById('msg').textContent === 'No .MP4 file in what you chose (GOPR0001.JPG) — drop the GoPro video or its folder.', null, { timeout: 5000 })
    let slow = [0, '']
    for (const [name, want] of Object.entries(KEPT)) await step(name, async () => {
      const got = await dropped(page, () => drop(page, o[name])), file = basename(o[name][0])
      if (got.ms > slow[0]) slow = [got.ms, name]
      if (want) expect(got.laps === (typeof want === 'number' ? want : 0), `${got.laps} valid laps, the desktop ${want}: ${JSON.stringify(got)}`)
      else expect(got.video?.startsWith(`${file}: This recording has no GPS, so no lap can be timed; the video still plays. `), `says ${JSON.stringify(got)}`)
      if (typeof want === 'string') {
        const line = ['timelapse', 'phone', 'pcm'].includes(name) ? got.video : got.error
        expect(line === `${file}: ${want}${got.video ? ' The video still plays.' : ''}`, `says ${JSON.stringify(got)}`)
      }
      expect(!got.notices.length, `a notice: ${got.notices}`)
      if (name === 'unplayable') await page.waitForFunction(() => /^This browser can't play this video \(.*Laps, map and chart still work/.test(document.querySelector('.player-fail')?.textContent), null, { timeout: 15000 })
      else if (['big', 'tall240', 'timelapse'].includes(name)) await videoPlays(page)
      if (name === 'junk') for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `its line at ${w}`) }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${Object.keys(KEPT).length} kinds of file as on the desktop${desk ? '' : ' (kept answers)'}; the slowest, ${slow[1]}, in ${slow[0]} ms; 0 foreign requests`
  },

  // 13g. WEB-151: several things at once: one recording opens, never two on one clock, and one line says which, what was set
  //    aside and why, in the desktop's words. A card's own folder says nothing of its other files.
  async 'odd-together'(page) {
    const o = odd(), out = foreign(page), [a, b, c] = o.hero13
    const drops = {   // the one that opens first, as the desktop opens the first it is given
      'two recordings': [...o.hero13, ...o.other],
      'a HERO5, whose first chapter is named apart': [...o.hero5.slice(1), o.hero5[0]],
      'a good one among bad': [...o.hero13, ...o.empty, ...o.junk, ...o.cut, ...o.phone],
      'none good': [...o.junk, ...o.cut] }
    const KEPT = { 'two recordings': 'Opened recording 0070 · 3 chapters; set aside GX010071.MP4 (another recording — open it separately).',
      'a HERO5, whose first chapter is named apart': 'Opened recording 0042 · 2 chapters; set aside GOPR0042.MP4 (another recording — open it separately).',
      'a good one among bad': 'Opened recording 0070 · 3 chapters; set aside GX010086.MP4, GX010088.MP4 (not video); GX010085.MP4 (incomplete copy); VID_20261219.mp4 (no GoPro telemetry).',
      'none good': 'None of these could be opened: GX010088.MP4 (not video); GX010085.MP4 (incomplete copy).' }
    const desk = desktopOdd({}, drops)?.[1]
    expect(!desk || Object.keys(KEPT).every((k) => desk[k] === KEPT[k]), `the desktop now says ${JSON.stringify(desk)}: update KEPT`)
    // The newest opens (WEB-7): each file a minute older than the one before it. Shuffled: a drop has no order to keep.
    const dated = (files, name) => files.map((f, k) => {
      const to = join(tmp, 'dated', name, basename(f)), t = new Date(Date.UTC(2026, 11, 1) - k * 60e3)
      cpSync(f, to)
      utimesSync(to, t, t)
      return to
    })
    await page.goto(page.base + '?perf')
    for (const [name, files] of Object.entries(drops)) await step(name, async () => {
      const got = await dropped(page, () => drop(page, dated(files, name).reverse()))
      const sorted = (x) => x.replace(/set aside (.*)\.$|opened: (.*)\.$/, (m, p, q) => (p ?? q).split('; ').sort().join('; '))
      expect(sorted(got.error ?? got.notices.join(' ')) === sorted(KEPT[name]), `says ${JSON.stringify(got)}, the desktop "${KEPT[name]}"`)
      expect(name === 'none good' || got.laps === (name.startsWith('a HERO5') ? 3 : 4), `${got.laps} laps`)
      if (name === 'a good one among bad') for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `its line at ${w}`) }
    })
    // Folders: a whole card, then two cards with one number on both.
    const pick = (tree, deny = '') => async () => {
      await page.evaluate(() => { document.getElementById('__tree')?.remove(); document.body.append(Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: '__tree', hidden: true })) })
      await page.setInputFiles('#__tree', tree.map(([f]) => f))
      await page.evaluate(async ({ to, deny }) => {
        const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(`card-${Math.random()}`, { create: true }), files = [...document.getElementById('__tree').files]
        for (const [k, path] of to.entries()) {
          const at = path.split('/'), name = at.pop()
          let d = root
          for (const x of at) d = await d.getDirectoryHandle(x, { create: true })
          await files[k].stream().pipeTo(await (await d.getFileHandle(name, { create: true })).createWritable())
        }
        const get = (window.__getFile ??= FileSystemFileHandle.prototype.getFile)
        FileSystemFileHandle.prototype.getFile = function () { return this.name === deny ? Promise.reject(new DOMException('gone', 'NotFoundError')) : get.call(this) }
        // a drop of the folder's own handle, as Chrome gives it
        const e = new DragEvent('drop', { bubbles: true, cancelable: true })
        Object.defineProperty(e, 'dataTransfer', { value: { files: [], items: [{ kind: 'file', getAsFileSystemHandle: () => Promise.resolve(root) }] } })
        window.__at = performance.now()
        dispatchEvent(e)
      }, { to: tree.map(([, t]) => t), deny })
    }
    const at = 'DCIM/100GOPRO/'
    await step('a whole card', async () => {
      const got = await dropped(page, pick([[a, `${at}GX010070.MP4`], [b, `${at}GX020070.MP4`], [c, `${at}GX030070.MP4`], [o.lrv[0], `${at}GL010070.LRV`],
        [o.thm[0], `${at}GX010070.THM`], [o.photo[0], `${at}GOPR0001.JPG`], [o.apple[0], `${at}._GX010070.MP4`], [o.phone[0], `${at}GX010070_export.mp4`]]))
      expect(got.laps === 4 && !got.notices.length, JSON.stringify(got))
    })
    await step('two cards', async () => {
      const got = await dropped(page, pick([[a, 'A/GX010070.MP4'], [b, 'A/GX020070.MP4'], [c, 'A/GX030070.MP4'], [o.other[0], 'B/GX010070.MP4']]))
      const one = got.file.includes('+2') ? [4, '0070 · 3 chapters; set aside GX010070.MP4'] : [3, '0070; set aside recording 0070 · 3 chapters']
      expect(got.laps === one[0] && got.notices.join() === `Opened recording ${one[1]} (another recording — open it separately).`, JSON.stringify(got))
    })
    await step('a file of the folder that cannot be had', async () => {
      const got = await dropped(page, pick([[a, 'GX010070.MP4'], [b, 'GX020070.MP4'], [c, 'GX030070.MP4']], 'GX020070.MP4'))
      expect(got.laps === 2 && got.notices.join() === 'Skipped GX020070.MP4 (not there any more): the recording jumps across it, so a lap timed across the gap is wrong.', JSON.stringify(got))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${Object.keys(drops).length} mixed drops as on the desktop${desk ? '' : ' (kept answers)'}; a card's folder opens in silence; two cards' 0070 stay two; 0 foreign requests`
  },

  // 13h. WEB-151: the card pulled out: before the scan (the files are gone), and with chapters half read (their bytes stop
  //    coming): the chapters still there open, else the next recording, else one line names the file.
  async 'odd-pulled-card'() {
    // With no service worker: it would hand out the kept worker script, past the route below.
    const page = await newPage(site.url, { serviceWorkers: 'block' })
    const o = odd(), out = foreign(page), dir = join(tmp, 'card')
    mkdirSync(dir, { recursive: true })
    const card = o.hero13.map((f) => { cpSync(f, join(dir, basename(f))); return join(dir, basename(f)) })
    // The worker's reads: after a dozen from a file whose name starts so, no more come (what Chrome says of a card pulled out).
    await page.route(/scan\.worker-[^/]*\.js$/, async (r) => {
      const res = await r.fetch()
      await r.fulfill({ response: res, body: `{const s=Blob.prototype.slice,n={},bad=(f)=>f==='GX020070.MP4'||f==='GX010071.MP4';Blob.prototype.slice=function(...a){
        if(bad(this.name)&&(n[this.name]=(n[this.name]??0)+1)>12)return{arrayBuffer:()=>Promise.reject(new DOMException('The requested file could not be read','NotReadableError'))};return s.apply(this,a)}}\n${await res.text()}` })
    })
    await page.goto(page.base + '?perf')
    const said = {}
    const drops = {
      'one chapter stops': [o.hero13, 2, 'Skipped GX020070.MP4 (unreadable): the recording jumps across it, so a lap timed across the gap is wrong.'],
      'the only one stops': [o.other, 0, "GX010071.MP4: Couldn't read that file — check it has finished copying and that you have permission to open it."],
      'the newest stops': [[...o.renamed, ...o.other], 3, 'Opened Sunday race (1).mp4; set aside GX010071.MP4 (unreadable).'],
    }
    const later = new Date(Date.now() + 3600e3)
    utimesSync(o.other[0], later, later)
    for (const [name, [files, laps, line]] of Object.entries(drops)) await step(name, async () => {
      const got = await dropped(page, () => drop(page, files))
      expect(got.laps === laps && (got.error ?? got.notices.join(' ')) === line, JSON.stringify(got))
      said[name] = got.ms
    })
    await step('gone before the scan', async () => {
      await stageDrop(page, card)
      rmSync(dir, { recursive: true })
      const got = await dropped(page, () => page.evaluate(() => window.__fireDrop()))
      // Firefox calls a file that is gone unreadable, as it does one it may not read.
      expect(got.error === `GX010070.MP4: ${browserName === 'firefox' ? "Couldn't read that file — check it has finished copying and that you have permission to open it." : "Couldn't find that file — it may have been moved, renamed or deleted. Open it again from where it is now."}`, JSON.stringify(got))
    })
    expect(!out.length && !page.errors.length, `requests beyond the origin: ${out.join(' ')}; ${page.errors.join(' | ')}`)
    await page.context().close()
    return `a chapter lost while it was read leaves the others' laps; the next recording opens; what is gone is named (${Object.values(said).join(', ')} ms); 0 foreign requests`
  },

  // 14. GX010070 from two folders is two recordings; one name twice in a folder keeps the larger.
  async 'two-cards-one-number'() {
    const { tsImport } = await import('tsx/esm/api')
    const { groupRecordings } = await tsImport('../src/demux/chapters.ts', import.meta.url)
    const f = (name, size, dir, t = 0) => ({ name, dir, file: { size, lastModified: t, name } })
    const two = groupRecordings([f('GX010070.MP4', 10, 'A'), f('GX010070.MP4', 12, 'B'), f('GX020070.MP4', 9, 'B')])
    expect(two.length === 2 && two.map((r) => r.chapters.length).sort().join() === '1,2', `two folders: ${JSON.stringify(two.map((r) => r.key))}`)
    const one = groupRecordings([f('GX010070.MP4', 10), f('GX010070.MP4', 99), f('GX020070.MP4', 9)])
    expect(one.length === 1 && one[0].chapters.length === 2 && one[0].chapters[0].file.size === 99, 'same name twice')
    return `keys ${two.map((r) => r.key).join(', ')}; a duplicate name keeps the 99-byte copy`
  },

  // 14b. Legacy and HERO5-era names, as studio/chapters.py reads them: GH/GX/GL/GP group by prefix
  //    and NNNN; GOPRnnnn is chapter 1 of the GP recording for the missing-chapter rules only (the
  //    desktop's grouping keeps it a single-chapter recording, and so does this one).
  async 'legacy-names'() {
    const { tsImport } = await import('tsx/esm/api')
    const { groupRecordings, gapJoins, missingChapters, chapterNumber } = await tsImport('../src/demux/chapters.ts', import.meta.url)
    const f = (name) => ({ name, file: { size: 1, lastModified: 0, name } })
    const recs = groupRecordings(['GP020042.MP4', 'GOPR0042.MP4', 'GP010042.MP4', 'GH010042.MP4', 'GL020042.mp4', 'GL010042.MP4'].map(f))
    const shape = recs.map((r) => r.chapters.map((c) => c.name).join('+')).sort().join(' | ')
    expect(shape === 'GH010042.MP4 | GL010042.MP4+GL020042.mp4 | GOPR0042.MP4 | GP010042.MP4+GP020042.MP4', `groups: ${shape}`)
    expect(chapterNumber('GOPR0042.MP4').n === 1 && chapterNumber('GP010042.MP4').n === 2 && chapterNumber('GX010042.MP4').n === 1, 'numbering')
    expect(chapterNumber('GOPR00420.MP4') === null && chapterNumber('hero6.mp4') === null, 'non-names')
    const gap = gapJoins(['GOPR0042.MP4', 'GP020042.MP4'])
    expect(JSON.stringify(gap) === '[{"k":1,"names":["GP010042.MP4"]}]', `legacy gap: ${JSON.stringify(gap)}`)
    expect(JSON.stringify(gapJoins(['GH010042.MP4', 'GH030042.MP4'])) === '[{"k":1,"names":["GH020042.MP4"]}]', 'GH gap')
    expect(!gapJoins(['GP010042.MP4', 'GP020042.MP4']).length && !gapJoins(['GH010042.MP4', 'GX030042.MP4']).length, 'no gap')
    const lead = missingChapters('GP020042.MP4', ['GP020042.MP4'])
    expect(JSON.stringify(lead) === '[[1,"GOPR0042.MP4"],[2,"GP010042.MP4"]]', `legacy missing: ${JSON.stringify(lead)}`)
    expect(!missingChapters('GP010042.MP4', ['GOPR0042.MP4', 'GP010042.MP4']).length, 'whole legacy recording')
    expect(JSON.stringify(missingChapters('GX030042.MP4', ['GX030042.MP4', 'GX010042.MP4'])) === '[[2,"GX020042.MP4"]]', 'GX middle')
    expect(!missingChapters('GX010042.MP4', ['GX010042.MP4']).length && !missingChapters('clip.mp4', []).length, 'lone')
    return `${recs.length} recordings from 6 names; GOPR+GP02 gap names GP010042.MP4; GP02 alone misses GOPR0042 and GP01`
  },

  // 16. Accessibility (WEB-42): the chart says in words what it draws, focus lands on the session's
  //    heading, the view has one live region, "More" and the Recent list work from the keyboard,
  //    and the Quick clip says it may start early and end late (WEB-48: both ends are keyframes).
  async 'a11y-session'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    const focused = await page.evaluate(() => document.activeElement?.matches('h1.track-name') ?? false)
    expect(focused, `focus on ${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 60))}`)
    // (the player, an export and the map say what they themselves did)
    const lives = await page.$$eval('.session [aria-live], .session [role=alert], .session [role=status]',
      (l) => l.filter((e) => !e.closest('.slot-video, .export, .map-say')).map((e) => e.className))
    expect(lives.length === 1 && lives[0] === 'live', `live regions: ${lives.join(', ')}`)
    await page.click(`${LAPS}:not(.fastest):not(.invalid)`)
    await page.waitForTimeout(100)
    const n = await selected(page)
    const label = await page.$eval('.slot-chart canvas', (c) => c.getAttribute('aria-label'))
    const want = `Speed against distance, lap ${n}; Δ to best (lap `
    expect(label?.startsWith(want) && /\) [+−]\d+\.\d{3} s at the line(; corners? C\d+(–C\d+)? marked)?$/.test(label), `chart label: ${label}`)
    await page.focus('.export summary')
    await page.keyboard.press('Enter')
    expect(await page.$eval('.export details', (d) => d.open), '"More" did not open on Enter')
    await page.keyboard.press('Tab')
    const quick = await page.evaluate(() => document.activeElement?.textContent ?? '')
    expect(quick === 'Quick clip (no overlay, may start early and end late)', `Tab from More: "${quick}"`)
    await page.goto(page.base)
    await page.waitForSelector('.recent-open', { timeout: 10000 })
    let tabs = 0
    while (tabs++ < 15 && !(await page.evaluate(() => document.activeElement?.matches('.recent-open')))) await page.keyboard.press('Tab')
    expect(tabs <= 15, 'Tab never reached the Recent list')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('#msg')?.textContent || document.querySelector('section.laps'), null, { timeout: 10000 })
    return `focus on the heading; one live region; "${label}"; More + Quick clip and Recent by keyboard (${tabs} Tabs)`
  },

  // WEB-149. The analysis by the keyboard alone, its panels open: every text and field readable, every control named, each stop of
  // the Tab key shown; the lap table says the lap ↑/↓ reach, and it is played from its line with Space; the map says in words what it
  // draws, and the seek bar what its strips show; what goes at its press leaves the focus near; the end of an export is announced.
  async 'a11y-analysis'(page) {
    const out = foreign(page), key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab', on = () => page.evaluate(() => document.activeElement.outerHTML.slice(0, 90))
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerProxy?.sync?.()?.session.stats && document.querySelectorAll('.secondary summary').length === 3, null, { timeout: 30000 })
    expect(await page.evaluate(() => document.querySelectorAll('main').length === 1 && document.querySelectorAll('h1').length && document.activeElement.matches('main h1')), 'no one main part whose h1 has the focus')
    for (const s of await page.$$('.secondary summary')) { await page.keyboard.press(key); await s.focus(); await page.keyboard.press('Enter') }
    await page.waitForSelector('.where-rows button')
    await page.waitForSelector('.stats-tab')
    for (const width of [390, 1400]) {
      await sized(page, width)
      const bad = await complaints(page, browserName === 'chrome')
      expect(!bad.length, `at ${width}: ${bad.slice(0, 4).join('; ')}`)
    }
    const w = await walk(page, { max: 150, key })
    expect(w.n > 30 && !w.bad.length, `${w.n} stops; ${w.bad.slice(0, 4).join('; ')}`)

    // the lap table
    await page.focus('.laps table')
    const reached = () => page.$eval('.laps [role=grid]', (t) => { const r = document.getElementById(t.getAttribute('aria-activedescendant')); return r?.matches('tbody tr[aria-selected=true]') ? r.cells[0].firstChild.textContent : null })
    const was = await reached()
    await page.keyboard.press(was === '1' ? 'ArrowDown' : 'ArrowUp')
    await page.waitForTimeout(100)
    const n = await reached()
    expect(was && n && n !== was && n === await selected(page), `the arrow went from lap ${was} to ${n}`)
    await page.waitForFunction((n) => { const s = window.__pacerProxy.sync(); return Math.abs(s.currentT - s.session.laps.find((l) => l.n === n).startMediaT) < 0.1 }, +n, { timeout: 5000 })
    await page.keyboard.press('Space')
    await page.waitForSelector('.player-btn[aria-label=Pause]')
    await page.keyboard.press('Space')

    // in words
    await page.waitForFunction((n) => new RegExp(`^Track map: lap ${n}'s line, coloured by Speed from \\d+ to \\d+ km/h; corners C1 to C\\d+, `).test(document.querySelector('.slot-map canvas').getAttribute('aria-label')), n, { timeout: 5000 })
    const strips = await page.$eval('.seek', (e) => e.getAttribute('aria-describedby').split(' ').map((id) => document.getElementById(id)?.getAttribute('aria-label')).filter(Boolean).join(' '))
    expect(/GPS/.test(strips), `the seek bar's strips: "${strips}"`)

    // the chip that goes at its press
    await page.focus('.laps .vs:not(:disabled)')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.vs-chip')
    await page.focus('.vs-chip')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.vs-chip', { state: 'detached' })
    await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 5000 })
    const after = await on()

    // an export that ends
    await page.focus('.export summary')
    await page.keyboard.press('Enter')
    const said = page.locator('.export > [role=status]')
    expect(await said.textContent() === '', `said before anything was saved: ${await said.textContent()}`)
    await page.focus('.more-body button')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.export > [role=status]')?.textContent === 'The video is saved', null, { timeout: 60000 })
    await page.waitForFunction(() => document.activeElement !== document.body, null, { timeout: 5000 })
    expect(!out.length, `foreign: ${out}`)
    return `${w.n} stops, each shown; lap ${n} said and played from its line; the map and the strips in words; the chip's focus to ${after.slice(0, 40)}…; the export's end said; 0 foreign requests`
  },

  // 17. A click on the lap whose first frame is already on screen (WEB-42): it plays from there
  //    with no seek (a seek re-decodes from the keyframe before it), and first-frame is marked.
  async 'click-shown-lap'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.paused && !v.seeking && v.readyState >= 2 }, null, { timeout: 10000 })
    await page.evaluate(() => {
      window.__seeks = 0
      document.querySelector('video').addEventListener('seeking', () => window.__seeks++)
    })
    await page.click(`${LAPS}.fastest`)
    await page.waitForFunction(() => { const p = window.__pacerPerf(); return p.play !== undefined && p['first-frame'] > p.play }, null, { timeout: 10000 })
    await page.waitForTimeout(300)
    const r = await page.evaluate(() => ({ seeks: window.__seeks, paused: document.querySelector('video').paused,
      ms: window.__pacerPerf()['first-frame'] - window.__pacerPerf().play }))
    expect(r.seeks === 0 && !r.paused, `seeks ${r.seeks}, paused ${r.paused}`)
    return `no seek, playing; first frame marked ${r.ms.toFixed(0)} ms after the click`
  },

  // 16 (WEB-36). The g-meter and Stats panels start collapsed; a Stats row moves the marker to its
  // corner on the selected lap, and the open g-meter's dot follows the marker (two rows, two dots).
  async 'gmeter-stats-follow-marker'(page) {
    const got = await open(page, gp())
    expect(got === 'laps', `showed ${got}: ${await text(page, '.error')}`)
    await page.waitForSelector('details.gmeter', { timeout: 15000 })
    await page.waitForSelector('details.stats', { timeout: 15000 })
    const closed = await page.evaluate(() => [...document.querySelectorAll('.secondary details')].map((d) => d.open))
    expect(closed.length >= 2 && closed.every((o) => !o), `panels open at load: ${JSON.stringify(closed)}`)
    const src = await text(page, 'details.gmeter .where-head')
    expect(src === 'from the accelerometer', `g source: ${src}`)
    await page.click('details.gmeter > summary')
    await page.click('details.stats > summary')
    const rows = await page.$$('table.stats-table tbody tr')
    expect(rows.length >= 2, `${rows.length} Stats rows`)
    await page.click('#stats-tab-braking')   // WEB-38: one table at a time, behind a tab row
    const braking = await page.$$eval('table.stats-braking tbody tr', (r) => r.length)
    expect(braking >= 1, 'no BRAKING rows')
    await page.click('#stats-tab-corners')
    const minH = await page.$$eval('table.stats-table tbody tr', (r) => Math.min(...r.map((x) => x.getBoundingClientRect().height)))
    expect(minH >= 44, `row height ${minH}`)
    const at = []
    for (const k of [0, 2]) {
      await page.click(`table.stats-table tbody tr:nth-child(${k + 1}) th button`)
      await page.waitForTimeout(150)
      at.push(await page.evaluate(() => ({ idx: window.__pacerMarkerIdx?.(), g: window.__pacerGDraw ? [window.__pacerGDraw.lat, window.__pacerGDraw.long] : null,
        readout: document.querySelector('.gmeter-readout')?.textContent })))
    }
    expect(at[0].idx != null && at[1].idx != null && at[0].idx !== at[1].idx, `marker ${at[0].idx} -> ${at[1].idx}`)
    expect(at[0].g && at[1].g && (at[0].g[0] !== at[1].g[0] || at[0].g[1] !== at[1].g[1]), `dot did not move: ${JSON.stringify(at)}`)
    expect(/^\d\.\d\d g lat · \d\.\d\d g (brake|accel)$/.test(at[1].readout ?? ''), `readout: ${at[1].readout}`)
    // 360 px: the table scrolls in its own box, the page does not.
    await page.setViewportSize({ width: 360, height: 740 })
    const sw = await page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('.stats-scroll').scrollWidth > document.querySelector('.stats-scroll').clientWidth])
    expect(sw[0] <= 360 && sw[1], `at 360 px: page ${sw[0]} px wide, table scrolls ${sw[1]}`)
    const d = await page.evaluate(() => window.__pacerGDraw)
    return `collapsed at load; marker ${at[0].idx} -> ${at[1].idx}, dot (${at[0].g.map((v) => v.toFixed(2))}) -> (${at[1].g.map((v) => v.toFixed(2))}), "${at[1].readout}"; ${d.n} draws, ${(d.ms / d.n).toFixed(2)} ms each`
  },

  // WEB-38. The Stats tab row is a keyboard-operable tablist; every table has rows on the journey
  // recording; at 360 px each table's explanation is fully visible (outside its sideways scroller)
  // and the speed chart's corner labels do not overlap.
  async 'stats-tabs-captions-labels'(page) {
    await page.setViewportSize({ width: 360, height: 740 })
    const got = await open(page, gp())
    expect(got === 'laps', `showed ${got}: ${await text(page, '.error')}`)
    await page.waitForSelector('details.stats', { timeout: 15000 })
    await page.waitForFunction(() => !!document.querySelector('canvas[data-corner-labels]'), null, { timeout: 15000 })
    const boxes = await page.evaluate(() => document.querySelector('canvas[data-corner-labels]').dataset.cornerLabels.split(' ').map((b) => b.split(',').map(Number)))
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0] >= boxes[i - 1][1], `corner labels overlap at 360 px: ${JSON.stringify(boxes)}`)
    await page.click('details.stats > summary')
    // the late message brings PER LAP; wait for its tab
    await page.waitForSelector('#stats-tab-perlap', { timeout: 15000 })
    // WEB-45: the late message re-set the chart's session and left it blank (no laps) until a lap
    // change; after it the plot must still be drawn.
    const painted = await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => {
      const c = document.querySelector('canvas[aria-label^="Speed against distance"]')
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++
      ok(n)
    })))
    expect(painted > 1000, `the speed chart is blank after the late message (${painted} pixels drawn)`)
    const ids = await page.$$eval('[role="tablist"] [role="tab"]', (t) => t.map((x) => x.id))
    expect(ids.length >= 4, `tabs: ${ids}`)
    // WEB-53: SECTORS and SPLITS exist only with sector lines (the desktop hides both without), and
    // none is placed until the user adds one (WEB-54): a dropped recording must show neither tab.
    expect(!ids.includes('stats-tab-sectors') && !ids.includes('stats-tab-splits'), `sector tabs without sector lines: ${ids}`)
    // WEB-47: DATA TRUST and PACE head the row, as they head the desktop page; the panel still
    // opens on Corners. PACE is the six tiles; DATA TRUST states every row (its caption names none unstated).
    // WEB-64: SESSION (its three tile groups) heads the row, as it heads the desktop page
    expect(ids[0] === 'stats-tab-session' && ids[1] === 'stats-tab-trust' && ids[2] === 'stats-tab-pace', `tab order: ${ids}`)
    const opened = await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id)
    expect(opened === 'stats-tab-corners', `opened on ${opened}`)
    await page.click('#stats-tab-pace')
    const pace = await page.$$eval('table.stats-pace tbody tr', (r) => r.map((x) => [x.querySelector('th').textContent, x.querySelector('td').textContent]))
    expect(pace.length === 6 && pace[0][0] === 'best lap' && /^\d+:\d\d\.\d{3}$/.test(pace[0][1]) && pace.some(([c]) => c.startsWith('best rolling')),
      `PACE tiles: ${JSON.stringify(pace)}`)
    // WEB-64: the Session tab — SESSION, SPEED · G and DRIVING, each its tiles as (caption, value)
    // rows, at 360 px inside the page (each table scrolls in its own box)
    await page.click('#stats-tab-session')
    const tiles = await page.evaluate(() => ({ groups: [...document.querySelectorAll('.stats-tiles')].map((g) => [g.querySelector('h3').textContent,
      [...g.querySelectorAll('tbody tr')].map((x) => [x.querySelector('th').textContent, x.querySelector('td').textContent])]),
      wide: document.documentElement.scrollWidth, vw: window.innerWidth }))
    const [ses, spd, drv] = tiles.groups
    expect(tiles.groups.length === 3 && ses[0] === 'SESSION' && ses[1].length >= 4 && ses[1][0][0] === 'laps' && /^\d+/.test(ses[1][0][1])
      && spd[0] === 'SPEED · G' && spd[1].length === 4 && /km\/h$/.test(spd[1][0][1]) && drv[0].startsWith('DRIVING') && drv[1].length === 5
      && tiles.wide <= tiles.vw, `Session tab: ${JSON.stringify(tiles)}`)
    const tileNote = `Session tab ${ses[1].length} + ${spd[1].length} + ${drv[1].length} tiles`
    await page.click('#stats-tab-trust')
    const trust = await page.evaluate(() => ({ cap: document.getElementById('stats-cap-trust').textContent,
      rows: [...document.querySelectorAll('table.stats-trust tbody tr')].map((x) => [x.querySelector('th').textContent, x.getBoundingClientRect().height]) }))
    expect(!/Not stated/.test(trust.cap) && trust.rows.some(([t]) => /g-meter/.test(t)) && trust.rows.every(([, h]) => h >= 44),
      `DATA TRUST: ${JSON.stringify(trust)}`)
    await page.click(`#${ids[0]}`)   // WEB-64: the walk starts on the first tab, Session, selected and focused
    const seen = [], notes = []
    let quick = '', more = ''
    // WEB-65: Stints, Moments and Ideal lap sit after Pace in the desktop page's order
    const at = (id) => ids.indexOf(`stats-tab-${id}`)
    expect(at('moments') > at('pace') && (at('ideal') < 0 || at('ideal') > at('moments')) && (at('stints') < 0 || at('stints') === at('pace') + 1),
      `WEB-65 tab order: ${ids}`)
    expect(at('moments') > 0 && at('ideal') > 0, `the journey has Moments and Ideal lap tabs: ${ids}`)
    for (let k = 0; k < ids.length; k++) {
      await page.waitForSelector('[role="tabpanel"] .stats-cap', { timeout: 15000 })   // WEB-150: Lap corners is a chunk of its own
      const r = await page.evaluate(() => {
        const sel = document.querySelector('[role="tab"][aria-selected="true"]')
        const panel = document.querySelector('[role="tabpanel"]')
        const cap = panel.querySelector('.stats-cap'), scroller = panel.querySelector('.stats-scroll')
        const c = cap.getBoundingClientRect()
        const table = panel.querySelector('table'), note = panel.querySelector('#stats-note-coasting')
        // WEB-51: the notes under CORNERS and STRAIGHTS (the desktop's sentences), when the session has one
        const under = panel.querySelector('#stats-note-corners, #stats-note-straights, #stats-note-bylap')
        const u = under?.getBoundingClientRect()
        return { id: sel.id, focused: document.activeElement === sel, rows: panel.querySelectorAll('tbody tr').length,
          tables: document.querySelectorAll('table.stats-table').length, capInScroller: !!scroller && scroller.contains(cap),
          capOk: c.left >= 0 && c.right <= window.innerWidth + 0.5 && cap.scrollWidth <= cap.clientWidth + 1,
          note: note?.textContent ?? null,
          under: under ? { text: under.textContent, inScroller: !!scroller && scroller.contains(under),
            ok: u.left >= 0 && u.right <= window.innerWidth + 0.5 && under.scrollWidth <= under.clientWidth + 1,
            afterTable: !!table && !!(table.compareDocumentPosition(under) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
          described: table ? table.getAttribute('aria-describedby').split(' ').every((d) => !!document.getElementById(d)) : !!note }
      })
      expect(r.id === ids[k] && r.focused, `tab ${k}: selected ${r.id}, focused ${r.focused}`)
      // WEB-39: COASTING keeps its heading and note with no row (a session that did not coast);
      // WEB-61: Corners carries a second table, Quickest passes, under CORNERS and its note
      // WEB-65: Ideal lap is its two tiles' table and, with a row over the floor, the decomposition
      expect((r.tables === (r.id === 'stats-tab-corners' ? 2 : r.id === 'stats-tab-session' ? 3 : 1) && r.rows >= 1) || (r.id === 'stats-tab-coasting' && r.tables === 0 && r.note)
        || (r.id === 'stats-tab-ideal' && r.tables >= 1 && r.rows >= 2),
        `${r.id}: ${r.tables} tables, ${r.rows} rows`)
      expect(!r.capInScroller && r.capOk && r.described, `${r.id}: caption ${JSON.stringify(r)}`)
      if (r.id === 'stats-tab-corners') {
        expect(r.under && /^Med loss is measured against each corner's own Best above/.test(r.under.text)
          && r.under.text.endsWith('Different baselines, different questions — not three estimates of one.'),
          `CORNERS note: ${JSON.stringify(r.under)}`)
        notes.push(`CORNERS note ${r.under.text.length} chars`)
        quick = await quickestPasses(page)
        await page.focus('#stats-tab-corners')   // the row clicks took the focus; the walk goes on by keyboard
      }
      if (r.under) expect(!r.under.inScroller && r.under.ok && r.under.afterTable, `${r.id}: note ${JSON.stringify(r.under)}`)
      if (r.id === 'stats-tab-bylap') {   // WEB-61: the desktop's line under the grid
        expect(r.under && /^\d+ clean laps × \d+ corners\. ▼ = well off your usual time for that corner/.test(r.under.text), `CORNERS BY LAP note: ${JSON.stringify(r.under)}`)
        notes.push(`CORNERS BY LAP note ${r.under.text.length} chars`)
      }
      if (r.id === 'stats-tab-straights') {
        // the synthetic straights are level (no slow exit ranks), so the note may be absent: when shown
        // it is one of the desktop's two openings (check.mjs proves the wording)
        expect(!r.under || /^(Slow exit costing the most: C\d+\. |No slow exit to rank: after )/.test(r.under.text), `STRAIGHTS note: ${r.under?.text}`)
        notes.push(r.under ? `STRAIGHTS note ${r.under.text.length} chars` : 'no STRAIGHTS note (no slow exit ranks)')
      }
      if (r.id === 'stats-tab-moments') { more = await momentsAndIdeal(page); await page.focus('#stats-tab-moments') }
      seen.push(`${r.id.replace('stats-tab-', '')} ${r.rows}`)
      await page.keyboard.press('ArrowRight')
    }
    const wrapped = await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id)
    expect(wrapped === ids[0], `ArrowRight past the end selected ${wrapped}`)
    await page.keyboard.press('End')
    const end = await page.evaluate(() => document.querySelector('[role="tab"][aria-selected="true"]').id)
    expect(end === ids[ids.length - 1], `End selected ${end}`)
    const sw = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(sw <= 360, `page ${sw} px wide at 360`)
    return `${boxes.length} corner labels kept, none overlapping; no Sectors/Splits tab (no sector lines); tabs by keyboard: ${seen.join(', ')} rows; captions outside the scrollers; ${notes.join(', ')}; ${quick}; ${more}; PACE ${pace.map(([c, v]) => `${c} ${v}`).join(' | ')}; DATA TRUST ${trust.rows.map(([t]) => t).join(', ')}; ${tileNote}`
  },

  // WEB-67. The Stats page's three charts at 360 px: the PACE trend sparkline on the Pace tab, the
  //    DISTRIBUTIONS band charts and the friction circle on the Session tab between SPEED · G and
  //    DRIVING. Each canvas is drawn (pixels read), labelled in words and numbers, inside 360 px
  //    with its backing store at the device pixel ratio; a lap click redraws none of them (the
  //    desktop draws all three over the session, not the selected lap). Times each tab's open →
  //    drawn and every build and draw (window.__pacerStatsCharts).
  async 'stats-charts'(page) {
    await page.setViewportSize({ width: 360, height: 740 })
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('details.stats', { timeout: 15000 })
    await page.click('details.stats > summary')
    await page.waitForSelector('#stats-tab-perlap', { timeout: 15000 })   // the late message is in
    // open a tab and time it until every canvas it shows has drawn, in the page
    const openTab = (id, n) => page.evaluate(([id, n]) => new Promise((ok) => {
      const t0 = performance.now()
      document.getElementById(id).click()
      const poll = () => {
        const cs = [...document.querySelectorAll('[role="tabpanel"] canvas.stats-chart')]
        if (cs.length >= n && cs.every((c) => c.width > 1)) requestAnimationFrame(() => ok(performance.now() - t0))
        else requestAnimationFrame(poll)
      }
      poll()
    }), [id, n])
    const read = () => page.evaluate(() => [...document.querySelectorAll('[role="tabpanel"] canvas.stats-chart')].map((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let ink = 0
      for (let i = 3; i < d.length; i += 4) if (d[i]) ink++
      const r = c.getBoundingClientRect()
      return { label: c.getAttribute('aria-label') ?? '', role: c.getAttribute('role'), ink, left: r.left, right: r.right,
        w: c.width, cssW: r.width, dpr: window.devicePixelRatio }
    }))
    const check = (what, cs, n, re) => {
      expect(cs.length === n, `${what}: ${cs.length} canvases, want ${n}`)
      for (const c of cs) {
        expect(c.role === 'img' && re.some((x) => x.test(c.label)) && /\d/.test(c.label), `${what}: label ${JSON.stringify(c.label)}`)
        expect(c.ink > 500, `${what}: blank canvas (${c.ink} pixels drawn) ${c.label.slice(0, 40)}`)
        expect(c.left >= 0 && c.right <= 360.5 && Math.abs(c.w - Math.round(c.cssW * c.dpr)) <= 1, `${what}: box ${JSON.stringify(c)}`)
      }
    }
    const paceMs = await openTab('stats-tab-pace', 1)
    const pace = await read()
    check('Pace', pace, 1, [/^Lap-time trend over \d+ clean laps/])
    const sessionMs = await openTab('stats-tab-session', 3)
    const ses = await read()
    check('Session', ses, 3, [/^Time at speed/, /^Time at lateral g/, /^Friction circle: \d+ g-meter samples/])
    const order = await page.evaluate(() => {
      const p = document.querySelector('[role="tabpanel"]'), hs = [...p.querySelectorAll('h3')].map((h) => h.textContent)
      return { hs, note: [...p.querySelectorAll('.stats-charts .stats-cap')].map((x) => x.textContent) }
    })
    expect(order.hs.join('|') === 'SESSION|SPEED · G|DISTRIBUTIONS · s per lap|DRIVING' && /^Bars: your average clean lap/.test(order.note[0])
      && /solid rings: 0\.5 g steps$/.test(order.note[1]), `Session tab order and notes: ${JSON.stringify(order)}`)
    const sw = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(sw <= 360, `page ${sw} px wide at 360`)
    // a lap click: nothing on these charts follows the selected lap, so nothing redraws
    const before = await page.evaluate(() => JSON.parse(JSON.stringify(window.__pacerStatsCharts)))
    await page.click(`${LAPS}:not(.invalid):not(.fastest)`)
    await page.waitForTimeout(300)
    const after = await page.evaluate(() => JSON.parse(JSON.stringify(window.__pacerStatsCharts)))
    const ses2 = await read()
    const draws = (o) => ['speed-bands', 'lat-bands', 'gg'].map((k) => o[k]?.n ?? 0).join(',')
    // (draw counts and inked pixel counts: a colour hash is not stable across two readbacks of one
    // canvas — Chrome moves a read canvas off the GPU and its translucent edges round differently)
    expect(draws(before) === draws(after) && ses2.every((c, i) => c.ink === ses[i].ink), `a lap click redrew: ${draws(before)} → ${draws(after)}`)
    const ms = (k) => `${after[k].last.toFixed(1)} ms`
    return `Pace tab open → drawn ${paceMs.toFixed(0)} ms (build ${ms('spark-build')}, draw ${ms('spark')}); Session tab open → drawn ` +
      `${sessionMs.toFixed(0)} ms (builds: bands ${ms('bands-build')}, circle ${ms('gg-build')}; draws: speed ${ms('speed-bands')}, lateral ` +
      `${ms('lat-bands')}, circle ${ms('gg')}); ${pace[0].ink + ses.reduce((a, c) => a + c.ink, 0)} pixels inked over 4 canvases at dpr ${pace[0].dpr}, ` +
      `inside 360 px; a lap click redrew none (draws ${draws(after)})`
  },

  // WEB-54. Add sector places 1, 2, 3 evenly spaced lines on the map (drawn in the click's next
  //    frame), the Sectors and Splits tabs follow from the worker with n + 1 split columns; Reset
  //    sectors removes the lines and both tabs; a fresh scan of the same files restores the lines
  //    and their tables with no click. Click → line drawn and click → tables are timed in the page.
  async 'sector-lines'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-ctl button', { timeout: 15000 })
    const lines = () => page.evaluate(() => document.querySelector('.slot-map canvas').dataset.sectorLines?.split(' ').length ?? 0)
    const tabIds = () => page.$$eval('[role="tablist"] [role="tab"]', (t) => t.map((x) => x.id))
    expect((await lines()) === 0, 'sector lines before any click')
    // WEB-55: the chart's redraw with and without guides — a lap click → the frame after, the
    // median of 9 clicks alternating two rows (the whole lap switch: table, map, chart).
    const guides = () => page.evaluate(() => document.querySelector('.slot-chart canvas')?.dataset.sectorGuides?.split(' ').map(Number) ?? [])
    const redraw = () => page.evaluate(() => new Promise((ok) => {
      const rows = [...document.querySelectorAll('section.laps tbody tr:not(.invalid)')].slice(0, 2)
      const out = []
      const one = (k) => {
        if (k === 9) { out.sort((a, b) => a - b); return ok(out[4]) }
        const t0 = performance.now()
        rows[k % 2].dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }))
        requestAnimationFrame(() => requestAnimationFrame(() => { out.push(performance.now() - t0); setTimeout(() => one(k + 1), 50) }))
      }
      one(0)
    }))
    expect((await guides()).length === 0, 'chart guides before any line')
    const before = await redraw()
    await page.waitForSelector('details.stats', { timeout: 15000 })
    await page.click('details.stats > summary')
    await page.waitForSelector('#stats-tab-perlap', { timeout: 15000 })   // after the late message
    expect(!(await tabIds()).some((i) => /sectors|splits/.test(i)), 'sector tabs before any line')
    const timed = []
    for (let n = 1; n <= 3; n++) {
      if (n > 1) await page.click('#stats-tab-sectors')   // its rows say when the new tables are in
      const t = await page.evaluate((want) => new Promise((ok, no) => {
        const btn = [...document.querySelectorAll('.sector-ctl button')].find((b) => b.textContent === 'Add sector')
        const canvas = document.querySelector('.slot-map canvas')
        const t0 = performance.now()
        let line = null
        btn.click()
        const tick = () => {
          const k = canvas.dataset.sectorLines?.split(' ').length ?? 0
          if (line === null && k === want) line = performance.now() - t0
          const rows = document.querySelectorAll('table.stats-sectors tbody tr').length
          const tab = document.getElementById('stats-tab-sectors')
          if (line !== null && tab && (want === 1 || rows === want + 1)) return ok({ line, tables: performance.now() - t0 })
          if (performance.now() - t0 > 10000) return no(new Error(`lines ${k}, tab ${!!tab}`))
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }), n)
      timed.push(t)
      await page.click('#stats-tab-sectors')
      const rows = await page.$$eval('table.stats-sectors tbody tr', (r) => r.map((x) => x.querySelector('th, td').textContent))
      expect(rows.length === n + 1 && rows[n] === `S${n + 1}`, `n=${n}: SECTORS rows ${rows}`)
      const ids = await tabIds()
      expect(ids.indexOf('stats-tab-sectors') === ids.indexOf('stats-tab-bylap') + 1, `tab order ${ids}`)
      if (ids.includes('stats-tab-splits')) {
        await page.click('#stats-tab-splits')
        const cols = await page.$$eval('table.stats-splits thead th', (h) => h.map((x) => x.textContent))
        expect(cols.length === n + 3 && cols[0] === 'Lap' && cols.at(-1) === 'Lap time', `n=${n}: SPLITS columns ${cols}`)
      }
    }
    const splits = (await tabIds()).includes('stats-tab-splits')
    // WEB-61: with SPLITS, Corners ▸ Quickest passes lists S1–S4 under its corners, a rule over S1, and
    // the legend names the sectors' step: the SPLITS note's "Quickest passes, on the Corners tab" is true.
    let qs = 'no SPLITS: no sector rows'
    if (splits) {
      await page.click('#stats-tab-splits')
      const note = await page.$eval('#stats-cap-splits', (p) => p.textContent)
      expect(/Quickest passes, on the Corners tab/.test(note), `SPLITS note: ${note}`)
      await page.click('#stats-tab-corners')
      const q = await page.evaluate(() => ({ rows: [...document.querySelectorAll('table.stats-quickest tbody tr')].map((r) => [r.querySelector('th').textContent.trim(), r.classList.contains('group')]),
        legend: document.querySelector('#stats-cap-quickest .stats-level')?.textContent }))
      const sRows = q.rows.filter(([c]) => /^S\d$/.test(c))
      expect(sRows.map(([c]) => c).join() === 'S1,S2,S3,S4' && sRows[0][1] && q.rows.filter(([, g]) => g).length === 1,
        `Quickest passes sector rows ${JSON.stringify(q.rows)}`)
      expect(q.legend === 'Level = within 0.07 s · sectors 0.15 s', `Quickest legend ${q.legend}`)
      qs = `Quickest passes ${q.rows.length - 4} corners + S1–S4, "${q.legend}"`
    }
    // WEB-55: the chart's guides, S/F then S1–S3, in order, inside the plot.
    const gx = await guides()
    const cw = await page.$eval('.slot-chart canvas', (c) => c.clientWidth)
    expect(gx.length === 4 && gx.every((x, i) => x >= 0 && x <= cw && (i === 0 || x > gx[i - 1])), `chart guides ${gx} (width ${cw})`)
    const label = await page.$eval('.slot-chart canvas', (c) => c.getAttribute('aria-label'))
    expect(/sector boundaries S\/F, S1–S3 marked/.test(label), `chart label: ${label}`)
    const after = await redraw()
    // WEB-55: the lap table's S columns, one per line plus one, a cell per row (blank on an invalid
    // lap), every filled cell the hundredth-second split; at least one ★ in purple.
    const sCols = () => page.$$eval('section.laps thead th.s', (h) => h.map((x) => x.textContent))
    const lapS = await page.$$eval('section.laps tbody tr', (rows) => rows.map((r) => [r.classList.contains('invalid'), [...r.querySelectorAll('td.s')].map((c) => c.textContent)]))
    expect((await sCols()).join() === 'S1,S2,S3,S4', `lap-table S headers ${await sCols()}`)
    expect(lapS.every(([inv, c]) => c.length === 4 && c.every((t) => inv ? t === '' : /^\d+\.\d\d( ★)?$/.test(t))), `lap-table S cells ${JSON.stringify(lapS.slice(0, 3))}`)
    const starred = await page.$$eval('section.laps td.sbest', (c) => c.map((x) => getComputedStyle(x).color))
    // Provisional timing (no known track: this synthetic one) marks no best, as lap_table does.
    const prov = await page.evaluate(() => /provisional timing/.test(document.querySelector('.track')?.textContent ?? ''))
    expect(prov ? starred.length === 0 : starred.length > 0 && starred.every((c) => c === 'rgb(183, 148, 246)'),
      `best splits ${JSON.stringify(starred)} (provisional ${prov})`)
    // The lines are where the desktop puts them: inside the map, apart from one another.
    const segs = await page.evaluate(() => document.querySelector('.slot-map canvas').dataset.sectorLines.split(' ').map((s) => s.split(',').map(Number)))
    const box = await page.$eval('.slot-map canvas', (c) => [c.clientWidth, c.clientHeight])
    expect(segs.every((q) => q.every((v, i) => v >= 0 && v <= box[i % 2])), `lines off the map: ${JSON.stringify(segs)}`)
    // Reset: no line, no tab, Reset disabled, focus back on Add sector.
    await page.click('.sector-ctl button:has-text("Reset sectors")')
    await page.waitForFunction(() => !document.getElementById('stats-tab-sectors'), null, { timeout: 5000 })
    const left = [await lines(), await tabIds()]
    expect(left[0] === 0 && !left[1].some((i) => /sectors|splits/.test(i)), `Reset left lines or tabs: ${JSON.stringify(left)}`)
    expect(await page.$eval('.sector-ctl button:has-text("Reset sectors")', (b) => b.disabled), 'Reset still enabled with no line')
    expect((await sCols()).length === 0, `S columns after Reset: ${await sCols()}`)
    await page.waitForFunction(() => !document.querySelector('.slot-chart canvas').dataset.sectorGuides, null, { timeout: 5000 })
      .catch(() => { throw new Error('chart guides left after Reset') })
    // Two lines, then the same files opened again (a fresh scan): restored with no click.
    for (let n = 1; n <= 2; n++) {
      await page.click('.sector-ctl button:has-text("Add sector")')
      await page.waitForSelector('#stats-tab-sectors', { timeout: 10000 })
      await page.click('#stats-tab-sectors')
      await page.waitForFunction((w) => document.querySelectorAll('table.stats-sectors tbody tr').length === w + 1, n, { timeout: 10000 })
        .catch(() => { throw new Error(`re-add ${n}: ${n + 1} SECTORS rows never shown`) })
    }
    await page.waitForTimeout(300)   // the save runs after the frame that shows the tables
    expect((await open(page, gp())) === 'laps', 'no laps on the second open')
    await page.waitForFunction(() => document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length === 2, null, { timeout: 10000 })
      .catch(() => { throw new Error('the reopened map never drew the 2 stored lines') })
    await page.click('details.stats > summary')
    await page.waitForSelector('#stats-tab-sectors', { timeout: 10000 })
    await page.click('#stats-tab-sectors')
    const back = await page.$$eval('table.stats-sectors tbody tr', (r) => r.length)
    expect(back === 3, `restored SECTORS rows ${back}`)
    expect((await sCols()).join() === 'S1,S2,S3', `restored S headers ${await sCols()}`)
    await page.waitForFunction(() => document.querySelector('.slot-chart canvas').dataset.sectorGuides?.split(' ').length === 3, null, { timeout: 5000 })
      .catch(() => { throw new Error('the reopened chart never drew 3 guides') })
    const ms = (k) => timed.map((t) => t[k].toFixed(0)).join('/')
    return `1, 2, 3 lines drawn (click → line ${ms('line')} ms, click → tables ${ms('tables')} ms); SECTORS n+1 rows; ${qs}; lap table S1–S4 on ${lapS.length} rows (${prov ? 'provisional: no ★' : `${starred.length} ★`})` +
      `${splits ? ', SPLITS n+3 columns' : ' (SPLITS hidden: under 5 clean laps)'}; Reset clears both; reopened: 2 lines + SECTORS + S1–S3 + 3 guides restored; Reset drops the S columns and guides; ` +
      `chart guides S/F–S3 at ${gx.map((x) => x.toFixed(0)).join('/')} px; lap click → frame ${before.toFixed(1)} ms with no guide, ${after.toFixed(1)} ms with 4`
  },

  // WEB-54. At 360 px the sector controls sit inside the map with 44 px targets, and the whole
  //    edit works from the keyboard: Tab reaches Add sector, Enter adds a line, Reset clears it.
  async 'sector-lines-360-keyboard'(page) {
    await page.setViewportSize({ width: 360, height: 740 })
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-ctl button', { timeout: 15000 })
    const geo = await page.evaluate(() => {
      const m = document.querySelector('.slot-map').getBoundingClientRect()
      return [...document.querySelectorAll('.sector-ctl button')].map((b) => {
        const r = b.getBoundingClientRect()
        return { h: r.height, w: r.width, inside: r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom }
      })
    })
    expect(geo.length === 2 && geo.every((g) => g.h >= 44 && g.w >= 44 && g.inside), `controls at 360: ${JSON.stringify(geo)}`)
    let tabs = 0
    while (tabs++ < 60 && !(await page.evaluate(() => document.activeElement?.textContent === 'Add sector'))) await page.keyboard.press('Tab')
    expect(tabs <= 60, 'Tab never reached Add sector')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.slot-map canvas').dataset.sectorLines?.split(' ').length === 1, null, { timeout: 5000 })
    // WEB-55: at 360 px the lap table takes its S columns without widening the page: 4 lines (5 S
    // columns) fit or scroll inside the table, the Lap and Time columns stay readable.
    const focused = await page.evaluate(() => document.activeElement?.textContent)
    for (let k = 0; k < 3; k++) await page.click('.sector-ctl button:has-text("Add sector")')
    await page.waitForFunction(() => document.querySelectorAll('section.laps thead th.s').length === 5, null, { timeout: 10000 })
      .catch(() => { throw new Error('360: the 5 S columns never shown') })
    const lay = await page.evaluate(() => {
      const sec = document.querySelector('section.laps'), ths = [...sec.querySelectorAll('thead th')]
      return { page: document.documentElement.scrollWidth, box: sec.clientWidth, table: sec.scrollWidth,
        lap: ths[0].getBoundingClientRect().width, time: ths[1].getBoundingClientRect().width,
        s: [...sec.querySelectorAll('tbody tr:first-child td.s')].map((c) => c.scrollWidth <= c.clientWidth + 1) }
    })
    expect(lay.page <= 360, `page ${lay.page} px wide with S columns at 360`)
    expect(lay.lap >= 40 && lay.time >= 60 && lay.s.every(Boolean), `360 layout ${JSON.stringify(lay)}`)
    await page.focus('.sector-ctl button:has-text("Add sector")')
    expect(focused === 'Add sector', `focus after Enter: ${focused}`)
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.textContent === 'Reset sectors'), 'Tab from Add sector')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => !document.querySelector('.slot-map canvas').dataset.sectorLines, null, { timeout: 5000 })
    expect(await page.evaluate(() => document.activeElement?.textContent === 'Add sector'), 'focus after Reset')
    const sw = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(sw <= 360, `page ${sw} px wide at 360`)
    return `two 44 px controls inside the map at 360 px; 5 S columns: page ${lay.page} px, table ${lay.table}/${lay.box} px ` +
      `(${lay.table > lay.box ? 'scrolls inside its box' : 'fits'}), Lap ${lay.lap.toFixed(0)} px, Time ${lay.time.toFixed(0)} px; Add sector by keyboard (${tabs} Tabs), Enter, Tab, Reset; focus back on Add sector`
  },

  // WEB-55. Dragging a sector line's end on the map: by mouse (the line follows every move, the
  //    lap table's S cells and SECTORS follow on release), by touch (synthetic touch pointer events:
  //    pointermove → line drawn, timed), by keyboard (a focused end, arrow keys); Esc mid-drag puts
  //    it back; Add sector after a move appends one line and leaves the others; ⌘Z / Ctrl+Z undoes
  //    add, the keyboard run (one step) and the drag; a fresh open restores the moved lines.
  async 'sector-drag'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-ctl button', { timeout: 15000 })
    const segs = () => page.evaluate(() => (document.querySelector('.slot-map canvas').dataset.sectorLines ?? '').split(' ').filter(Boolean))
    const cells = () => page.$$eval('section.laps tbody tr:not(.invalid) td.s', (c) => c.map((x) => x.textContent).join('|'))
    const until = async (f, what, ms = 8000) => {
      const t0 = Date.now()
      for (;;) {
        const v = await f()
        if (v) return v
        if (Date.now() - t0 > ms) throw new Error(what)
        await page.waitForTimeout(50)
      }
    }
    const nS = async () => (await page.$$('section.laps thead th.s')).length
    for (let n = 1; n <= 2; n++) {
      await page.click('.sector-ctl button:has-text("Add sector")')
      await until(async () => (await nS()) === n + 1, `S columns for ${n} lines`)
    }
    const even = await segs()
    const cells0 = await cells()
    expect(even.length === 2 && (await page.$$('.sector-h:not(.start)')).length === 4, `2 lines, 4 handles: ${even}`)
    const centre = (sel) => page.$eval(sel, (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
    // Mouse: drag line 1's second end 40 px right in 8 steps.
    await page.hover('.slot-map canvas')
    const h = await centre('.sector-h[data-line="0"][data-end="1"]')
    await page.mouse.move(h[0], h[1])
    await page.mouse.down()
    await page.mouse.move(h[0] + 40, h[1], { steps: 8 })
    const mid = await page.evaluate(() => document.querySelector('.sector-h.on') !== null)
    await page.mouse.up()
    const dragged = await until(async () => { const g = await segs(); return g[0] !== even[0] && g }, 'the dragged line never committed')
    const e0 = even[0].split(',').map(Number)
    const d0 = dragged[0].split(',').map(Number)
    expect(Math.abs(d0[2] - e0[2] - 40) < 1.5 && Math.abs(d0[3] - e0[3]) < 1.5 && d0[0] === e0[0] && d0[1] === e0[1] && dragged[1] === even[1],
      `drag moved ${even[0]} → ${dragged[0]}`)
    const cells1 = await until(async () => { const c = await cells(); return c !== cells0 && c }, 'S cells never followed the drag')
    // Touch: synthetic touch pointer events on line 2's first end; pointermove → line drawn (the
    // handler: one blit and the line, synchronous) and → the next frame, over 20 moves.
    const touch = await page.evaluate(async () => {
      const el = document.querySelector('.sector-h[data-line="1"][data-end="0"]')
      const r = el.getBoundingClientRect()
      const at = (type, dx) => new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true,
        button: type === 'pointermove' ? -1 : 0, clientX: r.x + r.width / 2 + dx, clientY: r.y + r.height / 2 + dx / 2 })
      el.dispatchEvent(at('pointerdown', 0))
      const handler = []
      const frame = []
      for (let k = 1; k <= 20; k++) {
        const t0 = performance.now()
        el.dispatchEvent(at('pointermove', k))
        handler.push(performance.now() - t0)
        await new Promise((ok) => requestAnimationFrame(ok))
        frame.push(performance.now() - t0)
      }
      el.dispatchEvent(at('pointerup', 20))
      const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
      return { handler: med(handler), handlerMax: Math.max(...handler), frame: med(frame) }
    })
    const touched = await until(async () => { const g = await segs(); return g[1] !== even[1] && g }, 'the touch drag never committed')
    expect(touched[0] === dragged[0], 'the touch drag moved the other line')
    // Esc mid-drag: back where it was, nothing committed.
    const h2 = await centre('.sector-h[data-line="0"][data-end="0"]')
    await page.mouse.move(h2[0], h2[1])
    await page.mouse.down()
    await page.mouse.move(h2[0] - 30, h2[1] + 20, { steps: 4 })
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await page.waitForTimeout(150)
    expect((await segs()).join(' ') === touched.join(' '), `Esc left ${await segs()} (was ${touched})`)
    // Keyboard: line 2's second end, 3 × ArrowRight.
    await page.focus('.sector-h[data-line="1"][data-end="1"]')
    const tk = touched[1].split(',').map(Number)
    for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(150)
    const keyed = await until(async () => { const g = await segs(); return g[1] !== touched[1] && g }, 'the arrow keys never moved the line')
    const kk = keyed[1].split(',').map(Number)
    expect(kk[2] > tk[2] && Math.abs(kk[3] - tk[3]) < 0.05 && kk[0] === tk[0], `keys moved ${touched[1]} → ${keyed[1]}`)
    expect(await page.evaluate(() => document.activeElement?.dataset.line === '1'), 'focus left the handle')
    await page.waitForTimeout(300)
    // Add sector after a move: one line appended, the moved two untouched.
    await page.click('.sector-ctl button:has-text("Add sector")')
    const three = await until(async () => { const g = await segs(); return g.length === 3 && g }, 'Add sector after a move')
    expect(three[0] === keyed[0] && three[1] === keyed[1], `Add sector moved a placed line: ${keyed} → ${three}`)
    await until(async () => (await nS()) === 4, 'S4 after the append')
    // Undo ×3: the append, the keyboard run (one step), the touch drag.
    const undo = async (want, what) => {
      await page.keyboard.press('ControlOrMeta+z')
      return until(async () => (await segs()).join(' ') === want.join(' '), `undo of ${what}: ${await segs()}`)
    }
    await page.click('section.laps thead th')   // focus off the handle, as a user would
    await undo(keyed, 'the append')
    await undo(touched, 'the arrow keys')
    await undo(dragged, 'the touch drag')
    await until(async () => (await nS()) === 3, 'S columns after the undos')
    const cellsU = await until(async () => { const c = await cells(); return c === cells1 && c }, 'S cells after the undos')
    // Persisted: the same files opened again draw the moved lines and their cells.
    await page.waitForTimeout(400)
    expect((await open(page, gp())) === 'laps', 'no laps on the second open')
    const back = await until(async () => { const g = await segs(); return g.length === 2 && g }, 'the reopened map never drew the moved lines')
    expect(back.join(' ') === dragged.join(' '), `reopened ${back} ≠ ${dragged}`)
    await until(async () => (await cells()) === cellsU, 'reopened S cells')
    return `mouse drag 40 px → the end moved ${(d0[2] - e0[2]).toFixed(1)} px (handle lit mid-drag: ${mid}), S cells followed; ` +
      `touch pointermove → line drawn ${touch.handler.toFixed(2)} ms median (max ${touch.handlerMax.toFixed(2)}), → next frame ${touch.frame.toFixed(1)} ms; ` +
      `Esc put it back; 3 × → moved it ${(kk[2] - tk[2]).toFixed(1)} px; Add sector after a move appended one; 3 × ⌘Z undid append, keys, drag; ` +
      'reopen restored the moved lines and cells'
  },

  // WEB-154. The start/finish line dragged on the map (three chapters, an unknown track: provisional): no best before, all of it after.
  async 'timing-line'(page) {
    const out = foreign(page)
    expect((await open(page, gp3())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-h.start', { timeout: 15000 })
    await lineSettled(page)
    const a = await lineState(page)
    expect(a.provisional && !a.stars && !a.best && a.gaps.length > 2 && a.gaps.every((g) => g === '—'), `provisional table: ${JSON.stringify(a)}`)
    expect(a.muted, 'provisional times are not muted and slanted, or the quickest row is bold')
    expect(a.tip === 'Provisional timing — see the map to set the start/finish line.', `hover: ${a.tip}`)
    expect(a.cue === 'drag to set start/finish\nlap timing provisional' && /^Lap timing is unverified — drag the start\/finish line on the map to where a lap begins\.$/.test(a.why ?? ''), `cue ${a.cue} | ${a.why}`)
    expect(a.shown.every((o) => o === '1'), `the start line's handles wait for a hover: ${a.shown}`)
    // a comparison is on, the video somewhere in a lap that is not the picked one's start
    const v = await page.evaluate(() => { const l = window.__pacerProxy.sync().session.laps.filter((x) => x.valid); return [l[1].n, l[2].n, (l[1].startMediaT + l[1].endMediaT) / 2] })
    await page.click(`${LAPS}:nth-child(${v[0]}) td:nth-child(2)`)
    await page.evaluate((t) => { const y = window.__pacerProxy.sync(); y.pause(); y.seek(t) }, v[2])
    await page.click(`${LAPS}:nth-child(${v[1]}) .vs`)
    await page.waitForSelector('.vs-chip')
    await page.evaluate((t) => { const y = window.__pacerProxy.sync(); y.pause(); y.seek(t) }, v[2])
    await page.waitForFunction((t) => Math.abs(window.__pacerProxy.sync().currentT - t) < 0.1 && !document.querySelector('video').seeking, v[2])
    // Esc mid-drag: nothing happened
    const grab = async (e) => { const b = await page.locator(`.sector-h.start[data-end="${e}"]`).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
    const pull = async (e, dx, dy) => {
      const [x, y] = await grab(e)
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 6 })
    }
    await pull(0, 25, 10)
    await page.keyboard.press('Escape')
    await page.mouse.up()
    expect(JSON.stringify((await lineState(page)).line) === JSON.stringify(a.line), 'Esc mid-drag moved the line')
    await page.evaluate(() => {
      window.__cut = null
      addEventListener('pointerup', () => { const t0 = performance.now(), was = document.querySelector('section.laps tbody').textContent
        const ob = new MutationObserver(() => { if (document.querySelector('section.laps tbody').textContent !== was) { window.__cut ??= performance.now() - t0; ob.disconnect() } })
        ob.observe(document.querySelector('section.laps'), { subtree: true, childList: true, characterData: true, attributes: true }) }, { capture: true, once: true })
    })
    await pull(0, 14, 9)
    await page.mouse.up()
    await page.waitForFunction(() => window.__cut !== null)
    const ms = await page.evaluate(() => window.__cut)
    expect(ms < 400 * throttle, `the laps came ${ms.toFixed(0)} ms after the line was let go`)   // under 100 ms on a Mac nobody else uses
    const b = await lineState(page)
    expect(!b.provisional && b.confirmed && b.line.join() !== a.line.join() && b.line.slice(2).join() === a.line.slice(2).join(), `after the drag: ${JSON.stringify(b)}`)
    expect(b.stars === 1 && b.best === 1 && b.gaps.filter((g) => /^\+/.test(g)).length === b.gaps.length - 1 && !b.muted && !b.tip, `verified table: ${JSON.stringify(b)}`)
    expect(b.times !== a.times && !b.cue && !b.why && !/provisional/.test(b.head), `still provisional: ${b.cue} ${b.head}`)
    expect(!(await page.$('.vs-chip')), 'the comparison stayed')
    expect(Math.abs(b.t - v[2]) < 0.05, `the video moved from ${v[2]} to ${b.t}`)
    expect(b.sel === b.under, `lap ${b.sel} is shown, the video is in lap ${b.under}`)
    await page.waitForFunction((t) => { const s = window.__pacerProxy.sync().session, i = window.__pacerMarkerIdx(); return i !== null && Math.abs(s.mediaT[i] - t) < 0.3 }, v[2])
    // every number: the lap table's, the strip's and the Stats page's are the new laps'
    const trust = await trustOnPage(page)
    expect(!trust.some(([t]) => t === 'Start/finish line') && trust.some(([t, x]) => t === 'Rotation cross-check' && /over \d+ closed laps/.test(x)), `DATA TRUST: ${JSON.stringify(trust)}`)
    await page.click('details.stats > summary')
    // undo, by its key; revert and its undo, by the buttons
    await page.keyboard.press('ControlOrMeta+z')
    await page.waitForFunction((t) => document.querySelector('section.laps tbody').textContent.includes(t), a.timesFirst)
    const c = await lineState(page)
    expect(c.provisional && c.times === a.times && c.cue && c.say === 'Reverted the last start/finish-line edit.', `undo: ${JSON.stringify(c)}`)
    expect(!(await page.$('.line-edit')), 'Undo is offered with nothing to undo')
    await pull(1, -12, 6)
    await page.mouse.up()
    await page.waitForFunction(() => !window.__pacerProxy.sync().session.track.provisional && document.querySelector('section.laps .star'))
    const d = await lineState(page)
    await lineEditClear(page, 2, 'at 1280 px')
    await page.click('.line-edit button:has-text("Revert")')
    await page.waitForFunction(() => window.__pacerProxy.sync().session.track.provisional && !document.querySelector('section.laps .star'))
    const e = await lineState(page)
    expect(e.times === a.times && e.say === 'Put the start/finish line back where it was when this recording was opened (⌘Z undoes this).' && !(await page.$('.line-edit button:has-text("Revert")')), `revert: ${JSON.stringify(e)}`)
    await page.click('.line-edit button:has-text("Undo")')
    await page.waitForFunction(() => !window.__pacerProxy.sync().session.track.provisional && document.querySelector('section.laps .star'))
    expect((await lineState(page)).times === d.times, 'undoing the revert gave other laps')
    // kept: the same files opened again, by a fresh scan
    await page.waitForTimeout(500)
    expect((await open(page, gp3())) === 'laps', 'no laps on the second open')
    await page.waitForFunction(() => window.__pacerProxy?.sync()?.session.track.confirmed && document.querySelector('section.laps .star'), null, { timeout: 15000 })
    const f = await lineState(page)
    expect(f.times === d.times && f.line.join() === d.line.join() && !f.provisional, `reopened: ${JSON.stringify(f)}`)
    await page.waitForSelector('.line-edit button:has-text("Revert")')
    await fitsAll(page, (w) => `the moved line at ${w} px`)
    expect(!out.length, `requests elsewhere: ${out}`)
    return `the line's end let go → the laps table in ${ms.toFixed(0)} ms (three chapters); no ★ nor gap before, both after; the comparison left, the video still at ${b.t.toFixed(1)} s in lap ${b.sel}; undo, revert, its undo and a second open as they should be; 0 foreign requests`
  },

  // WEB-154. A phone: the two handles apart and big enough, a finger, the arrow keys, no lap left and one ⌘Z back.
  async 'timing-line-phone-keys'(page) {
    const out = foreign(page)
    await sized(page, 360)
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-h.start', { timeout: 15000 })
    await lineSettled(page)
    await page.click('.sector-ctl button:has-text("Add sector")')
    await page.waitForFunction(() => document.querySelectorAll('section.laps thead th.s').length === 2)
    const a = await lineState(page)
    const box = await page.$$eval('.sector-h.start', (h) => h.map((x) => { const r = x.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width] }))
    expect(Math.hypot(box[0][0] - box[1][0], box[0][1] - box[1][1]) >= 23.5 && box[0][2] >= 32, `handles on each other: ${JSON.stringify(box)}`)
    const inside = await page.evaluate(() => { const m = document.querySelector('.slot-map').getBoundingClientRect(), c = document.querySelector('.start-cue').getBoundingClientRect(); return c.left >= m.left + 5 && c.right <= m.right - 5 && c.top >= m.top && c.bottom <= m.bottom })
    expect(inside, 'the caption leaves the map')
    const touch = (e, dx, dy) => page.evaluate(([e, dx, dy]) => {
      const el = document.querySelector(`.sector-h.start[data-end="${e}"]`), r = el.getBoundingClientRect()
      const at = (type, k) => new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, clientX: r.x + r.width / 2 + dx * k, clientY: r.y + r.height / 2 + dy * k })
      el.dispatchEvent(at('pointerdown', 0))
      for (let k = 1; k <= 5; k++) el.dispatchEvent(at('pointermove', k / 5))
      el.dispatchEvent(at('pointerup', 1))
    }, [e, dx, dy])
    // the arrow keys: three metres east and five south are one edit, the focus stays on the end, no lap is stepped
    const sel = (await lineState(page)).sel
    await page.focus('.sector-h.start[data-end="1"]')
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'Shift+ArrowDown']) await page.keyboard.press(k)
    await page.waitForFunction(() => document.querySelector('section.laps .star'))
    const b = await lineState(page)
    expect(Math.abs(b.line[2] - a.line[2] - 3) < 1e-9 && Math.abs(b.line[3] - a.line[3] + 5) < 1e-9 && b.line[0] === a.line[0], `keys: ${a.line} → ${b.line}`)
    expect(await page.evaluate(() => document.activeElement?.matches('.sector-h.start[data-end="1"]')), 'the focus left the handle')
    expect(b.confirmed && b.sel !== null && sel !== null && b.cols === a.cols, `keys: ${JSON.stringify(b)}`)
    await lineEditClear(page, 2, 'at 360 px')
    await page.evaluate((f) => document.documentElement.style.setProperty('--font', f), WIDE)
    await lineEditClear(page, 2, 'at 360 px in a wide font')
    await page.evaluate(() => document.documentElement.style.removeProperty('--font'))
    // a finger takes both ends off the track: no lap, and the line still in reach
    await touch(0, 14, 8)
    await page.waitForFunction((l) => window.__pacerProxy.sync().session.track.line.join() !== l, b.line.join())
    await lineSettled(page)
    const keptAt = await lineState(page)
    const corner = await page.evaluate(() => { const m = document.querySelector('.slot-map').getBoundingClientRect(); return [m.left + 8, m.top + 60] })
    for (const e of [0, 1]) {
      const [x, y] = await page.$eval(`.sector-h.start[data-end="${e}"]`, (h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
      const l = (await lineState(page)).line.join()
      await touch(e, corner[0] - x, corner[1] + 12 * e - y)
      await page.waitForFunction((was) => window.__pacerProxy.sync().session.track.line.join() !== was, l)
      await lineSettled(page)
    }
    await page.waitForFunction(() => !window.__pacerProxy.sync().session.laps.some((l) => l.valid))
    const n = await lineState(page)
    expect(/No timed lap/.test(await text(page, '.strip')) && n.shown.length === 2 && n.shown.every((o) => o === '1') && !n.stars, `no lap: ${JSON.stringify(n)}`)
    const none = await page.evaluate(() => window.__pacerProxy.sync().session.noLaps)
    expect(/never crosses the start\/finish line.*drag the start\/finish line on the map/.test(none), `no-laps prose: ${none}`)
    await fitsAll(page, (w) => `no lap at ${w} px`)
    await sized(page, 360)
    // never kept: a second open has the last line that left a lap
    await page.waitForTimeout(500)
    await page.locator('.line-edit button', { hasText: 'Undo' }).click()
    await page.waitForFunction(() => window.__pacerProxy.sync().session.laps.some((l) => l.valid))
    const u = await lineState(page)
    expect(u.stars === 1 && /start\/finish-line edit\.$/.test(u.say), `one undo out of no lap: ${JSON.stringify(u)}`)
    for (const e of [0, 1]) {
      const [x, y] = await page.$eval(`.sector-h.start[data-end="${e}"]`, (h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })
      const l = (await lineState(page)).line.join()
      await touch(e, corner[0] - x, corner[1] + 12 * e - y)
      await page.waitForFunction((was) => window.__pacerProxy.sync().session.track.line.join() !== was, l)
      await lineSettled(page)
    }
    await page.waitForFunction(() => !window.__pacerProxy.sync().session.laps.some((l) => l.valid))
    await page.waitForTimeout(500)
    expect((await open(page, gp())) === 'laps', 'no laps on the second open')
    await page.waitForFunction(() => window.__pacerProxy?.sync()?.session.track.confirmed && document.querySelector('section.laps .star'), null, { timeout: 15000 })
    const r = await lineState(page)
    expect(r.cols === a.cols, `the sector line did not come back: ${r.cols}`)
    expect(!out.length, `requests elsewhere: ${out}`)
    return `at 360 px the handles are ${Math.hypot(box[0][0] - box[1][0], box[0][1] - box[1][1]).toFixed(0)} px apart; keys moved an end 3 m and 5 m as one edit; a line no lap crosses says so (${keptAt.times === r.times ? 'the last good one' : 'a line with laps'} is what a second open has), one Undo is out of it; 0 foreign requests`
  },

  // WEB-154. On a circuit the page knows: a best from the start, the line's handles only where the pointer is, and the way back named after the track.
  async 'timing-line-known'(page) {
    const out = foreign(page)
    expect((await open(page, known())) === 'laps', 'no laps')
    await page.waitForSelector('.sector-h.start', { timeout: 15000 })
    await lineSettled(page)
    await page.mouse.move(2, 2)
    const a = await lineState(page)
    expect(!a.provisional && a.stars === 1 && a.best === 1 && !a.cue && !a.why && a.shown.every((o) => o === (a.hover ? '0' : '1')), `known: ${JSON.stringify(a)}`)
    const pb = await page.waitForSelector('.pb-badge').then((x) => x.textContent())
    await page.focus('.sector-h.start[data-end="0"]')
    expect(await page.$eval('.sector-h.start[data-end="0"]', (h) => getComputedStyle(h).opacity === '1'), 'a focused handle is not shown')
    for (let k = 0; k < 4; k++) await page.keyboard.press('Shift+ArrowLeft')
    await page.waitForFunction((t) => document.querySelector('section.laps tbody').textContent !== t && window.__pacerProxy.sync().session.track.confirmed, a.times)
    await lineSettled(page)
    const revert = page.locator('.line-edit button', { hasText: 'Revert' })
    expect(await revert.getAttribute('aria-label') === "Revert start/finish line to the track's line", `revert: ${await revert.getAttribute('aria-label')}`)
    await revert.click()
    await page.waitForFunction((t) => window.__pacerProxy.sync().session.track.line.join() === t, a.line.join())
    await lineSettled(page)
    const b = await lineState(page)
    expect(!b.provisional && !b.confirmed && b.times === a.times && b.stars === 1, `reverted: ${JSON.stringify(b)}`)
    expect(!out.length, `requests elsewhere: ${out}`)
    return `"${pb}" and a ★ from the start; the line moved 20 m and back to the track's, verified by its place; 0 foreign requests`
  },

  // 17 (WEB-36). A recording with no accelerometer (the demo: GPS only) shows the GPS-derived g and
  // says so in one line.
  async 'gmeter-gps-without-accl'(page) {
    await page.goto(page.base)
    await page.click('#demo')
    await page.waitForSelector(LAPS, { timeout: 30000 })
    await page.waitForSelector('details.gmeter', { timeout: 15000 })
    const head = await text(page, 'details.gmeter .where-head')
    await page.click('details.gmeter > summary')
    const note = await text(page, '.gmeter-note')
    expect(head === 'from the GPS trajectory', `head: ${head}`)
    expect(note === 'No usable accelerometer, so both axes are derived from the GPS trajectory.', `note: ${note}`)
    return `"${head}"; "${note}"`
  },

  // WEB-35. Compare: a row's "vs" picks the reference (chip, dashed second trace, the Δ the pair's),
  // the pick survives a lap selection, the selected lap cannot be its own reference, the chip and
  // C reset it, Shift+click picks too; nothing on the page moves while none is picked.
  async compare(page) {
    await page.goto(page.base)
    await page.click('#demo')
    await page.waitForSelector(LAPS, { timeout: 30000 })
    const chart = '.slot-chart canvas[role=img]'
    // Read after a frame or two: the views take the store's change in an effect.
    const label = () => page.waitForTimeout(120).then(() => page.$eval(chart, (c) => c.getAttribute('aria-label')))
    const chip = () => page.waitForTimeout(120).then(() => page.$('.vs-chip'))
    const box = () => page.$eval('.slot-chart', (e) => JSON.stringify(e.getBoundingClientRect()))
    const rows = await page.$$eval(LAPS, (r) => r.map((tr) => ({ n: Number(tr.firstChild.firstChild.textContent),
      fastest: tr.classList.contains('fastest'), vs: !!tr.querySelector('button.vs') })))
    const others = rows.filter((r) => !r.fastest && r.vs)
    expect(others.length >= 3, `laps to compare: ${others.length}`)
    const [a, b, c] = others
    const before = await box()
    const row = (n) => `${LAPS}:nth-child(${rows.findIndex((r) => r.n === n) + 1})`
    await page.click(`${row(a.n)} td:nth-child(2)`)
    expect(!(await chip()), 'a chip before any pick')
    const vsBest = await label()
    expect(/Δ to best/.test(vsBest), `default label: ${vsBest}`)
    expect(await page.$eval(`${row(a.n)} button.vs`, (e) => e.disabled), 'the selected lap offers itself as reference')
    expect((await box()) === before, 'the chart moved with no reference picked')
    await page.click(`${row(b.n)} button.vs`)
    await page.waitForSelector('.vs-chip')
    const chipText = (await text(page, '.vs-chip')).replace(/\s+/g, ' ')
    expect(chipText.includes(`vs lap ${b.n}`), `chip: ${chipText}`)
    const vsRef = await label()
    expect(vsRef.includes(`lap ${a.n} (solid) against lap ${b.n} (dashed)`) && vsRef.includes(`Δ to lap ${b.n}`), `label: ${vsRef}`)
    expect(await selected(page) === String(a.n), 'the pick moved the selection')
    // The reference survives selecting another lap; selecting the reference itself keeps it.
    await page.click(`${row(c.n)} td:nth-child(2)`)
    expect((await label()).includes(`lap ${c.n} (solid) against lap ${b.n} (dashed)`), `after selection: ${await label()}`)
    await page.click(`${row(b.n)} td:nth-child(2)`)
    expect((await text(page, '.vs-chip')).includes('(this lap)'), `chip on the reference: ${await text(page, '.vs-chip')}`)
    const self = await label()
    expect(!/dashed|Δ to/.test(self), `a lap against itself: ${self}`)
    // The chip resets to the fastest lap.
    await page.click(`${row(a.n)} td:nth-child(2)`)
    await page.click('.vs-chip')
    expect(!(await chip()) && (await label()) === vsBest, `after reset: ${await label()}`)
    // Shift+click picks; C toggles it off, and on again (against the fastest).
    await page.click(`${row(c.n)} td:nth-child(2)`, { modifiers: ['Shift'] })
    expect((await label()).includes(`against lap ${c.n}`), `shift+click: ${await label()}`)
    await page.keyboard.press('c')
    expect(!(await chip()), 'C left the chip')
    await page.keyboard.press('c')
    const fastest = rows.find((r) => r.fastest).n
    expect((await text(page, '.vs-chip'))?.includes(`vs lap ${fastest}`), `C: ${await text(page, '.vs-chip')}`)
    await page.keyboard.press('c')
    expect((await box()) === before, 'the chart moved')
    return `lap ${a.n} vs ${b.n}: "${vsRef}"; survives selection, refused against itself, chip/C/Shift+click`
  },

  // 15. The policy is sent, and nothing above tripped it (each case checks window.__csp too).
  // WEB-83: the whole-session seek bar. A click at 50 % lands within a frame of the middle of the
  // recording; a drag across the chapter boundary ends in the chapter it was let go in; ←/→,
  // Shift+→, Home and End step it; while playing the playhead sits within 1 px of the picture's
  // time; 30 clicks across both chapters, press → first frame (median, max); long tasks over 10 s
  // of play; with a reference picked the bar spans lap A and pane B settles where A lands; 360 px.
  async 'seek-bar'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    const bar = await page.$('.slot-video .seek[role=slider]')
    expect(!!bar, 'no seek bar')
    const st = () => page.evaluate(() => {
      const S = window.__pacerProxy.sync(), el = document.querySelector('.slot-video .seek'), head = el.querySelector('.seek-head')
      const starts = [...S.table.starts], durs = [...S.table.durations]
      return { t: S.currentT, aim: S.aimT, ch: S.chapter, f: S.frameDt, landed: !S.firstFrameAim && !S.seekBusy && !S.loading, ms: S.lastSeekMs,
        starts, end: Math.max(...starts.map((a, k) => a + durs[k])), lo: Number(el.getAttribute('aria-valuemin')),
        x: new DOMMatrix(getComputedStyle(head).transform).m41, w: el.clientWidth, playing: S.playing,
        text: el.getAttribute('aria-valuetext') }
    })
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 })
    const box = await bar.boundingBox(), y = box.y + box.height / 2
    const chapterOf = (t, starts) => starts.filter((a) => a <= t + 1e-6).length - 1
    // 1. click at 50 %
    const half = Math.round(box.x + box.width / 2)   // a whole pixel: Firefox tells of no other, and one is 0.3 s of the bar
    await page.mouse.click(half, y)
    await landed()
    let s = await st()
    const mid = s.end * (half - box.x) / box.width
    expect(Math.abs(s.t - mid) <= s.f + 1e-3, `click at 50 %: ${s.t.toFixed(3)} s, want ${mid.toFixed(3)} ± ${s.f.toFixed(3)}`)
    expect(s.ch === chapterOf(mid, s.starts), `click at 50 % in chapter ${s.ch}`)
    // 2. a drag across the chapter boundary, from chapter 1 into chapter 2
    const fb = s.starts[1] / s.end
    await page.mouse.move(box.x + box.width * (fb - 0.15), y); await page.mouse.down()
    const drop = Math.round(box.x + box.width * (fb + 0.15))
    for (let k = 0; k <= 12; k++) { await page.mouse.move(k === 12 ? drop : box.x + box.width * (fb - 0.15 + 0.025 * k), y); await page.waitForTimeout(16) }
    await page.mouse.up()
    await landed()
    s = await st()
    const dragTo = s.end * (drop - box.x) / box.width
    expect(s.ch === 1 && Math.abs(s.t - dragTo) <= s.f + 1e-3, `drag across the boundary: chapter ${s.ch}, ${s.t.toFixed(3)} s, want ${dragTo.toFixed(3)}`)
    // 3. keyboard
    await bar.focus()
    const keyTo = async (k, want) => {
      await page.keyboard.press(k)
      await landed()
      const g = await st()
      expect(Math.abs(g.t - want) <= g.f + 1e-3, `${k}: ${g.t.toFixed(3)} s, want ${want.toFixed(3)}`)
      return g
    }
    let g = await keyTo('ArrowRight', s.t + 1)
    g = await keyTo('Shift+ArrowRight', g.t + 5)
    g = await keyTo('ArrowLeft', g.t - 1)
    await keyTo('Home', 0)
    g = await keyTo('End', s.end)
    expect(/^\d+:\d\d of \d+:\d\d$/.test(g.text), `aria-valuetext ${g.text}`)
    // 4. 30 clicks across both chapters: press → first frame
    const ms = []
    for (let k = 0; k < 30; k++) {
      await page.mouse.click(box.x + box.width * ((k * 0.37 + 0.05) % 0.95), y)
      await landed()
      ms.push((await st()).ms)
    }
    ms.sort((a, b) => a - b)
    // 5. play 10 s from 20 %: the playhead within 1 px of the picture's time; long tasks counted
    await page.mouse.click(box.x + box.width * 0.2, y)
    await landed()
    await page.evaluate(() => {
      window.__lt = 0
      new PerformanceObserver((l) => { window.__lt += l.getEntries().length }).observe({ type: 'longtask' })
      window.__pacerProxy.sync().play()
    })
    let worst = 0
    for (let k = 0; k < 20; k++) {
      await page.waitForTimeout(500)
      const p = await page.evaluate(() => {
        const S = window.__pacerProxy.sync(), el = document.querySelector('.slot-video .seek')
        const x = new DOMMatrix(getComputedStyle(el.querySelector('.seek-head')).transform).m41
        const end = Math.max(...[...S.table.starts].map((a, k) => a + S.table.durations[k]))
        return { x, want: (Math.min(S.currentT, end) / end) * el.clientWidth, playing: S.playing }
      })
      worst = Math.max(worst, Math.abs(p.x - p.want))
    }
    const lt = await page.evaluate(() => { window.__pacerProxy.sync().pause(); return window.__lt })
    expect(worst <= 1, `playhead off the picture by ${worst.toFixed(2)} px`)
    // 6. compare: the bar spans lap A; pane B settles where a click lands A
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => ({ n: Number(tr.querySelector('td').firstChild.textContent), valid: !tr.classList.contains('invalid') })))
    const ok = rows.filter((r) => r.valid), a = ok[0].n, b = ok.at(-1).n
    const row = (n) => `${LAPS}:nth-child(${rows.findIndex((r) => r.n === n) + 1})`
    await page.click(`${row(a)} td:nth-child(2)`)
    await page.click(`${row(b)} button.vs`)
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 })
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await page.waitForTimeout(500)
    const box2 = await (await page.$('.slot-video .player > .player-row .seek')).boundingBox()
    await page.mouse.click(box2.x + box2.width * 0.6, box2.y + box2.height / 2)
    await page.waitForFunction(() => window.__pacerCompare.settle?.doneAt > 0 && document.querySelectorAll('video')[1].paused, null, { timeout: 5000 })
    await page.waitForTimeout(800)
    const c = await page.evaluate(() => {
      const d = window.__pacerCompare, S = window.__pacerProxy.sync()
      const el = document.querySelector('.slot-video .player > .player-row .seek')
      return { lo: Number(el.getAttribute('aria-valuemin')), hi: Number(el.getAttribute('aria-valuemax')), aT: S.currentT,
        tA: d.settle.tA, target: d.settle.target, bT: d.bT(), f: d.frameS }
    })
    expect(Math.abs(c.tA - c.aT) <= c.f && Math.abs(c.bT - c.target) <= c.f, `compare: pane B ${JSON.stringify(c)}`)
    expect(c.hi - c.lo < s.end / 2, `compare: the bar still spans ${c.lo}..${c.hi} s`)
    // 7. 360 px: the bar is in the row, wide enough to aim, nothing overflows
    await page.keyboard.press('c')
    await page.setViewportSize({ width: 360, height: 740 })
    await page.waitForTimeout(300)
    const lay = await page.evaluate(() => {
      const el = document.querySelector('.slot-video .seek'), r = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect()
      return { w: r.width, inRow: r.left >= row.left && r.right <= row.right, wide: document.documentElement.scrollWidth }
    })
    expect(lay.w >= 64 && lay.inRow && lay.wide <= 360, `360 px: ${JSON.stringify(lay)}`)
    return `click at 50 % → ${mid.toFixed(2)} s within a frame; drag into chapter 2; ←/⇧→/→/Home/End; ` +
      `press → first frame median ${ms[15].toFixed(0)} ms, max ${ms[29].toFixed(0)} ms over 30 clicks; playhead ≤ ${worst.toFixed(2)} px over 10 s of play, ` +
      `${lt} long task(s)${throttle > 1 ? ` at ${throttle}× CPU` : ''}; compare: the bar spans lap ${a} (${c.lo}–${c.hi} s), pane B on target; 360 px: ${lay.w.toFixed(0)} px wide`
  },

  // WEB-84: the seek bar keeps its width wherever the clock beside it stands. On the owner's
  // 59-minute recording the lap clock gained a digit past 9:59.999, the bar narrowed by it (408 →
  // 397 px), and a press's handle came to rest ~3 % off the pointer (the quality strip redrawn).
  // A 13-lap synthetic recording runs past 10 minutes: Home and End with lap 1 selected show the
  // clock's narrowest and widest texts; the bar's width, and a press's handle, must not move.
  async 'seek-clock'(page) {
    expect((await open(page, long())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    const BAR = '.slot-video .seek[role=slider]'
    await page.click(`${LAPS}:nth-child(1) td:nth-child(2)`)
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 })
    const read = () => page.evaluate((sel) => {
      const el = document.querySelector(sel), clock = el.parentElement.querySelector('.player-clock')
      return { w: el.getBoundingClientRect().width, clock: clock.firstElementChild?.textContent ?? clock.textContent,
        x: new DOMMatrix(getComputedStyle(el.querySelector('.seek-head')).transform).m41 }
    }, BAR)
    await page.focus(BAR)
    await page.keyboard.press('Home'); await landed(); await page.waitForTimeout(100)
    const a = await read()
    // the last chapter's own first picture on the way there, as a slow decoder shows it (CI's did, a fast one skips it):
    // the page followed it into the lap it lies in, and the clock at the end counted from there (WEB-154)
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); document.querySelector('.slot-video video').addEventListener('loadedmetadata', () => { window.__early = !!S.firstFrameAim; S.frame(0) }, { once: true }) })
    await page.keyboard.press('End'); await landed(); await page.waitForTimeout(100)
    expect(await page.evaluate(() => window.__early), 'the last chapter opened with no seek on its way: the case tests nothing')
    expect((await lineState(page)).sel === 1, `End, past every lap, left lap ${(await lineState(page)).sel} selected, not lap 1`)
    const b = await read()
    expect(b.clock.length > a.clock.length, `the clock never gains a digit here ("${a.clock}" → "${b.clock}"): the case tests nothing`)
    expect(Math.abs(a.w - b.w) < 0.5, `the seek bar is ${a.w.toFixed(1)} px wide at "${a.clock}" and ${b.w.toFixed(1)} px at "${b.clock}"`)
    // a press at 98 % (the clock past 10:00 there) leaves the handle under the pointer
    await page.keyboard.press('Home'); await landed(); await page.waitForTimeout(100)
    const box = await (await page.$(BAR)).boundingBox()
    await page.mouse.click(box.x + box.width * 0.98, box.y + box.height / 2)
    await landed(); await page.waitForTimeout(150)
    const c = await read()
    expect(Math.abs(c.x - box.width * 0.98) <= 1, `a press at ${(box.width * 0.98).toFixed(1)} px left the handle at ${c.x.toFixed(1)} px (clock "${c.clock}", bar ${c.w.toFixed(1)} px)`)
    return `the bar ${a.w.toFixed(1)} px wide at "${a.clock}" and at "${b.clock}"; a press at 98 % leaves the handle ${Math.abs(c.x - box.width * 0.98).toFixed(2)} px from the pointer`
  },

  // WEB-85: the lap ruler on the seek bar and the ⌥⇧←/→ frame step. The canvas holds the model's
  // ticks, bracket and ★ (lapRuler.ts plan/markPlan, proven equal to the desktop's by check.mjs)
  // within 1 px, at two widths; selecting a lap moves the bracket onto it; a step lands exactly one
  // frame on (the container's rate, from ffmpeg's own reading of the file), across the chapter
  // boundary both ways, and past 10 minutes on the recording seek-clock uses.
  async 'seek-ruler'(page) {
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 })
    const read = () => page.evaluate(() => {
      const R = window.__pacerRuler, cv = R.cv, m = R.last, g = cv.getContext('2d'), W = cv.width, H = cv.height, dpr = W / (m.span + 2)
      const d = g.getImageData(0, 0, W, H).data, ink = []
      for (let c = 0; c < m.span + 2; c++) {
        let on = false
        for (let X = Math.floor(c * dpr); X < Math.floor((c + 1) * dpr) && !on; X++) for (let Y = 0; Y < H; Y++) if (d[(Y * W + X) * 4 + 3] > 0) { on = true; break }
        ink.push(on)
      }
      return { m, ink, hidden: cv.hidden, cssW: cv.getBoundingClientRect().width, rest: R.rest(), draws: R.draws.slice() }
    })
    const judge = (st, tag) => {
      const lines = [...st.m.plan.minor, ...st.m.plan.major, ...(st.m.plan.current ?? [])].map((x) => x + 1)
      // _mark_rect: the tick's plate 5 px, a glyph's its advance + 4 px but never under the line height
      const plates = st.m.marks.map(([x, g]) => {
        const w = g === 'tick' ? 5 : Math.max((g === '★' ? st.m.font.star : st.m.font.down) + 4, st.m.font.h)
        return [x + 1 - w / 2 - 1, x + 1 + w / 2 + 1]
      })
      const missing = lines.filter((c) => ![c - 1, c, c + 1].some((k) => st.ink[k]))
      const stray = st.ink.map((on, c) => (on && !lines.some((l) => Math.abs(l - c) <= 1) && !plates.some(([a, b]) => c >= a && c <= b) ? c : -1)).filter((c) => c >= 0)
      expect(!st.hidden && lines.length > 0, `${tag}: no ruler drawn`)
      expect(!missing.length && !stray.length, `${tag}: ${missing.length} model lines without ink (${missing.slice(0, 5)}), ${stray.length} ink columns off the model (${stray.slice(0, 5)})`)
      return lines.length
    }
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined && window.__pacerRuler?.last, null, { timeout: 15000 })
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await page.waitForTimeout(300)
    let st = await read()
    // the ruler spans the bar: 0 … the chapters' end, in ms (WEB-85.2)
    const endMs = await page.evaluate(() => { const T = window.__pacerProxy.sync().table; return Math.round(1000 * Math.max(...[...T.starts].map((a, k) => a + T.durations[k]))) })
    expect(st.m.lo === 0 && st.m.hi === endMs, `the ruler spans ${st.m.lo}…${st.m.hi} ms, the bar 0…${endMs} ms`)
    // WEB-90: the late message's slow-lap notes put ▼ on the recording's slow lap (synth_gopro's
    // lap 6: "▼ C5", Session.slow_lap_notes) — its mark, its plate at the lap's middle, its hover line
    await page.waitForFunction(() => window.__pacerRuler.laps.some((l) => l[2].startsWith('▼')), null, { timeout: 15000 })
    await page.waitForTimeout(100)
    st = await read()
    const slowLap = await page.evaluate(() => window.__pacerRuler.laps.find((l) => l[2].startsWith('▼')))
    expect(slowLap[2] === '▼ C5' && /^Lap 6 · \d+:\d\d\.\d{3} · ▼ slow lap( · provisional timing)?\n\d+\.\d\d s over your typical lap · C5 \+\d+\.\d\d s of it, over your typical pass \(▼\)/.test(slowLap[3]),
      `the slow lap on the ruler: ${JSON.stringify(slowLap)}`)
    const slowX = await page.evaluate(([a, b]) => { const m = window.__pacerRuler.last, q = (v) => window.__pacerRulerX(m.lo, m.hi, m.span, v); return Math.floor((q(a) + q(b)) / 2) }, slowLap)
    const slowMark = st.m.marks.find(([x]) => x === slowX)
    expect(slowMark && (slowMark[1] === '▼' || slowMark[1] === 'tick'), `no ▼ plate at x ${slowX}: ${JSON.stringify(st.m.marks)}`)
    // ...and the Laps table's Lap cell wears the same cue, the note and the rule on its hover (WEB-96:
    // set by the table's own lazy chunk)
    await page.waitForSelector('section.laps td[title]', { timeout: 15000 })
    const cueCell = await page.$$eval(LAPS, (trs) => trs.map((tr) => [tr.querySelector('td').firstChild.textContent,
      [...tr.querySelectorAll('td:first-child .mark')].map((m) => [m.textContent.trim(), m.parentElement.title])]).find(([n]) => n === '6'))
    const cueMark = cueCell?.[1].find(([t]) => t === '▼ C5')
    expect(cueMark && cueMark[1].startsWith(`${slowLap[3].split('\n')[1]}\n\nSlow: more than `), `lap 6's Lap cell: ${JSON.stringify(cueCell)}`)
    const n1 = judge(st, `${st.m.span} px`)
    const w1 = st.m.span
    expect(/ · the ticks mark every (lap boundary|\d+(st|nd|rd|th) lap boundary)/.test(st.rest), `rest tooltip: ${st.rest}`)
    // selecting a lap moves the bracket onto it
    const laps = await page.evaluate(() => window.__pacerRuler.laps.map((l) => [l[0], l[1]]))
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => ({ n: Number(tr.querySelector('td').firstChild.textContent), valid: !tr.classList.contains('invalid') })))
    const ok = rows.filter((r) => r.valid)
    const brackets = []
    for (const k of [1, ok.length - 2]) {
      const r = rows.findIndex((x) => x.n === ok[k].n) + 1
      await page.click(`${LAPS}:nth-child(${r}) td:nth-child(2)`)
      await landed(); await page.waitForTimeout(150)
      // the lap's first frame sits ON its start pixel, where the desktop's tick_plan brackets the
      // lap before (the first boundary pair holding the playhead's x); a second in, the lap's own
      st = await read()
      judge(st, `lap ${ok[k].n}'s first frame`)
      await page.focus('.slot-video .seek[role=slider]')
      await page.keyboard.press('ArrowRight')
      await landed(); await page.waitForTimeout(150)
      st = await read()
      const want = await page.evaluate(([a, b]) => { const m = window.__pacerRuler.last; const q = (v) => window.__pacerRulerX(m.lo, m.hi, m.span, v); return [q(a), q(b)] }, laps[k])
      if (st.m.plan.bracketable) expect(JSON.stringify(st.m.plan.current) === JSON.stringify(want), `lap ${ok[k].n}: bracket ${JSON.stringify(st.m.plan.current)}, its lap at ${JSON.stringify(want)}`)
      judge(st, `lap ${ok[k].n} selected`)
      brackets.push(st.m.plan.current ?? { span: st.m.span, vx: st.m.vx, lo: st.m.lo, hi: st.m.hi, br: st.m.plan.bracketable, step: st.m.plan.step })
    }
    expect(brackets[0] && brackets[1] && brackets[0][0] !== brackets[1][0], `the bracket did not move: ${JSON.stringify(brackets)}`)
    // the hover over the upper half names the lap
    const bar = await page.$('.slot-video .seek[role=slider]'), box = await bar.boundingBox()
    await page.mouse.move(box.x + (brackets[1][0] + brackets[1][1]) / 2, box.y + box.height * 0.25)
    await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 })
    const tip = await page.$eval('.qbar-tip', (e) => e.textContent)
    expect(new RegExp(`^Lap ${ok[ok.length - 2].n} · \\d+:\\d\\d\\.\\d{3}`).test(tip) && tip.includes('\nSeek — click or drag'), `hover: ${JSON.stringify(tip)}`)
    // ...and over the slow lap, its note on a line of its own
    await page.mouse.move(0, 0)
    await page.waitForFunction(() => document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 })
    await page.mouse.move(box.x + slowX, box.y + box.height * 0.25)
    await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 })
    const slowTip = await page.$eval('.qbar-tip', (e) => e.textContent)
    expect(slowTip === `${slowLap[3]}\n${st.rest}`, `slow-lap hover: ${JSON.stringify(slowTip)}`)
    await page.mouse.move(0, 0)
    // the second width
    await page.setViewportSize({ width: 900, height: 800 })
    await page.waitForFunction((w) => window.__pacerRuler.last.span !== w, w1, { timeout: 5000 })
    await page.waitForTimeout(200)
    st = await read()
    const n2 = judge(st, `${st.m.span} px`), w2 = st.m.span
    // 360 px: the bar keeps its row and the ruler its model
    await page.setViewportSize({ width: 360, height: 740 })
    await page.waitForFunction((w) => window.__pacerRuler.last.span !== w, w2, { timeout: 5000 })
    await page.waitForTimeout(200)
    st = await read()
    const n360 = judge(st, `360 px viewport, ${st.m.span} px bar`), w360 = st.m.span
    expect(w360 >= 64 && await page.evaluate(() => document.documentElement.scrollWidth <= 360), `360 px: the bar is ${w360} px, the page scrolls sideways`)
    // the frame step: one frame on, at the container's rate; across the chapter boundary both ways
    const fpsOf = (file) => {
      let out = ''
      try { execFileSync(ffmpeg, ['-hide_banner', '-i', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { out = String(e.stderr) }
      return Number(/(\d+(?:\.\d+)?) fps/.exec(out)?.[1])
    }
    const steps = []
    const frameStep = async (key, files, tag) => {
      const fps = files.map(fpsOf)
      // where the picture is, as the frame it shows: currentT is the presented frame's start, or
      // (a paused seek whose frame rVFC never reported) the time asked for, inside that frame
      const where = () => page.evaluate(() => {
        const S = window.__pacerProxy.sync(), st = [...S.table.starts]
        let ch = st.length - 1
        while (ch > 0 && S.currentT < st[ch]) ch--
        return { l: S.currentT - st[ch], ch, last: S.fsLast, d: [...S.table.durations] }
      })
      const before = await where()
      await page.keyboard.press(key)
      await landed(); await page.waitForTimeout(120)
      const after = await where()
      // ffmpeg prints the rate to 2 decimals (29.97 for 30000/1001): the period to within 1 µs
      const dir = key.endsWith('Right') ? 1 : -1, p = after.last.period
      expect(Math.abs(p - 1 / fps[before.ch]) < 1e-6, `${tag}: stepped by ${p} s, the container's frame is ${1 / fps[before.ch]} s (${fps[before.ch]} fps)`)
      const idx = (w) => Math.trunc(w.l / p + 1e-3) + (w.ch > 0 ? Math.round(w.d.slice(0, w.ch).reduce((x, y) => x + y, 0) / p) : 0)
      const frames = idx(after) - idx(before)
      expect(frames === dir && after.last.k + (after.last.chapter > 0 ? Math.round(after.d.slice(0, after.last.chapter).reduce((x, y) => x + y, 0) / p) : 0) === idx(before),
        `${tag}: ${frames} frames from chapter ${before.ch} ${before.l.toFixed(4)} s to chapter ${after.ch} ${after.l.toFixed(4)} s (counted from frame ${after.last.k})`)
      steps.push(`${tag} ${frames}`)
      return after
    }
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.evaluate(() => window.__pacerProxy.sync().pause())   // a lap click plays it
    await landed(); await page.waitForTimeout(150)
    await page.focus('.slot-video .seek[role=slider]')
    await frameStep('Alt+Shift+ArrowRight', gp(), '→')
    await frameStep('Alt+Shift+ArrowRight', gp(), '→→')
    await frameStep('Alt+Shift+ArrowLeft', gp(), '←')
    // the last frame of chapter 1, then across the boundary and back
    const fps0 = fpsOf(gp()[0])
    await page.evaluate((f) => { const S = window.__pacerProxy.sync(); S.seek(S.table.starts[1] - 0.5 / f) }, fps0)
    await landed(); await page.waitForTimeout(150)
    await page.focus('.slot-video .seek[role=slider]')
    const x1 = await frameStep('Alt+Shift+ArrowRight', gp(), 'over the seam →')
    expect(x1.ch === 1, `the step past chapter 1's last frame stayed in chapter ${x1.ch}`)
    const x2 = await frameStep('Alt+Shift+ArrowLeft', gp(), 'over the seam ←')
    expect(x2.ch === 0, `the step back over the seam stayed in chapter ${x2.ch}`)
    // past 10 minutes (seek-clock's recording), from the play button's focus
    expect((await open(page, long())) === 'laps', 'no laps (long)')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined && window.__pacerRuler?.last, null, { timeout: 15000 })
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); S.pause(); S.seek(650.3) })
    await landed(); await page.waitForTimeout(150)
    await page.focus('.slot-video .player > .player-row .player-btn')
    await frameStep('Alt+Shift+ArrowRight', long(), 'at 10:50 →')
    await frameStep('Alt+Shift+ArrowLeft', long(), 'at 10:50 ←')
    st = await read()
    const n3 = judge(st, `long, ${st.m.span} px`)
    // 20 s of play with the ruler, the quality bar and the picture all on screen: long tasks counted
    const d0 = st.draws.length
    await page.evaluate(() => {
      window.__lt = 0
      new PerformanceObserver((l) => { window.__lt += l.getEntries().length }).observe({ type: 'longtask' })
      const S = window.__pacerProxy.sync(); S.seek(30); S.play()
    })
    await page.waitForTimeout(20000)
    const play = await page.evaluate(() => { const S = window.__pacerProxy.sync(); S.pause(); return { lt: window.__lt, t: S.currentT, q: !!window.__pacerQuality?.runs } })
    st = await read()
    expect(play.t > 40, `20 s of play reached only ${play.t.toFixed(1)} s`)
    expect(play.lt === 0, `${play.lt} long task(s) over 20 s of play${throttle > 1 ? ` at ${throttle}× CPU` : ''}`)
    const playDraws = st.draws.length - d0
    const dr = st.draws.slice().sort((a, b) => a - b)
    return `ruler ${n1} lines on a ${w1} px bar, ${n2} on ${w2} px, ${n360} on ${w360} px (360 px viewport), ${n3} on the 13-lap recording, each within 1 px of the model; ${slowMark[1]} for lap 6's "▼ C5" at x ${slowX}, its hover and its Lap cell's cue; the bracket moved ` +
      `${JSON.stringify(brackets)}; hover "${tip.split('\n')[0]}"; frame steps ${steps.join(', ')} (frames); draw median ${dr[dr.length >> 1].toFixed(2)} ms, max ${dr.at(-1).toFixed(2)} ms over ${dr.length} draws; 20 s of play: ${play.lt} long tasks, ${playDraws} ruler redraws${throttle > 1 ? ` at ${throttle}× CPU` : ''}`
  },

  // WEB-96: what the Laps table does with its slow-lap notes beyond the cue, on 16 laps with three
  // cued slow ones and a spread one. The Lap and Time cells' hovers and the finder footer are the
  // desktop widget's own words (asked where the desktop can be imported, else its kept answer); the
  // footer's arrival moves no row; "next ›" walks the cue rows and wraps, selecting nothing; a cue
  // click leaves a comparison, rings the corner at its apex and plays CornerModel.pass_clip — from
  // its start, paused at its end — which the driver's own play carries past; a lap pick drops the ring.
  async 'slow-lap-table'(page) {
    const files = slow()
    const KEPT = { notes: [
      [3, '▼ C2', [148.3889, 154.8695], '527d175e0181d995', '527d175e0181d995'],
      [6, '▼ C5', [303.7965, 313.0398], '4fc18bd7703a4e60', '4fc18bd7703a4e60'],
      [9, '', null, '419c79d995419ed6', '419c79d995419ed6'],
      [14, '▼ C7', [682.9132, 690.4627], '38cc81623f138b65', '38cc81623f138b65']],
      finder: '3 slow laps marked ▼', tip: 'e18988212c3c6618' }
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path.insert(0, sys.argv[1])
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio.session import Session
from studio import story
from studio.lap_table import LapTable
s = Session.load(sys.argv[2:])
lt = LapTable(s)
lt.resize(460, 900)
lt.show()
app.processEvents()
rows = {lt._lap_id(r): r for r in range(lt.table.rowCount())}
notes, media = [], s.media_clock.to_media
for n in s.slow_lap_notes():
    clip = s.corners.pass_clip(n.lap_id, n.corners[0].cid) if story.culprit_cue(n) else None
    notes.append([n.lap_id + 1, story.culprit_cue(n), clip and [round(float(media(v)), 4) for v in clip],
                  *(lt.table.item(rows[n.lap_id], c).toolTip() for c in (0, 1))])
print(json.dumps({"notes": notes, "finder": lt._slow_finder_label.text(), "tip": lt._slow_finder_next.toolTip()}, ensure_ascii=False))
`, root, ...files], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const sha = (x) => createHash('sha256').update(x).digest('hex').slice(0, 16)
    const hashed = (d) => ({ notes: d.notes.map(([n, cue, clip, a, b]) => [n, cue, clip, sha(a), sha(b)]), finder: d.finder, tip: sha(d.tip) })
    if (desk) expect(JSON.stringify(hashed(desk)) === JSON.stringify(KEPT), `the desktop now says ${JSON.stringify(hashed(desk))}: update KEPT`)
    const step = async (label, p) => {
      try { return await p } catch (e) {
        const st = await page.evaluate(() => { const S = window.__pacerProxy?.sync?.(); return { sel: document.querySelector('section.laps tr.sel td')?.textContent, foot: document.querySelector('.slow-find')?.textContent ?? null,
          ring: document.querySelector('.corner-ring')?.dataset.corner ?? null, t: S?.currentT, playing: S?.playing, busy: S && [S.seekBusy, S.loading, !!S.firstFrameAim, S.stopAtT], perf: window.__pacerPerf?.() } }).catch((x) => String(x))
        throw new Error(`${label}: ${e.message.split('\n')[0]} ${JSON.stringify(st)}`)
      }
    }
    const chunks = []
    page.on('request', (r) => /LapNotes/.test(r.url()) && chunks.push(r.url()))
    await page.setViewportSize({ width: 1400, height: 620 })
    // Every frame from the first row on: the rows' places in the box and the box's own height.
    await page.addInitScript((sel) => {
      window.__rows = new Set()
      const look = () => {
        const box = document.querySelector('section.laps'), trs = [...document.querySelectorAll(sel)]
        if (box && trs.length) window.__rows.add(JSON.stringify([box.offsetHeight, ...trs.map((r) => r.offsetTop)]))
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    }, LAPS)
    expect((await open(page, files)) === 'laps', 'no laps')
    await step('the finder footer', page.waitForSelector('.slow-find button', { timeout: 30000 }))
    await page.waitForTimeout(200)
    const layouts = await page.evaluate(() => [...window.__rows])
    expect(layouts.length === 1, `the rows moved while the footer arrived: ${layouts.join(' → ')}`)
    // the hovers and the footer, in the desktop's words
    const row = (n) => `${LAPS}:nth-child(${n})`   // no lap is left out here: lap n is row n
    const got = await page.evaluate((sel) => ({
      notes: [...document.querySelectorAll(sel)].flatMap((r) => (r.cells[0].title || r.cells[1].title !== r.cells[2].title)   // WEB-154: provisional, every time and gap says so
        ? [[Number(r.cells[0].firstChild.textContent), r.querySelector('.mark')?.textContent.trim() ?? '', null, r.cells[0].title, r.cells[1].title]] : []),
      finder: document.querySelector('.slow-find span').textContent, tip: document.querySelector('.slow-find button').title,
      same: document.querySelector('.slow-find span').title === document.querySelector('.slow-find button').title,
      name: document.querySelector('.slow-find button').getAttribute('aria-label') }), LAPS)
    const gotSha = hashed(got), wantSha = { ...KEPT, notes: KEPT.notes.map((n) => [n[0], n[1], null, n[3], n[4]]) }
    expect(JSON.stringify(gotSha) === JSON.stringify(wantSha) && got.same && got.name === 'Next slow lap',
      `the table's words: web ${JSON.stringify(desk ? got : gotSha)} ≠ desktop ${JSON.stringify(desk ?? wantSha)}`)
    const cues = KEPT.notes.filter((n) => n[1]).map((n) => n[0])
    // "next ›": the walk, against the rule read off the page before each press
    const view = () => page.evaluate((sel) => {
      const b = document.querySelector('section.laps'), f = document.querySelector('.slow-find'), r = b.getBoundingClientRect(), S = window.__pacerProxy.sync()
      const phone = innerWidth <= 700
      const top = phone ? 0 : r.top + b.clientTop + b.querySelector('thead').offsetHeight, end = phone ? innerHeight : f.getBoundingClientRect().top
      const trs = [...document.querySelectorAll(sel)], q = trs.map((x) => x.getBoundingClientRect())
      return { seen: q.flatMap((x, i) => (x.bottom > top + 1 && x.top < end - 1 ? [i + 1] : [])), whole: q.flatMap((x, i) => (x.top >= top - 1 && x.bottom <= end + 1 ? [i + 1] : [])),
        inked: trs.flatMap((x, i) => (x.getAnimations().length ? [i + 1] : [])), sel: document.querySelector('section.laps tr.sel td').firstChild.textContent,
        ref: document.querySelector('.vs-chip')?.textContent ?? null, t: S.currentT, playing: S.playing, scrolls: b.scrollHeight > b.clientHeight, over: r.right > innerWidth }
    }, LAPS)
    const walk = async (last, label) => {
      const a = await view()
      const from = last !== null && a.seen.includes(last) ? last : a.seen[0] - 1
      const want = cues.find((n) => n > from) ?? cues[0]
      await page.click('.slow-find button')
      await step(`${label}: lap ${want} outlined`, page.waitForFunction(([sel, n]) => document.querySelectorAll(sel)[n - 1].getAnimations().length > 0, [LAPS, want], { timeout: 2000 }))
      const b = await view()
      expect(b.inked.length === 1 && b.inked[0] === want && b.whole.includes(want), `${label}: landed ${b.inked} (whole in view ${b.whole}), want lap ${want}`)
      expect(b.sel === a.sel && b.ref === a.ref && b.t === a.t && !b.playing, `${label}: the finder moved something: ${JSON.stringify([a, b])}`)
      return want
    }
    await step('the first frame', page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return S && !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 }))
    // a comparison the walk must leave alone
    const best = Number((await view()).sel), other = [2, 4, 5].find((n) => n !== best)
    await page.click(`${row(other)} button.vs`)
    await page.waitForSelector('.vs-chip', { timeout: 5000 })
    await page.waitForTimeout(800)   // compare's own pane settles
    const scrollTo = (y) => page.evaluate((v) => { document.querySelector('section.laps').scrollTop = v }, y)
    await scrollTo(0)
    expect((await view()).scrolls, 'every row fits: the walk scrolls nothing here')
    const walked = []
    let last = null
    for (let k = 0; k < cues.length + 1; k++) walked.push(last = await walk(last, `press ${k + 1}`))
    expect(JSON.stringify(walked) === JSON.stringify([...cues, cues[0]]), `the walk: ${walked}, the cues ${cues}`)
    // the reader scrolls: the outline goes, and the next press starts from what is in view
    await scrollTo(1e6)
    await step('the outline gone on a scroll', page.waitForFunction((sel) => [...document.querySelectorAll(sel)].every((r) => !r.getAnimations().length), LAPS, { timeout: 1000 }))
    walked.push(last = await walk(last, 'after a scroll to the end'))
    // the cue click, the comparison on: left first, its own frame, the ring at the apex, the stop
    const pass = async (n, label) => {
      const [, cue, clip] = KEPT.notes.find((x) => x[0] === n)
      await page.evaluate(() => {
        window.__click = null
        addEventListener('click', () => { window.__click = performance.now() }, { once: true, capture: true })
        const S = window.__pacerProxy.sync()
        window.__first = null
        const off = S.onFrame((i, t) => { if (!S.firstFrameAim && !S.seekBusy && !S.loading && window.__click && !window.__first) { window.__first = { ms: performance.now() - window.__click, t, i }; off() } })
      })
      await page.click(`${row(n)} .mark`)
      await step(`${label}: its first frame`, page.waitForFunction(() => window.__first, null, { timeout: 10000 }))
      const st = await page.evaluate(() => {
        const r = document.querySelector('.corner-ring'), c = document.querySelector('.slot-map canvas'), q = r?.getBoundingClientRect(), m = c.getBoundingClientRect()
        const S = window.__pacerProxy.sync(), cor = S.session.corners.list.find((x) => `C${x.n}` === r?.dataset.corner), p = cor && c.__map.toPx(cor.x, cor.y)
        return { first: window.__first, corner: r?.dataset.corner, off: q && p ? Math.hypot(q.x + q.width / 2 - m.x - p[0], q.y + q.height / 2 - m.y - p[1]) : null,
          sel: document.querySelector('section.laps tr.sel td').firstChild.textContent, chip: !!document.querySelector('.vs-chip'), rings: document.querySelectorAll('.corner-ring').length }
      })
      expect(st.sel === String(n) && !st.chip, `${label}: selected ${st.sel}, a comparison ${st.chip ? 'still on' : 'left'}`)
      expect(st.rings === 1 && st.corner === /C\d+/.exec(cue)[0] && st.off < 1, `${label}: ring ${JSON.stringify(st)}, the cue "${cue}"`)
      expect(Math.abs(st.first.t - clip[0]) < 0.12, `${label}: the first frame at ${st.first.t.toFixed(3)} s, the pass from ${clip[0]} s`)
      return { clip, first: st.first }
    }
    const stopped = async (clip, label) => {
      await step(`${label}: paused at its end`, page.waitForFunction((e) => { const S = window.__pacerProxy.sync(); return !S.playing && S.currentT >= e }, clip[1], { timeout: 30000 * Math.max(1, throttle / 2) }))
      const t = await page.evaluate(() => window.__pacerProxy.sync().currentT)
      expect(t - clip[1] < 0.25, `${label}: paused at ${t.toFixed(3)} s, the pass ends at ${clip[1]} s`)
      return t
    }
    const mid = cues[1], one = await pass(mid, `lap ${mid}'s cue`)
    await page.keyboard.press(']')   // at 2×: the pass is nine seconds long
    const end1 = await stopped(one.clip, `lap ${mid}'s pass`)
    await page.keyboard.press('[')
    // ▶ after it carries on with the lap
    await page.evaluate(() => document.activeElement?.blur?.())
    await page.keyboard.press('Space')
    await step('Space carries on past the end', page.waitForFunction((e) => { const S = window.__pacerProxy.sync(); return S.playing && S.currentT > e + 0.5 }, one.clip[1], { timeout: 15000 }))
    // the ring follows the map's size
    await page.setViewportSize({ width: 1100, height: 700 })
    await page.waitForTimeout(300)
    const moved = await page.evaluate(() => { const r = document.querySelector('.corner-ring').getBoundingClientRect(), c = document.querySelector('.slot-map canvas'), m = c.getBoundingClientRect()
      const cor = window.__pacerProxy.sync().session.corners.list.find((x) => `C${x.n}` === document.querySelector('.corner-ring').dataset.corner), p = c.__map.toPx(cor.x, cor.y)
      return Math.hypot(r.x + r.width / 2 - m.x - p[0], r.y + r.height / 2 - m.y - p[1]) })
    expect(moved < 1, `the ring is ${moved.toFixed(1)} px off its corner after a resize`)
    // another lap picked: the ring goes, that lap plays from its start and nothing stops it
    await page.click(`${row(other)} td:nth-child(2)`)
    await step('the ring gone with a lap pick', page.waitForFunction(() => !document.querySelector('.corner-ring') && window.__pacerProxy.sync().stopAtT === null, null, { timeout: 3000 }))
    // an EARLIER lap's cue while a later place plays: a frame of that place must not end the pass
    await page.evaluate((t) => { const S = window.__pacerProxy.sync(); S.seek(t); S.play() }, KEPT.notes.find((x) => x[0] === cues[2])[2][1] + 5)
    await step('playing past every pass', page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return S.playing && !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 }))
    const two = await pass(cues[0], `lap ${cues[0]}'s cue from chapter 2`)
    await page.waitForTimeout(500)
    expect(await page.evaluate(() => window.__pacerProxy.sync().playing), `lap ${cues[0]}'s pass did not go on playing`)
    // the driver's pause and play drop the end
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); S.pause(); S.play() })
    expect(await page.evaluate(() => window.__pacerProxy.sync().stopAtT === null), 'a pause and a play kept the pass\'s end')
    // within the chapter, the usual click
    const three = await pass(mid, `lap ${mid}'s cue again`)
    // Shift+click on a cue is the table's compare gesture: no pass, no ring
    await page.click(`${row(cues[0])} .mark`, { modifiers: ['Shift'] })
    await page.waitForSelector('.vs-chip', { timeout: 5000 })
    expect((await page.evaluate(() => [document.querySelectorAll('.corner-ring').length, document.querySelector('section.laps tr.sel td').firstChild.textContent])).join() === `0,${mid}`, 'Shift+click on a cue did more than compare')
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    // reduced motion: the outline stays, until the reader presses on the table
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.click('.slow-find button')
    await page.waitForTimeout(1500)
    expect((await view()).inked.length === 1, 'reduced motion: the outline went by itself')
    await page.dispatchEvent('section.laps thead', 'pointerdown', { bubbles: true })
    expect((await view()).inked.length === 0, 'reduced motion: a press on the table kept the outline')
    // 360 px: the page scrolls, the row lands in the window, nothing sideways
    await page.setViewportSize({ width: 360, height: 640 })
    await page.waitForTimeout(300)
    await page.locator('.slow-find button').scrollIntoViewIfNeeded()
    await page.click('.slow-find button')
    await page.waitForTimeout(100)
    const ph = await view()
    expect(ph.inked.length === 1 && ph.whole.includes(ph.inked[0]) && await page.evaluate(() => document.documentElement.scrollWidth <= 360), `360 px: ${JSON.stringify(ph)}`)
    // no slow lap: no footer, and its chunk is never asked for
    expect(chunks.length === 1, `${chunks.length} requests for the chunk`)
    chunks.length = 0
    expect((await open(page, short())) === 'laps', 'no laps (short)')
    await step('the late message', page.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined, null, { timeout: 30000 }))
    await page.waitForTimeout(200)
    expect(!chunks.length && !(await page.$('.slow-find')), `a recording with no slow lap: ${chunks.length} chunk requests`)
    const f = (x) => `${x.first.ms.toFixed(0)} ms`
    return `${got.notes.length} noted laps' ${2 * got.notes.length} hovers, "${got.finder}" and its hover equal${desk ? '' : ' (the desktop not importable here: its kept answer)'}; the rows held still; ` +
      `next › → laps ${walked.join(', ')}; cue click → its first frame ${f(one)} (a comparison left), ${f(two)} (another chapter), ${f(three)} (the same chapter)${throttle > 1 ? ` at ${throttle}× CPU` : ''}; ` +
      `lap ${mid}'s pass ${one.clip[0]}–${one.clip[1]} s began at ${one.first.t.toFixed(3)} s, paused at ${end1.toFixed(3)} s`
  },

  // WEB-82: the GPS quality bar under the seek bar. On a recording with dropouts the canvas holds
  // the model's runs (qualityBar.ts runs(), proven equal to the desktop's by check.mjs) column for
  // column, within 1 px of each edge, at 1400 px and at 360 px; a seek to the first non-good run's
  // start puts the playhead within 1 px of its left edge; the hover names a class; on a clean
  // recording the bar is drawn, good after the camera's lead-in (the desktop draws it whenever the
  // strip has cells — an all-good strip is one full band, proven on the seeded strips in check.mjs).
  async 'quality-bar'(page) {
    const read = () => page.evaluate(() => {
      const cv = document.querySelector('.slot-video .seek canvas.qbar'), m = window.__pacerQuality.runs()
      const g = cv.getContext('2d'), W = cv.width, H = cv.height, d = g.getImageData(0, 0, W, H).data, dpr = W / m.w
      const cols = []
      for (let x = 0; x < m.w; x++) {
        const rows = [], X = Math.min(W - 1, Math.floor(x * dpr + dpr / 2))
        for (let j = 0; j < 4; j++) { const Y = Math.min(H - 1, Math.floor(j * dpr + dpr / 2)), o = (Y * W + X) * 4; rows.push(d[o + 3] > 0 ? [d[o], d[o + 1]] : null) }
        const on = rows.map(Boolean), red = rows.find(Boolean)?.[0] > 200 && rows.find(Boolean)?.[1] < 120
        cols.push(!on.some(Boolean) ? 0 : !on[0] && !on[1] && on[2] && on[3] ? 2 : on.every(Boolean) && !red ? 3 : red ? 1 : 4)
      }
      const r = cv.getBoundingClientRect()
      return { m, cols, hidden: cv.hidden, left: r.left, cssW: r.width, draws: window.__pacerQuality.draws }
    })
    const judge = (st, tag) => {
      const want = new Array(st.m.w).fill(0), edges = []
      for (const [x, w, c] of st.m.runs) { for (let k = x; k < x + w; k++) want[k] = c === 0 ? 0 : c === 4 ? 4 : c; edges.push(x, x + w) }
      const bad = []
      for (let x = 0; x < st.m.w; x++) if (st.cols[x] !== want[x] && !edges.some((e) => Math.abs(e - x) <= 1)) bad.push([x, st.cols[x], want[x]])
      expect(!bad.length, `${tag}: ${bad.length} columns off the model, first ${JSON.stringify(bad.slice(0, 5))}`)
      return st.m.runs.filter(([, , c]) => c < 3)
    }
    expect((await open(page, hurt())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined && window.__pacerQuality?.runs?.().runs.length > 0, null, { timeout: 20000 })
    await page.waitForTimeout(300)
    let st = await read()
    expect(!st.hidden, 'the quality bar is hidden on a recording with dropouts')
    const bad1 = judge(st, `${st.m.w} px`)
    expect(bad1.length >= 1, `no non-good segment: ${JSON.stringify(st.m.runs)}`)
    // the playhead at the first non-good run's start
    // a dropout's start (a no-fix run), else the first run below good
    const [x0] = bad1.find(([x, , c]) => c === 0 && x > 0) ?? bad1[0], t = st.m.lo + (x0 / st.m.w) * (st.m.hi - st.m.lo)
    await page.evaluate((t) => window.__pacerProxy.sync().seek(t), t)
    await page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 })
    const head = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('.slot-video .seek-head')).transform).m41)
    const segX = x0 * (st.cssW / st.m.w)
    expect(Math.abs(head - segX) <= 1, `playhead ${head.toFixed(2)} px, segment edge ${segX.toFixed(2)} px`)
    // the hover over that segment
    const box = await (await page.$('.slot-video .seek')).boundingBox()
    await page.mouse.move(box.x + segX + 1, box.y + box.height * 0.8)
    await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 })
    const tip = await page.$eval('.qbar-tip', (e) => e.textContent)
    expect(/^\d+:\d\d–\d+:\d\d · (No fix|Poor|Moderate) — /.test(tip), `hover: ${tip}`)
    await page.mouse.move(0, 0)
    // 360 px
    await page.setViewportSize({ width: 360, height: 740 })
    await page.waitForFunction((w) => window.__pacerQuality.runs().w !== w, st.m.w, { timeout: 5000 })
    await page.waitForTimeout(200)
    const st2 = await read()
    const bad2 = judge(st2, `${st2.m.w} px`)
    expect(bad2.length >= 1, `360 px: no non-good segment`)
    const draws = st2.draws.slice().sort((a, b) => a - b)
    // a clean recording: one full good band
    await page.setViewportSize({ width: 1400, height: 900 })
    expect((await open(page, gp())) === 'laps', 'no laps (clean)')
    await page.waitForFunction(() => window.__pacerQuality?.runs?.().runs.length > 0, null, { timeout: 20000 })
    await page.waitForTimeout(300)
    const st3 = await read()
    judge(st3, 'clean')
    // the synthetic camera's lead-in (no lock, then 2D, then a high DOP while it acquires) is all it
    // grades below good; after it one full good band, drawn as on the desktop (never hidden)
    const lead = st3.m.runs.filter(([, , c]) => c < 3), tail = st3.m.runs.at(-1), leadS = lead.length ? ((lead.at(-1)[0] + lead.at(-1)[1]) / st3.m.w) * st3.m.hi : 0
    expect(!st3.hidden && tail[2] === 3 && st3.m.runs.length === lead.length + 1 && leadS < 25, `clean: ${JSON.stringify(st3.m.runs)}`)
    return `${bad1.length} non-good segments at ${st.m.w} px (${bad1.map(([x, w, c]) => `${['no fix', 'poor', 'moderate'][c]} ${x}+${w}`).join(', ')}), ` +
      `${bad2.length} at ${st2.m.w} px, every column on the model within 1 px; playhead at a dropout's edge (x ${x0}) (${Math.abs(head - segX).toFixed(2)} px); ` +
      `hover "${tip.slice(0, 40)}…"; clean: the lead-in (${lead.length} runs, ${leadS.toFixed(0)} s) then one good band; draw ${draws[draws.length >> 1].toFixed(2)} ms median, ${draws.at(-1).toFixed(2)} ms max over ${draws.length}${throttle > 1 ? ` at ${throttle}× CPU` : ''}`
  },

  // WEB-113: the marks band over the seek bar and the , / . keys, on the recording with planted holes
  // (2D fixes at 120 s, a bad DOP at 250 s, 6 s without a fix at 300 s; the desktop marks the same three
  // and the lead-in, and leaves the 0.6 s hole at 160 s unmarked). The chunk is held back until the bar has been measured: nothing moves
  // when the band lands. Its canvas holds the model's ink (marksBand.ts runs(), proven equal to the
  // desktop's by check.mjs) column for column in the mark's colour; the hover over a mark says what it
  // is, beside one and lower down the ruler's hover is untouched; . walks every mark and , walks back,
  // each landing within a frame and named; in a compare the band is cut to lap A, a jump inside it
  // keeps the compare and one outside ends it on the mark's lap; nothing leaves the origin.
  async 'marks-band'() {
    // no service worker: it would answer for the chunk past the hold
    const page = await newPage(site.url, { serviceWorkers: 'block' }), out = foreign(page)
    try {
    let release
    const held = new Promise((r) => (release = r))
    await page.route(/marksBand-.*\.js/, async (r) => { await held; await r.continue() })
    expect((await open(page, hurt())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined && window.__pacerRuler?.last && window.__pacerQuality?.runs?.().runs.length > 0, null, { timeout: 20000 })
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await page.waitForFunction(() => window.__pacerRuler.laps.length > 0)
    const boxes = () => page.evaluate(() => ['.player-row', '.seek', '.seek-track', '.lruler', '.qbar', '.player-clock', '.player-pic'].map((q) => {
      const r = document.querySelector(`.slot-video ${q}`).getBoundingClientRect(); return [q, r.x, r.y, r.width, r.height] }))
    const before = await boxes()
    expect(await page.evaluate(() => !window.__pacerMarks), 'the band was there before its chunk was let through')
    release()
    await page.waitForFunction(() => window.__pacerMarks?.runs.length > 0, null, { timeout: 15000 })
    const after = await boxes()
    expect(JSON.stringify(before) === JSON.stringify(after), `the band moved the player: ${JSON.stringify(before)} → ${JSON.stringify(after)}`)
    const read = () => page.evaluate(() => {
      const { cv, marks, runs } = window.__pacerMarks, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data
      const span = Math.round(document.querySelector('.slot-video .seek').clientWidth), dpr = cv.width / span, cols = []
      for (let x = 0; x < span; x++) {
        const at = (y) => { const o = (Math.floor(y * dpr) * cv.width + Math.floor((x + 0.5) * dpr)) * 4; return d[o + 3] ? (d[o + 1] > 180 ? 'warn' : 'bad') : '' }
        const c = [0, 3, 7].map(at)
        cols.push(c.every((v) => v === c[0]) ? c[0] : 'uneven')
      }
      const b = cv.getBoundingClientRect(), s = cv.parentElement.getBoundingClientRect(), r = document.querySelector('.slot-video .lruler').getBoundingClientRect()
      return { list: marks.list, short: marks.short, runs, cols, span, fit: b.top >= s.top && (!r.height || b.bottom <= r.top + 1) && b.left >= s.left && b.right <= s.right + 0.5, label: cv.getAttribute('aria-label') }
    })
    const judge = (st, tag) => {
      const want = new Array(st.span).fill('')
      for (const [x, w, k] of st.runs) want.fill(st.list[k][0] === 0 && st.list[k][3][0] === 2 ? 'warn' : 'bad', x, x + w)
      const bad = want.flatMap((c, x) => (c === st.cols[x] ? [] : [[x, st.cols[x], c]]))
      expect(!bad.length && st.fit, `${tag}: ${bad.length} columns off the model, first ${JSON.stringify(bad.slice(0, 4))}; inside the bar, over the ruler: ${st.fit}`)
    }
    let st = await read()
    judge(st, `${st.span} px`)
    const drops = st.list.filter((m) => m[0] === 1)
    for (const t of [120, 250, 300]) expect(drops.some((m) => Math.abs(m[1] - t) < 1), `no dropout marked at ${t} s: ${JSON.stringify(drops)}`)
    expect(st.label.startsWith(`Marks — hover one for what it says. ${st.list.length} marks on this recording`), `its label: ${st.label}`)
    // the hover: over the 6 s hole, beside every mark, and in the ruler's own rows under the band
    const big = st.list.findIndex((m) => m[0] === 1 && m[3] > 5), run = st.runs.find((r) => r[2] === big)
    const box = await (await page.$('.slot-video .seek')).boundingBox(), clockOf = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
    const hover = async (x, y) => {
      await page.mouse.move(0, 0)
      await page.waitForFunction(() => document.querySelector('.slot-video .qbar-tip').hidden)
      await page.mouse.move(box.x + x, box.y + y)
      await page.waitForFunction(() => !document.querySelector('.slot-video .qbar-tip').hidden, null, { timeout: 5000 })
      return page.$eval('.slot-video .qbar-tip', (e) => e.textContent)
    }
    const tip = await hover(run[0] + run[1] / 2, 3)
    expect(tip.includes(`${clockOf(st.list[big][1])}–${clockOf(st.list[big][2])} · GPS dropout — ${st.list[big][3].toFixed(1)} s with no fix`), `hover on the 6 s hole: ${JSON.stringify(tip)}`)
    const free = [...st.cols.keys()].find((x) => x > 20 && st.cols.slice(x - 3, x + 4).every((c) => !c))
    const ruler = (x) => page.evaluate((x) => window.__pacerRuler.hover(x), x)
    for (const [x, y] of [[free, 3], [run[0] + run[1] / 2, 12]]) { const got = await hover(x, y); expect(got === await ruler(x), `at ${x}, ${y} the ruler's hover is ${JSON.stringify(got)}`) }
    await page.mouse.move(0, 0)
    // the keys: every mark forward from the start, then back
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 })
    const now = () => page.evaluate(() => ({ t: window.__pacerProxy.sync().currentT, f: window.__pacerProxy.sync().frameDt, said: document.querySelector('[data-mark-status]').textContent }))
    const TYPE = ['GPS degraded', 'GPS dropout', 'Excluded lap']
    let worst = 0, n = 0
    const press = async (key, m) => {
      await page.keyboard.press(key)
      await landed()
      const g = await now(), off = m ? Math.abs(g.t - m[1]) : 0
      expect(off <= g.f + 1e-3, `${key}: at ${g.t.toFixed(3)} s, the mark is at ${m?.[1].toFixed(3)} s`)
      expect(m ? g.said.includes(`${clockOf(m[1])} · ${TYPE[m[0]]} — `) : g.said === (key === '.' ? 'no more marks ahead' : 'no marks before here'), `${key} says ${JSON.stringify(g.said)}`)
      worst = Math.max(worst, off / g.f); n++
      return g
    }
    // marks nearer than 0.05 s to one another are one stop, as on the desktop
    const stops = st.list.filter((m, k) => k === 0 || m[1] > st.list[k - 1][1] + 0.05)
    await page.evaluate(() => { document.activeElement?.blur?.(); window.__pacerProxy.sync().seek(0) })
    await landed()
    const ahead = stops.filter((m) => m[1] > 0.05)
    expect(ahead.length >= 3, `${ahead.length} marks to walk: the case tests too little`)
    for (const m of ahead) await press('.', m)
    await press('.', null)
    for (const m of stops.slice(0, -1).reverse()) await press(',', m)
    if (stops[0][1] < 0.05) await press(',', null)
    // a compare: the lap with a hole well inside it is A
    const laps = await page.evaluate(() => window.__pacerRuler.laps.map((l) => [Number(/^Lap (\d+)/.exec(l[3])[1]), l[0] / 1000, l[1] / 1000]))
    const inside = laps.map((l) => [l, st.list.find((m) => m[1] > l[1] + 1 && m[1] < l[2] - 1)]).find(([, m]) => m)
    expect(!!inside, 'no lap with a mark inside it')
    const [[a, a0, a1], mark] = inside, away = laps.find(([, x, y]) => st.list.some((m) => m[1] > a1 + 0.1 && m[1] > x && m[1] < y))
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => ({ n: Number(tr.querySelector('td').firstChild.textContent), valid: !tr.classList.contains('invalid') })))
    const row = (n) => `${LAPS}:nth-child(${rows.findIndex((r) => r.n === n) + 1})`
    const b = rows.find((r) => r.valid && r.n !== a && r.n !== away?.[0]).n
    await page.click(`${row(a)} td:nth-child(2)`)
    await page.click(`${row(b)} button.vs`)
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 15000 })
    await page.evaluate((t) => { window.__pacerProxy.sync().pause(); window.__pacerProxy.sync().seek(t) }, a0 + 0.01)
    await landed()
    const cmp = await read()
    judge(cmp, 'in the compare')
    expect(cmp.runs.length === st.list.filter((m) => m[2] >= a0 && m[1] <= a1).length && cmp.runs.length < st.runs.length, `the compare's band: ${JSON.stringify(cmp.runs)}`)
    const comparing = () => page.evaluate(() => document.querySelectorAll('.slot-video video').length > 1)
    const next = st.list.find((m) => m[1] > a0 + 0.1)
    await press('.', next)
    expect(await comparing() === (next[1] < a1), `a jump inside lap ${a} and the compare: ${await comparing()}`)
    const said = []
    for (const m of st.list.filter((m) => m[1] > next[1] + 0.05)) {
      const was = await comparing(), g = await press('.', m)
      if (was && m[1] >= a1) {
        said.push(g.said)
        await page.waitForFunction(() => document.querySelectorAll('.slot-video video').length === 1, null, { timeout: 5000 })
        const home = laps.find(([, x, y]) => x <= m[1] && m[1] < y)?.[0] ?? a
        expect(await selected(page) === String(home), `the compare ended on lap ${await selected(page)}, the mark is in lap ${home}`)
        await page.waitForTimeout(300)
        const g2 = await now()
        expect(Math.abs(g2.t - m[1]) <= g2.f + 1e-3, `after the compare the picture went to ${g2.t.toFixed(3)} s, the mark is at ${m[1].toFixed(3)} s`)
      } else expect(await comparing() === was, 'the compare ended on a jump inside lap A')
    }
    expect(said.length === 1 && said[0].startsWith('compare ended; '), `leaving the compare says ${JSON.stringify(said)}`)
    // the three widths, in both fonts, with the line showing
    const spans = []
    for (const width of [360, 768, 1280]) {
      const w0 = (await read()).span
      await page.setViewportSize({ width, height: 800 })
      await page.waitForFunction((w) => document.querySelector('.slot-video .seek').clientWidth !== w && window.__pacerMarks.cv.width === Math.round(document.querySelector('.slot-video .seek').clientWidth * devicePixelRatio), w0, { timeout: 5000 })
      await page.keyboard.press(',')
      await landed()
      st = await read()
      judge(st, `${width} px viewport`)
      await fits(page, `the marks band at ${width} px`)
      const pill = await page.evaluate(() => { const r = document.querySelector('[data-mark-status]').getBoundingClientRect(), p = document.querySelector('.slot-video .player').getBoundingClientRect(), b = document.querySelector('.slot-video .player-row').getBoundingClientRect(); return r.left >= p.left && r.right <= p.right && r.bottom <= b.top && r.top >= p.top })
      expect(pill, `${width} px: the jump's line leaves the picture`)
      spans.push(st.span)
    }
    // no work per frame: a second of play draws nothing
    const draws = await page.evaluate(async () => {
      const S = window.__pacerProxy.sync(), d = window.__pacerMarks.draws, t = S.currentT
      S.play()
      while (S.currentT < t + 1) await new Promise((r) => setTimeout(r, 50))
      S.pause()
      return window.__pacerMarks.draws - d
    })
    expect(draws === 0, `${draws} draws while playing`)
    expect(!page.errors.length && !(await page.evaluate(() => window.__csp)).length, page.errors.join(' | ') || 'a CSP violation')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${st.list.length} marks (${drops.length} dropouts), ${st.short} runs too short; every column on the model at ${spans.join('/')} px and over lap ${a}; the player unmoved; ` +
      `hover "${tip.split('\n')[0]}"; ${n} jumps, each within ${worst.toFixed(2)} of a frame; the compare kept at ${mark[1].toFixed(1)} s and ended with "${said[0].slice(0, 40)}…"; 0 draws while playing; 0 foreign requests`
    } finally {
      await page.context().close()
    }
  },

  // WEB-113: a Quickest passes row plays its pass: the chart framed on the corner, the map on the pass,
  // the ring, the line; Loop goes back within a frame of the pass's end, Slow is 0.25× by the clock and
  // gives the speed back; what ends the zoom and what the next pass keeps; the speed keys, M, L with
  // nothing to loop, and the N walk. The figures themselves are check.mjs's (fixtures/pass.json).
  async 'play-pass'() {
    const page = await newPage(site.url, { serviceWorkers: 'block' }), out = foreign(page)
    try {
      let release
      const held = new Promise((r) => (release = r))
      await page.route(/\/pass-.*\.js/, async (r) => { await held; await r.continue() })
      // a wait that times out says which, and what the page was doing
      const until = async (what, f, arg, timeout = 10000) => {
        try { await page.waitForFunction(f, arg, { timeout: timeout * Math.max(1, throttle / 2) }) } catch (e) { throw new Error(`${what}: ${e.message.split('\n')[0]} ${JSON.stringify({ ...(await look()), corners: 0 })}`) }
      }
      const unzoomed = (what) => until(what, () => !document.querySelector('.slot-chart canvas').__view.win)
      expect((await open(page, slow())) === 'laps', 'no laps')
      await page.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined && window.__pacerMarks && window.__pacerRuler?.last, null, { timeout: 30000 })
      const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return S && !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
      await landed()
      const boxes = () => page.evaluate(() => ['.player-row', '.seek', '.player-clock', '.player-pic', '.slot-map canvas', '.slot-chart canvas'].map((q) => {
        const r = document.querySelector(q.startsWith('.slot') ? q : `.slot-video ${q}`).getBoundingClientRect(); return [q, r.x, r.y, r.width, r.height] }))
      const before = await boxes()
      release()
      await page.waitForSelector('.slot-video .pass select', { timeout: 15000 })
      expect(JSON.stringify(before) === JSON.stringify(await boxes()), 'the controls moved the player')
      // everything the page says about the pass, with the framing the corner asks for beside it
      const look = () => page.evaluate(() => {
        const S = window.__pacerProxy.sync(), s = S.session, c = document.querySelector('.slot-chart canvas').__view, m = document.querySelector('.slot-map canvas').__map
        const on = (l) => { const b = [...document.querySelectorAll('.pass-ctl button')].find((x) => x.textContent === l); return b.hidden ? null : b.getAttribute('aria-pressed') === 'true' }
        const n = Number(document.querySelector('section.laps tr.sel td').firstChild.textContent), l = s.laps.find((x) => x.n === n)
        const bar = document.querySelector('.map-scale')
        return { n, t: S.currentT, playing: S.playing, stop: S.stopAtT, rate: document.querySelector('.slot-video video').playbackRate, shown: document.querySelector('.pass-ctl select').value, muted: S.muted,
          win: c.win, len: s.dist[l.endIdx] - s.dist[l.startIdx], corners: s.corners, k: m.k, bar: bar && [bar.getBoundingClientRect().width, bar.dataset.m],
          ring: document.querySelector('.corner-ring')?.dataset.corner ?? null, loop: on('Loop'), slow: on('Slow'), said: document.querySelector('.pass-say').textContent }
      })
      const whole = (st, what) => expect(st.win === null && !st.bar && st.k === k0 && !st.said, `${what}: still zoomed ${JSON.stringify([st.win, st.bar, st.k / k0, st.said])}`)
      const k0 = (await look()).k
      await page.keyboard.press('l')
      let st = await look()
      expect(/^Loop needs a pass playing/.test(st.said) && st.loop === null && st.slow === null, `L with no pass: ${JSON.stringify([st.said, st.loop])}`)
      await page.click('details.stats > summary')
      await page.click('#stats-tab-corners')
      const rows = await page.$$eval('table.stats-quickest tbody tr', (trs) => trs.map((r) => [...r.cells].map((c) => c.textContent.trim())))
      const i = rows.findIndex((r) => /more lap/.test(r[3]))
      expect(i >= 0, `no row with a level lap: ${JSON.stringify(rows)}`)
      const row = `table.stats-quickest tbody tr:nth-child(${i + 1}) th button`, name = `C${i + 1}`
      const press = async (what) => {
        await page.click(row)
        await until(what, () => window.__pacerProxy.sync().playing && document.querySelector('.slot-chart canvas').__view.win && document.querySelector('.map-scale'))
        await landed()
        await page.waitForTimeout(60)
        const q = await look(), c = q.corners.list[i], f = q.len / q.corners.refDistM, w = (c.endDist - c.startDist) * f
        const want = [c.startDist * f - w, c.endDist * f + w]
        expect(Math.max(...want.map((v, j) => Math.abs(v - q.win[j]))) < 0.01, `${what}: the chart shows ${q.win}, ${name} is ${want}`)
        expect(q.k > 1.5 * k0 && Math.abs(q.bar[0] - parseFloat(q.bar[1]) * q.k) < 0.6 && q.bar[0] <= 96.5, `${what}: the map ${(q.k / k0).toFixed(2)}× in, its bar ${q.bar}`)
        expect(q.ring === name && q.said.startsWith(`Playing lap ${q.n} (`) && q.said.includes(`through ${name}`) && q.said.endsWith('Esc: whole lap'), `${what}: ring ${q.ring}, "${q.said}"`)
        return q
      }
      st = await press('the first click')
      expect(String(st.n) === rows[i][2] && Number.isFinite(st.stop), `lap ${st.n}, the row says ${rows[i][2]}; it stops at ${st.stop}`)
      const first = st, end = st.stop
      // the canvas really is the framed one: the lap's own ink left of the corner is the framed curve's
      const label = await page.evaluate(() => document.querySelector('.slot-chart canvas').dataset.cornerLabels.split(' ').length)
      expect(label < st.corners.list.length, `${label} corner labels on the framed chart, of ${st.corners.list.length}`)
      // Loop, at 2×: three times round
      await page.keyboard.press(']')
      await page.keyboard.press('l')
      const start = await page.evaluate(async (end) => {
        const S = window.__pacerProxy.sync(), ts = []
        const off = S.onFrame((_i, t) => ts.push(t))
        const t0 = performance.now()
        while (ts.filter((t, k) => k && t < ts[k - 1] - 1).length < 3 && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 50))
        off()
        return { ts, dt: S.frameDt, playing: S.playing, end }
      }, end)
      const wraps = start.ts.flatMap((t, k) => (k && t < start.ts[k - 1] - 1 ? [[start.ts[k - 1], t]] : []))
      expect(wraps.length === 3 && start.playing, `${wraps.length} times round, playing ${start.playing}`)
      const enter = Math.min(...wraps.map((w) => w[1]))
      st = await look()
      // dropped frames are the machine's, not the loop's: at 2× a picture is up to two frames on
      const over = wraps.map((w) => (w[0] - end) / start.dt), back = wraps.map((w) => w[1] - first.t)
      const late = await page.evaluate(() => { const q = window.__pacerProxy.sync().quality(); return q.dropped / Math.max(q.total, 1) })
      expect(over.every((v) => v > -0.01 && v < (throttle > 1 || late > 0.02 ? 12 : 3)), `the pictures at the end are ${over.map((v) => v.toFixed(2))} frames past it`)
      expect(back.every((v) => Math.abs(v) < 0.2), `it goes back to ${wraps.map((w) => w[1].toFixed(3))}, the pass was entered at about ${first.t.toFixed(3)}`)
      expect(st.loop === true && st.rate === 2 && st.shown === '2' && st.win && st.said, `looping: ${JSON.stringify([st.loop, st.rate, st.win, st.said])}`)
      // Slow: a quarter of real time by the clock, and the 2× back
      await page.click('.pass-ctl button:nth-child(3)')
      const pace = await page.evaluate(async () => {
        const S = window.__pacerProxy.sync()
        await new Promise((r) => setTimeout(r, 400))
        let a = null, b = null
        const off = S.onFrame((_i, t) => { const at = performance.now(); if (a && t < b[1]) a = null; if (!a) a = [at, t]; b = [at, t] })
        const t0 = performance.now()
        while (performance.now() - t0 < 6000 && !(a && b[0] - a[0] > 2500)) await new Promise((r) => setTimeout(r, 50))
        off()
        return (1000 * (b[1] - a[1])) / (b[0] - a[0])
      })
      st = await look()
      expect(Math.abs(pace - 0.25) < 0.02 && st.slow && st.loop && st.shown === '0.25', `Slow runs at ${pace.toFixed(3)}×: ${JSON.stringify([st.slow, st.loop, st.shown])}`)
      // both stay on for the next pass, the row's next level lap
      const next = await press('the second click')
      expect(next.n !== first.n && next.loop && next.slow && next.rate === 0.25 && next.stop === Infinity, `the next pass: ${JSON.stringify([next.n, next.loop, next.slow, next.rate, next.stop])}`)
      await page.click('.pass-ctl button:nth-child(3)')
      st = await look()
      expect(st.rate === 2 && !st.slow && st.loop, `Slow off: ${st.rate}×`)
      // ▶ on a paused loop goes on looping
      await page.evaluate(() => { document.activeElement?.blur?.(); const S = window.__pacerProxy.sync(); S.pause(); S.play() })
      st = await look()
      expect(st.loop && st.win, 'a pause and a play ended the loop')
      // a speed picked while Slow is on is the driver's: nothing is given back
      await page.click('.pass-ctl button:nth-child(3)')
      await page.keyboard.press(']')
      st = await look()
      expect(st.rate === 0.5 && !st.slow, `] while Slow: ${st.rate}×, Slow ${st.slow}`)
      await page.keyboard.press('Escape')
      st = await look()
      whole(st, 'Esc')
      expect(st.loop === null && st.rate === 0.5, `Esc: loop ${st.loop}, ${st.rate}×`)
      for (const [key, rate] of [['[', 0.25], ['[', 0.25], [']', 0.5], [']', 1], [']', 2], [']', 2]]) {
        await page.keyboard.press(key)
        st = await look()
        expect(st.rate === rate && st.shown === String(rate), `${key} → ${st.rate}×, shown ${st.shown}`)
      }
      await page.keyboard.press('m')
      expect((await look()).muted === !st.muted, 'M did nothing')
      await page.keyboard.press('m')
      // the pass out: paused at its end, the zoom kept; ▶ past it ends the zoom
      const stops = async (what) => {
        const e = (await look()).stop
        await until(what, (e) => { const S = window.__pacerProxy.sync(); return !S.playing && S.currentT >= e }, e, 30000)
        await page.waitForTimeout(150)
        const q = await look()
        expect(q.win && q.said && q.t - e < 0.25, `${what}: at ${q.t.toFixed(3)} s (its end ${e.toFixed(3)}), zoomed ${!!q.win}`)
        return q
      }
      await press('without Loop')
      await stops('the end')
      await page.evaluate(() => document.activeElement?.blur?.())
      await page.keyboard.press('Space')
      await unzoomed('▶ past the end')
      st = await look()
      whole(st, '▶ past the end')
      expect(st.playing && st.loop === null, 'playing on, no pass')
      // Loop from the end: from the start again
      await press('again')
      st = await stops('the end again')
      await page.click('.pass-ctl button:nth-child(2)')
      await until('Loop from the end', (t) => window.__pacerProxy.sync().playing && Math.abs(window.__pacerProxy.sync().currentT - t) < 2.5, st.t - (end - enter))
      await page.click('.pass-ctl button:nth-child(3)')
      expect((await look()).rate === 0.25, 'Slow did not come on')
      // a seek away, a lap picked, a comparison: each puts the whole lap back and ends the loop
      await page.evaluate(() => window.__pacerProxy.sync().seek(20))
      await unzoomed('a seek away')
      whole(st = await look(), 'a seek away')
      expect(st.loop === null && st.slow === null && st.rate === 2, `a seek: loop ${st.loop}, Slow ${st.slow}, ${st.rate}× (2× before Slow)`)
      const other = (st.n % 16) + 1
      await press('before a lap pick')
      await page.click(`${LAPS}:nth-child(${other}) td:nth-child(2)`)
      await landed()
      whole(st = await look(), 'a lap pick')
      expect(st.n === other && st.ring === null, `lap ${st.n}, ring ${st.ring}`)
      await press('before a comparison')
      await page.click(`${LAPS}:nth-child(${other}) button.vs`)
      await page.waitForSelector('.vs-chip', { timeout: 5000 })
      whole(await look(), 'a comparison')
      const left = await press('from a comparison')
      expect(!(await page.$('.vs-chip')), 'the pass did not leave the comparison')
      await page.click('.pass-ctl button:nth-child(1)')
      whole(await look(), 'Whole lap')
      // N: a slower lap's losses, worst first, then the whole lap
      await page.click(`${LAPS}:nth-child(3) td:nth-child(2)`)
      await landed()
      await page.evaluate(() => window.__pacerProxy.sync().pause())
      const walk = []
      for (let k = 0; k < 9; k++) {
        await page.keyboard.press('n')
        await landed()
        const q = await look()
        if (!q.win) break
        const m = /^Δ loss (\d) of (\d) · lap 3 · \+(\d\.\d{3}) s · N: (next|whole lap)$/.exec(q.said)
        expect(m && Number(m[1]) === k + 1 && (m[4] === 'whole lap') === (m[1] === m[2]), `N ${k + 1}: "${q.said}"`)
        const at = await page.evaluate(() => { const s = window.__pacerProxy.sync().session, i = window.__pacerMarkerIdx(), l = s.laps.find((x) => x.n === 3); return s.dist[i] - s.dist[l.startIdx] })
        const w = (q.win[1] - q.win[0]) / 3
        expect(Math.abs(at - q.win[0] - w) < 4, `N ${k + 1}: the marker at ${at.toFixed(1)} m, the loss begins at ${(q.win[0] + w).toFixed(1)} m`)
        walk.push(Number(m[3]))
      }
      expect(walk.length >= 2 && walk.every((v, k) => !k || v <= walk[k - 1]), `the walk: ${walk}`)
      whole(await look(), 'after the last loss')
      // the three widths in both fonts, the longest line showing
      for (const width of [360, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        await page.evaluate((q) => document.querySelector(q).click(), row)
        await until(`a pass at ${width} px`, () => document.querySelector('.pass-say').textContent && document.querySelector('.map-scale'))
        await fits(page, `a pass at ${width} px`)
        const bad = await page.evaluate(() => {
          const r = (q) => document.querySelector(q).getBoundingClientRect(), p = r('.slot-video .player'), foot = r('.slot-video .player-row')
          return ['.pass-say', '.pass-ctl'].filter((q) => { const b = r(q); return b.left < p.left || b.right > p.right || b.bottom > foot.top || b.top < p.top }).concat(
            [...document.querySelectorAll('.pass-ctl > *')].filter((e) => !e.hidden && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => e.tagName))
        })
        expect(!bad.length, `${width} px: outside the picture, or too small: ${bad}`)
      }
      expect(!page.errors.length && !(await page.evaluate(() => window.__csp)).length, page.errors.join(' | ') || 'a CSP violation')
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `${name}: laps ${first.n} and ${next.n} framed ${first.win.map((v) => v.toFixed(0)).join('–')} m, the map ${(first.k / k0).toFixed(1)}× in; Loop came back ${over.map((v) => v.toFixed(2)).join(', ')} frames past the end; ` +
        `Slow ran at ${pace.toFixed(3)}× and gave 2× back; Esc, ▶ past the end, a seek, a lap pick and a comparison each put the whole lap back (left for lap ${left.n}); N: ${walk.join(', ')} s; 0 foreign requests`
    } finally {
      await page.context().close()
    }
  },

  // WEB-155. Two laps compared AT ONE PASS: a corner's typical pass beside the best lap's (Where the time is ▸ Compare), and
  // the pass being studied beside the typical one. Which laps, the refusals, the words and the readout through the clip are
  // check.mjs's (typical.json, the real desktop code); here, that the two videos do it: each at its own entry, each stopped
  // at its own clip's end, the gap held there, one transport and one loop for both, and every way out.
  async 'compare-at-pass'(page) {
    const out = foreign(page)
    expect((await open(page, slow())) === 'laps', 'no laps')
    await page.waitForSelector('.slot-video .pass select', { timeout: 30000 })
    await page.click('details.where > summary')
    await page.waitForSelector('.where-cmp', { timeout: 15000 })
    const look = () => page.evaluate(() => {
      const A = window.__pacerProxy.sync(), C = window.__pacerCompare, s = A.session, badge = (k) => document.querySelector(`[data-badge=${k}]`)
      const near = (t) => { let b = 0; for (let i = 0; i < s.mediaT.length; i++) if (Math.abs(s.mediaT[i] - t) < Math.abs(s.mediaT[b] - t)) b = i; return b }
      const at = (t) => { const i = near(t); return [s.x[i], s.y[i]] }
      const ctl = (n) => { const b = document.querySelector(`.pass-ctl button[aria-label="${n}"]`); return b.hidden ? null : b.getAttribute('aria-pressed') ?? b.getAttribute('aria-disabled') }
      const a = C && at(A.currentT), b = C && at(C.bT()), v = document.querySelectorAll('.slot-video video')
      return { a: A.currentT, b: C?.bT(), pa: A.playing, pb: C?.bPlaying(), pair: C && [C.aN, C.bN], apart: C && Math.hypot(a[0] - b[0], a[1] - b[1]), dt: A.frameDt, rates: [...v].map((x) => x.playbackRate),
        A: badge('a') && [badge('a').textContent, badge('a').className], B: badge('b') && [badge('b').textContent, badge('b').className],
        cap: document.querySelector('.cmp-cap')?.textContent, say: document.querySelector('.pass-say').textContent, win: document.querySelector('.slot-chart canvas').__view.win, scale: !!document.querySelector('.map-scale'),
        ring: document.querySelector('.corner-ring')?.dataset.corner, loop: ctl('Loop this pass'), slow: ctl('Slow motion for this pass, 0.25×'), vs: ctl('Compare with my typical pass'), sel: Number(document.querySelector('section.laps tr.sel td').firstChild.textContent) }
    })
    const till = (what, f, arg, ms = 15000) => page.waitForFunction(f, arg, { timeout: ms * Math.max(1, throttle / 2) }).catch(async () => expect(false, `${what}: ${JSON.stringify(await look())}`))
    const stopped = (what) => till(what, () => { const A = window.__pacerProxy.sync(), C = window.__pacerCompare; return C && !A.playing && !A.firstFrameAim && !C.bPlaying() && !(C.sync?.firstFrameAim) }).then(() => page.waitForTimeout(350)).then(look)
    const neutral = (b, re, what) => expect(re.test(b[0]) && b[1] === 'cmp-badge', `${what}: ${b}`)
    /** Everything both videos show from now on. */
    const film = () => page.evaluate(() => { const f = (window.__film = { a: [], b: [] }); clearInterval(window.__filming); window.__filming = setInterval(() => { const A = window.__pacerProxy.sync(), C = window.__pacerCompare; if (C) { f.a.push(A.currentT); f.b.push(C.bT()) } }, 8) })
    const seen = () => page.evaluate(() => window.__film)
    const row = await page.$$eval('.where-rows li', (li) => li.map((x) => [x.querySelector('.where-c').textContent, x.querySelector('.where-lost').textContent, x.querySelector('.where-cmp').getAttribute('aria-disabled')]))
    const k = row.findIndex((r) => r[2] === 'false'), cmp = `.where-rows li:nth-child(${k + 1}) .where-cmp`
    expect(k >= 0 && row.some((r) => r[2] === 'true'), `the rows: ${JSON.stringify(row)}`)
    let st, own
    await step('a coaching row: both at their own entry', async () => {
      await page.click(cmp)
      await page.waitForSelector('[data-compare-pane]', { timeout: 15000 })
      st = await stopped('it did not stop at the entry')
      const m = /^lap (\d+) \((\d\.\d\d)\) vs best lap (\d+) \((\d\.\d\d)\) · (C\d)$/.exec(st.cap)
      expect(m && m[5] === row[k][0] && st.sel === Number(m[1]) && String(st.pair) === `${m[1]},${m[3]}` && st.say.startsWith(`${m[5]} · lap ${m[1]} ${m[2]} s vs lap ${m[3]} ${m[4]} s (best lap) as timed — `) &&
        st.say.includes(`through ${m[5]}: ${row[k][1]}`) && st.say.endsWith('C or Esc: back to one video'), `the words: "${st.cap}", "${st.say}"`)
      expect(st.ring === m[5] && st.win && !st.scale && st.loop === 'false' && st.slow === 'false' && st.vs === null, `the page: ${JSON.stringify(st)}`)
      for (const b of [st.A, st.B]) neutral(b, /^Δ ([+−]0\.01|0\.00) s$/, 'at the entry')
      expect(st.apart < 4, `the karts are ${st.apart} m apart at the entry`)
      own = { ea: st.a, eb: st.b, pa: Number(m[2]), pb: Number(m[4]), c: m[5], a: Number(m[1]), b: Number(m[3]) }
    })
    const gap = (own.pa - own.pb).toFixed(2), held = [new RegExp(`^Δ ${gap < 0 ? '−' : '\\+'}${Math.abs(gap).toFixed(2)} s$`), new RegExp(`^Δ ${gap < 0 ? '\\+' : '−'}${Math.abs(gap).toFixed(2)} s$`)]
    await step('Space: each stops at its own end, the gap held', async () => {
      await film()
      await page.keyboard.press('Space')
      await till('it does not play', () => window.__pacerProxy.sync().playing && window.__pacerCompare.bPlaying())
      st = await stopped('it did not stop')
      const f = await seen(), late = throttle > 1 ? 0.5 : 0.12
      for (const [n, top, want] of [['A', Math.max(...f.a), own.ea + own.pa + 1], ['B', Math.max(...f.b), own.eb + own.pb + 1]]) expect(top > want - 0.08 && top < want + late, `pane ${n} ran to ${top.toFixed(3)}, its clip ends at ${want.toFixed(3)}`)
      neutral(st.A, held[0], 'held in A')
      neutral(st.B, held[1], 'held in B')
    })
    await step('Space again: the pass from both lead-ins, paused in it at one place', async () => {
      await film()
      await page.click('.slot-video .player:not(.cmp-pane) .player-btn') // ▶ is the pair's too
      await till('no replay', (e) => window.__pacerProxy.sync().playing && window.__pacerCompare.bPlaying() && window.__pacerProxy.sync().currentT < e, own.ea)
      expect((await look()).A[0] === 'Δ —', `in the lead-in: ${(await look()).A}`)
      await till('it does not reach the corner', (t) => window.__pacerProxy.sync().currentT > t, own.ea + 1.5)
      await page.click('[data-compare-pane] video')
      st = await stopped('it did not pause')
      expect(st.a < own.ea + own.pa && st.apart < 3 && st.cap.includes(own.c), `paused ${st.apart.toFixed(1)} m apart at ${st.a}: "${st.cap}"`)
    })
    await step('Loop and Slow: both, together', async () => {
      await film()
      await page.keyboard.press('l')
      await till('no loop', () => { const { a, b } = window.__film; return [a, b].every((v) => v.filter((t, i) => i && t < v[i - 1] - 2).length >= 2) }, null, 40000)
      st = await look()
      expect(st.loop === 'true', 'Loop is not on')
      const f = await seen(), from = (v) => v.flatMap((t, i) => (i && t < v[i - 1] - 2 ? [i] : [])), [ia, ib] = [from(f.a), from(f.b)]
      // the two set off together: a moment after each start, each is as far into its own clip
      for (let i = 0; i < 2; i++) {
        const j = Math.max(ia[i], ib[i]) + 25
        if (j < f.a.length) expect(Math.abs((f.a[j] - own.ea) - (f.b[j] - own.eb)) < (throttle > 1 ? 0.6 : 0.2), `round ${i + 1}: A ${(f.a[j] - own.ea).toFixed(3)}, B ${(f.b[j] - own.eb).toFixed(3)} from the entry`)
      }
      await page.click('.pass-ctl button:nth-child(3)')
      await till('not slow', () => [...document.querySelectorAll('.slot-video video')].every((v) => v.playbackRate === 0.25))
    })
    await step('Esc: the loop, then the comparison', async () => {
      await page.keyboard.press('Escape')
      st = await look()
      expect(st.loop === 'false' && st.pair && st.cap.includes(own.c), `the first Esc: ${JSON.stringify(st)}`)
      await page.keyboard.press('Escape')
      await till('the comparison stayed', () => !document.querySelector('[data-compare-pane]') && !document.querySelector('.vs-chip'))
      st = await look()
      expect(st.sel === own.a && !st.win && !st.say && !st.ring && st.loop === null && st.rates[0] === 1, `after Esc: ${JSON.stringify(st)}`)
    })
    const versus = async (lap, c) => {
      await page.evaluate(([lap, c]) => [...document.querySelectorAll('table.stats-bylap tbody tr')].find((r) => r.cells[0].textContent.trim() === String(lap)).cells[c + 1].click(), [lap, c])
      await till('the pass does not play', (t) => document.querySelector('.pass-say').textContent.startsWith(t) && document.querySelector('[aria-label="Compare with my typical pass"]').hasAttribute('aria-disabled'), `Playing lap ${lap} through C${c} `)
      await page.click('[aria-label="Compare with my typical pass"]', { force: true })
    }
    await page.click('details.stats > summary')
    await page.click('#stats-tab-bylap')
    await step('a pass beside the typical one', async () => {
      await versus(1, 3)
      await till('no reason', () => /^Lap 1's pass( \(\d\.\d\d\) is your typical pass| through C3 is within 0\.07 s of your typical pass as timed$)/.test(document.querySelector('.pass-say').textContent))
      expect(!(await look()).pair, 'a level pass is compared')
      await versus(14, 7)
      await till('it does not play from the lead-in', () => window.__pacerCompare && window.__pacerProxy.sync().playing && window.__pacerCompare.bPlaying() && document.querySelector('.map-scale'))
      st = await look()
      const m = /^lap 14 \((\d\.\d\d)\) vs typical lap (\d+) \((\d\.\d\d)\) · C7$/.exec(st.cap)
      expect(m && st.say === `Comparing lap 14 (${m[1]}) with your typical pass, lap ${m[2]} (${m[3]}): ${(m[1] - m[3]).toFixed(2)} s slower through C7 as timed · C or Esc: back to lap 14` && st.ring === 'C7' && st.win && st.A[0] === 'Δ —', `"${st.cap}", "${st.say}", ${st.A}`)
      st = await stopped('it did not stop')
      neutral(st.A, new RegExp(`^Δ \\+${(m[1] - m[3]).toFixed(2)} s$`), 'held')
      expect(st.pair, 'the comparison is gone')
    })
    await step('out of the pass: the laps from the line again', async () => {
      await page.evaluate(() => { const S = window.__pacerProxy.sync(); S.seek(S.session.laps.find((l) => l.n === 14).startMediaT + 12) })
      await till('still at the pass', () => document.querySelector('.cmp-cap')?.textContent.endsWith('reference') && !document.querySelector('.pass-say').textContent && document.querySelector('[aria-label="Loop this pass"]').hidden)
      await page.keyboard.press('l')
      expect((await look()).say.startsWith('Loop needs a corner: a whole-lap compare has no pass to loop.'), `L in a whole-lap compare: "${(await look()).say}"`)
      st = await stopped('it plays')
      expect(st.apart < 4 && /^Δ/.test(st.A[0]), `whole laps: ${st.apart} m apart`)
      await page.keyboard.press('c')
      await till('C did not leave', () => !document.querySelector('[data-compare-pane]'))
    })
    await step('three widths, both fonts', async () => {
      for (const width of [360, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        await page.evaluate((q) => document.querySelector(q).click(), cmp)
        await stopped(`${width} px`)
        await fits(page, `a comparison at a pass at ${width} px`)
        const bad = await page.evaluate((wide) => ['', wide].flatMap((f) => {
          document.documentElement.style.setProperty('--font', f)
          const r = (q) => document.querySelector(q).getBoundingClientRect(), p = r('.slot-video'), foot = r('.slot-video .player-row'), cap = document.querySelector('.cmp-cap')
          const out = ['.pass-say', '.pass-ctl'].filter((q) => { const b = r(q); return b.left < p.left || b.right > p.right || b.bottom > foot.top || b.top < p.top })
            .concat([...document.querySelectorAll('.pass-ctl > *, .where-cmp')].filter((e) => !e.hidden && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => e.className || e.textContent), cap.scrollWidth > cap.clientWidth + 1 ? ['the caption'] : [])
          document.documentElement.style.removeProperty('--font')
          return out.map((x) => `${x}${f ? ' (wide)' : ''}`)
        }), WIDE)
        expect(!bad.length, `${width} px: outside the picture, cut or too small: ${bad}`)
      }
    })
    await step('a lap pick and a moved line leave it', async () => {
      await page.click(`${LAPS}:nth-child(2) td:nth-child(2)`)
      await till('the pick kept it', () => !document.querySelector('[data-compare-pane]') && !document.querySelector('.vs-chip') && window.__pacerProxy.sync().playing)
      await page.evaluate((q) => document.querySelector(q).click(), cmp)
      await stopped('again')
      await page.click('.sector-ctl button:has-text("Add sector")')
      await till('a new sector line kept it', () => !document.querySelector('[data-compare-pane]') && !document.querySelector('.pass-say').textContent)
    })
    expect(!page.errors.length && !(await page.evaluate(() => window.__csp)).length, page.errors.join(' | ') || 'a CSP violation')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${own.c}: lap ${own.a} beside the best, ${own.b}, each at its entry; each stopped at its own end with ${gap} s held; both looped and slowed together; lap 14's C7 beside the typical one; Esc, C, a seek, a lap pick and a moved line each did their part; 0 foreign requests`
  },

  // WEB-150: the desktop's Corners ▸ "Lap N" view, its corner walk, its lap times file and every coaching row
  // (the cells, the sentences and the file themselves: check.mjs against the real desktop code).
  async 'lap-corners'(page) {
    const out = foreign(page), files = slow()
    expect((await open(page, files)) === 'laps', 'no laps')
    await page.waitForSelector('.slot-video .pass select', { timeout: 30000 })
    await page.click('details.stats > summary')
    await page.waitForSelector('[data-report="csv"]', { timeout: 30000 })
    const rowsOf = () => page.$$eval('table.stats-lapcorners tbody tr', (r) => r.map((x) => [...x.cells].map((c) => c.textContent.trim())))
    const say = () => text(page, '.pass-say')
    const said = (re, what) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector('.pass-say').textContent), re.source, { timeout: 10000 })
      .catch(async () => expect(false, `${what}: "${await say()}"`))
    const sel = () => page.evaluate(() => Number(document.querySelector('section.laps tr.sel td').firstChild.textContent))
    await page.click('#stats-tab-lapcorners')
    await page.waitForSelector('table.stats-lapcorners tbody tr')
    const best = await sel(), own = await rowsOf()
    expect(own.length >= 5 && own.every((r) => r.length === 8 && r[2] === '—' && r[4] === '—') && (await text(page, '#stats-cap-lapcorners')).startsWith('Lap '.concat(best, ' is the session best')) ||
      own.every((r) => r[2] === '—') && /^The best lap, \d:\d\d\.\d{3}, is this lap/.test(await text(page, '#stats-cap-lapcorners')), `the best lap's table: ${JSON.stringify(own[0])}, "${await text(page, '#stats-cap-lapcorners')}"`)
    // lap 3 lost its time at C3 (the fixture's own): its Δ is a loss, printed bold and in the loss colour
    await page.click(`${LAPS}:nth-child(3) td:nth-child(2)`)
    await page.waitForFunction(() => document.querySelector('#stats-panel-lapcorners h3')?.textContent === 'LAP 3 · CORNERS')
    const three = await rowsOf(), lost = Math.max(...three.map((r) => parseFloat(r[2].replace('−', '-')))), k = three.findIndex((r) => parseFloat(r[2]) === lost)
    const ink = await page.$eval(`table.stats-lapcorners tbody tr:nth-child(${k + 1}) td:nth-child(3)`, (c) => [getComputedStyle(c).fontWeight, c.style.color])
    expect(lost > 0.2 && ink[0] === '650' && ink[1] === 'var(--slower)', `lap 3's biggest loss: ${lost} s at C${k + 1}, ${ink}`)
    // its row plays its own pass, by keyboard too
    await page.focus(`table.stats-lapcorners tbody tr:nth-child(${k + 1}) button`)
    await page.keyboard.press('Enter')
    await said(new RegExp(`^Playing lap 3 through C${k + 1} \\(${three[k][1].replace(' ★', '').replace('.', '\\.')}\\)`), 'a row')
    // the corner walk: one pass a press, the same lap, to the end and what it says there
    const walk = []
    for (let i = k + 2; i <= three.length; i++) { await page.keyboard.press('Alt+ArrowRight'); await said(new RegExp(`^Playing lap 3 through C${i} `), `⌥→ to C${i}`); walk.push(i) }
    await page.keyboard.press('Alt+ArrowRight')
    await said(/^No later corner to play: this is the last one with a pass on lap 3$/, '⌥→ at the last corner')
    await page.keyboard.press('Alt+ArrowLeft')
    await said(new RegExp(`^Playing lap 3 through C${three.length - 1} `), '⌥← from the last corner')
    // a time of CORNERS BY LAP plays that lap's pass; the lap's own cell only selects it
    await page.click('#stats-tab-bylap')
    const at = await page.$$eval('table.stats-bylap tbody tr', (r) => r.findIndex((x) => x.cells[0].textContent.trim().startsWith('5')))
    await page.click(`table.stats-bylap tbody tr:nth-child(${at + 1}) td:nth-child(4)`)
    await said(/^Playing lap 5 through C2 /, 'a time in the grid')
    expect((await sel()) === 5, `the grid's time selected lap ${await sel()}`)
    // the file: asked for by the desktop's name, one line a lap in km/h, the summary after a blank one
    await page.click('[data-report="csv"]')
    await page.waitForFunction(() => /^exported /.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 15000 })
    const csv = await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()).text())
    const lines = csv.split('\r\n'), blank = lines.indexOf(''), laps = await page.$$eval(`${LAPS}:not(.invalid)`, (r) => r.length)
    expect((await text(page, '[data-report="said"]')) === `exported ${basename(files[0]).replace(/\.[^.]*$/, '')}_laps.csv`, `said "${await text(page, '[data-report="said"]')}"`)
    expect(lines[0].startsWith('lap,time_s,dist_m,entry_kmh,flag,C1_time_s,C1_apex_kmh') && blank === laps + 1 && lines[blank + 1] === 'summary,time_s,over_laps,note', `the file: ${JSON.stringify(lines.slice(0, 2))}, ${blank} lines for ${laps} laps`)
    // every corner under "Where the time is", the ones not ranked with their reason
    await page.click('details.where:not(.stats) > summary')
    const where = await page.$$eval('.where-rows li', (r) => r.map((x) => x.textContent))
    expect(new Set(where.map((w) => /^C\d+/.exec(w)[0])).size === where.length && where.length > 3 && where.some((w) => w.includes('Not ranked: ')), `the coaching rows: ${JSON.stringify(where)}`)
    await page.click('#stats-tab-lapcorners')
    await page.waitForSelector('table.stats-lapcorners')
    await fitsAll(page, (w) => `Lap corners and the coaching rows at ${w} px`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `lap 3 lost ${lost.toFixed(2)} s at C${k + 1}; its row plays it, ⌥→ on to C${walk.join(', C')}, then says so; a grid time plays lap 5; ${laps} laps in the file; ${where.length} coaching rows; 0 foreign requests`
  },

  // WEB-150: playback that runs into the next lap takes the page with it, and moves nothing else; ← → step the video.
  async 'follow-lap'(page) {
    const out = foreign(page)
    expect((await open(page, slow())) === 'laps', 'no laps')
    await page.waitForSelector('.slot-video .pass select', { timeout: 30000 })
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return S && !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
    const look = () => page.evaluate(() => { const S = window.__pacerProxy.sync()
      return { n: Number(document.querySelector('section.laps tr.sel td').firstChild.textContent), t: S.currentT, aim: S.aimT, playing: S.playing, clock: document.querySelector('.player-clock').textContent } })
    const pick = async (n) => { await page.click(`${LAPS}:nth-child(${n}) td:nth-child(2)`); await landed() }
    const near = (n, off) => page.evaluate(([n, off]) => { const S = window.__pacerProxy.sync(), l = S.session.laps.find((x) => x.n === n); S.seek(l.endMediaT + off); return l.endMediaT }, [n, off])
    const reach = (t) => page.waitForFunction((t) => window.__pacerProxy.sync().currentT >= t, t, { timeout: 30000 })
    await pick(4)
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); window.__ts = []; S.onFrame((_i, t) => window.__ts.push(t)) })
    let end = await near(4, -1)
    await landed()
    await page.evaluate(() => { window.__ts.length = 0 })
    await reach(end + 0.5)
    await page.waitForFunction(() => document.querySelector('section.laps tr.sel td').firstChild.textContent.trim() === '5', null, { timeout: 5000 }).catch(() => {})
    let st = await look()
    const ts = await page.evaluate(() => window.__ts)
    expect(st.n === 5 && st.playing && /^0:0[0-9]\./.test(st.clock), `past the line: lap ${st.n}, playing ${st.playing}, the clock ${st.clock}`)
    expect(ts.every((t, i) => !i || t >= ts[i - 1]), 'following the playhead moved the video back')
    // Space pauses where it is: the lap followed into is the one playing
    await page.evaluate(() => document.activeElement?.blur?.())
    await page.keyboard.press('Space')
    const was = (await look()).t
    await page.waitForTimeout(200)
    st = await look()
    expect(!st.playing && Math.abs(st.t - was) < 0.3, `Space after the line: playing ${st.playing}, from ${was} to ${st.t}`)
    // ← → a second, Shift five, from anywhere on the page; a tab keeps its own arrows
    const from = st.aim
    for (const [key, by] of [['ArrowRight', 1], ['Shift+ArrowRight', 6], ['ArrowLeft', 5], ['Shift+ArrowLeft', 0]]) {
      await page.keyboard.press(key)
      const { aim } = await look()
      expect(Math.abs(aim - from - by) < 0.1, `${key}: ${(aim - from).toFixed(2)} s from the start, not ${by}`)
      await landed()
    }
    await page.click('details.stats > summary')
    await page.focus('#stats-tab-corners')
    const still = (await look()).aim
    await page.keyboard.press('ArrowRight')
    expect((await look()).aim === still && (await page.$eval('#stats-tab-corners', (t) => t.getAttribute('aria-selected'))) === 'false', 'the tabs lost their arrow keys to the video')
    // a pick while another lap plays is the pick's
    await pick(8)
    await page.waitForTimeout(400)
    expect((await look()).n === 8, `picked lap 8 while playing: lap ${(await look()).n}`)
    // a comparison keeps its two laps
    await page.click(`${LAPS}:nth-child(4) td:nth-child(2)`)
    await page.click(`${LAPS}:nth-child(6) button.vs`)
    await page.waitForSelector('.vs-chip', { timeout: 5000 })
    end = await near(4, 0.4)
    await landed()
    await page.waitForTimeout(300)
    expect((await look()).n === 4 && (await page.$('.vs-chip')), `a comparison went on to lap ${(await look()).n}`)
    // a corner that ends at the line: its pass runs on into the next lap, and the page stays on the lap being studied
    expect((await open(page, lineCornerLong())) === 'laps', 'no laps with a corner at the line')
    await page.waitForSelector('.slot-video .pass select', { timeout: 30000 })
    await pick(2)
    if (!(await page.$eval('details.stats', (d) => d.open))) await page.click('details.stats > summary')
    await page.click('#stats-tab-lapcorners')
    await page.waitForFunction(() => document.querySelector('#stats-panel-lapcorners h3')?.textContent === 'LAP 2 · CORNERS').catch(async () => expect(false, `Lap corners shows ${await text(page, '#stats-panel-lapcorners')}`))
    await page.evaluate(() => { const S = window.__pacerProxy.sync(); window.__ts = []; S.onFrame((_i, t) => window.__ts.push(t)) })
    await page.click('table.stats-lapcorners tbody tr:last-child button')
    await page.waitForFunction(() => document.querySelector('.pass-say').textContent, null, { timeout: 10000 }).catch(async () => expect(false, `the last corner of lap 2: "${await text(page, '.pass-say')}"`))
    expect(/^Playing lap 2/.test(await text(page, '.pass-say')), `the last corner of lap 2: "${await text(page, '.pass-say')}"`)
    const over = await page.waitForFunction(() => { const S = window.__pacerProxy.sync(), end = S.session.laps.find((l) => l.n === 2).endMediaT
      const past = window.__ts.length ? Math.max(...window.__ts) - end : -9
      return !S.playing && window.__ts.length ? { past } : null }, null, { timeout: 30000 }).then((h) => h.jsonValue())
    expect(over.past > 0.3 && (await look()).n === 2, `the pass that ran ${over.past.toFixed(2)} s past the line left the page on lap ${(await look()).n}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `lap 4 → 5 at the line with the video left alone, Space pauses there; ← → 1 s, Shift 5 s; a pick, a pass ${over.past.toFixed(1)} s over the line and a comparison keep their lap; 0 foreign requests`
  },

  // WEB-155: the video on the whole screen, with the desktop's readout and g dial over it (their texts: check.mjs).
  async 'full-screen'(page) {
    const out = foreign(page)
    expect((await open(page, gp())) === 'laps', 'no laps')
    const ready = async () => { await page.waitForSelector('.fs-btn', { timeout: 30000 }); await page.waitForSelector('.slot-video .pass select', { timeout: 30000 }) }
    await ready()
    await page.waitForFunction(() => window.__pacerProxy.sync().session.g && window.__pacerProxy.sync().session.stats?.idealSegs, null, { timeout: 30000 })
    for (const w of [360, 768, 1280]) await step(`the player bar at ${w}`, async () => {
      await sized(page, w)
      await fits(page, 'the page')
      for (const font of ['', WIDE]) {
        const [clock, btn, row] = await page.evaluate((f) => {
          document.documentElement.style.setProperty('--font', f)
          const out = ['.player-clock', '.fs-btn', '.player-row'].map((q) => { const r = document.querySelector(`.slot-video ${q}`).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] })
          document.documentElement.style.removeProperty('--font')
          return out
        }, font)
        // a tablet's bar is too short for it: on the picture there
        expect((w === 768 ? btn[3] <= row[1] : btn[0] >= clock[2] - 8 && btn[1] >= row[1] && btn[3] <= row[3]) && btn[2] <= row[2] && btn[2] - btn[0] >= 43 && btn[3] - btn[1] >= 43, `the button ${btn} beside the clock ${clock} in the bar ${row}, font ${font}`)
      }
    })
    const look = () => page.evaluate(() => {
      const slot = document.querySelector('.slot-video'), S = window.__pacerProxy.sync(), s = S.session, q = (x) => slot.querySelector(x), t = S.currentT
      const seen = (e) => !!e && !e.hidden && getComputedStyle(e).visibility === 'visible' && e.getClientRects().length > 0
      const near = (a, x) => { let b = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - x) <= Math.abs(a[b] - x)) b = i; return b }
      const i = near(s.mediaT, t), lap = s.laps.find((l) => t >= l.startMediaT && t < l.endMediaT), g = s.g, tel = s.t[0] + (t - s.mediaT[0])
      const lag = g.source === 'accl' ? t + (s.gpsLagS ?? 0) : tel
      return { full: document.fullscreenElement === slot, on: slot.classList.contains('fs'), read: seen(q('.fs-read')), dial: seen(q('.fs-dial')), lines: [...q('.fs-read').children].map((e) => e.textContent),
        g: q('.fs-dial').dataset.g, wantG: `${Math.hypot(g.lat[near(g.t, lag)], g.long[near(g.t, tel)]).toFixed(1)} g`,
        kmh: s.speed[i] * 3.6, n: lap?.n, into: lap && t - lap.startMediaT, playing: S.playing, label: q('.fs-btn').getAttribute('aria-label'), tip: q('.fs-btn').title,
        focus: document.activeElement.className || document.activeElement.tagName, inert: document.querySelector('.slot-map').inert, passOn: !q('.pass-ctl button:nth-child(2)').hidden, say: getComputedStyle(q('.pass-say')).opacity }
    })
    const till = (what, f, arg) => page.waitForFunction(f, arg, { timeout: 10000 }).catch(async () => expect(false, `${what}: ${JSON.stringify(await look())}`))
    const up = () => till('not full', () => document.fullscreenElement?.matches('.slot-video.fs'))
    const down = () => till('still full', () => !document.fullscreenElement && !document.querySelector('.fs') && !document.querySelector('[inert]'))
    const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return S && !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
    const clock = (s) => { const m = /(\d+):(\d+\.\d+)$/.exec(s); return m ? m[1] * 60 + Number(m[2]) : NaN }
    let st
    await step('F, at rest: the best lap whole', async () => {
      await page.focus('.vs')
      await page.keyboard.press('f')
      await up()
      st = await look()
      const gap = await page.evaluate(() => window.__pacerProxy.sync().session.ideal?.gapMs)
      expect(st.read && st.dial && st.inert && st.tip === 'Exit fullscreen video (F, Esc, or double-click the video)', `full: ${JSON.stringify(st)}`)
      expect(gap !== undefined && st.lines[1] === `Δideal ${gap ? '+' : ''}${(gap / 1000 + 1e-9).toFixed(2)} s  whole lap`, `at rest "${st.lines[1]}", the ideal is ${gap} ms away`)
      await page.keyboard.press('f')
      await down()
      await till('the focus is not back', () => document.activeElement.matches('.vs'))
    })
    /** What is on screen now against the session's own columns. */
    const says = async (unit) => {
      st = await look()
      const k = unit === 'mph' ? 0.621371 : 1
      expect(st.lines[0].startsWith(`LAP ${st.n}   0:`) && Math.abs(clock(st.lines[0]) - st.into) < 0.003, `the lap line "${st.lines[0]}", ${st.into} s into lap ${st.n}`)
      expect(/^Δ(ideal|best) ([+−]?\d+\.\d\d) s/.test(st.lines[1]) && st.lines[1].endsWith(`  ${Math.round(st.kmh * k)} ${unit}`), `"${st.lines[1]}" at ${st.kmh * k} ${unit}`)
      expect(st.g === st.wantG, `the dial says ${st.g}, the recording ${st.wantG}`)
    }
    const seek = async (n, off) => { await page.evaluate(([n, off]) => { const S = window.__pacerProxy.sync(); S.seek(S.session.laps.find((l) => l.n === n).startMediaT + off) }, [n, off]); await landed() }
    await step('the button, and what the readout says', async () => {
      await page.click('.fs-btn')
      await up()
      const n = await page.evaluate(() => window.__pacerProxy.sync().session.laps.filter((l) => l.valid)[1].n)
      for (const off of [7.31, 15.02]) { await seek(n, off); await till('the readout did not follow', (n) => document.querySelector('.fs-read').textContent.startsWith(`LAP ${n}`) && !/whole lap/.test(document.querySelector('.fs-read').textContent), n); await says('km/h') }
      expect(await page.$eval('.fs-dial', inksOf) > 6, 'the dial is blank')
    })
    await step('Space plays and it runs along; I and G take them off', async () => {
      const was = st.lines[0]
      await page.keyboard.press('Space')
      await till('the readout stands still', (was) => document.querySelector('.fs-read').firstChild.textContent !== was && window.__pacerProxy.sync().playing, was)
      await page.keyboard.press('Space')
      await till('it plays on', () => !window.__pacerProxy.sync().playing)
      await page.keyboard.press('i')
      await page.keyboard.press('g')
      await till('I and G', () => ['.fs-read', '.fs-dial'].every((q) => document.querySelector(q).hidden))
      await page.keyboard.press('i')
      await page.keyboard.press('g')
      await till('I and G again', () => ['.fs-read', '.fs-dial'].every((q) => !document.querySelector(q).hidden))
    })
    await step('a seek: the old picture keeps its own words', async () => {
      const [was, during] = await page.evaluate(async () => {
        const S = window.__pacerProxy.sync(), all = () => `${document.querySelector('.fs-read').textContent} ${document.querySelector('.fs-dial').dataset.g}`
        for (let k = 0; ; k++) {
          const was = all(), during = []
          S.seek(S.currentT + (k % 2 ? -3 : 3))
          dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' })) // any key: it is painted anew before the picture comes
          do { await new Promise(requestAnimationFrame); if (S.firstFrameAim) during.push(all()) } while (S.firstFrameAim)
          if (during.length || k > 9) return [was, during]
        }
      })
      expect(during.length && during.every((x) => x === was), `over the old picture ${JSON.stringify(during)}, it was "${was}"`)
      await landed()
      await till('the readout did not follow', (w) => !w.startsWith(document.querySelector('.fs-read').textContent), was)
      await says('km/h')
    })
    await step('a compare keeps both panes', async () => {
      await page.keyboard.press('c')
      await till('no second pane', () => { const p = document.querySelector('.fs .cmp-pane'), a = document.querySelector('.fs > .player'); if (!p) return false
        const r = p.getBoundingClientRect(), q = a.getBoundingClientRect(); return document.querySelector('.fs-read').hidden && document.querySelector('.fs-dial').hidden && r.right <= innerWidth + 0.5 && Math.abs(r.width - q.width) < 2 && r.width > innerWidth / 3 })
      await page.keyboard.press('c')
      await till('the readout stayed away', () => !document.querySelector('.cmp-pane') && !document.querySelector('.fs-read').hidden)
      await page.keyboard.press('Escape')
      await down()
    })
    await step('Esc: the full screen, then the pass', async () => {
      if (!(await page.$eval('details.stats', (d) => d.open))) await page.click('details.stats > summary')
      await page.click('#stats-tab-corners')
      await page.click('table.stats-quickest tbody tr:nth-child(1) th button')
      await till('no pass', () => !document.querySelector('.pass-ctl button:nth-child(2)').hidden)
      await page.keyboard.press('f')
      await up()
      await page.keyboard.press('l')
      await till('the pass line', () => /^C1 · lap \d+ \(\d+\.\d\d\) · looping$/.test(document.querySelector('.fs-of').textContent))
      expect((await look()).say === '0', 'the pass is named twice')
      await page.keyboard.press('Escape')
      await down()
      st = await look()
      expect(st.passOn && st.label === 'Full screen', `the first Esc took the pass too: ${JSON.stringify(st)}`)
      await page.keyboard.press('Escape')
      await till('the pass stayed', () => document.querySelector('.pass-ctl button:nth-child(2)').hidden)
    })
    await step('a double-click', async () => {
      await page.dblclick('.slot-video video')
      await up()
      await page.dblclick('.slot-video video')
      await down()
      // the browser's own way out
      await page.keyboard.press('f')
      await up()
      await page.evaluate(() => document.exitFullscreen())
      await down()
    })
    await step('F is the full screen, Shift+F the fastest lap, I says what it did', async () => {
      const best = await page.evaluate(() => window.__pacerProxy.sync().session.summary.fastestN)
      await page.click(`${LAPS}:nth-child(${best === 1 ? 2 : 1}) td:nth-child(2)`)
      await landed()
      await page.keyboard.press('Shift+F')
      await till('not the fastest lap', (n) => document.querySelector('section.laps tr.sel td').firstChild.textContent.trim() === String(n), best)
      expect(!(await look()).on, 'Shift+F filled the screen')
      await page.keyboard.press('i')
      expect((await text(page, '.fs-hint')) === 'Live readout off: the video fills the screen (F) with the picture alone', `I: "${await text(page, '.fs-hint')}"`)
      await page.keyboard.press('i')
    })
    await step('mph', async () => {
      await page.evaluate(() => localStorage.setItem('pacer.units', 'mph'))
      expect((await open(page, gp())) === 'laps', 'no laps')
      await ready()
      await page.waitForFunction(() => window.__pacerProxy.sync().session.g, null, { timeout: 30000 })
      await page.keyboard.press('f')
      await up()
      await seek(st.n ?? 2, 9.4)
      await till('no mph', () => / mph$/.test(document.querySelector('.fs-big').textContent))
      await says('mph')
      await page.keyboard.press('Escape')
      await down()
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `F, the button, a double-click and Esc; "${st.lines[0]} / ${st.lines[1]}", ${st.g} on the dial, both the recording's; a pass outlives the full screen by one Esc; compare keeps both panes; the focus goes back; 0 foreign requests`
  },

  // WEB-155: a browser with no full screen for a part of the page (iPhone), or one that says no: the page's window is filled.
  async 'full-screen-fallback'() {
    const said = []
    for (const [how, demo] of [['missing', false], ['refused', false], ['missing', true]]) await step(`${how}${demo ? ', the demo' : ''}`, async () => {
      const page = await newPage(site.url, { ...PHONE, viewport: { width: 844, height: 390 } })
      try {
        const out = foreign(page)
        await page.addInitScript((how) => {
          delete Element.prototype.webkitRequestFullscreen
          if (how === 'missing') delete Element.prototype.requestFullscreen
          else Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('not allowed'))
        }, how)
        if (demo) await page.goto(page.base + '?perf&demo')
        else expect((await open(page, gp())) === 'laps', 'no laps')
        await page.waitForSelector('.fs-btn', { timeout: 30000 })
        await page.locator('.fs-btn').scrollIntoViewIfNeeded()
        await page.tap('.fs-btn')
        for (const [w, h] of [[844, 390], [667, 375], [390, 844], [360, 640]]) {
          await page.setViewportSize({ width: w, height: h })
          const at = `${w}×${h}`
          const bad = () => page.evaluate((demo) => {
            const slot = document.querySelector('.slot-video.fs-page'), box = (q) => { const e = slot.querySelector(q); return e && !e.hidden && getComputedStyle(e).visibility === 'visible' ? e.getBoundingClientRect() : null }
            if (!slot) return 'the page is not filled'
            const r = slot.getBoundingClientRect(), pic = box('.player-pic'), plate = box('.fs-read'), dial = box('.fs-dial')
            if (r.left || r.top || Math.abs(r.width - innerWidth) > 0.5 || Math.abs(r.height - innerHeight) > 0.5) return `the video is ${r.width}×${r.height} at ${r.left},${r.top}`
            for (const [x, y] of [[2, 2], [innerWidth - 2, 2], [2, innerHeight - 2], [innerWidth - 2, innerHeight - 2], [innerWidth / 2, innerHeight / 2]]) if (!slot.contains(document.elementFromPoint(x, y))) return `the page shows through at ${x},${y}`
            if (!plate || (!dial && !demo)) return `the readout ${!!plate}, the dial ${!!dial}`
            for (const o of [plate, dial]) if (o && (o.left < pic.left || o.right > pic.right || o.top < pic.top || o.bottom > pic.bottom)) return `an overlay ${[o.left, o.top, o.right, o.bottom]} past the picture ${[pic.left, pic.top, pic.right, pic.bottom]}`
            if (dial && plate.right > dial.left && plate.bottom > dial.top) return `the readout ${plate.right},${plate.bottom} over the dial ${dial.left},${dial.top}`
            if (!document.querySelector('.slot-map').inert || getComputedStyle(document.documentElement).overflow !== 'hidden') return 'the page behind is still in reach'
            return ''
          }, demo)
          let why = await bad()
          for (let i = 0; why && i < 40; i++) { await page.waitForTimeout(50); why = await bad() }
          expect(!why, `${at}: ${why}`)
          await fits(page, at)
        }
        await page.setViewportSize({ width: 844, height: 390 })
        if (!demo) {
          await page.keyboard.press('c')
          await page.waitForFunction(() => { const p = document.querySelector('.fs .cmp-pane')?.getBoundingClientRect(), a = document.querySelector('.fs > .player').getBoundingClientRect(); return p && Math.abs(p.top - a.top) < 1 && p.left >= a.right && p.right <= innerWidth + 0.5 && p.bottom <= innerHeight + 0.5 }, null, { timeout: 10000 }).catch(() => expect(false, 'the two panes are not side by side'))
          await page.keyboard.press('c')
        }
        await page.tap('.fs-btn')
        await page.waitForFunction(() => !document.querySelector('.fs, .fs-page, [inert]') && getComputedStyle(document.documentElement).overflow !== 'hidden', null, { timeout: 5000 }).catch(() => expect(false, 'the page did not come back'))
        await page.evaluate(() => scrollTo(0, 90))
        const y = await page.evaluate(() => scrollY)
        await page.keyboard.press('f')
        await page.waitForSelector('.fs-page')
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => !document.querySelector('.fs-page'))
        expect(y > 0 && Math.abs(await page.evaluate(() => scrollY) - y) < 2, `the page came back at ${await page.evaluate(() => scrollY)}, not ${y}`)
        expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
        // WebKit's note that the page behind laid itself out twice as the window turned: it does so without the full screen too
        const wrong = page.errors.filter((e) => browserName !== 'webkit' || !/ResizeObserver loop/.test(e))
        expect(!wrong.length, wrong.join(' | '))
        said.push(how)
      } finally { await page.context().close() }
    })
    return `${said.length} ways without a full screen fill the window in landscape and portrait, readout and dial inside the picture and apart; the page comes back where it was; 0 foreign requests`
  },

  // WEB-113: the demo's drawn player takes the same pass: played, looped, slowed.
  async 'play-pass-demo'(page) {
    const out = foreign(page)
    await page.goto(page.base + '?perf&demo')
    await page.waitForSelector('.slot-video .pass select', { timeout: 30000 })
    await page.click('details.stats > summary')
    await page.click('#stats-tab-corners')
    await page.click('table.stats-quickest tbody tr:nth-child(1) th button')
    await page.waitForFunction(() => document.querySelector('.slot-chart canvas').__view.win && document.querySelector('.map-scale') && /^Playing lap/.test(document.querySelector('.pass-say').textContent), null, { timeout: 5000 })
    const said = await text(page, '.pass-say'), watch = (ms) => page.evaluate(async (ms) => {
      const s = document.querySelector('.slot-chart canvas').__view.session, at = []
      const t0 = performance.now()
      while (performance.now() - t0 < ms) { at.push([performance.now(), s.mediaT[window.__pacerMarkerIdx()]]); await new Promise((r) => requestAnimationFrame(r)) }
      return at
    }, ms)
    await page.selectOption('.pass-ctl select', '2')
    await page.click('.pass-ctl button:nth-child(2)')
    const at = await watch(9000), wraps = at.filter(([, t], k) => k && t < at[k - 1][1] - 1).length
    expect(wraps >= 2, `${wraps} times round in 9 s at 2×`)
    await page.keyboard.press('Escape')
    // at once, not waited for: with the loop let go, the clip played out would end the zoom too
    expect(await page.evaluate(() => !document.querySelector('.slot-chart canvas').__view.win && !document.querySelector('.map-scale') && !document.querySelector('.pass-say').textContent), 'Esc left the pass framed')
    await page.selectOption('.pass-ctl select', '0.25')
    const slow = await watch(4000), pace = (1000 * (slow.at(-1)[1] - slow[0][1])) / (slow.at(-1)[0] - slow[0][0])
    expect(Math.abs(pace - 0.25) < 0.05, `0.25× runs at ${pace.toFixed(3)}×`)
    for (const width of [360, 768, 1280]) { await page.setViewportSize({ width, height: 800 }); await fits(page, `the demo's controls at ${width} px`) }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `"${said}"; ${wraps} times round in 9 s at 2×; 0.25× ran at ${pace.toFixed(3)}×; 0 foreign requests`
  },

  async 'csp-header'(page) {
    const res = await page.goto(page.base)
    const csp = res.headers()['content-security-policy'] ?? ''
    expect(/script-src 'self' 'wasm-unsafe-eval' 'sha256-/.test(csp) && /connect-src 'self'/.test(csp), `CSP: ${csp || 'none'}`)
    await page.click('#demo')
    await page.waitForSelector(LAPS, { timeout: 30000 })
    return `${csp.split(';').length} directives; the demo runs under them`
  },

  // WEB-37. Compare's second video pane: a reference picked shows it (a frame, both badges), it
  // plays and pauses with pane A, a pause or a scrub settles it at pane A's place (≤ 1 frame from
  // compare.ts's mapping), the reference lap here lies in the other chapter, a reset removes it,
  // and 50 pick/reset cycles leave one <video> and no live object URL behind.
  async 'compare-video-pane'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    await page.evaluate(() => {
      const live = (window.__liveUrls = new Set())
      const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL)
      URL.createObjectURL = (o) => { const u = c(o); live.add(u); return u }
      URL.revokeObjectURL = (u) => { live.delete(u); r(u) }
    })
    const videos = () => page.$$eval('video', (v) => v.length)
    const urls0 = await page.evaluate(() => window.__liveUrls.size)  // pane A's own were made before the count
    expect((await videos()) === 1 && !(await page.$('[data-compare-pane], .cmp-badge')), 'a second pane before any pick')
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => ({ n: Number(tr.querySelector('td').firstChild.textContent), valid: !tr.classList.contains('invalid') })))
    const ok = rows.filter((r) => r.valid)
    const a = ok[0].n, b = ok.at(-1).n
    const row = (n) => `${LAPS}:nth-child(${rows.findIndex((r) => r.n === n) + 1})`
    const dbg = (f) => page.evaluate(f)
    await page.click(`${row(a)} td:nth-child(2)`)  // plays lap a
    await page.click(`${row(b)} button.vs`)
    // Pane B's first frame, or on a timeout what the page held: its debug object (functions read),
    // and each <video>'s readyState, currentTime, paused, seeking, error and source.
    const paneFrame = (what) => page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 }).catch(async () => {
      throw new Error(`no pane B frame${what}: ${await page.evaluate(() => {
        const d = window.__pacerCompare
        const r = d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'function' ? v() : k === 'chapterStarts' ? undefined : v]))
        return JSON.stringify({ d: r, n: document.querySelectorAll('video').length, panes: document.querySelectorAll('[data-compare-pane]').length,
          src: [...document.querySelectorAll('video')].map((v) => [v.readyState, v.currentTime, v.paused, v.seeking, v.error?.code, v.src.slice(-8)]) })
      })}`)
    })
    await paneFrame('')
    expect((await videos()) === 2, `${await videos()} <video>s with a reference`)
    const BADGE = /^Δ (—|0\.00 s|[+−]\d+\.\d\d s [▲▼])$/
    await page.waitForTimeout(1000)
    const badges = await page.$$eval('.cmp-badge', (e) => e.map((x) => x.textContent))
    expect(badges.length === 2 && badges.every((t) => BADGE.test(t)), `badges ${JSON.stringify(badges)}`)
    // Slaved: playing with A, paused with A.
    const play = await dbg(() => ({ a: !document.querySelectorAll('video')[0].paused, b: window.__pacerCompare.bPlaying() }))
    expect(play.a && play.b, `play: A ${play.a} B ${play.b}`)
    // WEB-49, WebKit: 4 s more of dual play (past the 3 s window) must leave pane B playing the
    // original: WebKit's getVideoPlaybackQuality calls 10-13 % of 1× frames dropped with every
    // frame on screen, which sent the pane to still frames. VideoSync counts from rVFC.
    let dual = ''
    if (browserName === 'webkit') {
      await page.waitForTimeout(4000)
      const d = await dbg(() => ({ still: window.__pacerCompare.still, q: window.__pacerCompare.quality(), b: window.__pacerCompare.bPlaying() }))
      expect(!d.still && d.b, `dual play: pane B went to still frames (${JSON.stringify(d)})`)
      dual = `; 5 s dual play: B ${d.q.dropped}/${d.q.total} dropped, playing`
    }
    const fb0 = await dbg(() => window.__pacerCompare.fallbacks())
    await page.locator('section.laps table').focus()
    await page.keyboard.press('Space')
    await page.waitForFunction(() => window.__pacerCompare.settle?.doneAt > 0 && document.querySelectorAll('video')[1].paused, null, { timeout: 5000 })
    await page.waitForTimeout(300)
    const at = () => dbg(() => {
      const d = window.__pacerCompare, ch = (t) => [...d.chapterStarts].filter((s) => s <= t + 1e-6).length - 1
      return { aErr: d.settle.tA - d.aT(), bErr: d.bT() - d.settle.target, f: d.frameS, chA: ch(d.aT()), chB: ch(d.bT()), bPaused: document.querySelectorAll('video')[1].paused }
    })
    const p = await at()
    expect(p.bPaused && Math.abs(p.aErr) <= p.f && Math.abs(p.bErr) <= p.f, `pause: ${JSON.stringify(p)}`)
    expect(p.chA !== p.chB, `the pair is in one chapter (${p.chA})`)
    // A scrub across the speed chart, paused: B settles where A stops.
    const box = await (await page.$('canvas[aria-label^="Speed against distance"]')).boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.2, y); await page.mouse.down()
    for (let k = 0; k <= 20; k++) { await page.mouse.move(box.x + box.width * (0.2 + 0.03 * k), y); await page.waitForTimeout(16) }
    await page.mouse.up()
    await page.waitForTimeout(1000)
    const s = await at()
    expect(s.bPaused && Math.abs(s.aErr) <= s.f && Math.abs(s.bErr) <= s.f, `scrub: ${JSON.stringify(s)}`)
    // And a fine scrub, a pixel (a frame or two of pane B) at a time: each settle chained behind
    // the last, as a hand creeping to a braking point does.
    await page.mouse.move(box.x + box.width * 0.5, y); await page.mouse.down()
    for (let k = 1; k <= 12; k++) { await page.mouse.move(box.x + box.width * 0.5 + k, y); await page.waitForTimeout(16) }
    await page.mouse.up()
    await page.waitForTimeout(1000)
    const fine = await at()
    expect(fine.bPaused && Math.abs(fine.aErr) <= fine.f && Math.abs(fine.bErr) <= fine.f, `fine scrub: ${JSON.stringify(fine)}`)
    // WEB-49, WebKit: the pause and the scrubs settle through rVFC, each landing's own frame: none
    // read from currentTime after the 250 ms wait. In WebKit that wait meant a frame stamped before
    // its seek (turned away as stale) or a chained paused seek WebKit never painted (B 1-2 frames
    // early on screen). Chrome keeps WEB-46's fallback for a slow runner, so only WebKit is held.
    const fb = (await dbg(() => window.__pacerCompare.fallbacks())) - fb0
    if (browserName === 'webkit') expect(fb === 0, `pause + scrubs: ${fb} landing(s) read from currentTime, not rVFC`)
    // Reset removes it; 50 cycles leave nothing behind.
    await page.click('.vs-chip')
    await page.waitForFunction(() => !document.querySelector('[data-compare-pane], .cmp-badge'), null, { timeout: 5000 })
    expect((await videos()) === 1, 'reset left a second <video>')
    let fallbacks = 0  // picks whose frame rVFC had not reported in time (WEB-46)
    for (let k = 0; k < 50; k++) {
      await page.click(`${row(b)} button.vs`)
      await paneFrame(` (cycle ${k + 1} of 50)`)
      fallbacks += await dbg(() => window.__pacerCompare.fallbacks())
      await page.click('.vs-chip')
      await page.waitForFunction(() => !document.querySelector('[data-compare-pane]'), null, { timeout: 5000 })
    }
    const end = await dbg(() => ({ v: document.querySelectorAll('video').length, u: window.__liveUrls.size }))
    expect(end.v === 1 && end.u <= urls0, `after 50 cycles: ${end.v} <video>, ${end.u} live URLs (was ${urls0})`)
    return `lap ${a} vs ${b} (chapters ${p.chA + 1}/${p.chB + 1}): ${badges.join(' | ')}; pause B ${(p.bErr * 1000).toFixed(1)} ms, `
      + `scrub B ${(s.bErr * 1000).toFixed(1)} ms off its target (frame ${(p.f * 1000).toFixed(1)} ms), fine scrub ${(fine.bErr * 1000).toFixed(1)} ms, ${fb} from currentTime${dual}; 50 cycles: ${end.v} <video>, ${end.u} live URLs, ${fallbacks} landing(s) read from currentTime`
  },

  // WEB-59. The map line's modes (the desktop's "Line:" combo): each draws (the canvas's bucket
  // count and its pixels in the ramp's two end colours), Pedal waits for the late message, the
  // legend follows; a marker move stays one blit; the pick survives a reload and a second open.
  // WEB-60: all seven in the desktop's order; Grip (est) waits for the late message as Pedal does,
  // Elevation draws with its "GPS altitude" legend and the noise tooltip.
  async 'map-line-modes'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.line-ctl select', { timeout: 15000 })
    const labels = await page.$$eval('.line-ctl option', (o) => o.map((x) => x.textContent))
    expect(labels.length === 7 && labels.slice(0, 4).join('|') === 'Line: Off|Line: Speed|Line: Δ to best|Line: Δ rate' &&
      /^Line: Grip \(est\)/.test(labels[4]) && /^Line: Pedal \(est\)/.test(labels[5]) && labels[6] === 'Line: Elevation',
      `modes: ${labels}`)
    expect(await page.$eval('.line-ctl select', (s) => s.value) === 'speed', 'did not open on Speed (the desktop default)')
    // a lap that is not the fastest, so Δ has something to paint
    const rows = await page.$$eval(LAPS, (r) => r.map((tr) => ({ n: Number(tr.firstChild.firstChild.textContent),
      fastest: tr.classList.contains('fastest'), invalid: tr.classList.contains('invalid') })))
    const k = rows.findIndex((r) => !r.fastest && !r.invalid)
    await page.click(`${LAPS}:nth-child(${k + 1}) td:nth-child(2)`)
    await page.waitForFunction(() => !document.querySelector('.line-ctl option[value=brake_throttle]').disabled &&
      !document.querySelector('.line-ctl option[value=grip]').disabled, null, { timeout: 15000 })
    const state = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => {
      const c = document.querySelector('.slot-map canvas')
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      const near = (i, [r, g, b]) => Math.abs(d[i] - r) + Math.abs(d[i + 1] - g) + Math.abs(d[i + 2] - b) < 12
      // theme.rainbow_colors(16), the desktop's ramp (its two ends counted on their own)
      const ramp = ['E8746B', 'E98369', 'EA9266', 'EBA164', 'ECB062', 'EDBF60', 'EECE5D', 'EFDD5B', 'E5E35F', 'D2E168', 'BEDF71',
        'ABDD7B', '97DC84', '84DA8D', '70D897', '5DD6A0'].map((h) => [0, 2, 4].map((j) => parseInt(h.slice(j, j + 2), 16)))
      let red = 0, green = 0, accent = 0, inRamp = 0
      for (let i = 0; i < d.length; i += 4) {
        if (!d[i + 3]) continue
        if (near(i, ramp[0])) red++
        else if (near(i, ramp[15])) green++
        else if (near(i, [0xFF, 0xB2, 0x1E])) accent++
        if (ramp.some((q) => near(i, q))) inRamp++
      }
      ok({ buckets: Number(c.dataset.lineBuckets ?? -1), red, green, accent, inRamp,
        legend: document.querySelector('[data-line-legend]')?.dataset.lineLegend ?? null })
    })))
    const pick = async (m) => {
      await page.selectOption('.line-ctl select', m)
      await page.waitForTimeout(80)
      return state()
    }
    const said = []
    for (const [m, min] of [['speed', 8], ['delta', 4], ['delta_rate', 4], ['grip', 3], ['brake_throttle', 2], ['elevation', 4]]) {
      const s = await pick(m)
      expect(s.buckets >= min && s.inRamp > 200 && s.legend && s.legend.includes('|'), `${m}: ${JSON.stringify(s)}`)
      if (m === 'grip') expect(s.legend === 'committed|unused (est)', `grip legend: ${s.legend}`)
      if (m === 'elevation') {
        const tip = await page.$eval('.line-key', (e) => e.title)
        expect(/^GPS altitude: lowest\|\+\d+ m · noise not measured$/.test(s.legend) && /noise is not measured on this recording/.test(tip),
          `elevation legend: ${s.legend} / ${tip}`)
      }
      said.push(`${m} ${s.buckets} buckets (${s.inRamp} px in the ramp, ${s.red} at its red end, ${s.green} at its green), legend "${s.legend}"`)
    }
    const off = await pick('off')
    expect(off.buckets === 0 && off.accent > 20 && off.inRamp < 50 && off.legend === null, `off: ${JSON.stringify(off)}`)
    // The fastest lap under Δ: the desktop's hint, the plain line.
    await page.selectOption('.line-ctl select', 'delta')
    await page.click(`${LAPS}.fastest td:nth-child(2)`)
    await page.waitForTimeout(80)
    const best = await state()
    expect(best.buckets === 0 && best.legend === 'hint' && /best lap — no delta/.test(await text(page, '.line-key')), `Δ on the best lap: ${JSON.stringify(best)}`)
    // Redraw cost: a marker move (one blit and a dot) and a full rebuild that recomputes the Δ.
    const t = await page.evaluate(() => {
      const v = document.querySelector('.slot-map canvas').__map, lap = v.primary
      const med = (a) => (a.sort((x, y) => x - y), a[a.length >> 1])
      const mm = [], fr = []
      for (let k = 0; k < 300; k++) { const t0 = performance.now(); v.setMarker(lap.startIdx + (k % (lap.endIdx - lap.startIdx))); mm.push(performance.now() - t0) }
      const c = v.colourer
      for (let k = 0; k < 30; k++) { const t0 = performance.now(); v.setColourer((...a) => c(...a)); fr.push(performance.now() - t0) }
      v.setColourer(c)
      return { marker: med(mm), full: med(fr) }
    })
    expect(t.marker < 4 && t.full < 16, `redraws: ${JSON.stringify(t)}`)
    // Remembered: Δ rate picked, the page reloaded, the same files opened again.
    await page.selectOption('.line-ctl select', 'delta_rate')
    await page.waitForTimeout(500)
    await page.reload()
    expect((await open(page, gp())) === 'laps', 'no laps on the second open')
    await page.waitForFunction(() => document.querySelector('.line-ctl select')?.value === 'delta_rate', null, { timeout: 10000 })
      .catch(async () => { throw new Error(`reopened on ${await page.$eval('.line-ctl select', (s) => s.value).catch(() => 'none')}`) })
    return `${said.join('; ')}; off: the plain line, no legend; Δ on the best lap: the hint; ` +
      `marker move ${t.marker.toFixed(3)} ms, full redraw with a Δ recompute ${t.full.toFixed(2)} ms (medians); Δ rate kept across a reload`
  },

  // WEB-59. At 360 px: the control is ≥ 44 px, inside the map, reached by Tab and switched by key.
  async 'map-line-360-keyboard'(page) {
    await page.setViewportSize({ width: 360, height: 740 })
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.line-ctl select', { timeout: 15000 })
    const geo = await page.evaluate(() => {
      const m = document.querySelector('.slot-map').getBoundingClientRect()
      const r = document.querySelector('.line-ctl select').getBoundingClientRect()
      const k = document.querySelector('.line-key')?.getBoundingClientRect()
      return { h: r.height, w: r.width, inside: r.left >= m.left && r.right <= m.right && r.top >= m.top,
        key: k ? k.right <= m.right + 0.5 : false }
    })
    expect(geo.h >= 44 && geo.w >= 44 && geo.inside && geo.key, `control at 360: ${JSON.stringify(geo)}`)
    // The longest entry it can have, one that says why it is off, in a wide font (WEB-136: past the map in CI's fonts).
    const wide = await page.evaluate((f) => {
      const c = document.querySelector('.line-ctl select'), o = new Option('Line: Pedal (est) — after the g-meter')
      c.append(o)
      document.documentElement.style.setProperty('--font', f)
      const r = c.getBoundingClientRect(), m = document.querySelector('.slot-map').getBoundingClientRect()
      document.documentElement.style.removeProperty('--font')
      o.remove()
      return [r.left - m.left, m.right - r.right]
    }, WIDE)
    expect(wide.every((x) => x >= 0), `in a wide font the control leaves ${wide} px beside it on the map`)
    let tabs = 0
    while (tabs++ < 60 && !(await page.evaluate(() => document.activeElement?.matches('.line-ctl select')))) await page.keyboard.press('Tab')
    expect(tabs <= 60, 'Tab never reached the line control')
    // A focused, closed <select> takes the arrow keys (Chrome on Linux and Windows); a platform
    // whose arrow opens the popup is switched by typing the option's first letters instead.
    await page.keyboard.press('ArrowDown')
    let v = await page.$eval('.line-ctl select', (s) => s.value)
    if (v === 'speed') { await page.keyboard.press('Escape'); await page.keyboard.type('Line: Δ t'); await page.keyboard.press('Enter'); v = await page.$eval('.line-ctl select', (s) => s.value) }
    expect(v === 'delta', `the keyboard left the mode on ${v}`)
    // WEB-60: Elevation's full labels do not fit beside the strip at 360 px: the desktop's short
    // pair, the full wording in the tooltip, the legend inside the map.
    await page.selectOption('.line-ctl select', 'elevation')
    await page.waitForTimeout(150)
    const el = await page.evaluate(() => {
      const m = document.querySelector('.slot-map').getBoundingClientRect()
      const k = document.querySelector('.line-key')
      return { text: k?.textContent ?? '', tip: k?.title ?? '', inside: k ? k.getBoundingClientRect().right <= m.right + 0.5 : false }
    })
    expect(/^GPS: lowest\+\d+ m ±\?$/.test(el.text) && /^GPS altitude: lowest → \+\d+ m · noise not measured\n/.test(el.tip) && el.inside,
      `elevation at 360: ${JSON.stringify(el)}`)
    return `${geo.w.toFixed(0)}×${geo.h.toFixed(0)} px inside the map at 360 px, legend inside; Tab ×${tabs} reached it; the keyboard picked Δ to best; ` +
      `Elevation's legend took the short pair ("${el.text}"), the full wording in its tooltip`
  },

  // WEB-59. Compare on and sector lines on: the line keeps its colours, the ghost and lines draw.
  async 'map-line-compare-sectors'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForSelector('.line-ctl select', { timeout: 15000 })
    const rows = await page.$$eval(LAPS, (r) => r.map((tr) => ({ fastest: tr.classList.contains('fastest'), vs: !!tr.querySelector('button.vs') })))
    const others = rows.map((r, i) => ({ ...r, i })).filter((r) => !r.fastest && r.vs)
    expect(others.length >= 2, `laps to compare: ${others.length}`)
    await page.click(`${LAPS}:nth-child(${others[0].i + 1}) td:nth-child(2)`)
    await page.click(`${LAPS}:nth-child(${others[1].i + 1}) button.vs`)
    await page.waitForSelector('.vs-chip', { timeout: 5000 })
    await page.selectOption('.line-ctl select', 'delta')
    await page.waitForTimeout(100)
    const legend = () => page.$eval('[data-line-legend]', (e) => e.dataset.lineLegend).catch(() => null)
    const buckets = () => page.$eval('.slot-map canvas', (c) => Number(c.dataset.lineBuckets ?? -1))
    const vsRef = await legend()
    expect((await buckets()) >= 2 && vsRef?.includes('|'), `Δ in compare: ${await buckets()} buckets, legend ${vsRef}`)
    await page.click('.sector-ctl button:has-text("Add sector")')
    await page.waitForFunction(() => document.querySelector('.slot-map canvas').dataset.sectorLines?.split(' ').length === 1, null, { timeout: 5000 })
    expect((await buckets()) >= 2 && (await legend()) === vsRef, 'the line lost its colours with a sector line')
    await page.click('.vs-chip')   // compare off: Δ against the fastest again
    await page.waitForTimeout(100)
    const vsBest = await legend()
    expect(vsBest?.includes('|') && (await buckets()) >= 2, `after compare: ${vsBest}`)
    return `Δ against the picked lap "${vsRef}" with the ghost and a sector line drawn; against the fastest again "${vsBest}"`
  },

  // WEB-62. A pick inside pane A's chapter switch: a lap click in the other chapter loads that
  // chapter's file, and between its loadedmetadata and the seek's own frame Chrome can present the
  // new file's media time 0, which VideoSync reports (currentT 0). Pane B, picked there, aimed its
  // start at that 0 and waited for a frame of A's near it, which never came: no source, no frame
  // (1-3 of 40 unthrottled on compare-video-pane). Chrome's frame 0 is not on cue, so here it is
  // handed to VideoSync from loadedmetadata, A's later frames held 250 ms (a slow 4K seek), and the
  // pick clicked right after: the same interleaving every run.
  async 'compare-pick-in-chapter-switch'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => ({ n: Number(tr.querySelector('td').firstChild.textContent), valid: !tr.classList.contains('invalid') })))
    const ok = rows.filter((r) => r.valid)
    const row = (n) => `${LAPS}:nth-child(${rows.findIndex((r) => r.n === n) + 1})`
    const a = ok[0].n, b = ok.at(-1).n
    // Pane A as the scan left it: the fastest lap's first frame, paused, in the other chapter.
    await page.waitForTimeout(300)
    const chB = await page.evaluate(() => window.__pacerProxy.sync().chapter)
    expect(chB > 0, `pane A shows chapter ${chB + 1}: lap ${a}'s click would not switch its file`)
    await page.evaluate((sel) => {
      const S = window.__pacerProxy.sync(), v = S.video, btn = document.querySelector(sel)
      const from = S.chapter
      // After VideoSync's own loadedmetadata listener (registered first) has issued lap a's seek:
      // the new file's frame at media time 0, as Chrome presents it there now and then (handed to
      // VideoSync as its rVFC callback would), and the pick inside it.
      v.addEventListener('loadedmetadata', () => {
        if (S.chapter === from || !S.seekBusy) return
        S.frame(0)
        // The seek's own frame 250 ms late, as a 4K seek decodes (~200 ms 57 frames past a
        // keyframe): the pane mounts while A's clock still reads that 0. Frames are held, not lost.
        const f = S.frame, held = []
        S.frame = (...x) => void held.push(x)
        setTimeout(() => { S.frame = f; for (const x of held) f.apply(S, x) }, 250)
        window.__pickedAt = { t: performance.now(), aT: S.currentT }
        btn.click()
      }, { once: true })
    }, `${row(b)} button.vs`)
    await page.click(`${row(a)} td:nth-child(2)`)
    const hit = await page.waitForFunction(() => window.__pickedAt, null, { timeout: 5000 }).then(() => true, () => false)
    const aCh = await page.evaluate(() => window.__pacerProxy.sync().chapter)
    expect(hit, `the pick never landed in pane A's chapter switch (chapter ${chB} → ${aCh}): no frame at media time 0 between its metadata and its seek`)
    const picked = await page.evaluate(() => window.__pickedAt)
    const got = await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 }).then(() => true, () => false)
    const d = await page.evaluate(() => ({ settles: window.__pacerCompare?.settles, bT: window.__pacerCompare?.bT(), src: !!document.querySelectorAll('video')[1]?.src, playing: window.__pacerCompare?.bPlaying() }))
    expect(got, `no pane B frame after a pick in pane A's chapter switch (A's clock read ${picked.aT.toFixed(2)} s then): ${JSON.stringify(d)}`)
    return `picked with pane A between chapter ${chB + 1}'s and ${aCh + 1}'s first frames (its clock ${picked.aT.toFixed(2)} s); pane B framed and ${d.playing ? 'playing' : 'NOT playing'}, ${d.settles} seek(s)`
  },

  // WEB-97. Two compared laps exported as one video (the desktop's File ▸ Export comparison video…):
  // lap 3, which runs across the chapter seam, over lap 5. Every source frame carries its own number
  // (marked()), so the file itself says which frame of each lap it shows: at the sampled output
  // frames both halves are the desktop's (dump_compare_export.py's pair_case, asked where the desktop
  // can be imported, else held to its kept answer). Then a second export: a drop during it is held,
  // Cancel leaves no file, and the held drop opens. No reference picked: no control. WEB-113.10: then the
  // same pair side by side, its choices picked by keyboard and kept, the file read back the same way.
  // WEB-155. A lap of another recording: kept in the browser, laid over the open one, its picture beside, and gone by the desktop's rules.
  async 'compare-cross'(page) {
    const out = foreign(page)
    await page.goto(page.base)
    await keepIn(page, 'slower', slower())
    await keepIn(page, 'known', known())
    await openFrom(page, 'slower')
    const theirs = await page.$$eval(`${LAPS}:not(.invalid)`, (r) => r.map((x) => [Number(x.querySelector('td').firstChild.textContent), x.querySelector('.t').textContent]))
    const best = [...theirs].sort((a, b) => secs(a[1]) - secs(b[1]))[0]
    await openFrom(page, 'known')
    await page.waitForSelector('.ref-panel', { timeout: 30000 })
    await lineSettled(page)
    const look = () => page.evaluate(() => {
      const c = document.querySelector('.slot-chart canvas'), v = c.__view, m = document.querySelector('.slot-map canvas'), s = window.__pacerProxy.sync().session, d = window.__pacerCompare, i = window.__pacerMarkerIdx()
      const n = Number(document.querySelector('section.laps tr.sel td').firstChild.textContent), ghost = m.dataset.ghost ? m.dataset.ghost.split(' ').map(Number) : null
      return { n, lapS: s.laps.find((l) => l.n === n).timeS, said: document.querySelector('.ref-said').textContent, chip: document.querySelector('.ref-chip')?.textContent ?? null, label: c.getAttribute('aria-label'),
        end: v.delta ? v.delta.deltaS[v.delta.deltaS.length - 1] : null, fast: s.summary.fastestS, panes: document.querySelectorAll('[data-compare-pane]').length, cap: document.querySelector('.cmp-of')?.textContent ?? null,
        pair: document.querySelector('[data-badge=a]')?.dataset.pair ?? null, badges: [...document.querySelectorAll('.cmp-badge')].map((b) => b.textContent), off: ghost && Math.hypot(ghost[0] - s.x[i], ghost[1] - s.y[i]),
        b: d && { n: d.bN, playing: d.bPlaying(), t: d.bT(), target: d.settle?.target, f: d.frameS }, a: window.__pacerProxy.sync().playing, line: String(s.track.line) }
    })
    const till = (what, f, arg, timeout = 15000) => page.waitForFunction(f, arg, { timeout: timeout * Math.max(1, throttle / 2) }).catch(async () => expect(false, `${what}: ${JSON.stringify(await look())}`))
    const row = (t) => page.locator('.ref-rows li', { hasText: t })
    const settled = async (what) => {
      await till(what, () => { const d = window.__pacerCompare; return d?.settle?.doneAt > 0 && !d.bPlaying() && Math.abs(d.bT() - d.settle.target) <= d.frameS && document.querySelector('.slot-map canvas').dataset.ghost })
      await page.waitForTimeout(100)
      return look()
    }
    const before = await look()
    await step('the list, and why a recording is not offered', async () => {
      await page.click('.ref-panel > summary')
      await page.waitForSelector('.ref-rows li')
      const no = await text(page, '.ref-rows .ref-no')
      expect(await page.locator('.ref-rows li').count() === 2 && no === 'Not available: this is the recording you already have open' && await page.locator('.ref-rows button').count() === 1, `the rows: ${await text(page, '.ref-rows')}`)
      for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `the list at ${w}`) }
    })
    let st
    await step('used as the reference', async () => {
      const picture = () => page.$eval('.slot-map canvas', (c) => c.toDataURL()), was = await picture()
      await page.click('.ref-rows button')
      await till('no reference', () => document.querySelector('.ref-chip'))
      st = await look()
      expect(st.chip.startsWith('▶ reference: ') && st.chip.endsWith(`best lap ${best[1]}`) && !st.said, `the chip "${st.chip}", its best lap is ${best}; "${st.said}"`)
      expect(st.n === before.n && st.label.includes(`against ref lap ${best[0]} (dashed)`) && Math.abs(st.end - (st.lapS - secs(best[1]) / 1000)) < 0.002, `the chart says "${st.label}", Δ ${st.end} at the line; lap ${st.lapS}, the reference ${best}`)
      expect(st.panes === 0, 'a second video before it is asked for')
      expect(await picture() !== was && !/not drawn/.test(await text(page, '.ref-panel')), 'the map drew no line for it')
    })
    await step('compared', async () => {
      await page.click('text=Compare vs reference recording')
      st = await settled('no second picture')
      expect(st.panes === 1 && st.b.n === best[0] && st.pair === `lap ${st.n} vs ref lap ${best[0]}` && st.off < 6, `${JSON.stringify(st)}`)
      await fitsAll(page, (w) => `the comparison at ${w}`)
      await sized(page, 1280)
    })
    await step('a scrub settles both at one place', async () => {
      const box = await page.locator('.slot-chart canvas').boundingBox(), was = st.b.t
      await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2)
      await till('pane B did not move', (t) => Math.abs(window.__pacerCompare.bT() - t) > 1, was)
      st = await settled('the scrub')
      const [a, b] = st.badges.map((t) => Number(/Δ ([+−]?\d+\.\d\d)/.exec(t)?.[1].replace('−', '-')))
      expect(st.off < 6 && a < 0 && Math.abs(a + b) < 0.06, `the karts ${st.off} m apart; the badges ${st.badges}`)
    })
    await step('both play, both pause', async () => {
      await page.evaluate(() => window.__pacerProxy.sync().toggle())
      await till('pane B does not play', () => window.__pacerCompare.bPlaying() && window.__pacerProxy.sync().playing)
      await page.evaluate(() => window.__pacerProxy.sync().toggle())
      st = await settled('the pause')
      expect(st.off < 6, `the karts ${st.off} m apart`)
    })
    await step('another of its laps, in the second pane only', async () => {
      const other = theirs.find((l) => l[0] !== best[0]), end = st.end
      await page.selectOption('.cmp-pick', String(other[0]))
      await till('its lap did not change', (n) => window.__pacerCompare?.bN === n, other[0])
      st = await settled('another lap')
      expect(st.pair === null && st.cap.includes(`this pane only; the Δ charts and lap table still compare against lap ${best[0]}`) && st.end === end && st.off < 6, JSON.stringify(st))
    })
    await step('C leaves it and comes back; "vs" is a pair of its own', async () => {
      await page.locator('section.laps table').focus()
      await page.keyboard.press('c')
      await till('C left it on', () => !document.querySelector('[data-compare-pane]'))
      await page.keyboard.press('c')
      st = await settled('C again')
      expect(st.b.n === best[0] && st.pair, `it came back on ${JSON.stringify(st.b)}`)
      await page.click(`${LAPS}:not(.sel):not(.invalid) button.vs`)
      await till('no pair of its own', () => window.__pacerCompare && !document.querySelector('.cmp-pick'))
      await till('the chart is still the reference\'s', () => !document.querySelector('.slot-chart canvas').getAttribute('aria-label').includes('ref lap'))
      await page.keyboard.press('c')
      await till('the pair stayed', () => !document.querySelector('[data-compare-pane]'))
      await till('the reference went with the pair', (n) => document.querySelector('.slot-chart canvas').getAttribute('aria-label').includes(`ref lap ${n}`), best[0])
    })
    await step('a file that is not this track: refused, the loaded one kept', async () => {
      const [ask] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Load reference recording…')])
      await ask.setFiles(hurt())
      await till('no answer', () => /^Reference not loaded/.test(document.querySelector('.ref-said').textContent), null, 30000)
      st = await look()
      expect(/these don't look like the same track \(different location\); keeping the loaded reference \(/.test(st.said) && st.chip, st.said)
    })
    await step('the start line moved: the comparison ends, the reference is laid over the new laps', async () => {
      await page.click('text=Compare vs reference recording')
      st = await settled('compared again')
      // The focus has the worker read the recording once; an arrow pressed before that is done is lost for good (Sectors.tsx, WEB-154's), so wait for it.
      await page.evaluate(() => { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (r, ...t) {
        if (r.sectors?.seq === 0) this.addEventListener('message', (e) => { if (e.data.type === 'sectors' && e.data.seq === 0) window.__warm = true })
        return post.call(this, r, ...t) } })
      await page.locator('.sector-h.start').first().focus()
      await till('the worker is not warm', () => window.__warm)
      for (let k = 0; k < 3; k++) await page.keyboard.press('ArrowRight')
      await till('the comparison stayed', (l) => String(window.__pacerProxy.sync().session.track.line) !== l && !document.querySelector('[data-compare-pane]'), st.line)
      await lineSettled(page)
      await till('no Δ to it', () => document.querySelector('.slot-chart canvas').getAttribute('aria-label').includes('ref lap'))
      const now = await look()
      expect(now.chip === st.chip && Math.abs(now.end - (now.lapS - secs(best[1]) / 1000)) < 0.002, `after the move: ${JSON.stringify(now)}`)
    })
    await step('cleared', async () => {
      await page.click('text=Clear reference')
      st = await look()
      expect(!st.chip && !st.label.includes('ref lap') && !st.panes, JSON.stringify(st))
    })
    await step('no link to its files: asked for, and only the same ones will do', async () => {
      // read off the disk, not off the copy that stood for it
      await page.evaluate((at) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => {
        const tx = o.result.transaction('sessions', 'readwrite'), s = tx.objectStore('sessions'), g = s.getAll()
        g.onsuccess = () => { for (const r of g.result) { delete r.dir; for (const c of r.chapters) { delete c.handle; c.lastModified = at[c.name] ?? c.lastModified } s.put(r) } }
        tx.oncomplete = () => { o.result.close(); ok() } } }), Object.fromEntries(slower().map((f) => [basename(f), Math.floor(statSync(f).mtimeMs)])))
      await page.click('.ref-panel > summary'); await page.click('.ref-panel > summary')
      await page.waitForTimeout(200)
      await page.click('.ref-rows button')
      await till('no reference', () => document.querySelector('.ref-chip'))
      const compare = async (files) => { const [ask] = await Promise.all([page.waitForEvent('filechooser'), page.click('text=Compare vs reference recording')]); await ask.setFiles(files) }
      await compare(gp())
      await till('another file was taken', () => /^That is not the recording/.test(document.querySelector('.ref-said').textContent))
      expect(!(await look()).panes, 'a picture of another file')
      await compare(slower())
      await till('the right file was not taken', () => document.querySelector('[data-compare-pane]') || /^That is not/.test(document.querySelector('.ref-said').textContent))
      st = await look()
      expect(st.panes === 1, st.said)
    })
    await step('another recording opened: the reference goes with the one it was laid over', async () => {
      await drop(page, slower())
      await till('the other recording did not open', (n) => window.__pacerProxy?.sync()?.session?.laps.length === n && document.querySelector('.ref-panel'), theirs.length, 30000)
      expect(!(await page.$('.ref-chip')) && !(await page.$('[data-compare-pane]')) && !(await page.getAttribute('.slot-chart canvas', 'aria-label')).includes('ref lap'), 'the reference stayed')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `lap ${st.n} against lap ${best[0]} of another day: Δ, line, ghost and picture at one place; its laps, C, "vs", a refusal, a moved line, no link`
  },

  async 'compare-export'(page) {
    const files = marked(), out = foreign(page)
    short()
    const [A, B] = [3, 5], FPS = 30000 / 1001
    // n frames, then [output frame, lap A's source frame, lap B's]
    const KEPT = { n: 1361, at: [[0,4342,7058],[1,4343,7059],[2,4344,7060],[43,4385,7101],[84,4426,7141],[125,4467,7182],[166,4508,7222],[207,4549,7264],[248,4590,7304],[289,4631,7345],[330,4672,7386],[371,4713,7427],[412,4754,7468],[453,4795,7509],[494,4836,7550],[535,4877,7590],[576,4918,7630],[617,4959,7671],[658,5000,7711],[699,5041,7752],[740,5082,7791],[781,5123,7828],[822,5164,7867],[863,5205,7906],[904,5246,7947],[945,5287,7988],[986,5328,8028],[1027,5369,8069],[1068,5410,8111],[1109,5451,8151],[1150,5492,8193],[1191,5533,8234],[1232,5574,8275],[1273,5615,8316],[1314,5656,8357],[1355,5697,8398],[1358,5700,8401],[1359,5701,8402],[1360,5702,8403]] }
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, math, sys
sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/src/analysis']
import pacer
if not hasattr(pacer, 'GPMFSource'):   # the repo's C++ folder, not the bindings: no desktop here
    raise ModuleNotFoundError('pacer bindings')
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
import dump_compare_export as d
from studio import export_video
s = d.Session.load(sys.argv[4:])
a, b, fps = int(sys.argv[2]), int(sys.argv[3]), 30000 / 1001
c = d.pair_case(s, a - 1, b - 1, fps)
tb = export_video.lap_window_for_export(s, b - 1)[0]
num = lambda t: math.floor(t * fps + 1e-3)
print(json.dumps({'n': c['n'], 'at': [[r[0], num(r[1]), num(tb + r[2] / fps)] for r in c['rows']]}))
`, root, String(A), String(B), ...files], { encoding: 'utf8', env: { ...process.env, QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    if (desk) expect(JSON.stringify(desk) === JSON.stringify(KEPT), `the desktop's plan is now ${JSON.stringify(desk)}: update KEPT`)

    expect((await open(page, files)) === 'laps', 'no laps')
    const rows = await page.$$eval(LAPS, (trs) => trs.map((tr) => Number(tr.querySelector('td').firstChild.textContent)))
    const row = (n) => `${LAPS}:nth-child(${rows.indexOf(n) + 1})`
    const button = '.export .more-body button:has-text("Export comparison video")'
    await page.click(`${row(A)} td:nth-child(2)`)
    await page.waitForSelector('.export[data-export]')
    expect(!(await page.$(button)), 'the control with nothing compared')
    await page.click(`${row(B)} button.vs`)
    await page.click('.export summary')
    await page.waitForSelector(button)
    expect((await text(page, button)) === `Export comparison video (lap ${A} vs lap ${B})`, `control: ${await text(page, button)}`)
    // One export of the pair: the panes at (0, 0) and `at`, in a w × h file whose numbers say which frames it shows.
    const exported = async (w, h, at) => {
      const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[export]'), timeout: 180000 })
      await page.click(button)
      await Promise.race([said, page.waitForSelector('[data-export=error]', { timeout: 180000 })])
      expect(!(await page.$('[data-export=error]')), await text(page, '[data-export=error] [role=alert]'))
      await page.waitForSelector('.export .more-body button:has-text("Comparison saved ✓")')
      const ratio = Number(/([\d.]+)x real time/.exec((await said).text())?.[1])
      const name = await page.evaluate(() => window.__savedAs)
      expect(name === `${basename(files[0]).replace(/\.[^.]*$/, '')}_lap${A}_vs_lap${B}_compare.mp4`, `named ${name}`)
      const file = join(tmp, `compare-${Date.now()}.mp4`)
      writeFileSync(file, Buffer.from(await page.evaluate(async (n) => {
        const f = await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()
        return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(f) })
      }, name), 'base64'))
      const probe = JSON.parse(execFileSync(join(dirname(ffmpeg), 'ffprobe'), ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file], { encoding: 'utf8' }))
      const v = probe.streams.find((x) => x.codec_type === 'video'), au = probe.streams.find((x) => x.codec_type === 'audio')
      expect(v.codec_name === 'h264' && v.width === w && v.height === h, `video ${v.codec_name} ${v.width}×${v.height}, not ${w}×${h}`)
      expect(Number(v.nb_read_frames) === KEPT.n, `${v.nb_read_frames} frames, planned ${KEPT.n}`)
      expect(Math.abs(Number(v.duration) - KEPT.n / FPS) < 1 / FPS, `video ${v.duration} s, planned ${(KEPT.n / FPS).toFixed(3)}`)
      expect(au && Math.abs(Number(au.duration) - KEPT.n / FPS) < 0.05, `audio ${au?.duration} s, planned ${(KEPT.n / FPS).toFixed(3)}`)
      // The number in each pane: 16 columns, 20 px wide, read at the middle of the pane.
      const px = execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 29 })
      const number = (i, [x, y]) => Array.from({ length: 16 }, (_, k) => (px[i * w * h + (y + 90) * w + x + 20 * k + 10] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0)
      const wrong = KEPT.at.map(([i, a, b]) => [i, number(i, [0, 0]), a, number(i, at), b]).filter(([, a, wa, b, wb]) => a !== wa || b !== wb)
      expect(!wrong.length, `${w}×${h}: ${wrong.length} of ${KEPT.at.length} sampled frames show another moment: ${wrong.slice(0, 3).map(([i, a, wa, b, wb]) => `frame ${i}: lap ${A}'s ${a} (want ${wa}), lap ${B}'s ${b} (want ${wb})`).join('; ')}`)
      return { ratio, name, v }
    }
    const { ratio, name, v } = await exported(320, 360, [0, 180])
    if (throttle === 1 && !process.env.CI) expect(ratio > 1, `exported at ${ratio}x real time`)

    // WEB-113.10: the desktop's three choices, by keyboard; the box fits the page and moves nothing under it;
    // side by side, the file has lap b's pane on the right; the choice stays after the export, kept in this browser
    if (!(await page.$('.export details[open]'))) await page.click('.export summary')
    const rows3 = () => page.$$eval('.export select[data-compare]', (s) => s.map((x) => x.selectedOptions[0].textContent))
    expect((await rows3()).join('|') === 'Stacked — one above the other|1080p|High — larger file', `the choices open on ${await rows3()}`)
    await page.focus('.export .more-body button:has-text("Comparison saved")')
    for (const k of ['Side', 'Source', 'Standard']) { await page.keyboard.press('Tab'); await page.keyboard.type(k) }
    const picked = 'Side by side|Source — up to a 4K frame|Standard — smaller file'
    expect((await rows3()).join('|') === picked, `picked by keyboard: ${await rows3()}`)
    await page.waitForSelector(button) // another file is offered
    const size = page.viewportSize()
    for (const w of [360, 768, 1280]) {
      await page.setViewportSize({ width: w, height: 900 })
      await page.waitForTimeout(100)
      if (!(await page.$('.export details[open]'))) await page.click('.export summary')
      const strip = () => page.$eval('.export', (e) => e.getBoundingClientRect().height)
      const opened = await strip()
      await fits(page, `the choices at ${w}`)
      const box = await page.$eval('.export .more-body', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, Math.min(...[...e.querySelectorAll('select')].map((s) => s.getBoundingClientRect().height))] })
      expect(box[0] >= 0 && box[1] <= w && box[2] >= 44, `the box at ${w}: ${box}`)
      await page.click('.export summary')
      expect((await strip()) === opened, `the strip is ${await strip()} px closed, ${opened} open at ${w}`)
      await page.click('.export summary')
    }
    await page.setViewportSize(size)
    const wide = await exported(640, 180, [320, 0])
    expect((await rows3()).join('|') === picked, `after the export: ${await rows3()}`)
    expect((await page.evaluate(() => localStorage.getItem('pacer.compare-export'))) === '1 3 1', 'the choice was not kept')

    // again: a drop during it is held, Cancel leaves nothing, the drop then opens
    const before = await lapCount(page)
    if (!(await page.$('.export details[open]'))) await page.click('.export summary')
    await page.click('.export .more-body button:has-text("Comparison saved")')
    await page.waitForFunction(() => /\d+%/.test(document.querySelector('[data-export=running]')?.textContent ?? ''), null, { timeout: 15000 })
    await drop(page, short())
    await page.waitForSelector('.error', { timeout: 5000 })
    expect((await text(page, '.error span')) === 'Export in progress — the new recording opens when it finishes or you cancel.', `line: ${await text(page, '.error span')}`)
    expect((await lapCount(page)) === before && !!(await page.$('[data-export=running]')), 'the drop replaced the session')
    await page.click('[data-export=running] button')
    await page.waitForSelector('[data-export=running]', { state: 'detached', timeout: 10000 })
    await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length !== n && !document.querySelector('.error'), [LAPS, before], { timeout: 15000 })
    const left = await page.evaluate(async () => { const k = []; for await (const n of (await navigator.storage.getDirectory()).keys()) k.push(n); return k.filter((n) => /mp4|crswap/.test(n)) })
    expect(!left.length, `a cancelled comparison left ${left.join(', ')}`)
    expect(!out.length, `asked ${out.slice(0, 3)}`)
    return `lap ${A} (across the seam) over lap ${B}: ${name}, ${v.width}×${v.height}, ${KEPT.n} frames, ${v.duration} s, ${KEPT.at.length} sampled frames show the desktop's moment of both laps` +
      `${desk ? '' : ' (the desktop not importable here: its kept answer)'}; ${ratio}x real time; side by side ${wide.v.width}×${wide.v.height}, the same frames; cancelled: no file, the held drop opened`
  },

  // WEB-37. The demo has no video: a reference picked there makes no second pane and no error.
  async 'compare-video-demo'(page) {
    await page.goto(page.base)
    await page.click('#demo')
    await page.waitForSelector(LAPS, { timeout: 30000 })
    const rows = await page.$$(LAPS)
    await rows[0].click()
    await (await rows[rows.length - 1].$('button.vs')).click()
    await page.waitForSelector('.vs-chip')
    await page.waitForTimeout(800)
    expect(!(await page.$('[data-compare-pane], .cmp-badge')) && !(await page.evaluate(() => window.__pacerCompare)), 'a second pane in the demo')
    return 'a reference picked; no second pane, no error'
  },

  // WEB-98. The social pages on the sample content: Home is the first screen (WEB-102), the drop screen its
  // top, painted before any lap and moved by none of what comes after; it shows a page of laps and loads the rest; a lap's page draws its map and trace; a like and a
  // comment are there after a reload; the leaderboard is sorted, its gaps right, and a class filters
  // it; Back finds Home where it was; at 360 px no page scrolls sideways; nothing leaves the origin.
  async 'social-feed'(page) {
    const out = foreign(page)
    // Every frame's band, from the start of the document; and Chrome's own layout-shift score.
    await page.addInitScript(() => {
      window.__cls = 0
      window.__bands = new Set()
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__cls += e.value; window.__moved = e.sources?.map((s) => s.node?.className || s.node?.nodeName).join() } }).observe({ type: 'layout-shift', buffered: true }) } catch { /* WebKit has none */ }
      const look = () => {
        const r = document.querySelector('.home .target')?.getBoundingClientRect()
        if (r && scrollY === 0) window.__bands.add([r.x, r.y, r.width, r.height].join())
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
    for (const width of [360, 1400]) {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(`${page.base}?w=${width}`)
      expect(await page.isVisible('#choose'), 'the drop screen is not on the first screen')
      await step(`the laps at ${width}`, async () => { await page.waitForSelector('.soc-card canvas'); await page.waitForSelector('.soc-rec-time'); await page.waitForTimeout(400) })
      const { cls, moved, bands, focus, title } = await page.evaluate(() => ({ cls: window.__cls, moved: window.__moved, bands: [...window.__bands], focus: document.activeElement.tagName, title: document.title }))
      expect(bands.length === 1 && cls === 0, `at ${width}: layout shift ${cls} (${moved}), the band at ${bands.join(' | ')}`)
      expect(focus === 'BODY' && /^Pacer — /.test(title), `the laps took the focus (${focus}) or the title (${title})`)
      expect(await page.isVisible('#choose') && await page.isVisible('#nav'), 'the drop screen or the navigation is not on Home')
    }
    const first = await page.$$eval('.soc-card', (c) => c.length)
    expect(first >= 2 && first <= 8, `${first} cards at first`)
    await drawn(page, '.soc-card .soc-map', 8, 'a card\'s map')
    await drawn(page, '.soc-card .soc-spark', 1, 'a card\'s sparkline')
    const recs = await page.$$eval('.soc-rail li', (l) => l.map((x) => x.textContent))
    expect(recs.length === 4, `${recs.length} lap records`)
    const all = await everyCard(page, (c) => c.querySelector('.soc-thumb').hash)
    expect(all.length === 96 && new Set(all).size === 96, `${all.length} cards (${new Set(all).size} distinct) after paging, 96 expected`)

    // a lap that is not its track's record, from the middle of the list
    const records = await page.$$eval('.soc-rec-time', (a) => a.map((x) => x.hash)), id = all.slice(20).find((h) => !records.includes(h))
    await toCard(page, id)
    await page.waitForTimeout(200)
    const y = await page.evaluate(() => scrollY)
    await page.click(`.soc-thumb[href="${id}"]`)
    await page.waitForSelector('.soc-lap .soc-chart canvas')
    await drawn(page, '.soc-lap-map canvas', 8, 'the lap\'s map')
    await drawn(page, '.soc-chart canvas', 4, 'the lap\'s chart')
    const S = await page.$$eval('.soc-lap-sectors tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)))
    const ms = (t) => Math.round(+t.replace('−', '-') * 1000)
    expect(S.length === 4 && [1, 2, 3].every((k) => ms(S[0][k]) + ms(S[1][k]) + ms(S[2][k]) === ms(S[3][k])), `the thirds do not sum: ${JSON.stringify(S)}`)
    await page.focus('.soc-chart')
    for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight')
    const said = await page.getAttribute('.soc-chart', 'aria-valuetext')
    expect(/^\d+ m · \d+ vs \d+ km\/h · Δ [+−]\d+\.\d{3}$/.test(said), `the cursor: ${said}`)

    const like = () => page.$eval('.soc-like', (b) => [b.getAttribute('aria-pressed'), +b.textContent])
    const [, n0] = await like()
    await page.click('.soc-like')
    await page.fill('.soc-say input', 'Late <b>apex</b> & a tidy exit')
    await page.click('.soc-say button')
    await page.waitForFunction(() => [...document.querySelectorAll('.soc-comments p')].some((p) => p.textContent === 'Late <b>apex</b> & a tidy exit'))
    const c0 = await page.$$eval('.soc-comments li', (l) => l.length)
    await page.goBack()
    await page.waitForSelector('.soc-card')
    await page.waitForTimeout(200)
    const back = await page.evaluate((h) => [scrollY, +document.querySelector('.soc-card').ariaSetSize, document.querySelector(`.soc-thumb[href="${h}"]`).closest('article').querySelector('.soc-acts').textContent], id)
    expect(Math.abs(back[0] - y) <= 2 && back[1] === 96 && back[2] === `${n0 + 1}${c0} comment${c0 === 1 ? '' : 's'}`, `Back: scroll ${back[0]} (left at ${y}), ${back[1]} cards, "${back[2]}"`)
    await hash(page, id)
    await page.reload()
    await page.waitForSelector('.soc-comments li')
    expect((await like()).join() === `true,${n0 + 1}`, `the like after a reload: ${await like()} (was ${n0})`)
    expect(await page.$$eval('.soc-comments li', (l) => l.length) === c0 && (await text(page, '.soc-comments li:last-child p')) === 'Late <b>apex</b> & a tidy exit', 'the comment is gone after a reload')
    await page.click('.soc-like')
    await page.waitForFunction((n) => document.querySelector('.soc-like').textContent === String(n), n0)

    // the leaderboard, All and by class
    await page.click('.soc-lap-what .soc-track')
    const board = async () => {
      await page.waitForSelector('.soc-scroll[aria-busy=false] tbody tr')
      return page.$$eval('.soc-board tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)))
    }
    const judge = (rows, what) => {
      const t = rows.map((r) => secs(r[2]))
      expect(rows.length > 0 && t.every((v, i) => v > 0 && (!i || v >= t[i - 1])), `${what}: not sorted ${JSON.stringify(rows)}`)
      expect(new Set(rows.map((r) => r[1])).size === rows.length, `${what}: a driver twice`)
      rows.forEach((r, i) => expect(i ? ms(r[3]) === t[i] - t[0] && +r[0] === t.indexOf(t[i]) + 1 : r[3] === 'best' && r[0] === '1', `${what}: row ${JSON.stringify(r)}`))
    }
    const allRows = await board()
    judge(allRows, 'leaderboard')
    const cls = allRows[allRows.length - 1][4]
    await page.click(`.soc-filter >> text=${cls}`)
    await page.waitForFunction((c) => [...document.querySelectorAll('.soc-board tbody tr')].every((r) => r.children[4].textContent === c), cls)
    const some = await board()
    judge(some, `leaderboard of ${cls}`)
    expect(some.length === allRows.filter((r) => r[4] === cls).length, `${cls}: ${some.length} rows`)

    // a driver's page: followed, kept
    await page.click('.soc-board tbody tr:first-child .soc-who')
    await page.click('.soc-profile-head button')
    await page.waitForSelector('.soc-profile-head button[aria-pressed=true]')
    await page.reload()
    await page.waitForSelector('.soc-profile-head button[aria-pressed=true]')
    const who = await page.evaluate(() => location.hash)

    // 360 px: no page scrolls sideways, the bar's targets are tall enough
    await page.setViewportSize({ width: 360, height: 740 })
    for (const h of ['#/', id, await page.evaluate(() => location.hash), '#/track/marrow-bay', '#/me', who, '#/records', `${id}/analysis`]) {
      await hash(page, h)
      await page.waitForSelector(h === id ? '.soc-lap .soc-table' : h === '#/records' ? '.soc-record' : h.endsWith('/analysis') ? '.soc-study .gmeter-canvas' : '.soc h1, .soc-top')
      await page.waitForTimeout(150)
      await fits(page, h)
      if (h !== id) continue
      // (either side of the page's own breakpoints, where the thirds' panel is at its narrowest)
      for (const w of [700, 701, 900, 901]) {
        await page.setViewportSize({ width: w, height: 740 })
        await fits(page, `${h} at ${w}`)
      }
      await page.setViewportSize({ width: 360, height: 740 })
    }
    const bar = await page.$$eval('#nav a:not([hidden])', (a) => a.filter((x) => x.getClientRects().length).map((x) => { const r = x.getBoundingClientRect(); return [r.height, r.bottom, x.firstChild.textContent] }))
    // Records gives its place there to Explore, which leads to it (WEB-112).
    expect(bar.map((x) => x[2]).join() === 'Home,Explore,Tracks,Activity,Analyse,Me' && bar.every(([hh, b]) => hh >= 44 && b <= 740.5), `the bar at 360: ${JSON.stringify(bar)}`)
    await hash(page, '#/lap/nope')
    await page.waitForSelector('.soc-failed')
    await page.click('#nav >> text=Analyse')
    await page.waitForSelector('#drop', { timeout: 5000 })
    expect(!(await page.isVisible('.soc')), 'laps under the bare drop screen')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `the drop screen first and still at 360 and 1400 px, layout shift 0; ${first} cards, then 96; the lap's map, chart and thirds; the like (${n0} → ${n0 + 1}), the comment and the follow kept over a reload; ` +
      `Back to scroll ${y}; leaderboard ${allRows.length} rows, ${cls} ${some.length}, sorted and gaps right; 8 addresses inside 360 px in two fonts; 0 foreign requests`
  },

  // WEB-102. A recording dropped on Home while its laps are still coming, at five points from the first paint
  // on (as the laps are asked for, and with the answers 30 ms away, so that they come under the
  // scan): acknowledged at once, its laps on the screen, no main-thread task over 50 ms that a drop on the bare
  // drop screen has not, and Home's own work stopped. Back is Home, with the way back to the session.
  async 'home-drop-during-feed'() {
    // (no service worker: its cache would answer for the chunk held back below)
    const page = await newPage(site.url, { serviceWorkers: 'block' }), out = foreign(page)
    try {
    await page.addInitScript(() => {
      window.__long = []
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true }) } catch { /* WebKit has none */ }
    })
    await page.goto(`${page.base}#/analyse`)
    await keepFiles(page, gp())
    await page.addInitScript(dropsAs, gp().map((f) => basename(f)))
    const run = async (h, when, k) => {
      // The drop at first paint: before the navigation, whose chunk then arrives under the scan.
      if (when === 'paint') await page.route(/assets\/nav-.*\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 90)); await r.continue().catch(() => {}) })
      else await page.unroute(/assets\/nav-.*\.js/)
      await page.goto(`${page.base}?perf&k=${k}&when=${when}&social-latency=${when === 'answers' ? 30 : 0}${h}`)
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await page.waitForFunction(() => performance.getEntriesByName('pacer:first-lap').length)
      return page.evaluate(() => {
        const m = (n) => performance.getEntriesByName(`pacer:${n}`, 'mark').at(-1)?.startTime
        const d = m('drop'), e = m('first-lap')
        return { at: window.__at, ack: m('ack') - d, lap: e - d, end: e, drop: d, long: window.__long.filter(([s, t]) => s + t > d && s < e).map(([, t]) => Math.round(t)),
          hash: location.hash, cls: document.body.className, home: !!document.querySelector('.soc') }
      })
    }
    let k = 0
    const said = []
    // The page's own long tasks on the way to the first lap, without Home: what a drop costs anyway.
    const bare = await run('#/analyse', 'nav', k++)
    const allow = Math.max(50 * throttle, ...bare.long)
    for (const when of ['paint', 'nav', 'skeletons', 'answers', 'cards']) {
      const r = await step(when, () => run('', when, k++))
      expect(r.hash === '#/analyse' && !r.home && await page.isVisible(LAPS), `${when}: at ${r.hash}, "${r.cls}"${r.home ? ', Home still there' : ''}`)
      expect({ paint: !r.at.nav && !r.at.cards, nav: !r.at.cards, skeletons: !r.at.cards, answers: !r.at.cards, cards: r.at.cards > 0 }[when], `${when}: dropped at ${JSON.stringify(r.at)}`)
      expect(r.ack < 100 * throttle, `${when}: acknowledged after ${r.ack} ms`)
      expect(r.long.every((t) => t <= allow + 10), `${when}: long tasks ${r.long} ms before the first lap (without Home: ${bare.long})`)
      said.push(`${when} (${r.at.ms} ms in) ${Math.round(r.ack)}/${Math.round(r.lap)} ms${r.long.length ? ` (long: ${r.long})` : ''}`)
    }
    const laps = await lapCount(page)
    await step('Back to Home', async () => {
      await page.goBack()
      await page.waitForSelector('.soc-card')
      await page.click('.soc-open >> text=Back to it')
      await page.waitForSelector(LAPS, { state: 'visible' })
    })
    expect(await lapCount(page) === laps, 'the session is not as it was left')
    // Nothing to open in what was dropped: said on the band, and Home stays.
    await page.goto(`${page.base}?k=${k++}`)
    await page.waitForSelector('.soc-card')
    await page.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'notes.txt')); dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })) })
    await page.waitForFunction(() => /No \.MP4/.test(document.querySelector('#msg').textContent))
    expect(await page.isVisible('#msg') && await page.isVisible('.soc-card'), 'the line about no .MP4 is not on Home')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    expect(!page.errors.length, page.errors.join(' | '))
    return `ack/first lap, without Home ${Math.round(bare.ack)}/${Math.round(bare.lap)} ms${bare.long.length ? ` (long: ${bare.long})` : ''}; dropped at ${said.join(', ')}; Back is Home and leads back; a wrong file is said on the band; 0 foreign requests`
    } finally {
      await page.context().close()
    }
  },

  // WEB-98. The loading states: with every answer 600 ms late Home shows skeletons, then laps, and the
  // records' place does not move.
  async 'social-loading'(page) {
    await page.addInitScript(watchList)
    const said = []
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 1400 })
      // From the first byte: in Firefox the page's `load` may come after the answers.
      await page.goto(`${page.base}?w=${width}&social-latency=600#/`, { waitUntil: 'commit' })
      // The skeleton is the card (WEB-114): every box of it as tall, where the first card then is.
      const boxes = (sel) => page.$$eval(sel, (l) => [...l.slice(0, 2), document.querySelector('.soc-rail ul')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join() }))
      // Seen and measured in one go: they are there for 600 ms, and a busy machine takes that long to ask a second time.
      const was = await page.waitForFunction(() => {
        const l = [...document.querySelectorAll('.soc-list[aria-busy=true] .soc-skel.card')].slice(0, 2), rail = document.querySelector('.soc-rail ul')
        return l.length && rail && [...l, rail].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join() })
      }).then((h) => h.jsonValue())
      await page.waitForSelector('.soc-card')
      await page.waitForSelector('.soc-rec-time')
      await page.waitForTimeout(100)
      const is = await boxes('.soc-card'), [cls, moved] = await page.evaluate(() => [window.__cls, window.__moved])
      expect(!(await page.$('.soc-skel')) && was.join(' ') === is.join(' ') && cls === 0, `at ${width}: ${was.join(' ')} became ${is.join(' ')}; layout shift ${cls} (${moved})`)
      // The end of what is there, in sight as the next page comes: the row under the list is not pushed down.
      for (const n of [2, 3]) {
        const had = await page.$eval('.soc-list', (l) => { scrollTo(0, 1e6); return l.offsetHeight })
        await page.waitForFunction((h) => document.querySelector('.soc-list').offsetHeight > h, had)
        await page.waitForTimeout(100)
        const [cls, moved] = await page.evaluate(() => [window.__cls, window.__moved])
        expect(cls === 0, `at ${width}: page ${n} of the list moved ${moved} (layout shift ${cls})`)
      }
      said.push(`${width}: ${is[0].split(',')[3]} px`)
    }
    return `skeletons, then laps and records in the same boxes, layout shift 0 (${said.join(', ')})`
  },

  // WEB-98. "Share lap…" on a synthetic recording: the sheet offers the selected lap and says it stays
  // here; the post is on Home, on Me and on the leaderboard after a reload, with the lap's own time and
  // no place or file name in what is stored; "Compare with my lap" puts it against a sample lap; the
  // session is still open behind it all; Esc, the keys and the delete behave.
  async 'social-share'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    await page.waitForSelector('.track-end #nav button')
    const head = await page.$eval('.track', (e) => e.getBoundingClientRect().height)
    expect(head <= 34, `the header line is ${head} px tall`)
    await page.click(`${LAPS}:nth-child(2) td:nth-child(2)`)
    const lap = await page.$eval(`${LAPS}:nth-child(2) .t`, (e) => e.textContent)
    const share = () => page.click('#nav >> text=Share lap')
    await share()
    await page.waitForSelector('.soc-sheet canvas')
    expect((await text(page, '.soc-sheet .soc-time')) === lap, `the sheet offers ${await text(page, '.soc-sheet .soc-time')}, lap 2 is ${lap}`)
    await drawn(page, '.soc-sheet canvas', 8, 'the sheet\'s picture')
    expect(/sharing is local/.test(await text(page, '.soc-sheet')), 'the sheet does not say that sharing is local')
    await page.focus('.soc-sheet button.primary')
    await page.keyboard.press('Shift+F')   // the session view's "fastest lap": not from in here
    await page.keyboard.press('f')         // nor the full screen
    await page.keyboard.press('Escape')
    await page.waitForSelector('.soc-dialog', { state: 'detached' })
    expect(await selected(page) === '2' && await page.evaluate(() => document.activeElement.textContent === 'Share lap…'), 'a key or Esc in the sheet reached the session, or the focus was lost')

    const post = async (track, name, caption, who) => {
      await share()
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: track })
      if (name) await page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input').fill(name)
      await page.locator('.soc-sheet label', { hasText: 'Who can see it' }).locator('select').selectOption(who)
      await page.locator('.soc-sheet label', { hasText: 'Caption' }).locator('input').fill(caption)
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
    }
    await post('New track…', 'Edge Case Oval', 'From the edge run', 'private')
    await page.click('.soc-sheet >> text="See it"')
    await page.waitForSelector('.soc-lap h1')
    expect((await text(page, '.soc-lap h1')) === lap && /Edge Case Oval.*Only me/.test(await text(page, '.soc-lap-what')) && !/Track record/.test(await text(page, '.soc-lap-what')), `the post: ${await text(page, '.soc-lap-head')}`)
    await page.click('.soc-lap >> text=Compare with my other lap')   // WEB-100: with the open recording's laps
    await page.waitForSelector('.soc-acts select')
    expect(!(await page.$('.soc-acts option[value=open-2]')), 'comparing with itself is offered')
    await page.click('#nav >> text=Analyse')
    expect(await lapCount(page) > 2 && await selected(page) === '2', 'the session is not as it was left')
    await post('Tinder Hollow', '', 'And one to compare', 'public')
    await page.click('.soc-sheet >> text=Done')

    const kept = await page.evaluate(() => new Promise((res) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(); g.onsuccess = () => { o.result.close(); res(JSON.stringify(g.result)) } }
    }))
    expect(!/GX\d|\.mp4|"lat|"lon/i.test(kept), 'a file name or a position is stored with the post')

    await page.goto(page.base + '#/')
    await page.reload()
    await page.waitForSelector('.soc-card')
    const top = await page.$$eval('.soc-card', (c) => c.slice(0, 2).map((x) => x.textContent))
    expect(top[0].includes('And one to compare') && top[1].includes('From the edge run') && top.every((t) => t.includes(lap) && t.includes('@you')), `Home after a reload: ${JSON.stringify(top)}`)
    await page.click('#nav >> text="Me"')
    await page.waitForSelector('.soc-tile')
    expect((await text(page, '.soc-stats')).startsWith('Laps2Tracks2') && /only in this browser/.test(await text(page, '.soc-profile-id')), `Me: ${await text(page, '.soc-profile-head')}`)

    // the profile, edited: a taken handle refused in one line, a free one everywhere at once
    await page.click('text=Edit profile')
    await page.fill('input[name=handle]', 'apex_otter')
    await page.click('.soc-form >> text=Save')
    expect(/taken/.test(await page.waitForSelector('.soc-form .soc-err').then((e) => e.textContent())), 'a taken handle was accepted')
    await page.fill('input[name=handle]', '@Edge_Runner')
    await page.fill('input[name=name]', 'Edge Runner')
    await page.click('.soc-form >> text=Save')
    await page.waitForSelector('.soc-profile-id >> text=@edge_runner')

    await hash(page, '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board >> text=Edge Runner')
    const other = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a.map((x) => x.hash).find((h) => h.startsWith('#/lap/s')))
    await hash(page, other)
    await page.click('text=Compare with my lap')
    await page.waitForSelector('.soc-legend >> text=Your lap')
    const d = await page.$eval('.soc-legend b', (e) => e.textContent), theirs = await text(page, '.soc-lap h1')
    expect(Math.round(+d.replace('−', '-') * 1000) === secs(theirs) - secs(lap), `Δ ${d} for ${theirs} against ${lap}`)

    // delete, asked twice
    await page.click('#nav >> text="Me"')
    await page.click('.soc-tile >> text=Edge Case Oval')
    await more(page)
    await page.click('.soc-acts >> text=Delete')
    await page.click('text=Delete for good?')
    await page.waitForFunction(() => location.hash === '#/me' && document.querySelectorAll('.soc-tile').length === 1)

    // signed out: a like asks for the profile, in one step
    await more(page)
    await page.click('text=Sign out')
    await page.waitForSelector('.soc-signin')
    await hash(page, '#/lap/s1')
    await page.click('.soc-like')
    await page.waitForSelector('.soc-signin')
    await page.fill('input[name=handle]', 'back_again')
    await page.fill('input[name=name]', 'Back Again')
    await page.click('.soc-form >> text=Start')
    await page.waitForSelector('.soc-profile-id >> text=@back_again')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `lap 2 (${lap}) shared to a new track and to a sample one; on Home, Me and the leaderboard after a reload, no file name or position stored; Δ ${d} to a sample lap; renamed, deleted, signed out and in; 0 foreign requests`
  },

  // WEB-98. A recording dropped on a social page opens in the analysis app.
  async 'social-drop'(page) {
    await page.goto(page.base + '#/')
    await page.waitForSelector('.soc-card')
    await drop(page, gp())
    await page.waitForSelector(LAPS, { timeout: 30000 })
    expect(await page.isVisible(LAPS) && !(await page.isVisible('.soc')), 'the session is not shown')
    return `${await lapCount(page)} laps after a drop on Home`
  },

  // WEB-100. The video of a shared lap, on the recording whose frames are numbered (lap 3 crosses the
  // chapter seam): the post is there before its clip, says how far the clip is, and says so in one line
  // when the page was closed under it; made again from the reopened recording it is in OPFS, plays after a
  // reload, and shows the source frame of the cursor's own time, by hand and playing; at most one, muted, on Home;
  // no room is one line and a retry; the delete takes the files.
  async 'social-video'(page) {
    const out = foreign(page), FPS = 30000 / 1001, FIRST = 4342   // the frame showing as lap 3 starts (compare-export's kept plan)
    // A clip's job waits for __go(), so "being made" is a state the case can look at, however fast the encoder.
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage, held = []
      let on = false
      Worker.prototype.postMessage = function (m, ...a) {
        if (m?.clip && !on) held.push(() => send.call(this, m, ...a))
        else send.call(this, m, ...a)
      }
      window.__go = () => { on = true; for (const f of held.splice(0)) f() }
      window.__hold = () => { on = false }
    })
    await step('open the recording', async () => expect(await open(page, marked()) === 'laps', 'no laps'))
    const share = async (n, name) => {
      await page.click(`${LAPS}:nth-child(${n}) td:nth-child(2)`)
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      expect(await page.isChecked('.soc-check input'), 'Include video is not on by default')
      if (name) await page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input').fill(name)
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
    }
    const files = () => page.evaluate(async () => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true }), k = []
      // (a sample lap's own, drawn for Home's preview, is not this case's)
      for await (const [n, h] of d.entries()) if (!/^s\d+\./.test(n)) k.push([n, (await h.getFile()).size])
      return k.sort()
    })
    const lap = await page.$eval(`${LAPS}:nth-child(3) .t`, (e) => e.textContent)
    await step('share lap 3', () => share(3, 'Marked Loop'))
    await step('the post before its clip', async () => {
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap [role=progressbar]')
      expect((await text(page, '.soc-lap h1')) === lap && /^Preparing video/.test(await text(page, '.soc-wait [role=status]')), `the page: ${await text(page, '.soc-lap')}`)
      await hash(page, '#/')
      await page.waitForSelector('.soc-card:first-child .soc-badge')
    })
    const id = await page.$eval('.soc-card:first-child .soc-thumb', (a) => a.hash)
    await step('a reload under it', async () => {
      await page.goto(page.base + '?x' + id)
      await page.waitForSelector('.soc-wait button')
      expect((await text(page, '.soc-wait [role=status] span')) === "The video wasn't finished: the page was closed.", `it says: ${await text(page, '.soc-wait')}`)
      await page.click('.soc-wait button')
      await page.waitForSelector('.soc-wait [role=alert]')
      expect(/^Open the recording/.test(await text(page, '.soc-wait [role=alert]')), await text(page, '.soc-wait [role=alert]'))
    })
    const facts = await step('made again from the reopened recording', async () => {
      await open(page, marked())
      await page.waitForSelector('#nav')
      await hash(page, id)
      await page.click('.soc-wait button')
      await page.waitForSelector('.soc-wait [role=progressbar]')
      const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 60000 })
      await page.evaluate(() => {
        window.__bars = new Set()
        new MutationObserver(() => window.__bars.add(document.querySelector('.soc-wait [role=progressbar]')?.ariaValueNow)).observe(document.querySelector('.soc-lap'), { subtree: true, childList: true, attributes: true })
        window.__go()
      })
      await page.waitForSelector('.soc-lap video', { timeout: 60000 })
      return (await said).text()
    })
    const name = decodeURIComponent(id.slice(6)), kept = await files()
    expect(kept.length === 2 && kept[0][0] === `${name}.jpg` && kept[1][0] === `${name}.mp4` && kept.every((f) => f[1] > 1000), `OPFS: ${JSON.stringify(kept)}`)
    const clean = await page.evaluate(async (n) => {
      const f = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips')).getFileHandle(n)).getFile()
      return !/gpmd|GPS5|GPS9|GX\d{6}/.test(new TextDecoder('latin1').decode(await f.arrayBuffer()))
    }, `${name}.mp4`)
    expect(clean, 'the clip carries telemetry or a file name')

    // the picture's own number, and the time the page prints beside it
    const READ = () => {
      const v = document.querySelector('.soc-lap video'), c = window.__c ??= new OffscreenCanvas(320, 180), g = c.getContext('2d', { willReadFrequently: true })
      window.__frame = () => {
        g.drawImage(v, 0, 0, 320, 180)
        const px = g.getImageData(0, 90, 320, 1).data
        return Array.from({ length: 16 }, (_, k) => (px[4 * (20 * k + 10)] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0)
      }
      window.__clock = () => { const [m, s] = document.querySelector('.soc-controls .tnum').textContent.split(':'); return 60 * m + +s }
    }
    // The line is crossed somewhere inside frame 4342, so `s` later shows 4342 + s·fps, less than a frame either way.
    const off = ([frame, s]) => frame - (FIRST + s * FPS)
    const first = await step('plays after a reload', async () => {
      await page.goto(page.base + '?y#/')
      await page.waitForSelector('.soc-card:first-child img')
      expect(await page.$$eval('.soc-feed video', (v) => v.length < 2 && v.every((x) => x.muted)) && (await page.getAttribute('.soc-card:first-child img', 'loading')) === 'lazy', 'Home has two videos, or one with sound')
      const ms = async () => {
        await page.waitForTimeout(300)
        return page.evaluate((h) => new Promise((ok) => {
          const t0 = performance.now()
          location.hash = h
          const look = () => { const v = document.querySelector('.soc-lap video'); if (v?.readyState >= 2) ok(Math.round(performance.now() - t0)); else requestAnimationFrame(look) }
          look()
        }), id)
      }
      const cold = await ms()
      await page.goBack()
      await page.waitForSelector('.soc-card:first-child img')
      const warm = await ms()
      if (throttle === 1 && !process.env.CI) expect(warm < 300, `the first frame took ${warm} ms`)
      expect(await page.$eval('.soc-lap video', (v) => v.paused && v.muted), 'the video plays by itself, or with sound')
      return [cold, warm]
    })
    await page.evaluate(READ)
    const settled = () => page.waitForFunction(() => { const v = document.querySelector('.soc-lap video'); return !v.seeking && v.readyState >= 2 && (window.__still = v.currentTime === window.__was ? (window.__still ?? 0) + 1 : 0, window.__was = v.currentTime, window.__still > 3) }, null, { polling: 'raf', timeout: 10000 })
    const byHand = await step('the cursor moves the picture', async () => {
      const seen = []
      const look = async () => { await settled(); seen.push(await page.evaluate(() => [window.__frame(), window.__clock()])) }
      await page.focus('.soc-chart')
      for (let i = 0; i < 9; i++) { await page.keyboard.press('Shift+ArrowRight'); await look() }
      const box = await page.locator('.soc-chart').boundingBox()
      for (const u of [0.2, 0.53, 0.86, 0.31]) { await page.mouse.move(box.x + 38 + u * (box.width - 48), box.y + 60, { steps: 6 }); await look() }
      const map = await page.locator('.soc-map-hit').boundingBox()
      const t0 = seen.at(-1)[1]
      await page.mouse.click(map.x + map.width * 0.2, map.y + map.height * 0.75)
      await look()
      expect(seen.at(-1)[1] !== t0, 'the map does not move the cursor')
      return seen
    })
    expect(byHand.every((s) => Math.abs(off(s)) < 1), `by hand, frame and time: ${byHand.map((s) => `${s[0]} at ${s[1]} s (${off(s).toFixed(2)})`).join(', ')}`)
    const played = await step('the picture moves the cursor', async () => {
      await page.mouse.move(5, 5)
      const got = await page.evaluate(() => new Promise((ok) => {
        const v = document.querySelector('.soc-lap video'), all = []
        const next = () => {
          const n = window.__frame()
          queueMicrotask(() => setTimeout(() => {
            if (window.__frame() === n) all.push([n, window.__clock()])   // else the next frame is up already
            if (all.length >= 25) ok(all)
          }))
          v.requestVideoFrameCallback(next)
        }
        v.requestVideoFrameCallback(next)
        document.querySelector('.soc-controls button').click()
      }))
      await page.focus('.soc-chart')
      await page.keyboard.press('Space')
      await page.waitForFunction(() => document.querySelector('.soc-lap video').paused)
      return got.slice(3)
    })
    expect(played.at(-1)[0] > played[0][0] && played.every((s) => Math.abs(off(s)) <= 1.05), `playing, frame and time: ${played.map((s) => off(s).toFixed(2)).join(' ')}`)
    await step('a card plays its lap, muted', async () => {
      await hash(page, '#/')
      await page.click('.soc-card:first-child .soc-thumb')
      await page.waitForFunction(() => { const v = document.querySelector('.soc-lap video'); return v && !v.paused && v.currentTime > 0.1 && v.muted }, null, { timeout: 15000 })
    })

    await step('deleted while it is made', async () => {
      await open(page, marked())
      await share(1)
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-wait [role=progressbar]')
      // The clip's own file is there, and its job held: the delete falls inside the making.
      for (let i = 0; i < 200 && (await files()).length !== 3; i++) await page.waitForTimeout(50)
      expect((await files()).length === 3, `no clip begun: ${JSON.stringify(await files())}`)
      await more(page)
      await page.click('.soc-acts >> text=Delete')
      await page.click('text=Delete for good?')
      await page.waitForFunction(() => location.hash === '#/me')
      let left
      for (let i = 0; i < 40 && (left = await files()).length !== 2; i++) await page.waitForTimeout(50)
      expect(left.length === 2, `left in OPFS: ${JSON.stringify(left)}`)
    })
    let room = ''
    if (browserName === 'chrome') await step('no room', async () => {
      await page.click('#nav >> text=Analyse')
      const cdp = await page.context().newCDPSession(page), origin = new URL(page.base).origin
      const line = async (what) => {
        await page.waitForSelector('.soc-wait button')
        const said = await text(page, '.soc-wait [role=status] span')
        expect(/^Not enough room in this browser for the video \(\d+ MB\)\.$/.test(said) && !(await page.$('.soc-wait [role=alert]')), `${what}: ${said}`)
        expect((await files()).filter(([n]) => n.endsWith('.mp4')).length === 1, `${what} left ${JSON.stringify(await files())}`)
        return said
      }
      // Known beforehand, where the browser says so. (Chrome's estimate() is its usage + 10 GB whatever the quota.)
      await page.evaluate(() => { window.__go(); navigator.storage.estimate = async () => ({ quota: 1e6, usage: 9e5 }) })
      await share(2)
      await page.click('.soc-sheet >> text="See it"')
      room = await line('estimated')
      // Found out while writing: the quota really is too small for the clip.
      const used = await page.evaluate(async () => { delete navigator.storage.estimate; return (await navigator.storage.estimate()).usage })
      await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: used + 3e5 })
      await page.evaluate(() => window.__hold())   // or a quick failure takes the bar away unseen
      await page.click('.soc-wait button')
      await page.waitForSelector('.soc-wait [role=progressbar]')
      await page.evaluate(() => window.__go())
      expect(await line('written') === room, 'two lines for one thing')
      await cdp.send('Storage.overrideQuotaForOrigin', { origin })
      await page.click('.soc-wait button')
      await page.waitForSelector('.soc-lap video', { timeout: 60000 })
      expect((await files()).length === 4, `after the retry: ${JSON.stringify(await files())}`)
    })
    await step('the delete', async () => {
      await hash(page, id)
      await page.waitForSelector('.soc-lap video')
      await more(page)
      await page.click('.soc-acts >> text=Delete')
      await page.click('text=Delete for good?')
      await page.waitForFunction(() => location.hash === '#/me')
      let left
      for (let i = 0; i < 40 && (left = (await files()).filter(([n]) => n.startsWith(name))).length; i++) await page.waitForTimeout(50)
      expect(!left.length, `left in OPFS: ${JSON.stringify(left)}`)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    const worst = (a) => Math.max(...a.map((s) => Math.abs(off(s)))).toFixed(2)
    return `lap 3 (${lap}, across the seam) posted before its clip; ${facts.slice(7)}; closed under it: one line, made again; first frame ${first[0]} ms, again ${first[1]} ms; ` +
      `frame against the cursor's time: ${byHand.length} by hand within ${worst(byHand)}, ${played.length} playing within ${worst(played)} frames; "${room}"; deleted; 0 foreign requests`
  },

  // WEB-105. Two laps' videos side by side, locked to the same place on the track. The sample laps' videos are
  // drawn by the page, each frame carrying its number, so what is on the screen is read, not asked: at rest
  // each pane shows the very frame of its own lap clock; playing, clip B's frame is the one that belongs to
  // A's (the frames B's lap shows while A's shows this one), give or take one. Then slow motion, single
  // frames, the sound, my own shared lap beside theirs, the analysis page, and a phone.
  async 'social-side-by-side'(page) {
    const out = foreign(page)
    const READ = () => {
      const c = new OffscreenCanvas(320, 6), g = c.getContext('2d', { willReadFrequently: true })
      const videos = () => [...document.querySelectorAll('.soc-pane video')]
      window.__two = () => videos().map((v) => {
        g.drawImage(v, 0, v.videoHeight - 11, v.videoWidth, 8, 0, 0, 320, 6)
        const px = g.getImageData(0, 3, 320, 1).data
        return Array.from({ length: 16 }, (_, k) => (px[4 * (20 * k + 10)] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0)
      })
      window.__clocks = () => [...document.querySelectorAll('.soc-pane .now')].map((e) => { const [m, s] = e.textContent.split(' ')[0].split(':'); return Math.round(60000 * m + 1000 * s) })
      window.__rest = async () => {
        const until = performance.now() + 20000
        for (let still = 0, was = ''; still < 5;) {
          await new Promise((ok) => requestAnimationFrame(ok))
          const v = videos(), now = v.map((x) => x.currentTime).join()
          still = v.length === 2 && v.every((x) => x.paused && !x.seeking && x.readyState >= 2) && now === was ? still + 1 : 0
          was = now
          if (performance.now() > until) throw new Error(`the videos do not come to rest: ${v.map((x) => [x.paused, x.seeking, x.readyState, x.currentTime])}`)
        }
        return [window.__two(), window.__clocks()]
      }
    }
    // Frame k is on the screen from k/30 s of its lap on.
    const right = ([f, ms]) => f.every((k, i) => k === Math.floor((ms[i] * 30) / 1000 + 0.031) || k === Math.floor((ms[i] * 30) / 1000 - 0.031))
    const rest = async (what) => {
      const got = await page.evaluate(() => window.__rest())
      expect(right(got), `${what}: frames ${got[0]} at ${got[1]} ms, ${got[1].map((m) => Math.floor(m * 0.03))} expected`)
      return got
    }
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, second] = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a.map((x) => x.hash))
    const ms = await step('the sample videos, drawn', async () => {
      await hash(page, second)
      const t0 = Date.now()
      await page.waitForSelector('.soc-pair-on', { timeout: 60000 })
      const one = Date.now() - t0
      expect(await page.$eval('.soc-lap video', (v) => v.paused && v.muted), 'the video plays by itself, or with sound')
      await page.click('.soc-pair-on')
      await page.waitForFunction(() => document.querySelectorAll('.soc-pane video').length === 2, null, { timeout: 60000 })
      return one
    })
    await page.evaluate(READ)
    await step('at the start', () => rest('the start'))
    expect(await page.$$eval('.soc-pane video', (v) => v.every((x) => x.paused && x.muted)), 'a video plays by itself, or with sound')
    // The pairing itself, off the page: both lap clocks at each of the trace's 201 samples.
    const table = await step('the pairing', () => page.evaluate(async () => {
      const chart = document.querySelector('.soc-chart'), all = []
      const press = (key) => chart.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      const frame = () => new Promise((ok) => requestAnimationFrame(ok))
      press('ArrowRight'); await frame(); await frame(); press('Home')
      for (let i = 0; i <= 200; i++) {
        const want = String(Math.round((i / 200) * chart.ariaValueMax))
        while (chart.ariaValueNow !== want) await frame()
        // Each clock is its picture's (WEB-141): it is here once the seek is.
        const until = performance.now() + 5000, here = () => window.__clocks().every((v, k) => (i ? v > all[i - 1][k] : v === 0))
        while (!here() && performance.now() < until) await frame()
        all.push(window.__clocks())
        press('ArrowRight')
      }
      return all
    }))
    expect(table.length === 201 && table[0].every((v) => v === 0) && table.every((r, i) => !i || (r[0] > table[i - 1][0] && r[1] > table[i - 1][1])), `the pairing: ${JSON.stringify(table.slice(0, 3))}`)
    const other = (a) => {
      let i = table.findIndex((r) => r[0] > a) - 1
      if (i < 0) i = 199
      return table[i][1] + ((a - table[i][0]) / (table[i + 1][0] - table[i][0])) * (table[i + 1][1] - table[i][1])
    }
    /** How many frames B's is from those its lap shows while A's shows frame `a`: 0 is as good as two videos get. */
    const off = ([a, b]) => { const lo = Math.floor(other((a * 1000) / 30) * 0.03), hi = Math.floor(other(((a + 1) * 1000) / 30) * 0.03); return b < lo ? b - lo : b > hi ? b - hi : 0 }

    await step('five places by hand', async () => {
      for (const u of [90, 310, 525, 770, 940]) {
        await page.$eval('.soc-scrub', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, u)
        await page.waitForTimeout(30)
        const got = await rest(`at ${u / 10}%`)
        expect(off(got[0]) === 0, `at ${u / 10}%: frames ${got[0]}, off by ${off(got[0])}`)
      }
      // a fast drag: the last place wins, in both
      await page.$eval('.soc-scrub', async (e) => { for (let v = 940; v >= 100; v -= 12) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((ok) => requestAnimationFrame(ok)) } })
      await rest('after a drag')
    })
    const play = (forMs) => page.evaluate((forMs) => new Promise((ok) => {
      const all = [], t0 = performance.now(), v = document.querySelectorAll('.soc-pane video')
      const look = () => {
        if (v[0].currentTime > 0 && !v[0].paused) all.push([performance.now() - t0, ...window.__two(), v[1].playbackRate])
        if (performance.now() - t0 < forMs) requestAnimationFrame(look)
        else { document.querySelector('.soc-pair [aria-label=Pause]').click(); ok(all) }
      }
      requestAnimationFrame(look)
      document.querySelector('.soc-pair [aria-label=Play]').click()
    }), forMs)
    const judge = (all, what) => {
      const o = all.map((s) => Math.abs(off([s[1], s[2]])))
      const worst = Math.max(...o)
      expect(all.length > 20 && all.at(-1)[1] > all[0][1] + 10, `${what}: ${all.length} looks, frames ${all[0]?.[1]} to ${all.at(-1)?.[1]}`)
      if (process.env.EDGE_LOCK) console.log(what, all.map((s, i) => `${Math.round(s[0])}:${s[1]}/${s[2]}:${off([s[1], s[2]])}@${s[3].toFixed(2)}`).join(' '))
      expect(worst <= 1, `${what}: off by ${worst} frames; ${o.filter((x) => x > 1).length} of ${o.length} looks over 1`)
      return `${o.filter((x) => !x).length} of ${o.length} looks exact, ${worst} at most`
    }
    const real = await step('playing 5 s', async () => judge(await play(5000), 'playing'))
    await rest('paused after playing')
    const slow = await step('at 0.25x', async () => {
      await page.selectOption('.soc-pair [aria-label="Playback speed"]', '0.25')
      const all = await play(3000), said = judge(all, 'slow motion'), run = (all.at(-1)[1] - all[0][1]) / 30 / ((all.at(-1)[0] - all[0][0]) / 1000)
      expect(run > 0.15 && run < 0.35, `it ran at ${run.toFixed(2)}x`)
      return said
    })
    await step('one frame at a time', async () => {
      let [f] = await rest('before the steps')
      for (const n of [1, 1, -1, 1, -1, -1]) {
        await page.click(`.soc-pair [aria-label="One frame ${n > 0 ? 'on' : 'back'}"]`)
        await page.waitForTimeout(30)
        const [g] = await rest('after a step')
        expect(g[0] === f[0] + n && off(g) === 0, `a step of ${n} from frames ${f} came to ${g}`)
        f = g
      }
    })
    await step('one sound at a time', async () => {
      const muted = () => page.$$eval('.soc-pane video', (v) => v.map((x) => x.muted).join())
      for (const [s, want] of [['a', 'false,true'], ['b', 'true,false'], ['off', 'true,true']]) {
        await page.selectOption('.soc-pair [aria-label="Sound"]', s)
        await page.waitForFunction((w) => [...document.querySelectorAll('.soc-pane video')].map((x) => x.muted).join() === w, want).catch(() => {})
        expect(await muted() === want, `sound ${s}: muted ${await muted()}`)
      }
    })
    await step('kept, not drawn again', async () => {
      await page.reload()
      await page.waitForSelector('.soc-lap video', { timeout: 5000 })
      await page.click('.soc-pair-on')
      await page.waitForSelector('.soc-pane:nth-child(2) video', { timeout: 5000 })
      await page.click('.soc-pair-off')
      await page.waitForSelector('.soc-pair-on')
      expect(await page.$$eval('video', (v) => v.length) === 1, 'the second video stays')
    })
    const mine = await step('my own lap beside theirs', async () => {
      expect(await open(page, marked(), '?m') === 'laps', 'no laps')
      await step('Share', () => page.click('#nav >> text=Share lap'))
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
      const made = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 60000 })
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text="Done"')
      await made
      await hash(page, rec)
      await page.evaluate(() => { window.__on = 0; new MutationObserver((m) => { for (const { addedNodes } of m) for (const n of addedNodes) if (n.matches?.('.soc-pair-on') || n.querySelector?.('.soc-pair-on')) window.__on++ }).observe(document.body, { childList: true, subtree: true }) })
      await step('Compare', () => page.click('.soc-acts >> text=Compare with my lap'))
      await page.waitForFunction(() => document.querySelectorAll('.soc-pane video').length === 2, null, { timeout: 60000 })
      expect(await page.evaluate(() => window.__on) === 0, 'the two open by themselves, yet "Side by side" was there for a moment')
      await page.evaluate(READ)
      await page.press('.soc-chart', 'Home')
      await page.focus('.soc-chart')
      for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowRight')
      await page.waitForTimeout(30)
      const [f, ms] = await page.evaluate(() => window.__rest())
      expect(right([[f[0]], [ms[0]]]), `theirs: frame ${f[0]} at ${ms[0]} ms`)
      // mine is a recording's: its clock is the camera's, a frame's number the recording's; here, that it moved with them
      const t = await page.$$eval('.soc-pane video', (v) => v[1].currentTime * 1000)
      expect(Math.abs(t - ms[1]) < 70, `mine at ${t.toFixed(0)} ms of its clip, ${ms[1]} on its lap`)
      expect(await page.isVisible('.soc-pane:nth-child(2) >> text=Your lap'), 'my lap is not named')
      return text(page, '.soc-pair-d')
    })
    await step('on the analysis page', async () => {
      await page.click('text=Open in analysis')
      await page.waitForSelector('.soc-study .soc-pane:nth-child(2) video', { timeout: 20000 })
      await page.evaluate(READ)
      await page.press('.soc-chart', 'Shift+ArrowRight')
      await page.waitForTimeout(50)
      const [f, ms] = await page.evaluate(() => window.__rest())
      expect(ms[0] > 0 && right([[f[0]], [ms[0]]]), `theirs: frame ${f[0]} at ${ms[0]} ms`)
    })
    await step('on a phone', async () => {
      await page.setViewportSize({ width: 360, height: 740 })
      for (const h of [`${rec}/analysis`, second, null]) {
        if (h) await hash(page, h)
        if (h === second) await page.click('.soc-pair-on')
        if (h !== `${rec}/analysis`) {
          await page.waitForSelector('.soc-pane:nth-child(2) video')
          const y = await page.$$eval('.soc-pane', (p) => p.map((x) => x.getBoundingClientRect().y))
          expect(y[1] > y[0] + 100, `the two are not one over the other: ${y}`)
        } else await page.waitForSelector('.soc-study video')
        await page.waitForTimeout(150)
        await fits(page, h ?? 'side by side')
      }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `two sample videos drawn (the first in ${ms} ms), then kept; at rest both panes on their lap clock's own frame at 7 places; playing 5 s: ${real}; at 0.25x: ${slow}; single frames; one sound at a time; ` +
      `my shared lap beside the record (${mine}), on the analysis page and one over the other at 360 px; 0 foreign requests`
  },

  // WEB-107. Where the time goes, corner by corner: the rows, the straights and the lap add up in the figures printed;
  // the biggest loss is first, or the track's order; the table's arrival moves nothing, in either font; a row leads
  // the chart, the map and the video to its corner, plays it once at half speed and stops at its end, where the page's
  // own Δ has moved by the row's; so for two videos; against a lap of one's own the sentence and the order are about
  // that lap; and in the analysis.
  async 'social-corners'(page) {
    const out = foreign(page), thou = (t) => Math.round(+t.replace('−', '-') * 1000)
    const table = async () => {
      await page.waitForSelector('.soc-corners tbody tr')
      return page.$$eval('.soc-corners tbody tr', (r) => r.map((x) => ({ name: x.children[0].textContent, d: x.children[1].textContent, cells: [...x.children].slice(2, 6).map((c) => c.innerText.split(/\s+/)) })))
    }
    const judge = async (what, dir) => {
      await page.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
      const few = await table(), total = thou(await text(page, '.soc-legend b')), sum = (r) => r.slice(0, -1).reduce((s, x) => s + thou(x.d), 0)
      expect(few.length <= 8 && few.at(-1).name === 'Lap' && thou(few.at(-1).d) === total && sum(few) === total, `${what}: ${JSON.stringify(few)} do not sum to ${total}`)
      const more = await page.$('.soc-corners tr:not(.go) button')
      if (more) await more.click()
      const rows = await table(), cs = rows.slice(0, -2)
      expect(cs.length >= 7 && cs.every((r) => /^C\d+$/.test(r.name)) && rows.at(-2).name === 'Straights' && sum(rows) === total, `${what}: all of them do not sum to ${total}: ${JSON.stringify(rows)}`)
      expect(cs.every((r, i) => !i || dir * thou(r.d) <= dir * thou(cs[i - 1].d)), `${what}: not the biggest loss first: ${cs.map((r) => r.d)}`)
      expect(cs.every((r) => r.cells.length === 4 && r.cells.slice(0, 3).every((c) => c.length === 2 && c.every((v) => +v > 15 && +v < 170)) && r.cells[3].length === 2 && r.cells[3].every((v) => v === '—' || (+v > 0 && +v < 120))), `${what}: the figures ${JSON.stringify(cs)}`)
      await page.click('.soc-corners-head >> text=Track order')
      const order = (await table()).slice(0, -2).map((r) => r.name)
      expect(order.join() === order.map((_, i) => `C${i + 1}`).join(), `${what}: the track's order is ${order}`)
      await page.click('.soc-corners-head >> text=Biggest loss first')
      const line = await text(page, '.soc-takeaway')
      expect(line.length > 20 && line.endsWith('.'), `${what}: the sentence "${line}"`)
      // the seconds of its corners, off the table
      const said = line.match(/([\d.]+) s (?:of the [\d.]+ s .* loses is )?in (?:one|two|three) corners?, ([^:.]*?)(?:,? and wins|:|\.)/)
      if (said) {
        const named = said[2].match(/C\d+/g).reduce((s, c) => s + thou(cs.find((r) => r.name === c).d), 0)
        expect(Math.abs(Math.abs(named) / 1000 - +said[1]) < 0.0051, `${what}: "${line}", the table says ${named} ms`)
      }
      return { cs, line }
    }
    const said = () => page.getAttribute('.soc-chart', 'aria-valuetext'), delta = (t) => thou(t.match(/Δ ([+−][\d.]+)/)[1])
    /** The cursor on a canvas: how many of its pixels are the marker's colour, and the middle of them, CSS px. */
    const marker = (sel) => page.$eval(sel, (c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let n = 0, x = 0, y = 0
      for (let i = 0; i < d.length; i += 4) if (d[i] > 245 && Math.abs(d[i + 1] - 90) < 6 && Math.abs(d[i + 2] - 54) < 6) { n++; x += (i / 4) % c.width; y += Math.floor(i / 4 / c.width) }
      const k = c.clientWidth / c.width
      return { n, x: (k * x) / n, y: (k * y) / n, w: c.clientWidth }
    })
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const board = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a.map((x) => x.hash)), [rec, second] = board, last = board.at(-1)

    await step('its arrival moves nothing', async () => {
      const cold = await newPage()
      try {
        await cold.addInitScript(() => {
          window.__moved = []
          const f = new URLSearchParams(location.search).get('font')
          if (f) new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.style.setProperty('--font', f); o.disconnect() } }).observe(document, { childList: true })
          try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__moved.push(`${e.value.toFixed(4)} ${e.sources?.map((s) => s.node?.className || s.node?.nodeName).join()}`) }).observe({ type: 'layout-shift', buffered: true }) } catch { /* WebKit has none */ }
          const seen = window.__tall = new Set()
          const look = () => { const e = document.querySelector('.soc-corners'); if (e) seen.add(e.offsetHeight); requestAnimationFrame(look) }
          requestAnimationFrame(look)
        })
        for (const w of [360, 768, 1280]) for (const font of ['', WIDE]) {
          await cold.setViewportSize({ width: w, height: 2400 })   // all of it in the window: a shift out of sight is not counted
          await cold.goto(`${cold.base}?w=${w}&font=${encodeURIComponent(font)}${last}`)
          await cold.waitForSelector('.soc-corners tbody tr')
          await cold.waitForTimeout(200)
          const { moved, tall } = await cold.evaluate(() => ({ moved: window.__moved, tall: [...window.__tall] }))
          expect(!moved.length && tall.length === 1, `at ${w}${font && ', a wide font'}: ${tall.join(' then ')} px tall, moved ${moved.join(' | ')}`)
        }
      } finally { await cold.context().close() }
    })

    const plain = await step('against the record', async () => {
      await hash(page, last)
      const r = await judge('against the record', 1)
      // a row: the chart, the map and the words, by a click and by the keyboard
      const len = +(await page.getAttribute('.soc-chart', 'aria-valuemax')), places = []
      expect((await marker('.soc-lap-map canvas')).n === 0, 'a cursor before it is asked for')
      for (const [i, how] of [[0, 'click'], [2, 'Enter']]) {
        const row = `.soc-corners tr.go:nth-child(${i + 1})`
        how === 'click' ? await page.click(`${row} td:nth-child(3)`) : await page.press(`${row} button`, 'Enter')
        await page.waitForSelector(`${row}.now`)
        await page.waitForTimeout(50)
        const at = +(await page.getAttribute('.soc-chart', 'aria-valuenow')) / len, c = await marker('.soc-chart canvas'), m = await marker('.soc-lap-map canvas')
        expect(Math.abs((c.x - 38) / (c.w - 48) - at) < 0.006 && m.n > 20, `${how}: the chart's cursor at ${((c.x - 38) / (c.w - 48)).toFixed(3)} of the lap, ${at.toFixed(3)} said; ${m.n} px on the map`)
        places.push([at, m.x, m.y])
      }
      expect(Math.abs(places[0][0] - places[1][0]) > 0.02 && Math.hypot(places[0][1] - places[1][1], places[0][2] - places[1][2]) > 5, `two corners, one place: ${JSON.stringify(places)}`)
      return r
    })

    /** Clicks the first row and follows the video: the readout at once, each frame's rate, the readout at rest. */
    const watch = (videos) => page.evaluate(async (sel) => {
      // Where a video rests is read off its picture, a sample's frames having their numbers: WebKit's currentTime was 3 frames behind it.
      const c = new OffscreenCanvas(320, 6), g = c.getContext('2d', { willReadFrequently: true })
      const shown = (x) => { g.drawImage(x, 0, x.videoHeight - 11, x.videoWidth, 8, 0, 0, 320, 6); const px = g.getImageData(0, 3, 320, 1).data; return Array.from({ length: 16 }, (_, k) => (px[4 * (20 * k + 10)] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0) * 1000 / 30 }
      const v = [...document.querySelectorAll(sel)], frame = () => new Promise((ok) => requestAnimationFrame(ok)), chart = document.querySelector('.soc-chart')
      document.querySelector('.soc-corners tr.go button').click()
      while (!document.querySelector('.soc-corners tr.go').classList.contains('now')) await frame()
      const from = chart.getAttribute('aria-valuetext'), rates = new Set(), until = performance.now() + 60000
      while (v[0].paused) { await frame(); if (performance.now() > until) throw new Error('the video never played') }
      while (!v[0].paused) { rates.add(v[0].playbackRate); await frame(); if (performance.now() > until) throw new Error('the video never stopped') }
      for (let still = 0; still < 6;) { await frame(); still = v.every((x) => x.paused && !x.seeking) ? still + 1 : 0; if (performance.now() > until) throw new Error('no rest') }
      return { from, to: chart.getAttribute('aria-valuetext'), rates: [...rates], after: v[0].playbackRate, t: v.map(shown) }
    }, videos)
    const once = (got, row, what, after) => {
      const moved = delta(got.to) - delta(got.from)
      expect(got.rates.join() === '0.5' && got.after === after, `${what}: played at ${got.rates}, ${got.after} after`)
      expect(Math.abs(moved - thou(row.d)) <= 30 && parseInt(got.to) > parseInt(got.from) + 5, `${what}: from "${got.from}" to "${got.to}", the row says ${row.d}`)
    }
    await step('with its video', async () => {
      await hash(page, second)
      await page.waitForSelector('.soc-pair-on', { timeout: 60000 })
      const { cs } = await judge('with a video', 1)
      const got = await watch('.soc-lap video')
      once(got, cs[0], 'one video', 1)
      const clock = await page.$eval('.soc-controls .tnum', (e) => { const [m, s] = e.textContent.split(':'); return 60000 * m + 1000 * s })
      expect(Math.abs(got.t[0] - clock) < 40, `the video rests at ${got.t[0]} ms, the lap at ${clock}`)
      // moved meanwhile, it is an ordinary playing video again
      await page.click('.soc-corners tr.go button')
      await page.waitForFunction(() => { const v = document.querySelector('.soc-lap video'); return !v.paused && v.playbackRate === 0.5 })
      await page.press('.soc-chart', 'Home')
      await page.waitForFunction(() => { const v = document.querySelector('.soc-lap video'); return !v.paused && v.playbackRate === 1 }, null, { timeout: 5000 })
      await page.click('.soc-controls [aria-label=Pause]')
    })
    await step('two videos', async () => {
      await page.click('.soc-pair-on')
      await page.waitForFunction(() => { const v = [...document.querySelectorAll('.soc-pane video')]; return v.length === 2 && v.every((x) => x.readyState >= 2) }, null, { timeout: 60000 })
      await page.selectOption('.soc-pair [aria-label="Playback speed"]', '0.25')
      await page.waitForFunction(() => document.querySelector('.soc-pane video').playbackRate === 0.25)
      const got = await watch('.soc-pane video')
      once(got, (await table())[0], 'two videos', 0.25)
      const clocks = await page.$$eval('.soc-pane .now', (e) => e.map((x) => { const [m, s] = x.textContent.split(' ')[0].split(':'); return 60000 * m + 1000 * s }))
      expect(clocks.every((c, i) => Math.abs(c - got.t[i]) < 40), `at rest the videos are at ${got.t} ms, their laps at ${clocks}`)
    })

    const mine = await step('against a lap of the open recording', async () => {
      expect(await open(page, gp(), '?c') === 'laps', 'no laps')
      await hash(page, `${rec}/vs/open-2`)
      await page.waitForSelector('.soc-legend >> text=Your lap')
      const { line } = await judge('against mine', -1)
      expect(/your lap/i.test(line) && !/the record/.test(line), `the sentence is not about my lap: "${line}"`)
      await page.click('text=Open in analysis')
      await page.waitForSelector('.soc-study .soc-corners tbody tr')
      const total = thou(await page.$$eval('.soc-corners tbody tr', (r) => r.at(-1).children[1].textContent)), was = await said()
      expect(await text(page, '.soc-takeaway') === line && !(await page.$('.soc-corners .say')), `another sentence in the analysis: "${await text(page, '.soc-takeaway')}"`)
      await page.click('.soc-corners tr.go:nth-child(2) td:nth-child(2)')
      await page.waitForSelector('.soc-corners tr.go:nth-child(2).now')
      expect(await said() !== was, 'a row does not move the cursor of the analysis')
      await page.press('.soc-chart', 'End')
      expect(delta(await said()) === total, `the analysis' Δ at the line is "${await said()}", the table's lap ${total}`)
      return line
    })
    await step('every width', async () => {
      for (const w of [360, 768, 1280]) for (const h of [last, second, `${rec}/vs/open-2`, `${last}/analysis`, `${second}/analysis`]) {
        await page.setViewportSize({ width: w, height: 800 })
        await hash(page, h)
        await page.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
        await page.waitForTimeout(100)
        await fits(page, `${h} at ${w}`)
        const p = await page.$eval('.soc-corners', (e) => [e.querySelector('.soc-scroll').getBoundingClientRect().right, e.getBoundingClientRect().right])
        const head = await page.$eval('.soc-lap-head, .soc-study-head', (e) => e.clientWidth)
        expect(head > w * 0.75, `${h} at ${w}: its head is ${head} px wide`)
        expect(p[0] <= p[1], `${h} at ${w}: the table ends at ${p[0]}, its panel at ${p[1]}`)
      }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${plain.cs.length} corners and the straights sum to the lap ("${plain.line}"); against my lap: "${mine}"; the table's arrival moves nothing at 3 widths in 2 fonts; a row moves the chart, the map, one video and two, each played once at 0.5x to where the page's Δ has moved by the row's; in the analysis too; 0 foreign requests`
  },

  // WEB-107. A comment about one place on the lap: the sample ones are there, tagged, ringed on the trace at their
  // place and on the map; a click leads the cursor there; one's own is written from the cursor and from a corner's row,
  // kept over a reload, or freed of its place; and comments and laps kept before there were places open as they did.
  async 'social-pinned-comment'(page) {
    const out = foreign(page)
    /** Where the trace has rings: runs of pure white, which nothing else on that canvas is, as places on the lap. */
    const rings = () => page.$eval('.soc-chart canvas', (c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, cols = new Set(), k = c.clientWidth / c.width, out = []
      for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250 && d[i + 3] > 250) cols.add((i / 4) % c.width)
      for (const x of [...cols].sort((a, b) => a - b)) { const r = out.at(-1); r && x - r[1] < 7 / k ? (r[1] = x) : out.push([x, x]) }
      return out.map(([a, b]) => (k * (a + b) / 2 - 38) / (c.clientWidth - 48))
    })
    const pins = () => page.$$eval('.soc-comments .soc-pin', (b) => b.map((x) => x.textContent)), metresOf = (t) => +t.match(/(\d+) m$/)[1]
    const at = () => page.getAttribute('.soc-chart', 'aria-valuenow').then(Number)
    const map = () => page.$eval('.soc-lap-map canvas', (c) => c.toDataURL())
    const ringed = async (what) => {
      const len = +(await page.getAttribute('.soc-chart', 'aria-valuemax')), want = (await pins()).map((t) => metresOf(t) / len).sort((a, b) => a - b), got = await rings()
      expect(got.length === want.length && got.every((x, i) => Math.abs(x - want[i]) < 0.008), `${what}: rings at ${got.map((x) => x.toFixed(3))}, comments at ${want.map((x) => x.toFixed(3))}`)
    }
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, second] = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a.map((x) => x.hash))
    await step('the sample ones', async () => {
      await hash(page, rec)
      await page.waitForFunction(() => { const b = [...document.querySelectorAll('.soc-comments .soc-pin')]; return b.length === 2 && b.some((x) => /^C\d+ · \d+ m$/.test(x.textContent)) })
      expect(await page.$$eval('.soc-comments li', (l) => l.every((x) => /Sample/.test(x.querySelector('.soc-tag')?.textContent))), 'a sample comment without its tag')
      await page.waitForTimeout(50)
      await ringed('the sample comments')
      for (const i of [0, 1]) {
        const was = await map(), t = (await pins())[i]
        // by its text, then by its button from the keyboard
        i ? await page.locator('.soc-comments .soc-pin').nth(i).press('Enter') : await page.locator('.soc-comments .at').nth(i).click({ position: { x: 200, y: 20 } })
        await page.waitForFunction((m) => +document.querySelector('.soc-chart').getAttribute('aria-valuenow') === m, metresOf(t), { timeout: 5000 }).catch(async () => { throw new Error(`"${t}" led to ${await at()} m`) })
        await page.waitForTimeout(50)
        expect(await map() !== was, `the map did not follow "${t}"`)
      }
    })
    const own = await step('mine', async () => {
      await hash(page, second)
      await page.waitForSelector('.soc-corners tbody tr')
      expect(await page.isDisabled('.soc-here') && !(await pins()).length, 'a place before there is a cursor')
      const bare = await map()
      await page.press('.soc-chart', 'Home')
      for (let i = 0; i < 6; i++) await page.press('.soc-chart', 'Shift+ArrowRight')
      const here = await at()
      await page.click('.soc-here')
      expect(await page.evaluate(() => document.activeElement === document.querySelector('.soc-say input')), 'the comment is not ready to be typed')
      expect(metresOf((await text(page, '.soc-say .soc-pin')).replace(' ×', '')) === here, `at ${here} m the place is "${await text(page, '.soc-say .soc-pin')}"`)
      await page.keyboard.type('Still flat here')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-comments li:last-child .soc-pin')
      expect(!(await page.$('.soc-say .soc-pin')), 'the place stays for the next comment')
      const corner = await text(page, '.soc-corners tr.go:nth-child(1) th')
      await page.click('.soc-corners tr.go:nth-child(1) .say button')
      expect((await text(page, '.soc-say .soc-pin')).startsWith(`At ${corner} · `), `from ${corner}'s row: "${await text(page, '.soc-say .soc-pin')}"`)
      await page.keyboard.type('Turn in later')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelectorAll('.soc-comments .soc-pin').length === 2)
      // the place taken off again
      await page.click('.soc-corners tr.go:nth-child(2) .say button')
      await page.click('.soc-say .soc-pin')
      await page.keyboard.type('All of it, really')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('.soc-comments li:last-child p').textContent === 'All of it, really')
      const said = await pins()
      await page.reload()
      await page.waitForFunction((c) => [...document.querySelectorAll('.soc-comments .soc-pin')].some((x) => x.textContent.startsWith(c)), corner)
      expect((await pins()).join() === said.join() && said.length === 2, `after a reload: ${await pins()}, was ${said}`)
      await page.waitForTimeout(50)
      await ringed('my comments')
      expect(await map() !== bare, 'nothing on the map')
      await page.click('.soc-comments li:last-child')
      await page.click('.soc-comments .soc-pin >> nth=0')
      await page.waitForFunction((m) => +document.querySelector('.soc-chart').getAttribute('aria-valuenow') === m, here)
      return said
    })
    await step('comments kept by an older build', async () => {
      const put = (r) => page.evaluate((r) => new Promise((ok, no) => {
        const o = indexedDB.open('pacer')
        o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'); t.objectStore('social').put(r); t.oncomplete = () => { o.result.close(); ok() }; t.onerror = no }
      }), r)
      const id = second.replace('#/lap/', '')
      await put({ id: 'comment:old', comment: { id: 'old', postId: id, text: 'From before', createdAt: 1 } })
      await page.reload()
      await page.waitForFunction(() => document.querySelector('.soc-comments li p')?.textContent === 'From before')
      expect((await pins()).length === 2, 'the old comment has a place')
    })
    await step('every width', async () => {
      for (const w of [360, 768, 1280]) {
        await page.setViewportSize({ width: w, height: 800 })
        await page.click('.soc-corners tr.go:nth-child(1) .say button')
        await fits(page, `${second} at ${w}, a comment being written`)
      }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `two sample comments ringed at their places and followed by the cursor; mine at ${own.join(' and ')}, from the cursor and from a row, the same after a reload; one freed of its place; one from an older build still there; 0 foreign requests`
  },

  // WEB-117. One's own shared lap after its share: its words and tags changed by the keyboard; every rank, filter and card with it at
  // once; "edited" where it is shown; its time nowhere to be changed. Another's lap offers none of it.
  async 'social-edit-post'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'Edit Lane', who: 'public', caption: 'As shared' }), at = `#/lap/${id}`, lane = (await reader(page, 'kerb_heron')), track = await lane.evaluate((l) => [...document.querySelectorAll('.soc-card')].find((c) => c.querySelector(`a[href="${l}"]`)).querySelector('.soc-track').hash, at)
    await lane.close()
    const board = async (p, q) => { await linksTo(p, `${track}?${q}`, '.soc-board, .soc-panel .soc-empty', id); return p.evaluate((l) => !!document.querySelector(`.soc-board a[href="${l}"]`), at) }
    await hash(page, at)
    await more(page)
    const edit = page.locator('.soc-lap-head .soc-acts >> text=Edit…')
    await edit.waitFor()
    const was = await text(page, '.soc-tags .soc-tag'), time = await text(page, '.soc-hero')
    expect(!/edited/.test(await text(page, '.soc-by')), 'edited before it was')
    await edit.press('Enter')
    await page.waitForSelector('.soc-dialog input')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.soc-dialog', { state: 'detached' })
    expect(await edit.evaluate((e) => e === document.activeElement), 'Esc lost the focus')
    await edit.press('Enter')
    await page.waitForSelector('.soc-dialog input')
    expect((await page.$$('.soc-dialog input')).length === 1 && await page.inputValue('.soc-dialog input') === 'As shared' && /stay as they were driven/.test(await text(page, '.soc-dialog')), 'the sheet offers more than the words and tags')
    await fitsAll(page, (w) => `the sheet at ${w}`)
    const cls = was === 'Shifter' ? 'Junior' : 'Shifter'
    await page.fill('.soc-dialog input', 'Now <b>edited</b> & true')
    await page.locator('.soc-dialog select').nth(0).selectOption(cls)
    await page.locator('.soc-dialog select').nth(1).selectOption('Wet')
    expect(new RegExp(`count it as ${cls}`).test(await text(page, '.soc-dialog')), 'another class, and no word of the records')
    await page.locator('.soc-dialog input').press('Enter')
    await page.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'Now <b>edited</b> & true' && !document.querySelector('.soc-dialog'))
    const tags = await page.$$eval('.soc-lap-what .soc-tags .soc-tag', (t) => t.map((x) => x.textContent))
    expect(tags.includes(cls) && tags.includes('Wet') && !tags.includes('Dry') && /edited/.test(await text(page, '.soc-by')) && await text(page, '.soc-hero') === time, `after the edit: ${tags}, "${await text(page, '.soc-by')}"`)
    await hash(page, '#/')
    await page.waitForFunction(() => document.querySelector('.soc-card .soc-caption')?.textContent === 'Now <b>edited</b> & true')
    expect(/edited/.test(await text(page, '.soc-card .soc-by')), 'its card does not say so')
    await fitsAll(page, (w) => `its card at ${w}`)
    const other = await reader(page, 'kerb_heron')
    for (const p of [page, other]) {
      expect(await board(p, `class=${cls}`) && !(await board(p, `class=${was}`)), 'the leaderboards of the two classes')
      const card = async (c) => { await linksTo(p, `#/?class=${c}`, '.soc-card', id); return p.evaluate((l) => !!document.querySelector(`.soc-card a[href="${l}"]`), at) }
      expect(await card(cls) && !(await card(was)), 'Home under each class')
    }
    await other.goto(other.base + at)
    await other.waitForSelector('.soc-lap h1')
    expect(!(await other.$('.soc-lap-head .soc-fold')) && /edited/.test(await text(other, '.soc-by')), "another reader is offered an edit, or not told of one")
    // Only the words, then: Home stays where it was, with the new ones on the card.
    await page.goto(page.base + at)
    await page.waitForSelector('.soc-lap h1:focus')   // the page gives its heading the focus once: not between the button's and the key (WEB-136)
    await more(page)
    await edit.press('Enter')
    await page.waitForSelector('.soc-dialog input')
    await page.fill('.soc-dialog input', 'Again')
    await page.click('.soc-dialog >> text="Save"')
    await page.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'Again')
    await page.reload()
    await page.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'Again')
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return `the caption, ${was} → ${cls} and Wet, by the keyboard; "edited" on its page and card; both leaderboards and Home's filter follow, for another reader too; no time to change; 0 foreign requests`
  },

  // WEB-117. A thread: an answer, an answer to it, one's own words changed, a comment liked, one deleted with its answers and
  // brought back, and one of somebody else's on one's own lap deleted for good.
  async 'social-thread'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/lap/s9')
    await page.waitForSelector('.soc-comments li')
    const li = (t) => page.locator('.soc-comments li', { has: page.locator(`:scope > div > p:text-is("${t}")`) }), count = () => page.$$eval('.soc-comments li', (l) => l.length), n0 = await count()
    const head = (n) => page.waitForFunction((k) => document.querySelector('#soc-com')?.textContent === `${k} comment${k === 1 ? '' : 's'}` && document.querySelectorAll('.soc-comments li').length === k, n)
    const say = async (t) => { await page.keyboard.type(t); await page.keyboard.press('Enter'); await li(t).waitFor() }
    await page.focus('.soc-say input')
    await say('The <i>top</i>')
    const top = li('The <i>top</i>'), does = (l, name) => l.locator(':scope > div > .soc-does button', { hasText: new RegExp(`^${name}`) })
    await does(top, 'Reply').press('Enter')
    expect(/^Replying to/.test(await text(page, '.soc-say .soc-pin')) && await page.evaluate(() => document.activeElement === document.querySelector('.soc-say input')), 'Reply does not lead to the line to write in')
    await say('under it')
    expect(!(await page.$('.soc-say .soc-pin')) && await top.locator('ul li').count() === 1, 'the answer is not under what it answers')
    await does(li('under it'), 'Reply').click()
    await say('under it too')
    expect(await top.locator('ul li').count() === 2 && !(await page.$('.soc-comments ul ul')), 'an answer to an answer is deeper')
    // A sample driver's: to be answered and liked, not to be changed or deleted.
    const first = page.locator('.soc-comments > li').first()
    expect(await does(first, 'Edit').count() + await does(first, 'Delete').count() === 0, "another's comment offers an edit or a delete")
    await does(first, 'Like').click()
    await page.waitForFunction(() => document.querySelector('.soc-does [aria-pressed=true]')?.textContent === 'Like 1')
    // Esc leaves the words as they were; Enter keeps the new ones.
    await does(top, 'Edit').press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('.soc-rewrite input'))
    await page.keyboard.type('!')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.activeElement?.dataset.do === 'edit')
    expect(await top.count() === 1, 'Esc changed it')
    await does(top, 'Edit').press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('.soc-rewrite input'))
    await fitsAll(page, (w) => `a comment being changed at ${w}`)
    await page.fill('.soc-rewrite input', 'The new top')
    await page.keyboard.press('Enter')
    const now = li('The new top')
    await now.waitFor()
    expect(/· edited/.test(await now.locator(':scope > div > .note').allTextContents().then((t) => t.join(' '))), 'an edited comment does not say so')
    // Deleted at once, with its answers; the keyboard is on Undo; undone it is all there, also after a reload.
    await head(n0 + 3)
    await does(now, 'Delete').press('Enter')
    await head(n0)
    await page.waitForFunction(() => document.activeElement?.matches('.soc-toast button'))
    expect(/^Comment deleted, with 2 replies\./.test(await text(page, '.soc-toast')), `the toast: "${await text(page, '.soc-toast')}"`)
    await fitsAll(page, (w) => `the toast at ${w}`)
    const other = await reader(page, 'kerb_heron'), there = async (n) => { await other.goto(other.base + '#/lap/s9'); await other.reload(); await other.waitForSelector('.soc-comments li'); expect(await other.$$eval('.soc-comments li', (l) => l.length) === n, `to another reader there are ${await other.$$eval('.soc-comments li', (l) => l.length)}, not ${n}`) }
    await there(n0)
    await page.keyboard.press('Enter')
    await head(n0 + 3)
    expect(!(await page.$('.soc-toast p')), 'the toast stays after the undo')
    await page.reload()
    await head(n0 + 3)
    expect(await now.locator('ul li').count() === 2, 'after a reload the answers are not under it')
    // By the pointer, and left alone: the word goes by itself, the comment stays deleted.
    await does(li('under it'), 'Delete').click()
    await page.waitForSelector('.soc-toast p')
    await page.mouse.move(1, 1)
    await page.waitForSelector('.soc-toast p', { state: 'detached', timeout: 20000 })
    await page.reload()
    await head(n0 + 2)
    await there(n0 + 2)
    // On my own lap theirs is mine to delete.
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'My Lane', who: 'public' })
    await other.goto(other.base + `#/lap/${id}`)
    await other.waitForSelector('.soc-say input')
    await other.fill('.soc-say input', 'uninvited')
    await other.keyboard.press('Enter')
    await other.waitForSelector('.soc-comments li')
    await hash(page, `#/lap/${id}`)
    await li('uninvited').waitFor()
    expect(await does(li('uninvited'), 'Edit').count() === 0, "another's words are mine to change")
    await does(li('uninvited'), 'Delete').click()
    await head(0)
    await other.reload()
    await other.waitForFunction(() => document.querySelector('#soc-com')?.textContent === '0 comments')
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return 'an answer and one to it on one level; liked; changed with Enter, not with Esc, "edited"; deleted with its answers, undone from the keyboard, the same after a reload and for another reader; the word goes by itself; theirs on my lap deleted; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-117. `@` offers names, by the keyboard and the pointer; the name leads to the driver; who is named is told in Activity, once the
  // lap is theirs to see and never before. What is typed is text: a tag in it is letters.
  async 'social-mentions'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'Quiet Lane', who: 'private', caption: 'With @kerb_heron <img src=x onerror=alert(1)>' })
    await hash(page, `#/lap/${id}`)
    await page.waitForSelector('.soc-lap .soc-caption')
    expect(await text(page, '.soc-caption') === 'With @kerb_heron <img src=x onerror=alert(1)>' && !(await page.$('.soc-caption img')) && await page.getAttribute('.soc-caption a', 'href') === '#/u/kerb_heron', `the caption: ${await page.innerHTML('.soc-caption')}`)
    const names = () => page.$$eval('.soc-say [role=option]', (l) => l.map((x) => x.querySelector('.note').textContent))
    const field = page.locator('.soc-say input'), offered = (h) => page.waitForFunction((x) => document.querySelector('.soc-say [role=option][aria-selected=true] .note')?.textContent === x, h)
    await field.click()
    await page.keyboard.type('mail me@ke, or ask @')
    await page.waitForFunction(() => document.querySelectorAll('.soc-say [role=option]').length === 5)
    await fitsAll(page, (w) => `the names offered at ${w}`)
    const five = await names()
    expect(!five.includes('@you'), 'I am offered to myself')
    await page.keyboard.press('ArrowDown')
    await offered(five[1])
    expect(await field.evaluate((e) => e.getAttribute('aria-expanded') === 'true' && document.getElementById(e.getAttribute('aria-activedescendant'))?.getAttribute('aria-selected') === 'true'), 'a screen reader is not told which name is chosen')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.soc-say [role=option]'))
    expect(await field.inputValue() === 'mail me@ke, or ask @', 'Esc took what was typed')
    await page.keyboard.type('KERB')
    await offered('@kerb_heron')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.soc-say input').value === 'mail me@ke, or ask @kerb_heron ')
    expect(!(await page.$('.soc-comments li')), 'the Enter that took a name sent the comment')
    await page.keyboard.type('<b>now</b>')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.soc-comments li')
    expect(await text(page, '.soc-comments li p') === 'mail me@ke, or ask @kerb_heron <b>now</b>' && await page.$$eval('.soc-comments li p a', (a) => a.map((x) => x.textContent).join()) === '@kerb_heron' && !(await page.$('.soc-comments li p b')), `the comment: ${await page.innerHTML('.soc-comments li p')}`)
    // In the sheet Esc closes the names, not the sheet; the pointer takes one.
    await more(page)
    await page.click('.soc-lap-head .soc-acts >> text=Edit…')
    await page.fill('.soc-dialog input', '')
    await page.locator('.soc-dialog input').pressSequentially('To @kerb')
    await page.waitForSelector('.soc-dialog [role=option]')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.querySelector('.soc-dialog input')?.getAttribute('aria-expanded') === 'false').catch(() => { throw new Error('Esc closed the sheet with the names') })
    await page.keyboard.type('_')
    await page.click('.soc-dialog [role=option]')
    await page.waitForFunction(() => document.querySelector('.soc-dialog input').value === 'To @kerb_heron ')
    await page.click('.soc-dialog >> text="Save"')
    await page.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'To @kerb_heron')

    // A private lap is no news; opened, it is, and each item leads to it.
    const other = await reader(page, 'kerb_heron')
    const told = async () => { await other.goto(other.base + '#/activity'); await other.reload(); await other.waitForSelector('.soc-activity ol, .soc-activity .soc-empty'); return other.$$eval('.soc-activity li p', (l) => l.map((x) => x.textContent).filter((t) => /mentioned you/.test(t))) }
    expect((await told()).length === 0, `told of a private lap: ${await told()}`)
    await more(page)
    await page.selectOption('.soc-lap-head select[aria-label="Who can see it"]', 'public')
    await page.waitForFunction(() => !/Only me/.test(document.querySelector('.soc-lap-what').textContent))
    const items = await told()
    expect(items.length === 2 && items.some((t) => /“To @kerb_heron”/.test(t)) && items.some((t) => /“mail me@ke/.test(t)), `told: ${items}`)
    await fitsAll(other, (w) => `Activity at ${w}`)
    await other.click('.soc-activity li:has-text("mentioned you") p a >> nth=1')
    await other.waitForSelector('.soc-comments li')
    // They answer me, by name: one item.
    await other.click('.soc-does >> text=Reply')
    await other.keyboard.type('hi @you')
    await other.waitForSelector('.soc-say [role=option]')
    await other.keyboard.press('Enter')
    await other.waitForFunction(() => document.querySelectorAll('.soc-comments li').length === 2)
    await hash(page, '#/activity')
    await page.waitForFunction(() => [...document.querySelectorAll('.soc-activity li p')].filter((x) => /hi @you/.test(x.textContent)).length === 1)
    await hash(page, `#/lap/${id}`)
    await page.click('.soc-comments li p a >> nth=0')
    await page.waitForFunction(() => location.hash === '#/u/kerb_heron' && document.querySelector('.soc-profile-head'))
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return 'five names at "@", none in an address; chosen with ↓ and Enter, closed with Esc, taken with the pointer; a link each, tags are letters; told of a private lap: nothing, once it is open: twice; an answer is told once; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-120. "Learn this lap", from its page: a step for each corner, in the order and with the figures of the lap page's
  // own table; by button, key and finger; the corner in the address; both videos round and round the stretch and no
  // further, at rest until Play and playing on into the next step; corners marked, kept and listed under Saved; without a
  // lap of one's own, theirs alone.
  async 'social-learn'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, who] = await page.$$eval('.soc-board tbody tr', (r) => [r[0].querySelector('a[href^="#/lap/"]').hash.slice(6), r[1].querySelector('a[href^="#/u/"]').hash.slice(4)])
    const name = (p = page) => p.$eval('.soc-step h2', (e) => e.textContent)
    const on = (p, c) => p.waitForFunction((x) => document.querySelector('.soc-step h2')?.textContent.startsWith(`${x} `), c)
    const order = (p) => p.$$eval('.soc-steps nav button', (b) => b.map((x) => x.textContent))

    await step('no lap of my own: theirs alone', async () => {
      await hash(page, `#/lap/${rec}`)
      await page.click('.soc-acts >> text=Learn this lap')
      await page.waitForSelector('.soc-lead')
      expect(/You have no lap here/.test(await text(page, '.soc-learn-head')) && !(await page.$('.soc-steps .soc-filter')) && !(await page.$('.soc-against')), 'nothing to compare with, and still it is offered')
      const o = await order(page), said = await page.$$eval('.soc-facts dd', (d) => d.map((x) => x.textContent))
      expect(o.join() === o.map((_, i) => `C${i + 1}`).join() && o.length >= 8, `the order ${o}`)
      expect(said.length === 5 && said.every((x) => !/you|undefined|NaN/.test(x)) && / s from entry to exit\.$/.test(await text(page, '.soc-lead')), `one lap's facts: ${said.join(' | ')}`)
      await drawn(page, '.soc-learn .soc-lap-map canvas', 8, 'the map of one line')
      await drawn(page, '.soc-learn .soc-chart canvas', 8, 'the chart of one lap')
    })

    const p = await reader(page, who), rows = await step('the lap page\'s table', async () => {
      await hash(p, `#/lap/${rec}`)
      await p.click('.soc-acts >> text=Compare with my lap')
      const mine = await p.waitForFunction(() => location.hash.split('/vs/')[1]).then((h) => h.jsonValue())
      await p.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
      const more = await p.$('.soc-corners tr:not(.go) button')
      if (more) await more.click()
      const r = await p.$$eval('.soc-corners tbody tr.go', (r) => r.map((x) => ({ name: x.children[0].textContent, d: x.children[1].textContent, cells: [...x.children].slice(2, 6).map((c) => c.innerText.split(/\s+/)) })))
      await p.click('.soc-acts >> text=Learn this lap')
      await p.waitForSelector('.soc-steps .soc-filter')
      expect((await p.evaluate(() => location.hash)).startsWith(`#/learn/${rec}/vs/${mine}`), `the walk is at ${await p.evaluate(() => location.hash)}`)
      return r
    })
    await step('the order and the figures are the table\'s', async () => {
      expect((await order(p)).join() === rows.map((r) => r.name).join(), `the steps ${await order(p)}, the table ${rows.map((r) => r.name)}`)
      for (const [i, r] of rows.entries()) {
        await on(p, r.name)
        expect(await name(p) === `${r.name} ${i + 1} of ${rows.length}`, `step ${i + 1} is ${await name(p)}`)
        const facts = await p.$$eval('.soc-facts dl > div', (d) => Object.fromEntries(d.map((x) => [x.children[0].textContent, x.children[1].textContent])))
        const [t, u] = facts.Time.match(/[\d.]+(?= s)/g).map((x) => Math.round(1000 * x))
        expect(t - u === thouOf(r.d), `${r.name}: "${facts.Time}", the table says ${r.d}`)
        for (const [k, c] of [['Entry', 0], ['Slowest', 1], ['Exit', 2]]) {
          const [a, b] = facts[k].match(/\d+/g)
          expect([a, b].sort().join() === [...r.cells[c]].sort().join(), `${r.name}, ${k}: "${facts[k]}", the table says ${r.cells[c]}`)
        }
        const lost = await text(p, '.soc-lead')
        expect(Math.abs(thouOf(r.d)) < 5 ? /same time/.test(lost) : lost.includes(`${(Math.round(Math.abs(thouOf(r.d)) / 10) / 100).toFixed(2)} s`) && /lose/.test(lost) === thouOf(r.d) < 0, `${r.name}: "${lost}", the table says ${r.d}`)
        if (i < rows.length - 1) await p.click('.soc-turn >> text=Next')
      }
      expect(await p.getAttribute('.soc-turn >> text=Next', 'aria-disabled') === 'true', 'a step after the last')
    })
    await step('keys, a finger, the address', async () => {
      await p.click('.soc-steps >> text="Track order"')
      expect((await order(p)).join() === rows.map((_, i) => `C${i + 1}`).join(), `the track's order: ${await order(p)}`)
      await p.click('.soc-steps nav >> text="C3"')
      await on(p, 'C3')
      for (const [k, c] of [['ArrowRight', 'C4'], ['n', 'C5'], ['ArrowLeft', 'C4'], ['p', 'C3']]) { await p.keyboard.press(k); await on(p, c) }
      // on the chart the arrows are the cursor's
      const was = await p.getAttribute('.soc-chart', 'aria-valuenow')
      await p.press('.soc-chart', 'ArrowRight')
      await p.waitForFunction((v) => document.querySelector('.soc-chart').getAttribute('aria-valuenow') !== v, was)
      expect((await name(p)).startsWith('C3'), 'the cursor turned the page')
      const swipe = (sel, dx, dy) => p.$eval(sel, (e, [dx, dy]) => {
        const at = (type, x, y) => e.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: x, clientY: y }))
        at('pointerdown', 200, 300); at('pointermove', 200 + dx, 300 + dy); at('pointerup', 200 + dx, 300 + dy)
      }, [dx, dy])
      await swipe('.soc-lap-map', -90, 10); await on(p, 'C4')
      await swipe('.soc-lap-map', 90, 10); await on(p, 'C3')
      await swipe('.soc-lap-map', -90, 80)   // a scroll, slanting
      await swipe('.soc-lap-map', -30, 0)
      await p.waitForTimeout(80)
      expect((await name(p)).startsWith('C3'), `a scroll turned the page to ${await name(p)}`)
      await p.click('.soc-steps nav >> text="C6"')
      await on(p, 'C6')
      expect((await p.evaluate(() => location.hash)).endsWith('?c=6'), `the address ${await p.evaluate(() => location.hash)}`)
      await p.reload()
      await on(p, 'C6')
    })
    const loops = await step('both videos, round and round', async () => {
      await p.waitForFunction(() => { const v = [...document.querySelectorAll('.soc-pane video')]; return v.length === 2 && v.every((x) => x.readyState >= 2 && !x.seeking && x.currentTime > 0) }, null, { timeout: 60000 })
      expect(await p.$$eval('.soc-pane video', (v) => v.every((x) => x.paused)), 'a video plays by itself')
      const turns = () => p.evaluate(async () => {
        const v = document.querySelector('.soc-pane video'), s = document.querySelector('.soc-scrub'), all = [], until = performance.now() + 40000
        let back = 0
        while (back < 2) {
          await new Promise((ok) => requestAnimationFrame(ok))
          if (v.seeking) continue
          if (all.length && v.currentTime < all.at(-1) - 0.3) back++
          all.push(v.currentTime)
          if (performance.now() > until) throw new Error(`${back} times round after 40 s, ${v.paused ? 'paused' : 'playing'} at ${v.currentTime}`)
        }
        return { lo: Math.min(...all), hi: Math.max(...all), end: v.duration, scrub: [+s.min, +s.max] }
      })
      await p.click('.soc-pair button[aria-label^="Play"]')
      const a = await turns()
      expect(a.hi - a.lo > 1 && a.hi - a.lo < 0.45 * a.end, `C6 plays ${a.lo.toFixed(2)} to ${a.hi.toFixed(2)} s of ${a.end}`)
      await p.click('.soc-steps nav >> text="C8"')
      await p.waitForFunction((hi) => { const v = document.querySelector('.soc-pane video'); return !v.paused && !v.seeking && v.currentTime > hi }, a.hi + 0.3)
      const b = await turns()
      expect(b.lo > a.hi - 1 && b.scrub[0] > a.scrub[0], `C8 plays ${b.lo.toFixed(2)} to ${b.hi.toFixed(2)} s, C6 to ${a.hi.toFixed(2)}`)
      await p.click('.soc-pair button[aria-label^="Pause"]')
      return [a, b]
    })
    await step('marked as tried, and listed', async () => {
      const mark = async (c) => { await p.click(`.soc-steps nav button >> text=/^${c}$/`); await on(p, c); await p.click('.soc-tried'); await p.waitForSelector('.soc-tried[aria-pressed=true]'); await p.waitForSelector(`.soc-steps nav button.done >> text=${c}`) }
      await mark('C2'); await mark('C5')
      await p.waitForTimeout(50)
      await p.reload()
      await p.waitForSelector('.soc-tried[aria-pressed=true]')
      expect(await p.$$eval('.soc-steps nav .done', (b) => b.map((x) => x.textContent).sort().join()) === 'C2,C5', 'the marks after a reload')
      await hash(p, '#/me?saved')
      await p.waitForSelector('.soc-studied li')
      expect(await p.$$eval('.soc-studied li a', (a) => a.map((x) => x.hash).join()) === `#/learn/${rec}` && (await text(p, '.soc-studied li')).includes(`2 of ${rows.length} corners tried`), `Studying: ${await text(p, '.soc-studied')}`)
      for (const w of [360, 768, 1280]) { await p.bringToFront(); await sized(p, w); await fits(p, `Saved at ${w}, a lap being studied`) }
      await p.click('.soc-studied li a')
      for (const c of ['C2', 'C5']) { await p.waitForSelector('.soc-lead'); await p.click(`.soc-steps nav button >> text=/^${c}$/`); await on(p, c); await p.click('.soc-tried'); await p.waitForSelector('.soc-tried[aria-pressed=false]') }
      await p.waitForTimeout(50)
      await hash(p, '#/me?saved')
      await p.waitForSelector('.soc-profile .soc-empty, .soc-profile .soc-tile')
      expect(!(await p.$('.soc-studied')), 'no corner marked, and still studied')
    })
    await step('every width', async () => {
      await hash(p, `#/learn/${rec}`)
      await p.waitForSelector('.soc-pair video', { timeout: 60000 })
      for (const w of [360, 768, 1280]) { await p.bringToFront(); await sized(p, w); await fits(p, `the walk at ${w}`) }
    })
    expect(!out.length && !p.out.length, `requests beyond the origin: ${[...out, ...p.out].join(' ')}`)
    return `${rows.length} steps in the table's order with its figures; buttons, keys, a finger, the address; two videos round C6 (${loops[0].lo.toFixed(1)}–${loops[0].hi.toFixed(1)} s) and on into C8 (${loops[1].lo.toFixed(1)}–${loops[1].hi.toFixed(1)} s); marks kept and listed under Saved; one lap alone; 0 foreign requests`
  },

  // WEB-120. The driver's notes: written on their own lap at a corner, read by who learns from it at that corner alone, a
  // pinned comment on the lap's page; the keys that turn the page do not while one is typed; what others say is not a note.
  async 'social-learn-notes'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, by, other] = await page.$$eval('.soc-board tbody tr', (r) => [r[0].querySelector('a[href^="#/lap/"]').hash.slice(6), ...[0, 1].map((i) => r[i].querySelector('a[href^="#/u/"]').hash.slice(4))])
    const p = await reader(page, by), at = async (q, c) => { await q.waitForSelector('.soc-lead'); await q.click(`.soc-steps nav button >> text=/^${c}$/`); await q.waitForFunction((x) => document.querySelector('.soc-step h2').textContent.startsWith(`${x} `), c) }
    const notes = (q) => q.$$eval('.soc-notes [data-id] > p', (l) => l.map((x) => x.firstChild.data))
    await step('written on one\'s own lap', async () => {
      await hash(p, `#/lap/${rec}`)
      await p.click('.soc-acts >> text=Notes by corner')
      await at(p, 'C4')
      expect(!(await p.$('.soc-tried')), 'one\'s own lap, to be tried')
      await p.focus('.soc-notes input')
      await p.keyboard.type('no pain, no gain')
      await p.keyboard.press('ArrowLeft')
      await p.waitForTimeout(50)
      expect(/^C4 /.test(await text(p, '.soc-step h2')) && await p.inputValue('.soc-notes input') === 'no pain, no gain', 'typing turned the page')
      await p.fill('.soc-notes input', 'Brake at the 50 board')
      await p.keyboard.press('Enter')
      await p.waitForSelector('.soc-notes [data-id] > p')
      expect((await notes(p)).join() === 'Brake at the 50 board' && await p.inputValue('.soc-notes input') === '', `the notes on C4: ${await notes(p)}`)
      for (const w of [360, 768, 1280]) { await p.bringToFront(); await sized(p, w); await fits(p, `my notes at ${w}`) }
      await at(p, 'C5')
      expect(!(await notes(p)).length, 'C4\'s note on C5')
      // WEB-137: a note half written is there again when its corner is, and nowhere else.
      await p.fill('.soc-notes input', 'Half a no')
      await at(p, 'C4')
      expect(await p.inputValue('.soc-notes input') === '', 'C5\'s words on C4')
      await at(p, 'C5')
      expect(await p.inputValue('.soc-notes input') === 'Half a no', 'a note half written went as another corner was looked at')
      await p.fill('.soc-notes input', '')
    })
    await step('changed, deleted and brought back', async () => {
      const said = (t) => p.waitForFunction((x) => [...document.querySelectorAll('.soc-notes [data-id] > p')].map((e) => e.firstChild.data).join() === x, t)
      await at(p, 'C4')
      await p.locator('.soc-notes >> text="Edit"').press('Enter')
      await p.waitForFunction(() => document.activeElement?.matches('.soc-rewrite input'))
      await p.fill('.soc-rewrite input', 'Brake at the 60 board')
      await p.keyboard.press('Enter')
      await said('Brake at the 60 board')
      // the focus goes back to "Edit" a frame later: before that, an Enter on "Delete" could land there
      await p.waitForFunction(() => document.activeElement?.textContent === 'Edit')
      expect(/· edited/.test(await text(p, '.soc-notes')), 'a changed note does not say so')
      await p.locator('.soc-notes >> text="Delete"').press('Enter')
      await said('')
      await p.waitForFunction(() => document.activeElement?.matches('.soc-toast button'))
      await fitsAll(p, (w) => `the toast at ${w}`)
      await p.keyboard.press('Enter')
      await said('Brake at the 60 board')
      await p.reload()
      await at(p, 'C4')
      await said('Brake at the 60 board')
      await p.locator('.soc-notes >> text="Edit"').click()
      await p.fill('.soc-rewrite input', 'Brake at the 50 board')
      await p.click('.soc-rewrite >> text="Save"')
      await said('Brake at the 50 board')
    })
    await step('a pinned comment', async () => {
      await hash(p, `#/lap/${rec}`)
      await p.waitForFunction(() => [...document.querySelectorAll('.soc-comments li')].some((l) => l.textContent.includes('Brake at the 50 board') && /^C4 · \d+ m$/.test(l.querySelector('.soc-pin')?.textContent)))
    })
    const q = await reader(page, other)
    await step('read by who learns from it', async () => {
      await hash(q, `#/learn/${rec}`)
      await at(q, 'C4')
      expect((await notes(q)).join() === 'Brake at the 50 board' && !(await q.$('.soc-notes input')), `the reader sees ${await notes(q)}`)
      await at(q, 'C5')
      expect(!(await q.$('.soc-notes')), 'an empty box for notes')
      // what somebody else pins to a corner is a comment, no note of the driver's
      await hash(q, `#/lap/${rec}`)
      await q.click('.soc-acts >> text=Compare with my lap')
      await q.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
      const c = await q.$eval('.soc-corners tr.go th', (e) => e.textContent)
      await q.click('.soc-corners tr.go .say button')
      await q.keyboard.type('I lift here')
      await q.keyboard.press('Enter')
      await q.waitForSelector('.soc-comments >> text=I lift here')
      await hash(q, `#/learn/${rec}`)
      await at(q, c)
      expect(!(await notes(q)).includes('I lift here'), 'a reader\'s comment among the driver\'s notes')
    })
    await step('blocked: gone', async () => {
      await hash(q, `#/lap/${rec}`)
      await q.waitForSelector('.soc-lap-head')
      await moderate(q, '.soc-lap-head .soc-more-act')
      await q.click('.soc-mod li button:has-text("Block")')
      await q.click('.soc-mod li button:has-text("for sure?")')
      await q.waitForSelector('.soc-lap', { state: 'detached' })
      await q.goto(`${q.base}#/learn/${rec}`)
      await q.reload()
      await q.waitForFunction(() => !document.querySelector('[aria-busy=true]') && /not here|gone|no longer|isn't|not found/i.test(document.querySelector('#social')?.textContent ?? ''))
      expect(!(await q.$('.soc-learn')), 'a blocked driver\'s lap to learn from')
    })
    expect(!out.length && !p.out.length && !q.out.length, 'requests beyond the origin')
    return 'a note on C4 by the driver, a pinned comment on the lap\'s page, read at C4 alone by another; changed, deleted and undone beside the corner; typing turns no page; another\'s comment is none; a blocked driver\'s lap is gone; 0 foreign requests'
  },

  // WEB-120. The laps that do not lend themselves: no corner, a GPS dropout in one, the other way round, a comparison that
  // is not there. A plain line each, and never a figure made up. Two laps of a synthetic recording, their telemetry edited.
  async 'social-learn-hard'(page) {
    const out = foreign(page)
    await page.goto(`${page.base}#/me`)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id: a } = await shareLap(page, 2, { name: 'Kink End' }), { id: b } = await shareLap(page, 3, { track: 'Kink End' })
    const edit = (id, how) => page.evaluate(([id, how]) => new Promise((ok, no) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => {
        const s = o.result.transaction('social', 'readwrite').objectStore('social'), k = `~tele:${id}`
        s.get(k).onsuccess = (e) => {
          const r = e.target.result, l = (window.__was ??= {})[id] ??= structuredClone(r.telemetry), n = structuredClone(l), last = l.t.length - 1
          if (how === 'turned') { n.t = [...l.t].reverse().map((v) => l.t[last] - v); for (const c of ['speed', 'x', 'y']) n[c].reverse() }
          if (how === 'straight') { n.x = l.x.map((_, i) => 2 * i); n.y = l.y.map(() => 0) }
          if (Array.isArray(how)) { const [i, j] = how; for (const c of ['t', 'x', 'y', 'speed']) for (let q = i + 1; q < j; q++) n[c][q] = +(l[c][i] + ((l[c][j] - l[c][i]) * (q - i)) / (j - i)).toFixed({ t: 3, speed: 2 }[c] ?? 1) }
          s.put({ ...r, telemetry: n })
        }
        s.transaction.oncomplete = () => { o.result.close(); ok() }
        s.transaction.onerror = no
      }
    }), [id, how])
    const show = async (h) => { await hash(page, '#/me'); await page.waitForSelector('.soc-profile'); await hash(page, h); await page.waitForSelector('.soc-learn:not([aria-busy])') }
    const head = () => text(page, '.soc-learn-head')
    const whole = await step('as they are', async () => {
      await show(`#/learn/${a}/vs/${b}?c=2`)
      expect(!(await page.$$('.soc-learn-head > .note')).length && (await page.$$('.soc-facts dl > div')).length === 5, `two good laps: ${await head()}`)
      return { corners: (await page.$$('.soc-steps nav button')).length, note: await text(page, '.soc-lead') }
    })
    await step('a GPS dropout in a corner', async () => {
      // the part of the lap C2 is in, read off its page
      await hash(page, `#/lap/${a}/vs/${b}`)
      await page.waitForSelector('.soc-corners[aria-busy=false] tbody tr.go')
      if (await page.$('.soc-corners tr:not(.go) button')) await page.click('.soc-corners tr:not(.go) button')
      await page.click('.soc-corners-head >> text=Track order')
      await page.click('.soc-corners tr.go:nth-child(2) td:nth-child(3)')
      await page.waitForSelector('.soc-corners tr.now')
      const [from, len] = await page.$eval('.soc-chart', (c) => [+c.getAttribute('aria-valuenow'), +c.getAttribute('aria-valuemax')])
      const i = Math.round((800 * from) / len)
      await edit(b, [i, i + 40])
      await show(`#/learn/${a}/vs/${b}?c=2`)
      expect(/^C2: The GPS dropped out here on your lap, so there are no figures\.$|^C2: The GPS dropped out here on this lap/.test(await text(page, '.soc-lead')) && !(await page.$('.soc-facts dl')), `with the GPS away: "${await text(page, '.soc-lead')}"`)
      expect((await page.$$eval('.soc-steps nav button', (x) => x.map((e) => e.textContent))).at(-1) === 'C2', 'a corner whose loss is not known is not the last')
      await page.click('.soc-steps nav button >> nth=0')
      await page.waitForSelector('.soc-facts dl')
      await drawn(page, '.soc-learn .soc-lap-map canvas', 8, 'the map')
    })
    await step('the other way round', async () => {
      await edit(b, 'turned')
      await show(`#/learn/${a}/vs/${b}`)
      expect(/goes round the other way, so the two are not compared/.test(await head()) && !(await page.$('.soc-steps .soc-filter')) && !/ you |lose/.test(await text(page, '.soc-learn')), `my lap turned about: ${await head()}`)
      await show(`#/learn/${b}`)
      expect(/other way than the track's outline/.test(await head()) && (await page.$$('.soc-steps nav button')).length > 0, `the lap turned about: ${await head()}`)
    })
    await step('no corner', async () => {
      await edit(a, 'straight')
      await page.evaluate(() => new Promise((ok) => {
        const o = indexedDB.open('pacer')
        o.onsuccess = () => {
          const s = o.result.transaction('social', 'readwrite').objectStore('social')
          s.getAll().onsuccess = (e) => { for (const r of e.target.result) if (r.track?.name === 'Kink End') s.put({ ...r, track: { ...r.track, outline: Array.from({ length: 200 }, (_, i) => [8 * i, 0]) } }); s.put({ id: 'rev', rev: crypto.randomUUID() }) }
          s.transaction.oncomplete = () => { o.result.close(); ok() }
        }
      }))
      await show(`#/learn/${a}`)
      expect(/^No corner stands out on this lap's line/.test(await text(page, '.soc-none')) && !(await page.$('.soc-step')) && !(await page.$('.soc-learn canvas')), `a straight: ${await text(page, '.soc-learn')}`)
      await fits(page, 'a lap with no corner')
    })
    await step('a comparison that is not there', async () => {
      await show('#/learn/s4/vs/no-such-lap')
      expect(/is not one of yours here, so this is one lap alone/.test(await head()) && (await page.$$('.soc-facts dl > div')).length === 5, `vs no lap: ${await head()}`)
      await hash(page, '#/learn/no-such-lap')
      await page.waitForFunction(() => !document.querySelector('.soc-learn') && document.querySelector('#social').textContent.length > 20)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${whole.corners} corners as they are; a dropout in C2 has a line, no figures, and is last; a lap the other way round is not compared, or has its own corners; a straight has none; a comparison that is not there; 0 foreign requests`
  },
  // WEB-125, met on a real recording: its last corner ends at the finish line, so the stretch to learn ends with the clip. Both
  // videos then stop at their ends, and went on from the start of the lap instead of the corner's.
  async 'social-learn-line-corner'(page) {
    const out = foreign(page)
    expect(await open(page, lineCorner(), '?lc') === 'laps', 'no laps')
    const ids = []
    for (const n of [2, 3]) {
      const made = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 60000 })
      ids.push((await shareLap(page, n, n === 2 ? { name: 'Kink at the Line' } : { track: 'Kink at the Line' })).id)
      await made
    }
    const round = async (what, sel) => step(what, async () => {
      await page.waitForFunction((q) => { const v = [...document.querySelectorAll(q)]; return document.querySelector('.soc-step h2') && v.length && v.every((x) => x.readyState >= 2 && !x.seeking) }, sel, { timeout: 60000 })
      if (await page.$('.soc-steps >> text="Track order"')) await page.click('.soc-steps >> text="Track order"')
      await page.click('.soc-steps nav button:last-child')
      await page.waitForSelector('.soc-steps nav button:last-child[aria-current=step]')
      await page.waitForFunction((q) => [...document.querySelectorAll(q)].every((x) => !x.seeking && x.currentTime > 1), sel)
      await page.click('.soc-learn .soc-controls button[aria-label="Play"]')
      return page.evaluate(async (q) => {
        const v = [...document.querySelectorAll(q)], from = v.map((x) => x.currentTime), least = v.map(() => Infinity), until = performance.now() + 60000
        let back = 0, was = v[0].currentTime, far = 0
        while (back < 3) {
          await new Promise((ok) => requestAnimationFrame(ok))
          if (performance.now() > until) throw new Error(`${back} times round after 60 s, ${v[0].paused ? 'paused' : 'playing'} at ${v[0].currentTime}`)
          const t = v[0].currentTime
          far = Math.max(far, t)
          if (t < was - 0.3) back++
          was = t
          if (back) v.forEach((x, i) => { least[i] = Math.min(least[i], x.currentTime) })
        }
        return { from, least, left: v[0].duration - far }
      }, sel)
    })
    const says = []
    for (const [what, at, sel] of [['two videos', `#/learn/${ids[0]}/vs/${ids[1]}`, '.soc-pane video'], ['one video', `#/learn/${ids[0]}`, '.soc-learn video']]) {
      await hash(page, '#/me')
      await page.waitForSelector('.soc-profile')
      await hash(page, at)
      const r = await round(what, sel)
      expect(r.left < 0.1, `${what}: the last corner's stretch stops ${r.left.toFixed(2)} s before the clip's end, so nothing was tried`)
      expect(r.least.length === (what === 'one video' ? 1 : 2) && r.least.every((t, i) => t > r.from[i] - 0.25), `${what}: the stretch starts at ${r.from.map((t) => t.toFixed(2))} s, and round again the videos were at ${r.least.map((t) => t.toFixed(2))}`)
      says.push(`${what} from ${r.from[0].toFixed(1)} s`)
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `a corner that ends at the line, three times round to the clip's very end and back to its own start: ${says.join(', ')}; 0 foreign requests`
  },

  // WEB-107. The shelf: a lap saved is on Me, the last first, after a reload and by its own address; taken off it is
  // gone; signed out, saving leads to the profile. (And what this browser keeps beside a recording is not taken for
  // how far Activity was read.)
  async 'social-saved'(page) {
    const out = foreign(page)
    const shelf = async () => { await page.waitForSelector('.soc-profile .soc-tile, .soc-profile .soc-empty'); return page.$$eval('.soc-profile .soc-tile', (t) => t.map((x) => x.hash)) }
    const save = async (h, on) => {
      await hash(page, h)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-save'), h)
      await page.waitForSelector(`.soc-save[aria-pressed=${!on}]`)
      await page.click('.soc-save')
      await page.waitForSelector(`.soc-save[aria-pressed=${on}] >> text=${on ? 'Saved' : 'Save to study'}`)
      await page.waitForTimeout(50)   // the store's answer
    }
    await page.goto(page.base + '#/me?saved')
    expect((await shelf()).length === 0 && /Nothing saved yet/.test(await text(page, '.soc-profile .soc-empty')), 'the shelf is not empty at first')
    for (const h of ['#/lap/s4', '#/lap/s9']) await save(h, true)
    // ...and from a card on Home, by the keyboard (WEB-109): the mark alone, with a name; the lap's page has it too
    await hash(page, '#/')
    await toCard(page, '#/lap/s20')
    const small = page.locator('.soc-card', { has: page.locator('.soc-thumb[href="#/lap/s20"]') }).locator('.soc-save')
    expect(await small.getAttribute('aria-label') === 'Save to study' && await small.textContent() === '' && await small.getAttribute('aria-pressed') === 'false', 'the card\'s Save')
    await small.press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('.soc-card .soc-save[aria-pressed=true]'))
    await page.waitForTimeout(50)
    await hash(page, '#/lap/s20')
    await page.reload()
    await page.waitForSelector('.soc-save[aria-pressed=true]')
    await page.click('#nav >> text="Me"')
    await page.waitForSelector('.soc-profile .soc-empty')
    await page.click('.soc-filter >> text=Saved')
    await page.waitForSelector('.soc-tile')
    expect((await shelf()).join() === '#/lap/s20,#/lap/s9,#/lap/s4', `the shelf: ${await shelf()}`)
    expect(await page.$$eval('.soc-tile-what', (t) => t.every((x) => / · /.test(x.textContent))), 'a saved lap without its driver and its track')
    await page.reload()
    expect((await shelf()).length === 3, 'the shelf after a reload')
    await page.click('.soc-tile >> nth=1')
    await page.waitForSelector('.soc-lap')
    await save('#/lap/s9', false)
    await page.goBack()
    await page.waitForSelector('.soc-tile')
    expect((await shelf()).join() === '#/lap/s20,#/lap/s4', `after one is taken off: ${await shelf()}`)
    await step('Activity still has something new', async () => {
      await page.evaluate(() => new Promise((ok) => {
        const o = indexedDB.open('pacer')
        o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'); t.objectStore('social').put({ id: 'at:zz', at: 'quillmere' }); t.oncomplete = () => { o.result.close(); ok() } }
      }))
      await page.reload()
      await page.waitForSelector('#nav .activity.new', { timeout: 10000 })
    })
    for (const w of [360, 768, 1280]) {
      await page.setViewportSize({ width: w, height: 800 })
      for (const h of ['#/me?saved', '#/me', '#/lap/s4']) {
        await hash(page, h)
        await page.waitForSelector(h === '#/lap/s4' ? '.soc-save' : h === '#/me' ? '.soc-empty' : '.soc-tile')
        await page.waitForTimeout(100)
        await fits(page, `${h} at ${w}`)
      }
    }
    await hash(page, '#/me')
    await more(page)
    await page.click('text=Sign out')
    await page.waitForSelector('.soc-signin')
    await hash(page, '#/lap/s9')
    await page.click('.soc-save')
    await page.waitForSelector('.soc-signin')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'three laps on the shelf, the last first, after a reload and from a tab; one taken off; signed out it leads to the profile; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-105. Finding a lap: the filters narrow Home to what a plain count of all 96 sample laps says, one by one
  // and together, in the address (so a reload, Back and Following keep them); nearest the record first is in order;
  // a filter with nothing behind it says so and is undone in a click; the search finds drivers and tracks.
  async 'social-discover'(page) {
    const out = foreign(page)
    // The day after the newest sample lap, whenever this runs.
    await page.addInitScript(() => { const real = Date.now, off = Date.UTC(2026, 11, 21, 12) - real(); Date.now = () => real() + off })
    const all = async (what) => {
      await step(what, () => page.waitForFunction(() => document.querySelector('.soc-feed .soc-card') || document.querySelector('.soc-feed .soc-btn')))
      return everyCard(page, (x) => ({ id: x.querySelector('.soc-thumb').hash, track: x.querySelector('.soc-track').textContent, tags: [...x.querySelectorAll('.soc-tag')].map((t) => t.textContent), at: Date.parse(x.querySelector('time').dateTime) }))
    }
    const ids = (l) => l.map((c) => c.id).join(' ')
    await page.goto(page.base)
    const every = await all('Home')
    expect(every.length === 96, `${every.length} laps`)
    const unfold = async () => { if (!(await page.$('.soc-filters'))) await page.click('.soc-bar1 >> text=Filters') }
    const set = async (label, v) => { await unfold(); await page.selectOption(`.soc-filters [aria-label="${label}"]`, v) }
    const now = Date.UTC(2026, 11, 21, 12), said = []
    for (const [label, value, has, address] of [
      ['Track', { label: 'Tinder Hollow' }, (c) => c.track === 'Tinder Hollow', 'track=tinder-hollow'], ['Class', 'Senior', (c) => c.tags.includes('Senior'), 'class=Senior'],
      ['Conditions', 'Dry', (c) => c.tags.includes('Dry'), 'cond=Dry'], ['Shared', '7d', (c) => c.at >= now - 7 * 864e5 - 60e3, 'when=7d'],
      ['Shared', '1d', (c) => c.at >= now - 864e5 - 60e3, 'when=1d'], [null, null, (c) => c.tags.includes('Video'), 'video=1'],
    ]) {
      await hash(page, '#/')
      await page.waitForFunction(() => !document.querySelector('.soc-filters .on, .soc-filters [aria-pressed=true]') && document.querySelector('.soc-card'))
      if (label) await set(label, value); else { await unfold(); await page.click('.soc-filters >> text=Has video') }
      await page.waitForFunction((a) => location.hash === `#/?${a}`, address)
      await page.waitForTimeout(100)
      const got = await all(address), want = every.filter(has)
      expect(want.length > 0 && want.length < 96 && ids(got) === ids(want), `${address}: ${got.length} laps, ${want.length} expected`)
      said.push(`${address} ${got.length}`)
    }
    const both = every.filter((c) => c.track === 'Quillmere Park' && c.tags.includes('Rental'))
    await hash(page, '#/')
    await set('Track', { label: 'Quillmere Park' })
    await page.waitForFunction(() => location.hash.includes('quillmere'))
    await set('Class', 'Rental')
    await page.waitForFunction(() => location.hash === '#/?track=quillmere&class=Rental')
    await page.reload()
    await page.waitForFunction(() => document.querySelector('.soc-filters [aria-label=Track]')?.selectedOptions[0].textContent === 'Quillmere Park')
    expect(both.length > 0 && ids(await all('two filters')) === ids(both), 'two filters, reloaded')
    // a lap and Back; then Following, with the filters still on, where there is nothing: undone in a click
    await page.click('.soc-card .soc-thumb')
    await page.waitForSelector('.soc-lap .soc-chart canvas')
    await page.goBack()
    expect(ids(await all('Back')) === ids(both), 'Back lost the filters')
    await page.click('.soc-filter >> text=Following')
    await page.waitForSelector('text=No laps like that.')
    expect(await page.evaluate(() => location.hash) === '#/following?track=quillmere&class=Rental', 'Following dropped the filters')
    await page.click('text=Clear the filters')
    await page.waitForFunction(() => location.hash === '#/following')
    await step('nearest the record', async () => {
      await hash(page, '#/?sort=pace')
      await page.waitForTimeout(100)
      const got = await all('by pace'), off = got.map((c) => { const t = c.tags.find((x) => /^\+\d/.test(x)); return t ? parseFloat(t) : 0 })
      const recs = got.filter((c) => c.tags.includes('Class record')).length
      expect(got.length === 96 && off.every((v, i) => !i || v >= off[i - 1]) && off.slice(0, recs).every((v) => v === 0) && off[recs] >= 0 && off.at(-1) > 0, `off the record: ${off}`)
      said.push(`by pace +0 to +${off.at(-1)}%, ${recs} records first`)
    })

    const found = () => page.$$eval('.soc-search section', (s) => s.map((x) => [...x.querySelectorAll('li b')].map((b) => b.textContent)))
    const finds = (d, t) => page.waitForFunction(([d, t]) => { const s = [...document.querySelectorAll('.soc-search section')].map((x) => [...x.querySelectorAll('li b')].map((b) => b.textContent).join()); return s[0] === d && s[1] === t }, [d, t]).catch(async () => { throw new Error(`found ${JSON.stringify(await found())}`) })
    await step('the search', async () => {
      await hash(page, '#/')
      await page.fill('.soc-bar1 input', 'hollow')
      await page.press('.soc-bar1 input', 'Enter')
      await finds('', 'Tinder Hollow')
      expect(await page.evaluate(() => location.hash) === '#/search?q=hollow', 'the address')
      await page.fill('.soc-search input', 'TURN')
      await finds('Turbo Turnip', '')
      await page.fill('.soc-search input', 'zzz')
      await page.waitForSelector('text=Nobody and no track is called “zzz”.')
      await page.fill('.soc-search input', '')
      await page.waitForFunction(() => document.querySelectorAll('.soc-search li').length > 14)
      await page.fill('.soc-search input', 'turn')
      await page.reload()
      await finds('Turbo Turnip', '')
      await page.click('.soc-search li a')
      await page.waitForSelector('.soc-profile h1')
      await page.goBack()
      await finds('Turbo Turnip', '')
      await page.goBack()                   // the typing was one step of the history
      await page.waitForSelector('.soc-home')
    })
    await page.setViewportSize({ width: 360, height: 740 })
    for (const h of ['#/?sort=pace&video=1', '#/search?q=t', '#/search?q=zzz']) {
      await hash(page, h)
      await page.waitForSelector(h.startsWith('#/s') ? h.endsWith('z') ? '.soc-search .soc-empty' : '.soc-search li' : '.soc-card')
      await page.waitForTimeout(150)
      await fits(page, h)
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${said.join(', ')}: as counted from all 96; two together kept over a reload, Back and Following; the search by name; 3 addresses inside 360 px; 0 foreign requests`
  },

  // WEB-105. Activity: the dot, a shared lap's likes, comment, follower and the record it lost, each at its time
  // (the page's clock is moved on), the same after a reload, and the counts on the lap's page and the records agreeing.
  async 'social-activity'(page) {
    const out = foreign(page)
    await page.addInitScript(() => { const real = Date.now, t0 = real(); Date.now = () => Date.UTC(2026, 11, 22, 9) + real() - t0 + Number(localStorage.getItem('__on') ?? 0) * 6e4 })
    const later = async (min) => { await page.evaluate((m) => localStorage.setItem('__on', m), min) }
    const dot = (on, what) => page.waitForFunction((v) => !!document.querySelector('#nav .activity')?.classList.contains('new') === v, on, { timeout: 10000 }).catch(() => { throw new Error(`${what}: the dot is ${on ? 'missing' : 'there'}`) })
    const items = async () => { await page.waitForSelector('.soc-activity li'); return page.$$eval('.soc-activity li', (l) => l.map((x) => [x.querySelector('p').textContent.replace(' (new)', ''), x.classList.contains('new'), !!x.querySelector('.soc-tag')])) }
    await page.goto(page.base)
    await dot(true, 'at first')
    expect(await page.getAttribute('#nav .activity', 'aria-label') === 'Activity, 2 new', 'the dot is not said')
    await page.click('#nav >> text=Activity')
    const first = await items()
    expect(first.length === 2 && first.every(([t, n, s]) => /follows you now$/.test(t) && n && s), `at first: ${JSON.stringify(first)}`)
    await dot(false, 'once read')
    await page.reload()
    expect((await items()).every(([, n]) => !n), 'read, and new again after a reload')

    await step('a lap shared', async () => {
      expect(await open(page, marked(), '?a') === 'laps', 'no laps')
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Marrow Bay Ring' })
      await page.locator('.soc-sheet label', { hasText: /^Class/ }).locator('select').selectOption('Rental')
      const video = page.locator('.soc-sheet input[type=checkbox]')
      if (await video.count()) await video.first().uncheck()
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap .soc-chart canvas')
    })
    const lap = await page.evaluate(() => location.hash), mine = secs(await text(page, '.soc-lap h1'))
    expect((await page.$$eval('.soc-lap .soc-tag', (t) => t.map((x) => x.textContent))).includes('Class record'), 'it is not a record: nothing to beat')
    await hash(page, '#/activity')
    expect((await items()).length === 2, 'reactions the moment it is shared')
    await later(3)
    await hash(page, '#/')
    await dot(true, 'after 3 minutes')
    await later(60 * 48)
    await page.goto(`${page.base}?b#/activity`)
    const got = await items(), kinds = (re) => got.filter(([t]) => re.test(t))
    const likes = kinds(/ liked your /), said = kinds(/ on your .*: “.+”$/), beaten = kinds(/ beat your Rental record at Marrow Bay Ring with \d:\d\d\.\d{3}, \d\.\d{3} s quicker$/)
    expect(likes.length >= 3 && said.length === 1 && beaten.length === 1 && kinds(/follows you now$/).length === 3 && got.length === likes.length + 5, `after two days: ${JSON.stringify(got)}`)
    expect(got.every(([, , s]) => s) && got.filter(([, n]) => n).length === got.length - 2, 'not tagged, or not new')
    await dot(false, 'read')
    await page.reload()
    expect(JSON.stringify((await items()).map(([t]) => t)) === JSON.stringify(got.map(([t]) => t)), 'other items after a reload')
    await step('the record lost', async () => {
      await page.click('.soc-activity li a[href*="/vs/"]')
      await page.waitForSelector('.soc-lap .soc-chart canvas')
      expect(secs(await text(page, '.soc-lap h1')) < mine && (await page.evaluate(() => location.hash)).endsWith(lap.replace('#/lap/', '/vs/')), 'it is not the quicker lap against mine')
      const who = await text(page, '.soc-by b')
      expect(beaten[0][0].startsWith(who), `${who} is not who the activity names`)
      await hash(page, '#/records')
      await page.waitForSelector('.soc-record')
      const recs = await page.$$eval('.soc-record', (r) => r.map((x) => x.textContent))
      expect(recs.some((r) => r.startsWith('Rental') && r.includes(who) && r.includes(beaten[0][0].match(/\d:\d\d\.\d{3}/)[0])), `the record book does not have it: ${recs.join(' | ')}`)
    })
    await hash(page, lap)
    await page.waitForSelector('.soc-comments li')
    expect(+(await text(page, '.soc-like')) === likes.length && await page.$$eval('.soc-comments li', (l) => l.length) === 1, 'the lap\'s own page counts otherwise')
    await page.setViewportSize({ width: 360, height: 740 })
    await hash(page, '#/activity')
    await items()
    await fits(page, '#/activity')
    await page.click('#nav >> text=Analyse')
    await step('no Activity in the analysis', () => page.waitForSelector('#nav .activity', { state: 'hidden', timeout: 5000 }))
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `two followers at first, the dot gone once read; a lap shared: none at once, then ${likes.length} likes, a comment, a follower and the record lost, each once, the same after a reload; the lap's page and the record book agree; inside 360 px; 0 foreign requests`
  },

  // WEB-105. mph and feet: chosen on Me, in every canvas and line of the social pages and in the open recording's
  // chart and map, at once and after a reload; km/h until then and again after; the laps' times untouched.
  async 'units-mph'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      window.__said = []
      const f = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.__said.push(String(s)); return f.call(this, s, ...a) }
    })
    const heard = async (f) => { await page.evaluate(() => void (window.__said = [])); await f(); await page.waitForTimeout(200); return page.evaluate(() => window.__said) }
    const pick = async (t) => { await hash(page, '#/me'); await more(page); await page.click(`.soc-units >> text=${t}`); await page.waitForSelector(`.soc-units button[aria-pressed=true] >> text=${t}`) }
    const legend = () => page.getAttribute('.line-key', 'data-line-legend')
    const ends = (s) => s.match(/(\d+)\|(\d+) (km\/h|mph)/)?.slice(1)
    expect(await open(page, short(), '?u') === 'laps', 'no laps')
    await page.waitForSelector('.line-key[data-line-legend$="km/h"]')
    const was = ends(await legend()), times = await page.$$eval('section.laps tbody tr td:nth-child(2)', (t) => t.map((x) => x.textContent))
    await pick('mph, feet')
    const drew = await heard(async () => { await page.click('#nav >> text=Analyse'); await page.waitForSelector('section.laps', { state: 'visible' }) })
    expect(drew.includes('mph') && drew.includes('0 ft') && !drew.some((s) => s.includes('km/h') || s === '0 m'), `the chart after the choice drew ${[...new Set(drew)].join(' · ')}`)
    const is = ends(await legend())
    expect(is[2] === 'mph' && [0, 1].every((k) => Math.abs(+is[k] - +was[k] * 0.621371) <= 0.82), `the map's legend: ${was} became ${is}`)
    expect((await page.$$eval('section.laps tbody tr td:nth-child(2)', (t) => t.map((x) => x.textContent))).join() === times.join(), 'the lap times moved')
    await page.goto(`${page.base}?v#/track/tinder-hollow`)
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    expect(/2287 ft/.test(await text(page, '.soc-track-page')), 'the track in metres')
    const lap = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a[1].hash)
    const cursor = async () => { await page.press('.soc-chart', 'Home'); for (let i = 0; i < 5; i++) await page.press('.soc-chart', 'Shift+ArrowRight'); return page.getAttribute('.soc-chart', 'aria-valuetext') }
    let mi, km
    const lapSaid = await heard(async () => { await hash(page, lap); await page.waitForSelector('.soc-chart canvas'); mi = await cursor() })
    expect(/^\d+ ft · \d+ vs \d+ mph · Δ /.test(mi) && !lapSaid.some((s) => s.includes('km/h')) && lapSaid.includes('mph'), `the lap page: ${mi}; drew ${[...new Set(lapSaid)].join(' · ')}`)
    await hash(page, `${lap}/analysis`)
    await page.waitForSelector('.soc-study .soc-chart canvas')
    expect(/ ft · \d+ vs \d+ mph · /.test(await cursor()), 'the analysis page')
    await hash(page, '#/')
    await page.waitForSelector('.soc-card canvas')
    for (const h of [lap, `${lap}/analysis`, '#/', '#/tracks', '#/track/tinder-hollow', '#/records']) {
      await hash(page, h)
      await page.waitForTimeout(400)
      const left = await page.$eval('.soc', (e) => e.innerText.match(/.{0,20}(km\/h|\d m\b).{0,10}/)?.[0] ?? null)
      expect(!left, `${h}: "${left}"`)
    }
    await pick('km/h, metres')
    await hash(page, lap)
    await page.waitForSelector('.soc-chart canvas')
    km = await cursor()
    const n = (s) => s.match(/\d+/g).map(Number), [a, b] = [n(km), n(mi)]
    expect(/^\d+ m · \d+ vs \d+ km\/h/.test(km) && Math.abs(a[0] / 0.3048 - b[0]) < 2.2 && [1, 2].every((k) => Math.abs(a[k] * 0.621371 - b[k]) < 0.82) && km.split('Δ')[1] === mi.split('Δ')[1], `"${km}" against "${mi}"`)
    await pick('mph, feet')
    await page.setViewportSize({ width: 360, height: 740 })
    await page.waitForTimeout(150)
    await fits(page, '#/me')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `the open recording's chart in mph and ft and its map's legend ${was.join(' ')} → ${is.join(' ')}, at once; after a reload "${mi}" for "${km}"; 6 addresses with no km/h or m left; 0 foreign requests`
  },

  // WEB-106. mph in the analysis itself: the Stats tables, a hover, the coaching text, the copied summary and the saved
  // report, each string-equal to the desktop's in its mph mode (asked where it can be imported, else its kept answer);
  // the open session changes with the choice, scanning nothing again; so does one from the cache; one an older build
  // cached opens in km/h as before, and with mph chosen is read from its files once more.
  async 'units-mph-stats'(page) {
    const files = need('apex', () => gen('apex', 8, 1, false, 0, { EDGE_SLOW: '2:4:0.71,3:4:0.75,4:4:0.73,5:4:0.71,6:4:0.75' }))
    const KEPT = { corners: '082fd524a9f4f4b7', straights: '401a6b930c2651cc', perlap: '673bfd03a9154a1b', speed: '138e6f9a5f63d92b', bands: '7231656421da314a', hovers: '338bb6406b1937da', coaching: '9a5400b13c6de2c3', summary: 'ab985682a3c89f12', report: '2c61412babcae90f' }
    const words = (h) => h.slice(h.indexOf('<body')).replace(/<[^>]+>/g, '\n').split('\n').map((x) => x.trim()).filter(Boolean).join('\n')
    let desk = null
    try {
      desk = JSON.parse(execFileSync(python, ['-c', `
import json, sys
sys.path[:0] = [sys.argv[1], sys.argv[1] + '/web/src/analysis']
from studio.dev._jail import divert_app_support
divert_app_support('pacer-edge-')
import pacer
if not hasattr(pacer, 'GPMFSource'):   # the repo's C++ folder, not the bindings: no desktop here
    raise ModuleNotFoundError('pacer bindings')
from PySide6.QtWidgets import QApplication
app = QApplication.instance() or QApplication([])
from studio import chapters, coaching, export_data
from studio.session import Session
from studio.stats_panel import StatsView
import dump_report_doc as d
s = Session.load(sys.argv[2:])
v = StatsView(s)
v.set_speed_unit('mph')
v.refresh()
def rows(t):
    return [[t.item(r, c).text() for c in range(t.columnCount())] for r in range(t.rowCount())]
d.UNIT = 'mph'
print(json.dumps({
  'corners': [v.corners.heading.text(), rows(v.corners.table)],
  'straights': [v.straights.heading.text(), rows(v.straights.table), v.straights.note.text()],
  'perlap': [v._laps_section.text(), rows(v.lap_table)],
  'speed': [[t.caption.text(), t.value.text()] for t in (v.t_vmax, v.t_vmin)],
  'bands': [v.speed_bands.getPlotItem().getAxis('bottom').labelText, [x for _p, x in v.speed_bands.getPlotItem().getAxis('bottom')._tickLevels[0]]],
  'hovers': [v.t_vmin.toolTip(), v.straights.table.toolTip()],
  'coaching': [coaching.reason_sentence(r, 'mph', reach=False) for r in coaching.shortlist(s.coaching_opportunities())],
  'summary': export_data.stats_summary_text(s, 'mph', title=chapters.loaded_label(s.chapters, sys.argv[2:])),
  'report': d.page(s, d.dr.loaded_names(s), d.figures(s))[0]}, ensure_ascii=False))
`, root, ...files], { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, TZ: 'UTC', QT_QPA_PLATFORM: 'offscreen', PACER_APP_SUPPORT_JAIL: '1' } }).trim().split('\n').at(-1))
      desk.report = words(desk.report)
    } catch (e) {
      if (!/ModuleNotFoundError/.test(String(e.stderr ?? e.message))) throw e
    }
    const sha = (x) => createHash('sha256').update(typeof x === 'string' ? x : JSON.stringify(x)).digest('hex').slice(0, 16)
    if (desk) for (const k of Object.keys(desk)) expect(sha(desk[k]) === KEPT[k], `the desktop's ${k} is now sha ${sha(desk[k])}: update KEPT`)
    const same = (k, got) => {
      if (desk ? JSON.stringify(got) === JSON.stringify(desk[k]) : sha(got) === KEPT[k]) return
      const g = JSON.stringify(got), w = JSON.stringify(desk?.[k] ?? '')
      let i = 0
      while (g[i] === w[i]) i++
      expect(false, desk ? `${k}: web …${g.slice(Math.max(0, i - 30), i + 60)} ≠ desktop …${w.slice(Math.max(0, i - 30), i + 60)}` : `${k}: web sha ${sha(got)} ≠ kept ${KEPT[k]}: ${g.slice(0, 200)}`)
    }
    await countScans(page)
    await page.addInitScript(() => {
      window.__said = []
      const f = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.__said.push(String(s)); return f.call(this, s, ...a) }
    })
    await clipboard(page)
    const scans = () => page.evaluate(() => window.__scans)
    const table = async (id) => {
      await page.click(`#stats-tab-${id}`)
      return page.$eval(`#stats-panel-${id}`, (p) => [p.querySelector('h3').textContent, [...p.querySelector('table').querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent.replace(/ [↰↱]$/, '').trim()))])
    }
    const ready = async () => {
      await page.waitForSelector('details.stats > summary', { timeout: 30000 })
      if (!(await page.$eval('details.stats', (d) => d.open))) await page.click('details.stats > summary')
      await page.waitForSelector('[data-report="copy"]', { timeout: 30000 })
    }
    const pick = async (t) => {
      await hash(page, '#/me')
      await more(page)
      await page.click(`.soc-units >> text=${t}`)
      await page.waitForSelector(`.soc-units button[aria-pressed=true] >> text=${t}`)
      await page.click('#nav >> text=Analyse')
      await page.waitForSelector('section.laps', { state: 'visible' })
    }
    const reasons = () => page.$$eval('details.where:not(.stats) .where-lost ~ .where-reason:nth-of-type(4)', (e) => e.map((x) => x.textContent).filter((t) => !t.startsWith('Not ranked: ')))
    // opened through its handles, so that the Recent list can open it again
    await page.goto(`${page.base}?perf`)
    await keepFiles(page, files)
    await page.evaluate((n) => void window.__pacerOpenOpfs(n), files.map((f) => basename(f)))
    await step('open', async () => { await page.waitForSelector(LAPS, { timeout: 30000 }); await ready() })
    const km = { perlap: await table('perlap'), why: await reasons() }
    expect(km.perlap[0] === 'PER LAP · speeds in km/h' && /km\/h/.test(km.why[0]), `before the choice: ${km.perlap[0]}; ${km.why}`)
    // the choice: the open session, no second scan, the tab that was open still open
    const before = await scans()
    await step('mph on Me', () => pick('mph, feet'))
    expect(await page.$eval('#stats-tab-perlap', (b) => b.getAttribute('aria-selected')) === 'true', 'the open tab closed')
    expect((await page.$eval('#stats-panel-perlap h3', (h) => h.textContent)) === 'PER LAP · speeds in mph', 'the open table stayed in km/h')
    const all = async (where) => step(where, async () => {
      same('perlap', await table('perlap'))
      same('corners', await table('corners'))
      same('straights', [...await table('straights'), await text(page, '#stats-note-straights')])
      const tip = async (sel) => {
        await page.focus('#stats-tab-session')
        await page.focus(sel)
        await page.waitForFunction(() => { const t = document.getElementById('stats-hover'); return t && !t.hidden && t.textContent }, null, { timeout: 10000 })
        return page.$eval('#stats-hover', (t) => t.textContent)
      }
      const straights = await tip('[data-hover="straights"]')
      await page.evaluate(() => { window.__said = [] })
      const speed = (await table('session'), await page.$$eval('#stats-panel-session tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)).filter(([c]) => /^(top speed|slowest)/.test(c))))
      same('speed', speed)
      await page.waitForFunction(() => window.__said.some((s) => s.startsWith('speed (')), null, { timeout: 10000 })
      const said = await page.evaluate(() => window.__said), at = said.findIndex((s) => s.startsWith('speed ('))
      const ticks = desk ? desk.bands[1] : null
      if (ticks) expect(said[at] === desk.bands[0] && ticks.every((t) => said.includes(t)), `the distribution drew ${said.join(' ')}, the desktop ${desk.bands.flat().join(' ')}`)
      else expect(said[at] === 'speed (mph)', `the distribution's axis: ${said[at]}`)
      same('hovers', [await tip('[data-hover^="tile:slowest"]'), straights])
      same('coaching', await reasons())
    })
    await all('the open session')
    await page.click('[data-report="copy"]')
    await page.waitForFunction(() => document.querySelector('[data-report="said"]')?.textContent, null, { timeout: 10000 })
    same('summary', await copied(page))
    await page.click('[data-report="save"]')
    await page.waitForFunction(() => /^exported|failed/.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 60000 })
    const html = await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()).text())
    expect(!/km\/h/.test(html), 'the saved report still says km/h')
    same('report', words(html))
    expect(await page.$eval('.session', (e) => !/km\/h/.test(e.textContent)), 'km/h is left on the page')
    expect(await scans() === before, `${await scans() - before} more scans for a change of unit`)
    // back again: the first texts
    await step('km/h again', () => pick('km/h, metres'))
    expect(JSON.stringify({ perlap: await table('perlap'), why: await reasons() }) === JSON.stringify(km), 'km/h again is not what it was')
    // from the cache, in the unit chosen meanwhile
    const reopen = async () => {
      await page.goto(`${page.base}?perf&r=${Math.random()}`)
      await page.waitForSelector('#recent .recent-open', { timeout: 10000 })
      await page.click('#recent .recent-open')
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await ready()
    }
    const unit = (u) => page.evaluate((x) => localStorage.setItem('pacer.units', x), u)
    await unit('mph')
    await step('from the cache', reopen)
    expect(await scans() === 0, 'the cached session was scanned again')
    await all('from the cache')
    // as an older build left it: no mph texts in the cache
    const age = () => page.evaluate(() => new Promise((res, rej) => {
      const strip = (o) => { if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return; delete o.mph; Object.values(o).forEach(strip) }
      const open = indexedDB.open('pacer')
      open.onerror = () => rej(open.error)
      open.onsuccess = () => {
        const s = open.result.transaction('cache', 'readwrite').objectStore('cache'), all = s.getAll()
        all.onsuccess = () => { for (const c of all.result) { strip(c.session.stats); strip(c.session.coaching); s.put(c) } }
        s.transaction.oncomplete = () => { open.result.close(); res(all.result.length) }
      }
    }))
    await page.waitForTimeout(500)   // the reopened session is kept again after its first frame
    expect(await age() === 1, 'no cached session')
    await unit('kmh')
    await step('an older cache in km/h', reopen)
    expect(await scans() === 0 && JSON.stringify(await table('perlap')) === JSON.stringify(km.perlap), 'an older cached session did not open as it was')
    // WEB-121: chosen while it is open, it is read from its files once more (it kept km/h until reopened)
    await step('an older cache, then mph', async () => {
      await pick('mph, feet')
      await page.waitForFunction(() => window.__scans === 1, null, { timeout: 20000 })
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await ready()
    })
    await all('an older cache, mph chosen while open')
    await page.waitForTimeout(500)
    expect(await scans() === 1 && await age() === 1, `${await scans()} scans, or not kept again`)
    await step('an older cache in mph', reopen)
    expect(await scans() === 1, `an older cached session with mph chosen: ${await scans()} scans`)
    await all('read again')
    return `${desk ? 'equal to the desktop in mph' : 'equal to the desktop\'s kept answers in mph'}: CORNERS, STRAIGHTS and its note, PER LAP, two tiles, two hovers, "${(await reasons())[0]}", the summary and the report; ` +
      '0 scans for the choice and from the cache, 1 for a session an older build cached'
  },

  // WEB-100. "Compare with my lap" against the open recording, never shared: its laps, by distance, with a
  // plain note until the recording has been shared to that track; then the way from the session to the
  // track's page; and an address that names a lap of a closed recording shows the record.
  async 'social-compare-open'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    await page.waitForSelector('#nav button:not([hidden])')
    expect(!(await page.isVisible('#nav .others')), 'a track is offered before the recording was shared to one')
    const time = (n) => page.$eval(`${LAPS}:nth-child(${n}) .t`, (e) => e.textContent)
    const times = await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent)), best = Math.min(...times.map(secs))
    const [one, two] = [await time(1), await time(2)]
    await hash(page, '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const other = await page.$eval('.soc-board tbody tr:last-child a[href^="#/lap/"]', (a) => a.hash)
    const compare = async () => {
      await hash(page, other)
      await page.click('text=Compare with my lap')
      await page.waitForSelector('.soc-legend >> text=Your lap')
    }
    const delta = () => page.$eval('.soc-legend b', (e) => Math.round(+e.textContent.replace('−', '-') * 1000))
    await step('against the open recording', compare)
    const theirs = secs(await text(page, '.soc-lap h1'))
    expect(/open recording/.test(await text(page, '.soc-legend')) && await delta() === theirs - best, `the quickest: ${await text(page, '.soc-legend')}`)
    expect(/hasn't been checked/.test(await text(page, '.soc-unsure')), 'no note that the track is not checked')
    await page.selectOption('.soc-acts select', 'open-1')
    await page.waitForFunction((t) => document.querySelector('.soc-legend').textContent.includes(t), one)
    const S = await page.$$eval('.soc-lap-sectors tbody tr', (r) => r.map((x) => Math.round(+x.children[2].textContent * 1000)))
    expect(await delta() === theirs - secs(one) && S[0] + S[1] + S[2] === S[3] && S[3] === secs(one), `lap 1: Δ ${await delta()}, thirds ${S}`)
    await page.focus('.soc-chart')
    await page.keyboard.press('End')
    const end = await page.getAttribute('.soc-chart', 'aria-valuetext')
    expect(Math.round(+end.split('Δ ')[1].replace('−', '-') * 1000) === await delta(), `the Δ at the line: ${end}`)

    await step('shared to the track', async () => {
      await page.click('#nav >> text=Analyse')
      await page.click(`${LAPS}:nth-child(2) td:nth-child(2)`)
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
      await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.click('.soc-sheet >> text=Done')
    })
    await step('from the session to the track', async () => {
      await page.waitForSelector('#nav .others')
      await page.click('#nav .others')
      await page.waitForSelector('.soc-track-page h1')
      expect((await page.evaluate(() => location.hash)) === '#/track/tinder-hollow', 'another track')
    })
    await compare()
    const groups = await page.$$eval('.soc-acts optgroup', (g) => g.map((x) => [x.label, x.children.length]))
    expect(JSON.stringify(groups) === JSON.stringify([['Shared', 1], ['Open recording', times.length]]) && !(await page.$('.soc-unsure')), `offered: ${JSON.stringify(groups)}`)
    expect(await delta() === theirs - secs(two), 'the shared lap does not come first')
    await page.goto(`${page.base}?x${other}/vs/open-1`)
    await page.waitForSelector('.soc-legend >> text=Record')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${times.length} laps of the open recording offered, Δ and thirds right for two; the note goes once it is shared there; its track one click away; closed, the record; 0 foreign requests`
  },

  // WEB-102. "Open in analysis": a shared lap in the analysis app's own map, chart and g-meter. All of them are
  // drawn; one cursor moves the map, the chart, the g-meter and the video, whichever is touched; at the trace's
  // samples the Δ is the lap page's own, against the record and against a lap of the open recording; it says
  // whose lap it is; and the open session behind it has not moved.
  async 'social-open-in-analysis'(page) {
    const out = foreign(page)
    /** The readout at every 20th of the trace's 200 steps, by the keys both pages have. */
    const walk = async () => {
      const press = (k) => page.press('.soc-chart', k)   // focused each time: a page just opened focuses its heading
      await press('Home')
      const said = []
      for (let i = 0; i <= 10; i++) {
        said.push(await page.getAttribute('.soc-chart', 'aria-valuetext'))
        await press('Shift+ArrowRight')
        await press('Shift+ArrowRight')
      }
      return said
    }
    const same = (a, b, what) => {
      expect(new Set(a).size === 11 && a.every((x) => /^\d+ m · \d+ vs \d+ km\/h · Δ [+−]\d+\.\d{3}$/.test(x)), `${what}: the lap page said ${a.join(' | ')}`)
      a.forEach((x, i) => expect(x === b[i], `${what}: "${x}" on the lap page, "${b[i]}" in the analysis`))
    }
    const views = async (what) => {
      await drawn(page, '.soc-study .soc-lap-map canvas', 12, `${what}: the map`)
      await drawn(page, '.soc-study .soc-chart canvas', 8, `${what}: the chart`)
      await drawn(page, '.soc-study .gmeter-canvas', 4, `${what}: the g-meter`)
    }
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, other] = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => [a[0].hash, a.at(-1).hash])
    await hash(page, other)
    await page.waitForSelector('.soc-chart canvas')
    const there = await walk(), who = await text(page, '.soc-by b')
    await step('against the record', async () => {
      await page.click('text=Open in analysis')
      await page.waitForSelector('.soc-study .soc-chart canvas')
      await views('against the record')
      same(there, await walk(), 'against the record')
    })
    expect((await text(page, '.soc-whose')).startsWith(`${who}'s lap, not yours`), `whose: ${await text(page, '.soc-whose')}`)
    expect(!(await page.$('.soc-study video')) && !(await page.$('.soc-study .laps, .soc-study .stats')), 'a view of what a lap does not carry')
    await step('the map moves the chart and the g-meter', async () => {
      await page.press('.soc-chart', 'Home')
      const shot = (sel) => page.$eval(sel, (c) => c.toDataURL())
      const all = ['.soc-lap-map canvas', '.soc-chart canvas', '.gmeter-canvas'], was = await Promise.all(all.map(shot)), at = await page.getAttribute('.soc-chart', 'aria-valuenow')
      // A press well away from the start line: a finger's reach takes the nearest place on the lap.
      const b = await page.$eval('.soc-map-hit', (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + 12] })
      await page.mouse.move(...b)
      await page.mouse.down()
      await page.mouse.up()
      await page.waitForFunction((a) => document.querySelector('.soc-chart').getAttribute('aria-valuenow') !== a, at)
      const now = await Promise.all(all.map(shot))
      all.forEach((s, i) => expect(now[i] !== was[i], `${s} did not follow the map`))
      // ...and the chart, dragged, moves the map.
      const c = await page.$eval('.soc-chart canvas', (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width * 0.3, r.y + r.height / 2] })
      await page.mouse.move(...c)
      await page.mouse.down()
      await page.mouse.up()
      expect(await shot(all[0]) !== now[0] && await shot(all[2]) !== now[2], 'the map or the g-meter did not follow the chart')
    })
    await hash(page, `${rec}/analysis`)
    await step('the record itself, against nothing', async () => {
      await page.waitForFunction(() => /it is the record/.test(document.querySelector('.soc-against')?.textContent ?? '') || document.querySelector('.soc-study .note'))
      await views('the record')
      expect(/^\d+ m · \d+ km\/h$/.test(await page.getAttribute('.soc-chart', 'aria-valuetext')), await page.getAttribute('.soc-chart', 'aria-valuetext'))
    })

    // With a recording open, its laps are on offer; then one of its own, shared with its video.
    expect(await open(page, marked(), '?a') === 'laps', 'no laps')
    await page.waitForSelector('details.gmeter', { state: 'attached', timeout: 20000 })   // the late message: Session.g
    await page.click(`${LAPS}:nth-child(2) td:nth-child(2)`)
    // At rest on lap 2: read before the click's seek had landed, the marker was still the fastest lap's (WEB-130).
    await page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return document.querySelector('video')?.readyState >= 2 && !S.firstFrameAim && !S.seekBusy && !S.loading })
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    const idx = () => page.evaluate(() => window.__pacerMarkerIdx())
    const inLap2 = () => page.evaluate(() => { const l = window.__pacerProxy.sync().session.laps.find((x) => x.n === 2), i = window.__pacerMarkerIdx(); return i >= l.startIdx - 1 && i <= l.endIdx })
    await page.waitForFunction(() => { const i = window.__pacerMarkerIdx(), same = i === window.__was; window.__was = i; return same && !document.querySelector('video').seeking }, null, { polling: 200 })
    expect(await inLap2(), `the marker is at ${await idx()}, not on lap 2`)
    const mark = await idx()
    await hash(page, other + '/vs/open-2')
    await page.waitForSelector('.soc-legend >> text=Your lap')
    const mine = await walk()
    await step('against the open recording', async () => {
      await page.click('text=Open in analysis')
      await page.waitForFunction(() => /your lap 2/.test(document.querySelector('.soc-study .soc-legend')?.textContent ?? ''))
      expect(await page.$eval('.soc-against select', (s) => s.value) === 'open-2', 'the lap compared with was not kept')
      await views('against the open recording')
      same(mine, await walk(), 'against the open recording')
      await page.selectOption('.soc-against select', 'open-1')
      await page.waitForFunction(() => /your lap 1/.test(document.querySelector('.soc-legend').textContent))
    })
    await page.click('#nav >> text=Analyse')
    expect(await selected(page) === '2' && await idx() === mark, `the open session moved: lap ${await selected(page)}, marker ${mark} → ${await idx()}`)
    const film = await step('with its video', async () => {
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
      await page.click('.soc-sheet button.primary')
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap video', { timeout: 60000 })
      await page.click('text=Open in analysis')
      await page.waitForSelector('.soc-study video')
      await views('my own')
      expect((await text(page, '.soc-whose')).startsWith('Your shared lap'), await text(page, '.soc-whose'))
      await page.waitForFunction(() => document.querySelector('.soc-study video').readyState >= 2)
      const t = () => page.$eval('.soc-study video', (v) => v.currentTime), len = await page.$eval('.soc-study video', (v) => v.duration)
      for (let i = 0; i < 5; i++) await page.press('.soc-chart', 'Shift+ArrowRight')
      await page.waitForFunction((l) => { const v = document.querySelector('.soc-study video'); return !v.seeking && v.currentTime > 0.1 * l }, len)
      const seekS = await t(), f0 = +(await page.getAttribute('.soc-chart', 'aria-valuenow'))
      await page.click('.soc-controls button[aria-label=Play]')
      await page.waitForFunction((a) => +document.querySelector('.soc-chart').getAttribute('aria-valuenow') > a + 5, f0)
      await page.click('.soc-controls button[aria-label=Pause]')
      return `the video at ${seekS.toFixed(1)} of ${len.toFixed(1)} s for a quarter of the lap, and playing moves the cursor`
    })
    const kept = await page.evaluate(() => new Promise((res) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(IDBKeyRange.lowerBound('~')); g.onsuccess = () => { o.result.close(); res(g.result) } }
    }))
    const size = JSON.stringify(kept[0].telemetry).length
    expect(kept.length === 1 && kept[0].telemetry.t.length === 801 && kept[0].telemetry.g.across.length === 801 && !/GX\d|\.mp4|"lat|"lon/i.test(JSON.stringify(kept)), 'the telemetry kept with the lap is not what the contract says')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${who}'s lap: map, chart and g-meter drawn and on one cursor; Δ equal at 11 places to the record and to the open recording's lap 2; that session unmoved; ${film}; ${(size / 1024).toFixed(1)} KB of telemetry kept; 0 foreign requests`
  },

  // WEB-111. Who sees a lap: one shared for everyone is on every page of another reader; closed to followers or to me on
  // its own page it is on none, nor at its address, and holds no record; a follower has it back; the author always.
  async 'social-visibility'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { track: 'Tinder Hollow', who: 'public', caption: 'Seen or not' })
    const solo = await shareLap(page, 3, { name: 'Closed Circuit', who: 'public' })
    const other = await reader(page, 'kerb_heron'), at = `#/lap/${id}`
    const everywhere = async (p) => {
      const on = {}
      for (const [name, h, settled] of [['Home', '#/', '.soc-card'], ['the track', '#/track/tinder-hollow', '.soc-board tbody tr'], ['the driver', '#/u/you', '.soc-profile .soc-tile, .soc-profile .soc-empty']]) on[name] = await linksTo(p, h, settled, id)
      await p.goto(p.base + at)
      await p.reload()
      await p.waitForSelector('.soc-lap h1, .soc-failed')
      on['its address'] = !!(await p.$('.soc-lap h1'))
      return on
    }
    const all = (on, v) => Object.values(on).every((x) => x === v)
    const book = async (p) => { await linksTo(p, '#/records', '.soc-record', id); return p.evaluate((x) => [!!document.querySelector(`a[href="#/lap/${x}"]`), /Closed Circuit/.test(document.querySelector('.soc-records').textContent)], solo.id) }
    const seen = await everywhere(other)
    expect(all(seen, true), `a public lap, to another reader: ${JSON.stringify(seen)}`)
    expect((await book(other)).every(Boolean), 'a public first lap is no record')

    // Changed on its own page, by the keyboard; the page stays.
    const change = async (lap, who) => {
      await hash(page, `#/lap/${lap}`)
      await more(page)
      const pick = page.locator('.soc-lap-head select[aria-label="Who can see it"]')
      await pick.waitFor()
      await pick.selectOption(who)
      await page.waitForFunction((w) => { const t = document.querySelector('.soc-lap-what').textContent; return w === 'public' ? !/Only me|Followers/.test(t) : t.includes(w === 'private' ? 'Only me' : 'Followers') }, who)
    }
    await change(solo.id, 'private')
    expect(!/Track record/.test(await text(page, '.soc-lap-what')) && /No public Rental lap here/.test(await text(page, '.soc-legend')), `a private lap: ${await text(page, '.soc-lap-what')}; ${await text(page, '.soc-legend')}`)
    await step('a private lap in the records', async () => { for (const p of [page, other]) expect((await book(p)).every((x) => !x), 'it is there') })
    await linksTo(other, '#/tracks', '.soc-tile', id)
    expect(!/Closed Circuit/.test(await text(other, '.soc-tracks')), 'a track with only a private lap is listed')
    await page.reload()   // the recording is closed: from here on the stored laps alone
    await change(id, 'private')
    const shut = await everywhere(other)
    expect(all(shut, false), `a private lap, to another reader: ${JSON.stringify(shut)}`)
    const mine = await everywhere(page)
    expect(mine.Home && mine['the driver'] && mine['its address'], `a private lap, to its author: ${JSON.stringify(mine)}`)
    await page.waitForSelector('.soc-lap-what >> text=Only me')

    await change(id, 'followers')
    expect(all(await everywhere(other), false), 'a lap for followers, to one who is not')
    await other.goto(other.base + '#/u/you')
    await other.click('.soc-profile-head >> text="Follow"')
    await other.waitForSelector('.soc-profile-head >> text="Following"')
    const fan = await everywhere(other)
    expect(fan.Home && fan['the driver'] && fan['its address'], `a lap for followers, to a follower: ${JSON.stringify(fan)}`)
    expect(await linksTo(other, '#/following', '.soc-card', id), 'a lap for followers is not in Following')
    await other.goto(other.base + '#/u/you')
    await other.click('.soc-profile-head >> text="Following"')
    await other.waitForSelector('.soc-profile-head >> text="Follow"')   // by its words: "Pin as rival" beside it is not pressed either
    expect(all(await everywhere(other), false), 'a lap for followers, to one who follows no more')
    await change(id, 'public')
    expect(all(await everywhere(other), true), 'a lap opened again')
    for (const w of [360, 768, 1280]) {
      await page.setViewportSize({ width: w, height: 800 })
      for (const l of [id, solo.id]) {
        await hash(page, `#/lap/${l}`)
        await more(page)
        await page.waitForSelector('.soc-lap-head select[aria-label="Who can see it"]')
        await page.waitForTimeout(100)
        await fits(page, `#/lap/${l} at ${w}`)
      }
    }
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return 'public: on Home, the track, the driver and at its address, to another reader; closed on its own page: on none, no record and no track of its own; followers: with a follow, and gone without; opened again; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-138. A lap the reader may see no more is on no page from the next frame on, whatever the page had kept of it: with every
  // answer 400 ms late, so that what is shown is what was kept. Frames are looked at one by one, from the change on.
  async 'social-stale-pages'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'Closed Circuit', who: 'public' })
    const other = await reader(page, 'kerb_heron', '&social-latency=400')
    const link = `main.soc a[href="#/lap/${id}"], main.soc a[href="#/watch/${id}"], .w-lap[data-id="${id}"]`, card = `.soc-slot[data-id="${id}"]`, rail = `.soc-rail a[href="#/lap/${id}"]`
    /** Counts the frames that show the lap: from now on, or once another tab's change is told. */
    const watch = (p, told, what = link) => p.evaluate(([q, wait]) => new Promise((ready) => {
      window.__n = window.__on = 0
      const run = (window.__run = {}), tick = () => { if (window.__run !== run) return; window.__on++; if (document.querySelector(q)) window.__n++; requestAnimationFrame(tick) }
      if (!wait) tick()
      else { const c = new BroadcastChannel('pacer.gone'); c.onmessage = () => { c.close(); tick() } }
      ready()
    }), [what, !!told])
    const never = async (p, what) => {
      await p.waitForFunction(() => window.__on > 3)
      await p.waitForFunction(() => !document.querySelector('[aria-busy=true], .soc-skel'))
      await p.waitForTimeout(100)
      const [n, of] = await p.evaluate(() => { window.__run = null; return [window.__n, window.__on] })
      expect(!n, `${what}: on ${n} of ${of} frames after it`)
    }
    const home = async (p, v = 'public') => { await hash(p, '#/'); await p.waitForSelector(card); await p.waitForSelector(v === 'public' ? rail : '.soc-rail a') }
    const who = (v) => seenBy(page, id, v)
    const profile = async (p) => { await hash(p, '#/u/you'); await p.waitForSelector('.soc-profile-head button') }
    const follow = async () => { await profile(other); await other.click('.soc-profile-head >> text="Follow"'); await other.waitForSelector('.soc-profile-head >> text="Following"') }

    await step('unfollowed here', async () => {
      await follow()
      await who('followers')
      await other.reload()
      await home(other, 'followers')
      await profile(other)
      await other.click('.soc-profile-head >> text="Following"')
      await other.waitForSelector('.soc-profile-head >> text="Follow"')
      await watch(other)
      await hash(other, '#/')
      await never(other, 'Home')
      // Back before the store has it: the lap goes from the page that is open by then.
      await follow()
      await other.reload()
      await home(other, 'followers')
      await profile(other)
      await other.click('.soc-profile-head >> text="Following"')
      await hash(other, '#/')
      await other.waitForSelector('.soc-card')
      await other.waitForFunction((q) => !document.querySelector(q), link)
      await watch(other)
      await other.waitForTimeout(700)
      await never(other, 'Home, open while it was unfollowed')
    })

    await step('closed in another tab', async () => {
      const again = async () => { await who('public'); await other.reload(); await home(other) }
      await again()
      await hash(other, '#/explore')
      await watch(other, true)
      await who('private')
      await hash(other, '#/')
      await never(other, 'Home, opened again')
      // Home open, and scrolled to the cards after it: they stay where they are.
      await again()
      const at = () => other.evaluate((x) => { const s = [...document.querySelectorAll('.soc-slot')].find((e) => e.dataset.id !== x && e.getBoundingClientRect().bottom > 60); return s && [s.dataset.id, Math.round(s.getBoundingClientRect().top)].join(' ') }, id)
      await other.evaluate(() => scrollTo(0, 900))
      await other.waitForTimeout(400)
      const was = await at()
      await watch(other, true)
      await who('private')
      await never(other, 'Home, open')
      expect((await at()) === was, `the cards moved: ${was} → ${await at()}`)
      // An answer read before the change that comes after it: held here until the change has been told.
      await again()
      await other.evaluate(() => {
        const get = IDBObjectStore.prototype.get   // of `rev`: whether what was read still stands (WEB-148)
        window.__held = 0
        const free = new Promise((ok) => (window.__free = () => { IDBObjectStore.prototype.get = get; ok() }))
        IDBObjectStore.prototype.get = function (...a) {
          const r = get.apply(this, a), late = {}
          if (a[0] !== 'rev') return r
          r.onsuccess = () => { window.__held++; free.then(() => { late.result = r.result; late.onsuccess() }) }
          return late
        }
      })
      await other.click('.soc-again')
      await other.waitForFunction(() => window.__held > 0)
      await watch(other, true)
      await who('private')
      await other.waitForFunction(() => window.__on > 3)
      await other.evaluate(() => window.__free())
      await other.waitForTimeout(600)
      await never(other, 'Home, refreshed as it was closed')
      // A neighbour on Watch: the lap in sight stays.
      await again()
      await other.click('.soc-watch-all')
      await other.waitForSelector(`.w-lap[data-id="${id}"]`)
      await other.keyboard.press('ArrowDown')
      await other.waitForFunction((x) => { const l = document.querySelector('.w-lap:not([inert])'); return l && l.dataset.id !== x }, id)
      const lap = await other.getAttribute('.w-lap:not([inert])', 'data-id')
      await other.waitForTimeout(1500)
      await watch(other, true)
      await who('private')
      await never(other, 'Watch')
      expect((await other.getAttribute('.w-lap:not([inert])', 'data-id')) === lap, 'Watch went to another lap')
      // Its own page; and the page of another lap keeps what is being written on it.
      await who('public')
      await other.goto(other.base + `#/lap/${id}`)
      await other.reload()
      await other.waitForSelector('.soc-lap h1')
      const third = await reader(page, 'kerb_heron')
      await hash(third, '#/lap/s9')
      await third.fill('.soc-say input, .soc-say textarea', 'half a word')
      await who('private')
      await other.waitForSelector('.soc-failed')
      await third.waitForTimeout(300)
      expect((await third.inputValue('.soc-say input, .soc-say textarea')) === 'half a word', 'a comment half written went')
      await third.close()
    })

    await step('muted', async () => {
      const mute = async (p, act) => {
        await profile(p)
        await moderate(p, '.soc-profile-head .soc-more-act')
        await p.click(`.soc-mod li button:has-text("${act}")`)
        await p.waitForSelector('.soc-mod [role=status]')
        await p.click('.soc-mod >> text="Done"')
      }
      await who('public')
      await other.goto(other.base + '#/')
      await other.reload()
      await home(other)
      await mute(other, 'Mute')
      // The records beside the laps are everybody's: a mute takes nothing from them.
      await watch(other, false, card)
      await hash(other, '#/')
      await never(other, 'Home, its driver muted')
      await mute(other, 'Unmute')
      await other.reload()
      await home(other)
      const third = await reader(page, 'kerb_heron')
      await watch(other, true, card)
      await mute(third, 'Mute')
      await never(other, 'Home, open while its driver was muted in another tab')
      await mute(third, 'Unmute')
      await third.close()
    })

    await step('blocked, signed out, deleted', async () => {
      await who('public')
      await other.goto(other.base + '#/')
      await other.reload()
      await home(other)
      await profile(other)
      await moderate(other, '.soc-profile-head .soc-more-act')
      await other.click('.soc-mod li button:has-text("Block")')
      await other.click('.soc-mod li:nth-child(2) button')
      await other.waitForSelector('.soc-mod [role=status]')
      await other.click('.soc-mod >> text="Done"')
      await watch(other)
      await hash(other, '#/')
      await never(other, 'Home, its driver blocked')
      // Another tab of the author's: signed out here, a lap for nobody else is not there either.
      await who('private')
      const mine = await page.context().newPage()
      mine.errors = page.errors
      await mine.goto(page.base + '?social-latency=400#/')
      await mine.waitForSelector(card)
      await watch(mine, true)
      await hash(page, '#/me')
      await more(page)
      await page.click('text="Sign out"')
      await never(mine, 'Home, signed out in another tab')
      await mine.close()
      // And in this one, with Home kept from before.
      const profileOf = async () => {
        await hash(page, '#/me')
        await page.fill('input[name=handle]', 'you')
        await page.fill('input[name=name]', 'You')
        await page.click('.soc-form >> text=Start')
        await page.waitForSelector('.soc-profile-id >> text=@you')
      }
      await profileOf()
      await page.goto(page.base + '?social-latency=400#/')
      await page.waitForSelector(card)
      await hash(page, '#/me')
      await more(page)
      await page.click('text="Sign out"')
      await page.waitForSelector('.soc-signin')
      await watch(page)
      await hash(page, '#/')
      await never(page, 'Home, signed out in this tab')
      await other.close()
      const last = await reader(page, 'apex_otter', '&social-latency=400')
      await profileOf()
      await who('public')
      await last.reload()
      await home(last)
      await watch(last, true)
      await more(page)
      await page.click('.soc-lap >> text="Delete"')
      await page.click('text=Delete for good?')
      await never(last, 'Home, the lap deleted in another tab')
      expect(!last.out.length, `requests beyond the origin: ${last.out.join(' ')}`)
    })
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return 'unfollowed, muted, blocked or signed out in this tab; closed, muted, deleted or signed out in another: on no frame of Home, its records, Watch or its own page after that, with every answer 400 ms late; the other cards, and a comment half written, stay; 0 foreign requests'
  },

  // WEB-142. Every page that shows somebody's lap, each in a tab of its own, when another tab takes that lap away: it is on none of
  // them once they have heard, nor at any moment after, with every answer 400 ms late; what is left of a page stays, a comment half
  // written with it. Not by frames: a tab behind another has none.
  async 'social-gone-everywhere'(page) {
    const out = foreign(page), tabs = []
    page.setDefaultTimeout(60000)
    // I am in a club and make a challenge, and my lap is then the record of its class, of the reader's own.
    await page.goto(page.base + '#/club/c-early-grid')
    await page.click('.soc-group-head button:has-text("Join the club")')
    await page.waitForSelector('.soc-group-head button:has-text("Leave the club")')
    await hash(page, '#/challenge/new?track=marrow-bay')
    const field = (l) => page.locator('.soc-group-form label', { hasText: l })
    await field('Name').locator('input').fill('Rentals at the Ring')
    await field('Class').locator('select').selectOption('Rental')
    await page.click('.soc-group-form button.primary')
    await page.waitForSelector('.soc-group-head h1 >> text=Rentals at the Ring')
    const challenge = await page.evaluate(() => location.hash)
    await page.goto(page.base + '?one')
    expect(await open(page, gp()) === 'laps', 'no laps')
    const { id } = await shareLap(page, 5, { track: 'Marrow Bay Ring', who: 'public' }), time = '0:44.865'
    // And the one lap of a track of its own: where a track is listed, it says the quickest lap of any class.
    const alone = await shareLap(page, 4, { name: 'Closed Circuit', who: 'public' }), its = '0:45.273'
    await hash(page, `#/lap/${id}`)
    await page.waitForSelector('.soc-lap video')
    await hash(page, '#/lap/s66')
    await page.fill('.soc-say input', 'Braked late?')
    await page.click('.soc-say button[type=submit]')
    await page.waitForSelector('.soc-comments li >> text=Braked late?')

    const newt = async (h) => { const p = await reader(page, 'slipstream_newt', '&social-latency=400', h, 'main.soc'); p.setDefaultTimeout(60000); return p }
    const first = await newt('#/u/you')
    await first.click('.soc-profile-head >> text="Pin as rival"')
    await first.waitForSelector('text="Rival pinned"')
    await hash(first, `#/lap/${id}`)
    await first.click('.soc-lap >> text="Beat this lap"')
    await first.waitForSelector('.soc-lap .soc-goal[aria-pressed=true]')
    await first.click('.soc-save')
    await first.waitForSelector('.soc-save[aria-pressed=true]')

    /** What is on the page of the lap: a link to it, or its time; `only`: where to look, or what alone to look for. */
    const shows = (p, only, t = time) => p.evaluate(([id, time, only]) => {
      window.__shows = () => only ? !!document.querySelector(only) : !!document.querySelector(`main.soc a[href*="${id}"]`) || !!document.querySelector('main.soc')?.textContent.includes(time)
      return window.__shows()
    }, [id, t, only])
    const listen = (p) => p.evaluate(() => {
      window.__was = null
      const c = new BroadcastChannel('pacer.gone')
      c.onmessage = () => {
        c.close()
        // The page's own channel is the older one: it has heard, and is drawn by now.
        window.__was = window.__shows() ? ['at once'] : []
        window.__eye?.disconnect()
        window.__eye = new MutationObserver(() => { if (window.__shows()) window.__was.push('after it') })
        window.__eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
      }
    })
    const link = (at) => `${at} a[href*="${id}"]`, bad = []
    const settle = async (name, p) => {
      await p.waitForFunction(() => window.__was)
      await p.waitForTimeout(900)
      await p.waitForFunction(() => !document.querySelector('main.soc [aria-busy=true], main.soc .soc-skel'))
      const was = await p.evaluate(() => window.__was)
      if (was.length) bad.push(`${name}: ${was[0]}, ${was.length} time(s)`)
    }
    const VIEWS = {
      'its page': [`#/lap/${id}`], 'its session': [`#/session/${id}`], 'its analysis': [`#/lap/${id}/analysis`], 'its corners': [`#/learn/${id}`],
      "my lap's page, against the record": ['#/lap/s3'], 'a lap against it': [`#/lap/s66/vs/${id}`], 'an analysis against it': [`#/lap/s66/analysis/vs/${id}`],
      'side by side': [`#/lap/s90/vs/${id}`, '.soc-pair'], 'a picture of the two': ['#/lap/s3', '[open] .card-sheet'],   // closed, a dialog is on no screen, though in the page until it says so
      'the club': ['#/club/c-early-grid?track=marrow-bay&class=Rental'], 'the challenge': [challenge], 'the challenges': ['#/challenges'], 'the records': ['#/records'],
      'the track': ['#/track/marrow-bay?class=Rental'], 'its driver': ['#/u/you'], 'their progress': ['#/u/you?progress'], 'head to head': ['#/vs/slipstream_newt/you'],
      'my page': ['#/me'], 'my goals': ['#/me?goals', link('.soc-goals')], 'my rivals': ['#/me?goals', link('.soc-rivals')], 'saved': ['#/me?saved'],
      'activity': ['#/activity'], 'explore': ['#/explore'], 'the tracks': ['#/tracks', null, its], 'search': ['#/search?q=closed', null, its],
    }
    await step('opened', async () => {
      const open = async ([name, [h, only, t]]) => {
        const p = await newt(h)
        tabs.push([name, p])
        if (name === 'side by side') await p.click('.soc-pair-on')
        if (name === 'a picture of the two') { await more(p); await p.click('.soc-lap >> text="Save a picture…"') }
        for (let i = 0; !(await shows(p, only, t)); i++) {
          expect(i < 300, `${name}: the lap is not on it to begin with`)
          await p.waitForTimeout(100)
        }
        await p.waitForFunction(() => !document.querySelector('main.soc [aria-busy=true], main.soc .soc-skel'))
      }
      const all = Object.entries(VIEWS)
      while (all.length) await Promise.all(all.splice(0, 5).map(open))
    })
    const tab = (name) => tabs.find(([n]) => n === name)[1], half = tab("my lap's page, against the record")
    await half.fill('.soc-say input', 'half a word')
    await half.evaluate(() => { document.querySelector('.soc-say input').__same = true })
    await step('closed in another tab', async () => {
      for (const [, p] of tabs) await listen(p)
      const other = tabs.filter(([n]) => VIEWS[n][2])
      await seenBy(page, id, 'private')
      await Promise.all(tabs.filter((t) => !other.includes(t)).map(([name, p]) => settle(name, p)))
      for (const [, p] of other) await listen(p)
      await seenBy(page, alone.id, 'private')
      await Promise.all(other.map(([name, p]) => settle(name, p)))
      expect(!bad.length, `the lap stayed: ${bad.join('; ')}`)
      expect(await half.evaluate(() => { const i = document.querySelector('.soc-say input'); return i.__same && i.value }) === 'half a word', 'a comment half written went, or its field was made anew')
      for (const [name, p] of tabs) expect(!!(await p.$('main.soc .soc-failed')) === /^its (page|session|analysis|corners)$/.test(name), `${name}: ${await text(p, 'main.soc .soc-failed')}`)
      expect(/0:48\.841/.test(await text(tab('the challenge'), '.soc-stand') ?? '') || /No lap in it yet/.test(await text(tab('the challenge'), 'main.soc')), 'the challenge was not asked for again')
      expect(!/Closed Circuit/.test(await text(tab('the tracks'), 'main.soc') + await text(tab('search'), 'main.soc')), 'a track with no lap left to see is still listed')
    })
    for (const [name, p] of tabs) if (!/^(the club|my page|a lap against it)$/.test(name)) await p.close()

    await step('muted', async () => {
      await seenBy(page, id, 'public')
      for (const [name, q] of [['the club', link('[aria-labelledby=cl-laps]')], ['my page', link('.soc-teachers')]]) {
        const p = tab(name)
        await p.reload()
        await p.waitForSelector(q)
        await shows(p, q)
        await listen(p)
      }
      await hash(first, '#/u/you')
      await moderate(first, '.soc-profile-head .soc-more-act')
      await first.click('.soc-mod li button:has-text("Mute")')
      await first.waitForSelector('.soc-mod [role=status]')
      for (const name of ['the club', 'my page']) await settle(`${name}, muted`, tab(name))
      expect(!bad.length, `the lap stayed: ${bad.join('; ')}`)
      expect(!!(await tab('the club').$(link('.soc-club-board'))), 'a mute took a lap from a leaderboard')
    })

    // In this very tab: who wrote on another's lap is blocked there, and their own lap, which it is compared with, goes under the open dialog.
    await step('blocked in this tab', async () => {
      const p = tab('a lap against it')
      await p.reload()
      await p.waitForSelector(`.soc-legend a[href*="${id}"]`)
      await p.waitForSelector('.soc-comments li >> text=Braked late?')
      await shows(p, link('.soc-legend'))
      await p.locator('.soc-comments li', { hasText: 'Braked late?' }).locator('.soc-more-act').click()
      await p.waitForFunction(() => document.querySelector('.soc-mod li:nth-child(2) button')?.disabled === false)
      await p.click('.soc-mod li button:has-text("Block")')
      await p.click('.soc-mod li:nth-child(2) button')
      await p.waitForSelector('.soc-mod [role=status]')
      expect(!(await p.evaluate(() => window.__shows())), 'the lap compared with stays when its driver is blocked')
      await p.click('.soc-mod >> text="Done"')
      await p.waitForSelector('.soc-lap h1')
    })

    // My own lap beside the one I learn from, when I am signed out in another tab.
    await step('signed out in another tab', async () => {
      await seenBy(page, id, 'private')
      const mine = await page.context().newPage()
      mine.errors = page.errors
      await mine.goto(`${page.base}?social-latency=400#/learn/s17/vs/${id}`)
      await mine.waitForSelector('.soc-learn .soc-legend')
      expect(await shows(mine), 'my lap is not on Learn')
      await listen(mine)
      await hash(page, '#/me')
      await more(page)
      await page.click('text="Sign out"')
      await settle('Learn, against my own', mine)
      expect(!bad.length, `the lap stayed: ${bad.join('; ')}`)
      await mine.waitForSelector('.soc-learn h1')
      await mine.close()
    })
    const sent = [...out, ...first.out, ...tabs.flatMap(([, p]) => p.out)]
    expect(!sent.length, `requests beyond the origin: ${sent.join(' ')}`)
    return `${tabs.length} pages open at once, the lap closed in another tab: on none of them from then on, the rest of each in its place, a comment half written too; muted: out of the club's laps and "whose lap to learn from", still on the leaderboard; blocked in this tab, under its open dialog; signed out in another, from Learn; 0 foreign requests`
  },

  // WEB-142. The store taken over by a build with a higher number: this tab says so once, writes and reads nothing more, and keeps what is typed.
  async 'store-newer-build'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/lap/s9')
    await page.waitForSelector('.soc-comments li')
    const kept = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(); g.onsuccess = () => { o.result.close(); ok(JSON.stringify(g.result.filter((r) => !('rev' in r)))) } } }))
    await page.click('.soc-like')
    await page.waitForSelector('.soc-like[aria-pressed=true]')
    await page.waitForFunction(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').get('like:s9'); g.onsuccess = () => { o.result.close(); ok(!!g.result) } } }))
    await page.fill('.soc-say input', 'Half a thought')
    expect(!(await page.$('#pacer-old')), 'it says so with no newer build')
    // The newer build, in a tab of its own: the next number, and a record as only it writes them.
    const newer = await page.context().newPage()
    await newer.goto(page.base + 'icons/icon-192.png')   // no page of the app's; the manifest is a download to Firefox
    await step('the newer build takes the store at once', () => newer.evaluate(async () => (await indexedDB.databases()).find((d) => d.name === 'pacer').version).then((v) => newer.evaluate((next) => new Promise((ok, no) => {
      const o = indexedDB.open('pacer', next)
      o.onblocked = () => no(new Error('the older tab holds it'))
      o.onerror = () => no(o.error)
      o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'); t.objectStore('social').put({ id: 'like:s9', at: 5, newer: 'field' }); t.oncomplete = () => { o.result.close(); ok() } }
    }), v + 1)))
    await page.waitForSelector('#pacer-old')
    const said = await text(page, '#pacer-old')
    expect(/^Pacer was updated in another tab\. Copy what you have typed here, then reload: this page saves nothing more\. ?Close$/.test(said), said)
    const was = await kept()
    await step('nothing is written', async () => {
      await page.click('.soc-say button[type=submit]')
      await page.waitForSelector('[aria-labelledby=soc-com] > .soc-err >> text=this page saves nothing more')
      await page.click('.soc-like')
      await page.waitForSelector('.soc-acts .soc-err >> text=this page saves nothing more')
      expect(await page.getAttribute('.soc-like', 'aria-pressed') === 'true', 'a like taken back that was not')
      expect(await kept() === was && /"newer":"field"/.test(was), 'the newer record was written over')
    })
    expect(await page.inputValue('.soc-say input') === 'Half a thought', 'what was typed went')
    expect((await page.$$('#pacer-old')).length === 1, 'it says so more than once')
    await fitsAll(page, (w) => `the line at ${w}`)
    await page.focus('#pacer-old button')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#pacer-old', { state: 'detached' })
    await step('another page says why', async () => {
      await hash(page, '#/me')
      await page.waitForSelector('.soc-failed >> text=this page saves nothing more')
      expect(!(await page.$('#pacer-old')), 'it says so a second time')
    })
    // Opened from then on, as an older build still in a cache is: the same line, and the analysis works on.
    await step('opened after it', async () => {
      await page.goto(page.base + '?later')
      expect(await open(page, gp()) === 'laps', 'no laps')
      await page.waitForSelector('#pacer-old')
      const n = await newer.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const c = o.result.transaction('sessions').objectStore('sessions').count(); c.onsuccess = () => { o.result.close(); ok(c.result) } } }))
      expect(n === 0, 'a recording was kept')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a store with a higher number: taken at once; this tab says it in one line, once, closed by the keyboard; a comment and a like refused with the same words, the newer record as it was, the comment still in its field; inside 360, 768 and 1280 px; a tab opened later says it too and still reads a recording; 0 foreign requests'
  },

  // WEB-111. Mute, block, report, from a lap, a comment and a driver's page: what goes, from where, at once; what says that
  // nothing is sent; all of it listed on Me and undone there.
  async 'social-block-report'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/lap/s9')
    await page.waitForSelector('.soc-comments li')
    const names = () => page.$$eval('.soc-comments li b', (b) => b.map((x) => x.textContent))
    const before = await names(), author = await text(page, '.soc-lap-head .soc-who b'), handle = (await page.getAttribute('.soc-lap-head .soc-who', 'href')).slice(4)
    const them = before.find((n) => n !== author), theirs = await page.$$eval('.soc-comments li', (l, n) => l.find((x) => x.querySelector('b').textContent === n).querySelector('a').getAttribute('href'), them)
    const line = `.soc-comments li:nth-child(${before.indexOf(them) + 1})`
    const sheet = async (sel, button) => {
      await moderate(page, sel)
      await page.click(`.soc-mod li button:has-text("${button}")`)
    }
    const done = async () => { const t = await page.waitForSelector('.soc-mod [role=status]').then((e) => e.textContent()); await page.click('.soc-mod >> text="Done"'); await page.waitForSelector('.soc-dialog', { state: 'detached' }); return t }

    // The report of a comment, by the keyboard; Esc first, which gives the focus back.
    const dots = page.locator(`${line} .soc-more-act`)
    await dots.press('Enter')
    await page.waitForSelector('.soc-mod')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.soc-dialog', { state: 'detached' })
    expect(await dots.evaluate((e) => e === document.activeElement), 'Esc lost the focus')
    await dots.press('Enter')
    await page.locator('.soc-mod li button', { hasText: 'Report the comment' }).press('Enter')
    await page.waitForFunction(() => document.activeElement?.matches('.soc-mod input[type=radio]'))
    expect(await page.$eval('.soc-mod button.primary', (b) => b.disabled) && /Nothing is sent anywhere/.test(await text(page, '.soc-mod')), 'a report with no reason, or one that does not say it stays')
    await page.keyboard.press('Space')
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => document.querySelectorAll('.soc-mod input')[1].checked)
    for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80); await fits(page, `the report at ${w}`) }
    await page.keyboard.press('Enter')
    expect(/Nothing was sent anywhere/.test(await done()), 'a report does not say that nothing was sent')
    expect((await names()).join() === before.join(), 'a report changed the comments')

    // Blocked from their comment: the lap stays, what they said goes, at once.
    await sheet(`${line} .soc-more-act`, 'Block')
    expect(/for sure\?/.test(await text(page, '.soc-mod li:nth-child(2) button')) && !(await page.$('.soc-mod [role=status]')), 'one press blocked')
    await page.click('.soc-mod li:nth-child(2) button')
    expect(/is blocked/.test(await done()), 'the block does not say so')
    await page.waitForFunction((n) => ![...document.querySelectorAll('.soc-comments li b')].some((b) => b.textContent === n), them)
    const left = before.filter((n) => n !== them)
    expect((await names()).join() === left.join() && (await text(page, '#soc-com')) === (left.length === 1 ? '1 comment' : `${left.length} comments`), `after the block: ${await names()}, "${await text(page, '#soc-com')}"`)
    await hash(page, theirs)
    await page.waitForSelector('.soc-profile-head >> text=Unblock')
    await page.waitForSelector('.soc-profile .soc-empty')
    expect(/Blocked/.test(await text(page, '.soc-profile-id')) && !(await page.$('.soc-tile')) && /neither of you sees/.test(await text(page, '.soc-empty')), 'the page of somebody blocked')
    // To them I am not there.
    const other = await reader(page, theirs.slice(4))
    await other.goto(other.base + '#/u/you')
    await other.waitForSelector('.soc-failed')
    await other.close()   // left in front, it slows this page's frames to one a second on Linux (WEB-130)

    // Muted from the lap: off Home, still at the track and at its address.
    await hash(page, '#/lap/s9')
    await page.waitForSelector('.soc-lap-head')
    await sheet('.soc-lap-head .soc-more-act', 'Mute')
    expect(/is muted/.test(await done()), 'the mute does not say so')
    const home = async () => {
      await page.goto(page.base + '#/')
      await page.reload()
      await page.waitForSelector('.soc-card')
      return new Set(await everyCard(page, (c) => c.querySelector('.soc-by b').textContent))
    }
    const on = await home()
    expect(on.size > 3 && !on.has(author) && !on.has(them), `Home with one muted and one blocked: ${[...on]}`)
    expect(await linksTo(page, `#/u/${handle}`, '.soc-tile', 's9') && /Muted/.test(await text(page, '.soc-profile-id')), 'the page of somebody muted')
    // Blocked from their lap, which is then not there: back on Home.
    await hash(page, '#/lap/s9')
    await sheet('.soc-lap-head .soc-more-act', 'Block')
    await page.click('.soc-mod li:nth-child(2) button')
    await done()
    await page.waitForFunction(() => location.hash === '#/')
    await hash(page, '#/lap/s9')
    await page.waitForSelector('.soc-failed')

    // All of it on Me, after a reload; undone there, one by one.
    await page.goto(page.base + '#/me?privacy')
    await page.reload()
    const part = (name) => page.locator(`.soc-hidden section[aria-label="${name}"]`)
    await part('Reported').locator('li').waitFor()
    expect((await part('Blocked').locator('li').count()) === 2 && (await part('Reported').textContent()).includes(`${them}'s comment`) && /Nothing is sent anywhere/.test(await part('Reported').textContent()), `on Me: ${await text(page, '.soc-hidden')}`)
    for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80); await fits(page, `#/me?privacy, with everything on it, at ${w}`) }
    await part('Reported').locator('button').press('Enter')
    await part('Reported').locator('text=Nothing reported').waitFor()
    for (const n of [1, 0]) { await part('Blocked').locator('button').first().click(); await page.waitForFunction((k) => document.querySelectorAll('.soc-hidden section[aria-label=Blocked] li').length === k, n) }
    if (await part('Muted').locator('li').count()) { await part('Muted').locator('button').click(); await part('Muted').locator('text=Nobody muted').waitFor() }
    const back = await home()
    expect(back.has(author) && back.has(them), 'undone, and still not on Home')
    await hash(page, '#/lap/s9')
    await page.waitForFunction((n) => document.querySelectorAll('.soc-comments li').length === n, before.length)
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return `a comment by ${them} reported by the keyboard, "Nothing was sent"; ${them} blocked: ${before.length} comments → ${left.length} in place, and I am not there for them; ${author} muted: off Home alone; blocked: gone; listed on Me and undone; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-111. The settings on Me: what a new lap starts as, who may comment, what a shared lap holds; and everything shared
  // deleted, asked twice.
  async 'social-privacy'(page) {
    const out = foreign(page)
    expect(await open(page, gp()) === 'laps', 'no laps')
    const first = await shareLap(page, 2, { name: 'Mine Alone' })
    expect(first.was === 'public', `the sheet starts at ${first.was}`)
    await hash(page, '#/me')
    await page.click('.soc-filter >> text=Privacy')
    await page.waitForSelector('.soc-privacy')
    expect(await page.evaluate(() => location.hash) === '#/me?privacy' && await text(page, '.soc-filter [aria-current=page]') === 'Privacy', 'the tab')
    const says = await text(page, '.soc-privacy')
    expect(/Not in it: the place on Earth, the recording's file name, when it was recorded/.test(says) && /can recognise it/.test(says), 'what a shared lap holds')
    const set = async (label, v) => {
      const s = page.locator('.soc-privacy label', { hasText: label }).locator('select')
      await s.selectOption(v)
      await page.waitForTimeout(80)
      await page.waitForFunction(([l, x]) => [...document.querySelectorAll('.soc-privacy label')].find((e) => e.textContent.includes(l)).querySelector('select').value === x, [label, v])
    }
    await set('Who sees a new lap', 'followers')
    const second = await shareLap(page, 3, { track: 'Tinder Hollow' })
    expect(second.was === 'followers', `the sheet starts at ${second.was} after the setting`)
    await hash(page, `#/lap/${second.id}`)
    await page.waitForSelector('.soc-lap-what >> text=Followers')

    // Who may comment: nobody, my followers, everyone; and I always.
    const other = await reader(page, 'kerb_heron')
    const may = async () => { await other.goto(other.base + `#/lap/${first.id}`); await other.reload(); await other.waitForSelector('.soc-say, .soc-closed'); return (await other.$('.soc-say')) ? 'may' : text(other, '.soc-closed') }
    expect(await may() === 'may', 'nobody may comment at first')
    for (const [v, want] of [['nobody', /takes no comments/], ['followers', /Only .*followers can comment/], ['everyone', /^may$/]]) {
      await hash(page, '#/me?privacy')
      await page.waitForSelector('.soc-privacy')
      await set('Who can comment', v)
      expect(want.test(await may()), `comments for ${v}: ${await may()}`)
      await hash(page, `#/lap/${first.id}`)
      await page.waitForSelector('.soc-say input')
    }
    await page.fill('.soc-say input', 'mine to say')
    await page.click('.soc-say >> text=Post')
    await page.waitForSelector('.soc-comments >> text=mine to say')
    expect(!(await page.$('.soc-comments .soc-more-act')), 'my own comment offers a report')

    // Everything deleted: one press asks, looking away forgets it, two do it.
    await page.goto(page.base + '#/me?privacy')
    await page.reload()
    await page.waitForSelector('.soc-privacy')
    expect(await page.locator('.soc-privacy label', { hasText: 'Who sees a new lap' }).locator('select').inputValue() === 'followers', 'the setting after a reload')
    for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(80); await fits(page, `#/me?privacy at ${w}`) }
    const all = page.locator('.soc-privacy section[aria-labelledby=soc-all] button')
    await all.press('Enter')
    await page.waitForFunction(() => /for good\?/.test(document.querySelector('[aria-labelledby=soc-all] button').textContent))
    await all.evaluate((b) => b.blur())
    await page.waitForFunction(() => !/for good\?/.test(document.querySelector('[aria-labelledby=soc-all] button').textContent))
    expect((await text(page, '.soc-stats')).startsWith('Laps2'), 'one press deleted')
    await all.press('Enter')
    await page.waitForFunction(() => /for good\?/.test(document.querySelector('[aria-labelledby=soc-all] button').textContent))
    await all.press('Enter')
    await page.waitForSelector('.soc-privacy >> text=Deleted: 2 laps and 1 comment.')
    await page.waitForFunction(() => document.querySelector('.soc-stats').textContent.startsWith('Laps0'))
    for (const p of [page, other]) {
      for (const { id } of [first, second]) { await p.goto(p.base + `#/lap/${id}`); await p.reload(); await p.waitForSelector('.soc-failed') }
      expect(!(await linksTo(p, '#/', '.soc-card', first.id)), 'a deleted lap is on Home')
      await linksTo(p, '#/tracks', '.soc-tile', first.id)
      expect(!/Mine Alone/.test(await text(p, '.soc-tracks')), 'my track is still listed')
    }
    await page.goto(page.base + '#/me')
    await page.waitForSelector('.soc-profile-id >> text=@you')
    expect(!out.length && !other.out.length, `requests beyond the origin: ${[...out, ...other.out].join(' ')}`)
    return 'a new lap starts at the setting; nobody, followers and everyone may comment as set, I always; what a lap holds is said; two laps, a comment and a track deleted at the second press, the profile kept; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-131. The sheet filled in, so that one press is enough: another recording of the same circuit is known by its line, with the
  // class and the conditions of the last lap there and who saw it; the caption is only offered, and what it says holds.
  async 'social-share-one-press'(page) {
    const out = foreign(page), field = (l) => page.locator('.soc-sheet label', { hasText: l }).locator('select'), at = field(/^Track(?! name)/)
    const now = async () => ({ track: await at.evaluate((s) => s.selectedOptions[0].textContent), cls: await field('Class').inputValue(), cond: await field('Conditions').inputValue(), who: await field('Who can see it').inputValue() })
    const sheet = async () => { await page.click('#nav >> text=Share lap'); await sheetReady(page); await page.waitForFunction(() => /Suggested/.test(document.querySelector('.soc-offer')?.textContent)) }
    const offer = () => text(page, '.soc-offer .tnum'), caption = page.locator('.soc-sheet input[role=combobox]')
    const is = async (want, what) => { const g = JSON.stringify(await now()); expect(g === JSON.stringify(want), `${what}: ${g}`) }
    expect(await open(page, gp(), '?one') === 'laps', 'no laps')
    const order = (await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map((t, i) => [t, i + 1]).sort((a, b) => secs(a[0]) - secs(b[0])), [quick] = order[0], [slow, sn] = order[order.length - 1]
    await step('the first lap here', async () => {
      await page.click(`${LAPS}:nth-child(${sn}) td:nth-child(2)`)
      await sheet()
      expect(await offer().then((t) => t.startsWith(`${slow}, top speed `)), `offered ${await offer()}`)
      await page.fill('.soc-where input', 'Haste Lane')
      await field('Class').selectOption('Shifter')
      await field('Conditions').selectOption('Wet')
      await field('Who can see it').selectOption('private')
      await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text=Done')
      await sheet()
      expect(!/last time/.test(await offer()), `the same recording is "last time": ${await offer()}`)
      await page.click('.soc-sheet >> text=Cancel')
    })
    // The same drive under other names: to the app another recording.
    const dir = join(tmp, 'again'), files = gp().map((f) => join(dir, basename(f).replace(/\d{4}(?=\.)/, '0777')))
    mkdirSync(dir, { recursive: true })
    gp().forEach((f, i) => cpSync(f, files[i]))
    const start = { track: 'Haste Lane', cls: 'Shifter', cond: 'Wet', who: 'private' }, said = `${quick}, ${((secs(slow) - secs(quick)) / 1000).toFixed(1)} s quicker than last time here`
    await step('another recording', async () => {
      expect(await open(page, files, '?two') === 'laps', 'no laps')
      await sheet()
      await is(start, 'the sheet starts at')
      expect(await text(page, '.soc-sheet .soc-time') === quick && /Known by the line/.test(await text(page, '.soc-where')), `not the fastest, or not known by its line: ${await text(page, '.soc-where')}`)
      expect(await offer() === said && await caption.inputValue() === '', `offered "${await offer()}", not "${said}", or put in unasked`)
      for (const w of [360, 768, 1280]) {
        await sized(page, w)
        await fits(page, `the sheet at ${w}`)
        expect(await page.$eval('.soc-sheet button.primary', (b) => { b.closest('dialog').scrollTop = 0; const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b && r.bottom <= innerHeight }), `Share is out of sight at ${w}`)
      }
    })
    await step('the caption', async () => {
      await caption.fill('New tyres.')
      await page.click('.soc-offer button')
      expect(await caption.inputValue() === `New tyres. ${said}` && await page.isDisabled('.soc-offer button'), await caption.inputValue())
      await field('Conditions').selectOption('Dry')
      await page.waitForFunction(() => document.querySelector('.soc-sheet input[role=combobox]').value === 'New tyres.')
      expect(/top speed/.test(await offer()), `a dry lap beside a wet one: ${await offer()}`)
      await field('Conditions').selectOption('Wet')
      await field('Who can see it').selectOption('public')
      await page.waitForFunction(() => /top speed/.test(document.querySelector('.soc-offer').textContent)).catch(() => { throw new Error('the time of a lap only I see is offered to everyone') })
      await page.click('.soc-sheet >> text=Cancel')
    })
    await step('another track, and back', async () => {
      await sheet()
      await at.selectOption({ label: 'Tinder Hollow' })
      await page.waitForFunction(() => /Rental/.test([...document.querySelectorAll('.soc-sheet label')].find((l) => /^Class/.test(l.textContent)).querySelector('select').value))
      await is({ ...start, track: 'Tinder Hollow', cls: 'Rental', cond: 'Dry' }, 'where I have no lap')
      await field('Class').selectOption('Junior')
      await at.selectOption({ label: 'Haste Lane' })
      await page.waitForFunction(() => [...document.querySelectorAll('.soc-sheet label')].find((l) => /^Conditions/.test(l.textContent)).querySelector('select').value === 'Wet')
      await is({ ...start, cls: 'Junior' }, 'what was picked by hand')
      await page.click('.soc-sheet >> text=Cancel')
    })
    await step('one press, before anything is in', async () => {
      expect(await open(page, files, '?three&social-latency=600') === 'laps', 'no laps')
      await page.click('#nav >> text=Share lap')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap-what')
      const what = await text(page, '.soc-lap-what')
      expect(/^Haste Lane.*Shifter.*Wet.*Only me/.test(what) && await text(page, '.soc-lap h1') === quick && !(await page.$('.soc-caption')), what)
    })
    await step('never wider than the setting', async () => {
      await page.goto(page.base + '?four#/me?privacy')
      await page.locator('.soc-privacy label', { hasText: 'Who sees a new lap' }).locator('select').selectOption('followers')
      await page.waitForTimeout(150)
      const l = await step('again', () => shareAgain(page, files))
      expect(l === 'private', `the last was only for me, and it starts at ${l}`)
      await page.locator('.soc-sheet label', { hasText: 'Who can see it' }).locator('select').selectOption('public')
      if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await step('done', () => page.click('.soc-sheet >> text="Done"'))
      await step('and once more', sheet)
      expect((await now()).who === 'followers', `the setting says followers, and it starts at ${(await now()).who}`)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `another recording known by its line, with its last class, conditions and audience; "${said}" offered, put in when asked and gone when no longer so; pressed at once it shares the same; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-131. What a shared lap says, held to the leaderboard and to "Learn this lap" itself; the same laps to learn from on Me and on
  // a lap's page, none of them a muted driver's.
  async 'social-shared-says'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?s') === 'laps', 'no laps')
    const order = (await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map((t, i) => [t, i + 1]).sort((a, b) => secs(a[0]) - secs(b[0])), [quick, qn] = order[0], [slow, sn] = order[order.length - 1]
    const says = async () => {
      await page.waitForSelector('.soc-says dl[aria-busy=false]', { timeout: 30000 })
      await readable(page, 'what the lap says')
      return page.$$eval('.soc-says dl > div', (d) => Object.fromEntries(d.map((x) => [x.children[0].textContent, x.children[1].textContent])))
    }
    const share = async (n, track, who) => {
      await hash(page, '#/analyse')
      await page.click(`${LAPS}:nth-child(${n}) td:nth-child(2)`)
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      const f = (l) => page.locator('.soc-sheet label', { hasText: l }).locator('select')
      await f(/^Track(?! name)/).selectOption({ label: track })
      await f('Class').selectOption('Rental')
      await f('Who can see it').selectOption(who)
      if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      return { ...(await says()), id: (await page.locator('.soc-sheet a', { hasText: 'See it' }).getAttribute('href')).slice('#/lap/'.length) }
    }
    const said = (d) => `${(Math.abs(d) / 1000).toFixed(3)} s ${d < 0 ? 'quicker' : 'slower'} than `
    const a = await step('a first lap', () => share(sn, 'Tinder Hollow', 'public'))
    for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `what it says at ${w}`) }
    const link = await page.locator('.soc-says a', { hasText: 'Learn this lap' }).getAttribute('href')
    await page.click('.soc-says a >> text=Learn this lap')
    await step('the corner is the lesson\'s first', async () => {
      await page.waitForSelector('.soc-learn .soc-steps [aria-current]', { timeout: 30000 })
      const n = link.match(/^#\/learn\/[^/]+\/vs\/([^?]+)(?:\?c=(\d+))?$/), on = await text(page, '.soc-learn .soc-steps [aria-current]'), first = await text(page, '.soc-learn .soc-steps nav button'), lead = await text(page, '.soc-lead')
      expect(!(await page.$('.soc-dialog')) && n[1] === a.id && on.includes(n[2]) && first.includes(n[2]) && a['Most time lost'].startsWith(`C${n[2]}: ${lead.match(/You lose ([\d.]+ s)/)?.[1]} beside `), `${link} says "${a['Most time lost']}", the lesson is on ${on} of ${first}…: ${lead}`)
    })
    await hash(page, '#/track/tinder-hollow?class=Rental')
    await page.waitForSelector('.soc-board tr.mine')
    const rows = await page.$$eval('.soc-board tbody tr', (r) => r.map((x) => ({ who: x.querySelector('.soc-who > span:last-child').textContent, link: x.querySelector('.soc-who').hash, t: x.children[2].textContent, mine: x.classList.contains('mine') })))
    const me = rows.findIndex((r) => r.mine), top = rows[0]
    expect(me > 1, `too few quicker laps for the case: ${JSON.stringify(rows)}`)
    expect(a['In Rental'] === `${me + 1} of ${rows.length} drivers at Tinder Hollow` && a['My best before'] === 'None: my first Rental lap here' && a['Class record'] === `${said(secs(slow) - secs(top.t))}${top.t}, ${top.who}`, `${JSON.stringify(a)}, the board ${JSON.stringify(rows)}`)
    const teachers = async (h) => {
      await hash(page, h)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-teachers') && !document.querySelector('main [aria-busy=true]'), h)
      return page.$$eval('.soc-teachers li a', (l) => l.map((x) => ({ who: x.querySelector('b').textContent, t: x.querySelector('.tnum').textContent, by: x.querySelector('.note').textContent, to: x.hash })))
    }
    const near = await step('the same on Me', async () => {
      const l = await teachers('#/me'), by = l.map((x) => secs(slow) - secs(x.t))
      expect(l.length >= 1 && l.length <= 3 && new Set(l.map((x) => x.who)).size === l.length && by.every((d, i) => d > 0 && (!i || d >= by[i - 1]) && l[i].by.startsWith(`${(d / 1000).toFixed(3)} s quicker`) && (!i || d <= 0.02 * secs(slow))), JSON.stringify(l))
      expect(secs(l[0].t) >= secs(rows[me - 1].t), `the nearest offered is ${l[0].t}, the board has ${rows[me - 1].t} right above mine`)
      expect(l[0].to === link.split('?')[0] && a['Most time lost'].includes(` beside ${l[0].who}'s ${l[0].t}`) && l.every((x) => x.to.endsWith(`/vs/${a.id}`)), `Me offers ${l[0].to}, the sheet ${link}`)
      await fitsAll(page, (w) => `Me at ${w}`)
      return l
    })
    await step('on a lap\'s page', async () => {
      const own = await teachers(`#/lap/${a.id}`)
      expect(JSON.stringify(own) === JSON.stringify(near), `my lap offers ${JSON.stringify(own)}, Me ${JSON.stringify(near)}`)
      await fitsAll(page, (w) => `the lap at ${w}`)
      const id = near[0].to.split('/')[2], there = await teachers(`#/lap/${id}`)
      expect(!there.some((x) => x.to.includes(`/${id}/`)), 'the lap one is on is offered on its own page')
      await hash(page, '#/lap/s1')
      await page.waitForFunction(() => location.hash === '#/lap/s1' && document.querySelector('.soc-lap h1') && document.querySelector('.soc-teachers'))
    })
    await step('a driver I muted', async () => {
      await hash(page, rows.find((r) => r.who === near[0].who).link)
      await page.click('.soc-profile-head .soc-more-act')
      await page.click('.soc-dialog >> text=/^Mute/')
      await page.waitForSelector('.soc-mod [role=status]')
      await page.keyboard.press('Escape')
      await page.waitForSelector('.soc-profile-head .soc-tag >> text=Muted')
      const l = await teachers('#/me')
      expect(!l.some((x) => x.who === near[0].who), `${near[0].who}, muted, is still offered`)
    })
    await step('a private lap, quicker', async () => {
      const b = await share(qn, 'Tinder Hollow', 'private')
      expect(b['In Rental'] === 'No place: only public laps have one' && b['My best before'] === `${said(secs(quick) - secs(slow))}${slow}`, JSON.stringify(b))
      await page.click('.soc-sheet >> text=Done')
    })
    await step('alone at a track', async () => {
      const c = await share(sn, 'New track…', 'public')
      expect(c['In Rental'] === '1 of 1 driver at My track' && c['Class record'] === 'This lap' && c['Most time lost'] === 'No quicker public Rental lap here to learn from', JSON.stringify(c))
      await page.click('.soc-sheet >> text=Done')
      expect((await teachers('#/me')).length === 0 && await text(page, '.soc-teachers p') === `Nobody else has a public Rental lap at My track quicker than my ${slow}.`, await text(page, '.soc-teachers'))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${a['In Rental']}, ${a['Class record']}; ${a['Most time lost']}, the lesson's own first corner; ${near.length} laps to learn from on Me and on my lap, none by a driver I muted; a private lap has no place; alone, one line; 0 foreign requests`
  },

  // WEB-131. From Home to one's first shared lap: "Share a lap…", the file, Share. (Before: Choose files, the file, Share lap…, Share.)
  // The sheet comes by itself for that file alone, not for one opened after the dialog was given up.
  async 'social-first-lap'(page) {
    const out = foreign(page)
    let presses = 0, turn = 0
    const press = async (sel) => { presses++; await page.click(sel) }
    const from = async (h, sel) => {
      await page.goto(`${page.base}?t${turn++}#/${h}`)
      await page.evaluate(() => { window.showOpenFilePicker = undefined })
      await page.waitForSelector(sel)
      const [ask] = await Promise.all([page.waitForEvent('filechooser'), press(sel)])
      return ask
    }
    await step('given up', async () => {
      await from('', '.soc-head button >> text=Share a lap')
      await page.mouse.click(5, 300)
      await page.setInputFiles('#file', gp())
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await page.waitForTimeout(700)
      expect(!(await page.$('.soc-dialog')), 'a recording opened to be looked at is offered to be shared')
      await hash(page, '#/')
      await page.waitForSelector('.soc-open')
      await page.click('.soc-head button >> text=Share a lap')
      await page.waitForSelector('.soc-dialog .soc-time')
      expect(await page.evaluate(() => location.hash) === '#/analyse', 'the open recording is not where it is shared from')
      await page.keyboard.press('Escape')
      await page.waitForSelector('.soc-dialog', { state: 'detached' })
    })
    for (const [h, sel] of [['', '.soc-head button >> text=Share a lap'], ['me', '.soc-profile .soc-empty button >> text=Share a lap']]) await step(h || 'Home', async () => {
      presses = 0
      if (h) { await page.goto(page.base + '?m#/me'); await page.waitForSelector(sel); await fitsAll(page, (w) => `an empty Me at ${w}`) }
      const ask = await from(h, sel)
      await ask.setFiles(hurt())
      await page.waitForSelector('.soc-dialog .soc-time', { timeout: 30000 })
      const best = Math.min(...(await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map(secs))
      expect(secs(await text(page, '.soc-dialog .soc-time')) === best, 'not the fastest lap')
      if (h) return
      await press('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      expect(presses === 2, `${presses} presses beside the file`)
      await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'); t.objectStore('social').clear(); t.oncomplete = () => { o.result.close(); ok() } } }))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'two presses and the file, from Home and from an empty Me, with the fastest lap ready; a dialog given up is forgotten; with a recording open one press is the sheet; 0 foreign requests'
  },

  // WEB-109. Share never refuses: pressed the moment the sheet is up, with the list of tracks 900 ms away, it waits,
  // says so (not before a quarter of a second), and shares; the same recording again finds its track, not a second
  // one; when the tracks come nothing in the sheet moves; a name left empty is given.
  async 'social-share-early'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?social-latency=900') === 'laps', 'no laps')
    await page.waitForSelector('#nav >> text=Share lap')
    /** Opens the sheet and presses Share in the frame it is there; what it said of waiting, and when. */
    const early = (how) => page.evaluate(async (by) => {
      const frame = () => new Promise((ok) => requestAnimationFrame(ok))
      ;[...document.querySelectorAll('#nav button')].find((b) => b.textContent.startsWith('Share lap')).click()
      let sheet
      while (!(sheet = document.querySelector('.soc-sheet form, form.soc-sheet, .soc-sheet')) || !sheet.querySelector('button.primary')) await frame()
      if (sheet.querySelector('.soc-check input')?.checked) sheet.querySelector('.soc-check input').click()   // no video
      await frame()
      const n = sheet.querySelector('.soc-fields select').options.length, asked = !!sheet.querySelector('.soc-where input'), t0 = performance.now()
      by === 'Enter' ? sheet.querySelector('button.primary').form.requestSubmit() : sheet.querySelector('button.primary').click()
      let said = null, stuck = null
      while (!/Shared on this browser/.test(document.querySelector('.soc-sheet')?.textContent ?? '')) {
        const s = document.querySelector('.soc-sheet [role=status]')?.textContent, bad = document.querySelector('.soc-sheet :invalid')
        if (s && !said) said = [s, performance.now() - t0]
        if (bad) { stuck = `the browser refuses: ${bad.validationMessage}`; break }
        if (performance.now() - t0 > 20000) { stuck = 'never shared'; break }
        await frame()
      }
      return { n, asked, said, stuck, at: document.querySelector('.soc-sheet')?.textContent.match(/ at (.*?), is on Home/)?.[1] }
    }, how)
    for (const [how, what] of [['click', 'the first share'], ['Enter', 'the same recording again']]) {
      const r = await early(how)
      expect(!r.stuck && r.n === 1 && !r.asked, `${what}: ${JSON.stringify(r)}`)
      expect(/^Waiting for the list of tracks/.test(r.said?.[0] ?? '') && r.said[1] >= 240, `${what}: it said ${JSON.stringify(r.said)}`)
      expect(r.at === 'My track', `${what} is at ${r.at}`)
      await page.click('.soc-sheet >> text=Done')
    }
    await step('nothing moves when the tracks are in', async () => {
      for (const w of [1280, 360]) {
        await page.setViewportSize({ width: w, height: 900 })
        await page.click('#nav >> text=Share lap')
        await page.waitForSelector('.soc-sheet button.primary')
        const boxes = () => page.$$eval('.soc-sheet h2, .soc-sheet label, .soc-sheet button, .soc-sheet .soc-map', (e) => e.filter((x) => !/^Track/.test(x.textContent)).map((x) => { const r = x.getBoundingClientRect(); return [x.textContent.slice(0, 12), r.x, r.y, r.width, r.height].join() }))
        const before = await boxes()
        expect(await page.$eval('.soc-fields select', (s) => s.options.length) === 1, 'the tracks were in already: nothing is proved')
        await sheetReady(page)
        const sel = page.locator('.soc-where select')
        expect(await sel.evaluate((s) => s.selectedOptions[0].textContent) === 'My track', 'its own track is not chosen')
        expect((await boxes()).join('\n') === before.join('\n'), `at ${w}: ${before.join(' / ')} then ${(await boxes()).join(' / ')}`)
        await sel.selectOption({ label: 'New track…' })
        expect((await boxes()).join('\n') === before.join('\n'), `at ${w}: a new track's name moves the fields`)
        await fits(page, `the sheet at ${w}`)
        await page.click('.soc-sheet >> text=Cancel')
      }
    })
    await step('no name given', async () => {
      await page.setViewportSize({ width: 1280, height: 900 })
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-where select').selectOption({ label: 'New track…' })
      await page.fill('.soc-where input', '  ')
      await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      expect(/ at My track 2,/.test(await text(page, '.soc-sheet')), await text(page, '.soc-sheet'))
      await page.click('.soc-sheet >> text=Done')
    })
    await hash(page, '#/tracks')
    await page.waitForSelector('.soc-tile')
    const mine = await page.$$eval('.soc-tile', (t) => t.map((x) => x.textContent).filter((x) => /My track/.test(x)))
    expect(mine.length === 2 && mine.some((t) => /2 laps/.test(t)), `my tracks: ${JSON.stringify(mine)}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'pressed at once, by a click and by Enter, it waited, said so and shared, both to one track; the tracks\' arrival moved nothing at 1280 and 360 px; an empty name was given one; 0 foreign requests'
  },

  // WEB-109. A session shared: the day as the analysis has it (every valid lap, the best, the typical one, the spread), its
  // card, its page, and its best lap as a lap like any other; sample sessions; a post of an older build, which has none.
  async 'social-session'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    const laps = await page.$$eval(LAPS, (r) => r.map((x) => [parseInt(x.children[0].textContent), x.querySelector('.t').textContent]))
    const T = laps.map(([, t]) => secs(t)), quick = Math.min(...T), bestN = laps[T.indexOf(quick)][0]
    // another lap is chosen: a session's lap is its best all the same
    await page.click(`${LAPS}:nth-child(${bestN === 2 ? 3 : 2}) .t`)
    await page.click('#nav >> text=Share session')
    await sheetReady(page)
    expect(/^Share the session/.test(await text(page, '.soc-sheet h2')) && new RegExp(`${laps.length} laps.*best is lap ${bestN}\\.`).test(await text(page, '.soc-whole')), await text(page, '.soc-sheet'))
    await page.click('.soc-sheet >> text=One lap')
    expect(await page.locator('.soc-sheet label', { hasText: /^Lap/ }).count() === 1, 'one lap: no lap to choose')
    await page.press('.soc-sheet .soc-filter button:last-child', 'Enter')
    await page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input').fill('Day Ring')
    await page.locator('.soc-sheet label', { hasText: 'Caption' }).locator('input').fill('A whole day of it')
    for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(100); await fits(page, `the sheet at ${w}`) }
    await page.click('.soc-sheet button.primary')
    await page.waitForSelector('text=Shared on this browser')
    await page.click('.soc-sheet >> text="See it"')
    /** The page's table and figures. */
    const read = async () => {
      await page.waitForSelector('.soc-session .soc-session-laps tbody tr')
      return page.evaluate(() => ({ rows: [...document.querySelectorAll('.soc-session-laps tbody tr')].map((r) => ({ cells: [...r.children].map((c) => c.textContent), best: r.classList.contains('best'), off: r.classList.contains('off') })),
        facts: Object.fromEntries([...document.querySelectorAll('.soc-trend dl > div')].map((d) => [d.children[0].textContent, d.children[1].textContent])),
        tags: document.querySelector('.soc-session .soc-tags').textContent, title: document.querySelector('.soc-session h1').textContent, open: document.querySelector('.soc-best .soc-btn').hash }))
    }
    /** ...hold together: the gaps, the thirds, the best, the median. */
    const sound = (d, what) => {
      const t = d.rows.map((r) => secs(r.cells[1])), good = d.rows.map((r, i) => (r.off ? NaN : t[i])).filter((x) => x === x).sort((a, b) => a - b), best = d.rows.findIndex((r) => r.best)
      const n = good.length, typical = n % 2 ? good[n >> 1] : (good[n / 2 - 1] + good[n / 2]) / 2
      expect(d.rows.filter((r) => r.best).length === 1 && t[best] === good[0] && secs(d.facts['Best lap']) === good[0], `${what}: the best is ${JSON.stringify(d.rows[best])}, of ${good}`)
      expect(Math.abs(secs(d.facts['Typical lap']) - typical) <= 1 && Math.abs(1000 * parseFloat(d.facts['Typical − best']) - (typical - good[0])) <= 1, `${what}: ${JSON.stringify(d.facts)}, by hand ${typical}`)
      d.rows.forEach((r, i) => {
        if (i !== best) expect(Math.round(1000 * +r.cells[2].replace('−', '-')) === t[i] - t[best], `${what}, lap ${r.cells[0]}: gap ${r.cells[2]}`)
        expect(Math.round(1000 * r.cells.slice(3).reduce((a, b) => a + +b, 0)) === t[i], `${what}, lap ${r.cells[0]}: its thirds ${r.cells.slice(3)}`)
      })
    }
    const mine = await step('its page', async () => {
      const d = await read()
      sound(d, 'my session')
      expect(d.rows.map((r) => `${parseInt(r.cells[0])} ${secs(r.cells[1])}`).join() === laps.map(([n], i) => `${n} ${T[i]}`).join() && parseInt(d.rows.find((r) => r.best).cells[0]) === bestN, `the laps: ${JSON.stringify(d.rows)}, the analysis has ${JSON.stringify(laps)}`)
      expect(d.title === `${laps.length} laps at Day Ring` && d.tags.includes(`Session, ${laps.length} laps`), `${d.title}; ${d.tags}`)
      await drawn(page, '.soc-trend canvas', 6, 'the lap times')
      return page.evaluate(() => location.hash)
    })
    const id = mine.slice('#/session/'.length)
    await step('its best lap is a lap', async () => {
      await page.focus('.soc-session-laps .best a')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-lap h1')
      expect(await page.evaluate(() => location.hash) === `#/lap/${id}` && secs(await text(page, '.soc-lap h1')) === quick, await text(page, '.soc-lap h1'))
      await page.waitForSelector('.soc-lap video', { timeout: 60000 })
      // against another lap of the day, with its corners; then back
      await page.click('.soc-acts >> text=Compare with my other lap')
      await page.waitForFunction(() => /\/vs\//.test(location.hash) && document.querySelector('.soc-corners[aria-busy=false] tbody tr'))
      await page.click('.soc-acts >> text=The whole session')
      await page.waitForSelector('.soc-session')
    })
    await step('its card and what is kept', async () => {
      await hash(page, '#/')
      const card = page.locator('.soc-card').first()
      await card.waitFor()
      expect(new RegExp(`Session, ${laps.length} laps`).test(await card.textContent()) && await card.locator('.soc-thumb').getAttribute('href') === mine && /A whole day of it/.test(await card.textContent()), await card.textContent())
      await drawn(page, '.soc-card .soc-spark', 3, 'the card\'s lap times')
      const kept = await page.evaluate((k) => new Promise((ok) => {
        const o = indexedDB.open('pacer')
        o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').get(`post:${k}`); g.onsuccess = () => { o.result.close(); ok(g.result) } }
      }), id)
      const s = kept.post.session
      expect(s.laps.length === laps.length && Object.keys(s).sort().join() === 'bestN,laps' && s.laps.every((l) => Object.keys(l).every((x) => ['n', 'timeS', 'sectorsS', 'off'].includes(x))) && !/GX\d|\.mp4|"lat|"lon/i.test(JSON.stringify(kept)), `kept: ${JSON.stringify(s).slice(0, 200)}`)
    })
    await step('the sample sessions', async () => {
      for (const h of ['#/session/s6', '#/session/s18']) {
        await hash(page, h)
        await page.waitForFunction((x) => document.querySelector('.soc-best .soc-btn')?.hash === x, h.replace('session', 'lap'))
        const d = await read()
        sound(d, h)
        expect(d.rows.some((r) => r.off) && d.rows.length > 8, `${h}: ${d.rows.length} laps, none spoilt`)
        for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(50); await fits(page, `${h} at ${w}`) }
      }
    })
    await step('a post of an older build', async () => {
      await page.evaluate((k) => new Promise((ok) => {
        const o = indexedDB.open('pacer')
        o.onsuccess = () => {
          const t = o.result.transaction('social', 'readwrite'), s = t.objectStore('social'), g = s.get(`post:${k}`)
          g.onsuccess = () => { delete g.result.post.session; s.put(g.result) }
          t.oncomplete = () => { o.result.close(); ok() }
        }
      }), id)
      await page.goto(`${page.base}?old${mine}`)
      await page.waitForFunction((x) => location.hash === `#/lap/${x}` && document.querySelector('.soc-lap h1'), id)
      expect(secs(await text(page, '.soc-lap h1')) === quick && !(await page.$('text=The whole session')), 'the lap alone')
    })
    await step('deleted', async () => {
      await more(page)
      await page.click('.soc-acts >> text=Delete')
      await page.click('text=Delete for good?')
      await page.waitForFunction(() => location.hash === '#/me')
      await hash(page, mine)
      await page.waitForSelector('.soc-failed')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${laps.length} laps as the analysis has them, the best lap ${bestN}, its video and corners on its own page and back; the card; two sample sessions add up; inside 360, 768 and 1280 px; an older build's post opens as the lap it is; deleted; 0 foreign requests`
  },

  // WEB-109. A first share asks nothing; then a profile: name, handle, colour, home track, class, kart, a line about
  // oneself; shown on Me, on one's cards and after a reload; what it says of the class is where the next share starts;
  // sample drivers have the same; a track one named in haste gets another name.
  async 'social-profile'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    await step('the first share asks nothing', async () => {
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      expect(!(await page.$('.soc-sheet :invalid')), 'a field is waiting for an answer')
      await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.click('.soc-sheet >> text=Choose a name and a colour')
      await page.waitForSelector('.soc-profile h1')
      expect(!(await page.$('.soc-sheet')) && await text(page, '.soc-profile h1') === 'You', await text(page, '.soc-profile h1'))
    })
    const field = (l) => page.locator('.soc-form label', { hasText: l }).locator('input, select')
    const face = () => page.$eval('.soc-profile-head .soc-av', (a) => getComputedStyle(a).backgroundColor)
    const facts = () => page.$$eval('.soc-drives > div', (d) => d.map((x) => [...x.children].map((c) => c.textContent).join(': ')))
    const was = await face()
    await step('edit', async () => {
      await page.click('text=Edit profile')
      await page.waitForFunction(() => document.querySelector('.soc-form select')?.options.length > 4)
      await field('Name').fill('Ada Öz')
      expect(await text(page, '.soc-face .soc-av') === 'AÖ', `the avatar says ${await text(page, '.soc-face .soc-av')}`)
      await page.focus('.soc-face input:checked')
      for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
      await field('Handle').fill('ada_oz')
      await field('Home track').selectOption({ label: 'Marrow Bay Ring' })
      await field('Class').selectOption('Shifter')
      await field('Kart').fill('Blue one, 125 six-speed')
      await field('About').fill('Learning.')
      for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(100); await fits(page, `the form at ${w}`) }
      await page.click('.soc-form >> text=Save')
      await page.waitForFunction(() => document.querySelector('.soc-profile h1')?.textContent === 'Ada Öz' && !document.querySelector('.soc-form'))
    })
    const shown = async (what) => {
      await page.waitForFunction(() => document.querySelector('.soc-profile h1')?.textContent === 'Ada Öz')
      const f = (await facts()).join(' | '), now = await face()
      expect(f === 'Class: Shifter | Kart: Blue one, 125 six-speed | Home track: Marrow Bay Ring' && /@ada_oz/.test(await text(page, '.soc-profile-head')) && /Learning\./.test(await text(page, '.soc-profile-head')), `${what}: ${f}; ${await text(page, '.soc-profile-head')}`)
      expect(now !== was, `${what}: the avatar is still ${was}`)
      return now
    }
    const colour = await shown('saved')
    await page.reload()
    expect(await shown('after a reload') === colour, 'another colour after a reload')
    await step('only the name changed, the rest stays', async () => {
      await page.click('text=Edit profile')
      await page.waitForFunction(() => document.querySelector('.soc-form select')?.options.length > 4)
      await page.click('.soc-form >> text=Save')
      await page.waitForSelector('.soc-form', { state: 'detached' })
      await page.reload()
      expect(await shown('saved again') === colour, 'the colour went')
    })
    await step('a card of mine', async () => {
      await hash(page, '#/')
      const card = page.locator('.soc-card').first()
      await card.waitFor()
      expect(/Ada Öz/.test(await card.textContent()) && await card.locator('.soc-av').evaluate((a) => getComputedStyle(a).backgroundColor) === colour, await card.textContent())
    })
    await step('a track\'s other name', async () => {
      await page.locator('.soc-card').first().locator('.soc-track').click()
      await page.click('text=Rename the track')
      await page.fill('.soc-say input', 'marrow bay ring')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-track-page [role=alert]')
      await page.fill('.soc-say input', 'Haste Lane')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('.soc-track-page h1')?.textContent === 'Haste Lane')
      await hash(page, '#/')
      await page.waitForFunction(() => document.querySelector('.soc-card .soc-track')?.textContent === 'Haste Lane')
      await hash(page, '#/track/marrow-bay')
      await page.waitForFunction(() => document.querySelector('.soc-track-page h1')?.textContent === 'Marrow Bay Ring')
      expect(!(await page.$('text=Rename the track')), 'a sample track can be renamed')
    })
    await step('the next share starts from the class', async () => {
      expect(await open(page, gp(), '?r2') === 'laps', 'no laps')
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      const cls = page.locator('.soc-sheet label', { hasText: 'Class' }).locator('select')
      expect(await cls.inputValue() === 'Rental', `where the last lap was a Rental's it starts from ${await cls.inputValue()}`)   // WEB-131
      await page.locator('.soc-where select').selectOption({ label: 'New track…' })
      await page.waitForFunction(() => [...document.querySelectorAll('.soc-sheet label')].find((l) => /^Class/.test(l.textContent)).querySelector('select').value === 'Shifter').catch(() => { throw new Error('a new track does not start from my class') })
      await page.click('.soc-sheet >> text=Cancel')
    })
    for (const h of ['#/u/apex_otter', '#/u/turbo_turnip', '#/u/kerb_heron']) {
      await hash(page, h)
      await page.waitForFunction((x) => document.querySelector('.soc-profile-head')?.textContent.includes('@' + x), h.slice(4))
      const f = await facts()
      expect(f.length === 3 && /^Class: /.test(f[0]) && /^Kart: \S/.test(f[1]) && /^Home track: /.test(f[2]), `${h}: ${JSON.stringify(f)}`)
      for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(100); await fits(page, `${h} at ${w}`) }
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a first share with nothing asked; name, handle, colour by the arrow keys, home track, class, kart and a line, kept over a reload and a second save, on my card; the class where the next share starts; my track renamed, a taken name refused; three sample drivers with the same; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-109. One numbering per track: every lap of two tracks has the same corners at the same parts of the lap, its rows
  // still adding up to its Δ; a comment pinned to a place has one name on the lap's page and in its analysis,
  // where it is ringed on the map and the chart and leads the cursor there.
  async 'social-corner-numbers'(page) {
    const out = foreign(page), thou = (t) => Math.round(+t.replace('−', '-') * 1000), said = []
    await page.goto(page.base + '#/tracks')
    for (const track of ['tinder-hollow', 'dustbowl-nine']) {
      await hash(page, `#/track/${track}`)
      await page.waitForFunction((t) => location.hash.endsWith(t) && document.querySelector('.soc-track-page .soc-grid a'), track)
      const ids = [...new Set(await page.$$eval('.soc-track-page a[href^="#/lap/"], .soc-track-page a[href^="#/session/"]', (a) => a.map((x) => x.hash.replace('session', 'lap'))))].slice(0, 9)
      expect(ids.length > 6, `${track}: ${ids.length} laps`)
      let judged = 0
      let first = null
      for (const h of ids) {
        await hash(page, h)
        await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-lap .soc-corners[aria-busy=false] tbody tr, .soc-legend > .note'), h)
        if (!(await page.$('.soc-corners'))) continue   // the record: nothing to compare it with, so no table
        judged++
        if (await page.$('.soc-corners-head button')) await page.click('.soc-corners-head >> text=Track order')
        const more = await page.$('.soc-corners tr:not(.go) button')
        if (more) await more.click()
        const got = await page.evaluate(async () => {
          const chart = document.querySelector('.soc-chart'), len = +chart.getAttribute('aria-valuemax'), k = []
          for (const r of document.querySelectorAll('.soc-corners tr.go')) {
            r.querySelector('button').click()
            await new Promise((ok) => setTimeout(ok, 30))
            document.querySelectorAll('video').forEach((v) => v.pause())
            k.push([r.children[0].textContent, +chart.getAttribute('aria-valuenow') / len])
          }
          return { k, rows: [...document.querySelectorAll('.soc-corners tbody tr')].map((r) => r.children[1].textContent), total: document.querySelector('.soc-legend b').textContent }
        })
        first ??= got.k
        expect(got.k.length === first.length && got.k.every(([n, f], i) => n === first[i][0] && Math.abs(f - first[i][1]) < 0.006), `${h}: its corners ${JSON.stringify(got.k)}, those of ${ids[0]} ${JSON.stringify(first)}`)
        expect(got.rows.slice(0, -1).reduce((s, d) => s + thou(d), 0) === thou(got.total) && thou(got.rows.at(-1)) === thou(got.total), `${h}: ${got.rows} do not sum to ${got.total}`)
      }
      expect(judged > 5, `${track}: ${judged} laps judged`)
      said.push(`${judged} laps of ${track} with the same ${first.length}`)
    }
    const names = await step('pinned places', async () => {
      const rec = await (async () => { await hash(page, '#/track/tinder-hollow'); await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]'); return page.$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a.hash) })()
      await hash(page, rec)
      await page.waitForFunction(() => /^C\d+ · /.test(document.querySelector('.soc-lap .soc-comments .soc-pin')?.textContent ?? ''))
      const pins = () => page.$$eval('.soc-comments .soc-pin', (p) => p.map((x) => x.textContent))
      const there = await pins()
      for (const w of [1280, 768, 360]) {
        await page.setViewportSize({ width: w, height: 900 })
        await hash(page, `${rec}/analysis`)
        await page.waitForSelector('.soc-study .gmeter-canvas')
        await page.waitForFunction(() => /^C\d+ · /.test(document.querySelector('.soc-study .soc-pin')?.textContent ?? ''))
        await page.waitForTimeout(150)
        expect((await pins()).join() === there.join(), `at ${w}: on the page ${there}, in the analysis ${await pins()}`)
        for (let i = 0; i < there.length; i++) {
          await page.click(`.soc-study .soc-comments li:nth-child(${i + 1}) .soc-pin`)
          await page.waitForTimeout(80)
          // the ring sits on the cursor the list led to, on both canvases (the marker's own colour, found in the pixels)
          const off = await page.evaluate((k) => ['.soc-map-hit', '.soc-chart'].map((sel) => {
            const box = document.querySelector(`.soc-study ${sel}`), ring = box.querySelectorAll('.soc-ring')[k].getBoundingClientRect(), rx = ring.x + ring.width / 2, ry = ring.y + ring.height / 2
            let best = Infinity
            for (const c of box.querySelectorAll('canvas')) {
              const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, b = c.getBoundingClientRect(), s = b.width / c.width
              let n = 0, x = 0, y = 0
              for (let i = 0; i < d.length; i += 4) if (d[i] > 245 && Math.abs(d[i + 1] - 90) < 6 && Math.abs(d[i + 2] - 54) < 6) { n++; x += (i / 4) % c.width; y += Math.floor(i / 4 / c.width) }
              if (n > 8) best = Math.min(best, sel === '.soc-chart' ? Math.abs(b.x + (s * x) / n - rx) : Math.hypot(b.x + (s * x) / n - rx, b.y + (s * y) / n - ry))
            }
            return best
          }), i)
          expect(off.every((o) => o < 4), `at ${w}, ${there[i]}: its ring is ${off.map((o) => o.toFixed(1))} px from the cursor on the map and the chart`)
        }
        await fits(page, `the analysis at ${w}`)
      }
      return there
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${said.join(', ')}, rows and straights the Δ of each; ${names.join(' and ')} on the page, in the analysis, on its map and its chart at three widths; 0 foreign requests`
  },

  // WEB-112. A track's leaderboard: every table under class, conditions and period is the one counted here from the laps on
  // Home; the filters are the address; the reader's place is said and shown, in a long table too; the outline has the
  // corners' numbers, the history is the Records page's, and the regulars are counted.
  async 'social-track-board'(page) {
    const out = foreign(page), id = 'tinder-hollow', now = new Date(2026, 11, 21, 12), said = []
    await dayAfter(page)
    await shareSome(page, 2, 'Tinder Hollow', 'Senior')
    await hash(page, `#/?track=${id}`)
    await page.waitForSelector('.soc-feed .soc-card')
    const laps = await everyCard(page, (x) => ({ who: x.querySelector('.soc-by b').textContent, time: x.querySelector('.soc-time').textContent, tags: [...x.querySelectorAll('.soc-tag')].map((t) => t.textContent), at: Date.parse(x.querySelector('time').dateTime) }))
    expect(laps.length > 20, `${laps.length} laps at the track`)
    const table = (f) => {
      const since = f.when ? new Date(2026, f.when === 'month' ? 11 : 0, 1).getTime() : 0
      const l = laps.filter((p) => (!f.class || p.tags.includes(f.class)) && (!f.cond || p.tags.includes(f.cond)) && p.at >= since).sort((a, b) => secs(a.time) - secs(b.time) || a.at - b.at)
      return l.filter((p, i) => l.findIndex((q) => q.who === p.who) === i).map((p) => `${p.who} ${p.time}`)
    }
    const shown = () => page.$$eval('.soc-board tbody tr:not(.more)', (r) => r.map((x) => `${x.children[1].querySelector('.soc-who > span:last-child').textContent} ${x.children[2].textContent}`))
    const settled = () => page.waitForSelector('.soc-board-by ~ .soc-scroll[aria-busy=false] tbody tr, .soc-board-by ~ .soc-empty')
    const holds = async (f, what) => {
      await settled()
      const more = await page.$('.soc-board .more button'), want = table(f)
      expect(!more || want.length > 12, `${what}: ${want.length} rows, and not all of them shown`)
      if (more) await more.click()
      const got = await shown()
      expect(got.join() === want.join(), `${what}: ${JSON.stringify(got)}, counted ${JSON.stringify(want)}`)
      const line = await text(page, '.soc-standing').catch(() => ''), k = want.findIndex((w) => w.startsWith('You '))
      if (!want.length) return 0
      if (k < 0) expect(line === 'None of your laps is in this list.', `${what}: "${line}"`)
      else {
        const gapMs = secs(want[k]) - secs(want[0]), m = line.match(/^You are (\d+)(st|nd|rd|th) of (\d+)(, (\d+\.\d{3}) s off)?/)
        expect(m && +m[1] === k + 1 && +m[3] === want.length && (!gapMs || thouOf(m[5]) === gapMs), `${what}: "${line}" for place ${k + 1} of ${want.length}, ${gapMs} ms off`)
        expect(await page.$$eval('.soc-board tbody tr', (r) => r.findIndex((x) => x.className === 'mine')) === k, `${what}: another row is marked as mine`)
      }
      return want.length
    }
    await hash(page, '#/tracks')
    await page.click(`.soc-tile[href="#/track/${id}"]`)
    await step('a long table', async () => {
      await settled()
      const all = table({}), k = all.findIndex((w) => w.startsWith('You ')), got = await shown()
      expect(all.length === 13 && (await page.$('.soc-board .more')), `${all.length} rows, all of them at once`)
      expect(got.includes(all[k]) && all.slice(0, 8).every((w) => got.includes(w)) && got.length < 13, `cut to ${JSON.stringify(got)}`)
      said.push(`${await holds({}, 'everybody')} rows, mine ${k + 1}th`)
    })
    let n = 1
    for (const f of [{ class: 'Senior' }, { class: 'Senior', when: 'month' }, { class: 'Senior', when: 'year' }, { when: 'year' }, { when: 'month' }, { cond: 'Damp' }, { class: 'Rental', cond: 'Dry', when: 'year' }]) {
      await hash(page, `#/track/${id}`)
      await page.waitForFunction(() => !document.querySelector('.soc-board-by .on') && document.querySelector('.soc-board-by [aria-pressed=true]')?.textContent === 'All')
      if (f.class) await page.click(`.soc-board-by >> text=${f.class}`)
      if (f.cond) await page.selectOption('.soc-board-by [aria-label=Conditions]', f.cond)
      if (f.when) await page.selectOption('.soc-board-by [aria-label=Period]', f.when)
      const a = `#/track/${id}?${new URLSearchParams(f)}`
      await page.waitForFunction((x) => location.hash === x, a)
      await page.waitForTimeout(60)
      await holds(f, a)
      n++
    }
    expect(new Set([{}, { when: 'year' }, { when: 'month' }].map((f) => table(f).join())).size === 3, 'the three periods have one table')
    await page.reload()
    await holds({ class: 'Rental', cond: 'Dry', when: 'year' }, 'after a reload')
    await page.goBack()
    await page.waitForFunction(() => location.hash === '#/tracks' || location.hash.startsWith('#/track/'))
    await hash(page, `#/track/${id}?class=Junior&cond=Wet&when=month`)
    await page.click('text=Clear the filters')
    await page.waitForFunction((x) => location.hash === x, `#/track/${id}`)
    await step('the outline, the history, the regulars', async () => {
      await page.waitForFunction(() => [...document.querySelectorAll('.soc-track-head dt')].find((d) => d.textContent === 'Corners')?.nextElementSibling.textContent === '9')
      const labels = await page.evaluate(() => {
        const said = [], real = CanvasRenderingContext2D.prototype.fillText
        CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { if (this.canvas.closest('.soc-track-head')) said.push(t); return real.call(this, t, ...a) }
        document.querySelector('.soc-track-head').style.width = '90%'
        return new Promise((ok) => setTimeout(() => { document.querySelector('.soc-track-head').style.width = ''; CanvasRenderingContext2D.prototype.fillText = real; ok(said) }, 300))
      })
      expect(Array.from({ length: 9 }, (_, i) => `C${i + 1}`).every((c) => labels.includes(c)), `the outline names ${labels}`)
      const turns = await page.$$eval('.soc-turns li', (l) => l.map((x) => [x.children[0].textContent, x.children[1].textContent].join(' '))), regs = await page.$$eval('.soc-two .soc-people li', (l) => l.map((x) => x.querySelector('.soc-who > span:last-child').textContent))
      const count = (w) => laps.filter((p) => p.who === w).length, most = [...new Set(laps.map((p) => p.who))].map(count).sort((a, b) => b - a).slice(0, 5)
      expect(regs.length === 5 && regs.every((r, i) => { const m = r.match(/^(.+) (\d+) laps? · best/); return m && +m[2] === most[i] && count(m[1]) === most[i] }), `who drives here: ${regs}`)
      expect(await text(page, '.soc-turns h2') === 'The Senior record', 'the history is not of my class')
      await drawn(page, '.soc-steps', 2, 'the history')
      await hash(page, '#/records')
      await page.waitForSelector('.soc-record')
      const book = await page.$$eval('.soc-records section', (s, i) => [...s.find((x) => x.querySelector('h2 a').hash.endsWith(i)).querySelectorAll('.soc-record')].find((r) => r.querySelector('.soc-tag').textContent === 'Senior').innerHTML && [...[...s.find((x) => x.querySelector('h2 a').hash.endsWith(i)).querySelectorAll('.soc-record')].find((r) => r.querySelector('.soc-tag').textContent === 'Senior').querySelectorAll('li')].map((l) => [l.children[0].textContent, l.children[1].textContent].join(' ')), id)
      expect(turns.length > 1 && turns.join() === book.slice(0, 5).join(), `the history ${turns}, in the records ${book}`)
      said.push(`${turns.length} turns of the record`)
    })
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const h of [`#/track/${id}`, `#/track/${id}?class=Senior&when=month`, `#/track/${id}?class=Junior&cond=Wet&when=month`]) {
        await hash(page, h)
        await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-bestof[aria-busy=false] table'), h)
        await settled()
        await page.waitForTimeout(100)
        await fits(page, `${h} at ${width}`)
      }
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${n} tables as counted from ${laps.length} laps, in the address and over a reload; ${said.join(', ')}, as on the Records page; 9 corners named on the outline; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-112. The best of everyone: its parts sum to its total to the ms, beside the record; each is whose it says, by the
  // comparison page's own corner table; the reader's own parts, what they lose to it and what their best lap hides, too.
  async 'social-best-of-all'(page) {
    const out = foreign(page), said = []
    const read = async (h, order) => {
      await hash(page, h)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-bestof[aria-busy=false] table') && document.querySelector('.soc-bestof h2').textContent.endsWith(new URLSearchParams(x.split('?')[1]).get('class')), h)
      await page.click(`.soc-bestof-head >> text=${order}`)
      return page.evaluate(() => ({ head: [...document.querySelectorAll('.soc-bestof thead th')].map((t) => t.textContent), tiles: Object.fromEntries([...document.querySelectorAll('.soc-bestof .soc-stats > div')].map((d) => [d.children[0].textContent, [d.children[1].textContent, d.children[2].textContent]])),
        rows: [...document.querySelectorAll('.soc-bestof tbody tr')].map((r) => ({ name: r.children[0].textContent, lap: r.querySelector('.whose a')?.hash, v: [...r.children].slice(1).filter((c) => !c.classList.contains('whose')).map((c) => c.textContent) })), say: document.querySelector('.soc-hiding')?.textContent ?? '', record: document.querySelector('.soc-bestof .soc-stats > div:nth-child(2) a').hash }))
    }
    const adds = (d, what) => {
      const parts = d.rows.slice(0, -1), lap = d.rows.at(-1)
      expect(lap.name === 'Lap' && parts.length > 6, `${what}: ${JSON.stringify(d.rows)}`)
      lap.v.forEach((v, k) => { const s = parts.reduce((t, r) => t + thouOf(r.v[k]), 0); expect(s === thouOf(v), `${what}, column ${k + 1}: the parts sum to ${s} ms, the lap says ${v}`) })
      const total = secs(d.tiles['Best of everyone'][0]), rec = secs(d.tiles.Record[0])
      expect(thouOf(lap.v[0]) === total && total <= rec && thouOf(lap.v[1]) === rec - total && thouOf(d.tiles.Record[1].split(' ')[0]) === rec - total, `${what}: ${JSON.stringify(d.tiles)}, ${lap.v}`)
      return rec - total
    }
    await page.goto(page.base + '#/tracks')
    for (const h of ['#/track/tinder-hollow?class=Shifter', '#/track/marrow-bay?class=Junior', '#/track/dustbowl-nine?class=Senior']) {
      const few = await read(h, 'Most to find first')
      const under = await step(h, async () => { adds(few, 'the first few'); return adds(await read(h, 'Track order'), 'all') })
      expect(!few.head.includes('You') && !few.say, `${h}: parts of mine without a lap: ${few.head}`)
      said.push(`${under} ms under the record`)
      if (h.includes('tinder')) await step('whose', async () => {
        const all = (await read(h, 'Track order')).rows.filter((r) => /^C\d+$/.test(r.name) && r.lap !== few.record && thouOf(r.v[1]) > 0).slice(0, 2)
        expect(all.length, 'the record is the best in every corner')
        for (const r of all) {
          await hash(page, `${few.record}/vs/${r.lap.split('/').at(-1)}`)
          await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-lap .soc-corners[aria-busy=false] tbody tr'), `${few.record}/vs/${r.lap.split('/').at(-1)}`)
          await page.click('.soc-corners-head >> text=Track order')
          const d = await page.$$eval('.soc-corners tr.go', (t, n) => t.find((x) => x.children[0].textContent === n).children[1].textContent, r.name)
          expect(Math.abs(thouOf(d) - thouOf(r.v[1])) <= 1, `${r.name}: the record loses ${r.v[1]} there, ${d} on the page of the two laps`)
        }
        said.push(`${all.map((r) => r.name).join(' and ')} as on the page of the two laps`)
      })
    }
    const [slow, quick] = await shareSome(page, 2, 'Tinder Hollow', 'Senior')
    const h = '#/track/tinder-hollow?class=Senior', few = await read(h, 'Most to find first')
    await step('mine', async () => {
      adds(few, 'the first few')
      const d = await read(h, 'Track order'), lap = d.rows.at(-1), [best, mine, own] = ['Best of everyone', 'Your best parts', 'Your best lap'].map((k) => secs(d.tiles[k][0]))
      adds(d, 'all')
      expect(d.head.slice(-2).join() === 'You,Hiding' && own === quick && slow > quick && mine <= own && mine >= best, `${d.head}: ${JSON.stringify(d.tiles)}`)
      expect(thouOf(lap.v[2]) === mine - best && thouOf(lap.v[3]) === own - mine, `mine: ${lap.v} for ${best}, ${mine}, ${own}`)
      expect(mine < own ? d.say.startsWith(`Your best parts add up to a lap ${((own - mine) / 1000).toFixed(3)} s quicker than your best one: `) : /already has/.test(d.say), `"${d.say}"`)
      const first = few.rows[0], most = Math.max(...d.rows.slice(0, -1).map((r) => thouOf(r.v[3])))
      expect(thouOf(first.v[3]) === most && (mine === own || d.say.includes(first.name)), `the most hides in ${first.name} (${first.v[3]}), ${most} ms at most: "${d.say}"`)
      said.push(`mine: ${own - mine} ms hiding, most in ${first.name}`)
    })
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const o of ['Track order', 'Most to find first']) { await read(h, o); await fits(page, `${o} at ${width}`) }
    }
    await page.focus('.soc-bestof tbody .link')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelectorAll('.soc-bestof tbody tr').length === 20)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `the parts of 4 tables sum to the lap in every column to the ms; ${said.join(', ')}; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-112. Two drivers: each track they share with the times their leaderboards have, who leads, the corners as the page of
  // the two laps counts them, which a link leads to; another driver picked, nobody, oneself, and no track in common.
  async 'social-head-to-head'(page) {
    const out = foreign(page)
    const cards = async (a, b) => {
      await page.waitForFunction(([x, y]) => location.hash === `#/vs/${x}/${y}` && document.querySelector('.soc-versus li') && !document.querySelector('.soc-duel-in[aria-busy=true]') && document.querySelector('.soc-pick select').selectedOptions[0]?.value === x, [a, b])
      return page.$$eval('.soc-versus li', (l) => l.map((x) => ({ track: x.querySelector('h2 a').hash, cls: x.querySelector('.soc-tag').textContent, t: [...x.querySelectorAll('.side a')].map((y) => y.textContent), d: x.querySelector('.soc-duel b').textContent, said: x.querySelector('.soc-duel-in').textContent, go: x.querySelector('.soc-btn').hash })))
    }
    await page.goto(page.base + '#/u/oversteer_owl')
    await step('nothing in common', async () => {
      await page.click('text=Head to head')
      await page.waitForSelector('text=have no track in common yet.')
      expect(await page.evaluate(() => location.hash) === '#/vs/you/oversteer_owl', 'the address')
    })
    await page.waitForFunction(() => document.querySelectorAll('.soc-pick select')[0].options.length > 12)
    await page.selectOption('.soc-pick [aria-label="First driver"]', 'turbo_turnip')
    const all = await cards('turbo_turnip', 'oversteer_owl')
    expect(all.length >= 3 && all.every((c) => c.cls === 'Shifter' && secs(c.t[0]) - secs(c.t[1]) === thouOf(c.d)), JSON.stringify(all))
    const won = all.filter((c) => thouOf(c.d) < 0).length, lost = all.filter((c) => thouOf(c.d) > 0).length, lead = await text(page, '.soc-lead')
    expect(lead === (won === lost ? `Level: each is quicker at ${won} of ${all.length}.` : `${won > lost ? 'Turbo Turnip' : 'Oversteer Owl'} is quicker at ${Math.max(won, lost)} of ${all.length}.`), `"${lead}", ${won} to ${lost}`)
    for (const c of all) await step(c.track, async () => {
      await hash(page, c.track)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-board tbody tr'), c.track)
      const rows = await page.$$eval('.soc-board tbody tr', (r) => Object.fromEntries(r.map((x) => [x.querySelector('.soc-who > span:last-child').textContent, x.children[2].textContent])))
      expect(rows['Turbo Turnip'] === c.t[0] && rows['Oversteer Owl'] === c.t[1], `the leaderboard has ${JSON.stringify(rows)}, the two ${c.t}`)
      await hash(page, c.go)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-lap .soc-corners[aria-busy=false] tbody tr'), c.go)
      const more = await page.$('.soc-corners tr:not(.go) button')
      if (more) await more.click()
      const p = await page.evaluate(() => ({ d: document.querySelector('.soc-legend b').textContent, vs: document.querySelector('.soc-legend a').textContent, k: [...document.querySelectorAll('.soc-corners tr.go')].map((r) => r.children[1].textContent), note: document.querySelector('.soc-corners > .note').textContent, h: document.querySelector('.soc-hero').textContent }))
      const k = p.k.map(thouOf), up = k.filter((v) => v < 0).length, down = k.filter((v) => v > 0).length
      expect(p.h === c.t[0] && p.d === c.d && p.vs === `Oversteer Owl ${c.t[1]}` && p.note.includes("Oversteer Owl's lap's"), `the page of the two laps: ${JSON.stringify(p)}, the card ${JSON.stringify(c)}`)
      for (const [who, n, most] of [['Turbo Turnip', up, -Math.min(...k)], ['Oversteer Owl', down, Math.max(...k)]]) expect(!n || c.said.includes(`${who} is quicker in ${n} of ${k.length} corners, most in C`) && c.said.includes(`(${(most / 1000).toFixed(3)} s)`), `"${c.said}" for ${k}`)
    })
    await step('in the analysis', async () => {
      await page.click('text=Open in analysis')
      await page.waitForFunction(() => /Oversteer Owl's lap \d/.test(document.querySelector('.soc-study .soc-legend')?.textContent ?? '') && document.querySelector('.soc-study .soc-corners[aria-busy=false] tbody tr'))
      expect((await page.$eval('.soc-against select', (s) => s.selectedOptions[0].textContent)).endsWith('· Oversteer Owl'), 'another lap is chosen in the analysis')
    })
    await hash(page, '#/vs/turbo_turnip/apex_otter')
    const mixed = await cards('turbo_turnip', 'apex_otter')
    expect(mixed.length > 2 && mixed.every((c) => c.cls === 'Different classes'), `two classes: ${JSON.stringify(mixed)}`)
    for (const [h, line] of [['#/vs/turbo_turnip/turbo_turnip', 'Pick two different drivers.'], ['#/vs/turbo_turnip/nobody_here', 'Nobody here is called @nobody_here.']]) { await hash(page, h); await page.waitForSelector(`text=${line}`) }
    await shareSome(page, 1, 'Tinder Hollow', 'Shifter')
    await step('me', async () => {
      await hash(page, '#/track/tinder-hollow?class=Shifter')
      await page.click('.soc-board tr:not(.mine) >> text=vs you')
      await page.waitForSelector('.soc-versus li .soc-btn')
      const go = await page.$eval('.soc-versus li .soc-btn', (a) => a.hash)
      expect(/^#\/lap\/s\d+\/vs\/u-/.test(go), `my lap is the page's: ${go}`)
      await page.click('.soc-versus li .soc-btn')
      await page.waitForFunction(() => document.querySelector('.soc-legend a')?.textContent.startsWith('Your lap'))
    })
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const [a, b] of [['captain_understeer', 'slipstream_newt'], ['you', 'turbo_turnip']]) { await hash(page, `#/vs/${a}/${b}`); await cards(a, b); await fits(page, `${a} and ${b} at ${width}`) }
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${all.length} tracks (${won} to ${lost}), times as on the leaderboards, Δ and corners as on the page of the two laps and in the analysis; two classes said so; me; nobody, oneself and no common track in a line; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-119. A driver's progress: each track's laps, best and steps as the laps themselves have them, the parts of the best lap against
  // the first summing to it, and the page of the two saying the same; a private lap is in mine alone; nothing of it fetched before.
  async 'social-progress'(page) {
    const out = foreign(page), asked = []
    page.on('request', (r) => asked.push(r.url()))
    const read = async () => {
      await page.waitForFunction(() => document.querySelector('.soc-progress') && !document.querySelector('main [aria-busy=true], .soc-between[aria-busy=true]'))
      return page.$$eval('.soc-progress', (l) => l.map((s) => ({ name: s.querySelector('h2 a').textContent, cls: s.querySelector('.soc-tag').textContent, stats: Object.fromEntries([...s.querySelectorAll('.soc-stats > div')].map((d) => [d.children[0].textContent, d.children[1].textContent])),
        laps: [...s.querySelectorAll('details tbody tr')].map((r) => ({ day: r.children[0].textContent, t: r.children[1].textContent, best: r.children[2].textContent, id: r.querySelector('a').hash })), parts: [...s.querySelectorAll('.soc-between tbody tr')].map((r) => r.children[1].textContent), go: s.querySelector('.soc-between .note a')?.hash, chart: s.querySelector('canvas')?.getAttribute('aria-label') })))
    }
    const holds = (panels) => panels.map((p) => {
      const t = p.laps.map((l) => secs(l.t)).reverse(), first = t[0], best = Math.min(...t), was = p.laps.map((l) => secs(l.best)).reverse()
      expect(secs(p.stats.Best) === best && +p.stats['Laps shared'] === t.length && +p.stats.Days === new Set(p.laps.map((l) => l.day)).size, `${p.name}: ${JSON.stringify(p)}`)
      expect(t.every((_, i) => was[i] === Math.min(...t.slice(0, i + 1))), `${p.name}: the best then ${was} of ${t}`)
      expect(best === first ? !p.stats['Since the first'] && !p.go : thouOf(p.stats['Since the first']) === best - first, `${p.name}: ${JSON.stringify(p.stats)}, ${first} to ${best}`)
      expect(!!p.chart === t.length > 1 && (!p.chart || p.chart.includes(`${t.length} laps`)), `${p.name}: the chart is said to be "${p.chart}"`)
      if (p.go) { const k = p.parts.map(thouOf), lap = k.pop(); expect(k.length && lap === best - first && k.reduce((a, b) => a + b, 0) === lap, `${p.name}: the parts ${k} are not ${lap}`) }
      return p
    })
    await page.goto(page.base + '#/u/oversteer_owl')
    await page.waitForSelector('.soc-tiles, .soc-tile')
    expect(!asked.some((u) => /\/(Progress|Goals|strive|learn)-/.test(u)), 'the progress is fetched with the page')
    const shown = await text(page, '.soc-stats dd'), tracks = +(await page.$$eval('.soc-stats dd', (d) => d[1].textContent))
    await page.click('.soc-filter >> text=Progress')
    const theirs = holds(await read()), two = theirs.filter((p) => p.go)
    expect(theirs.length === Math.min(4, tracks) && two.length, `${theirs.length} tracks of ${tracks}, ${two.length} with a quicker lap since`)
    for (const c of await page.$$('.soc-climb canvas')) expect((await c.evaluate(inksOf)) > 6, 'a chart is blank')
    await step('the two laps', async () => {
      await hash(page, two[0].go)
      await page.waitForFunction((h) => location.hash === h && document.querySelector('.soc-legend b') && document.querySelector('.soc-legend a'), two[0].go)
      expect(`${await text(page, '.soc-legend b')} s` === two[0].stats['Since the first'], `their page says ${await text(page, '.soc-legend b')}, the progress ${two[0].stats['Since the first']}`)
    })
    await step('mine', async () => {
      await hash(page, '#/me?progress')
      await page.waitForSelector('text=Nothing to show yet.')
      const [slow, mid, quick] = await shareSome(page, 3, 'Tinder Hollow', 'Senior')
      await hash(page, '#/me?progress')
      const [p] = holds(await read())
      expect(JSON.stringify(p.laps.map((l) => secs(l.t))) === JSON.stringify([quick, mid, slow]) && p.cls === 'Senior', `mine: ${JSON.stringify(p.laps)}`)
      await hash(page, p.laps[1].id)
      await page.waitForSelector('.soc-lap h1')
      await more(page)
      await page.selectOption('.soc-lap [aria-label="Who can see it"]', 'private')
      await page.waitForTimeout(200)
      const them = await reader(page, 'turbo_turnip')
      await hash(them, '#/u/you?progress')
      await them.waitForSelector('.soc-progress details tbody tr', { state: 'attached' })
      const seen = await them.$$eval('.soc-progress details tbody tr', (r) => r.map((x) => x.children[1].textContent))
      expect(JSON.stringify(seen.map(secs)) === JSON.stringify([quick, slow]), `another reader sees ${seen}`)
      expect(!them.out.length, `requests beyond the origin: ${them.out}`)
      await them.close()
      await hash(page, '#/me?progress')
      expect((await read())[0].laps.length === 3, 'my private lap is not in my progress')
    })
    for (const width of [360, 768, 1280]) {
      await sized(page, width)
      for (const h of ['#/me?progress', '#/u/oversteer_owl?progress']) { await hash(page, h); await page.waitForFunction((x) => document.querySelector('.soc-filter a[aria-current]')?.hash === x, h); await read(); await page.$$eval('.soc-progress details', (d) => d.forEach((x) => { x.open = true })); await fits(page, `${h} at ${width}`) }
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${theirs.length} tracks of ${shown} laps: best, steps and days as the laps have them, ${two.length} differences the sum of their parts, as on the page of the two laps; my private lap mine alone; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-119. A goal from the leaderboard and one typed: the gap left is my best minus it; a lap that beats it marks it reached, with an
  // entry in Activity; nobody else is told. A rival pinned: the gaps as on the head-to-head, and Activity says when they get ahead.
  async 'social-goals'(page) {
    const out = foreign(page), said = (t) => `${Math.floor(t / 6e4)}:${((t % 6e4) / 1000).toFixed(3).padStart(6, '0')}`
    const at = async (h, sel) => { await hash(page, h); await page.waitForFunction(([x, s]) => location.hash === x && document.querySelector(s) && !document.querySelector('main [aria-busy=true]'), [h, sel]) }
    const goals = async (n) => {
      await at('#/me?goals', '.soc-goal-new input')
      await page.waitForFunction((k) => document.querySelectorAll('.soc-goals > li').length === k && !document.querySelector('.soc-goals [aria-busy=true]'), n)
      return page.$$eval('.soc-goals > li', (l) => l.map((x) => ({ beat: x.querySelector('h3 .tnum').textContent, left: x.querySelector('.soc-goal-left b')?.textContent, best: x.querySelector('.soc-goal-left a')?.textContent, said: x.querySelector('.soc-goal-where p')?.textContent, corners: x.querySelector('.corners')?.textContent, go: x.querySelector('.soc-goal-where .note a')?.hash, done: x.classList.contains('done'), all: x.textContent })))
    }
    expect(await open(page, gp(), '?g') === 'laps', 'no laps')
    const order = (await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map((t, i) => [secs(t), i + 1]).sort((a, b) => a[0] - b[0]), [quick, qn] = order[0], [slow, sn] = order[order.length - 1]
    const share = async (n) => {
      await hash(page, '#/analyse')
      await page.click(`${LAPS}:nth-child(${n}) td:nth-child(2)`)
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
      await page.locator('.soc-sheet label', { hasText: /^Class/ }).locator('select').selectOption('Rental')
      if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text=Done')
    }
    await share(sn)
    const board = '#/track/tinder-hollow?class=Rental'
    await at(board, '.soc-board tr.mine')
    const rows = await page.$$eval('.soc-board tbody tr', (r) => r.map((x) => ({ who: x.querySelector('.soc-who > span:last-child').textContent, link: x.querySelector('.soc-who').hash, t: x.children[2].textContent, aim: x.querySelector('.aim button')?.getAttribute('aria-label'), mine: x.classList.contains('mine') })))
    const me = rows.findIndex((r) => r.mine), top = rows[me - 1]
    expect(me > 0 && secs(rows[me].t) === slow && secs(top.t) > quick, `the laps do not fit the case: ${JSON.stringify(rows)}, quickest ${quick}`)
    expect(rows.every((r, i) => (i <= me ? r.aim === `Goal: beat ${r.t}, ${r.who}` : !r.aim)), `the goals on offer: ${JSON.stringify(rows)}`)
    const theirs = top.link.slice('#/u/'.length)
    await step('from the leaderboard', async () => {
      await page.click(`.soc-board tbody tr:nth-child(${me}) .aim button`)
      await page.waitForSelector(`.soc-board tbody tr:nth-child(${me}) .aim [aria-pressed=true]`)
      const [g] = await goals(1)
      expect(g.beat === top.t && thouOf(g.left) === slow - secs(top.t) && secs(g.best) === slow && g.all.includes(`${top.who}'s lap`) && g.said.length > 20 && !g.done, JSON.stringify(g))
      // The corners named are the page of the two laps' own, the other way round.
      await hash(page, g.go)
      await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-lap .soc-corners[aria-busy=false] tbody tr'), g.go)
      const more = await page.$('.soc-corners tr:not(.go) button')
      if (more) await more.click()
      const k = (await page.$$eval('.soc-corners tr.go', (r) => r.map((x) => [x.children[0].textContent.match(/C\d+/)[0], x.children[1].textContent]))).map(([n, d]) => [n, -thouOf(d)]).filter(([, d]) => d >= 70).sort((a, b) => b[1] - a[1]).slice(0, 3)
      expect(k.length && g.corners === `Corners with the most of it: ${k.map(([n, d]) => `${n} +${(d / 1000).toFixed(3)} s`).join(', ')}.`, `"${g.corners}", the page of the two laps ${JSON.stringify(k)}`)
    })
    const typed = (slow + quick) / 2000, words = typed.toFixed(2).replace('.', ',')
    await step('typed', async () => {
      await goals(1)
      const set = async (t) => { await page.selectOption('.soc-goal-new label:nth-child(1) select', 'tinder-hollow'); await page.selectOption('.soc-goal-new label:nth-child(2) select', 'Rental'); await page.fill('.soc-goal-new input', t); await page.click('.soc-goal-new button') }
      for (const [t, line] of [['fast', 'Give a lap time'], ['1:75.2', 'Give a lap time'], [((slow + 5000) / 1000).toFixed(3), 'is quicker already']]) { await set(t); await page.waitForSelector(`.soc-goal-new .soc-err:has-text("${line}")`) }
      await set(words)
      const g = (await goals(2))[0]
      expect(secs(g.beat) === Math.round(+typed.toFixed(2) * 1000) && thouOf(g.left) === slow - secs(g.beat), JSON.stringify(g))
    })
    const them = await reader(page, theirs)
    await step('the other side', async () => {
      await hash(them, '#/me?goals')
      await them.waitForSelector('text=No goal yet.')
      await hash(them, '#/u/you')
      await them.click('text=Pin as rival')
      await them.waitForSelector('text=Rival pinned')
      await hash(them, '#/me?goals')
      await them.waitForSelector('.soc-rivals tbody tr')
      const r = await them.$$eval('.soc-rivals tbody tr', (l) => l.map((x) => [...x.children].map((c) => c.textContent)))
      expect(r.length === 1 && r[0][1] === top.t && secs(r[0][2]) === slow && thouOf(r[0][3]) === secs(top.t) - slow, JSON.stringify(r))
      await them.click('.soc-rivals >> text=Head to head')
      await them.waitForSelector('.soc-duel b')
      expect(thouOf(await text(them, '.soc-duel b')) === thouOf(r[0][3]), 'the head to head has another gap')
    })
    await share(qn)
    await step('reached', async () => {
      const g = await goals(2)
      expect(g.every((x) => x.done && x.all.includes('Reached on') && !x.left) && g.some((x) => x.all.includes(`${((secs(top.t) - quick) / 1000).toFixed(3)} s quicker`)), JSON.stringify(g))
      await at('#/activity', '.soc-activity li')
      const l = await page.$$eval('.soc-activity li p', (p) => p.map((x) => x.textContent).filter((t) => t.includes('your goal')))
      expect(l.length === 2 && l.some((t) => t.includes(`You reached your goal at Tinder Hollow, Rental: ${said(quick)} beats ${top.t}.`)), JSON.stringify(l))
    })
    await step('a rival ahead', async () => {
      await hash(them, '#/activity')
      await them.reload()
      await them.waitForSelector('.soc-activity li')
      const l = await them.$$eval('.soc-activity li p', (p) => p.map((x) => x.textContent)), d = ((secs(top.t) - quick) / 1000).toFixed(3)
      expect(l.filter((t) => t.includes(`You, your rival, is ahead of you at Tinder Hollow, Rental: ${said(quick)}, ${d} s quicker than your best`)).length === 1 && !l.some((t) => t.includes('your goal')), JSON.stringify(l))
      expect(!them.out.length, `requests beyond the origin: ${them.out}`)
      await them.close()
    })
    await step('a lap to beat, on its page', async () => {
      await at(board, '.soc-board tr.mine')
      await page.click('.soc-board tr.mine .soc-goal')      // not offered on one's own lap's page (WEB-145), but dropped there
      await page.waitForSelector('.soc-board tr.mine .soc-goal[aria-pressed=true]')
      await page.click('.soc-board tr.mine td:nth-child(3) a')
      await page.waitForSelector('.soc-acts [aria-pressed=true]:has-text("Goal set")')
      expect((await goals(3))[0].left === 'Level', 'my own best is not level with itself')
      for (const width of [360, 768, 1280]) { await sized(page, width); await goals(3); await fits(page, `the goals at ${width}`); await at(board, '.soc-board tr.mine'); await fits(page, `the leaderboard at ${width}`) }
      for (let n = 3; n; n--) { await goals(n); await page.click('.soc-goals > li .link') }
      await page.waitForSelector('text=No goal yet.')
      await page.reload()
      await page.waitForSelector('text=No goal yet.')
    })
    await step('rivals', async () => {
      await at(`#/u/${theirs}`, '.soc-filter')
      await page.click('text=Pin as rival')
      await page.waitForSelector('text=Rival pinned')
      await at('#/me?goals', '.soc-rivals tbody tr')
      for (const width of [360, 768, 1280]) { await sized(page, width); await at(`#/u/${theirs}`, '.soc-filter'); await fits(page, `their page at ${width}`); await at('#/me?goals', '.soc-rivals tbody tr'); await fits(page, `the rivals at ${width}`) }
      await page.click('.soc-rivals >> text=Unpin')
      await page.waitForSelector('text=No rival yet.')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `a goal of ${top.t} and one of ${words}, the gaps to the ms, both reached by ${said(quick)} and told to me alone; the rival's table as the head-to-head; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-112. Explore: off the navigation, nothing of it fetched on Home; the week's records those of the Records page, the
  // nearly ones Home's own order, the most saved first, a driver followed there; a season later it says there is nothing new.
  async 'social-explore'(page) {
    const out = foreign(page), asked = []
    page.on('request', (r) => asked.push(r.url()))
    await dayAfter(page)
    await page.goto(page.base)
    await page.waitForSelector('.soc-card canvas')
    await page.waitForSelector('.soc-rec-time')
    await page.waitForTimeout(300)
    const early = asked.filter((u) => /(Explore|TrackPage|Versus|discover|askCorners)-/.test(u))
    expect(!early.length, `fetched on Home: ${early}`)
    await page.click('#nav >> text=Explore')
    const open1 = () => page.waitForSelector('.soc-follow li')
    await open1()
    expect(await page.$eval('#nav [aria-current]', (a) => a.textContent) === 'Explore', 'the navigation does not say where this is')
    const read = () => page.evaluate(() => ({ title: document.querySelector('#ex-rec').textContent, recs: [...document.querySelectorAll('.soc-new li')].map((l) => l.children[0].hash), near: [...document.querySelectorAll('[aria-labelledby=ex-near] .soc-tile')].map((t) => [t.hash.replace('session', 'lap'), [...t.querySelectorAll('.soc-tag')].map((x) => x.textContent).find((x) => /^\+/.test(x)) ?? '']),
      saves: [...document.querySelectorAll('.soc-studied > p')].map((p) => +p.textContent.match(/\d+/)[0]), busy: [...document.querySelectorAll('.soc-busy')].map((t) => [t.hash, +t.children[2].textContent.match(/\d+/)[0]]), who: [...document.querySelectorAll('.soc-follow b')].map((b) => b.textContent) }))
    const x = await read()
    const desc = (v) => v.every((n, i) => !i || n <= v[i - 1])
    expect(x.title === 'New records this week' && x.near.length === 6 && x.saves.length === 6 && desc(x.saves) && x.saves.at(-1) >= 3 && x.busy.length === 4 && desc(x.busy.map((b) => b[1])) && x.who.length === 6, JSON.stringify(x))
    await drawn(page, '.soc-busy canvas', 1, 'a track')
    await hash(page, '#/records')
    await page.waitForSelector('.soc-record')
    const book = await page.$$eval('.soc-record', (r) => r.map((y) => [y.querySelector('.soc-rec-time').hash, Date.parse(y.querySelector('summary > .note').textContent)]))
    const week = book.filter(([, at]) => at >= Date.UTC(2026, 11, 15)).map(([h]) => h)
    expect(week.length > 0 && week.length < book.length && [...x.recs].sort().join() === week.sort().join(), `this week ${x.recs}, by the records ${week}`)
    await hash(page, '#/?sort=pace')
    await page.waitForSelector('.soc-card')
    const pace = await everyCard(page, (y) => ({ h: y.querySelector('.soc-thumb').hash.replace('session', 'lap'), key: [y.querySelector('.soc-by b').textContent, y.querySelector('.soc-track').textContent].join(), tags: [...y.querySelectorAll('.soc-tag')].map((t) => t.textContent) }))
    const near = pace.filter((p, i) => !p.tags.includes('Class record') && pace.findIndex((q) => q.key === p.key) === i).slice(0, 6).map((p) => p.h)
    expect(near.join() === x.near.map((n) => n[0]).join(), `nearly records ${x.near}, by pace ${near}`)
    await hash(page, '#/explore')
    await open1()
    const tall = await page.evaluate(() => document.documentElement.scrollHeight), first = await page.locator('.soc-follow li button').first()
    await first.focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.soc-follow button[aria-pressed=true]')
    expect(await page.evaluate(() => document.documentElement.scrollHeight) === tall, 'following moved the page')
    await page.reload()
    await open1()
    const now = await read()
    expect(!now.who.includes(x.who[0]) && now.who[0] === x.who[1], `after ${x.who[0]} is followed: ${now.who}`)
    await page.click('text=Two drivers head to head')
    await page.waitForSelector('.soc-versus li')
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await hash(page, '#/explore')
      await open1()
      await page.waitForTimeout(100)
      await fits(page, `Explore at ${width}`)
      const bar = await page.$$eval('#nav a', (a) => a.filter((y) => y.getClientRects().length).map((y) => [y.textContent, Math.round(y.getBoundingClientRect().height), y.getBoundingClientRect().right]))
      expect(bar.some((b) => b[0] === 'Explore') && bar.every((b) => b[2] <= width + 0.5 && (width > 700 || b[1] >= 44)), `the navigation at ${width}: ${JSON.stringify(bar)}`)
    }
    await dayAfter(page, 60)
    await page.reload()
    await open1()
    const late = await read()
    expect(late.title === 'The latest records' && late.recs.length === 6 && await page.isVisible('text=No record has fallen in the last seven days.') && late.busy.every((b) => b[1] === 0), `sixty days later: ${JSON.stringify(late)}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${x.recs.length} records this week as the Records page has them, 6 laps nearest one in Home's order, saved ${x.saves.join(', ')} times, ${x.busy.length} tracks; ${x.who[0]} followed and gone from it; sixty days later the latest instead; nothing of it fetched on Home; inside 360, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-126. Challenges: one of each state whatever the day, nothing of it fetched on Home; a shared lap says where it counts, on the
  // sheet, its page and the standings, and is out of them once hidden; one of my own ends while it is looked at, and Activity has it.
  async 'social-challenges'(page) {
    const out = foreign(page), asked = []
    page.on('request', (r) => asked.push(r.url()))
    await dayAfter(page)
    await page.goto(page.base)
    await page.waitForSelector('.soc-card canvas')
    await page.waitForSelector('.soc-rec-time')
    await page.waitForTimeout(300)
    const early = asked.filter((u) => /(ChallengeList|Challenges|Clubs|Standings|groups)-/.test(u))
    expect(!early.length, `fetched on Home: ${early}`)
    await page.click('#nav >> text=Explore')
    await page.waitForSelector('.soc-chals li')
    const tags = await page.$$eval('.soc-chals .soc-tag', (t) => t.map((x) => x.textContent))
    expect(['Running', 'Upcoming', 'Finished'].every((s) => tags.includes(s)), `on Explore: ${tags}`)
    const rows = () => page.$$eval('.soc-stand tbody tr', (r) => r.map((x) => [x.cells[0].textContent, x.cells[1].querySelector('.soc-who > span:last-child').textContent, x.cells[2].textContent, x.classList.contains('mine')].join()))
    const at = async (id, sel = '.soc-group-head h1') => { await hash(page, `#/challenge/${id}`); await page.waitForSelector(sel) }
    await page.click('.soc-chals >> text=Marrow Bay, December 2026')
    await page.waitForSelector('.soc-stand tbody tr')
    const was = await rows()
    expect(was.length === 3 && /^10 d 1[12] h$/.test(await text(page, '.soc-left')) && await page.$('.soc-podium') === null, `running: ${was}, ${await text(page, '.soc-left')} left`)
    expect(/counts if it was shared in this time\. When a lap was driven is not in it/.test(await text(page, '.soc-panel:last-child > .note')), 'it does not say that the share is what counts')
    await at('x-week-2', '.soc-podium li')
    expect((await page.$$eval('.soc-podium .place', (p) => p.map((x) => x.textContent))).join() === '1st,2nd,3rd' && /^21 Dec 2026$/.test(await text(page, '.soc-left')), 'the podium of last week')
    await at('x-week-4')
    await page.waitForSelector('text=It has not started.')

    const lap = await step('a lap shared', async () => {
      expect(await open(page, gp(), '?r') === 'laps', 'no laps')
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      const field = (name) => page.locator('.soc-sheet label', { hasText: name }).locator('select')
      await field(/^Track(?! name)/).selectOption({ label: 'Marrow Bay Ring' })
      await field('Class').selectOption('Junior')
      if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      const said = await text(page, '.soc-sheet .soc-counts')
      expect(/^Counts in Marrow Bay, December 2026: (1st|2nd|3rd|4th) of 4\.$/.test(said), `the sheet: ${said}`)
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap .soc-chart canvas')
      expect(await text(page, '.soc-lap .soc-counts') === said, `the lap's page: ${await text(page, '.soc-lap .soc-counts')}`)
      return { id: await page.evaluate(() => location.hash), rank: said.match(/(\d)\w\w of/)[1] }
    })
    await page.click('.soc-lap .soc-counts a')
    await page.waitForSelector('.soc-stand tr.mine')
    const now = await rows()
    expect(now.length === 4 && now.filter((r) => r.endsWith('true')).join().startsWith(`${lap.rank},`) && new RegExp(`^You are ${lap.rank}\\w\\w of 4`).test(await text(page, '.soc-standing')), `with mine: ${now.join(' | ')}; ${await text(page, '.soc-standing')}`)
    const flags = await page.$$eval('.soc-stand tbody tr', (r) => r.map((x) => !!x.querySelector('.soc-goal')))
    expect(flags.every((f, i) => f === (i + 1 <= +lap.rank)), `"beat this lap" on ${flags}, I am ${lap.rank}`)
    await fitsAll(page, (w) => `a running challenge at ${w}`)
    await step('hidden', async () => {
      const who = page.locator('.soc-lap-head select[aria-label="Who can see it"]')
      await hash(page, lap.id)
      await page.waitForSelector('.soc-lap-head .soc-fold')
      await more(page)
      await who.selectOption('private')
      await page.waitForFunction(() => document.querySelector('.soc-lap-what').textContent.includes('Only me') && !document.querySelector('.soc-lap .soc-counts'))
      await at('x-month-0', '.soc-stand tbody tr')
      expect((await rows()).join() === was.join(), `with mine hidden: ${(await rows()).join(' | ')}`)
      await hash(page, lap.id)
      await page.waitForSelector('.soc-lap-head .soc-fold')
      await more(page)
      await who.selectOption('public')
      await page.waitForSelector('.soc-lap .soc-counts')
      await at('x-month-0', '.soc-stand tr.mine')
    })

    await step('one of my own', async () => {
      await hash(page, '#/challenge/new?track=marrow-bay')
      await page.waitForSelector('.soc-group-form')
      await fitsAll(page, (w) => `the form at ${w}`)
      const field = (l) => page.locator('.soc-group-form label', { hasText: l })
      expect(await field(/^Track/).locator('select').inputValue() === 'marrow-bay', 'not the track asked for')
      await field('Class').locator('select').selectOption('Junior')
      await field(/^End/).locator('input').fill('2026-12-21T01:00')
      await field(/^Name/).locator('input').fill(`Quick one ${'W'.repeat(40)}`)
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-group-form [role=alert]')
      await field(/^End/).locator('input').fill(await page.evaluate(() => { const d = new Date(Date.now() + 2 * 3600e3), n = (v) => String(v).padStart(2, '0'); return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}` }))
      await page.click('text=Make the challenge')
      await page.waitForSelector('.soc-group-head h1')
      expect(/^1 h (59|58) min$/.test(await text(page, '.soc-left')), `it runs for ${await text(page, '.soc-left')}`)
      await page.waitForSelector('text=No lap in it yet: the first one leads.')
      await fitsAll(page, (w) => `my challenge at ${w}`)
      // Two hours go by with the page open: it ends by itself.
      await page.evaluate(() => { const D = Date, now = () => D.now() + 2 * 3600e3; window.Date = new Proxy(D, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [now()], N), get: (T, k) => (k === 'now' ? now : Reflect.get(T, k)) }) })
      await page.waitForSelector('text=It ended with no lap in it.', { timeout: 15000 })
      expect(await page.$('text=Delete the challenge') === null && await page.$eval('.soc-group-head .soc-tag', (t) => t.textContent) === 'Finished', 'it ended, and may be taken back')
    })
    await step('the end of the month', async () => {
      await dayAfter(page, 12)
      await page.goto(`${page.base}?e#/activity`)
      await page.waitForSelector('.soc-activity li')
      const got = await page.$$eval('.soc-activity li p', (p) => p.map((x) => x.textContent.replace(' (new)', '')).filter((t) => /Marrow Bay, December 2026/.test(t) && /its last day|has ended/.test(t)))
      const of = new RegExp(`^You in Marrow Bay, December 2026: (it has ended, and you are|its last day began, and your .*) (is )?\\d\\w\\w of \\d`)
      expect(got.length === 2 && /has ended/.test(got[0]) && got.every((t) => of.test(t)), `Activity: ${JSON.stringify(got)}`)
      await fitsAll(page, (w) => `Activity at ${w}`)
      await page.click('.soc-activity li a[href="#/challenge/x-month-0"]')
      await page.waitForSelector('.soc-podium li')
      expect(/^You finished /.test(await text(page, '.soc-standing')), await text(page, '.soc-standing'))
      await fitsAll(page, (w) => `a finished challenge at ${w}`)
    })
    await step('by another clock', async () => {
      // Chrome's alone to change for an open page.
      if (browserName !== 'chrome') return
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' })
      await page.reload()
      await page.waitForSelector('.soc-podium li')
      const line = await text(page, '.soc-group-head .note')
      expect((line.match(/05:30/g) ?? []).length === 2 && /(GMT|UTC)\+5:30|IST/.test(line), `five and a half hours east: ${line}`)
    })
    await hash(page, '#/challenges')
    await page.waitForSelector('#ch-finished')
    await fitsAll(page, (w) => `the challenges at ${w}`)
    await hash(page, '#/challenge/none')
    await page.waitForSelector("text=That challenge isn't here any more.")
    expect(!out.length, `foreign: ${out}`)
    return `one of each state, a podium; mine ${lap.rank} of 4 on the sheet, its page and the standings, gone while hidden; my own ended as it was looked at; the end told; ${browserName === 'chrome' ? "in India's time" : 'India\'s time not tried here'}; inside 360, 768 and 1280 px in both fonts; nothing on Home; 0 foreign requests`
  },

  // WEB-126. Clubs: joined by the keyboard, the count and the way back; the leaderboard is the address's track and class; the laps are its
  // drivers' alone; one of my own with a challenge, refused a name that is taken, asked for twice before the last one out closes it.
  async 'social-clubs'(page) {
    const out = foreign(page)
    await dayAfter(page)
    await page.goto(`${page.base}#/explore`)
    await page.waitForSelector('.soc-clubs li')
    expect(await page.$$eval('.soc-clubs li', (l) => l.length) === 4, 'not four clubs of the sample')
    await page.click('.soc-clubs >> text=Quillmere Early Grid')
    await page.waitForSelector('.soc-stand tbody tr')
    const drivers = () => page.$$eval('.soc-group .soc-people li .soc-who > span:last-child', (s) => s.map((x) => x.firstChild.textContent.trim())), count = () => text(page, '.soc-group-head .soc-stats dd')
    const club = await drivers()
    expect(club.length === 4 && await count() === '4', `its drivers: ${club}`)
    await page.waitForFunction(() => document.querySelectorAll('[aria-labelledby=cl-laps] .soc-tile').length > 3)   // asked for apart from the board (WEB-143)
    const laps = await page.$$eval('[aria-labelledby=cl-laps] .soc-tile', (t) => t.map((x) => x.textContent))
    expect(laps.length > 3 && laps.every((t) => club.some((n) => t.includes(n))), `a lap of somebody else: ${laps.filter((t) => !club.some((n) => t.includes(n))).slice(0, 3)}`)
    const board = () => page.$$eval('.soc-stand tbody th', (t) => t.map((x) => x.querySelector('.soc-who > span:last-child').textContent))
    expect((await board()).every((n) => club.includes(n)), `the leaderboard has ${await board()}`)
    await step('another track and class', async () => {
      const options = await page.$$eval('.soc-filters select[aria-label=Track] option', (o) => o.map((x) => x.value))
      expect(options.length > 1, 'it drove at one track only')
      const other = options.find((v) => v !== 'quillmere')
      await page.selectOption('.soc-filters select[aria-label=Track]', other)
      await page.waitForFunction((t) => location.hash.includes(`track=${t}`), other)
      await page.waitForSelector('.soc-club-board[aria-busy=false] .soc-stand tbody tr')
      const now = await board()
      await page.reload()
      await page.waitForSelector('.soc-stand tbody tr')
      expect(await page.inputValue('.soc-filters select[aria-label=Track]') === other && (await board()).join() === now.join(), 'another leaderboard after a reload')
    })
    await fitsAll(page, (w) => `a club at ${w}`)
    await step('joined and left by the keyboard', async () => {
      await page.focus('.soc-group-head button')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-group-head button:has-text("Leave the club")')
      expect(await count() === '5' && (await drivers()).length === 5, `after joining: ${await count()}, ${await drivers()}`)
      expect(await page.evaluate(() => document.activeElement?.textContent) === 'Leave the club', 'the keyboard lost its place')
      await dayAfter(page, 1)      // a load starts its day at noon again: before the joining, on the same one
      await page.reload()
      await page.waitForSelector('.soc-group-head button:has-text("Leave the club")')
      await page.focus('.soc-group-head button')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-group-head button:has-text("Join the club")')
      expect(await count() === '4', `after leaving: ${await count()}`)
    })
    await step('one of my own', async () => {
      await hash(page, '#/club/new')
      await page.waitForSelector('.soc-group-form')
      await fitsAll(page, (w) => `the form at ${w}`)
      await page.fill('.soc-group-form input[name=name]', 'long sundays')
      await page.keyboard.press('Enter')
      await page.waitForSelector('text=There is a club called long sundays already.')
      await page.fill('.soc-group-form input[name=name]', 'W'.repeat(40))
      await page.fill('.soc-group-form input[name=about]', 'M'.repeat(160))
      await page.selectOption('.soc-group-form select', 'marrow-bay')
      await page.click('text=Make the club')
      await page.waitForSelector('.soc-group-head h1:has-text("WWWW")')
      expect(await count() === '1', `mine has ${await count()}`)
      const id = await page.evaluate(() => location.hash)
      await fitsAll(page, (w) => `my club at ${w}`)
      await page.click('text=New challenge for the club')
      await page.waitForSelector('.soc-group-form')
      expect(await page.locator('.soc-group-form label', { hasText: 'Open to' }).locator('select').inputValue() === id.slice('#/club/'.length) && await page.locator('.soc-group-form label', { hasText: /^Track/ }).locator('select').inputValue() === 'marrow-bay', 'the form is not for the club, at its track')
      await page.locator('.soc-group-form label', { hasText: /^Name/ }).locator('input').fill('Among ourselves')
      await page.click('text=Make the challenge')
      await page.waitForSelector('.soc-group-head h1:has-text("Among ourselves")')
      const round = await page.evaluate(() => location.hash)
      await hash(page, '#/clubs')
      await page.waitForSelector('.soc-clubs li')
      expect(await page.$eval('.soc-clubs li', (l) => /^WWWW/.test(l.textContent) && l.textContent.includes('Yours')), 'mine is not first')
      await fitsAll(page, (w) => `the clubs at ${w}`)
      await hash(page, id)
      await page.waitForSelector('.soc-chals li')
      await page.click('.soc-group-head button')
      await page.waitForSelector('.soc-group-head button:has-text("Leave, and close the club?")')
      await page.click('.soc-group-head button')
      await page.waitForSelector('.soc-clubs li')
      expect(!(await text(page, '.soc-clubs')).includes('WWWW'), 'it is still there')
      await hash(page, round)
      await page.waitForSelector("text=That challenge isn't here any more.")
      await hash(page, id)
      await page.waitForSelector("text=That club isn't here any more.")
    })
    const left = (await stored(page)).keys.filter((k) => /club:|challenge:|member:(?!c-early-grid)/.test(k))
    expect(!left.length, `left in the store: ${left}`)
    expect(!out.length, `foreign: ${out}`)
    return `four of the sample; ${club.length} drivers, their laps and leaderboards alone; joined and left; mine closed with its challenge, nothing left; inside 360, 768 and 1280 px in both fonts; 0 foreign requests`
  },

  // WEB-102. The records: the page against the leaderboards, and what a share is told. The first lap of a class
  // at a track is its record; an equal one takes nothing; a quicker one is a record, or only a personal best;
  // deleting it gives the record back.
  async 'social-records'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/')
    await page.click('#nav >> text=Records')
    await page.waitForSelector('.soc-record')
    const book = () => page.$$eval('.soc-records section', (s) => s.map((x) => ({ track: x.querySelector('h2 a').textContent, href: x.querySelector('h2 a').hash,
      rows: [...x.querySelectorAll('.soc-record')].map((r) => ({ cls: r.querySelector('.soc-tag').textContent, time: r.querySelector('.soc-rec-time').textContent, id: r.querySelector('.soc-rec-time').hash,
        who: r.querySelector('.soc-who b').textContent, margin: r.querySelectorAll('summary > .note')[1].textContent,
        held: [...r.querySelectorAll('li')].map((l) => [...l.children].map((c) => c.textContent)) })) })))
    const all = await book()
    expect(all.length === 4 && all.every((t) => t.rows.length > 1), `${all.length} tracks`)
    // each class's history: ever slower going back, each step the difference, one now
    const ms = (t) => Math.round(+t.replace('−', '-') * 1000)
    for (const t of all) for (const r of t.rows) {
      expect(r.held[0][0] === r.time && r.held[0][3].endsWith('now') && r.held.at(-1)[2] === 'first lap', `${t.track} ${r.cls}: ${JSON.stringify(r)}`)
      r.held.slice(1).forEach((h, i) => expect(secs(h[0]) > secs(r.held[i][0]) && ms(r.held[i][2]) === secs(r.held[i][0]) - secs(h[0]), `${t.track} ${r.cls}: step ${i} ${JSON.stringify(r.held)}`))
    }
    await page.click('.soc-record summary .soc-held')
    expect(await page.isVisible('.soc-record ol'), 'the history does not open')
    await step('against a leaderboard', async () => {
      const t = all.find((x) => x.track === 'Tinder Hollow')
      await hash(page, t.href)
      await page.waitForSelector('.soc-scroll[aria-busy=false] tbody tr')
      for (const r of t.rows) {
        await page.click(`.soc-filter >> text=${r.cls}`)
        await page.waitForFunction((c) => { const x = [...document.querySelectorAll('.soc-board tbody tr')]; return x.length && x.every((y) => y.children[4].textContent === c) }, r.cls)
        const rows = await page.$$eval('.soc-board tbody tr', (x) => x.slice(0, 2).map((y) => [...y.children].map((c) => c.textContent)))
        expect(rows[0][2] === r.time && rows[0][1].endsWith(r.who) && (rows[1] ? r.margin === `${ms(rows[1][3]) ? rows[1][3].slice(1) + ' s ahead of' : 'Level with'} ${rows[1][1].slice(2)}` : r.margin === 'No other driver yet'), `${r.cls}: ${JSON.stringify([r, rows])}`)
      }
    })

    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    const times = (await page.$$eval(`${LAPS} .t`, (t) => t.map((e) => e.textContent))).map((t, i) => [secs(t), i + 1]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
    const [quick, mid, slow] = [times[0], times[1], times[2]]
    const time = async (n) => secs(await page.$eval(`${LAPS}:nth-child(${n}) .t`, (e) => e.textContent))
    const T = { [quick]: await time(quick), [mid]: await time(mid), [slow]: await time(slow) }
    let id
    /** Shares lap n; what the sheet congratulates on, or ''. */
    const share = async (n, track, cls) => {
      await page.click('#nav >> text=Analyse')
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await page.locator('.soc-sheet label', { hasText: /^Lap/ }).locator('select').selectOption(String(n))
      await page.waitForTimeout(100)
      const opts = await page.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select')
      await opts.selectOption({ label: await opts.locator('option', { hasText: track }).count() ? track : 'New track…' })
      const name = page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input')
      if (await name.count()) await name.fill(track)
      await page.locator('.soc-sheet label', { hasText: 'Class' }).locator('select').selectOption(cls)
      await page.uncheck('.soc-check input')
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      const said = (await text(page, '.soc-honour')) ?? ''
      id = await page.$eval('.soc-sheet a.soc-btn', (a) => a.hash)
      await page.click('.soc-sheet >> text=Done')
      return said
    }
    const s3 = (a, b) => ((a - b) / 1000).toFixed(3)
    expect(T[quick] < T[mid] && T[mid] < T[slow], `laps too close to tell apart: ${JSON.stringify(T)}`)
    await step('the first lap there', async () => { const s = await share(slow, 'Record Lane', 'Car'); expect(/^New record.*first Car lap at Record Lane/.test(s), s) })
    await step('the same time again', async () => { const s = await share(slow, 'Record Lane', 'Car'); expect(s === '', `a tie was told "${s}"`) })
    await step('quicker', async () => { const s = await share(mid, 'Record Lane', 'Car'); expect(s === `New record ${s3(T[slow], T[mid])} s quicker than any Car lap at Record Lane.`, s) })
    const second = id
    await step('another class', async () => { const s = await share(quick, 'Record Lane', 'Other'); expect(/^New record.*first Other lap/.test(s), s) })
    const holder = secs(all.find((t) => t.track === 'Tinder Hollow').rows.find((r) => r.cls === 'Senior')?.time ?? '')
    const own = await step('a personal best only', async () => {
      expect(T[quick] > holder, `the recording's lap (${T[quick]} ms) beats the sample record (${holder}): no place for a personal best`)
      expect((await share(mid, 'Tinder Hollow', 'Senior')) === '', 'a first own lap behind the record was congratulated')
      const s = await share(quick, 'Tinder Hollow', 'Senior')
      expect(s === `Personal best ${s3(T[mid], T[quick])} s quicker than your best Senior lap at Tinder Hollow.`, s)
      return s
    })
    // The profile counts what the Records page lists.
    await step('the profile counts the same', async () => {
      await hash(page, '#/records')
      await page.waitForSelector('.soc-record')
      const held = await page.$$eval('.soc-record .soc-who', (w) => w.filter((x) => x.querySelector('b').textContent === 'You').length)
      await hash(page, '#/me')
      await page.waitForSelector('.soc-profile dl, .soc-profile dd')
      const said = await page.$$eval('.soc-profile dt', (d) => d.find((x) => x.textContent === 'Records').nextElementSibling.textContent)
      expect(held === 2 && said === String(held), `the Records page has ${held}, the profile says ${said}`)
    })
    const lane = async () => { await hash(page, '#/records'); await page.waitForSelector('.soc-record'); return (await book()).find((t) => t.track === 'Record Lane').rows.find((r) => r.cls === 'Car') }
    const two = await lane()
    expect(two.id === second && two.held.length === 2 && two.margin === 'No other driver yet', JSON.stringify(two))
    await step('deleted: the record goes back', async () => {
      await hash(page, second)
      expect(/Class record/.test(await page.waitForSelector('.soc-lap-what .soc-tags').then((e) => e.textContent())), 'no badge on the lap')
      await more(page)
      await page.click('.soc-acts >> text=Delete')
      await page.click('text=Delete for good?')
      await page.waitForFunction(() => location.hash === '#/me')
      const one = await lane()
      expect(secs(one.time) === T[slow] && one.held.length === 1 && one.held[0][3].endsWith('now'), JSON.stringify(one))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `4 tracks, ${all.reduce((n, t) => n + t.rows.length, 0)} class records, histories and margins consistent with the leaderboard; first lap, tie, quicker, other class, personal best ("${own}"), delete; 0 foreign requests`
  },

  // WEB-100. Home's Everyone / Following, kept over a reload; the Tracks page and its search; and what
  // each empty page points to.
  async 'social-following'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/following')
    await step('nobody followed', () => page.waitForSelector('.soc-people a'))
    expect(!(await page.$('.soc-card')) && /See everyone's laps/.test(await text(page, '.soc-empty')), 'laps of nobody')
    await page.click('.soc-people li:first-child a')
    await page.waitForSelector('.soc-profile-head button')
    const who = await text(page, '.soc-profile h1'), laps = Number(await text(page, '.soc-stats dd'))
    await page.click('.soc-profile-head button')
    await page.waitForSelector('.soc-profile-head button[aria-pressed=true]')
    const list = async () => {
      await page.waitForSelector('.soc-card')
      return everyCard(page, (c) => c.querySelector('.soc-by b').textContent)
    }
    for (const again of [false, true]) {
      await hash(page, '#/following')
      if (again) await page.reload()
      const seen = await step(again ? 'after a reload' : 'one followed', list)
      expect(seen.length === laps && seen.every((n) => n === who), `Following: ${seen.length} laps by ${[...new Set(seen)]}, ${who} has ${laps}`)
    }
    await page.click('.soc-filter >> text=Everyone')
    await page.waitForFunction((n) => new Set([...document.querySelectorAll('.soc-card .soc-by b')].map((b) => b.textContent)).size > 1 && document.querySelector('.soc-filter [aria-current]').textContent === 'Everyone', who)
    await page.goBack()
    await page.waitForFunction(() => document.querySelector('.soc-filter [aria-current]').textContent === 'Following')
    await page.click('.soc-card:first-child .soc-who')
    await page.click('.soc-profile-head button[aria-pressed=true]')
    await page.waitForSelector('.soc-profile-head button[aria-pressed=true]', { state: 'detached' })   // "Pin as rival" is not pressed all along
    await hash(page, '#/following')
    await step('unfollowed', () => page.waitForSelector('.soc-people a'))

    await page.click('#nav >> text=Tracks')
    await page.waitForSelector('.soc-tile')
    const tiles = () => page.$$eval('.soc-tile', (t) => t.map((x) => x.textContent))
    const all = await tiles()
    expect(all.length === 4 && all.every((t) => /\d+ laps? · \d+ drivers?/.test(t) && secs(t) > 0), `tracks: ${JSON.stringify(all)}`)
    await page.fill('.soc-tracks input', ' HOLLOW')
    await page.waitForFunction(() => document.querySelectorAll('.soc-tile').length === 1)
    expect(/Tinder Hollow/.test((await tiles())[0]), 'the search finds another')
    await page.fill('.soc-tracks input', 'zzz')
    await page.waitForSelector('.soc-empty')
    await page.fill('.soc-tracks input', '')
    await page.click('.soc-tile:first-child')
    await page.waitForSelector('.soc-track-page')

    // Nothing shared: the way to a first lap is the file chooser itself (WEB-131).
    await page.click('#nav >> text="Me"')
    await page.evaluate(() => { window.showOpenFilePicker = undefined })
    await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.click('.soc-empty >> text="Share a lap…"')])   // WEB-131
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `nobody followed: ${who} suggested; followed: ${laps} laps, all theirs, kept over a reload; unfollowed: none; 4 tracks, searched; Me empty asks for a recording; 0 foreign requests`
  },

  // WEB-114. A feed of 500 laps: every one of them reached, in order, with a dozen cards in the page at most and never a
  // hole where one should be; the focus is kept while the page is scrolled away from it, Tab and Page Down go from one
  // card to the next; a window made narrow keeps the card that was at its top; the end says it is the end.
  async 'feed-scale'(page) {
    const out = foreign(page), N = 500
    await page.addInitScript(watchList)
    await page.goto(`${page.base}?social-scale=${N}`)
    await page.waitForSelector('.soc-card canvas')
    const at = () => page.evaluate(() => { const c = document.activeElement.closest('.soc-card'), r = document.activeElement.getBoundingClientRect(); return c ? { i: +c.ariaPosInSet, seen: r.bottom > 52 && r.top < innerHeight } : { i: 0, seen: false } })
    await step('Tab', async () => {
      await page.focus('.soc-card .soc-who')
      const way = []
      for (let i = 0; i < 48; i++) { way.push(await at()); await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab') }   // eight stops to a card; Safari's Tab leaves out links, Option+Tab does not
      expect(way.every((w, i) => w.seen && (!i || (w.i >= way[i - 1].i && w.i <= way[i - 1].i + 1))) && way.at(-1).i > 5, `Tab went by ${JSON.stringify(way)}`)
    })
    await step('Page Down', async () => {
      const from = (await at()).i
      for (let i = 1; i <= 25; i++) {
        await page.keyboard.press('PageDown')
        await page.waitForFunction((n) => +document.activeElement.ariaPosInSet === n, from + i)
      }
      await page.waitForTimeout(100)
      expect((await at()).seen, 'the card with the focus is out of sight')
      await page.keyboard.press('PageUp')
      await page.waitForFunction((n) => +document.activeElement.ariaPosInSet === n, from + 24)
      const i = from + 24
      await page.evaluate(() => scrollBy(0, -6000))
      await page.waitForTimeout(150)
      expect((await at()).i === i && !(await at()).seen, 'the focus was lost as its card left the window')
      await page.keyboard.press('PageDown')
      await page.waitForFunction((n) => +document.activeElement.ariaPosInSet === n, i + 1)
      await page.waitForTimeout(100)
      expect((await at()).seen, 'the next card is out of sight')
      await page.evaluate(() => document.activeElement.blur())
    })
    const all = await step('down to the end', () => everyCard(page, (c) => [+c.ariaPosInSet, c.querySelector('.soc-thumb').hash.match(/s(\d+)$/)[1]].join()))
    const seen = await page.evaluate(() => window.__seen)
    expect(all.length === N && all.every((v, i) => v === `${i + 1},${i + 1}`), `${all.length} cards, out of order at ${all.findIndex((v, i) => v !== `${i + 1},${i + 1}`)}`)
    expect(seen.cards <= 12 && seen.blank < 2, `${seen.cards} cards in the page at once, ${seen.blank} px of the list without one`)
    expect(await page.$eval('.soc-card', (c) => +c.ariaSetSize) === N && /Every lap there is/.test(await text(page, '.soc-end')), `the end: ${await text(page, '.soc-end')}`)
    await step('another width', async () => {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2))
      await page.waitForTimeout(200)
      const top = () => page.evaluate(() => [...document.querySelectorAll('.soc-card')].map((c) => [+c.ariaPosInSet, c.getBoundingClientRect()]).filter(([, r]) => r.bottom > 60).sort((a, b) => a[1].top - b[1].top)[0][0])
      const i = await top()
      for (const width of [768, 360, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        await page.waitForTimeout(250)
        expect(Math.abs(await top() - i) <= 1, `at ${width} px card ${await top()} is at the top, it was ${i}`)
        await fits(page, `500 laps at ${width}`)
        await page.waitForTimeout(100)
      }
    })
    await page.evaluate(() => scrollTo(0, 1e7))
    await page.click('.soc-end button')
    await page.waitForFunction(() => scrollY === 0 && document.activeElement.matches('.soc-top') && document.querySelector('.soc-card')?.ariaPosInSet === '1')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${N} laps in order, at most ${seen.cards} in the page, none missing in any frame; Tab, Page Down and Page Up from card to card; the same card at the top at 768, 360 and 1280 px; 0 foreign requests`
  },

  // WEB-148. A store of two seasons, as the build before kept it (every trace in its lap's own record): the traces go into records of their
  // own behind a page that works meanwhile, and none is lost. The laps are read once; after that a page, a like and a page after that like
  // read a handful of records each, and what they show is what a page that reads everything shows. Library draws the rows looked at.
  async 'scale-seasons'(page) {
    // Without a handle of what it waited for, which would hold the page around it.
    const there = async (sel) => (await page.waitForSelector(sel)).dispose()
    const out = foreign(page), N = { mine: 900, others: 600, comments: 1500, reactions: 1500, recordings: 150 }, LAP = lapId(1000, false)
    const count = () => {
      window.__read = 0
      for (const f of ['get', 'getAll']) {
        const was = IDBObjectStore.prototype[f]
        IDBObjectStore.prototype[f] = function (...a) { const r = was.apply(this, a); if (this.name === 'social') r.addEventListener('success', () => { if (f === 'getAll') window.__read += r.result.length; else if (!String(a[0]).startsWith('~')) window.__read++ }); return r }
      }
    }
    await page.context().addInitScript(count)
    await page.goto(page.base)
    await there('.soc-card canvas')
    await page.evaluate(seedSocial, { ...N, telemetry: false, apart: false })
    const inStore = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const s = o.result.transaction('social').objectStore('social'), g = s.getAll(IDBKeyRange.bound('post:', 'post;')), t = s.getAll(IDBKeyRange.bound('~trace:', '~trace;'))
      t.onsuccess = () => { o.result.close(); ok({ laps: g.result.length, inside: g.result.filter((r) => r.post.trace).length, apart: t.result.filter((r) => r.trace.t.length === 201).length }) } } }))
    const was = await inStore(), LAPS = N.mine + N.others
    expect(was.laps === LAPS && was.inside === LAPS && !was.apart, `seeded: ${JSON.stringify(was)}`)
    await page.reload()
    await there('.soc-card canvas')
    await step('the traces put apart', async () => {
      let now
      for (let i = 0; i < 300; i++) { now = await inStore(); if (now.apart === LAPS && !now.inside) return; await page.waitForTimeout(100) }
      expect(false, `after 30 s: ${JSON.stringify(now)}`)
    })
    const idle = async (on) => { for (let last = -1; ;) { const n = await on.evaluate(() => new Promise((ok) => requestIdleCallback(() => ok(window.__read), { timeout: 2000 }))); if (n === last) return n; last = n; await on.waitForTimeout(150) } }
    const PAGES = [['#/me', '.soc-tile canvas'], ['#/me?progress', '.soc-climb canvas'], ['#/track/quillmere?class=Senior', '.soc-board tbody tr'], ['#/records', '.soc-record'], ['#/explore', '.soc-explore .soc-tile canvas'], ['#/activity', '.soc-activity li'], ['#/', '.soc-card canvas']]
    const read = {}, reads = async (what, f) => { const a = await idle(page); await f(); read[what] = await idle(page) - a }
    await idle(page)
    for (const [h, sel] of PAGES) await step(h, () => reads(h, async () => { await hash(page, h); await there(sel) }))
    await hash(page, `#/lap/${LAP}`)
    await there('.soc-lap .soc-chart canvas')
    await step('a like', () => reads('a like', async () => { await page.click('.soc-lap .soc-like'); await page.waitForFunction((id) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').get(`like:${id}`); g.onsuccess = () => { o.result.close(); ok(!!g.result) } } }), LAP) }))
    await reads('Me after it', async () => { await hash(page, '#/me'); await there('.soc-tile canvas') })
    // A lap's own trace and telemetry (`~`) are not counted: a page reads those of the laps it shows, and a track's best of everyone its class's.
    const most = Object.entries(read).sort((a, b) => b[1] - a[1])[0]
    expect(most[1] <= 100, `${most[0]} read ${most[1]} records of ${LAPS + N.comments + N.reactions}: ${JSON.stringify(read)}`)
    // A page that was left goes, though the drawings of its laps are kept for Back: what is alive and not in the page (Chrome tells it).
    let held = 0
    if (browserName === 'chrome') await step('rounds over a track', async () => {
      for (let i = 0; i < 3; i++) for (const [h, sel] of [['#/track/quillmere', '.soc-tile canvas'], ['#/', '.soc-card canvas']]) { await hash(page, h); await there(sel); await idle(page) }
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Performance.enable')
      for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
      const alive = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Nodes').value
      held = alive - await page.evaluate(() => { let n = 1; for (const w = document.createTreeWalker(document); w.nextNode();) n++; return n })
      expect(held < 500, `${held} nodes of pages that were left are still held`)
    })
    // What was patched is what is read anew.
    const say = async (on) => { const all = []; for (const h of [`#/lap/${LAP}`, '#/records', '#/activity']) { await hash(on, h); await on.waitForSelector(h === '#/records' ? '.soc-record' : h === '#/activity' ? '.soc-activity li' : '.soc-lap .soc-chart canvas'); await idle(on); all.push(await on.$eval('.soc main, main.soc, .soc', (m) => m.innerText)) } return all.join('\n').replace(/\b\d+ (min|h)\b/g, 'a while') }   // the clock goes on between the two
    const patched = await say(page), other = await page.context().newPage()
    await other.goto(page.base)
    await other.waitForSelector('.soc-card canvas')
    const anew = await say(other)
    expect(patched === anew, `a page that read everything says otherwise: ${JSON.stringify(anew.split('\n').find((l, i) => l !== patched.split('\n')[i]))}`)
    await other.close()
    await hash(page, '#/library')
    await page.waitForSelector('.lib-list li')
    const rows = () => page.$$eval('.lib-list li', (l) => l.length), first = await rows()
    expect(first <= 80, `${first} rows drawn at once`)
    await step('Library to its end', async () => { for (let i = 0; i < 40 && await rows() < N.recordings; i++) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(100) } })
    expect(await rows() === N.recordings && new Set(await page.$$eval('.lib-list li', (l) => l.map((x) => x.dataset.id))).size === N.recordings, `${await rows()} rows at the end of ${N.recordings}`)
    await page.fill('.lib-bar input', 'GX011149')
    await page.waitForFunction(() => document.querySelectorAll('.lib-list li').length === 1)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${LAPS} traces of an older build put apart, none lost; a page, a like and the page after it read ${most[1]} records at most (${most[0]}); the same said by a page that read all; ${first} of ${N.recordings} recordings drawn, all reached; ${held} nodes alive beside the page's own; 0 foreign requests`
  },

  // WEB-114. Back from a lap: the same cards at the same places in the first frame there are any, though every answer
  // takes 100 ms: nothing is asked for again, no skeleton is shown. The like given meanwhile is on the card, and the
  // focus on the card that was left.
  async 'feed-restore'(page) {
    const out = foreign(page)
    await page.addInitScript(watchList)
    await page.goto(`${page.base}?social-scale=200&social-latency=100`)
    const said = []
    for (const width of [1280, 360]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForSelector('.soc-card canvas')
      for (const deep of [9000, 0]) {
        await step(`${width} px, ${deep} down`, async () => {
          for (let i = 0; i < 100 && await page.evaluate((y) => { scrollTo(0, y); return scrollY < y }, deep); i++) await page.waitForTimeout(100)
          if (!deep) await page.evaluate(() => scrollTo(0, 40))
          await page.waitForTimeout(400)
          const card = await page.evaluate(() => { const c = [...document.querySelectorAll('.soc-card')].find((x) => { const r = x.querySelector('.soc-time').getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 60 }) ?? document.querySelector('.soc-card'); return c.querySelector('.soc-thumb').hash })
          await page.locator(`.soc-card:has(.soc-thumb[href="${card}"]) .soc-time`).scrollIntoViewIfNeeded()
          await page.waitForTimeout(100)
          const was = await page.evaluate(inSight), y = await page.evaluate(() => scrollY)
          await page.click(`.soc-card:has(.soc-thumb[href="${card}"]) .soc-time`)
          await page.waitForSelector('.soc-lap .soc-like, .soc-session .soc-like')
          const likes = await page.$eval('.soc-like', (b) => +b.textContent + (b.ariaPressed === 'true' ? -1 : 1))
          await page.click('.soc-like')
          await page.waitForFunction((n) => +document.querySelector('.soc-like').textContent === n, likes)
          await page.waitForTimeout(250)   // the store's answer
          const first = await page.evaluate((f) => new Promise((ok) => {
            const read = new Function(`return (${f})()`)
            window.__seen.skeletons = 0
            const t0 = performance.now()
            history.back()
            // The first frame with a card in it, as it is painted.
            const look = () => requestAnimationFrame(() => (document.querySelector('.soc-card') ? ok({ ms: performance.now() - t0, y: scrollY, cards: read(), on: document.activeElement.closest('.soc-card')?.querySelector('.soc-thumb').hash }) : look()))
            look()
          }), String(inSight))
          await page.waitForTimeout(300)
          const [now, skeletons, focused] = await page.evaluate((f) => [new Function(`return (${f})()`)(), window.__seen.skeletons, document.activeElement.closest('.soc-card')?.querySelector('.soc-thumb').hash], String(inSight))
          expect(first.cards === was && now === was && Math.abs(first.y - y) < 2, `left "${was}" at ${y}; the first frame "${first.cards}" at ${first.y}; then "${now}"`)
          expect(!skeletons, 'a skeleton was shown on the way back')
          expect(first.on === card, `in the first frame the focus is on ${first.on}, not on the card that was left`)   // WEB-144
          expect(focused === card, `the focus is on ${focused}, not on the card that was left`)
          expect(await page.$eval(`.soc-card:has(.soc-thumb[href="${card}"]) .soc-like`, (b) => +b.textContent) === likes, 'the like is not on the card')
          said.push(Math.round(first.ms))
        })
      }
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `the same cards at the same places in the first frame, ${said.join(', ')} ms after Back, with every answer 100 ms late; the like is on the card, the focus too; 0 foreign requests`
  },

  // WEB-135. Nothing that was known is done again: Back draws no lap and asks no canvas for its size, and begins with the
  // cards in sight; while frames come late a fling draws nothing, and what is there once it rests is drawn; a page opened
  // before is there without its "Loading".
  async 'feed-drawn-once'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      window.__did = { strokes: 0, asked: 0, loading: 0 }
      const { stroke } = CanvasRenderingContext2D.prototype, ask = Element.prototype.getBoundingClientRect
      CanvasRenderingContext2D.prototype.stroke = function (...a) { if (this.canvas.closest('.soc-card')) window.__did.strokes++; return stroke.apply(this, a) }
      Element.prototype.getBoundingClientRect = function () { if (this.matches('.soc-card canvas')) window.__did.asked++; return ask.call(this) }
      new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('.soc-skel.head') || n.querySelector('.soc-skel.head'))) window.__did.loading++ }).observe(document, { subtree: true, childList: true })
    })
    await page.goto(`${page.base}?social-scale=200`)
    await page.waitForSelector('.soc-card canvas')
    for (let i = 0; i < 100 && await page.evaluate(() => { scrollTo(0, 9000); return scrollY < 9000 }); i++) await page.waitForTimeout(100)
    /** Every canvas of the cards in the page: whose, and what is on it. */
    const pictures = () => page.$$eval('.soc-card canvas', (all) => all.map((c) => [`${c.closest('.soc-slot').dataset.id} ${c.className}`, c.toDataURL()]))
    const allDrawn = () => page.waitForFunction(() => {
      const all = [...document.querySelectorAll('.soc-card canvas')]
      return all.length > 5 && all.every((c) => c.width > 1 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v))
    }, null, { timeout: 5000 })
    await page.waitForTimeout(400)
    await allDrawn()
    const was = new Map(await pictures())
    await step('Back', async () => {
      const card = await page.evaluate(() => [...document.querySelectorAll('.soc-card .soc-thumb')].find((a) => { const r = a.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight }).hash)
      await page.click(`.soc-card .soc-thumb[href="${card}"]`)
      await page.waitForSelector('.soc-lap .soc-chart canvas, .soc-session canvas')
      await page.waitForTimeout(300)
      const first = await page.evaluate(() => new Promise((ok) => {
        window.__did.strokes = window.__did.asked = 0
        const see = new MutationObserver(() => {
          const c = [...document.querySelectorAll('.soc-card')].map((x) => x.getBoundingClientRect())
          if (c.length) { see.disconnect(); ok({ n: c.length, out: c.filter((r) => r.bottom < -20 || r.top > innerHeight + 20).length }) }
        })
        see.observe(document.getElementById('social'), { subtree: true, childList: true })
        history.back()
      }))
      expect(first.n && !first.out, `of the first ${first.n} cards ${first.out} are out of sight`)
      await page.waitForFunction((n) => document.querySelectorAll('.soc-card').length > n, first.n)
      await page.waitForTimeout(300)
      const now = await pictures(), did = await page.evaluate(() => window.__did), other = now.filter(([k, v]) => was.get(k) !== v).map(([k]) => k)
      expect(did.strokes === 0 && did.asked === 0, `${did.strokes} lines drawn again, ${did.asked} canvases asked for their size`)
      expect(now.length > 5 && !other.length, `${other.length} of ${now.length} pictures are others: ${other}`)
    })
    await step('a fling on a slow machine', async () => {
      const strokes = await page.evaluate(() => new Promise((ok) => {
        let n = 0, from = 0
        const frame = () => {
          const t = performance.now()
          while (performance.now() - t < 45);
          scrollBy(0, 300)
          if (++n === 6) from = window.__did.strokes   // under way
          if (n < 26) requestAnimationFrame(frame)
          else ok(window.__did.strokes - from)
        }
        requestAnimationFrame(frame)
      }))
      expect(strokes === 0, `${strokes} lines drawn while every frame was late`)
      await allDrawn()
    })
    await step('Explore again', async () => {
      const open = async () => { await hash(page, '#/explore'); await page.waitForSelector('.soc-tile canvas'); await hash(page, '#/'); await page.waitForSelector('.soc-card canvas') }
      await open()
      await page.evaluate(() => { window.__did.loading = 0 })
      await open()
      expect(await page.evaluate(() => window.__did.loading) === 0, 'a page opened before says "Loading" again')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `Back drew no line again and showed the same ${was.size} pictures, the cards in sight first; no lap drawn while frames were late, all once it rested; Explore again without "Loading"; 0 foreign requests`
  },

  // WEB-144. A canvas is empty once it has another size, until it is drawn again: a card that leaves the window in between, as when
  // a phone is turned while the list still rolls, is drawn when it comes back, not shown as the empty canvas it was.
  async 'feed-turned-rolling'(page) {
    const out = foreign(page)
    await page.goto(`${page.base}?social-scale=200`)
    await page.waitForSelector('.soc-card canvas')
    for (let i = 0; i < 100 && await page.evaluate(() => { scrollTo(0, 9000); return scrollY < 9000 }); i++) await page.waitForTimeout(100)
    const drawn = () => page.waitForFunction(() => {
      const all = [...document.querySelectorAll('.soc-card canvas')]
      return all.length > 5 && all.every((c) => c.width > 1 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v))
    }, null, { timeout: 5000 })
    await page.waitForTimeout(400)
    await drawn()
    const left = await page.evaluate(() => new Promise((ok) => {
      let n = 0, ids = []
      const frame = () => {
        const t = performance.now()
        while (performance.now() - t < 45);   // every frame late: nothing is drawn while it rolls
        if (++n === 6) { document.querySelector('.soc-home').style.width = '600px'; ids = [...document.querySelectorAll('.soc-slot')].map((x) => x.dataset.id) }
        scrollBy(0, n < 9 ? 20 : 900)
        if (n < 20) requestAnimationFrame(frame)
        else ok(ids.filter((id) => !document.querySelector(`[data-id="${id}"]`)).length)
      }
      requestAnimationFrame(frame)
    }))
    expect(left > 2, `only ${left} cards left the window`)
    await drawn()
    for (let y = await page.evaluate(() => scrollY); y > 8000; y -= 600) {
      await page.evaluate((y) => scrollTo(0, y), y)
      await page.waitForTimeout(200)
      await drawn().catch(() => { throw new Error(`a card without its drawing, at ${y}`) })
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${left} cards left while their canvases waited for a new drawing: each is drawn as it comes back; 0 foreign requests`
  },

  // WEB-114. New laps wait behind a button and move nothing; R, the button and a pull ask again; a page that does not
  // come is one line and a retry. (The laps are put in storage as another tab's share would.)
  async 'feed-fresh'(page) {
    const out = foreign(page)
    await page.goto(page.base)
    await page.waitForSelector('.soc-card canvas')
    const add = (id, caption) => page.evaluate(([id, caption]) => new Promise((ok, no) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => {
        const n = 201, line = (f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)))
        const trace = { lengthM: 1000, t: line((f) => 60 * f), speed: line(() => 16.67), x: line((f) => 150 * Math.cos(6.283 * f)), y: line((f) => 150 * Math.sin(6.283 * f)), minSpeed: 16, maxSpeed: 17 }
        const t = o.result.transaction('social', 'readwrite')
        t.objectStore('social').put({ id: `post:${id}`, post: { id, trackId: 'quillmere', lapTimeS: 60, createdAt: Date.now(), vehicleClass: 'Other', conditions: 'Dry', caption, visibility: 'public', sectorsS: [20, 20, 20], trace } })
        t.objectStore('social').put({ id: 'rev', rev: crypto.randomUUID() })   // as every change does: what tells the open page (WEB-148)
        t.oncomplete = () => { o.result.close(); ok() }
        t.onerror = () => no(t.error)
      }
    }), [id, caption])
    const returned = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const captions = () => page.$$eval('.soc-card', (c) => c.slice(0, 3).map((x) => x.querySelector('.soc-caption')?.textContent))
    await step('the button', async () => {
      await page.evaluate(() => scrollTo(0, 2500))
      await page.waitForTimeout(300)
      await returned()
      await page.waitForTimeout(300)
      expect(!(await page.$('.soc-fresh')), 'new laps where there are none')
      await add('u-new1', 'New one')
      await add('u-new2', 'Newer one')
      const was = await page.evaluate(inSight)
      await returned()
      await page.waitForSelector('.soc-fresh button')
      expect(await text(page, '.soc-fresh') === '2 new laps' && await page.evaluate(inSight) === was, `"${await text(page, '.soc-fresh')}", or the list moved`)
      await page.click('.soc-fresh button')
      await page.waitForFunction(() => !document.querySelector('.soc-fresh') && document.activeElement.ariaPosInSet === '1')
      expect((await captions()).slice(0, 2).join() === 'Newer one,New one', `the first cards: ${await captions()}`)
      const top = await page.$eval('.soc-card', (c) => c.getBoundingClientRect().top)
      expect(top > 50 && top < 90, `the first new lap is at ${top} px`)
    })
    await step('R, the button and a pull', async () => {
      await add('u-new3', 'By the key')
      await page.evaluate(() => { scrollTo(0, 0); document.activeElement.blur() })
      await page.keyboard.press('r')
      await page.waitForFunction(() => document.querySelector('.soc-card .soc-caption')?.textContent === 'By the key')
      await page.focus('.soc-bar1 input')
      await page.keyboard.type('r')
      await add('u-new4', 'By the button')
      await page.waitForTimeout(150)
      expect((await captions())[0] === 'By the key', 'an r typed in the search refreshed')
      await page.click('.soc-again')
      await page.waitForFunction(() => document.querySelector('.soc-card .soc-caption')?.textContent === 'By the button' && /1 new lap/.test(document.querySelector('.soc-feed [role=status]').textContent))
      await add('u-new5', 'By a pull')
      const finger = (type, y) => page.evaluate(([type, y]) => {
        // WebKit lets no page make a Touch: an event with the fields that are read.
        const on = document.querySelector('.soc-head'), t = { identifier: 1, target: on, clientX: 200, clientY: y }, all = { touches: type === 'touchend' ? [] : [t], changedTouches: [t] }
        let e
        try { e = new TouchEvent(type, { bubbles: true, touches: all.touches.map((x) => new Touch(x)), changedTouches: [new Touch(t)] }) } catch { e = Object.assign(new Event(type, { bubbles: true }), all) }
        on.dispatchEvent(e)
      }, [type, y])
      for (const far of [60, 160]) {
        await page.evaluate(() => scrollTo(0, 0))
        await finger('touchstart', 300)
        await finger('touchmove', 300 + far)
        expect(await text(page, '.soc-pull') === (far > 90 ? 'Release to refresh' : 'Pull to refresh'), `pulled ${far} px: "${await text(page, '.soc-pull')}"`)
        await finger('touchend', 300 + far)
        if (far < 90) { await page.waitForTimeout(150); expect((await captions())[0] === 'By the button', 'a short pull refreshed') }
      }
      await page.waitForFunction(() => document.querySelector('.soc-card .soc-caption')?.textContent === 'By a pull')
    })
    await fits(page, 'Home, refreshed')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'two new laps behind a button, the list where it was until it is pressed; R, the button and a pull of 160 px refresh, an r in the search and a pull of 60 px do not; 0 foreign requests'
  },

  // WEB-114. A card plays its lap's video: muted, one at a time, from the picture that was there, moving nothing; only
  // while it is mostly in sight; not with reduced motion or data saving asked for, nor once its button stopped it.
  async 'feed-preview-video'() {
    const page = await newPage(site.url, { viewport: { width: 1280, height: 900 } }), out = foreign(page)
    try {
      await page.addInitScript(watchList)
      await page.addInitScript(() => { if (localStorage.getItem('__save')) Object.defineProperty(navigator, 'connection', { value: { saveData: true } }) })
      await page.goto(page.base)
      await page.waitForSelector('.soc-card canvas')
      const films = (await everyCard(page, (c) => [+c.ariaPosInSet, c.querySelector('.soc-thumb').hash, /Video/.test(c.querySelector('.soc-tags').textContent)])).filter((c) => c[2])
      // The two with a video nearest to each other in the list.
      const k = films.slice(1).map((f, i) => [f[0] - films[i][0], i]).sort((a, b) => a[0] - b[0])[0][1], two = [films[k], films[k + 1]]
      expect(!(await page.$('.soc-feed video')), 'a video that was never made is played')
      for (const [, h] of two) await step(`the video of ${h}`, async () => { await hash(page, h.replace('session', 'lap')); await page.waitForFunction((x) => location.hash === x && document.querySelector('.soc-lap video')?.readyState >= 2, h.replace('session', 'lap'), { timeout: 90000 }) })
      await page.goto(page.base + '?again')
      await page.waitForSelector('.soc-card canvas')
      const playing = () => page.evaluate(() => { const v = document.querySelector('.soc-feed video'); return v && !v.paused && v.currentTime > 0.05 && v.classList.contains('live') ? v.closest('.soc-card').querySelector('.soc-thumb').hash : null })
      const plays = (h) => page.waitForFunction((x) => { const v = document.querySelector('.soc-feed video.live'); return v && !v.paused && v.currentTime > 0.05 && v.closest('.soc-card').querySelector('.soc-thumb').hash === x }, h, { timeout: 15000 })
      const box = (h) => page.$eval(`.soc-card .soc-thumb[href="${h}"]`, (a) => { const c = a.closest('.soc-card').getBoundingClientRect(), t = a.getBoundingClientRect(); return [c.height, t.width, t.height, t.top - c.top].join() })
      for (const [, h] of two) await step(`${h} in sight`, async () => {
        await toCard(page, h)
        const was = await box(h)
        await plays(h)
        expect(await box(h) === was, `the card changed: ${was} → ${await box(h)}`)
        expect(await page.$eval('.soc-feed video', (v) => v.muted && v.src.startsWith('blob:') && v.tabIndex === -1), 'it has sound, or is not a file of this browser')
      })
      await step('out of sight', async () => {
        // A third of it left: under what counts as mostly.
        await page.evaluate((h) => { const r = document.querySelector(`.soc-card .soc-thumb[href="${h}"]`).closest('.soc-card').getBoundingClientRect(); scrollBy(0, r.bottom - 52 - r.height / 3) }, two[1][1])
        await page.waitForFunction((h) => !document.querySelector(`.soc-card:has(.soc-thumb[href="${h}"]) video`), two[1][1])
        await page.waitForTimeout(400)
        expect(await playing() !== two[1][1], 'it plays with a third of it in sight')
      })
      await step('both in sight', async () => {
        await page.setViewportSize({ width: 1280, height: 420 * (two[1][0] - two[0][0] + 2) })
        await toCard(page, two[1][1])
        await page.waitForFunction(() => document.querySelector('.soc-feed video.live'), null, { timeout: 15000 })
      })
      const seen = await page.evaluate(() => [window.__seen.videos, window.__cls, window.__moved])
      expect(seen[0] === 1 && seen[1] === 0, `${seen[0]} videos at once, layout shift ${seen[1]} (${seen[2]})`)
      await page.setViewportSize({ width: 1280, height: 900 })
      const still = async (what) => step(what, async () => {
        await page.waitForSelector('.soc-card canvas')
        await toCard(page, two[0][1])
        await page.waitForTimeout(700)
        expect(!(await page.$('.soc-feed video')), 'it plays')
      })
      await step('the button', async () => {
        await toCard(page, two[0][1])
        await plays(two[0][1])
        await page.click('.soc-quiet')
        await page.waitForSelector('.soc-feed video', { state: 'detached' })
      })
      await page.reload()
      await still('stopped, after a reload')
      await page.click('.soc-quiet')
      await plays(two[0][1])
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.waitForSelector('.soc-feed video', { state: 'detached' })
      await page.reload()
      await still('reduced motion')
      expect(!(await page.$('.soc-quiet')), 'a button for what will not play')
      await page.emulateMedia({ reducedMotion: 'no-preference' })
      await page.evaluate(() => localStorage.setItem('__save', '1'))
      await page.reload()
      await still('data saving')
      expect(!out.length && !page.errors.length, `requests beyond the origin: ${out.join(' ')} ${page.errors.join(' | ')}`)
      return `${two.map((t) => t[1]).join(' and ')}: played muted from this browser's files, one at a time, layout shift 0; not with a third in sight, stopped by the button (kept over a reload), with reduced motion or data saving; 0 foreign requests`
    } finally {
      await page.context().close()
    }
  },

  // WEB-114. Home with nothing to show leads on: nobody has shared (open a recording, the demo, find a driver), nobody
  // is followed (follow one from here), no lap passes the filters (clear them).
  async 'feed-empty'(page) {
    const out = foreign(page)
    await page.goto(page.base + '?social-scale=0')
    await page.waitForSelector('.soc-empty')
    expect(/No laps here yet/.test(await text(page, '.soc-empty')) && /None yet/.test(await text(page, '.soc-rail')) && !(await page.$('.soc-home .soc-skel')), `Home: ${await text(page, '.soc-home')}`)
    await step('a file is asked for', async () => {
      await page.evaluate(() => { window.showOpenFilePicker = async () => { window.__asked = true; throw new DOMException('', 'AbortError') } })
      await page.click('.soc-empty button >> text=Share a lap')
      await page.waitForFunction(() => window.__asked)
    })
    for (const width of [360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForTimeout(100)
      await fits(page, `an empty Home at ${width}`)
      await hash(page, '#/following')
      await page.waitForSelector('.soc-empty >> text=Find a driver')
      await fits(page, `nobody followed at ${width}`)
      await hash(page, '#/')
      await page.waitForSelector('.soc-empty >> text=Try the demo')
    }
    await step('the demo', async () => {
      await page.click('.soc-empty >> text=Try the demo')
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await hash(page, '#/')
      await page.waitForSelector('.soc-empty >> text=Back to the open recording')
    })
    await page.goto(page.base + '?x#/following')
    await step('follow from here', async () => {
      await page.waitForSelector('.soc-people button')
      await fits(page, 'who to follow')
      const who = await text(page, '.soc-people b')
      await page.click('.soc-people button')
      await page.waitForSelector('.soc-card')
      const by = await everyCard(page, (c) => c.querySelector('.soc-by b').textContent)
      expect(by.length > 0 && by.every((n) => n === who) && /drivers you follow/.test(await text(page, '.soc-end')), `followed ${who}, the laps are of ${[...new Set(by)]}`)
    })
    await step('the filters', async () => {
      await hash(page, '#/following?class=Car')
      await page.click('.soc-empty >> text=Clear the filters')
      await page.waitForSelector('.soc-card')
      expect(await page.evaluate(() => location.hash) === '#/following', 'the filters are still on')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'nobody has shared: a recording, the demo or a driver; nobody followed: one followed in place, their laps there; no lap like that: the filters cleared; inside 360, 768 and 1280 px; 0 foreign requests'
  },

  // WEB-100. A social address opened cold never shows the drop screen: every frame from the start of the
  // document is looked at, the lazy chunks held back 150 ms so there are frames to see it in. Home's and the
  // app's own addresses show it from the first; and it comes back when the navigation's chunk does not load.
  async 'social-direct-link'() {
    // (no service worker: its cache would answer for the chunks held back here)
    const page = await newPage(site.url, { serviceWorkers: 'block' }), out = foreign(page)
    try {
    await page.route(/assets\/(boot|nav|SocialApp|ui)-.*\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 150)); await r.continue().catch(() => {}) })
    await page.addInitScript(() => {
      window.__seen = []
      const look = () => {
        const d = document.getElementById('drop')
        if (d) window.__seen.push(d.getClientRects().length > 0 && getComputedStyle(d).visibility === 'visible')
        requestAnimationFrame(look)
      }
      requestAnimationFrame(look)
    })
    const said = []
    let k = 0
    for (const [h, sel] of [['#/lap/s1', '.soc-lap h1'], ['#/track/marrow-bay', '.soc-track-page h1'], ['#/session/s6', '.soc-session h1'], ['#/u/apex_otter', '.soc-profile h1'], ['#/lap/s1/analysis', '.soc-study h1'], ['#/records', '.soc-record'], ['#/explore', '.soc-explore h1'], ['#/vs/apex_otter/turbo_turnip', '.soc-versus li'], ['#/activity', '.soc-activity li'], ['#/search?q=t', '.soc-search li'], ['#/tracks', '.soc-tile'], ['#/me', '.soc-profile h1']]) {
      await page.goto(`${page.base}?n=${k++}${h}`)
      await step(h, () => page.waitForSelector(sel, { timeout: 20000 }))
      await page.waitForFunction(() => window.__seen.length > 5)   // a busy machine draws the page within a few
      const seen = await page.evaluate(() => window.__seen)
      expect(seen.length > 5 && !seen.some(Boolean), `${h}: the drop screen in ${seen.filter(Boolean).length} of ${seen.length} frames`)
      said.push(seen.length)
    }
    // Home (WEB-102) and the bare analysis screen: from the first frame on, whatever comes below.
    for (const h of ['', '#/', '#/following', '#/?class=Junior&sort=pace', '#/analyse']) {
      await page.goto(`${page.base}?n=${k++}${h}`)
      await page.waitForFunction(() => window.__seen.length > 5)
      expect((await page.evaluate(() => window.__seen)).every(Boolean), `"${h}": the drop screen is late`)
    }
    await page.unroute(/assets\/(boot|nav|SocialApp|ui)-.*\.js/)
    expect(!page.errors.length, page.errors.join(' | '))
    await page.route(/assets\/nav-.*\.js/, (r) => r.abort())
    await page.goto(`${page.base}?n=${k++}#/lap/s1`)
    await step('back without the navigation', () => page.waitForSelector('#drop', { timeout: 20000 }))
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${said.length} addresses, ${said.join(' + ')} frames looked at, the drop screen in none; at Home's four addresses and at #/analyse in every one; back when the navigation does not load; 0 foreign requests`
    } finally {
      await page.context().close()
    }
  },

  // WEB-115. A lap as a file, there and back. A whole session is shared with its video and saved, by the save dialog and as a
  // download: the same bytes, read here by the published format and not with the app's own code. Another person, in a profile that has
  // nothing, opens it from Home: every field and the clip are the same bytes, and the lap's page says the same to the last
  // figure: the Δ, the corners, the thirds, and where two videos side by side stand. A clip of 26 MB is saved in a
  // fraction of its length and never held whole. Then all that a lap can do; the same file again; the delete.
  async 'lapfile-roundtrip'(page) {
    const out = foreign(page)
    // a shifter's: the class whose sample record has a video to put beside it (WEB-121.1)
    const { id, film } = await lapToSave(page, marked(), { session: true, video: true, caption: 'Late at C3 & <3 it, "Öz" said', kart: 'Shifter' })
    await step('a clip of 26 MB', () => padClip(page, id, 26e6))
    await page.goto(`${page.base}?saved#/lap/${id}`)
    const mine = await step('the page of who shared it', () => lapSays(page))
    const kept = await step('what is kept of it', () => lapKept(page, id))
    await page.evaluate(() => {
      window.__most = 0
      const read = Blob.prototype.arrayBuffer
      Blob.prototype.arrayBuffer = function () { window.__most = Math.max(window.__most, this.size); return read.call(this) }
    })
    const a = await step('saved by the dialog', async () => {
      await page.evaluate(() => { const f = window.showSaveFilePicker; window.showSaveFilePicker = (o) => { window.__asked = o; return f(o) } })
      await openSaving(page)
      expect(/Anna Öz.*@anna_oz/.test(await text(page, '.soc-sheet')) && /Not in it: GPS positions, the recording's name/.test(await text(page, '.soc-sheet')) && await page.isChecked('.soc-sheet .soc-check input'), await text(page, '.soc-sheet'))
      for (const w of [360, 768, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(60); await fits(page, `the save sheet at ${w}`) }
      const t0 = Date.now()
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('.soc-sheet h2 >> text=Saved', { timeout: 60000 })
      const ms = Date.now() - t0, { most, asked, name } = await page.evaluate(() => ({ most: window.__most, asked: { ...window.__asked }, name: window.__savedAs }))
      expect(asked.startIn === 'documents' && /^Tinder Hollow \d\.\d\d\.\d{3}\.pacerlap$/.test(asked.suggestedName), `the dialog was asked for ${JSON.stringify(asked)}`)
      expect(most <= 2 ** 20, `${most} bytes of it were in memory at once`)
      expect(ms < 1000 * film, `it took ${ms} ms to save ${film} s of video`)
      await page.keyboard.press('Enter')
      await page.waitForSelector('.soc-dialog', { state: 'detached' })
      expect(await page.evaluate(() => document.activeElement.textContent) === 'Save as file…', 'the focus is lost after the sheet')
      return { ms, file: await fromStore(page, name) }
    })
    const b = await step('saved as a download', async () => { await page.evaluate(() => { window.showSaveFilePicker = undefined }); return download(page) })
    expect(a.file.equals(b), `the two are not the same file: ${a.file.length} and ${b.length} bytes`)
    const { m, parts } = await step('by the published format', () => readPacerlap(b))
    expect(parts.clip.length > 26e6 && sha256(parts.clip) === kept.files.mp4 && sha256(parts.poster) === kept.files.jpg, 'its clip or poster is not the lap\'s')
    expect(m.lap.author.name === 'Anna Öz' && m.lap.session.laps.length > 2 && m.lap.telemetry.t.length === 801 && m.lap.caption === 'Late at C3 & <3 it, "Öz" said', JSON.stringify(m.lap).slice(0, 300))
    const file = join(tmp, `roundtrip-${Date.now()}.pacerlap`)
    writeFileSync(file, b)
    await page.context().close()

    const friend = await newPage(), out2 = foreign(friend)
    try {
      await step('opened from Home', async () => {
        await friend.goto(friend.base)
        const pick = friend.waitForEvent('filechooser')
        await friend.click('text=Open a lap file…')
        await (await pick).setFiles(file)
        await friend.waitForSelector('.soc-session h1', { timeout: 60000 })
        expect(/From a file/.test(await text(friend, '.soc-session-head')) && /Anna Öz.*@anna_oz/.test(await text(friend, '.soc-session-head')) && !(await friend.$('#lapnote')), await text(friend, '.soc-session-head'))
      })
      const fid = await friend.evaluate(() => location.hash.slice('#/session/'.length))
      const its = await step('what is kept of it there', () => lapKept(friend, fid))
      expect(JSON.stringify(its.post) === JSON.stringify(kept.post), `a field is another: ${firstUnlike(kept.post, its.post)}`)
      expect(JSON.stringify([its.files, its.telemetry, its.track]) === JSON.stringify([kept.files, kept.telemetry, kept.track]), 'its clip, its telemetry or its track is not the same')
      await friend.click('.soc-best >> text=Open lap')
      const theirs = await step('its page there', () => lapSays(friend))
      expect(JSON.stringify(theirs) === JSON.stringify(mine), `the page says something else: ${firstUnlike(mine, theirs)}`)
      expect(/From a file/.test(await text(friend, '.soc-lap-what')) && !(await friend.$('.soc-fold')) && !(await friend.$('text=Save as file…')), 'no mark, or a lap that is not theirs to save')
      for (const w of [360, 768, 1280]) { await friend.setViewportSize({ width: w, height: 900 }); await friend.waitForTimeout(60); await fits(friend, `a lap from a file at ${w}`) }
      await step('saved to study, and in the analysis', async () => {
        await friend.click('.soc-acts >> text=Save to study')
        await friend.click('.soc-acts >> text=Open in analysis')
        await friend.waitForSelector('.soc-study .soc-corners[aria-busy=false] tbody tr')
        expect(/Anna Öz's lap, not yours/.test(await text(friend, '.soc-whose')), await text(friend, '.soc-whose'))
        await hash(friend, '#/me?saved')
        await friend.waitForSelector(`.soc-tile[href="#/lap/${fid}"]`)
      })
      await step('its driver', async () => {
        await hash(friend, '#/u/anna_oz')
        await friend.waitForSelector('.soc-profile h1 >> text=Anna Öz')
        await friend.click('.soc-profile-head button')
        await hash(friend, '#/following')
        await friend.waitForSelector('.soc-card >> text=Anna Öz')
      })
      const d = await step('against a lap of one\'s own', async () => {
        expect(await open(friend, gp(), '?own') === 'laps', 'no laps')
        await friend.click('#nav >> text=Share lap')
        await sheetReady(friend)
        await friend.locator('.soc-sheet label', { hasText: /^Track(?! name)/ }).locator('select').selectOption({ label: 'Tinder Hollow' })
        await friend.uncheck('.soc-check input')
        await friend.click('.soc-sheet button.primary')
        await friend.click('.soc-sheet >> text=Done')
        await hash(friend, `#/lap/${fid}`)
        await friend.click('.soc-acts >> text=Compare with my lap')
        await friend.waitForSelector('.soc-corners[aria-busy=false] tbody tr')
        await friend.waitForSelector('.soc-legend >> text=Your lap')
        return text(friend, '.soc-legend b')
      })
      await step('the same file again', async () => {
        await drop(friend, [file])
        await friend.waitForSelector('#lapnote >> text=here already', { timeout: 60000 })
        await hash(friend, '#/u/anna_oz')
        await friend.waitForSelector('.soc-profile .soc-tile, .soc-profile .soc-card')
        expect(/^Laps1/.test(await text(friend, '.soc-stats')), `twice: ${await text(friend, '.soc-stats')}`)
      })
      await step('deleted', async () => {
        await friend.goto(`${friend.base}?gone#/lap/${fid}`)
        await friend.click('.soc-acts >> text=Delete')
        await friend.click('text=Delete the session for good?')
        await friend.waitForFunction(() => location.hash === '#/')
        await friend.waitForSelector('.soc-card')
        const left = await stored(friend)
        expect(!left.files.some((n) => n.includes(fid)) && !left.keys.some((k) => k.includes(fid)), `left behind: ${left.files} ${left.keys}`)
      })
      expect(!friend.errors.length, friend.errors.join(' | '))
      expect(!out.length && !out2.length, `requests beyond the origin: ${[...out, ...out2].join(' ')}`)
      return `${(b.length / 1e6).toFixed(1)} MB, ${film.toFixed(0)} s of video, saved in ${a.ms} ms, 1 MiB of it in memory at a time; dialog and download the same bytes; in an empty profile ${Object.keys(kept.post).length} fields, the telemetry, the track, the clip and the poster are identical, ` +
        `and so are the Δ, ${mine.corners.length} rows of corners, the thirds and both videos at ${mine.pair.length} places; ${d} s to a lap of their own; opened again it is one lap; deleted with its files; 0 foreign requests`
    } finally { await friend.context().close() }
  },

  // WEB-144. A lap from a file has one id, however often it is opened: deleted and opened again in one tab, it is there in the other
  // one with its video, which had shown the video of the first time.
  async 'lapfile-again-elsewhere'(page) {
    const out = foreign(page)
    await lapToSave(page, gp(), { video: true })
    await page.evaluate(() => { window.showSaveFilePicker = undefined })
    const file = join(tmp, `again-${Date.now()}.pacerlap`)
    writeFileSync(file, await download(page))
    await page.context().close()
    const one = await newPage(), out2 = foreign(one)
    try {
      const take = async () => {
        await one.goto(`${one.base}?${Math.random()}`)
        const pick = one.waitForEvent('filechooser')
        await one.click('text=Open a lap file…')
        await (await pick).setFiles(file)
        await one.waitForSelector('.soc-lap video', { timeout: 60000 })
        return one.evaluate(() => location.hash)
      }
      const lap = await step('opened', take), two = Object.assign(await one.context().newPage(), { base: one.base }), errors = [], out3 = foreign(two)
      two.on('pageerror', (e) => errors.push(e.message))
      await two.goto(one.base + lap)
      await step('its video in the other tab', () => videoPlays(two))
      await step('deleted and opened again', async () => {
        await one.click('.soc-acts >> text=Delete')
        await one.click('text=Delete for good?')
        await one.waitForFunction(() => location.hash === '#/')
        await two.waitForSelector('.soc-lap video', { state: 'detached' })
        expect(await take() === lap, 'the lap of the same file is another one')
      })
      await step('its video in the other tab again', async () => {
        await hash(two, '#/records')
        await two.waitForSelector('.soc h1')
        await hash(two, lap)
        await two.waitForSelector('.soc-lap video')
        await videoPlays(two).catch(async () => { throw new Error(`it does not play: "${await text(two, '.soc-video').catch(() => 'no video')}"`) })
        expect(await two.evaluate(() => { const i = new Image(); i.src = document.querySelector('.soc-lap video').poster; return i.decode().then(() => i.naturalWidth > 0, () => false) }), 'its picture is not there')
      })
      expect(!errors.length && !one.errors.length, [...errors, ...one.errors].join(' | '))
      expect(!out.length && !out2.length && !out3.length, `requests beyond the origin: ${[...out, ...out2, ...out3].join(' ')}`)
      return 'deleted and opened again in one tab, the lap plays its video in the other and has its picture; 0 foreign requests'
    } finally { await one.context().close() }
  },

  // WEB-115. A lap file is a stranger's word. Each of these is one line on the page, which stays where it was, and leaves nothing: no
  // record, no track, no file, and no script of the file's has run. What a later minor version may add is passed over.
  async 'lapfile-hostile'(page) {
    const out = foreign(page)
    await lapToSave(page, gp(), { caption: 'plain' })
    await page.evaluate(() => { window.showSaveFilePicker = undefined })
    const good = await download(page), { m } = readPacerlap(good), lap = m.lap, n = lap.trace.t.length
    const figures = (bytes, more = {}) => ({ bytes, width: 320, height: 180, durationS: 4, fps: 30, t: lap.trace.t.map((_, i) => (4 * i) / n), ...more })
    const withClip = (b, more, name = 'clip') => pacerlap({ ...m, lap: { ...lap, clip: figures(b.length, more) } }, { [name]: b })
    const of = (x) => pacerlap({ ...m, lap: { ...lap, ...x } })
    const flip = (at) => { const b = Buffer.from(good); b[at] ^= 1; return b }
    const film = readFileSync(clip()[0]), gopro = readFileSync(short()[0]), tags = film.indexOf('udta', 'latin1')
    if (tags > 0) { film.write('free', tags, 'latin1'); film.fill(0, tags + 4, tags - 4 + film.readUInt32BE(tags - 4)) }   // ffmpeg's: a clip of ours has none
    const files = {
      'an empty file': Buffer.alloc(0), 'a text': Buffer.from('hello, this is my lap. '.repeat(9)), 'a recording under another name': gopro.subarray(0, 5e5),
      'cut in its head': good.subarray(0, 12), 'cut in its text': good.subarray(0, 3000), 'cut in its hash': good.subarray(0, good.length - 5), 'one byte more': Buffer.concat([good, Buffer.from('x')]),
      'one bit of the text turned': flip(16 + good.subarray(16).indexOf('"lengthM"') + 12), 'one bit of the hash turned': flip(good.length - 1),
      'a newer format': pacerlap(m, {}, { major: 2 }), 'a text of 4 GB, it says': (() => { const b = Buffer.from(good); b.writeUInt32LE(2 ** 32 - 1, 12); return b })(),
      'no JSON': pacerlap('{"lap":'), 'JSON a mile deep': pacerlap('['.repeat(5e5)), 'nothing in it': pacerlap({}), 'null': pacerlap(null), 'no lap': pacerlap({ format: 'pacerlap', parts: [] }),
      'a part named as a path': pacerlap(m, { '../../../library.json': Buffer.from('{}') }), 'a part longer than the file': pacerlap({ ...m, parts: [{ name: 'clip', type: 'video/mp4', bytes: 1e9 }] }, {}, { asIs: true }),
      'a part of less than nothing': pacerlap({ ...m, parts: [{ name: 'clip', bytes: -40 }, { name: 'x', bytes: 40 }] }, {}, { asIs: true }), 'a thousand parts': pacerlap({ ...m, parts: Array(1000).fill({ name: 'x', bytes: 0 }) }, {}, { asIs: true }),
      'two clips': pacerlap({ ...m, parts: [{ name: 'clip', bytes: 1 }, { name: 'clip', bytes: 1 }] }, { a: Buffer.from('ab') }, { asIs: true }),
      'a path for a handle': of({ author: { ...lap.author, handle: '../../etc' } }), 'HTML in the caption': of({ caption: '<img src=x onerror="window.__ran=1">' }), 'HTML in the name': of({ author: { ...lap.author, name: '<script>window.__ran=1</script>' } }),
      'HTML in the track': of({ track: { ...lap.track, name: '<a href="javascript:window.__ran=1">Track</a>' } }), 'a name of 300 KB': of({ author: { ...lap.author, name: 'x'.repeat(3e5) } }),
      '90 000 samples': of({ trace: Object.fromEntries(Object.entries(lap.trace).map(([k, v]) => [k, Array.isArray(v) ? Array(90000).fill(1) : v])) }), '90 000 laps': of({ session: { bestN: 1, laps: Array.from({ length: 50000 }, (_, i) => ({ n: i + 1, timeS: 9 })) } }),
      'an outline of 90 000 points': of({ track: { ...lap.track, outline: Array(90000).fill([1, 1]) } }), 'a time out of nowhere': of({ lapTimeS: 1e300 }), 'an infinite speed': pacerlap(JSON.stringify(m).replace(/"speed":\[[^,]+/, '"speed":[1e999')),
      'a text for a clip': withClip(Buffer.from('not a film. '.repeat(5000))), 'the recording itself for a clip, with its GPS': withClip(gopro), 'a film with nothing but an index': withClip(film.subarray(0, 4000)),
      'a clip it does not own up to': pacerlap(m, { clip: film }), 'a clip it does not have': of({ clip: figures(9) }), 'a page for a poster': pacerlap({ ...m, lap: { ...lap, clip: figures(film.length) } }, { clip: film, poster: Buffer.from('<svg onload="window.__ran=1">') }),
      // WEB-152: 8000 × 8000 points in a file of a few hundred KB, 256 MB on every page that has the lap; a line 180 000 km long: the corners of one a tenth of it took 4 s.
      'a poster of 64 million points': pacerlap({ ...m, lap: { ...lap, clip: figures(film.length) } }, { clip: film, poster: execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=8000x8000', '-frames:v', '1', '-f', 'mjpeg', '-'], { maxBuffer: 4e7 }) }),
      'a lap whose line is 180 000 km': of({ trace: { ...lap.trace, x: lap.trace.x.map((_, i) => (i % 2 ? 9e4 : -9e4)) } }), 'an outline as long': of({ track: { ...lap.track, outline: Array.from({ length: 400 }, (_, i) => [i % 2 ? 9e4 : -9e4, 0]) } }),
      'a name nobody can see': of({ author: { ...lap.author, name: '\u200b\u3164\u2800' } }),
    }
    await page.context().close()
    const p = await newPage(), out2 = foreign(p)
    try {
      await p.goto(`${p.base}#/lap/s1`)
      await p.waitForSelector('.soc-lap h1')
      const before = JSON.stringify(await stored(p)), dir = mkdtempSync(join(tmp, 'hostile-')), lines = new Set()
      // The line each must get, where another refusal would hide that this one is missing.
      const says = { 'a newer format': /newer version/, 'cut in its text': /cut short/, 'cut in its hash': /cut short/, 'one bit of the hash turned': /damaged/, 'one bit of the text turned': /damaged/, 'a recording under another name': /not a lap file/, 'a part named as a path': /damaged/, 'a thousand parts': /damaged/,
        'HTML in the caption': /caption has HTML/, 'HTML in the name': /name has HTML/, 'HTML in the track': /name has HTML/, '90 000 samples': /90000 samples/, 'a text for a clip': /not a video/, 'the recording itself for a clip, with its GPS': /more in it than picture and sound/, 'a film with nothing but an index': /not a video/, 'a clip it does not own up to': /video is missing/, 'a poster of 64 million points': /picture is not one/, 'a lap whose line is 180 000 km': /longer than its lap/, 'an outline as long': /longer than the track/, 'a name nobody can see': /name is empty/, 'a page for a poster': /picture is not one/, '600 MB': /too big/ }
      const refused = async (what, path) => {
        await drop(p, [path])
        const line = await p.waitForSelector('#lapnote.bad', { timeout: 20000 }).then((e) => e.evaluate((x) => x.firstChild.textContent), async () => { throw new Error(`${what}: ${await text(p, '#lapnote') ?? 'opened'}`) })
        expect(/^This lap can't be opened: [^\n]{8,110}\.$/.test(line) && (says[what] ?? /./).test(line), `${what}: "${line}"`)
        expect(JSON.stringify(await stored(p)) === before && await p.evaluate(() => location.hash) === '#/lap/s1' && !(await p.evaluate(() => window.__ran)), `${what}: something of it is kept, shown or was run`)
        lines.add(line)
        await p.click('#lapnote button')
        expect(!(await p.$('#lapnote')), 'the line stays after Close')
      }
      let i = 0
      for (const [what, b] of Object.entries(files)) {
        const path = join(dir, `${i++}.pacerlap`)
        writeFileSync(path, b)
        await step(what, () => refused(what, path))
      }
      await step('600 MB', async () => {
        const path = join(dir, 'big.pacerlap')
        writeFileSync(path, good)
        truncateSync(path, 600e6)   // sparse: it takes no room
        const t0 = Date.now()
        await refused('600 MB', path)
        expect(Date.now() - t0 < 5000, `${Date.now() - t0} ms to say that 600 MB are too many`)
      })
      for (const w of [360, 768, 1280]) {
        await p.setViewportSize({ width: w, height: 800 })
        await drop(p, [join(dir, '9.pacerlap')])
        await p.waitForSelector('#lapnote.bad')
        await fits(p, `the line at ${w}`)
      }
      // A later minor version: fields and a part nobody here knows; and text that only looks like something.
      await step('a newer minor version', async () => {
        const path = join(dir, 'later.pacerlap')
        writeFileSync(path, pacerlap({ ...m, made: 'later', lap: { ...lap, clip: figures(film.length), caption: 'a < b, <3 & &lt;b&gt;', weather: { air: 20 }, trace: { ...lap.trace, lat: [1] } } }, { 'ghost-1': Buffer.from('what?'), clip: film }, { minor: 7 }))
        await drop(p, [path])
        await p.waitForSelector('.soc-lap-what >> text=From a file')
        await p.waitForSelector('.soc-lap video')   // the very clip that is refused above with another's figures or a wrong poster
        expect(await text(p, '.soc-caption') === 'a < b, <3 & &lt;b&gt;', await text(p, '.soc-caption'))
        const s = await stored(p, true)
        expect(!/weather|"lat"|ghost|later/.test(s.text), 'what this version does not know is kept')
      })
      expect(!p.errors.length, p.errors.join(' | '))
      expect(!out.length && !out2.length, `requests beyond the origin: ${[...out, ...out2].join(' ')}`)
      return `${i + 1} files refused, each with one of ${lines.size} lines, nothing kept, nothing run; 600 MB refused by their size; a later minor version opens, without what is not known here; 0 foreign requests`
    } finally { await p.context().close() }
  },

  // WEB-152. A lap file that opens, from somebody who would like to pass for the reader or for a friend of theirs: the text is what it
  // looks like, blocking its driver works, and a word from a newer tab that this page does not know does not cost it the ones it does.
  async 'lapfile-stranger'(page) {
    const out = foreign(page)
    await lapToSave(page, gp(), { caption: 'plain' })
    await page.evaluate(() => { window.showSaveFilePicker = undefined })
    const { m } = readPacerlap(await download(page)), dir = mkdtempSync(join(tmp, 'stranger-'))
    await page.context().close()
    const p = await newPage(), out2 = foreign(p)
    // Each another lap, of a track of its own: `k` times as large.
    const put = async (name, k, author, { track, ...more } = {}) => {
      const path = join(dir, `${name}.pacerlap`), was = p.url(), { trace, track: at } = m.lap, by = (a) => a.map((v) => v * k)
      writeFileSync(path, pacerlap({ ...m, lap: { ...m.lap, telemetry: undefined, ...more, author: { ...m.lap.author, ...author }, trace: { ...trace, x: by(trace.x), y: by(trace.y), lengthM: trace.lengthM * k },
        track: { ...at, name: `Track ${k}`, outline: at.outline.map(by), lengthM: at.lengthM * k, ...track } } }))
      await drop(p, [path])
      await p.waitForFunction((u) => location.href !== u && document.querySelector('.soc-lap-what .soc-track'), was, { timeout: 15000 }).catch(async () => { throw new Error(`${name}: ${await text(p, '#lapnote') ?? 'no line'} at ${p.url()}`) })
      return p.evaluate(() => location.hash.split('/')[2].split('?')[0])
    }
    const who = () => text(p, '.soc-lap-head .soc-who b')
    try {
      await p.goto(`${p.base}#/me`)
      await p.waitForSelector('.soc-profile h1')
      await put('you', 1.5, { handle: 'mallory', name: 'Y\u200bou' })
      expect(await who() === 'A friend', `the lap of somebody who says they are "You" is by "${await who()}"`)
      // Hebrew and Arabic before figures: each stays where it is written.
      await put('rtl', 2, { handle: 'nahag', name: 'נהג מהיר' }, { caption: `Z${'\u0300'.repeat(200)} \u202eevil`, track: { name: 'مضمار', country: 'مصر' } })
      const order = (sel, ...res) => p.evaluate(([sel, res]) => res.map((re) => {   // the left edge of each found in the text of `sel`
        const w = document.createTreeWalker(document.querySelector(sel), 4)
        for (let n; (n = w.nextNode());) { const k = new RegExp(re).exec(n.data); if (k) { const r = document.createRange(); r.setStart(n, k.index); r.setEnd(n, k.index + k[0].length); return r.getBoundingClientRect().left } }
        return null
      }), [sel, res])
      const [country, metres] = await order('.soc-lap-what .note', 'مصر', '\\d+'), said = await text(p, '.soc-caption')
      expect(country !== null && country < metres, `the length stands at ${metres}, before the country at ${country}`)
      expect(said.length < 14 && said.endsWith('evil') && !said.includes('\u202e'), `the caption is ${JSON.stringify(said)}`)
      for (const w of [360, 768, 1280]) { await p.setViewportSize({ width: w, height: 800 }); await fits(p, `the stranger's lap at ${w}`) }
      await p.evaluate(() => { location.hash = `#/search?q=${encodeURIComponent('مضمار')}` })
      await p.waitForSelector('a:has(b:text-is("مضمار")) .note')
      const [track, long] = await order('a:has(b):has(bdi)', 'مضمار', '\\d+')
      expect(track !== null && track < long, `in the search, the length stands at ${long}, before the track's name at ${track}`)
      // A line separator in the name was in the driver's id too, and no record of a block could be read back.
      const id = await put('split', 2.5, { handle: 'bo', name: 'Bo\u2028b' })
      expect(await who() === 'Bo b', `by "${await who()}"`)
      await p.click('.soc-more-act')
      await p.click('text=Block Bo b')
      await p.click('text=Block Bo b for sure?')
      await p.waitForFunction((id) => !location.hash.includes(id) || !document.querySelector('.soc-lap'), id)
      // Home, and another tab of a later version.
      await p.goto(`${p.base}#/`)
      const { keys } = await stored(p), left = keys.filter((k) => k.startsWith('post:')).map((k) => k.slice(5)).find((k) => k !== id)
      await p.waitForSelector(`a[href*="${left}"]`)
      expect(!(await p.$(`a[href*="${id}"]`)), 'a lap of somebody blocked is on Home')
      const two = await p.context().newPage()
      await two.goto(p.base)
      await two.evaluate((left) => new BroadcastChannel('pacer.gone').postMessage(['someday:1', `post:${left}`]), left)
      await p.waitForFunction((left) => !document.querySelector(`a[href*="${left}"]`), left)
      expect(!p.errors.length, p.errors.join(' | '))
      expect(!out.length && !out2.length, `requests beyond the origin: ${[...out, ...out2].join(' ')}`)
      return 'one who says "You" is a friend; Hebrew and Arabic keep their figures after them; a driver with a line separator can be blocked; an unknown word from another tab is passed over; 0 foreign requests'
    } finally { await p.context().close() }
  },

  // WEB-115. The drop: on Home, over an open session and on a social page a lap file is answered within a frame or two (the drop's own
  // budget, 100 ms) and its lap is shown; the session behind stays open. A recording is still a recording: alone, or with a lap file
  // beside it. Two lap files are two laps. And the window still lights up for the next drag.
  async 'lapfile-drop'(page) {
    const out = foreign(page)
    const laps = [], save = async (more) => {
      const p = await newPage()
      try {
        await lapToSave(p, gp(), { ...more, latency: 300 })   // a share that takes a while, as on GitHub's runner (WEB-139)
        await p.evaluate(() => { window.showSaveFilePicker = undefined })
        const path = join(tmp, `drop-${laps.length}-${Date.now()}.pacerlap`)
        writeFileSync(path, await download(p))
        laps.push(path)
      } finally { await p.context().close() }
    }
    await save({ caption: 'the first' })
    await save({ caption: 'the second', lapN: 3 })
    /** From the drop to the end of the frame that has its answer, ms. */
    const answered = async (files, want) => {
      await stageDrop(page, files)
      return page.evaluate((want) => new Promise((ok, no) => {
        dispatchEvent(new DragEvent('dragenter', { cancelable: true }))
        const t0 = performance.now(), look = () => (performance.now() - t0 > 20000 ? no(new Error(`no answer to the drop: ${want}`)) : document.querySelector(want)?.getClientRects().length ? requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => ok(performance.now() - t0); c.port2.postMessage(0) }) : requestAnimationFrame(look))
        window.__fireDrop()
        look()
      }), want)
    }
    const again = async (what) => expect(await page.evaluate(() => {
      const was = document.body.classList.contains('over')
      dispatchEvent(new DragEvent('dragenter', { cancelable: true }))
      const now = document.body.classList.contains('over')
      dispatchEvent(new DragEvent('dragleave'))
      return !was && now && !document.body.classList.contains('over')
    }), `${what}: the window does not light up for the next drag`)
    const shows = (caption) => page.waitForFunction((c) => document.querySelector('.soc-lap .soc-caption')?.textContent === c && /From a file/.test(document.querySelector('.soc-lap-what').textContent), caption)
    const ms = [], budget = 100
    await page.goto(page.base)
    await page.waitForSelector('.soc-card')
    await step('on Home', async () => {
      ms.push(await answered([laps[0]], '#lapnote'))
      await shows('the first')
      await again('on Home')
      expect(!/MP4/.test(await text(page, '#msg') ?? ''), `the drop screen answered too: ${await text(page, '#msg')}`)
    })
    await step('on a social page', async () => {
      await hash(page, '#/tracks')
      await page.waitForSelector('.soc-tile')
      ms.push(await answered([laps[1]], '#lapnote'))
      await shows('the second')
      await again('on a social page')
    })
    await step('a recording with a lap file beside it', async () => {
      await hash(page, '#/')
      await page.waitForSelector('.soc-card')
      const ack = await answered([laps[0], ...gp()], 'body.acked #ack')
      expect(ack <= budget * throttle && !(await page.$('#lapnote')), `the recording was answered in ${ack.toFixed(0)} ms, or the lap file was`)
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await again('after a recording')
    })
    await step('over an open session, two at once', async () => {
      const n = await lapCount(page)
      for (const path of laps) { await hash(page, '#/me'); await page.waitForSelector('.soc-profile'); await page.evaluate(() => history.back()); await page.waitForSelector(LAPS, { state: 'visible' }) }
      ms.push(await answered(laps, '#lapnote'))
      await shows('the second')
      expect(/here already/.test(await text(page, '#lapnote')), await text(page, '#lapnote'))
      await page.click('#nav >> text=Analyse')
      await page.waitForSelector(LAPS, { state: 'visible' })
      expect(await lapCount(page) === n && !(await page.$('#lapnote')), 'the session behind it is gone, or the line is still there')
      expect((await stored(page)).keys.filter((k) => k.startsWith('post:f-')).length === 2, 'not two laps')
    })
    await step('neither', async () => {
      await page.goto(`${page.base}?none`)
      await page.waitForSelector('.soc-card')
      const path = join(tmp, 'notes.txt')
      writeFileSync(path, 'x')
      await drop(page, [path])
      await page.waitForFunction(() => /No \.MP4 file/.test(document.getElementById('msg').textContent))
      expect(!(await page.$('#lapnote')), 'a text is taken for a lap')
    })
    expect(ms.every((t) => t <= budget * throttle), `answered in ${ms.map((t) => t.toFixed(0))} ms, over ${budget * throttle}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `answered in ${ms.map((t) => t.toFixed(0)).join(', ')} ms on Home, on a page and over an open session, which stays; a recording beside a lap file is what opens; two files, two laps; 0 foreign requests`
  },

  // WEB-116. A lap file dropped before the navigation's chunk is there (a slow line, a quick hand): the drop screen says that it is being
  // opened, never that it is no .MP4, and the lap opens once the chunk has come. A recording dropped meanwhile is what opens.
  async 'lapfile-early'(p) {
    const path = join(tmp, `early-${Date.now()}.pacerlap`)
    await lapToSave(p, gp(), { caption: 'the early one' })
    await p.evaluate(() => { window.showSaveFilePicker = undefined })
    writeFileSync(path, await download(p))
    // No service worker: from the second page on it would answer for the chunk that is held back here.
    // And a new visitor each time: WebKit gives a page's second load the chunk out of its memory, unasked.
    let page, come
    const seen = [], msg = () => text(page, '#msg'), visitors = []
    try {
      const early = async (query) => {
        visitors.push(page = await newPage(undefined, { serviceWorkers: 'block' }))
        seen.push(foreign(page))
        const held = new Promise((ok) => (come = ok))
        await page.route(/assets\/nav-.*\.js/, async (r) => { await held; await r.continue().catch(() => {}) })
        await page.goto(page.base + query)
        await drop(page, [path])
        await page.waitForFunction(() => document.getElementById('msg').textContent)
        await page.waitForTimeout(300)
        expect(!(await page.$('#nav')) && /^Opening the lap/.test(await msg()), `before the navigation is there: ${await msg()}`)
      }
      await step('the lap', async () => {
        await early('')
        come()
        await page.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'the early one')
        expect(!(await msg()), `the drop screen still says ${await msg()}`)
      })
      await step('a recording after it', async () => {
        await early('?after')
        await drop(page, gp())
        await page.waitForSelector('body.acked #ack')
        await page.waitForSelector(LAPS, { timeout: 30000 })
        come()
        await page.waitForSelector('#nav')
        await page.waitForTimeout(300)
        expect(!(await page.$('#lapnote')) && await page.evaluate(() => location.hash) === '#/analyse', 'the lap file was opened over the recording')
      })
      expect(!seen.flat().length && !visitors.some((v) => v.errors.length), `requests beyond the origin: ${seen.flat().join(' ')}; errors: ${visitors.flatMap((v) => v.errors).join(' | ')}`)
      return `said to be opening, then opened with the navigation; a recording dropped after it is what opens; 0 foreign requests`
    } finally { for (const v of visitors) await v.context().close() }
  },

  // WEB-115. What a lap file must not say, looked for in its bytes: where, when and on what the lap was filmed. The recording has all of it,
  // and so, by a planted record, has what this browser keeps of the lap. Whatever is in the text is named in the format; the clip has a
  // picture and a sound, no other track, no tags, and the clock of its making, not the camera's.
  async 'lapfile-privacy'(page) {
    const out = foreign(page)
    const { id } = await lapToSave(page, marked(), { session: true, video: true, caption: 'nothing to see' })
    await page.evaluate((id) => new Promise((ok) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => {
        const t = o.result.transaction('social', 'readwrite'), s = t.objectStore('social'), spoil = (x) => Object.assign(x, { lat: [51.501], lon: [-0.1419], file: 'GX010042.MP4', recordedAt: '2026-06-01T10:00:00Z', camera: 'HERO11 Black' })
        for (const k of [`post:${id}`, `~trace:${id}`, `~tele:${id}`]) { const g = s.get(k); g.onsuccess = () => { const r = g.result; for (const x of [r.post, r.trace, r.post?.session, r.post?.session?.laps[0], r.post?.media.video, r.telemetry, r.telemetry?.g]) if (x) spoil(x); s.put(r) } }
        t.oncomplete = () => { o.result.close(); ok() }
      }
    }), id)
    await page.goto(`${page.base}?spoilt#/lap/${id}`)
    await page.waitForSelector('.soc-lap video')
    await page.evaluate(() => { window.showSaveFilePicker = undefined })
    const b = await download(page), { m, parts } = readPacerlap(b), raw = b.toString('latin1'), source = marked().map((f) => basename(f))
    for (const w of [...source, ...source.map((f) => f.replace(/\.\w+$/, '')), 'GX01', '.MP4', 'HERO', 'GoPro', 'gpmd', 'GPS5', 'GPS9', 'GPSU', 'DEVC', 'udta', '\u00a9xyz', '2026-06-01', '260601', '51.501', '0.1419', 'latitude', 'longitude', 'recorded', 'camera', tmp, id]) expect(!raw.toLowerCase().includes(w.toLowerCase()), `the file says "${w}"`)
    const names = new Set(), walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { names.add(k); walk(x) } }
    walk(m)
    const known = 'format lap parts author handle name avatarSeed track country lengthM outline lapTimeS sharedAt vehicleClass conditions caption visibility sectorsS trace t speed x y minSpeed maxSpeed telemetry g across along source session bestN laps n timeS off clip bytes width height durationS fps type'.split(' ')
    expect([...names].every((k) => known.includes(k)), `it names ${[...names].filter((k) => !known.includes(k))}`)
    const x = Buffer.from(JSON.stringify([m.lap.trace.x, m.lap.trace.y])), mid = (a) => (Math.min(...a) + Math.max(...a)) / 2
    expect(Math.abs(mid(m.lap.trace.x)) < 0.5 && Math.abs(mid(m.lap.trace.y)) < 0.5 && x.length, 'its line is not about its own middle')
    // the clip's boxes: two tracks at most, and every clock in them of today
    const kinds = [], clocks = []
    const boxes = (from, to) => { for (let p = from; p + 8 <= to;) { const z = parts.clip.readUInt32BE(p), t = parts.clip.toString('latin1', p + 4, p + 8); if (z < 8) break; if (['moov', 'trak', 'mdia'].includes(t)) boxes(p + 8, p + z); if (t === 'hdlr') kinds.push(parts.clip.toString('latin1', p + 16, p + 20)); if (['mvhd', 'tkhd', 'mdhd'].includes(t)) for (const o of [0, 1]) clocks.push(parts.clip[p + 8] ? Number(parts.clip.readBigUInt64BE(p + 12 + 8 * o)) : parts.clip.readUInt32BE(p + 12 + 4 * o)); p += z } }
    boxes(0, parts.clip.length)
    const now = Date.now() / 1000 + 2082844800
    expect(kinds.sort().join() === 'soun,vide' && clocks.length >= 6 && clocks.every((c) => c === 0 || Math.abs(c - now) < 3600), `the clip has ${kinds}, its clocks ${clocks} against ${now}`)
    expect(Math.abs(m.lap.sharedAt - Date.now()) < 36e5, 'its date is not that of the share')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${b.length} bytes: no place, date of the recording, file or camera name, though what is kept was made to have them; ${names.size} names, all in the format; the clip a picture and a sound, its clocks of its making; 0 foreign requests`
  },

  // WEB-118. Watch: one lap to a screen. From Home, by its own list and at the lap pressed; to the next by key, button, wheel
  // and finger, one at a time; what is drawn over a lap without a video is that lap's telemetry by its clock and the gap to
  // the record of its class; Back finds Home as it was, and Watch as it was after a look at a lap.
  async 'watch-feed'() {
    const page = await newPage(site.url, { viewport: { width: 1280, height: 800 } }), out = foreign(page)
    try {
      await page.addInitScript(WATCHED)
      await page.goto(page.base)
      const order = await everyCard(page, (c) => c.querySelector('.soc-watch').hash.slice('#/watch/'.length)), at = 9
      const now = () => page.evaluate(() => { const l = document.querySelector('.w-lap:not([inert])'); return l && [l.dataset.id, +l.ariaPosInSet, Math.round(l.getBoundingClientRect().top)] })
      /** At rest on the lap `j` of the list: filling the screen, its address in the bar, no other in the page but its neighbours. */
      const on = (j, what) => step(what, async () => {
        await page.waitForFunction((id) => { const l = document.querySelector('.w-lap:not([inert])'); return l?.dataset.id === id && Math.abs(l.getBoundingClientRect().top) < 1 && location.hash === `#/watch/${id}` }, order[j], { timeout: 15000 })
          .catch(async () => { throw new Error(`lap ${j} (${order[j]}) is not the one: ${await now()}, ${await page.evaluate(() => location.hash)}`) })
        const laps = await page.$$eval('.w-lap[data-id]', (l) => l.map((x) => x.dataset.id))
        expect((await now())[1] === j + 1 && laps.length <= 3 && laps.every((id) => Math.abs(order.indexOf(id) - j) <= 1), `place ${await now()}, in the page: ${laps}`)
      })
      await toCard(page, await page.evaluate((id) => document.querySelector(`.soc-watch[href="#/watch/${id}"]`)?.closest('.soc-card').querySelector('.soc-thumb').hash ?? `#/lap/${id}`, order[at])).catch(() => toCard(page, `#/session/${order[at]}`))
      await page.waitForTimeout(400)
      const sight = await page.evaluate(inSight)
      await page.click(`.soc-watch[href="#/watch/${order[at]}"]`)
      await on(at, 'from a card')
      expect(await page.evaluate(() => { const b = document.querySelector('.w').getBoundingClientRect(); return b.width === innerWidth && b.height === innerHeight && document.getElementById('nav').inert }), 'it does not fill the window, or the bar under it takes the focus')
      let j = at
      for (const [what, go, d] of [['the arrow down', () => page.keyboard.press('ArrowDown'), 1], ['Page Down', () => page.keyboard.press('PageDown'), 1], ['the arrow up', () => page.keyboard.press('ArrowUp'), -1],
        ['the button', () => page.click('.w-bar >> [aria-label="Next lap"]'), 1], ['the arrow down again, the button having the focus', () => page.keyboard.press('ArrowDown'), 1], ['the button back', () => page.click('.w-bar >> [aria-label="Previous lap"]'), -1],
        ['a turn of the wheel', async () => { await page.mouse.move(640, 300); await page.mouse.wheel(0, 120) }, 1]]) { await go(); await on(j += d, what) }
      // A trackpad's glide, 0.7 s of it, is one swipe.
      await page.waitForTimeout(300)
      await page.evaluate(async () => { const el = document.querySelector('.w-laps'); for (let d = 60; d > 1; d *= 0.93) { el.dispatchEvent(new WheelEvent('wheel', { deltaY: d, bubbles: true, cancelable: true })); await new Promise((ok) => setTimeout(ok, 16)) } })
      await on(++j, 'a glide of a trackpad')
      // Not on Linux: Chrome there hands DevTools' touches to the page and makes no scroll of them (WEB-116.2).
      const cdp = browserName === 'chrome' && process.platform !== 'linux' ? await page.context().newCDPSession(page) : null
      if (cdp) for (const d of [1, -1]) {
        await cdp.send('Input.synthesizeScrollGesture', { x: 640, y: 400, yDistance: -d * 420, speed: 2400, gestureSourceType: 'touch', preventFling: false })
        await on(j += d, `a finger ${d > 0 ? 'up' : 'down'}`)
      }

      // Every lap of it, on its clock: the drawn figures against the lap as the api has it.
      await step('the figures', async () => {
        while (await page.$('.w-lap:not([inert]) video, .w-lap:not([inert]) .soc-badge') || !(await page.evaluate(() => /[+−]\d/.test(window.__hud())))) { await page.keyboard.press('ArrowDown'); await on(++j, 'on'); await page.waitForTimeout(400); expect(j < at + 30, 'no lap without a video behind a record') }
        const a = await page.evaluate(() => [performance.now(), window.__hud()]); await page.waitForTimeout(1500)
        const b = await page.evaluate(() => [performance.now(), window.__hud()]), ran = CLOCK(b[1]) - CLOCK(a[1])
        expect(Math.abs(ran - (b[0] - a[0])) < 120 * throttle, `the clock ran ${ran} ms in ${b[0] - a[0]} ms: ${a[1]} → ${b[1]}`)
        await page.keyboard.press(' ')
        await page.waitForSelector('.w-bar [aria-label=Play]')
        await page.waitForTimeout(100)
        const still = await page.evaluate(() => window.__hud()); await page.waitForTimeout(300)
        expect(await page.evaluate(() => window.__hud()) === still, 'Space does not stop it')
        const put = async (v) => { await page.$eval('.w-bar input', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, v); return page.evaluate(() => [window.__hud(), document.querySelector('.w-bar input').ariaValueText ?? document.querySelector('.w-bar input').getAttribute('aria-valuetext')]) }
        const [end, said] = await put(1000), time = secs(await text(page, '.w-lap:not([inert]) .soc-time'))
        const id = order[j]
        await page.keyboard.press('Escape')
        await page.waitForSelector('.soc-list[role=feed]')
        await toCard(page, `#/lap/${id}`).catch(() => toCard(page, `#/session/${id}`))
        const card = await page.evaluate((id) => document.querySelector(`.soc-watch[href="#/watch/${id}"]`).closest('.soc-card').querySelector('.soc-gap')?.textContent ?? '', id)
        expect(CLOCK(end) === time && end.includes(card.split(' ')[0]) && said.includes(card.split(' ')[0]), `at the finish it says ${end} (${said}); the lap ${time}, the card ${card}`)
        await page.evaluate(() => scrollTo(0, 0))
      })

      // In again, on, a look at a lap, and all the way back.
      await toCard(page, `#/lap/${order[at]}`).catch(() => toCard(page, `#/session/${order[at]}`))
      await page.waitForTimeout(400)
      const again = await page.evaluate(inSight)
      await page.click(`.soc-watch[href="#/watch/${order[at]}"]`)
      await on(at, 'in again')
      await page.keyboard.press('ArrowDown'); await on(at + 1, 'on')
      const like = '.w-lap:not([inert]) .soc-like', was = await page.getAttribute(like, 'aria-pressed')
      await page.click(like)
      await page.waitForFunction(([s, w]) => document.querySelector(s)?.getAttribute('aria-pressed') !== w, [like, was])
      await page.click('.w-lap:not([inert]) >> text=Open the lap')
      await page.waitForSelector('.soc-lap .soc-table')
      expect(await page.evaluate(() => !document.getElementById('nav').inert && location.hash) === `#/lap/${order[at + 1]}`, 'the lap opened is another, or the bar stays shut')
      await page.goBack(); await on(at + 1, 'Back from the lap')
      expect(await page.getAttribute(like, 'aria-pressed') !== was, 'the like is gone')
      await page.goBack()
      await page.waitForSelector('.soc-list[role=feed]')
      await page.waitForTimeout(300)
      expect(await page.evaluate(inSight) === again, `Home was ${again}, is ${await page.evaluate(inSight)}`)
      expect(await page.evaluate((id) => document.activeElement.closest('.soc-slot')?.dataset.id === id, order[at]), 'the focus is not on the card that was left')
      expect(await page.evaluate((id) => document.querySelector(`.soc-slot[data-id="${id}"] .soc-like`)?.getAttribute('aria-pressed'), order[at + 1]) !== was, "the card does not have the like")

      // By its own address, and to the end of a short list.
      await page.goto(`${page.base}?x#/watch/${order[20]}`)
      await page.waitForFunction((id) => document.querySelector('.w-lap:not([inert])')?.dataset.id === id, order[20])
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((id) => location.hash === `#/watch/${id}`, order[0])
      await page.keyboard.press('Escape')
      await page.waitForSelector('.soc-list[role=feed]')
      await page.goto(`${page.base}?x&social-scale=2#/watch`)
      for (let i = 0; i < 2; i++) { await page.waitForSelector(`.w-lap:not([inert])[aria-posinset="${i + 1}"]`); await page.keyboard.press('ArrowDown') }
      await page.waitForSelector('.w-end:not([inert]) >> text=That was every lap here')
      await page.goto(`${page.base}?x&social-scale=0#/watch`)
      await page.waitForSelector('.w-end:not([inert]) >> text=No laps here yet')
      await page.goto(`${page.base}?x#/watch/nope`)
      await page.waitForSelector(".w-top >> text=That lap isn't here")
      await page.waitForSelector('.w-lap:not([inert])[data-id]')
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `${order.length} laps in Home's order; key, button, wheel, a trackpad's glide${cdp ? ' and a finger' : ''} each go one lap${cdp ? '' : ' (a finger: not tried here)'}; the clock keeps time, the gap at the finish is the card's; Back finds the lap, then the same cards; 0 foreign requests${sight === again ? '' : ''}`
    } finally { await page.context().close() }
  },

  // WEB-118. The videos of Watch. The frame on the screen says its own number: the clock drawn over it is that frame's, at
  // rest and playing. From the press (or the finger's lift) to the next lap's first frame: under 300 ms. And the <video>s:
  // never more than three, and each let go of once its lap is out of sight, none left when the page is.
  async 'watch-video'() {
    const page = await newPage(site.url, { viewport: { width: 1280, height: 800 } }), out = foreign(page)
    try {
      await page.addInitScript(WATCHED)
      await page.goto(`${page.base}#/?video=1`)
      await page.waitForSelector('.soc-card canvas')
      await page.click('text="Watch"')
      const N = 5, up = (j) => page.waitForFunction((j) => { const v = document.querySelector(`.w-lap:not([inert])[aria-posinset="${j}"] video`); return v && !v.paused && v.currentTime > 0.1 && !v.closest('.map') }, j, { timeout: 90000 })   // on the screen: not still under the map (WEB-139)
      for (let j = 1; j <= N; j++) { await step(`the film of lap ${j}`, () => up(j)); if (j < N) { await page.keyboard.press('ArrowDown') } }
      const right = ([k, ms]) => Math.abs(k - (ms * 30) / 1000) <= 1.02 && k <= (ms * 30) / 1000 + 0.04
      await step('playing', async () => {
        const all = await page.evaluate(() => new Promise((ok) => {
          const v = document.querySelector('.w-lap:not([inert]) video'), got = []
          // Read once every callback of the frame has run, against the last frame told of by then: however slow the page, the two are the same frame.
          let last = 0
          const next = (_, m) => {
            last = m.mediaTime * 30
            v.requestVideoFrameCallback(next)
            setTimeout(() => { got.push([last, window.__clock(), window.__frame(), v.getVideoPlaybackQuality().droppedVideoFrames]); if (got.length === 60) ok(got) })
          }
          v.requestVideoFrameCallback(next)
        }))
        // Until the first frame played, the clock stands where the film was sought to: inside the frame shown, not at its start.
        const apart = all.findIndex(([k, ms]) => Math.abs(ms * 0.03 - k) > 0.04 && !(ms === all[0][1] && ms * 0.03 > k && ms * 0.03 < k + 1))
        expect(apart < 0, `look ${apart} of 60: the browser says frame ${all[apart]?.[0]}, the clock over it ${all[apart]?.[1]} ms (at first ${all[0]})`)
        // The picture itself: on that frame, or already on the next.
        const ahead = Math.max(...all.map(([k, , px]) => Math.abs(px - k)))
        expect(ahead <= 1.1 * throttle, `the picture is ${ahead} frames from what the browser says`)
        page.dropped = all.at(-1)[3] - all[0][3]
      })
      await step('at rest', async () => {
        await page.keyboard.press(' ')
        await page.waitForFunction(() => document.querySelector('.w-lap:not([inert]) video').paused)
        for (const u of [130, 480, 865]) {
          await page.$eval('.w-bar input', (e, u) => { e.value = u; e.dispatchEvent(new Event('input', { bubbles: true })) }, u)
          await page.waitForFunction(() => { const v = document.querySelector('.w-lap:not([inert]) video'); return v.paused && !v.seeking && v.readyState >= 2 })
          await page.waitForTimeout(150)
          const got = await page.evaluate(() => [window.__frame(), window.__clock()])
          expect(right(got), `at ${u / 10}%: frame ${got[0]} under ${got[1]} ms`)
        }
      })
      const swipe = async (d) => {
        await page.waitForFunction((d) => { const l = document.querySelector('.w-lap:not([inert])'), v = document.querySelector(`.w-lap[aria-posinset="${+l.ariaPosInSet + d}"] video`); return v?.readyState >= 2 }, d, { timeout: 60000 })
        await page.waitForTimeout(500)
        return page.evaluate((d) => new Promise((ok, no) => {
          setTimeout(() => no(new Error(`no first frame in 20 s: ${window.__lapsNow()}`)), 20000)
          const l = document.querySelector('.w-lap:not([inert])'), v = document.querySelector(`.w-lap[aria-posinset="${+l.ariaPosInSet + d}"] video`), t0 = performance.now()
          let film = 0, full = 0
          const done = () => film && full && ok([film, full])
          v.requestVideoFrameCallback(() => { film = performance.now() - t0; done() })
          const look = () => { if (Math.abs(v.closest('.w-lap').getBoundingClientRect().top) < 1) { full = performance.now() - t0; done() } else requestAnimationFrame(look) }
          document.querySelector('.w').dispatchEvent(new KeyboardEvent('keydown', { key: d > 0 ? 'ArrowDown' : 'ArrowUp', bubbles: true, cancelable: true }))
          look()
        }), d)
      }
      const ms = []
      for (const d of [-1, -1, -1, -1, 1, 1, 1, 1]) { const x = await step(`swipe ${ms.length + 1}`, async () => {
        // Turned round, the lap behind has let go of its film: the first of each way starts it anew.
        await page.waitForTimeout(600)
        const ready = await page.evaluate((d) => { const l = document.querySelector('.w-lap:not([inert])'); return !!document.querySelector(`.w-lap[aria-posinset="${+l.ariaPosInSet + d}"] video`) }, d)
        if (ready) return swipe(d)
        return page.evaluate((d) => new Promise((ok, no) => {
          setTimeout(() => no(new Error(`no first frame in 20 s: ${window.__lapsNow()}`)), 20000)
          const l = document.querySelector('.w-lap:not([inert])'), n = +l.ariaPosInSet + d, t0 = performance.now()
          document.querySelector('.w').dispatchEvent(new KeyboardEvent('keydown', { key: d > 0 ? 'ArrowDown' : 'ArrowUp', bubbles: true, cancelable: true }))
          const look = () => { const v = document.querySelector(`.w-lap[aria-posinset="${n}"] video`); v ? v.requestVideoFrameCallback(() => ok([performance.now() - t0, 0])) : requestAnimationFrame(look) }
          look()
        }), d)
      }); ms.push(x) }
      const film = ms.map((x) => Math.round(x[0])), full = ms.map((x) => Math.round(x[1])).filter(Boolean), limit = throttle > 1 ? 600 : 300
      expect(film.every((x) => x > 0 && x < limit), `from the press to the first frame: ${film} ms`)
      const seen = await page.evaluate(() => window.__films())
      expect(seen.most <= 3 && seen.made >= N + 2, `${seen.most} videos at once, ${seen.made} made`)
      await step('a run through them', async () => { for (const k of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown']) { await page.keyboard.press(k); await page.waitForTimeout(90) } })
      await page.waitForTimeout(700)
      const rest = await page.evaluate(() => window.__films())
      expect(rest.most <= 3 && rest.alive <= 2 && rest.playing === 1, `at rest ${JSON.stringify(rest)}`)
      await step('hidden', async () => {
        const hide = (on) => page.evaluate((on) => { Object.defineProperty(document, 'hidden', { value: on, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) }, on)
        await hide(true); await page.waitForFunction(() => window.__films().playing === 0)
        await hide(false); await page.waitForFunction(() => window.__films().playing === 1)
      })
      expect(await page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.muted)), 'it has sound before it was asked for')
      await page.keyboard.press('m')
      await page.waitForFunction(() => !document.querySelector('.w-lap:not([inert]) video').muted && [...document.querySelectorAll('.w-lap[inert] video')].every((v) => v.muted))
      await page.keyboard.press('Escape')
      await page.waitForSelector('.soc-list[role=feed]')
      await page.waitForFunction(() => window.__films(true).alive === 0, null, { timeout: 5000 }).catch(async () => { throw new Error(`left behind: ${JSON.stringify(await page.evaluate(() => window.__films(true)))}`) })
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `press → first frame ${film.join(', ')} ms, the lap in place after ${Math.max(...full)} ms at most; clock and frame agree in 60 frames playing (${page.dropped} dropped) and at 3 places at rest; at most ${rest.most} videos, ${rest.alive} at rest, 0 of ${seen.made} left behind; 0 foreign requests`
    } finally { await page.context().close() }
  },

  // WEB-139. A film that is ready only after its lap has been driven on the map for a while (GitHub's runner took 8.6 s to draw one):
  // the film's first frame came up under the clock of the map's lap. Whatever film is on the screen, at every frame the browser
  // tells of the clock is that frame's: as it comes, playing and at rest, and round its end.
  async 'watch-film-late'() {
    const out = [], errors = []
    let page
    /** A browser that has no film yet, on a lap driven for two seconds. */
    const driven = async () => {
      page = await newPage(site.url, { viewport: { width: 1280, height: 800 } })
      out.push(foreign(page))
      errors.push(page.errors)
      await page.addInitScript(WATCHED)
      await page.addInitScript(() => {
        // The sample's film is done when `__go` says so.
        const held = [], message = Object.getOwnPropertyDescriptor(Worker.prototype, 'onmessage')
        let going = false
        window.__go = () => { going = true; for (const f of held.splice(0)) f() }
        window.__held = () => held.length
        Object.defineProperty(Worker.prototype, 'onmessage', { ...message, set(f) { message.set.call(this, (e) => (e.data?.type === 'done' && !going ? held.push(() => f(e)) : f(e))) } })
        // Every frame of a film in sight, once all that listens to it has run.
        window.__looks = []
        const watch = (v) => {
          // A page that is busy as a film is ready, and as it seeks: the browser shows, and tells of, the film's first frame before the seek is over.
          for (const e of ['loadedmetadata', 'seeking']) v.addEventListener(e, () => { const t = performance.now(); while (!window.__round && performance.now() - t < 120); })
          // Round its end the browser seeks by itself, and may tell of the first frame before it says that seek is over: here, always.
          const seeking = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'seeking').get
          let late = false
          v.addEventListener('seeking', () => { late = !!window.__round })
          Object.defineProperty(v, 'seeking', { get() { return late || seeking.call(v) } })
          const next = (_, m) => { v.requestVideoFrameCallback(next); setTimeout(() => {
            late = false
            const lap = v.closest('.w-lap:not([inert])'), r = lap?.querySelector('.w-pic').getBoundingClientRect()
            if (r) window.__looks.push([document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 3).find((e) => /^(VIDEO|CANVAS|IMG)$/.test(e.tagName))?.tagName, m.mediaTime * 30, window.__clock(), v.paused])
          }) }
          v.requestVideoFrameCallback(next)
        }
        for (const name of ['createElement', 'createElementNS']) { const was = Document.prototype[name]; Document.prototype[name] = function (...a) { const e = was.apply(this, a); if (e.tagName === 'VIDEO') watch(e); return e } }
      })
      await page.goto(`${page.base}?x#/?video=1`)
      await page.waitForSelector('.soc-card canvas')
      await page.click('text="Watch"')
      await page.waitForFunction(() => window.__held() > 0 && window.__clock() > 2000, null, { timeout: 30000 })
      expect(!(await page.$('.w-lap:not([inert]) video')), 'the film is there already')
    }
    try {
      const agree = async (what, n) => {
        await page.waitForFunction((n) => window.__looks.filter((l) => l[0] === 'VIDEO').length >= n, n, { timeout: 20000 }).catch(async () => { throw new Error(`${what}: the film did not come: ${JSON.stringify(await page.evaluate(() => [window.__looks.slice(-5), window.__lapsNow()]))}`) })
        const all = (await page.evaluate(() => window.__looks.splice(0))).filter((l) => l[0] === 'VIDEO')
        const apart = all.findIndex(([, k, ms]) => Math.abs(k - ms * 0.03) > 1.02)
        expect(apart < 0, `${what}: look ${apart} of ${all.length}: frame ${all[apart]?.[1].toFixed(2)} on the screen, the clock over it ${all[apart]?.[2]} ms`)
        return all
      }
      let from
      await step('as it comes, playing', async () => {
        await driven()
        const was = await page.evaluate(() => { const c = window.__clock(); window.__go(); return c })
        const all = await agree('playing', 30)
        from = all[0][2]
        expect(from > was - 100, `the lap was at ${was} ms, its film starts at ${from}`)
      })
      await step('round its end', async () => {
        await page.$eval('.w-bar input', (e) => { e.value = 985; e.dispatchEvent(new Event('input', { bubbles: true })) })
        await page.waitForFunction(() => { const v = document.querySelector('.w-lap:not([inert]) video'); return !v.seeking && v.currentTime > v.duration * 0.97 })
        await page.waitForTimeout(200)
        await page.evaluate(() => { window.__looks.length = 0; window.__round = true })
        await page.waitForFunction(() => window.__looks.some((l, i, a) => i && l[1] < a[i - 1][1]), null, { timeout: 20000 })
        await agree('round the end', 10)
      })
      await step('as it comes, at rest', async () => {
        await page.context().close()
        await driven()
        await page.keyboard.press(' ')
        await page.waitForSelector('.w-bar [aria-label=Play]')
        const was = await page.evaluate(() => { const c = window.__clock(); window.__go(); return c })
        await page.waitForSelector('.w-lap:not([inert]) .w-pic:not(.map) video')
        await page.waitForFunction(() => { const v = document.querySelector('.w-lap:not([inert]) video'); return v.paused && !v.seeking && v.readyState >= 2 })
        await page.waitForTimeout(150)
        const [k, ms] = await page.evaluate(() => [window.__frame(), window.__clock()])
        expect(Math.abs(ms - was) < 40 && Math.abs(k - ms * 0.03) <= 1.02, `the lap stood at ${was} ms; its film shows frame ${k} under ${ms} ms`)
      })
      expect(!errors.flat().length, errors.flat().join(' | '))
      expect(!out.flat().length, `requests beyond the origin: ${out.flat().join(' ')}`)
      return `a film ready after its lap was driven for 2 s: on from ${from} ms, clock and frame agree at every frame; so round its end, and at rest; 0 foreign requests`
    } finally { await page.context().close() }
  },

  // WEB-141. The clock beside a picture is that picture's at every frame, also while a seek is on its way: moved by hand on the
  // chart, the map and the bar, with one film, two side by side and in Watch, and as a lap in Watch comes back before its film
  // was let go. Here every seek takes 250 ms to begin, as on a slow decoder. The cursor does not wait for it: it is there in the very next frame.
  async 'clock-on-picture'(page) {
    const out = foreign(page)
    await page.addInitScript(WATCHED)
    await page.addInitScript(() => {
      const M = HTMLMediaElement.prototype, time = Object.getOwnPropertyDescriptor(M, 'currentTime'), seeking = Object.getOwnPropertyDescriptor(M, 'seeking').get, held = new WeakSet()
      Object.defineProperty(M, 'currentTime', { ...time, set(t) { if (!window.__slow) return time.set.call(this, t); held.add(this); setTimeout(() => { held.delete(this); time.set.call(this, t) }, 250) } })
      Object.defineProperty(M, 'seeking', { get() { return held.has(this) || seeking.call(this) } })
      const c = new OffscreenCanvas(320, 6), g = c.getContext('2d', { willReadFrequently: true })
      const frame = (v) => { g.drawImage(v, 0, v.videoHeight - 11, v.videoWidth, 8, 0, 0, 320, 6); const px = g.getImageData(0, 3, 320, 1).data; return Array.from({ length: 16 }, (_, k) => (px[4 * (20 * k + 10)] > 128 ? 1 << k : 0)).reduce((a, b) => a + b, 0) }
      const ms = (t) => { const m = /(\d):(\d\d\.\d{3})/.exec(t); return 60000 * m[1] + 1000 * m[2] }
      /** [the frame on the screen, the clock beside it] of each picture in sight. */
      const pictures = () => {
        const w = document.querySelector('.w-lap:not([inert])')
        if (w) return w.querySelector('.w-pic:not(.map) video') ? [[window.__frame(), window.__clock()]] : []
        const p = [...document.querySelectorAll('.soc-pane')]
        return p.length ? p.map((x) => [frame(x.querySelector('video')), ms(x.querySelector('.now').textContent)]) : [[frame(document.querySelector('.soc-video video')), ms(document.querySelector('.soc-controls .tnum').textContent)]]
      }
      /** Does `act`, and looks at every frame painted until `ms` have passed: [cursor, pictures]; the first look is from before. */
      window.__looks = (act, cursor, ms) => new Promise((ok) => {
        const at = () => (cursor === 'bar' ? document.querySelector('.w-bar input').value : document.querySelector('.soc-chart').ariaValueNow), all = [[at(), pictures()]], t0 = performance.now()
        const look = () => requestAnimationFrame(() => setTimeout(() => { all.push([at(), pictures()]); performance.now() - t0 < ms ? look() : ok(all) }))
        act()
        look()
      })
      Element.prototype.setPointerCapture = () => {}   // a pointer of the case's own making: Firefox throws, as there is none
      window.__at = (sel, type, x, y) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(); e.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: r.x + x * r.width, clientY: r.y + y * r.height })) }
      window.__put = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }
    })
    let looks = 0, waited = 0
    /** A browser may tell of a frame a refresh after it shows it: a clock is wrong if it is over a frame that was there a look before too. (A film that
     *  plays has a new one at every other look, and the clock is then a frame behind at most.) */
    const judge = (all, what, { moves = true, still = true } = {}) => {
      const off = ([k, ms]) => { const x = ms * 0.03; return x < k ? k - x : Math.max(0, x - k - 1) }
      const bad = all.findIndex((l, n) => l[1].some((p, i) => off(p) > 1.05 && (!n || all[n - 1][1][i]?.[0] === p[0])))
      expect(bad < 0, `${what}: look ${bad} of ${all.length}: ${all[bad]?.[1].map(([k, ms]) => `frame ${k} under ${ms} ms (${(ms * 0.03).toFixed(1)})`).join(' and ')}`)
      if (still) expect(all.at(-1)[1].every((p) => off(p) < 0.05), `${what}: at rest ${JSON.stringify(all.at(-1)[1])}`)
      if (moves) {
        expect(all[1][0] !== all[0][0], `${what}: the cursor is still at ${all[1][0]} a frame later`)
        const n = all.findIndex((l) => l[1].some((p, i) => p[0] !== all[0][1][i][0]))
        expect(n > 2 && all.at(-1)[1].every((p, i) => Math.abs(p[0] - all[0][1][i][0]) > 10), `${what}: the picture did not take its time (look ${n}): ${JSON.stringify([all[0], all.at(-1)])}`)
        waited += n
      }
      looks += all.length
    }
    const go = async (what, act, cursor = 'chart', o) => step(what, async () => judge(await page.evaluate(`window.__looks(() => { ${act} }, '${cursor}', ${900 * Math.min(2, throttle)})`), what, o))
    const settled = (n, sel) => page.waitForFunction(([n, sel]) => { const v = [...document.querySelectorAll(sel)]; return v.length === n && v.every((x) => x.readyState >= 2 && !x.seeking) }, [n, sel], { timeout: 60000 })
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const lap = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (a) => a[1].hash)
    await hash(page, lap)
    await step('one film', () => settled(1, '.soc-lap video'))
    await page.waitForTimeout(300)
    await page.evaluate(() => { window.__slow = true })
    await go('the chart, by the pointer', "window.__at('.soc-chart', 'pointermove', 0.4, 0.5)")
    await go('the chart, by a key', "document.querySelector('.soc-chart').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true }))")
    await go('the map', "window.__at('.soc-map-hit', 'pointermove', 0.2, 0.75); window.__at('.soc-map-hit', 'pointerdown', 0.2, 0.75)")
    // A drag: the cursor is with the finger throughout, the clock with whatever picture has come.
    await go('a drag', "for (let i = 0; i < 30; i++) setTimeout(() => window.__at('.soc-chart', 'pointermove', 0.1 + 0.025 * i, 0.5), 16 * i)")
    await page.evaluate(() => { window.__slow = false })
    await page.click('.soc-pair-on')
    await step('two films', () => settled(2, '.soc-pane video'))
    await page.waitForTimeout(300)
    await page.evaluate(() => { window.__slow = true })
    await go('the bar under two', "window.__put('.soc-scrub', 250)")   // 2 ms before the end of a frame of the second: Chrome shows the next one, now and then
    await go('the chart beside two', "window.__at('.soc-chart', 'pointermove', 0.8, 0.5)")
    await page.evaluate(() => { window.__slow = false })
    // One film again: it is new, at its first frame, and the cursor is where it was.
    await page.click('.soc-pair-off')
    await step('one film again', async () => {
      await settled(1, '.soc-lap video')
      await page.waitForTimeout(500)
      judge(await page.evaluate(() => window.__looks(() => {}, 'chart', 100)), 'one film again', { moves: false })
    })

    await page.goto(`${page.base}?w#/watch/${lap.slice(6)}`)
    const plays = (s) => page.waitForFunction((s) => { const v = document.querySelector('.w-lap:not([inert]) .w-pic:not(.map) video'); return v && !v.paused && !v.seeking && v.currentTime > s }, s, { timeout: 60000 })
    await step('Watch', () => plays(1.5))
    await page.evaluate(() => { window.__slow = true })
    // Away and back within the glide: it starts at its line again, and until it does its clock is the old frame's.
    await go('back before it was let go', "const press = (key) => document.querySelector('.w').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); press('ArrowDown'); setTimeout(() => press('ArrowUp'), 60)", 'bar', { moves: false, still: false })
    expect(await page.evaluate(() => document.querySelector('.w-lap:not([inert]) video').currentTime < 1.4 * 1.5), 'the lap did not start again')
    await plays(0.3)
    await go('Watch, playing', "window.__put('.w-bar input', 600)", 'bar', { moves: false, still: false })
    await page.keyboard.press(' ')
    await page.waitForFunction(() => document.querySelector('.w-lap:not([inert]) video').paused)
    await page.waitForTimeout(300)
    await go('Watch, at rest', "window.__put('.w-bar input', 200)", 'bar')
    expect(!page.errors.length, page.errors.join(' | '))
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `each seek held for 250 ms: in ${looks} frames looked at, every clock its own picture's, ${waited} of them with the cursor there already; 0 foreign requests`
  },

  // WEB-118. Whom the reader does not see is not in Watch: muted from Home's laps, muted or blocked from Watch itself, and a
  // lap that is gone. Nothing plays by itself with reduced motion. Comments beside the lap, a place of it named; following.
  // And it fits, upright and lying down.
  // WEB-125, met on a real recording's walk (the fix is WEB-132's, found there too): Watch closed while a swipe is on its way. The scroll of its last moment is told
  // after the page has gone, and what listened asked the list that is no longer there where it stood.
  async 'watch-closed-gliding'(page) {
    const out = foreign(page)
    await page.goto(page.base)
    await page.waitForSelector('.soc-card canvas')
    let cut = 0
    for (let i = 0; i < 4; i++) await step(`round ${i + 1}`, async () => {
      await page.click('text="Watch"')
      await page.waitForSelector('.w-lap:not([inert])[aria-posinset="1"]')
      await page.waitForFunction(() => document.querySelectorAll('.w-lap').length > 1)
      cut += await page.evaluate(() => new Promise((ok) => {
        const w = document.querySelector('.w'), laps = document.querySelector('.w-laps'), press = (key) => w.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        press('ArrowDown')
        // Closed once the glide has moved and before it is there.
        const look = () => { if (laps.scrollTop > 0) { const far = laps.scrollTop < innerHeight * 0.95; press('Escape'); ok(far ? 1 : 0) } else requestAnimationFrame(look) }
        look()
      }))
      await page.waitForSelector('.soc-list[role=feed]')
      await page.waitForTimeout(300)
      expect(!page.errors.length, page.errors.join(' | '))
    })
    expect(cut, 'no glide was cut short, so nothing was tried')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `closed ${cut} times of 4 in the middle of a glide: Home is back, no error; 0 foreign requests`
  },
  async 'watch-reader'() {
    const page = await newPage(site.url, { viewport: { width: 1280, height: 800 } }), out = foreign(page)
    try {
      await page.addInitScript(WATCHED)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(page.base)
      await page.waitForSelector('.soc-card canvas')
      await page.click('text="Watch"')
      const who = () => page.evaluate(() => document.querySelector('.w-lap:not([inert]) .soc-who')?.hash)
      const rested = () => page.waitForSelector('.w-lap:not([inert]) .w-who button:not(.none)')
      await rested()
      await page.waitForTimeout(600)
      expect(await page.evaluate(() => window.__clock()) === 0 && await page.isVisible('.w-bar [aria-label=Play]'), 'it plays, though less motion was asked for')
      await page.keyboard.press(' ')
      await page.waitForFunction(() => window.__clock() > 300)
      await page.keyboard.press('ArrowDown')
      await page.waitForSelector('.w-lap:not([inert])[aria-posinset="2"]')
      expect(await page.evaluate(() => Math.abs(document.querySelector('.w-lap:not([inert])').getBoundingClientRect().top)) < 1, 'it glides, though less motion was asked for')
      await page.waitForTimeout(500)
      expect(await page.evaluate(() => window.__clock()) === 0, 'the next one plays by itself')

      await step('following', async () => {
        await rested()
        await page.click('.w-lap:not([inert]) .w-who button')
        await page.waitForSelector('.w-lap:not([inert]) .w-who button[aria-pressed=true]')
      })
      await step('a comment on a place', async () => {
        await page.$eval('.w-bar input', (e) => { e.value = 400; e.dispatchEvent(new Event('input', { bubbles: true })) })
        const at = await page.evaluate(() => window.__clock())
        const had = +(await text(page, '.w-lap:not([inert]) .w-say'))
        await page.click('.w-lap:not([inert]) .w-say')
        await page.click('.w-side >> text=Comment on this place')
        await page.keyboard.type('Late on the brakes  m')
        await page.keyboard.press('Enter')
        await page.waitForSelector('.w-side li:has-text("Late on the brakes")')
        expect(await page.evaluate(() => window.__clock()) === at && await page.isVisible('.w-bar [aria-label=Play]') && await page.isVisible('.w-bar [aria-label=Sound][aria-pressed=false]'), 'what is typed drives the player')
        await page.$eval('.w-bar input', (e) => { e.value = 0; e.dispatchEvent(new Event('input', { bubbles: true })) })
        await page.click('.w-side li:has-text("Late on the brakes") .soc-pin')
        expect(Math.abs(await page.evaluate(() => window.__clock()) - at) < 5, 'its place leads elsewhere')
        for (const [w, h] of [[360, 640], [768, 900], [1280, 800]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80); await fits(page, `the comments at ${w}`) }
        await page.keyboard.press('Escape')
        await page.waitForSelector('.w-side', { state: 'detached' })
        expect(+(await text(page, '.w-lap:not([inert]) .w-say')) === had + 1, 'the count is not one more')
      })
      await step('it fits', async () => {
        for (const [w, h] of [[360, 640], [390, 844], [768, 900], [740, 360], [1280, 800]]) {
          await page.setViewportSize({ width: w, height: h })
          await page.waitForTimeout(100)
          await fits(page, `#/watch at ${w}×${h}`)
          for (const f of ['', WIDE]) {
            const over = await page.evaluate((f) => {
              const s = document.documentElement.style
              f ? s.setProperty('--font', f) : s.removeProperty('--font')
              const lap = document.querySelector('.w-lap:not([inert])'), L = lap.getBoundingClientRect(), box = (q) => lap.querySelector(q).getBoundingClientRect(), a = box('.w-facts'), b = box('.w-hud'), p = box('.w-pic')
              const out = Math.abs(L.top) > 1 ? `the lap is at ${L.top}` : a.bottom > L.bottom + 1 || a.top < 0 ? `the facts end at ${a.bottom} of ${L.bottom}` : a.top < b.bottom - 1 && a.right > b.left + 1 ? 'the facts lie over the figures' : b.height < 56 ? `the figures have ${b.height} px` : p.height < 100 ? `the picture has ${p.height} px` : null
              s.removeProperty('--font')
              return out
            }, f)
            expect(!over, `${w}×${h}${f ? ', a wide font' : ''}: ${over}`)
          }
        }
      })
      const mutes = async (n, label) => {
        await rested()
        const h = await who()
        await moderate(page, '.w-lap:not([inert]) .soc-more-act')
        await page.click(`.soc-mod li:nth-child(${n}) button`)
        if (n === 2) await page.click('.soc-mod li:nth-child(2) button')
        await page.click('.soc-mod >> text="Done"')
        await page.waitForFunction((h) => { const w = document.querySelector('.w-lap:not([inert]) .soc-who'); return w && w.hash !== h }, h)
        const all = new Set()
        for (let i = 0; i < 12; i++) { all.add(await who()); const p = +(await page.getAttribute('.w-lap:not([inert])', 'aria-posinset')); await page.keyboard.press('ArrowDown'); await page.waitForSelector(`.w-lap:not([inert])[aria-posinset="${p + 1}"]`) }
        expect(!all.has(h) && all.size > 2, `${label}: ${[...all]} after ${h}`)
        return h
      }
      const versus = await step('a lap of my own to compare with', async () => {
        const mine = await newPage(site.url, { viewport: { width: 1280, height: 800 } })
        try {
          await shareSome(mine, 1, 'Tinder Hollow', 'Rental')
          await hash(mine, '#/watch')
          await mine.waitForSelector('.w-lap:not([inert]) .w-say')
          await mine.waitForTimeout(900)
          expect(await mine.$$eval('.w-lap:not([inert]) .none', (e) => e.length) === 2, 'my own lap offers to follow, mute or block me')
          for (let i = 0; i < 40 && await text(mine, '.w-lap:not([inert]) .w-what .soc-track') !== 'Tinder Hollow' || !i; i++) { const p = +(await mine.getAttribute('.w-lap:not([inert])', 'aria-posinset')); await mine.keyboard.press('ArrowDown'); await mine.waitForSelector(`.w-lap:not([inert])[aria-posinset="${p + 1}"]`) }
          await mine.click('.w-lap:not([inert]) >> a:has-text("Compare with my lap")')
          await mine.waitForSelector('.soc-lap .soc-legend')
          expect(/Your lap/.test(await text(mine, '.soc-legend')), `it is compared with ${await text(mine, '.soc-legend')}`)
          expect(!mine.errors.length, mine.errors.join(' | '))
          return await mine.evaluate(() => location.hash)
        } finally { await mine.context().close() }
      })
      expect(/\/vs\//.test(versus), versus)
      const muted = await step('muted here', () => mutes(1, 'muted')), blocked = await step('blocked here', () => mutes(2, 'blocked'))
      await page.goto(`${page.base}?x#/watch`)
      const all = new Set()
      for (let i = 1; i <= 20; i++) { await page.waitForSelector(`.w-lap:not([inert])[aria-posinset="${i}"]`); all.add(await who()); await page.keyboard.press('ArrowDown') }
      expect(!all.has(muted) && !all.has(blocked), `opened anew: ${[...all]}`)
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `less motion: nothing plays or glides until Space; a comment on a place, typed without driving the player; ${muted.slice(4)} muted and ${blocked.slice(4)} blocked are gone at once and when opened anew; fits at 5 sizes in 2 fonts; 0 foreign requests`
    } finally { await page.context().close() }
  },

  // WEB-121. "The record" is one lap wherever it is named: the card's gap, the lap page's, the analysis's option and the
  // Records page agree, class by class (the lap page compared a rental with the track's shifter: +14.8 s beside +1.5 s).
  // A private lap on a track of one's own has no record to be or to be behind. And at 390 px the corners' names on the
  // lap's map are inside its canvas.
  async 'social-one-record'(page) {
    const out = foreign(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.addInitScript(() => {
      window.__cut = []
      const f = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (s, x, y, ...a) {
        const c = this.canvas
        if (/^C\d+$/.test(s) && c.matches('.soc-lap-map canvas')) { window.__drawn = (window.__drawn ?? 0) + 1; if (x < 10 || y < 6 || x > c.clientWidth - 10 || y > c.clientHeight - 6) window.__cut.push(`${s} at ${Math.round(x)}, ${Math.round(y)} of ${c.clientWidth} × ${c.clientHeight}`) }
        return f.call(this, s, x, y, ...a)
      }
    })
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { track: 'Tinder Hollow' }), said = []
    await hash(page, '#/')
    await page.waitForSelector(`.soc-card a[href="#/lap/${id}"]`)
    const card = await page.evaluate((h) => [...document.querySelectorAll('.soc-card')].find((c) => c.querySelector(`a[href="${h}"]`)).textContent.match(/([+−][\d.]+) to the record/)?.[1], `#/lap/${id}`)
    await hash(page, '#/records')
    await page.waitForSelector('.soc-record')
    const book = await page.evaluate(() => [...document.querySelectorAll('.soc-records section, .soc-records .soc-panel')].find((s) => /^Tinder Hollow/i.test(s.textContent)).textContent.match(/Rental(\d+:\d\d\.\d{3})/)?.[1])
    await hash(page, `#/lap/${id}`)
    await page.waitForSelector('.soc-legend b')
    const legend = await text(page, '.soc-legend'), row = await page.$$eval('.soc-lap-sectors tbody tr:last-child td', (t) => t.map((x) => x.textContent))
    expect(card && book && legend.includes(`Record ${book}`) && legend.includes(card), `the card says ${card}, Records ${book}, the lap page "${legend}"`)
    expect(row[1] === String((Number(book.split(':')[0]) * 60 + Number(book.split(':')[1])).toFixed(3)) && row[2] === card, `the sectors' last row: ${row}`)
    await page.waitForFunction(() => window.__drawn, null, { timeout: 20000 })
    expect(!(await page.evaluate(() => window.__cut.length)), `corners past the map's edge: ${await page.evaluate(() => window.__cut)}`)
    await hash(page, `#/lap/${id}/analysis`)
    await page.waitForSelector('.soc-against select')
    const opt = () => page.$eval('.soc-against option', (o) => o.textContent)
    expect((await opt()).startsWith(`${book} · Record`), `the analysis: ${await opt()}`)
    said.push(`${card} to ${book} on the card, the lap page, its sectors, the analysis and Records`)
    const own = await shareLap(page, 3, { name: 'Own Oval', who: 'private' })
    await hash(page, `#/lap/${own.id}/analysis`)
    await page.waitForFunction(() => /Own Oval/.test(document.querySelector('.soc-study h1')?.textContent) && document.querySelector('.soc-against option'), null, { timeout: 10000 })
    expect((await opt()) === 'Nothing: no record here yet', `a private lap with no record there: "${await opt()}"`)
    expect(!out.length, `foreign: ${out}`)
    return `${said.join('; ')}; 0 foreign requests`
  },

  // WEB-121. The longest name, handle and track the forms take, on every page at 360 px in both fonts.
  async 'social-long-names'(page) {
    const out = foreign(page)
    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto(`${page.base}#/me`)
    await page.click('text=Edit profile')
    const name = 'W'.repeat(40), handle = 'w'.repeat(20)
    for (const [k, v] of [['name', name], ['handle', handle], ['bio', 'M'.repeat(160)], ['kart', 'M'.repeat(60)]]) await page.fill(`.soc-form [name=${k}]`, v)
    await page.click('.soc-form >> text=Save')
    await page.waitForFunction((n) => document.querySelector('.soc-profile h1')?.textContent === n, name, { timeout: 10000 })
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'T'.repeat(60), caption: 'C'.repeat(280) })
    await hash(page, `#/lap/${id}`)
    await page.fill('.soc-say input', 'Z'.repeat(400))
    await page.click('.soc-say button[type=submit]')
    await page.waitForSelector('.soc-comments li')
    const track = await page.$eval('.soc-lap a.soc-track', (a) => a.getAttribute('href')), bad = []
    const pages = [[`#/lap/${id}`, '.soc-comments li'], ['#/', '.soc-card'], ['#/me', '.soc-tile'], ['#/me?privacy', '.soc-privacy'], ['#/records', '.soc-record'], ['#/tracks', '.soc-tile'], ['#/explore', '.soc-new li'],
      ['#/search?q=ww', '.soc-people li'], [`#/lap/${id}/analysis`, '.soc-against select'], [`#/vs/${handle}/apex_otter`, '.soc-versus select'], [track, '.soc-board tbody tr'], ['#/activity', '.soc-activity']]
    for (const [h, there] of pages) {
      await hash(page, h)
      await step(h.slice(0, 12), () => page.waitForSelector(there, { timeout: 10000 }))
      await fits(page, h.slice(0, 12)).catch((e) => bad.push(e.message))
    }
    expect(!bad.length, bad.join('; '))
    expect(!out.length, `foreign: ${out}`)
    return `${pages.length} pages inside 360 px in both fonts; 0 foreign requests`
  },

  // WEB-121. Two tabs of one browser: a video one tab makes arrives in the other (it said "Preparing video…" for good),
  // a lap deleted in one is said to be gone in the other's side by side, a page that is not there has a title of its own,
  // and a browser that cleared the site's data under an open page takes the next click.
  async 'social-two-tabs'(page) {
    const out = foreign(page)
    expect(await open(page, marked()) === 'laps', 'no laps')
    const share = async (n) => `#/lap/${(await shareLap(page, n, { track: 'Tinder Hollow' })).id}`
    const a = await share(2), two = await page.context().newPage(), errors = []
    two.on('pageerror', (e) => errors.push(e.message))
    const out2 = foreign(Object.assign(two, { base: page.base }))
    await two.goto(`${page.base}${a}`)
    await two.waitForSelector('.soc-lap .soc-wait, .soc-lap video')
    const waited = !!(await two.$('.soc-lap .soc-wait'))
    await hash(page, a)
    await step('made in the first tab', () => page.waitForSelector('.soc-lap video', { timeout: 60000 }))
    await step('seen in the second', () => two.waitForSelector('.soc-lap video', { timeout: 10000 }))
    const b = await share(3)
    await hash(page, b)
    await page.waitForSelector('.soc-lap video', { timeout: 60000 })
    // The second tab has the pair's choice before it; the first deletes that lap.
    await two.reload()
    await two.waitForSelector('.soc-lap video')
    await more(page)
    await page.click('.soc-lap .soc-acts >> text=Delete')
    await page.click('.soc-lap .soc-acts >> text=Delete for good?')
    await page.waitForFunction((h) => location.hash !== h, b, { timeout: 10000 })
    await hash(two, `${a}/vs/${b.slice(6)}`)
    // It left this tab's choice as it was deleted (WEB-142): the page compares with the record, and there is no pair to open.
    await step('compared with the deleted lap', async () => {
      await two.waitForSelector('.soc-legend a >> text=/^Record /')
      expect(!(await two.$(`.soc-pair, .soc-lap a[href*="${b.slice(6)}"], .soc-lap option[value="${b.slice(6)}"]`)), 'the deleted lap is still offered')
    })
    await hash(two, '#/lap/nope')
    await two.waitForSelector('.soc-failed')
    await step('the title of a page that is not there', () => two.waitForFunction(() => document.title === "That lap isn't here any more — Pacer", null, { timeout: 5000 }))
    await two.close()
    // the site's data cleared under the page
    await page.goto(`${page.base}?cleared#/lap/s2`)
    await page.waitForSelector('.soc-lap .soc-comments li')
    await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'))
    if (browserName === 'chrome') await (await page.context().newCDPSession(page)).send('Storage.clearDataForOrigin', { origin: new URL(page.base).origin, storageTypes: 'indexeddb' })
    // Elsewhere the page deletes it itself: its open connection is told, and lets go.
    else await page.evaluate(() => new Promise((ok, no) => { const d = indexedDB.deleteDatabase('pacer'); d.onsuccess = ok; d.onerror = no; d.onblocked = () => no(new Error('the page keeps its database open')) }))
    await page.click('.soc-lap .soc-like')
    // The count is the store's answer once the button has settled; a refusal is a line beside it, and the like taken back.
    await page.waitForTimeout(500)
    expect(!(await page.$('.soc-lap .soc-acts .soc-err')), `a like after the data was cleared: ${await page.$$eval('.soc-lap .soc-acts .soc-err', (e) => e.map((x) => x.textContent))}`)
    await page.reload()
    await page.waitForSelector('.soc-lap .soc-like')
    expect(await page.$eval('.soc-lap .soc-like', (b) => b.ariaPressed) === 'true', 'the like after the data was cleared was not kept')
    expect(!errors.length && !out.length && !out2.length, `errors ${errors}; foreign ${[...out, ...out2]}`)
    return `the clip arrives in the other tab (${waited ? 'waited for' : 'ready at once'}), a lap deleted there is said to be gone, a like after the data was cleared is kept; 0 foreign requests`
  },

  // WEB-121. "Delete everything I shared" takes the added track, and with it the way there from the open recording.
  async 'social-others-gone'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    await shareLap(page, 2, { name: 'Gone Oval' })
    await hash(page, '#/analyse')
    await page.waitForSelector('#nav a.others >> text=See others')
    await hash(page, '#/me?privacy')
    await page.click('.soc-privacy button >> text=Delete everything I shared')
    await page.click('text=Delete it all for good?')
    await page.waitForSelector('text=Deleted: 1 lap')
    await hash(page, '#/analyse')
    await page.waitForSelector('#nav button >> text=Share lap')
    await step('no way to a track that is gone', () => page.waitForSelector('#nav a.others', { state: 'hidden', timeout: 3000 }))
    const left = (await stored(page)).keys.filter((k) => /^(at|from|track|post):/.test(k))
    expect(!left.length, `left behind: ${left}`)
    expect(!out.length, `foreign: ${out}`)
    return 'the link goes with the track, nothing of it is left in the store; 0 foreign requests'
  },

  // WEB-124. Every page of the social part on a phone and on a desk: each text readable against what is behind it, each control
  // with a name (a11y.mjs); what is chosen told apart in Windows' high contrast; the sheet of a lap's "⋯" keeping the Tab
  // key and giving the focus back. Page errors are the runner's own check.
  async 'social-a11y'(page) {
    const out = foreign(page), bad = []
    const pages = [['#/', '.soc-card canvas'], ['#/following', '.soc-people li'], ['#/?class=Junior&cond=Wet&when=1d', '.soc-empty, .soc-end'], ['#/explore', '.soc-new li'], ['#/tracks', '.soc-tile'],
      ['#/track/tinder-hollow', '.soc-board tbody tr'], ['#/records', '.soc-record'], ['#/activity', '.soc-activity'], ['#/search?q=o', '.soc-search li'], ['#/search?q=zzz', '.soc-search .soc-empty'],
      ['#/lap/s1', '.soc-corners[aria-busy=false] tbody tr'], ['#/lap/s1/analysis', '.soc-study canvas'], ['#/learn/s1', '.soc-step h2'], ['#/session/s6', '.soc-session-laps tbody tr'], ['#/watch/s1', '.w-lap:not([inert]) .w-facts'],
      ['#/vs/apex_otter/slipstream_newt', '.soc-duel'], ['#/u/oversteer_owl', '.soc-tile'], ['#/u/oversteer_owl?progress', '.soc-climb'], ['#/me', '.soc-profile .soc-empty'], ['#/me?goals', '.soc-goal-new'],
      ['#/me?saved', '.soc-profile .soc-empty'], ['#/me?privacy', '.soc-privacy'], ['#/clubs', '.soc-clubs li'], ['#/club/c-six-speed', '.soc-stand tbody tr'],
      ['#/club/new', '.soc-group-form'], ['#/challenges', '.soc-chals li'], ['#/challenge/new', '.soc-group-form'], ['#/library', '.soc-library .soc-empty'], ['#/nope', '.soc-failed']]
    await page.goto(page.base + '#/')
    for (const width of [390, 1280]) {
      await sized(page, width)
      for (const [h, there] of pages) {
        await step(`${h} at ${width}`, async () => {
          await hash(page, h)
          await page.waitForSelector(there)
          await page.waitForFunction(() => !document.querySelector('#social [aria-busy=true]'))
        })
        bad.push(...(await complaints(page, browserName === 'chrome')).map((x) => `${h} at ${width}: ${x}`))
        const tops = await page.$$eval('h1', (l) => l.filter((e) => e.checkVisibility()).map((e) => e.textContent))
        if (tops.length > 1 || (!tops.length && h !== '#/nope')) bad.push(`${h} at ${width}: ${tops.length} h1 (${tops.join(' | ')})`)   // WEB-137
      }
    }
    expect(!bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`)

    await hash(page, '#/lap/s1')
    const more = '.soc-lap-head .soc-more-act', inside = () => page.evaluate(() => !!document.activeElement.closest('dialog[open]') || document.activeElement === document.body)
    await page.waitForSelector(more)
    await page.focus(more)
    await page.keyboard.press('Enter')
    await page.waitForSelector('dialog[open]')
    expect(!(await complaints(page, browserName === 'chrome')).length, `the sheet: ${(await complaints(page, browserName === 'chrome')).join('; ')}`)
    // Past its last control the Tab goes to the browser's own, which here is the body: never to the page under it.
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); expect(await inside(), 'the Tab key left the sheet for the page under it') }
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { state: 'detached' })
    await step('the focus back on the button', () => page.waitForFunction((s) => document.activeElement === document.querySelector(s), more, { timeout: 5000 }))

    await hash(page, '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody tr')
    await page.emulateMedia({ forcedColors: 'active' })
    const [on, off] = await page.evaluate(() => ['true', 'false'].map((x) => getComputedStyle(document.querySelector(`.soc-board-by [aria-pressed=${x}]`)).backgroundColor))
    expect(on !== off, `in high contrast the chosen class looks as the others: ${on}`)
    expect(!out.length, `foreign: ${out}`)
    return `${pages.length} pages at 390 and 1280 px: every text at 4.5:1 or more (3:1 when large), every control named; the sheet keeps the Tab and gives the focus back; 0 foreign requests`
  },

  // WEB-149. By the keyboard alone: on every page each stop of the Tab key shows that it has the focus and is clear of the
  // navigation (down a phone's page, up a desk's); what goes at its own press leaves the focus where it was, not at the top of
  // the page (keepPlace.ts); a page that is not there has a heading, with the focus.
  async 'social-keyboard'(page) {
    const out = foreign(page), bad = [], key = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'
    let stops = 0
    const pages = [['#/', '.soc-card canvas'], ['#/explore', '.soc-new li'], ['#/tracks', '.soc-tile'], ['#/track/tinder-hollow', '.soc-board tbody tr'], ['#/records', '.soc-record'], ['#/activity', '.soc-activity'],
      ['#/search?q=o', '.soc-search li'], ['#/lap/s1', '.soc-corners[aria-busy=false] tbody tr'], ['#/lap/s1/analysis', '.soc-study canvas'], ['#/learn/s1', '.soc-step h2'], ['#/session/s6', '.soc-session-laps tbody tr'],
      ['#/watch/s1', '.w-lap:not([inert]) .w-facts'], ['#/vs/apex_otter/slipstream_newt', '.soc-duel'], ['#/u/oversteer_owl?progress', '.soc-climb'], ['#/me', '.soc-profile .soc-empty'], ['#/clubs', '.soc-clubs li'],
      ['#/club/c-six-speed', '.soc-stand tbody tr'], ['#/challenges', '.soc-chals li'], ['#/challenge/new', '.soc-group-form'], ['#/library', '.soc-library .soc-empty']]
    const there = async (h, sel) => {
      await hash(page, h)
      await page.waitForSelector(sel)
      await page.waitForFunction(() => !document.querySelector('#social [aria-busy=true]'))
    }
    const style = () => page.waitForFunction(() => { const s = getComputedStyle(document.documentElement); return parseFloat(s.scrollPaddingBottom) > 0 || parseFloat(s.scrollPaddingTop) > 0 })
    await page.goto(page.base + '#/')
    for (const [width, back] of [[390, false], [1280, true]]) {
      await sized(page, width)
      await style()   // keepPlace.ts comes on idle
      for (const [h, sel] of pages) await step(`${h} at ${width}`, async () => {
        await there(h, sel)
        const w = await walk(page, { back, key })
        expect(w.n > 4, `the Tab key stopped ${w.n} times`)
        stops += w.n
        bad.push(...w.bad.map((x) => `${h} at ${width}: ${x}`))
      })
    }
    expect(!bad.length, `${bad.length}: ${bad.slice(0, 6).join('; ')}`)

    // What goes at its press. `goes`: the thing pressed; `then`: what has the focus after it.
    const goes = (h, sel, goes, then) => step(`${goes} on ${h}`, async () => {
      await there(h, sel)
      await page.keyboard.press(key)   // the last press is the keyboard's, whatever came before
      await page.locator('#social').locator(goes).first().focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction((s) => document.activeElement.matches(s), then, { timeout: 5000 }).catch(async () => { throw new Error(`the focus is on ${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 90))}`) })
    })
    await goes('#/lap/s1', '.soc-corners[aria-busy=false] tbody tr', '.soc-corners button.link >> text=/ more$/', '.soc-corners tr:nth-child(6) button.link')
    await goes('#/track/tinder-hollow', '.soc-board tbody tr', 'tr button.link >> text=/ more$/', 'tr *')
    await goes('#/track/tinder-hollow', '.soc-grid a', '.soc-more button', '.soc-grid a:nth-child(n + 5)')
    await goes('#/me', '.soc-profile .soc-empty', 'button >> text="Edit profile"', '.soc-form input')
    await goes('#/me', '.soc-profile .soc-form', 'button >> text="Cancel"', '.soc-profile *')

    await step('a page that is not there', async () => {
      await hash(page, '#/nope')
      await page.waitForFunction(() => document.activeElement.matches('.soc-failed [role=heading]'), null, { timeout: 5000 })
      expect(!(await page.$('.soc-failed[role=alert]')), 'it is said twice: by the focus and as an alert')
    })
    // A sheet whose "⋯" goes with what it was opened for: the driver of the first comment is blocked, and their comments with them.
    await step('a sheet whose opener is gone', async () => {
      await there('#/lap/s1', '.soc-comments li')
      const by = await text(page, '.soc-comments li a b')
      await page.keyboard.press(key)
      await page.focus('.soc-comments li .soc-more-act')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.querySelector('.soc-mod li:nth-child(2) button')?.disabled === false)
      await page.focus('.soc-mod li:nth-child(2) button')
      for (const say of ['for sure?', null]) { await page.keyboard.press('Enter'); await page.waitForSelector(say ? `.soc-mod >> text=${say}` : '.soc-mod >> text=Done') }
      await page.waitForFunction((by) => ![...document.querySelectorAll('.soc-comments li a b')].some((b) => b.textContent === by), by)
      await page.waitForFunction(() => document.activeElement.textContent === 'Done')   // it has the focus a moment after it is there
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => document.activeElement.matches('.soc-comments *, .soc-say *'), null, { timeout: 5000 }).catch(async () => { throw new Error(`the focus is on ${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 90))}`) })
    })
    // Under a mouse nothing is watched, and the focus is left alone.
    await there('#/lap/s1', '.soc-corners[aria-busy=false] tbody tr')
    await page.click('.soc-corners button.link >> text=/ more$/')
    await page.waitForSelector('.soc-corners tbody tr:nth-child(8)')
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => !document.activeElement.matches('.soc-corners *')), 'a press of the mouse moved the focus')
    expect(!out.length, `foreign: ${out}`)
    return `${pages.length} pages, ${stops} stops: each shows its focus, none under the navigation; 5 buttons and a sheet's that go leave the focus in their place; a missing page has its heading; 0 foreign requests`
  },

  // WEB-124. Two laps of one time: neither quicker nor slower, by colour or by word. And the map's key clear of its map.
  async 'social-even'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?r') === 'laps', 'no laps')
    const { id: a } = await shareLap(page, 2, { name: 'Even Oval' }), { id: b } = await shareLap(page, 2, { track: 'Even Oval' })
    await hash(page, `#/lap/${b}/vs/${a}`)
    const d = await page.waitForSelector('.soc-legend b')
    const seen = await d.evaluate((e) => ({ says: e.textContent, colour: getComputedStyle(e).color, plain: getComputedStyle(e.parentElement).color }))
    expect(/^[+−]?0\.000$/.test(seen.says) && seen.colour === seen.plain, `an even time: ${JSON.stringify(seen)}`)
    for (const width of [360, 390, 768, 1280]) {
      await sized(page, width)
      const [map, key] = await page.evaluate(() => [document.querySelector('.soc-lap-map canvas').getBoundingClientRect().bottom, document.querySelector('.soc-key').getBoundingClientRect().top])
      expect(key >= map, `at ${width} the key lies ${(map - key).toFixed(1)} px over the map`)
      await fits(page, `a lap against its even at ${width}`)
    }
    expect(!out.length, `foreign: ${out}`)
    return `${seen.says} in the text's own colour; the key under the map at 360, 390, 768 and 1280 px; 0 foreign requests`
  },

  // WEB-123. A phone, by touch: an iPhone's window and pointer in either browser. Every menu and field is 44 px high (WebKit drew a
  // <select> at 22 px) and in 16 px text (iOS zooms the page into a smaller one); what is pressed answers 22 px above and below its
  // middle, or to its neighbour; a thing that cannot be done yet says why at a tap; a recent session with no link opens the chooser.
  async 'touch-phone'() {
    const page = await newPage(site.url, PHONE), out = foreign(page)
    try {
      const sound = (what) => step(what, async () => {
        const bad = await page.evaluate(() => {
          const said = [], seen = (e) => { const s = getComputedStyle(e); return e.getClientRects().length && s.visibility !== 'hidden' && !e.closest('[inert]') }
          for (const e of document.querySelectorAll('select, textarea, input:not([type=checkbox], [type=range], [type=file])')) {
            if (!seen(e)) continue
            const h = e.getBoundingClientRect().height, f = parseFloat(getComputedStyle(e).fontSize)
            if (h < 43.5 || f < 16) said.push(`${e.tagName} "${e.ariaLabel ?? e.closest('label')?.textContent.slice(0, 20)}": ${h.toFixed(1)} px high, text ${f} px`)
          }
          return said
        })
        expect(!bad.length, bad.join('; '))
        await fits(page, what)
      })
      /** How far up and down from its middle a tap still finds it, after it was brought to the middle of the window. */
      const reach = (sel) => step(`the reach of ${sel}`, async () => {
        await page.waitForSelector(sel)
        const h = await page.$eval(sel, (e) => {
          e.scrollIntoView({ block: 'center' })
          const r = e.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2, on = (d) => { const t = document.elementFromPoint(x, y + d); return !!t && e.contains(t) }
          let a = 0, b = 0
          while (a < 40 && on(-a - 1)) a++
          while (b < 40 && on(b + 1)) b++
          return a + b + 1
        })
        expect(h >= 43, `${h} px`)
      })
      await page.goto(page.base)
      await page.waitForSelector('.soc-card')
      await page.tap('.soc-bar1 button >> text=Filters')
      await page.waitForSelector('.soc-filters select')
      await sound('Home and its filters')
      for (const s of ['.soc-file', '.soc-card .soc-track', '.soc-rec-track', '.soc-rec-who']) await reach(s)
      await hash(page, '#/records')
      await page.waitForSelector('.soc-record')
      await page.tap('.soc-record summary .soc-tag')
      await reach('.soc-record[open] li a')
      await hash(page, '#/me?goals')
      await page.waitForSelector('.soc-goal-new select')
      await sound('my goals')
      for (const h of ['#/club/new', '#/challenge/new']) {
        await hash(page, h)
        await page.waitForSelector('.soc-group-form select')
        await sound(h)
      }
      await hash(page, '#/lap/s4')
      await page.waitForSelector('.soc-lap')
      await reach('.soc-here')
      await reach('.soc-lap-what .soc-track')
      await step('why not', async () => {
        await page.dispatchEvent('.soc-acts >> text=Compare with my lap', 'click')
        await page.waitForSelector('.soc-lap-head >> text=Open a recording under Analyse, or share a lap', { timeout: 3000 })
      })
      expect(await open(page, gp(), '?p') === 'laps', 'no laps')
      await page.waitForSelector('.line-ctl select')
      await sound('the analysis')
      await reach(`${LAPS}:not(.sel) .vs:not(:disabled)`)
      await page.tap('#nav >> text=Share lap')
      await sheetReady(page)
      await sound('the share sheet')
      await page.tap('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.tap('.soc-sheet >> text="See it"')
      await more(page)
      for (const what of ['Save a picture…', 'Save a vertical clip…']) await step(what, async () => {
        await page.tap(`.soc-acts >> text=${what}`)
        await page.waitForSelector('.card-dialog canvas')
        await sound(what)
        await page.keyboard.press('Escape')
        await page.waitForSelector('.card-dialog', { state: 'detached' })
      })
      await step('a recent session', async () => {
        await page.goto(`${page.base}?again`)
        await page.evaluate(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined })
        const [asked] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.tap('.recent-open')])
        expect(/^Choose GX\d+\.MP4 again/.test(await text(page, '#msg')), `it says ${await text(page, '#msg')}`)
        await asked.setFiles(gp())
        await page.waitForSelector(LAPS, { timeout: 30000 })
      })
      await step('the library', async () => {
        await page.goto(`${page.base}?library`)
        await page.evaluate(() => { delete window.showOpenFilePicker; window.showOpenFilePicker = undefined })
        await hash(page, '#/library')
        await page.waitForSelector('.lib-open')
        await sound('the library')
        const [asked] = await Promise.all([page.waitForEvent('filechooser', { timeout: 10000 }), page.tap('.lib-open')])
        await asked.setFiles(gp())
        await page.waitForSelector(LAPS, { timeout: 30000 })
      })
      if (browserName === 'chrome') await step('a finger on the chart', async () => {
        await page.goto(`${page.base}?finger#/lap/s4`)
        const c = await page.waitForSelector('.soc-chart'), at = () => page.getAttribute('.soc-chart', 'aria-valuenow').then(Number)
        await c.evaluate((e) => e.scrollIntoView({ block: 'center' }))
        await page.waitForTimeout(200)
        const r = await c.boundingBox(), y0 = await page.evaluate(() => scrollY)
        await finger(page, [r.x + 90, r.y + r.height / 2], [180, 3])
        const a = await at(), y1 = await page.evaluate(() => scrollY)
        expect(a > 300 && y1 === y0, `across: the cursor is at ${a} m, the page went ${y1 - y0} px`)
        await finger(page, [r.x + 200, r.y + r.height / 2], [2, -200])
        await page.waitForFunction((y) => scrollY > y + 80, y1, { timeout: 5000 })
      })
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `menus and fields 44 px high in 16 px text on 9 pages, which fit; 8 targets answer 44 px of finger; a tap says why not, and reopens by the chooser${browserName === 'chrome' ? '; across the chart moves the cursor, up it the page' : ''}; 0 foreign requests`
    } finally { await page.context().close() }
  },

  // WEB-123. Safari's rule, put into either browser: a <video> may sound, or on a phone saving its battery start at all, only while
  // a press is being handled. Watch then plays and sounds at the press; refused, it says so by its button.
  async 'touch-watch-sound'() {
    const page = await newPage(site.url, PHONE), out = foreign(page)
    try {
      await page.addInitScript(() => {
        const M = HTMLMediaElement.prototype, { play } = M, muted = Object.getOwnPropertyDescriptor(M, 'muted'), free = new WeakSet()
        let pressed = false
        addEventListener('click', () => { pressed = true }, true)
        addEventListener('click', () => { pressed = false })
        M.play = function () {
          if (pressed) free.add(this)
          return free.has(this) ? play.call(this) : Promise.reject(new DOMException('not in a press', 'NotAllowedError'))
        }
        Object.defineProperty(M, 'muted', { ...muted, set(on) { if (!on && this.muted) { if (pressed) free.add(this); else this.pause() } muted.set.call(this, on) } })
      })
      await page.goto(`${page.base}#/watch/s4`)
      const film = '.w-lap:not([inert]) video', state = () => page.$eval(film, (v) => [v.paused, v.muted].join())
      await page.waitForSelector(film, { timeout: 60000 })
      await step('refused', () => page.waitForSelector('.w-bar button[aria-label=Play]', { timeout: 5000 }))
      await page.tap('.w-bar button[aria-label=Play]')
      await step('Play', () => page.waitForFunction((q) => document.querySelector(q).currentTime > 0.2, film, { timeout: 8000 }))
      await page.tap('.w-bar button[aria-label=Sound]')
      await page.waitForTimeout(400)
      expect(await state() === 'false,false', `after Sound, paused and muted: ${await state()}`)
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return 'refused, it shows Play; a press plays it, another gives it its sound and it plays on; 0 foreign requests'
    } finally { await page.context().close() }
  },

  // WEB-123. No room for files: a private window (Safari's has no private file system) and a Safari before 26 (no way to write to
  // it). No video is offered, the sheet says why, the lap is shared without; and a browser that promises nothing for what it keeps says so.
  async 'no-room-for-files'() {
    const said = []
    for (const [kind, why] of [['private', 'this browser keeps no files in a private window'], ['old', 'Safari can from version 26']]) {
      const page = await newPage(site.url, PHONE), out = foreign(page)
      try {
        await page.addInitScript((kind) => {
          if (kind === 'old') delete FileSystemFileHandle.prototype.createWritable
          else StorageManager.prototype.getDirectory = () => Promise.reject(new DOMException('The operation failed for an unknown transient reason (e.g. out of memory).', 'UnknownError'))
          StorageManager.prototype.persist = () => Promise.resolve(false)
        }, kind)
        await step(kind, async () => {
          if (kind === 'private') {
            await page.goto(`${page.base}#/lap/s4`)
            await page.waitForSelector(`.soc-wait >> text=${why}`, { timeout: 20000 })
          }
          expect(await open(page, gp(), '?r') === 'laps', 'no laps')
          await page.tap('#nav >> text=Share lap')
          await sheetReady(page)
          await page.waitForSelector(`.soc-sheet >> text=${why}`, { timeout: 5000 })
          expect(!await page.$('.soc-check input'), 'a video is offered')
          await page.tap('.soc-sheet button.primary')
          await page.waitForSelector('text=Shared on this browser')
          await page.waitForSelector('.soc-may-go')
          await page.tap('.soc-sheet >> text="See it"')
          await page.waitForSelector('.soc-lap .soc-hero')
          expect(!await page.$('.soc-wait, .soc-lap .soc-err'), 'the lap has a video that failed')
          expect(!page.errors.length, page.errors.join(' | '))
          expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
        })
        said.push(kind)
      } finally { await page.context().close() }
    }
    return `${said.join(' and ')}: no video offered, one line why; the lap is shared; what may be deleted is said; 0 foreign requests`
  },

  // WEB-123. A phone lying down, its notch 59 px at either side and the home bar under the page (CDP says so to Chrome; no other
  // browser here can be told): nothing pressed or read lies under them.
  async 'safe-areas'() {
    if (browserName !== 'chrome') return 'skipped: only Chrome can be told of a notch'
    const page = await newPage(site.url, { ...PHONE, viewport: { width: 844, height: 390 } }), out = foreign(page)
    try {
      await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21, top: 0 } })
      const clear = (what) => step(what, async () => {
        await page.waitForTimeout(300)
        const [env, bad] = await page.evaluate(() => {
          const p = document.body.appendChild(Object.assign(document.createElement('i'), { id: 'inset' })), w = (p.style.cssText = 'position:fixed;width:env(safe-area-inset-left)', p.getBoundingClientRect().width), bad = []
          p.remove()
          for (const e of document.querySelectorAll('a[href], button, input, select, h1, h2, p, canvas')) {
            const r = e.getBoundingClientRect(), s = getComputedStyle(e)
            if (r.width < 2 || s.visibility === 'hidden' || e.closest('[inert]') || e.closest('.soc-rail, .soc-filters')) continue
            if (r.left < 58.5 || r.right > innerWidth - 58.5) bad.push(`<${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> "${(e.ariaLabel || e.textContent).trim().slice(0, 24)}" ${Math.round(r.left)}–${Math.round(r.right)}`)
          }
          return [w, bad]
        })
        expect(env === 59, `the browser says ${env} px, not 59`)
        expect(!bad.length, `under the notch: ${bad.slice(0, 4).join('; ')}`)
      })
      await page.goto(page.base)
      await page.waitForSelector('.soc-card')
      await clear('Home')
      await hash(page, '#/lap/s4')
      await page.waitForSelector('.soc-lap h1')
      await clear('a lap')
      await hash(page, '#/watch/s4')
      await page.waitForSelector('.w-lap:not([inert]) .w-say')
      await clear('Watch')
      const foot = await page.$eval('.w-bar button', (b) => innerHeight - b.getBoundingClientRect().bottom)
      expect(foot >= 21, `Watch's bar ends ${foot} px over the window's end`)
      expect(await open(page, gp(), '?r') === 'laps', 'no laps')
      await clear('the analysis')
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return 'Home, a lap, Watch and the analysis are clear of a 59 px notch at either side; 0 foreign requests'
    } finally { await page.context().close() }
  },

  // WEB-128. "Save a picture…": the file is the preview, at its three sizes; its line is the lap's, each place in its speed's colour; what is
  // unticked is not on it; nothing in the file but the picture. Copied, it is the same; the system's sheet is offered only where it takes files,
  // and only a press opens it. A session, two laps, a lap never shared; not another driver's.
  async 'card-picture'(page) {
    const out = foreign(page), BG = [0x15, 0x18, 0x1e]
    // WebKit has no such permission to give: there a page reads back what it wrote itself, at a press.
    if (browserName === 'chrome') await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.addInitScript(() => { window.__shared = []; navigator.canShare = undefined })
    const { id } = await lapToSave(page, marked(), { session: true, kart: 'Shifter', caption: 'not for the picture' })
    const opened = async (sel) => { if (!sel) await more(page); await page.locator(sel ?? '.soc-acts >> text=Save a picture…').first().click(); await page.waitForSelector('.card-dialog canvas') }
    const saved = async () => {
      await page.click('.card-dialog button.primary')
      const said = await page.waitForFunction(() => document.querySelector('.card-said').textContent.trim()).then((h) => h.jsonValue())
      expect(/^Saved: pacer-[\w.-]+\.png, [\d.]+ MB$/.test(said), said)
      const name = await page.evaluate(() => window.__savedAs), file = join(tmp, `${Date.now()}-${name}`), b = await fromStore(page, name)
      writeFileSync(file, b)
      const kinds = [], tags = []
      for (let p = 8; p < b.length; p += 12 + b.readUInt32BE(p)) {
        kinds.push(b.toString('latin1', p + 4, p + 8))
        // WebKit writes a block of its own: which way up, and how large. Read to its last tag.
        if (kinds.at(-1) === 'eXIf') {
          const x = b.subarray(p + 8, p + 8 + b.readUInt32BE(p)), le = x[0] === 0x49, u16 = (o) => (le ? x.readUInt16LE(o) : x.readUInt16BE(o)), u32 = (o) => (le ? x.readUInt32LE(o) : x.readUInt32BE(o))
          const ifd = (o) => { for (let i = 0; i < u16(o); i++) { const t = u16(o + 2 + 12 * i); tags.push(t); if (t === 0x8769) ifd(u32(o + 10 + 12 * i)) } }
          ifd(u32(4))
        }
      }
      expect(kinds.every((k) => ['IHDR', 'sRGB', 'IDAT', 'IEND', ...(browserName === 'webkit' ? ['eXIf'] : [])].includes(k)) && tags.every((t) => [0x112, 0x11a, 0x11b, 0x128, 0x8769, 0xa001, 0xa002, 0xa003].includes(t)), `the PNG also has ${[...new Set(kinds)]}, ${tags.map((t) => t.toString(16))}`)
      const w = b.readUInt32BE(16), h = b.readUInt32BE(20)
      return { name, w, h, b, px: execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'], { maxBuffer: 1 << 26 }) }
    }
    const at = (p, x, y) => [...p.px.subarray(3 * (y * p.w + x), 3 * (y * p.w + x) + 3)], off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
    const lap = await page.evaluate((id) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').get(`~trace:${id}`); g.onsuccess = () => { o.result.close(); ok(g.result.trace) } } }), id)
    /** The lap's line found on the picture by its colours alone, then every sample of the lap looked up at its place there. */
    const onLine = (p, from, to) => {
      const ramp = Array.from({ length: 16 }, (_, i) => { const a = [[232, 116, 107], [239, 228, 90], [93, 214, 160]], t = (i / 15) * 2, k = Math.min(1, Math.floor(t)); return a[k].map((v, c) => v + (a[k + 1][c] - v) * (t - k)) })
      let [x0, x1, y0, y1] = [1e9, -1, 1e9, -1]
      for (let y = from; y < to; y++) for (let x = 0; x < p.w; x++) if (ramp.some((r) => off(at(p, x, y), r) <= 2)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
      const X = [Math.min(...lap.x), Math.max(...lap.x)], Y = [Math.min(...lap.y), Math.max(...lap.y)], k = Math.min((x1 - x0 - 13) / (X[1] - X[0]), (y1 - y0 - 13) / (Y[1] - Y[0]))
      const place = (i) => [Math.round((x0 + x1) / 2 + k * (lap.x[i] - (X[0] + X[1]) / 2)), Math.round((y0 + y1) / 2 - k * (lap.y[i] - (Y[0] + Y[1]) / 2))]
      let good = 0, n = 0
      for (let i = 4; i < lap.t.length - 4; i++) {   // the start line is drawn over the first of them
        const want = ramp[Math.min(15, Math.floor(((lap.speed[i] - lap.minSpeed) / (lap.maxSpeed - lap.minSpeed)) * 16))], [x, y] = place(i)
        n++
        if (off(at(p, x, y), want) <= 40) good++
      }
      return { share: good / n, wide: x1 - x0, high: y1 - y0 }
    }
    const inked = (p, from, to) => { let n = 0; for (let i = 3 * from * p.w; i < 3 * to * p.w; i += 3) if (off([p.px[i], p.px[i + 1], p.px[i + 2]], BG) > 60) n++; return n }
    const figures = []
    await opened()
    await readable(page, 'the picture')
    expect(await page.$$eval('.card-dialog button', (b) => b.map((x) => x.textContent).join()) === 'Save…,Copy,Close', 'Share is offered where the system takes no files')
    const box = (t) => page.locator('.card-parts label', { hasText: t }).locator('input')
    await box('Speed scale').uncheck()   // the line alone has the ramp's colours then
    for (const [shape, h] of [['1:1', 1080], ['4:5', 1350], ['9:16', 1920]]) await step(shape, async () => {
      await page.locator('.card-shapes label', { hasText: shape }).click()
      const p = await saved()
      expect(p.w === 1080 && p.h === h, `${p.w} × ${p.h}`)
      for (const [x, y] of [[2, 2], [1077, 2], [2, h - 3], [1077, h - 3]]) expect(off(at(p, x, y), BG) === 0, `its corner ${x}, ${y} is ${at(p, x, y)}`)
      const line = onLine(p, 0, h)
      expect(line.share > 0.9 && Math.max(line.wide, line.high) > 280, `the lap's line: ${JSON.stringify(line)}`)
      figures.push(`${shape} ${(p.b.length / 1024).toFixed(0)} KB, ${(100 * line.share).toFixed(0)}% of the line's places in their speed's colour`)
    })
    await step('copied', async () => {
      // Playwright's WebKit lets no page read the clipboard: there, what the page hands to it is read, and that it is taken ("Copied").
      if (browserName !== 'chrome') await page.evaluate(() => {
        const c = navigator.clipboard, write = c.write.bind(c)
        c.write = (items) => { window.__copied = items; return write(items) }
      })
      await page.click('.card-dialog >> text="Copy"')
      await page.waitForSelector('.card-said >> text=Copied')
      const [w, h, same] = await page.evaluate(async () => {
        const [it] = window.__copied ?? await navigator.clipboard.read(), b = await createImageBitmap(await it.getType('image/png')), c = new OffscreenCanvas(b.width, b.height), g = c.getContext('2d')
        g.drawImage(b, 0, 0)
        const a = g.getImageData(0, 0, b.width, b.height).data, p = document.querySelector('.card-dialog canvas').getContext('2d').getImageData(0, 0, b.width, b.height).data
        return [b.width, b.height, a.every((v, i) => Math.abs(v - p[i]) <= 1)]
      })
      expect(w === 1080 && h === 1920 && same === true, `on the clipboard: ${w} × ${h}, the picture shown: ${same}`)
    })
    await step('what is unticked', async () => {
      await box('Speed scale').check()
      const was = await saved()
      for (const t of ['Track', 'Class', 'Driver', 'Speed scale']) await box(t).uncheck()
      const p = await saved()
      expect(inked(p, 200, 420) < 0.35 * inked(was, 200, 420) && inked(p, 420, 1920) < inked(was, 420, 1920), `ink at the top ${inked(was, 200, 420)} → ${inked(p, 200, 420)}`)
      for (const t of ['Track', 'Class', 'Driver', 'Speed scale']) await box(t).check()
    })
    await step('three widths', async () => {
      await fitsAll(page, (w) => `the picture's sheet at ${w}`)
      expect(await page.$eval('.card-dialog', (d) => d.scrollWidth <= d.clientWidth), 'the sheet scrolls sideways')
      await page.setViewportSize({ width: 1400, height: 900 })
    })
    await page.keyboard.press('Escape')
    await page.waitForSelector('.card-dialog', { state: 'detached' })
    expect(await page.evaluate(() => document.activeElement?.textContent) === 'Save a picture…', 'the focus did not come back')
    await step('the system sheet', async () => {
      await page.evaluate(() => {
        navigator.canShare = (d) => d.files?.every((f) => f.type === 'image/png')
        navigator.share = async (d) => { const f = d.files[0]; window.__shared.push([Object.keys(d).join(), f.name, f.size, navigator.userActivation.isActive]) }
      })
      await hash(page, `#/session/${id}`)
      await opened()
      expect(await page.$eval('.card-set select', (s) => s.selectedOptions[0].textContent) === 'The session', 'a session opens as another')
      await readable(page, 'the picture, with Share')   // on a phone its buttons take two rows, and nothing may stop under them
      const p = await saved()
      expect(!(await page.evaluate(() => window.__shared.length)), 'shared without a press')
      await page.click('.card-dialog >> text="Share…"')
      await page.waitForFunction(() => window.__shared.length === 1)
      const [keys, name, size, pressed] = await page.evaluate(() => window.__shared[0])
      expect(keys === 'files' && name === p.name && size === p.b.length && pressed, `handed over: ${keys}, ${name}, ${size} of ${p.b.length} bytes`)
      await page.click('.card-dialog >> text="Close"')
    })
    await step('two laps', async () => {
      await hash(page, '#/vs/anna_oz/turbo_turnip')
      await opened('.soc-versus li >> text=Save a picture…')
      const p = await saved()
      expect(/^pacer-\d\.\d\d\.\d{3}-vs-\d\.\d\d\.\d{3}-4x5\.png$/.test(p.name) && p.h === 1350, p.name)
      await page.click('.card-dialog >> text="Close"')
      await hash(page, '#/vs/captain_understeer/slipstream_newt')
      await page.waitForFunction(() => location.hash.endsWith('newt') && /Captain/.test(document.querySelector('.soc-versus .soc-duel')?.textContent))
      expect(!(await page.$('.soc-versus >> text=Save a picture…')), "offered for two others' laps")
    })
    await step("another's lap", async () => {
      await hash(page, '#/')
      await page.waitForSelector('.soc-card .soc-thumb')
      await hash(page, await page.evaluate((id) => [...document.querySelectorAll('.soc-card .soc-thumb')].map((a) => a.hash).find((h) => !h.includes(id)), id))
      await page.waitForSelector('.soc-lap h1')
      expect(!(await page.$('.soc-fold')) && !(await page.$('text=Save a picture…')) && !(await page.$('text=Save a vertical clip…')), 'offered')
    })
    await step('a lap never shared', async () => {
      await hash(page, '#/analyse')
      await page.click(`${LAPS}:nth-child(4) td:nth-child(2)`)
      await page.click('.export summary')
      await opened('.more-body >> text=/Save a picture of lap 4…/')
      await saved()
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${figures.join('; ')}; nothing else in the file; copied as shown; Share only where files are taken, by a press, the same bytes; a session, two laps, an open lap; not another driver's; 0 foreign requests`
  },

  // WEB-128. "Save a vertical clip…". The recording's frames carry their numbers and a sound (marked()), so the file itself says which moment
  // each frame shows, and its clock is read off its pixels: the two agree on every frame, and the last one is the lap's own time. Of the open
  // recording's lap 3, across its chapter seam; then without its sound and moved in its crop, one corner; the shared lap's stored clip; a lap
  // with no video. Cancel leaves no file; a drop meanwhile is held.
  async 'card-clip'(page) {
    const files = marked(), out = foreign(page), FPS = 30000 / 1001, FIRST = 4343   // lap 3's first frame past its start line: compare-export's is the one before, still on the screen as it is crossed
    short()
    const { id } = await lapToSave(page, files, { lapN: 3, video: true })
    const kept = async () => page.evaluate(async () => { const k = []; for await (const n of (await navigator.storage.getDirectory()).keys()) if (/mp4|crswap/.test(n)) k.push(n); return k })
    const field = (t) => page.locator('.card-set label', { hasText: t })
    /** The clock's glyphs as this machine draws them, on black. */
    const glyphs = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), font = '700 120px -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
      c.canvas.width = 120; c.canvas.height = 110; c.font = font
      const w = (s) => c.measureText(s).width, cell = Math.max(...'0123456789'.split('').map(w))
      const of = '0123456789'.split('').map((d) => { c.fillStyle = '#000'; c.fillRect(0, 0, 120, 110); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(d, 60, 100); return [...c.getImageData(0, 0, 120, 110).data].filter((_, i) => i % 4 === 0) })
      return { cell, colon: w(':'), dot: w('.'), of }
    })
    /** Makes a clip of what the sheet shows and reads it back. */
    const make = async (clockY) => {
      const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[vertical]'), timeout: 180000 }).catch(() => null)
      await page.click('.card-dialog button.primary')
      await page.waitForFunction(() => document.querySelector('.card-said')?.textContent.trim(), null, { timeout: 180000 })
      expect(/^Saved: /.test(await text(page, '.card-said')), await text(page, '.card-said'))
      const name = await page.evaluate(() => window.__savedAs), file = join(tmp, `${Date.now()}-${name}`), b = await fromStore(page, name)
      writeFileSync(file, b)
      const raw = b.toString('latin1')
      for (const w of ['GX01', 'GoPro', 'gpmd', 'udta', '\u00a9xyz']) expect(!raw.includes(w), `the clip says ${w}`)
      const { streams } = JSON.parse(execFileSync(join(dirname(ffmpeg), 'ffprobe'), ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', file], { encoding: 'utf8' }))
      const v = streams.find((s) => s.codec_type === 'video'), a = streams.find((s) => s.codec_type === 'audio'), n = Number(v.nb_read_frames)
      expect(v.codec_name === 'h264' && v.width === 1080 && v.height === 1920 && v.pix_fmt === 'yuv420p' && v.color_space === 'bt709' && v.color_primaries === 'bt709' && v.color_range === 'tv' && streams.length === (a ? 2 : 1), `${v.codec_name} ${v.width}×${v.height} ${v.pix_fmt} (${v.color_space}, ${v.color_range}), ${streams.length} streams`)
      expect(raw.indexOf('moov') < raw.indexOf('mdat'), 'its index is at its end')
      const cut = (w, h, x, y) => { const px = execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `crop=${w}:${h}:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 30 }); expect(px.length === n * w * h, `${px.length / w / h} frames, not ${n}`); return px }
      // the clock: M:SS.mmm from x 72 on the baseline clockY, each digit the glyph it is nearest to
      const cw = 640, ch = 110, px = cut(cw, ch, 60, clockY - 100), { cell, colon, dot, of } = glyphs
      const places = [0, cell + colon, 2 * cell + colon, 3 * cell + colon + dot, 4 * cell + colon + dot, 5 * cell + colon + dot].map((x) => 12 + x + cell / 2)
      const clock = Array.from({ length: n }, (_, k) => {
        let top = 0   // white, or amber at the finish
        for (let i = k * cw * ch; i < (k + 1) * cw * ch; i += 7) top = Math.max(top, px[i])
        const d = places.map((mid) => {
          let best = -1, least = Infinity
          for (let g = 0; g < 10; g++) {
            let s = 0
            for (let y = 8; y < 104; y += 3) for (let x = -34; x <= 34; x += 3) s += Math.abs(Math.max(0, px[k * cw * ch + y * cw + Math.round(mid + x)] - 100) * (255 / (top - 100)) - of[g][y * 120 + 60 + x])
            if (s < least) { least = s; best = g }
          }
          return best
        })
        return d[0] * 60000 + (10 * d[1] + d[2]) * 1000 + 100 * d[3] + 10 * d[4] + d[5]
      })
      return { name, n, v, a, b, clock, cut, ratio: Number(/([\d.]+)x real time/.exec((await said)?.text() ?? '')?.[1]) }
    }
    const steady = (c, fps, last) => { const off = c.clock.map((t, k) => (k === c.n - 1 && last ? 0 : Math.abs(t - c.clock[0] - (1000 * k) / fps))); const w = Math.max(...off); return [w, off.indexOf(w)] }
    let lapMs = 0, whole, ratio
    await step('the open lap', async () => {
      await hash(page, '#/analyse')
      const n3 = (await page.$$eval(LAPS, (r) => r.map((x) => Number(x.querySelector('td').firstChild.textContent)))).indexOf(3) + 1
      await page.click(`${LAPS}:nth-child(${n3}) td:nth-child(2)`)
      lapMs = secs(await text(page, `${LAPS}:nth-child(${n3}) .t`))
      await page.click('.export summary')
      await page.click('.more-body >> text=/Save a vertical clip of lap 3…/')
      await page.waitForSelector('.card-dialog canvas')
      await field('Picture').locator('select').selectOption('below')
      await page.waitForFunction(() => !document.querySelectorAll('.card-set input[type=range]')[1].disabled)
      const slide = (v) => field('Left to right').locator('input').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) }, v)
      await slide(0)
      whole = await make(1450)
      ratio = whole.ratio
      expect(whole.name === `pacer-lap-${(lapMs / 60000 | 0)}.${((lapMs % 60000) / 1000).toFixed(3).padStart(6, '0')}-vertical.mp4`, whole.name)
      expect(Math.abs(whole.n - (lapMs / 1000) * FPS) < 1.5 && Math.abs(Number(whole.v.duration) - lapMs / 1000) < 0.05, `${whole.n} frames, ${whole.v.duration} s of a lap of ${lapMs} ms`)
      expect(whole.a && Math.abs(Number(whole.a.duration) - Number(whole.v.duration)) < 0.06 && Math.abs(Number(whole.a.start_time)) < 0.03, `its sound: ${whole.a?.duration} s from ${whole.a?.start_time}`)
      // The picture is 180 high in 1140: 6.33 times; from its left edge, columns 0 to 7 are in sight, in the band from 60 to 120.
      const row = whole.cut(1080, 2, 0, 570), k = 1140 / 180, bits = (f, from) => Array.from({ length: 8 }, (_, i) => (row[f * 2160 + Math.round((20 * i + 10) * k) - from] > 128 ? 1 << i : 0)).reduce((a, b) => a + b, 0)
      const wrong = Array.from({ length: whole.n }, (_, f) => [f, bits(f, 0), (FIRST + f) & 255]).filter(([, a, b]) => a !== b)
      expect(!wrong.length, `${wrong.length} frames show another moment: ${JSON.stringify(wrong.slice(0, 3))}`)
      const [off, where] = steady(whole, FPS, true)
      expect(whole.clock[0] >= 0 && whole.clock[0] < 1000 / FPS && off <= 2, `the clock starts at ${whole.clock[0]} ms and is ${off} ms from the picture at frame ${where} (${whole.clock[where]})`)
      expect(whole.clock[whole.n - 1] === lapMs, `the last frame says ${whole.clock[whole.n - 1]}, the lap is ${lapMs}`)
      if (throttle === 1 && !process.env.CI) expect(ratio > 1, `made at ${ratio}x real time`)
    })
    let corner
    await step('a corner, silent, from the right', async () => {
      await page.waitForFunction(() => document.querySelector('.card-set select').options.length > 3)
      await field('Part of the lap').locator('select').selectOption({ label: 'Corner 2' })
      await field('Sound').locator('input').uncheck()
      await field('Left to right').locator('input').focus()
      await page.keyboard.press('End')
      const secsShown = Number(/^([\d.]+) s,/.exec(await text(page, '.card-sheet > .note'))[1])
      corner = await make(1450)
      expect(!corner.a && /-c2-vertical\.mp4$/.test(corner.name), `${corner.name}, ${corner.a ? 'with sound' : ''}`)
      expect(Math.abs(corner.n / FPS - secsShown) < 0.1 && secsShown > 3 && secsShown < 25, `${corner.n} frames of ${secsShown} s`)
      const [off] = steady(corner, FPS, false), N = FIRST + Math.round(((corner.clock[0] - whole.clock[0]) * FPS) / 1000)
      expect(off <= 2 && corner.clock[0] > 0 && corner.clock[corner.n - 1] < lapMs, `its clock from ${corner.clock[0]} to ${corner.clock[corner.n - 1]}, ${off} ms off`)
      // Now the right edge of the picture is the clip's: columns 8 to 15, the number's high half.
      const row = corner.cut(1080, 2, 0, 570), k = 1140 / 180, high = Array.from({ length: 8 }, (_, i) => (row[Math.round(1080 - (320 - (20 * (i + 8) + 10)) * k)] > 128 ? 1 << i : 0)).reduce((a, b) => a + b, 0)
      expect(high === N >> 8, `the first frame's high half is ${high}, of ${N} it is ${N >> 8}`)
    })
    await step('cancelled, and a drop meanwhile', async () => {
      const before = await kept()
      await page.evaluate(() => { const P = window.showSaveFilePicker; window.showSaveFilePicker = (o) => { window.showSaveFilePicker = P; return P({ ...o, suggestedName: 'cancelled.mp4' }) } })
      await field('Part of the lap').locator('select').selectOption('')
      await page.click('.card-dialog button.primary')
      await page.waitForFunction(() => /[1-9]\d*%/.test(document.querySelector('.card-run')?.textContent ?? ''), null, { timeout: 30000 })
      await page.keyboard.press('Escape')
      expect(await page.$('.card-run'), 'Esc lost a clip in the making')
      await drop(page, short())
      await page.click('.card-dialog >> text="Cancel"')
      await page.waitForSelector('.card-run', { state: 'detached' })
      expect((await kept()).join() === before.join(), `left behind: ${await kept()}`)
      await page.waitForFunction((sel) => { const n = document.querySelectorAll(sel).length; return n > 0 && n < 4 }, LAPS, { timeout: 30000 })
    })
    let stored
    await step('the shared lap, by its stored clip', async () => {
      await page.keyboard.press('Escape')
      await page.waitForSelector('.card-dialog', { state: 'detached' })
      await hash(page, `#/lap/${id}`)
      await more(page)
      await page.click('.soc-acts >> text=Save a vertical clip…')
      await page.waitForSelector('.card-dialog canvas')
      await readable(page, 'the clip')
      await page.waitForFunction(() => document.querySelector('.card-set') && !document.querySelectorAll('.card-set input[type=range]')[0].disabled)
      await fitsAll(page, (w) => `the clip's sheet at ${w}`)
      await page.setViewportSize({ width: 1400, height: 900 })
      stored = await make(1450)
      expect(stored.n === whole.n && stored.a, `${stored.n} frames, the recording's own ${whole.n}`)
      const far = Math.max(...stored.clock.map((t, k) => Math.abs(t - whole.clock[k])))
      expect(far <= 1, `its clock is ${far} ms from the recording's`)
      // The whole height of the picture, 10.67 times, from its middle: columns 6 to 9 are whole.
      const row = stored.cut(1080, 2, 0, 960), k = 1920 / 180, wrong = Array.from({ length: stored.n }, (_, f) => f).filter((f) => [6, 7, 8, 9].some((i) => (row[f * 2160 + Math.round(540 + (20 * i + 10 - 160) * k)] > 128) !== !!((FIRST + f) >> i & 1)))
      expect(!wrong.length, `${wrong.length} frames of the stored clip show another moment, from ${wrong[0]}`)
      await page.click('.card-dialog >> text="Close"')
    })
    let map
    await step('a lap with no video', async () => {
      await hash(page, '#/analyse')
      const { id: bare } = await (async () => {
        await page.click('#nav >> text=Share lap')
        await sheetReady(page)
        if (await page.isChecked('.soc-check input')) await page.uncheck('.soc-check input')
        await page.click('.soc-sheet button.primary')
        await page.click('.soc-sheet >> text="See it"')
        return { id: await page.evaluate(() => location.hash.split('/')[2]) }
      })()
      expect(bare !== id, 'the same lap')
      await page.waitForFunction((x) => location.hash.includes(x) && document.querySelector('.soc-lap h1'), bare)
      const ms = secs(await text(page, '.soc-lap h1'))
      await more(page)
      await page.click('.soc-acts >> text=Save a vertical clip…')
      await page.waitForSelector('.card-set >> text=no video')
      map = await make(1390)
      const [off] = steady(map, 30, true)
      expect(map.n === Math.ceil((ms / 1000) * 30 - 1e-4) && !map.a && map.clock[0] === 0 && off <= 1 && map.clock[map.n - 1] === ms, `${map.n} frames of ${ms} ms, ${off} ms off, ends on ${map.clock[map.n - 1]}`)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    const mbOf = (c) => `${(c.b.length / 1e6).toFixed(1)} MB`
    return `lap 3 across the seam: ${whole.n} frames, 1080×1920, ${whole.v.duration} s, ${mbOf(whole)}, ${ratio}x real time, each frame's number and its clock agree, the last says the lap's time; a corner ${corner.n} frames, silent, moved; the stored clip ${mbOf(stored)}, ${stored.ratio}x; the map ${mbOf(map)}, ${map.ratio}x; cancelled: no file, the held drop opened; 0 foreign requests`
  },

  // WEB-157. All that somebody made here, in one file and back: recordings with a name, a shared session with its video, a comment, marks, a goal, a club, the
  // profile, who sees what, the units. The size is said before; the file is read here by the published format; in an empty browser every record and every
  // file is the same, and a second time there is nothing to do. Without the videos the laps say so, and the whole file brings them later.
  async 'backup-roundtrip'(page) {
    const out = foreign(page)
    const { id } = await lapToSave(page, gp(), { session: true, video: true, caption: 'Late at C3 & <b>it</b>' })
    await padClip(page, id, 26e6)
    await step('more of everything', async () => {
      const at = Date.now() - 5000
      await putRecs(page, [['social', { id: 'comment:3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab', comment: { id: '3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab', postId: 's1', text: 'Brake at the 50', createdAt: at, atM: 120.5 } }], ['social', { id: 'like:s2', at }], ['social', { id: 'follow:s-1', at }],
        ['social', { id: `saved:${id}`, savedAt: at }], ['social', { id: 'goal:time-tinder-hollow-Junior-45000', goal: { id: 'time-tinder-hollow-Junior-45000', trackId: 'tinder-hollow', vehicleClass: 'Junior', targetS: 45, setAt: at } }],
        ['social', { id: 'club:u-0c1d', club: { name: 'Öz & friends', about: 'On Sundays', homeTrackId: 'tinder-hollow', createdAt: at } }], ['social', { id: 'member:u-0c1d', spans: [[at]] }], ['social', { id: 'privacy', privacy: { visibility: 'followers', comments: 'everyone' }, since: at }],
        ['social', { id: 'by:s-3:like:s1', at }], ['social', { id: 'comment:not-mine-0001', comment: { id: 'not-mine-0001', postId: 's1', text: 'as a sample driver', createdAt: at }, by: 's-3' }]])   // of `?social-as=`: the sample's, not the user's
      await page.evaluate(() => localStorage.setItem('pacer.units', 'mph'))
      await page.goto(`${page.base}?named#/library`)
      await page.click('.lib-list [data-do=name]')
      await page.keyboard.type('Rainy Tuesday')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.lib-open >> text=Rainy Tuesday')
    })
    await step('its lines moved', () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction('sessions', 'readwrite'), s = t.objectStore('sessions'), g = s.getAll(); g.onsuccess = () => s.put({ ...g.result[0], sectorLines: [[1, 2, 3, 4]], sectorFrame: [50.5, 14.25, 0], startLine: [5, 6, 7, 8, 1], lineMode: 'accel' }); t.oncomplete = () => { o.result.close(); ok() } } })))
    const mine = await allKept(page)
    delete mine.social['by:s-3:like:s1']
    delete mine.social['comment:not-mine-0001']
    await page.evaluate(() => {
      window.__most = 0
      const read = Blob.prototype.arrayBuffer
      Blob.prototype.arrayBuffer = function () { window.__most = Math.max(window.__most, this.size); return read.call(this) }
      const f = window.showSaveFilePicker
      window.showSaveFilePicker = (o) => { window.__asked = o; return f(o) }
    })
    const [b, less] = await step('two backups', async () => {
      await openBackingUp(page)
      const said = await text(page, '.soc-sheet'), films = await text(page, '[data-size]')
      expect(/1 recording, .*1 shared lap, 1 comment, 1 goal, 1 club, \d+ marks, 1 setting\./.test(said) && /1 video, /.test(said) && /^about [\d.]+ [MG]B$/.test(films), said)
      await fitsAll(page, (w) => `the backup sheet at ${w}`)
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !document.querySelector('.soc-dialog') && /^Back up/.test(document.activeElement.textContent))
      const whole = await savedBackup(page), asked = await page.evaluate(() => ({ ...window.__asked, most: window.__most }))
      expect(asked.startIn === 'documents' && /^Pacer backup \d{4}-\d\d-\d\d\.pacerbackup$/.test(asked.suggestedName) && asked.most <= 2 ** 20, `the dialog was asked for ${JSON.stringify(asked)}`)
      expect(Math.abs(parseFloat(films.slice(6)) * 1e6 / whole.length - 1) < 0.03, `${films} said, ${whole.length} bytes written`)
      expect(/^Last backup: /.test(await text(page, '.lib-keep .note')), await text(page, '.lib-keep .note'))
      return [whole, await savedBackup(page, { films: false })]
    })
    const inside = readBackup(b), dir = mkdtempSync(join(tmp, 'backup-')), paths = [join(dir, 'whole.pacerbackup'), join(dir, 'less.pacerbackup')]
    expect(sha256(inside.files[`${id}.mp4`]) === mine.files[`${id}.mp4`] && Object.keys(inside.files).length === 2 && inside.laps.length === 1 && inside.laps[0].telemetry.t.length === 801, `in it: ${Object.keys(inside.files)}, ${inside.laps.length} laps`)
    expect(!/sample driver|"handle":\{|"rev"/.test(JSON.stringify(inside.rows)), 'what is not the user\'s is in it')
    expect(Object.keys(readBackup(less).files).join() === `${id}.jpg`, 'a video is in the file without videos')
    ;[b, less].forEach((x, i) => writeFileSync(paths[i], x))
    await step('as a download', async () => {
      await page.evaluate(() => { window.showSaveFilePicker = undefined })
      await openBackingUp(page)
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('.soc-sheet button.primary')]), got = readBackup(readFileSync(await d.path()))
      expect(/^Pacer backup .*\.pacerbackup$/.test(d.suggestedFilename()) && sha256(got.files[`${id}.mp4`]) === mine.files[`${id}.mp4`], `${d.suggestedFilename()}: another file`)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    const other = async (which, f) => { const p = await newPage(), beyond = foreign(p); try { await p.goto(`${p.base}#/library`); await openRestoring(p, paths[which]); const r = await f(p); expect(!p.errors.length && !beyond.length, [...p.errors, ...beyond].join(' | ')); return r } finally { await p.context().close() } }
    const sameAs = (now, what, but = (x) => x) => { const d = firstUnlike(but(mine), but(now)); expect(!d, `${what}: ${d}`) }
    await step('into an empty browser, twice', () => other(0, async (p) => {
      expect(/It holds: 1 recording, .*1 video/.test(await text(p, '[data-holds]')) && /^Will be added: 1 recording/.test(await text(p, '[data-adds]')) && !(await p.$('.bak-differ')) && !(await p.$('[data-left]')), await text(p, '.soc-sheet'))
      await fitsAll(p, (w) => `the restore sheet at ${w}`)
      expect(/^Added: 1 recording/.test(await restoring(p)), 'not restored')
      const all = await allKept(p)
      sameAs(all, 'in the other browser')
      await p.waitForSelector('.lib-open >> text=Rainy Tuesday')
      await openRestoring(p, paths[0])
      expect(/^Nothing to do: all of it is here already/.test(await text(p, '[data-adds]')) && !(await p.$('.soc-sheet button.primary')) && !(await p.$('.bak-differ')), `the second time: ${await text(p, '.soc-sheet')}`)
      await p.click('.soc-sheet >> text=Close')
      sameAs(await allKept(p), 'after the second time')
      await p.goto(`${p.base}?after#/session/${id}`)
      await p.waitForSelector('.soc-session h1')
      await hash(p, `#/lap/${id}`)
      await videoPlays(p)
      expect(await text(p, '.soc-caption') === 'Late at C3 & <b>it</b>', await text(p, '.soc-caption'))
    }))
    await step('without the videos, and then with', () => other(1, async (p) => {
      await restoring(p)
      const all = await allKept(p)
      expect(all.social[`post:${id}`].post.media.line === 'The video was left out of the backup.' && !all.files[`${id}.mp4`] && all.files[`${id}.jpg`] === mine.files[`${id}.jpg`], JSON.stringify(all.social[`post:${id}`].post.media))
      await openRestoring(p, paths[0])
      expect(/^Will be added: 1 video\./.test(await text(p, '[data-adds]')), await text(p, '[data-adds]'))
      await restoring(p)
      sameAs(await allKept(p), 'with the video')
    }))
    return `${(b.length / 1e6).toFixed(1)} MB, 1 MiB of it in memory at a time; ${Object.keys(mine.social).length} records, ${mine.sessions.length} recording and ${Object.keys(mine.files).length} files are the same in an empty browser; again: nothing to do; the videos later; 0 foreign requests`
  },

  // WEB-157. A backup may be anybody's file. One that is cut short, damaged, newer or no backup at all gets one line and changes nothing. In one that is whole,
  // each thing that could do harm is left out and counted: another's files, a sample lap or driver spoken for, a line without end, a recording for a video.
  async 'backup-hostile'(page) {
    const out = foreign(page), dir = mkdtempSync(join(tmp, 'hostile-'))
    await page.goto(`${page.base}#/library`)
    await page.waitForSelector('.lib-keep')
    await putRecs(page, [['social', { id: 'like:s1', at: 5 }]])
    const before = JSON.stringify(await allKept(page)), rows = [['made', Date.UTC(2026, 11, 2)], driveRow(3)], good = pacerbackup([['RECS', '', rows], ['LAPS', '', [lapRow('u-good')]]])
    const flip = (at) => { const b = Buffer.from(good); b[at] ^= 1; return b }, long = Buffer.from(good)
    long.writeBigUInt64LE(2n ** 63n, 24)
    const files = {
      'an empty file': [Buffer.alloc(0), /not a backup/], 'a text': [Buffer.from('my backup '.repeat(9)), /not a backup/], 'a lap file': [pacerlap({ format: 'pacerlap', lap: {}, parts: [] }), /not a backup/],
      'cut in its head': [good.subarray(0, 12), /not a backup/], 'cut in the middle': [good.subarray(0, 900), /cut short/], 'cut between two parts': [good.subarray(0, good.length - 48), /cut short/], 'cut in its hash': [good.subarray(0, good.length - 5), /cut short/],
      'one byte more': [Buffer.concat([good, Buffer.from('x')]), /damaged/], 'one bit turned': [flip(700), /damaged/], 'one bit of its hash turned': [flip(good.length - 1), /damaged/], 'a part of 2^63 bytes': [long, /cut short/], 'no end': [pacerbackup([['RECS', '', rows]], { end: false }), /cut short/],
      'a newer format': [pacerbackup([], { major: 2 }), /newer version/], 'no list': [pacerbackup([['RECS', '', { a: 1 }]]), /damaged/], 'no JSON': [pacerbackup([['RECS', '', '[[1,']]), /damaged/], 'JSON a mile deep': [pacerbackup([['LAPS', '', '['.repeat(5e5)]]), /damaged/],
      '250 000 empty parts': [pacerbackup(Array(250_000).fill(['NONE', '', ''])), /damaged/],
    }
    let i = 0
    for (const [what, [b, says]] of Object.entries(files)) await step(what, async () => {
      const path = join(dir, `${i++}.pacerbackup`)
      writeFileSync(path, b)
      await openRestoring(page, path)
      const line = await text(page, '.soc-sheet .soc-err')
      expect(line && says.test(line) && /^This backup can't be read: [^\n]{8,110}\. Nothing was changed\.$/.test(line) && !(await page.$('.soc-sheet button.primary')), `"${line}"`)
      if (i === 5) await fitsAll(page, (w) => `the line at ${w}`)
      expect(JSON.stringify(await allKept(page)) === before, 'something of it is kept')
      await page.click('.soc-sheet >> text=Close')
      await page.waitForSelector('.soc-dialog', { state: 'detached' })
    })
    const film = readFileSync(clip()[0]), gopro = readFileSync(short()[0]), tags = film.indexOf('udta', 'latin1')
    if (tags > 0) { film.write('free', tags, 'latin1'); film.fill(0, tags + 4, tags - 4 + film.readUInt32BE(tags - 4)) }
    const video = (b) => ({ media: { state: 'ready', video: { bytes: b.length, width: 320, height: 180, durationS: 4, fps: 30, t: [...Array(101).keys()].map((k) => k / 25) }, poster: true } }), friend = (name, more = {}) => ({ source: 'file', by: { id: `f:bo:${name}`, handle: 'bo', name, avatarSeed: 1, homeTrackId: null, bio: '', ...more } })
    const bad = [lapRow('s1'), lapRow('../../x'), lapRow('u-sample', { by: 's-3' }), lapRow('u-both', { source: 'file', by: 's-3' }), lapRow('u-far', { r: 3e6 }), lapRow('u-time', { timeS: 1e300 }), lapRow('u-class', { vehicleClass: '__proto__' }), lapRow('u-line', friend('Bo', { id: 'f:bo\u2028b' })), lapRow('u-nowhere', { trackId: 'u-gone' }), null, 7, { post: null }]
    const wrong = [['social', { id: 'rev', rev: 'x' }], ['social', { id: 'key:x', key: 'x', of: 'y' }], ['social', { id: '~tele:u-good', telemetry: {} }], ['social', { id: 'by:s-1:follow:me' }], ['social', { id: 'constructor:1' }], ['social', { id: 'comment:~u-1-2', comment: { id: '~u-1-2', postId: 's1', text: 'x', createdAt: 1 } }], ['social', { id: 'comment:00000000-0001', comment: { id: '00000000-0001', postId: 's1', text: '\u200b', createdAt: 1 } }],
      ['social', { id: 'track:marrow-bay', track: { id: 'marrow-bay', name: 'Mine now', country: '', lengthM: 900, outline: [[0, 0], [1, 1]] } }], ['social', { id: 'profile', user: { id: 's-1', handle: 'x', name: 'x', avatarSeed: 1, homeTrackId: null, bio: '' } }], ['social', { id: 'challenge:c1', challenge: { title: 'x', trackId: 'tinder-hollow', vehicleClass: 'Junior', startsAt: 5, endsAt: 1, by: 'me' } }],
      ['setting', ['pacer.recent', '9']], ['setting', ['pacer.units', '<b>']], driveRow(4, { id: 'other' }), ['best', { track: 'x', timeS: -1, date: 0, sessionId: 'x' }], ['nothing', {}], 5]
    const path = join(dir, 'mixed.pacerbackup')
    writeFileSync(path, pacerbackup([['RECS', '', [...rows, ...wrong, ['social', { id: 'comment:00000000-0002', comment: { id: '00000000-0002', postId: 's1', text: `<img src=x onerror="window.__ran=1"> Z${'\u0300'.repeat(90)}\u202e`, createdAt: 9e12, evil: 1 } }]]], ['LATR', 'x', 'of a later version'],
      ['LAPS', '', [...bad, lapRow('u-good', { ...video(film), evil: 1 }), lapRow('u-text', video(Buffer.from('x'.repeat(500)))), lapRow('u-gps', video(gopro)), lapRow('f-you', friend('You'))]],
      ['FILE', '../../library.json', '{}'], ['FILE', 's1.mp4', film], ['FILE', 'u-good.mp4', film], ['FILE', 'u-good.jpg', '<svg onload="window.__ran=1">'], ['FILE', 'u-text.mp4', 'x'.repeat(500)], ['FILE', 'u-gps.mp4', gopro]]))
    await step('a whole file with all sorts in it', async () => {
      await openRestoring(page, path)
      expect(/^Will be added: 1 recording, 3 shared laps, 1 lap from a file, 3 videos, 1 comment\./.test(await text(page, '[data-adds]')), await text(page, '.soc-sheet'))
      expect(await text(page, '[data-left]') === `${bad.length + wrong.length + 2} things in it can't be read or belong to nothing here, and are left out.`, `${bad.length + wrong.length + 2}: ${await text(page, '[data-left]')}`)
      expect(/ 2 videos can't be played in this browser and were left out\.$/.test(await restoring(page)), 'the two videos that are none are not told')
      const k = await allKept(page), now = Date.now()
      expect(Object.keys(k.social).filter((x) => x.startsWith('post:')).join() === 'post:f-you,post:u-good,post:u-gps,post:u-text' && Object.keys(k.files).join() === 'u-good.mp4' && k.sessions.length === 1 && !k.pbs.length && k.settings['pacer.units'] === null, `kept: ${Object.keys(k.social)} ${Object.keys(k.files)}`)
      expect(Object.keys(k.social).filter((x) => !x.startsWith('post:')).join() === 'comment:00000000-0002,like:s1' && !/evil/.test(JSON.stringify(k)), `kept: ${Object.keys(k.social)}`)
      const c = k.social['comment:00000000-0002'].comment
      expect(c.createdAt <= now && c.text.endsWith(`Z${'\u0300'.repeat(4)}`) && k.social['post:f-you'].post.by.name === 'A friend' && k.social['post:u-gps'].post.media.state === 'failed' && !k.social['post:u-good'].post.media.poster, JSON.stringify([c, k.social['post:f-you'].post.by, k.social['post:u-gps'].post.media]))
      await page.goto(`${page.base}?seen#/lap/s1`)
      await page.waitForSelector('.soc-comments >> text=onerror')
      await page.goto(`${page.base}?film#/lap/u-good`)
      await videoPlays(page)
      expect(!(await page.evaluate(() => window.__ran)), 'a script of the file has run')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${i} files refused with a line each and nothing changed; of a whole one ${bad.length + wrong.length + 2} things left out and 2 videos that are none; 0 foreign requests`
  },

  // WEB-157. Not enough room. For the backup: the disk's line, the file that was there before is untouched, a new one is not left behind half made. For the restore: whether
  // it is a video or the records that find no room, all is as it was, and a later try does it. What a page left that was closed half-way goes.
  async 'backup-full-disk'(page) {
    const out = foreign(page), film = readFileSync(clip()[0]), tags = film.indexOf('udta', 'latin1')
    if (tags > 0) { film.write('free', tags, 'latin1'); film.fill(0, tags + 4, tags - 4 + film.readUInt32BE(tags - 4)) }
    await page.addInitScript(() => {
      window.__full = ''
      const make = FileSystemFileHandle.prototype.createWritable, put = IDBObjectStore.prototype.put, no = () => { throw new DOMException('full', 'QuotaExceededError') }
      FileSystemFileHandle.prototype.createWritable = async function (o) {
        const w = await make.call(this, o)
        if (window.__full === 'disk' && this.name.endsWith('.pacerbackup')) { let n = 0; const write = w.write.bind(w); w.write = (b) => (n++ ? no() : write(b)) }
        if (window.__full === 'video' && this.name.endsWith('.mp4')) { await w.abort(); return new WritableStream({ write: no }) }
        return w
      }
      IDBObjectStore.prototype.put = function (v) { if (window.__full === 'records' && v.id?.startsWith('post:')) no(); return put.apply(this, arguments) }
    })
    await page.goto(`${page.base}#/library`)
    await page.waitForSelector('.lib-keep')
    await putRecs(page, [['sessions', driveRow(3)[1]]])
    const full = (what) => page.evaluate((w) => (window.__full = w), what), disk = () => page.evaluate(async () => { const d = await navigator.storage.getDirectory(), all = {}; for await (const [n, h] of d.entries()) if (n.endsWith('.pacerbackup')) all[n] = await (await h.getFile()).text(); return all })
    await step('the backup', async () => {
      await full('disk')
      const refused = async () => {
        await openBackingUp(page)
        await page.click('.soc-sheet button.primary')
        const line = await page.waitForSelector('.soc-sheet .soc-err').then((e) => e.textContent())
        expect(line === "The backup couldn't be saved: no space left on the disk.", line)
        await page.click('.soc-sheet >> text=Cancel')
      }
      await refused()
      // Only Chrome has such a dialog, and the `remove` that takes back the file it made; the others download.
      if (browserName === 'chrome') expect(!Object.keys(await disk()).length, `left behind: ${Object.keys(await disk())}`)
      const name = await page.evaluate(async () => { const n = window.__savedAs, w = await (await (await navigator.storage.getDirectory()).getFileHandle(n, { create: true })).createWritable(); window.__full = ''; await w.write('the one before'); await w.close(); window.__full = 'disk'; return n }).catch(async () => { await full(''); throw new Error('no file to write over') })
      await refused()
      expect((await disk())[name] === 'the one before', 'the older backup is not as it was')
      expect(!(await page.evaluate(() => localStorage.getItem('pacer.backup'))), 'a backup that failed counts as one')
    })
    const path = join(mkdtempSync(join(tmp, 'full-')), 'a.pacerbackup'), telemetry = lapRow('x', { n: 401 }).post.trace
    writeFileSync(path, pacerbackup([['RECS', '', [driveRow(5), ['social', { id: 'like:s2', at: 9 }], ['setting', ['pacer.units', 'mph']]]], ['LAPS', '', [{ ...lapRow('u-one', { media: { state: 'ready', video: { bytes: film.length, width: 320, height: 180, durationS: 4, fps: 30, t: [...Array(101).keys()].map((k) => k / 25) } } }), telemetry }]], ['FILE', 'u-one.mp4', film]]))
    const before = JSON.stringify(await allKept(page))
    for (const what of ['video', 'records']) await step(`the restore, no room for the ${what}`, async () => {
      await full(what)
      await openRestoring(page, path)
      await page.click('.soc-sheet button.primary')
      const line = await page.waitForSelector('.soc-sheet .soc-err').then((e) => e.textContent())
      expect(/^The backup couldn't be restored: this browser has no room for it \([\d.]+ MB\)\. Nothing was changed\.$/.test(line), line)
      expect(JSON.stringify(await allKept(page)) === before, `not as it was: ${firstUnlike(JSON.parse(before), await allKept(page))}`)
      await full('')
      await page.click('.soc-sheet >> text=Cancel')
    })
    await step('closed half-way, and then done', async () => {
      await putRecs(page, [['social', { id: '~restoring', laps: ['u-half'], files: ['u-half.mp4', 's1.mp4'].slice(0, 1) }], ['social', { id: '~tele:u-half', telemetry }]])
      await page.evaluate(async () => { const w = await (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })).getFileHandle('u-half.mp4', { create: true })).createWritable(); await w.write('half'); await w.close() })
      await openRestoring(page, path)
      expect(JSON.stringify(await allKept(page)) === before, `not cleared: ${firstUnlike(JSON.parse(before), await allKept(page))}`)
      await restoring(page)
      const k = await allKept(page)
      expect(k.social['~tele:u-one'] && k.social['post:u-one'].post.media.state === 'ready' && k.files['u-one.mp4'] === sha256(film) && !k.social['~restoring'] && k.settings['pacer.units'] === 'mph', JSON.stringify(Object.keys(k.social)))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a full disk: its line, the older backup untouched, nothing left behind; no room for the video or for the records: all as before; a page closed half-way is cleared up after; then it is restored; 0 foreign requests'
  },

  // WEB-157. A backup of an older build, over a browser where things went on: what is missing is added, a best time is the quicker one, and what differs is said and stays
  // until the user says otherwise. A track added here once more under another id is the one track. The quiet line stands only where much would be lost.
  async 'backup-differs'(page) {
    const out = foreign(page), me = (name) => ({ id: 'profile', user: { id: 'me', handle: 'anna_oz', name, avatarSeed: 7, homeTrackId: null, bio: '' } }), said = (text) => ['social', { id: 'comment:00000000-0001', comment: { id: '00000000-0001', postId: 's1', text, createdAt: 5 } }]
    const quiet = async () => { await page.goto(`${page.base}?q=${Math.random()}#/library`); await page.waitForSelector('.lib-keep'); return text(page, '.lib-keep .note') }
    expect(await quiet() === '', 'an empty library asks for a backup')
    await putRecs(page, [...[...Array(9).keys()].map((n) => ['sessions', driveRow(n + 3)[1]]), ['social', me('Anna now')], ['social', { id: 'post:u-same', ...lapRow('u-same', { caption: 'now', trackId: 'u-new' }) }], ...[trackRow('u-new', 'The Bowl', 101), said('now')], ['pbs', { track: 'Known', timeS: 49, date: 5, sessionId: 'GX3000:1:1', rows: [{ key: 'GX3000', timeS: 49, startMs: 1, way: 1, laps: 3 }] }]])
    expect(await quiet() === '', 'nine recordings are not much')
    await putRecs(page, [['sessions', driveRow(12, { title: 'Mine', sectorFrame: [50, 14, 0], startLine: [1, 1, 2, 2, 1] })[1]]])
    expect(await quiet() === 'No backup yet: all of this is in this browser only, and a browser may clear it.', await quiet())
    await fitsAll(page, (w) => `the quiet line at ${w}`)
    const before = await allKept(page), path = join(mkdtempSync(join(tmp, 'older-')), 'older.pacerbackup')
    // As builds before WEB-54, 102, 107 and 113 kept them: no clock, no rows, a like without its time, a lap without telemetry.
    writeFileSync(path, pacerbackup([['RECS', '', [['made', Date.UTC(2026, 11, 2)], driveRow(3, { title: 'First day' }), driveRow(12, { title: 'Then', sectorFrame: [50, 14, 0], startLine: [3, 3, 4, 4, 1], lapCount: 2, lapTimes: [50, 51] }), driveRow(20), ['social', me('Anna then')], said('then'), ['social', { id: 'like:s2' }], trackRow('u-old', 'My track'), ['social', { id: 'goal:time-u-old-Junior-45000', goal: { id: 'time-u-old-Junior-45000', trackId: 'u-old', vehicleClass: 'Junior', targetS: 45, setAt: 5 } }],
      ['best', { track: 'Known', timeS: 48, date: 3, sessionId: 'GX7000:1:1' }]]], ['LAPS', '', [lapRow('u-same', { caption: 'then', trackId: 'u-old' }), lapRow('u-old1', { trackId: 'u-old' })]]]))
    const added = /^Will be added: 1 recording, 1 best time, 1 shared lap, 1 goal, 1 mark\./
    await step('what is here stays', async () => {
      await openRestoring(page, path)
      expect(added.test(await text(page, '[data-adds]')) && await text(page, '.bak-differ legend') === 'Not the same here as in the backup: a lap, your profile, a comment, the name of a recording, the lines of a recording' && await page.isChecked('.bak-differ label:first-of-type input'), await text(page, '.soc-sheet'))
      await fitsAll(page, (w) => `what differs, at ${w}`)
      await restoring(page)
      const k = await allKept(page), s = k.social
      expect(s.profile.user.name === 'Anna now' && s['post:u-same'].post.caption === 'now' && s['comment:00000000-0001'].comment.text === 'now' && k.sessions.find((r) => r.id === driveRow(12)[1].id).title === 'Mine' && k.sessions.find((r) => r.id === driveRow(12)[1].id).startLine[0] === 1, 'something here was written over')
      expect(k.sessions.length === 11 && k.sessions.find((r) => r.id === driveRow(3)[1].id).title === 'First day' && !s['track:u-old'] && s['post:u-old1'].post.trackId === 'u-new' && s['goal:time-u-new-Junior-45000'].goal.trackId === 'u-new' && s['like:s2'], `${Object.keys(s)}`)
      expect(k.pbs[0].timeS === 48 && k.pbs[0].rows.length === 2, JSON.stringify(k.pbs))
      expect(await text(page, '.lib-keep .note').then((t) => /^Last backup: 2 Dec 2026/.test(t)), await text(page, '.lib-keep .note'))
      for (const [id, r] of Object.entries(before.social)) expect(JSON.stringify(s[id]) === JSON.stringify(r), `${id} is another: ${firstUnlike(r, s[id])}`)
    })
    await step("the backup's, asked for", async () => {
      await openRestoring(page, path)
      expect(/^Nothing to do/.test(await text(page, '[data-adds]')), await text(page, '[data-adds]'))
      await page.click('.bak-differ label:nth-of-type(2)')
      await page.waitForSelector('.soc-sheet button.primary')
      await restoring(page)
      const k = await allKept(page), s = k.social
      expect(s.profile.user.name === 'Anna then' && s['post:u-same'].post.caption === 'then' && s['post:u-same'].post.trackId === 'u-new' && s['comment:00000000-0001'].comment.text === 'then' && k.sessions.find((r) => r.id === driveRow(12)[1].id).title === 'Then' && k.sessions.find((r) => r.id === driveRow(12)[1].id).startLine[0] === 3 && k.sessions.find((r) => r.id === driveRow(12)[1].id).lapCount === 2, 'the backup\'s were not taken')
      await openRestoring(page, path)
      expect(/^Nothing to do/.test(await text(page, '[data-adds]')) && !(await page.$('.bak-differ')), `and again: ${await text(page, '.soc-sheet')}`)
      await page.click('.soc-sheet >> text=Close')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'an older build\'s backup: five things added, the best time the quicker one, one track and not two; five that differ stay, and are replaced when asked for; then nothing to do; the quiet line from ten recordings on, and gone with a backup; 0 foreign requests'
  },

  // WEB-157 on WEB-148. A store in the older shape, each trace in its lap's own record, stopped while the traces are being put apart: a backup made then has
  // every lap with its trace. Restored over the same store, with the putting apart going on under it, what was deleted is back and what was changed is the
  // backup's, in laps of both shapes; no trace is lost or left over, and a page that was open all along shows it.
  async 'backup-converting'(page) {
    const out = foreign(page), N = 400, id = (k) => lapId(k)
    await page.context().addInitScript(() => {
      // inOut.ts's `setApart` asks for a moment before each 50 laps; it gets as many as `__go` says.
      window.__go = 3
      const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 1)), kept = []
      window.requestIdleCallback = (f, o) => (o?.timeout !== 1000 ? idle(f, o) : window.__go-- > 0 ? idle(f, o) : (kept.push(f), 0))
      window.__free = () => { window.__go = Infinity; for (const f of kept.splice(0)) f() }
    })
    await page.goto(`${page.base}#/library`)
    await page.waitForSelector('.lib-keep')
    await page.evaluate(seedSocial, { mine: N, others: 0, comments: 40, reactions: 40, recordings: 12, telemetry: false, apart: false })
    const mine = await allKept(page), inStore = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(IDBKeyRange.bound('post:', 'post;')); g.onsuccess = () => { o.result.close(); ok({ inside: g.result.filter((r) => r.post.trace).map((r) => r.post.id), apart: g.result.filter((r) => !r.post.trace).map((r) => r.post.id) }) } } }))
    await page.goto(`${page.base}?half#/library`)
    await page.waitForSelector('.lib-keep')
    const half = await step('stopped half-way', async () => {
      for (let i = 0; i < 200; i++) { const now = await inStore(); if (now.apart.length === 150) return now; await page.waitForTimeout(50) }
      expect(false, `put apart: ${(await inStore()).apart.length}`)
    })
    const own = Object.keys(mine.social).filter((k) => k.startsWith('post:')), b = await step('a backup then', () => savedBackup(page)), laps = readBackup(b).laps
    expect(laps.length === N && laps.every(({ post }) => post.trace?.t.join() === mine.social[`post:${post.id}`].post.trace.t.join()), `${laps.length} laps of ${own.length}, ${laps.filter((l) => !l.post.trace).length} without a trace`)
    expect((await inStore()).inside.length === N - 150, 'it was no longer half-way')
    const [gone, other] = [[half.inside[0], half.apart[0]], [half.inside[1], half.apart[1]]], path = join(mkdtempSync(join(tmp, 'half-')), 'half.pacerbackup')
    writeFileSync(path, b)
    await page.evaluate(([gone, other]) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const t = o.result.transaction('social', 'readwrite'), s = t.objectStore('social'); for (const i of gone) { s.delete(`post:${i}`); s.delete(`~trace:${i}`) }
      for (const i of other) { const g = s.get(`post:${i}`); g.onsuccess = () => s.put({ ...g.result, post: { ...g.result.post, caption: 'said since' } }) }
      s.put({ id: 'rev', rev: 'since' }); t.oncomplete = () => { o.result.close(); ok() } } }), [gone, other])
    const beside = await page.context().newPage()
    await beside.goto(`${page.base}#/lap/${gone[0]}`)
    await beside.waitForSelector("text=That lap isn't here any more.")
    await step('restored meanwhile', async () => {
      await openRestoring(page, path)
      expect(/^Will be added: 2 shared laps/.test(await text(page, '[data-adds]')) && /2 × a lap/.test(await text(page, '.bak-differ legend')), await text(page, '.soc-sheet'))
      await page.click('.bak-differ label:nth-of-type(2)')
      await page.waitForFunction(() => document.querySelector('.bak-differ label:nth-of-type(2) input').checked)
      expect((await inStore()).inside.length === N - 151, 'it was put apart before the restore')
      await Promise.all([restoring(page), page.evaluate(() => window.__free())])
      for (let i = 0; i < 200 && (await inStore()).inside.length; i++) await page.waitForTimeout(50)
      const now = await inStore(), k = await allKept(page)
      expect(!now.inside.length && now.apart.length === N, `${now.inside.length} still inside, ${now.apart.length} apart`)
      // The seed's thirds are its own; the app's are read off the trace, by a restore too.
      const but = (recs) => Object.fromEntries(Object.entries(recs).map(([i, r]) => [i, r.post ? { ...r, post: { ...r.post, sectorsS: 0 } } : r])), d = firstUnlike(but(mine.social), but(k.social))
      expect(!d, `not as it was backed up: ${d}`)
    })
    await step('in a page open all along', async () => {
      await hash(beside, '#/me')
      await beside.waitForSelector('.soc-tile canvas')
      await hash(beside, `#/lap/${gone[0]}`)
      await beside.waitForSelector('.soc-lap .soc-chart canvas')
    })
    await beside.close()
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${N} laps, 150 of them with the trace apart: all in the backup with their traces; two deleted and two changed are as they were, no trace lost or left over, and an open page shows it; 0 foreign requests`
  },

  // WEB-127. The library: every recording opened here, with the day it was driven by the GPS's clock, not its file's date; found by a
  // word, a track and an order; named, the name kept over a reload and a reopen; its files' state; what was shared from it. A
  // click opens it from the cache within the reopen budget, unscanned, over an open session too.
  async 'library-list'(page) {
    const out = foreign(page)
    await countScans(page)
    const names = await threeKept(page)
    await page.goto(`${page.base}?perf&r=1#/library`)
    await listed(page, 3)
    const rows = () => page.$$eval('.lib-list > li', (l) => l.map((e) => ({ name: e.querySelector('.lib-open')?.textContent, when: e.querySelector('.note').textContent.split(' · ')[0], text: e.textContent, best: e.querySelector('.lib-best b').textContent, note: e.querySelector('.lib-best .note')?.textContent })))
    const all = await rows(), date = (e) => Date.parse(e.when)
    await step('order', async () => {
      // slower() was driven two days before the other two, and opened after known()
      expect(date(all[2]) === Math.min(...all.map(date)) && date(all[0]) - date(all[2]) >= 47 * 3600e3 && /4 laps/.test(all[2].text), `newest first by the day driven: ${all.map((r) => r.text).join(' | ')}`)
      await page.selectOption('.lib-bar [aria-label=Order]', 'best')
      const best = (await rows()).map((r) => secs(r.best))
      expect(best.every((v, i) => !i || v >= best[i - 1]), `best lap first: ${best}`)
    })
    const track = names.track
    await step('a track', async () => {
      await page.selectOption('.lib-bar [aria-label=Track]', track)
      const two = await rows()
      expect(two.length === 2 && two[0].note === 'best here' && two[1].note === `+${((secs(two[1].best) - secs(two[0].best)) / 1000).toFixed(3)}`, `at ${track}: ${JSON.stringify(two.map((r) => [r.best, r.note]))}`)
      expect(/^2 of 3 recordings/.test(await text(page, '.lib-count')), await text(page, '.lib-count'))
    })
    await step('a name', async () => {
      const row = page.locator('.lib-list > li').nth(1)
      await row.locator('[data-do=name]').click()
      expect(await page.evaluate(() => document.activeElement.name === 'title' && getSelection().toString().length > 0), 'the name is not ready to be typed over')
      await page.keyboard.type('  Rainy   Tuesday ')
      await page.keyboard.press('Enter')
      await page.waitForFunction(() => [...document.querySelectorAll('.lib-open')].some((b) => b.textContent === 'Rainy Tuesday') && document.activeElement?.dataset.do === 'name')
      await page.keyboard.press('Enter')
      await page.keyboard.type('No')
      await page.keyboard.press('Escape')
      expect(await text(page, '.lib-list > li:nth-child(2) .lib-open') === 'Rainy Tuesday', 'Escape kept the new name')
      await page.selectOption('.lib-bar [aria-label=Track]', '')
      await page.fill('.lib-bar input', 'TUESDAY rainy')
      expect((await rows()).length === 1, `found by its name: ${(await rows()).length}`)
      await page.fill('.lib-bar input', 'nowhere')
      expect(/No recordings match “nowhere”/.test(await text(page, '.soc-library .soc-empty')), await text(page, '.soc-library .soc-empty'))
      for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `nothing found, at ${w}`) }
      await page.click('.soc-library .soc-empty button')
      await listed(page, 3)
    })
    /** From the click to the painted lap table, by the page's own marks, as budgets.mjs has it. */
    const lapsAfter = async () => { await page.waitForFunction(() => window.__pacerPerf()['first-lap'] !== undefined && window.__pacerPerf().reopen !== undefined); return Math.round((await page.evaluate(() => window.__pacerPerf()['first-lap']))) }
    const opened = async (label, from) => step(label, async () => {
      if (from) { await page.goto(`${page.base}?perf&r=${label.length}${from}`); await listed(page, 3) }
      await page.evaluate(() => { document.querySelectorAll('.session').forEach((e) => (e.dataset.old = '1')) })
      await page.click('.lib-open >> text=Rainy Tuesday')
      await page.waitForSelector(`.session:not([data-old]) ${LAPS}, .session ${LAPS}`, { state: 'visible', timeout: 30000 })
      await page.waitForFunction((n) => document.querySelectorAll('section.laps tbody tr').length === n, names.laps[1])
      const ms = await lapsAfter()
      expect(ms < 1000 * throttle, `the lap table ${ms} ms after the click`)
      expect(await page.evaluate(() => window.__scans) === 0, 'the files were scanned again')
      expect(await page.evaluate(() => location.hash) === '#/analyse', 'not at the analysis')
      return ms
    })
    const first = await opened('from the page as it opened', '#/library')
    await step('its name after a reopen', async () => {
      await page.waitForTimeout(500)   // kept again after its first frame
      for (const w of [360, 768, 1100, 1280]) {
        await sized(page, w)
        await fits(page, `the session at ${w}`)   // WEB-124: its strip of figures was 12 px too wide at 768 in the wide font
        for (const font of ['', WIDE]) {
          const [out, lib] = await page.evaluate((f) => {
            const root = document.documentElement, nav = document.querySelector('#nav')
            f ? root.style.setProperty('--font', f) : root.style.removeProperty('--font')
            const seen = [...nav.querySelectorAll('a, button')].filter((e) => e.getClientRects().length)
            const got = [seen.filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent), seen.some((e) => e.textContent === 'Library')]
            root.style.removeProperty('--font')
            return got
          }, font)
          expect(!out.length, `the navigation at ${w}${font && ', a wide font'}: ${out.join()} past the edge`)
          expect(lib === w > 1080, `Library ${lib ? 'in' : 'not in'} the navigation at ${w}`)
        }
      }
      await page.click('#nav >> text=Library')
      await listed(page, 3)
      await page.waitForSelector('.lib-open >> text=Rainy Tuesday')
      expect(/Open now/.test(await page.locator('.lib-list > li', { hasText: 'Rainy Tuesday' }).textContent()), 'the open one is not marked')
    })
    const second = await step('another over the open one', async () => {
      const other = page.locator('.lib-list > li', { hasText: `${names.laps[2]} laps` }).first()
      await other.locator('.lib-open').click()
      await page.waitForFunction((n) => document.querySelectorAll('section.laps tbody tr').length === n, names.laps[2])
      return lapsAfter()
    })
    await step('what was shared, and files that are gone', async () => {
      await page.waitForTimeout(500)
      const { id } = await shareLap(page, 1, { name: 'Lib Oval', who: 'private' })
      await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n, { recursive: true }), 'slower')
      await hash(page, '#/library')
      await listed(page, 3)
      expect(await page.$eval(`.lib-list a[href="#/lap/${id}"]`, (a) => a.textContent) === 'Lap 1', 'the shared lap is not under its recording')
      const state = await page.$$eval('.lib-list > li', (l) => l.map((e) => [e.querySelector('.lib-open').textContent, e.querySelector('[data-files]').dataset.files]))
      expect(state.filter(([, f]) => f === 'here').length === 2 && state.find(([n]) => n === 'Rainy Tuesday')[1] === 'gone', JSON.stringify(state))
      await page.click('.lib-open >> text=Rainy Tuesday')
      await page.waitForSelector('.lib-line')
      expect(/Can't find .*MP4 — drop it again/.test(await text(page, '.lib-line')), await text(page, '.lib-line'))
      for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `#/library at ${w}`) }
      await readable(page, 'the library')
    })
    await step('on the drop screen', async () => {
      await page.goto(`${page.base}?r=9`)
      await page.waitForSelector('#recent .recent-open')
      expect((await page.$$eval('.r-name', (e) => e.map((x) => x.textContent))).includes('Rainy Tuesday'), 'the Recent list has the old name')
      const h = await page.evaluate(() => [document.getElementById('recent').style.minHeight, document.querySelector('.recent-h').offsetHeight])
      expect(h[0] === '174px' && h[1] === 24, `the list's room: ${h}`)
      await page.click('.recent-all')
      await listed(page, 3)
    })
    expect(!out.length, `foreign: ${out}`)
    return `3 recordings by the day driven, "Rainy Tuesday" kept over a reopen, opened in ${first} ms and over another in ${second} ms with no scan; its lap shared, its files missed; 0 foreign requests`
  },

  // WEB-127. Taking one out says what goes and what stays, and can be undone whole; what it says stays does. Past twenty recordings none
  // is lost, and a full store gives up the oldest kept Session, never a recording.
  async 'library-remove'(page) {
    const out = foreign(page)
    const names = await threeKept(page)
    await page.goto(`${page.base}?r=1#/library`)
    await listed(page, 3)
    const row = () => page.locator('.lib-list > li', { hasText: `${names.laps[1]} laps` })
    const id = await row().getAttribute('data-id'), was = await kept127(page)
    await row().locator('[data-do=remove]').click()
    const says = await text(page, '.lib-remove')
    expect(/Goes: its laps and telemetry in this browser \([\d.]+ MB\)/.test(says) && says.includes(`your best time at ${names.track}`), says)
    for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `about to remove, at ${w}`) }
    await page.click('.lib-remove >> text=Keep it')
    await page.waitForFunction(() => document.activeElement?.dataset.do === 'remove')
    await row().locator('[data-do=remove]').click()
    await page.click('.lib-remove >> text=Remove it')
    await page.waitForSelector('.lib-gone')
    const left = await kept127(page)
    expect(!left.sessions[id] && !left.cache.includes(id) && Object.keys(left.sessions).length === 2 && left.pbs === was.pbs, 'it is still in the store, or its best time went')
    expect(await page.evaluate(() => localStorage.getItem('pacer.recent')) === '2', 'the drop screen keeps room for three')
    await step('the focus on Undo', () => page.waitForFunction(() => document.activeElement?.textContent === 'Undo', null, { timeout: 5000 }))
    await page.keyboard.press('Enter')
    await listed(page, 3)
    const back = await kept127(page)
    expect(back.sessions[id] === was.sessions[id] && back.cache.includes(id), 'Undo did not bring it back as it was')
    await step('it opens after Undo', async () => {
      await row().locator('.lib-open').click()
      await page.waitForFunction((n) => document.querySelectorAll('section.laps tbody tr').length === n, names.laps[1], { timeout: 30000 })
      await page.waitForTimeout(500)
    })
    await step('for good', async () => {
      await hash(page, '#/library')
      await listed(page, 3)
      await row().locator('[data-do=remove]').click()
      await page.click('.lib-remove >> text=Remove it')
      await page.waitForSelector('.lib-gone')
      await page.reload()
      await listed(page, 2)
      expect(await page.evaluate(async () => { for await (const _ of (await (await navigator.storage.getDirectory()).getDirectoryHandle('slower')).keys()) return true; return false }), 'the video files went with it')
    })
    await step('more than twenty, and a full store', async () => {
      await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => {
        const tx = o.result.transaction(['sessions', 'cache'], 'readwrite'), s = tx.objectStore('sessions'), c = tx.objectStore('cache'), g = s.getAll(), h = c.getAll()
        h.onsuccess = () => { for (let i = 0; i < 25; i++) { s.put({ ...g.result[0], id: `old${i}`, bytes: i, name: `Old ${i}`, savedAt: 1000 + i, lib: undefined }); c.put({ ...h.result[0], id: `old${i}` }) } }
        tx.oncomplete = () => { o.result.close(); ok() } } }))
      await page.addInitScript(() => {
        let full = 2
        const put = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function (v) { if (this.name === 'cache' && full && full--) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, arguments) }
      })
      await openFrom(page, 'slower')
      const now = await kept127(page)
      expect(Object.keys(now.sessions).length === 28, `${Object.keys(now.sessions).length} recordings of 28`)
      expect(now.cache.length === 26 && !now.cache.includes('old0') && !now.cache.includes('old1'), `${now.cache.length} kept Sessions: ${now.cache}`)
      await page.goto(`${page.base}?r=7`)
      await page.waitForSelector('#recent .recent-open')
      expect(await page.$$eval('.recent-open', (b) => b.length) === 20 && await text(page, '.recent-all') === 'Library (28)', `Recent: ${await text(page, '.recent-all')}`)
    })
    expect(!out.length, `foreign: ${out}`)
    return `"${says.slice(0, 60)}…", undone whole, then for good; 28 recordings kept, the oldest 2 Sessions gone for a full store; 0 foreign requests`
  },

  // WEB-127. What an earlier build kept: a record without the fields the library added, a Session without those later builds added. It is
  // listed by the day its GPS says, compared, named and opened from its cache. An empty library, and one whose store is gone, say so.
  async 'library-old-cache'(page) {
    const out = foreign(page)
    await page.goto(`${page.base}#/library`)
    await page.waitForSelector('.soc-library .soc-empty')
    expect(/No recordings here yet/.test(await text(page, '.soc-library .soc-empty')) && await page.$eval('#nav', (n) => [...n.children].find((a) => a.textContent === 'Library').hidden), 'an empty library, or a way there from everywhere')
    for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `an empty library at ${w}`) }
    await countScans(page)
    const names = await threeKept(page)
    await page.waitForTimeout(300)
    // The record of WEB-20 and no more; two Sessions of before the crossings, the corners, the g-meter and all that was counted since,
    // one of a later build, whose GPS clock alone says that it was driven first.
    await page.evaluate((laps) => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => {
      const tx = o.result.transaction(['sessions', 'cache'], 'readwrite'), s = tx.objectStore('sessions'), c = tx.objectStore('cache'), g = s.getAll(), h = c.getAll()
      const only = (v, keys) => Object.fromEntries(keys.filter((k) => k in v).map((k) => [k, v[k]]))
      g.onsuccess = () => { for (const r of g.result) s.put(only(r, ['id', 'key', 'name', 'date', 'bytes', 'track', 'lapCount', 'fastestS', 'fastestN', 'lapTimes', 'chapters', 'dir', 'savedAt', 'cached'])) }
      h.onsuccess = () => { for (const r of h.result) c.put({ ...r, session: r.session.laps.length === laps ? { ...r.session, stats: { ...r.session.stats, marks: undefined }, thetaB: undefined, alt: undefined } : only(r.session, ['key', 'name', 'bytes', 't', 'mediaT', 'x', 'y', 'dist', 'speed', 'laps', 'track', 'summary', 'raw']) }) }
      tx.oncomplete = () => { o.result.close(); ok() } } }), names.laps[1])
    await page.goto(`${page.base}?perf&r=2#/library`)
    await listed(page, 3)
    const texts = await page.$$eval('.lib-list > li', (l) => l.map((e) => e.textContent))
    expect(new RegExp(`${names.laps[1]} laps`).test(texts[2]), `the one driven first is not last: ${texts.join(' | ')}`)
    await page.locator('.lib-list > li').nth(2).locator('text=Compare').click()
    await step('compared', () => page.waitForSelector('.lib-differ .slower, .lib-differ .faster', { timeout: 15000 }))
    await page.click('text=Back to the library')
    await listed(page, 3)
    await page.locator('.lib-list > li').nth(2).locator('.lib-open').click()
    await page.waitForFunction((n) => document.querySelectorAll('section.laps tbody tr').length === n, names.laps[1], { timeout: 30000 })
    expect(await page.evaluate(() => window.__scans) === 0, 'the old session was scanned again')
    expect(!out.length, `foreign: ${out}`)
    return `an empty library says so; 3 records of the first build listed by the day driven, compared and opened with no scan; 0 foreign requests`
  },

  // WEB-127. A lap of one recording against a lap of another, nothing shared: the difference in words is the Δ at the line and the corner
  // table's last row, and a swap turns its sign. Laps of two layouts, or round opposite ways, get a sentence and no Δ.
  async 'library-compare'(page) {
    const out = foreign(page)
    await watchNames(page)
    const names = await threeKept(page)
    await page.goto(`${page.base}?r=1#/library`)
    await listed(page, 3)
    await page.locator('.lib-list > li', { hasText: `${names.laps[1]} laps` }).locator('text=Compare').click()
    const line = () => text(page, '.lib-differ'), signed = (t) => { const m = t.match(/([\d.]+) s (quicker|slower)/); return Math.round(m[1] * 1000) * (m[2] === 'slower' ? 1 : -1) }
    const read = async () => {
      await page.waitForSelector('.lib-differ .faster, .lib-differ .slower', { timeout: 15000 })
      await page.waitForFunction(() => /Lap[+−]/.test(document.querySelector('.soc-corners tbody tr:last-child')?.textContent), null, { timeout: 15000 })
      await page.focus('.soc-chart')
      await page.keyboard.press('End')
      await page.waitForFunction(() => +document.querySelector('.soc-chart').ariaValueNow === +document.querySelector('.soc-chart').ariaValueMax)
      const said = signed(await line()), delta = thouOf((await text(page, '.soc-legend b')).match(/Δ ([+−][\d.]+)/)[1]), row = thouOf(await text(page, '.soc-corners tbody tr:last-child td'))
      expect(Math.abs(said - delta) <= 1 && Math.abs(said - row) <= 1, `in words ${said} ms, Δ at the line ${delta}, the corners' sum ${row}`)
      return said
    }
    const a = await step('the slower day against the best', read)
    const [ta, tb] = [await line(), await page.$$eval('.lib-sides select', (s) => s.map((x) => x.selectedOptions[0].textContent))]
    expect(a > 0 && tb.length === 4, `${ta}; ${tb}`)
    await drawn(page, '.soc-lap-map canvas', 8, 'the map')
    await drawn(page, '.soc-lap-chart canvas', 8, 'the chart')
    for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `two laps of mine at ${w}`); await namesOff(page, `two laps of mine at ${w}`) }
    await readable(page, 'two laps of mine')
    await page.click('text=Swap the two')
    await page.waitForFunction((t) => { const e = document.querySelector('.lib-differ'); return e && e.textContent !== t }, ta)
    expect(await step('swapped', read) === -a, 'the swap did not turn the sign')
    await step('another lap, kept by the address', async () => {
      const lap = page.locator('.lib-sides [aria-label="Compared with: lap"]'), was = await line()
      await lap.selectOption({ index: (await lap.evaluate((s) => s.selectedIndex)) ? 0 : 1 })
      await page.waitForFunction((t) => document.querySelector('.lib-differ')?.textContent !== t, was)
      const now = await line()
      await page.reload()
      await page.waitForSelector('.lib-differ')
      expect(await line() === now, `after a reload: ${await line()}, not ${now}`)
    })
    // The same circuit made another by hand: half as long again one way, then driven the other way round, then begun elsewhere.
    const odd = await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => {
      const tx = o.result.transaction(['sessions', 'cache'], 'readwrite'), s = tx.objectStore('sessions'), c = tx.objectStore('cache'), g = s.getAll(), h = c.getAll()
      g.onsuccess = () => { h.onsuccess = () => {
        const r = g.result.find((x) => x.track), v = h.result.find((x) => x.id === r.id)
        const put = (name, bytes, edit) => { const x = structuredClone(v.session); edit(x); s.put({ ...r, id: name, name, title: name, bytes, lib: undefined }); c.put({ ...v, id: name, session: x }) }
        const turn = (x, f) => { for (const l of x.laps) { const [i, n] = [l.startIdx, l.endIdx - l.startIdx + 1], cut = [x.x.slice(i, i + n), x.y.slice(i, i + n)]; for (let k = 0; k < n; k++) { const j = f(k, n); x.x[i + k] = cut[0][j]; x.y[i + k] = cut[1][j] } } delete x.lapEdges }
        put('Long layout', 1, (x) => { for (let i = 0; i < x.x.length; i++) { x.x[i] *= 1.8; x.dist[i] *= 1.4 } for (const l of x.laps) l.distanceM *= 1.4; delete x.lapEdges })
        put('Backwards', 2, (x) => turn(x, (k, n) => n - 1 - k))
        put('Other line', 3, (x) => turn(x, (k, n) => (k + (n >> 2)) % n))
        tx.oncomplete = () => { o.result.close(); ok(true) } } } } }))
    expect(odd, 'no odd ones')
    const said = []
    for (const [name, want] of [['Long layout', /two different layouts: \d+ m round, and \d+ m/], ['Backwards', /opposite ways/], ['Other line', /one circuit timed from two different places/]]) {
      await step(name, async () => {
        await page.goto(`${page.base}?r=${name.length}#/library`)
        await listed(page, 6)
        await page.locator('.lib-list > li', { hasText: names.track, has: page.locator('.lib-open', { hasText: /^GX/ }) }).first().locator('text=Compare').click()
        await page.waitForSelector('.lib-differ')
        const pick = page.locator('.lib-sides [aria-label="Compared with: recording"]')
        expect(!/Same layout/.test(await pick.locator('optgroup', { hasText: name }).getAttribute('label')), 'offered as the same layout')
        await pick.selectOption({ label: await pick.locator('option', { hasText: name }).textContent() })
        await page.waitForFunction(() => /no Δ/i.test(document.querySelector('.lib-differ')?.textContent))
        expect(want.test(await line()) && !(await page.$('.soc-chart, .soc-corners')), `${await line()}, or a Δ all the same`)
        await page.waitForFunction(() => document.querySelectorAll('.lib-apart canvas').length === 2)
        if (name === 'Long layout') for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `two layouts at ${w}`) }
        said.push(name)
      })
    }
    await step('best at the track, layouts apart', async () => {
      await page.goto(`${page.base}?r=77#/library`)
      await listed(page, 6)
      await page.selectOption('.lib-bar [aria-label=Track]', names.track)
      await page.waitForFunction(() => [...document.querySelectorAll('.lib-best .note')].filter((e) => e.textContent === 'another layout').length >= 1)
    })
    await step('one that is not there', async () => {
      await hash(page, '#/library/compare/nope.3')
      await page.waitForSelector('.soc-study .soc-empty')
    })
    expect(!out.length, `foreign: ${out}`)
    return `${ta} Its Δ and its corners say the same, swapped the opposite; no Δ for ${said.join(', ')}; 0 foreign requests`
  },

  // WEB-127. Pacer installed: a manifest Chrome takes with no complaint, its pictures the sizes they say, all of it there offline; an MP4 the
  // system opens is a drop with its handles kept, over an open session too, held under an export; a lap file opens; a shortcut moves the page,
  // the bare address does not. The offer to install is kept for the one button on Me. No share_target: without its worker a share would be a request with the video in it.
  async 'install-app'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      Object.defineProperty(window, 'launchQueue', { value: { setConsumer: (f) => { window.__launch = f } } })
    })
    await page.goto(page.base)
    const cdp = browserName === 'chrome' ? await page.context().newCDPSession(page) : null
    await page.waitForSelector('link[rel=manifest]', { state: 'attached' })
    const m = await cdp?.send('Page.getAppManifest'), app = m ? JSON.parse(m.data) : await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json())
    expect(!m?.errors.length, `the manifest: ${JSON.stringify(m?.errors)}`)
    expect(!('share_target' in app), 'a share_target: its files would go to the server where no worker answers')
    const bad = await page.evaluate(async (icons) => (await Promise.all(icons.map(async (i) => { const b = await createImageBitmap(await (await fetch(i.src)).blob()); return `${b.width}x${b.height}` === i.sizes ? null : `${i.src} is ${b.width}x${b.height}` }))).filter(Boolean), [...app.icons, ...app.shortcuts.flatMap((s) => s.icons)])
    expect(!bad.length, bad.join())
    const errors = ((await cdp?.send('Page.getInstallabilityErrors'))?.installabilityErrors ?? []).map((e) => e.errorId).filter((e) => e !== 'in-incognito')
    expect(!errors.length, `not installable: ${errors}`)
    await page.waitForFunction(() => window.__launch)
    await keepIn(page, 'known', known())
    await keepIn(page, 'gp', gp())
    const launch = (dir, targetURL) => page.evaluate(async ([dir, targetURL]) => {
      const files = []
      if (dir) for await (const h of (await (await navigator.storage.getDirectory()).getDirectoryHandle(dir)).values()) files.push(h)
      window.__launch({ files, targetURL: new URL(targetURL, document.baseURI).href })
    }, [dir, targetURL])
    await step('a recording', async () => {
      await launch('known', './#/analyse')
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await page.waitForFunction(() => localStorage.getItem('pacer.recent') === '1')
      const [r] = await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => { o.result.close(); ok(g.result.map((x) => x.chapters.map((c) => !!c.handle))) } } }))
      expect(r.length === known().length && r.every(Boolean), `its handles were not kept: ${r}`)
    })
    await step('another, over the open one', async () => {
      const was = await text(page, '.track-name')
      await launch('gp', './#/analyse')
      await page.waitForFunction((t) => { const e = document.querySelector('.track-name'); return e && e.textContent !== t }, was, { timeout: 30000 })
      await page.waitForSelector(LAPS)
    })
    await step('a lap file, and shortcuts', async () => {
      const p = await newPage(), path = join(tmp, `launch-${Date.now()}.pacerlap`)
      try {
        await lapToSave(p, gp(), { caption: 'launched' })
        await p.evaluate(() => { window.showSaveFilePicker = undefined })
        writeFileSync(path, await download(p))
      } finally { await p.context().close() }
      await keepIn(page, 'lap', [path])
      await hash(page, '#/tracks')
      await launch('lap', './')
      await page.waitForFunction(() => document.querySelector('#lapnote') || /^#\/lap\//.test(location.hash))
      await page.waitForFunction(() => /^#\/lap\//.test(location.hash), null, { timeout: 10000 })
      await launch(null, './#/library')
      await page.waitForSelector('.soc-library h1')
      await launch(null, './')
      await page.waitForTimeout(200)
      expect(await page.evaluate(() => location.hash) === '#/library', 'opening the app again left the page')
    })
    if (browserName !== 'chrome') {   // no question to ask there: Safari's own menu is named, and Firefox has none
      await hash(page, '#/me')
      await page.waitForSelector('.soc-profile, .soc-panel')
      expect(!(await page.$('.soc-install button')) && !!(await page.$('.soc-install')) === (browserName === 'webkit'), 'a button that asks nothing')
    } else await step('the entry on Me', async () => {
      await hash(page, '#/me')
      await more(page)
      const b = '.soc-install button'
      await page.waitForSelector(b)
      await page.click(b)
      await page.waitForFunction(() => /own menu/.test(document.querySelector('.soc-install .note').textContent))
      const shown = await page.evaluate(() => {
        const e = new Event('beforeinstallprompt', { cancelable: true })
        window.__asked = 0
        e.prompt = async () => { window.__asked++ }
        e.userChoice = Promise.resolve({ outcome: 'accepted' })
        dispatchEvent(e)
        return [e.defaultPrevented, window.__asked]
      })
      expect(shown[0] && shown[1] === 0, 'the browser asks by itself')
      await page.click(b)
      await page.waitForFunction(() => /^Installed/.test(document.querySelector('.soc-install .note').textContent))
      expect(await page.evaluate(() => window.__asked) === 1, 'not asked once')
      for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `Me with the entry at ${w}`) }
    })
    await step('offline', async () => {
      await until(page, async () => (await navigator.serviceWorker?.getRegistration())?.active?.state === 'activated' && !!navigator.serviceWorker.controller, 'no service worker')
      await page.context().setOffline(true)
      await page.goto(`${page.base}#/library`).catch(() => {})
      await page.reload()
      await listed(page, 2)
      const got = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]').href, m = await (await fetch(l)).json(); return (await Promise.all(m.icons.map((i) => fetch(new URL(i.src, l)).then((r) => r.ok)))).every(Boolean) })
      expect(got, 'the manifest or an icon is not there offline')
      await page.context().setOffline(false)
    })
    expect(!out.length, `foreign: ${out}`)
    return `${app.icons.length} icons, ${app.file_handlers.length} kinds of file, ${app.shortcuts.length} shortcuts; an MP4 opens with its handles kept, over an open session too; a lap file opens; asked to install once, at the button; there offline; 0 foreign requests`
  },

  // WEB-132. Watch, and the world changing under it: the next lap's driver blocked in another tab takes the next lap away and not
  // the one in sight; a lap edited elsewhere says so when it is come back to; a comment written there is counted at once.
  async 'watch-meanwhile'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?w') === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { track: 'Tinder Hollow', caption: 'As shared' })
    await hash(page, '#/')
    await page.waitForSelector(`.soc-watch[href="#/watch/${id}"]`)
    const ids = (c) => ({ id: c.querySelector('.soc-watch').hash.slice('#/watch/'.length), by: c.querySelector('.soc-who').hash, go: c.querySelector('.soc-thumb').hash })
    await hash(page, '#/?video=1')
    await page.waitForFunction((x) => location.hash === '#/?video=1' && document.querySelector('.soc-card') && !document.querySelector(`.soc-watch[href="#/watch/${x}"]`), id)
    const films = (await everyCard(page, ids)).map((c) => c.id)
    await hash(page, '#/')
    await page.waitForFunction((x) => { scrollTo(0, 0); return document.querySelector(`.soc-watch[href="#/watch/${x}"]`) }, id)
    const cards = await everyCard(page, ids), film = (c) => films.includes(c.id)
    const j = cards.findIndex((c, k) => film(c) && k > 2 && [1, 2].every((d) => cards[k - d].by !== c.by) && !film(cards[k - 1]) && cards[k + 1])
    expect(films.length < cards.length && j > 0, `no lap with a video after two by others: ${films.length} of ${cards.length}`)
    const sight = () => page.evaluate(() => document.querySelector('.w-lap:not([inert])')?.dataset.id), rested = (id) => page.waitForFunction((x) => location.hash === `#/watch/${x}` && document.querySelector(`.w-lap[data-id="${x}"]:not([inert]) .w-who button:not(.none)`), id)
    await step('the next one gone', async () => {
      await toCard(page, cards[j - 2].go)
      await page.click(`.soc-watch[href="#/watch/${cards[j - 2].id}"]`)
      await rested(cards[j - 2].id)
      const other = await page.context().newPage()
      await other.goto(`${page.base}#/${cards[j].by.slice(2)}`)
      await other.waitForSelector('.soc-profile')
      await moderate(other, '.soc-profile .soc-more-act')
      await other.click('.soc-mod li button:has-text("Block")')
      await other.click('.soc-mod li button:has-text("for sure?")')
      await other.waitForSelector('.soc-profile >> text=Blocked')
      await other.close()
      await page.keyboard.press('ArrowDown')
      await rested(cards[j - 1].id)
      await page.waitForTimeout(700)
      expect(await sight() === cards[j - 1].id, `the lap in sight went, not the one after it: ${await sight()}`)
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((x) => document.querySelector('.w-lap:not([inert])')?.dataset.id !== x, cards[j - 1].id)
      expect(await sight() !== cards[j].id, 'a blocked driver\'s lap is still there')
    })
    await step('edited elsewhere', async () => {
      await hash(page, `#/watch/${id}`)
      const facts = `.w-lap[data-id="${id}"]:not([inert])`
      await page.waitForSelector(`${facts} >> text=As shared`)
      await page.waitForFunction((x) => location.hash === `#/watch/${x}`, id)
      const other = await page.context().newPage(), cls = /Shifter/.test(await text(page, `${facts} .soc-tags`)) ? 'Junior' : 'Shifter'
      await other.goto(`${page.base}#/lap/${id}`)
      await more(other)
      await other.click('.soc-lap-head .soc-acts >> text=Edit…')
      await other.waitForSelector('.soc-dialog input')
      await other.fill('.soc-dialog input', 'Said anew')
      await other.locator('.soc-dialog select').nth(0).selectOption(cls)
      await other.click('.soc-dialog >> text="Save"')
      await other.waitForFunction(() => document.querySelector('.soc-lap .soc-caption')?.textContent === 'Said anew')
      await other.close()
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((x) => location.hash !== `#/watch/${x}`, id)
      await page.keyboard.press('ArrowUp')
      await page.waitForSelector(`${facts} >> text=Said anew`, { timeout: 5000 })
      expect((await text(page, `${facts} .soc-tags`)).includes(cls), `its class is still ${await text(page, `${facts} .soc-tags`)}`)
    })
    await step('a comment counted', async () => {
      const n = `.w-lap[data-id="${id}"] .w-say`, had = +(await text(page, n))
      await page.click(n)
      await page.fill('.w-side input', 'counted')
      await page.keyboard.press('Enter')
      await page.waitForSelector('.w-side .soc-comments >> text=counted')
      await page.waitForFunction(([s, k]) => +document.querySelector(s).textContent === k, [n, had + 1], { timeout: 3000 })
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'the next lap\'s driver blocked in another tab: the lap in sight stays, theirs goes; another caption and class are there on the way back; a comment is counted; 0 foreign requests'
  },

  // WEB-134. Watch, and an answer that comes late or not at all: a Follow answered once the reader is on the next lap leaves that one
  // what it is; the class record, which could not be had, is asked for again when the scroll rests on a lap.
  async 'watch-late-answers'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      // The leaderboard fails, as a server's may: this browser's own does not, so its counting is made to; not what it waits for, which WebKit names in the stack too.
      const real = Array.prototype.filter
      window.__fail = true
      Array.prototype.filter = function (...a) { if (window.__fail && new Error().stack.split('\n').some((l) => /\bleaderboard\b/.test(l) && !/\basync\b/.test(l))) { window.__failed = true; throw new Error('no answer') } return real.apply(this, a) }
      // The next look into the social store waits for `__go`.
      const one = IDBObjectStore.prototype.get, gate = new Promise((ok) => (window.__go = ok))
      IDBObjectStore.prototype.get = function (...a) {
        const r = one.apply(this, a)
        if (!window.__hold || a[0] !== 'rev') return r
        window.__hold = false
        Object.defineProperty(r, 'onsuccess', { set: (f) => r.addEventListener('success', (e) => { window.__held = true; gate.then(() => f.call(r, e)) }) })
        return r
      }
    })
    await page.goto(page.base)
    const cards = await everyCard(page, (c) => ({ id: c.querySelector('.soc-watch').hash.slice('#/watch/'.length), by: c.querySelector('.soc-who').hash, behind: !!c.querySelector('.soc-gap') }))
    const a = cards.find((c) => c.behind)
    expect(a, `no lap behind its record: ${JSON.stringify(cards.slice(0, 4))}`)
    const button = (id) => `.w-lap[data-id="${id}"]:not([inert]) .w-who button:not(.none)`, rested = (id) => page.waitForFunction(([x, s]) => location.hash === `#/watch/${x}` && document.querySelector(s), [id, button(id)])
    // Not page.click: where it has to try again it scrolls the button to another place, and so goes on to the next lap.
    const press = (sel) => page.$eval(sel, (b) => b.click())
    const gap = () => page.$eval('.w-bar input', (i) => /to the class record/.test(i.ariaValueText ?? i.getAttribute('aria-valuetext')))
    await hash(page, `#/watch/${a.id}`)
    await rested(a.id)
    await page.waitForFunction(() => window.__failed)
    expect(!(await gap()), 'a gap to a record nobody told')
    await step('Follow, answered on the next lap', async () => {
      await page.evaluate(() => { window.__hold = true })
      await press(button(a.id))
      await page.waitForFunction(() => window.__held)
      await page.keyboard.press('ArrowDown')
      await page.waitForFunction((x) => { const l = document.querySelector('.w-lap:not([inert])'); return l?.dataset.id !== x && location.hash === `#/watch/${l?.dataset.id}` && l.querySelector('.w-who button:not(.none)') }, a.id)
      await page.evaluate(() => window.__go())
      await page.waitForFunction(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAllKeys(); g.onsuccess = () => { o.result.close(); ok(g.result.some((k) => k.startsWith('follow:'))) } } }))
      // What is asked after it is answered after it.
      await press('.w-lap:not([inert]) .soc-acts button')
      await page.waitForSelector('.w-lap:not([inert]) .soc-acts button[aria-pressed=true]')
      await page.waitForTimeout(100)
      expect(await page.$('.w-lap:not([inert]) .w-who button:not(.none)'), 'the lap in sight lost what is known of it')
    })
    await step('the record again', async () => {
      await page.evaluate(() => { window.__fail = false })
      await page.keyboard.press('ArrowUp')
      await rested(a.id)
      await page.waitForFunction(() => /to the class record/.test(document.querySelector('.w-bar input').getAttribute('aria-valuetext')), null, { timeout: 5000 })
      expect(await text(page, button(a.id)) === 'Following', 'whom I followed is not followed')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a Follow answered a lap later changes nothing there, and is there on the way back; a class record that failed is had at the next rest; 0 foreign requests'
  },

  // WEB-134. The start clears up after a page that was closed between a clip's file and its record, once Home has long been there: a
  // file of no lap goes, and a sample lap's stays. Nothing of it is fetched before.
  async 'storage-cleanup'(page) {
    const out = foreign(page), asked = []
    page.on('request', (r) => asked.push(r.url()))
    await page.goto(`${page.base}#/analyse`)
    const files = () => page.evaluate(async () => { const n = []; for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })).keys()) n.push(k); return n.sort().join() })
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
      for (const n of ['u-nobody.mp4', 'u-nobody.jpg', 's7.mp4']) { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write('left'); await w.close() }
    })
    await page.clock.install({ time: Date.now() + 2 * 36e5 })
    await page.goto('about:blank')
    await page.goto(page.base)
    await page.waitForSelector('.soc-card')
    expect(!asked.some((u) => /\/inOut-/.test(u)) && await files() === 's7.mp4,u-nobody.jpg,u-nobody.mp4', `it began with the page: ${await files()}`)
    await page.clock.fastForward(11_000)
    for (let i = 0; i < 100 && await files() !== 's7.mp4'; i++) await new Promise((ok) => setTimeout(ok, 100))
    expect(await files() === 's7.mp4', `left: ${await files()}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'two files of no lap gone 10 s after Home was there, none fetched for it before; a sample lap\'s video stays; 0 foreign requests'
  },

  // WEB-132. Two things asked at once, with answers that take a while: a note added while another is deleted, and Undo pressed twice.
  async 'social-slow-answers'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [rec, by] = await page.$eval('.soc-board tbody tr', (r) => [r.querySelector('a[href^="#/lap/"]').hash.slice(6), r.querySelector('a[href^="#/u/"]').hash.slice(4)])
    const notes = () => page.$$eval('.soc-notes [data-id] > p', (l) => l.map((x) => x.firstChild.data).join())
    const said = (t) => page.waitForFunction((x) => [...document.querySelectorAll('.soc-notes [data-id] > p')].map((e) => e.firstChild.data).join() === x, t)
    const at = async (latency) => { await page.goto(`${page.base}?social-as=${by}&social-latency=${latency}#/learn/${rec}`); await page.waitForSelector('.soc-notes input') }
    const add = async (t) => { await page.fill('.soc-notes input', t); await page.press('.soc-notes input', 'Enter') }
    await at(0)
    await add('the first')
    await said('the first')
    await at(500)
    await said('the first')
    await step('one added while another goes', async () => {
      await add('the second')
      await page.click('.soc-notes >> text="Delete"')
      await page.waitForFunction(() => [...document.querySelectorAll('.soc-notes [data-id] > p')].some((e) => e.firstChild.data === 'the second'))
      await page.waitForTimeout(700)
      expect(await notes() === 'the second', `on the page: ${await notes()}`)
    })
    await step('Undo, twice', async () => {
      const told = await page.evaluate(async () => {
        const said = new Set(), b = document.querySelector('.soc-notes .soc-toast button'), t0 = performance.now()
        b.click()
        for (let again = false; performance.now() - t0 < 2000; await new Promise((ok) => requestAnimationFrame(ok))) {
          if (!again && performance.now() - t0 > 150) { again = true; b.click() }
          said.add(document.querySelector('.soc-notes .soc-toast').textContent)
        }
        return [...said]
      })
      await page.waitForFunction(() => document.querySelectorAll('.soc-notes [data-id]').length === 2)
      expect(told.join('|') === 'Note deleted.Undo|', `it is on its way back, and the page says ${JSON.stringify(told)}`)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a note added while another was being deleted: the one there, the other gone; Undo pressed twice brings back once and complains of nothing; 0 foreign requests'
  },

  // WEB-132. A goal that my best beats already (a lap shared before it, moved into its class since) is not said to be missed by less
  // than nothing; and a home track that is gone leaves the form of a new goal on a track there is.
  async 'social-goal-behind'(page) {
    const out = foreign(page)
    expect(await open(page, gp(), '?b') === 'laps', 'no laps')
    const { id } = await shareLap(page, 2, { name: 'Goal Oval' })
    await hash(page, `#/lap/${id}`)
    await page.waitForSelector('.soc-lap-head')
    const was = await text(page, '.soc-tags .soc-tag'), cls = was === 'Shifter' ? 'Junior' : 'Shifter'
    await hash(page, '#/me?goals')
    await page.waitForSelector('.soc-goal-new select')
    await page.selectOption('.soc-goal-new label:nth-child(1) select', { label: 'Goal Oval' })
    await page.selectOption('.soc-goal-new label:nth-child(2) select', cls)
    await page.fill('.soc-goal-new input', '9:59')
    await page.click('.soc-goal-new button')
    await page.waitForSelector('.soc-goals > li')
    await hash(page, `#/lap/${id}`)
    await more(page)
    await page.click('.soc-lap-head .soc-acts >> text=Edit…')
    await page.waitForSelector('.soc-dialog input')
    await page.locator('.soc-dialog select').nth(0).selectOption(cls)
    await page.click('.soc-dialog >> text="Save"')
    await page.waitForFunction((c) => [...document.querySelectorAll('.soc-lap-what .soc-tag')].some((t) => t.textContent === c), cls)
    await step('quicker already', async () => {
      await hash(page, '#/me?goals')
      await page.waitForFunction(() => document.querySelector('.soc-goals > li') && !document.querySelector('.soc-goals [aria-busy=true]'))
      const said = await text(page, '.soc-goals > li')
      expect(/quicker than that already/.test(said) && !/left from|−/.test(said), `the goal says: ${said}`)
      await fitsAll(page, (w) => `the goal at ${w}`)
    })
    await step('a home track that is gone', async () => {
      await hash(page, '#/me')
      await page.click('.soc-profile-head >> text=Edit profile')
      const home = page.locator('.soc-profile label', { hasText: 'Home track' }).locator('select')
      await home.waitFor()
      await home.selectOption({ label: 'Goal Oval' })
      await page.click('.soc-profile >> text="Save"')
      await page.waitForSelector('.soc-profile-head >> text=Goal Oval')
      await hash(page, '#/me?privacy')
      await page.click('.soc-privacy button >> text=Delete everything I shared')
      await page.click('text=Delete it all for good?')
      await page.waitForSelector('text=Deleted: 1 lap')
      await hash(page, '#/me?goals')
      await page.waitForSelector('.soc-goal-new select')
      expect(await page.$eval('.soc-goal-new select', (s) => s.selectedIndex >= 0 && s.value), 'the form is on no track')
      await page.fill('.soc-goal-new input', '9:59')
      await page.click('.soc-goal-new button')
      await page.waitForSelector('.soc-goals > li')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a goal my best beats already says so, with nothing left to look for; after the home track went, the form is on one there is; 0 foreign requests'
  },

  // WEB-133. A chunk that does not come: once, and nothing is said, the page is there a moment later, with its style; twice, and
  // one line says so. And a page left with chunks under way (WebKit refuses them all then) shows and logs no failure.
  async 'chunk-again'() {
    const page = await newPage(site.url, { serviceWorkers: 'block' }), out = foreign(page)
    const failing = async (name, times) => {
      const hits = { n: 0 }
      await page.unrouteAll()
      await page.route((u) => u.pathname.includes(`/assets/${name}`), (r) => (++hits.n <= times ? r.fulfill({ status: 503, body: '' }) : r.continue()))
      return hits
    }
    /** Every line that said something did not load, however briefly. */
    const watched = () => page.addInitScript(() => { window.__said = []; new MutationObserver(() => { const l = document.querySelector('.soc-failed, .error')?.textContent; if (l && window.__said.at(-1) !== l) window.__said.push(l) }).observe(document, { subtree: true, childList: true }) })
    const said = () => page.evaluate(() => window.__said)
    try {
      await watched()
      for (const [what, name] of [['its script', 'TrackPage-'], ['its style', 'TrackPage-']]) await step(`${what}, once`, async () => {
        const kind = what === 'its script' ? '.js' : '.css', hits = { n: 0 }
        await page.unrouteAll()
        await page.route((u) => u.pathname.includes(`/assets/${name}`) && u.pathname.endsWith(kind), (r) => (++hits.n === 1 ? r.fulfill({ status: 503, body: '' }) : r.continue()))
        await page.goto(`${page.base}?${kind.slice(1)}#/`)
        await page.waitForSelector('.soc-card')
        await hash(page, '#/track/tinder-hollow')
        await page.waitForSelector('.soc-board tbody tr')
        // The second time may be out of Firefox's memory, which no route sees; that it came is asked below.
        expect(hits.n >= (browserName === 'firefox' ? 1 : 2) && !(await said()).length, `asked for ${hits.n} times; said: ${await said()}`)
        expect(await page.evaluate((n) => [...document.styleSheets].some((s) => s.href?.includes(`/assets/${n}`) && s.cssRules.length), name), 'the page is there without its style')
      })
      await step('never', async () => {
        const hits = await failing('Records-', Infinity)
        await page.goto(`${page.base}?never#/records`)
        await page.waitForSelector('.soc-failed')
        await page.waitForTimeout(700)
        expect(hits.n >= 2 && (await said()).length === 1 && await page.$$eval('.soc-failed', (l) => l.length) === 1 && /didn't load/.test((await said())[0]), `asked for ${hits.n} times; said: ${await said()}`)
      })
      // WEB-144: a part of a page takes the page's title from it no more; in place of the page it still gives its own.
      await step('a part of a lap\'s page, never', async () => {
        expect(/didn't load/.test(await page.title()), `in place of a page: "${await page.title()}"`)
        await failing('Comments-', Infinity)
        await page.goto(`${page.base}?part#/lap/s1`)
        await page.waitForSelector('.soc-lap .soc-failed')
        const [h1, title] = await page.evaluate(() => [document.querySelector('.soc-lap h1').textContent, document.title])
        expect(!/didn't load/.test(title) && /at .+ — Pacer$/.test(title), `the lap's page is titled "${title}", its heading is "${h1}"`)
      })
      await step('a part of the analysis, never', async () => {
        await failing('Stats-', Infinity)
        expect(await open(page, gp(), '?stats') === 'laps', 'no laps')
        await page.waitForSelector('.live .error')
        expect(await text(page, '.live .error') === "A part of this page didn't load — reload it." && await lapCount(page) > 3, `it says: ${await text(page, '.live .error')}`)
      })
      await step('left under way', async () => {
        await page.unrouteAll()
        await page.goto(`${page.base}?left#/`)
        await page.waitForSelector('.soc-card')
        await page.route((u) => /\/assets\/(Activity|Profile|Explore)-/.test(u.pathname), async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => {}) })
        const told = []
        page.on('console', (m) => told.push(m.text()))
        // What the page says between the reload's start and its end is in no later document: the console has it.
        await page.evaluate(() => { new MutationObserver(() => { const l = document.querySelector('.soc-failed')?.textContent; if (l) console.log(`shown: ${l}`) }).observe(document, { subtree: true, childList: true }); location.hash = '#/activity' })
        await page.waitForTimeout(150)
        await page.reload()
        await page.waitForSelector('.soc-activity, .soc h1')
        const bad = told.filter((t) => /^shown|module|preload|No http/i.test(t))
        expect(!bad.length, `told on the way out: ${bad.join(' | ')}`)
      })
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return 'a script and a style that failed once: nothing said, the page there with its style; one that never comes: one line; a part of the analysis: one line, the laps stay; a page left under way says nothing; 0 foreign requests'
    } finally { await page.context().close() }
  },

  // WEB-137. What is typed stays, however late the answers come (`?social-latency`) and wherever the page goes for them: the heading takes the
  // focus before anybody can have a field; one's own page shows no form that is taken away again; words not sent are there after
  // the way to sign in and back, and what is typed while something is on its way is not wiped by its answer.
  async 'social-typed-stays'(page) {
    const out = foreign(page), late = (h) => page.goto(`${page.base}?social-latency=500${h}`), box = '.soc-say input[aria-label="Add a comment"]'
    await page.addInitScript(() => {
      window.__forms = 0
      new MutationObserver((l) => {
        for (const m of l) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue
          const form = n.matches('.soc-form') ? n : n.querySelector('.soc-form')
          if (!form) continue
          window.__forms++
          // As quick as anybody can be: the field has the focus in the frame it came in.
          form.elements.handle.focus()
          window.__at = form.elements.handle
        }
      }).observe(document, { subtree: true, childList: true })
    })
    await step('my page, asked for and not there yet', async () => {
      await late('#/me')
      await page.waitForSelector('.soc-profile-id')
      expect(await page.evaluate(() => window.__forms) === 0, 'the form to sign in was shown to one who is, and taken away')
    })
    await step('signed out: a comment, the way to sign in, and back', async () => {
      await more(page)
      await page.click('text=Sign out')
      await page.waitForSelector('.soc-signin')
      await page.waitForTimeout(300)   // past the frame a heading once took the focus in
      expect(await page.evaluate(() => document.activeElement === window.__at), `the field just clicked lost the focus to ${await page.evaluate(() => document.activeElement.nodeName)}`)
      await hash(page, '#/lap/s1')
      await page.fill(box, 'Late on the brakes')
      await page.click('.soc-say >> text=Post')
      await page.waitForSelector('.soc-signin')
      await page.keyboard.type('back_again')
      await page.fill('input[name=name]', 'Back Again')
      await page.waitForTimeout(700)   // the tracks are in by now
      expect(await page.inputValue('input[name=handle]') === 'back_again', `the handle typed is "${await page.inputValue('input[name=handle]')}"`)
      await page.click('.soc-form >> text=Start')
      await page.waitForSelector('.soc-profile-id >> text=@back_again')
      await hash(page, '#/lap/s1')
      await page.waitForSelector(box)
      expect(await page.inputValue(box) === 'Late on the brakes', 'the comment went on the way to sign in')
    })
    await step('typed while another is on its way', async () => {
      await page.click('.soc-say >> text=Post')
      await page.fill(box, 'And early on the')
      await page.waitForSelector('.soc-comments >> text=Late on the brakes')
      await page.waitForTimeout(100)
      expect(await page.inputValue(box) === 'And early on the', `the next comment is "${await page.inputValue(box)}"`)
      await page.click('[aria-label="Delete your comment"]')
      await page.focus(box)
      await page.waitForSelector('.soc-toast button')
      await page.waitForTimeout(100)
      expect(await page.evaluate((b) => document.activeElement === document.querySelector(b), box), 'Undo took the keyboard from the comment being written')
      await page.fill(box, '')
    })
    await step('a goal', async () => {
      await hash(page, '#/me?goals')
      const time = page.locator('.soc-goal-new input')
      await time.fill('58.5')
      await page.click('.soc-goal-new button')
      await time.fill('57.9')
      await page.waitForSelector('.soc-goals li')
      expect(await time.inputValue() === '57.9', `the next goal is "${await time.inputValue()}"`)
    })
    await step('a club and a challenge, signed out', async () => {
      const forms = [['#/club/new', 'input[name=name]', 'Night Owls'], ['#/challenge/new', '.soc-group-form label.full input', 'Night Cup']]
      await hash(page, '#/me')
      await more(page)
      await page.click('text=Sign out')
      await page.waitForSelector('.soc-signin')
      for (const [h, field, said] of forms) {
        await hash(page, h)
        await page.fill(field, said)
        await page.click('.soc-group-form button[type=submit]')
        await page.waitForSelector('.soc-signin')
        await hash(page, h)
        await page.waitForSelector(field)
        expect(await page.inputValue(field) === said, `${h}: the name went on the way to sign in`)
      }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'every answer 0.5 s late: no form shown and taken away, the field keeps the focus from the heading; a comment, a goal, a club and a challenge keep what was typed; 0 foreign requests'
  },

  // WEB-137. A picture asked for while the page is being left is sent as a ping, which connect-src refuses for a blob:, and WebKit says so on the
  // next page; the picture is then missing if Back brings the page again. So none is asked for then, and each is when it is back.
  async 'social-leaving'(page) {
    const out = foreign(page), stills = '.soc-thumb img'
    expect(await open(page, gp()) === 'laps', 'no laps')
    await shareLap(page, 2, { track: 'Tinder Hollow', who: 'public' })
    await hash(page, '#/')
    await page.waitForSelector(`${stills}[src^="blob:"]`, { timeout: 60000 })
    await hash(page, '#/tracks')
    await page.waitForSelector('.soc-tile')
    const [mid, back] = await page.evaluate(async (sel) => {
      const until = async (f) => { for (let i = 0; i < 500 && !f(); i++) await new Promise((ok) => setTimeout(ok, 10)); return [...document.querySelectorAll(sel)].map((i) => [i.getAttribute('src')?.slice(0, 5) ?? null, i.naturalWidth > 0]) }
      dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      location.hash = '#/'   // drawn while it is being left
      const mid = await until(() => document.querySelector(sel))
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      for (const i of document.querySelectorAll(sel)) if (!i.getAttribute('src')) return [mid, []]   // with the page, not when its card is next drawn
      return [mid, await until(() => [...document.querySelectorAll(sel)].every((i) => i.naturalWidth > 0))]
    }, stills)
    expect(mid.length && mid.every(([src]) => src === null), `pictures asked for while the page was left: ${JSON.stringify(mid)}`)
    expect(back.length === mid.length && back.every(([src, there]) => src === 'blob:' && there), `pictures once it is back: ${JSON.stringify(back)}`)
    // And truly left, over and over, just as its cards are drawn.
    for (let i = 0; i < 8; i++) {
      await page.goto(page.base + '#/tracks')
      await page.waitForSelector('.soc-tile')
      await page.goto(page.base + '#/')
      await page.reload()
    }
    await page.waitForSelector(`${stills}[src^="blob:"]`)
    expect(!page.errors.length, page.errors.join(' | '))
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${mid.length} still(s) not asked for while the page is left, there again with it; left 8 times as its cards were drawn: nothing refused; 0 foreign requests`
  },

  // WEB-133. A mouse at rest over the map is no pointing at it: WebKit tells of a move whenever the page under it is laid out
  // anew, and a page just opened had a cursor nobody had put there, or an arrow key's was lost again. (Chrome is told so by hand.)
  async 'social-mouse-at-rest'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/track/tinder-hollow')
    await page.waitForSelector('.soc-board tbody a[href^="#/lap/"]')
    const [a, b] = await page.$$eval('.soc-board tbody a[href^="#/lap/"]', (l) => [...new Set(l.map((x) => x.hash))])
    const at = () => page.$eval('.soc-chart', (e) => +e.getAttribute('aria-valuenow'))
    /** The page laid out anew under the mouse, and what WebKit says then. */
    const stir = async ([x, y]) => {
      await page.evaluate(([x, y]) => {
        const d = document.querySelector('main').appendChild(document.createElement('div'))
        d.style.height = '40px'
        document.elementFromPoint(x, y).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y }))
      }, [x, y])
      await page.waitForTimeout(250)
    }
    for (const sel of ['.soc-map', '.soc-chart']) await step(sel, async () => {
      await hash(page, a)
      await page.waitForFunction((h) => location.hash === h && document.querySelector('.soc-lap h1') && document.querySelector('.soc-here'), a)
      // on the lap's line, near the top of the map, or in the middle of the chart
      const p = await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] })
      if (sel === '.soc-map') for (let y = p[1]; y > p[1] - 200 && !(await at()); y -= 8) { await page.mouse.move(p[0], y); p[1] = y }
      else await page.mouse.move(...p)
      await page.waitForFunction(() => +document.querySelector('.soc-chart').getAttribute('aria-valuenow') > 0)
      await hash(page, b)
      await page.waitForFunction((h) => location.hash === h && document.querySelector('.soc-lap h1') && document.querySelector('.soc-here')?.disabled, b, { timeout: 5000 }).catch(async () => { throw new Error(`a page just opened: ${await page.evaluate(() => [location.hash, document.querySelector('.soc-lap h1')?.textContent, document.querySelector('.soc-here')?.disabled, document.querySelector('.soc-chart')?.ariaValueNow])}`) })
      await page.$eval(sel, (e, y) => { const r = e.getBoundingClientRect(); scrollBy(0, r.y + r.height / 2 - y) }, p[1])   // under the mouse
      await stir(p)
      expect(await page.isDisabled('.soc-here') && await at() === 0, `a page just opened is at ${await at()} m`)
      await page.press('.soc-chart', 'End')
      const end = await at()
      await stir(p)
      expect(end > 0 && await at() === end, `the key's place, ${end} m, is now ${await at()}`)
      const r = await page.locator(sel).boundingBox()
      await page.mouse.move(r.x + r.width * 0.4, r.y + r.height * 0.5)
      if (sel === '.soc-map') for (let y = 0; y < r.height && await at() === end; y += 8) await page.mouse.move(r.x + r.width * 0.4, r.y + y)
      await page.waitForFunction((e) => +document.querySelector('.soc-chart').getAttribute('aria-valuenow') !== e, end)
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'the map and the chart under a mouse at rest: no cursor on a page just opened, the arrow keys keep theirs; a move of it points again; 0 foreign requests'
  },

  // WEB-143. What somebody new meets. The text alone enlarged to twice its size cuts nothing on Home's cards and breaks no lap time;
  // the names of the corners stand beside the line; a time is on one line head to head on a phone; an empty tab, and a week's
  // challenge nobody drove in yet, say where to go next; a sample's video that is not made yet says so on its card.
  async 'social-newcomer'(page) {
    const out = foreign(page)
    await watchNames(page)
    await page.goto(page.base)
    await page.waitForSelector('.soc-card canvas')
    const cards = () => page.evaluate(() => {
      const cut = [], lines = (e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size }
      for (const c of document.querySelectorAll('.soc-card')) {
        for (const e of c.querySelectorAll('.soc-card-facts, .soc-card-facts *')) if (!e.closest('svg, canvas') && getComputedStyle(e).overflow !== 'visible' && (e.scrollHeight > e.clientHeight + 2 || e.scrollWidth > e.clientWidth + 2) && e.clientHeight) cut.push(`.${e.className} ${e.scrollWidth} × ${e.scrollHeight} in ${e.clientWidth} × ${e.clientHeight}`)
        const t = c.querySelector('.soc-card-time a')
        if (t && lines(t) > 1) cut.push(`a time on ${lines(t)} lines`)
      }
      return { cut, n: document.querySelectorAll('.soc-card').length, wide: document.documentElement.scrollWidth - innerWidth }
    })
    for (const w of [360, 1280]) await step(`text twice as large at ${w}`, async () => {
      await sized(page, w)
      await page.goto(`${page.base}?x${w}`)
      await page.waitForSelector('.soc-card canvas')
      await page.waitForFunction((phone) => !!document.querySelector('#nav.dock') === phone, w === 360)
      const heights = await page.$$eval('.soc-card', (c) => [...new Set(c.map((e) => Math.round(e.getBoundingClientRect().height)))])
      expect(heights.length === 1, `at its own size the cards are ${heights} px high`)
      await enlarge(page, 2)
      await page.waitForFunction(() => getComputedStyle(document.body).fontSize === '30px')
      await page.waitForTimeout(200)
      const { cut, n, wide } = await cards()
      expect(n && !cut.length && wide <= 0, `at ${w}, ${wide} px too wide; cut: ${cut.join('; ')}`)
    })
    let off = 0
    await step('the corners\' names', async () => {
      await page.goto(`${page.base}?n#/lap/s1/analysis/vs/s3`)
      for (const w of [360, 1280]) {
        await sized(page, w)
        await page.waitForFunction(() => Object.keys(window.__named?.__names ?? {}).length >= 4)
        off = await namesOff(page, `a lap in the analysis at ${w}`)
      }
    })
    await step('head to head', async () => {
      await sized(page, 360)
      await hash(page, '#/vs/apex_otter/slipstream_newt')
      await page.waitForSelector('.soc-duel .side a')
      const broken = await page.evaluate((wide) => {
        const root = document.documentElement, out = []
        for (const font of ['', wide]) {
          if (font) root.style.setProperty('--font', font)
          for (const e of document.querySelectorAll('.soc-duel .side a')) { const r = document.createRange(); r.selectNodeContents(e); if (new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1) out.push(`${e.textContent} ${font}`) }
        }
        root.style.removeProperty('--font')
        return out
      }, WIDE)
      expect(!broken.length, `times on two lines: ${broken}`)
      await fitsAll(page, (w) => `head to head at ${w}`)
      await sized(page, 360)
      await enlarge(page, 2)
      await page.waitForFunction(() => getComputedStyle(document.body).fontSize === '30px')
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(wide <= 0, `head to head with its text twice as large: ${wide} px too wide`)
      await page.reload()
      await page.waitForSelector('.soc-duel')
    })
    for (const [tab, next] of [['progress', 'button'], ['saved', 'a[href="#/"]']]) await step(`an empty ${tab}`, async () => {
      await hash(page, `#/me?${tab}`)
      await page.waitForSelector(`.soc-profile .soc-empty ${next}`)
      await fitsAll(page, (w) => `an empty ${tab} at ${w}`)
    })
    await step('a week with no lap in it', async () => {
      await hash(page, '#/challenges')
      const now = page.locator('.soc-chals li', { hasText: 'Running' }).filter({ hasText: 'No lap in it yet' }).first()
      await now.locator('a.name').click()
      const last = page.locator('.soc-group p', { hasText: 'The last one:' })
      await last.waitFor()
      await fitsAll(page, (w) => `an empty challenge at ${w}`)
      const time = await last.locator('a[href^="#/lap/"]').textContent()
      await last.locator('a[href^="#/challenge/"]').click()
      await page.waitForSelector('.soc-podium li')
      expect((await text(page, '.soc-podium li')).includes(time), `it was not won with ${time}`)
    })
    await step('a video not made yet', async () => {
      await page.goto(`${page.base}?v`)
      await page.waitForSelector('.soc-card canvas')
      const card = page.locator('.soc-card', { has: page.locator('a[href="#/lap/s4"]') })
      for (let i = 0; i < 40 && !(await card.count()); i++) { await page.evaluate(() => scrollBy(0, 400)); await page.waitForTimeout(100) }
      await card.locator('.soc-badge', { hasText: 'Video: open to make it' }).waitFor()
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `text twice as large cuts nothing on the cards at 360 and 1280; corner names ≥ ${off} px off the line; no time in two; three empty places say where next; a video not made yet says so; 0 foreign requests`
  },

  // WEB-147. A browser with no video encoder (Firefox on a phone): each place that would make a video says so in one line, and all else
  // works: laps and their video, a shared lap, a sample's page and Watch on the map, a picture.
  async 'no-encoder'(page) {
    const out = foreign(page), one = async (sel, want) => {
      const said = await page.waitForSelector(sel, { timeout: 15000 }).then((e) => e.textContent())
      expect(want.test(said), `${sel} says "${said}"`)
    }
    await page.addInitScript(() => { for (const k of ['VideoEncoder', 'VideoDecoder', 'AudioEncoder', 'AudioDecoder', 'VideoFrame']) delete window[k] })
    await step('a recording', async () => {
      expect(await open(page, marked()) === 'laps', 'no laps')
      await one('.export-line', /^Export needs /)
      await videoPlays(page)
    })
    await step('shared', async () => {
      await page.click('#nav >> text=Share lap')
      await sheetReady(page)
      await one('.soc-sheet p.note >> text=Without its video', /^Without its video: this browser cannot make one\.$/)
      expect(!await page.$('.soc-check input'), 'a video is offered')
      await fitsAll(page, (w) => `the sheet at ${w}`)
      await page.click('.soc-sheet button.primary')
      await page.waitForSelector('text=Shared on this browser')
      await page.click('.soc-sheet >> text="See it"')
      await page.waitForSelector('.soc-lap .soc-hero')
      expect(!await page.$('.soc-wait, .soc-lap .soc-err'), 'the lap has a video that failed')
    })
    await step('a clip and a picture', async () => {
      await more(page)
      await page.getByRole('button', { name: 'Save a vertical clip…' }).first().click()
      await one('.card-dialog .card-said', /^This browser cannot make a video\./)
      expect(await page.$eval('.card-dialog button.primary', (b) => b.disabled), 'a clip can be asked for')
      await page.keyboard.press('Escape')
      await page.waitForFunction(() => !document.querySelector('.card-dialog'))
      await page.locator('.soc-acts >> text=Save a picture…').first().click()
      await page.waitForSelector('.card-dialog canvas')
      await page.click('.card-dialog button.primary')
      await one('.card-said >> text=Saved', /^Saved: pacer-.*\.png/)
      await page.keyboard.press('Escape')
    })
    await step('a sample lap and Watch', async () => {
      await hash(page, '#/lap/s4')
      await page.waitForSelector('.soc-lap-map canvas')
      expect(!await page.$('.soc-wait, .soc-lap .soc-err'), 'a video is promised')
      await page.goto(`${page.base}?w#/watch`)
      await page.waitForSelector('.w-lap:not([inert]) canvas')
      const at = () => page.$eval('.w-bar input', (e) => +e.value), was = await at()
      await page.waitForFunction((v) => +document.querySelector('.w-bar input').value > v, was, { timeout: 10000 })
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'export, sharing and a clip each say so in one line; laps, their video, the shared lap, a picture, a sample lap and Watch work; 0 foreign requests'
  },

  // WEB-147. What Firefox tells of a video's frames, told here in any browser: a paused seek's frame has the time asked for, not its own
  // start, and once in a while a frame is named 0.3 s before it is on the screen. A step is one frame all the same, and the clock never runs ahead.
  async 'frame-stamps'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      const P = HTMLVideoElement.prototype, ask = P.requestVideoFrameCallback
      let n = 0
      window.__early = 0
      P.requestVideoFrameCallback = function (f) {
        return ask.call(this, (now, m) => {
          const early = !this.paused && !this.seeking && ++n % 40 === 0
          if (early) window.__early++
          f(now, { mediaTime: this.paused ? this.currentTime : m.mediaTime + (early ? 0.3 : 0), presentedFrames: m.presentedFrames, presentationTime: m.presentationTime })
        })
      }
    })
    expect(await open(page, short()) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    const landed = async () => { await page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 }); await page.waitForTimeout(150) }
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await landed()
    await page.focus('.slot-video .seek[role=slider]')
    // From the start, the middle and the far end of a frame.
    for (const part of [0.05, 0.5, 0.95]) for (const [key, dir] of [['Alt+Shift+ArrowRight', 1], ['Alt+Shift+ArrowLeft', -1]]) {
      await page.evaluate((part) => { const S = window.__pacerProxy.sync(); S.seek(((900 + part) * 1001) / 30000) }, part)
      await landed()
      await page.keyboard.press(key)
      await landed()
      const k = await page.evaluate(() => (window.__pacerProxy.sync().currentT * 30000) / 1001)
      expect(Math.floor(k + 1e-3) === 900 + dir, `from ${part} of frame 900, ${key}: at ${k.toFixed(2)}`)
    }
    const { far, early, moved } = await page.evaluate(() => new Promise((ok) => {
      const S = window.__pacerProxy.sync(), v = document.querySelector('.slot-video video'), from = S.currentT, t0 = performance.now()
      let far = 0
      window.__early = 0
      S.onFrame((_, t) => { far = Math.max(far, t - v.currentTime) })
      S.play()
      const look = () => (window.__early < 3 && performance.now() - t0 < 20000 ? requestAnimationFrame(look) : (S.pause(), ok({ far, early: window.__early, moved: S.currentT - from })))
      look()
    }))
    expect(early === 3 && moved > 1, `${early} frames told early, ${moved.toFixed(1)} s played`)
    expect(far < 0.15, `the clock ran ${far.toFixed(2)} s ahead of the video`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `one frame a step from the start, the middle and the end of a frame; 3 frames told 0.3 s early while playing: the clock at most ${(1000 * far).toFixed(0)} ms ahead; 0 foreign requests`
  },

  // WEB-147. No dialogs for files (Firefox, Safari): what is chosen comes through the page's own field, and a video, a report and a picture
  // are the browser's downloads, whole ones.
  async 'no-file-dialogs'(page) {
    const out = foreign(page)
    await page.addInitScript(() => { for (const k of ['showSaveFilePicker', 'showOpenFilePicker', 'showDirectoryPicker']) window[k] = undefined })
    await page.goto(`${page.base}?perf`)
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose')])
    await chooser.setFiles(gp())
    await page.waitForSelector(LAPS, { timeout: 30000 })
    const saved = async (what, sel, name) => step(what, async () => {
      await page.waitForSelector(sel, { timeout: 30000 })
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.click(sel)])
      expect(name.test(d.suggestedFilename()), `it is called ${d.suggestedFilename()}`)
      return await d.path()
    })
    const film = await saved('a video', '.export[data-export] button.primary', /\.mp4$/)
    // Decoded to its end: a file cut short, or with its index missing, fails here.
    const [frames] = execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', film, '-map', '0:v', '-f', 'framemd5', 'pipe:1'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').slice(-2)
    expect(+frames.split(',')[1] > 300, `the video's last frame: ${frames}`)
    await page.click('details.stats > summary')
    const report = readFileSync(await saved('a report', '[data-report="save"]', /_report\.html$/), 'utf8')
    expect(report.endsWith('</html>') || report.trimEnd().endsWith('</html>'), 'the report is cut short')
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `chosen through the page's own field; a video of ${+frames.split(',')[1] + 1} frames and a report of ${(report.length / 1024).toFixed(0)} KB downloaded whole; 0 foreign requests`
  },

  // WEB-145. A phone, 360 × 740: a lap with no video says so on its page and in Watch, a filmed one does not; on Me the tabs and the first
  // lap are on the first screen; one's own lap offers its owner's things, the rest behind "More", which stays where it was pressed; the
  // records and the library are two presses away with six things in the bar; laps come before empty challenges; the choice of the map's
  // line lies on no part of the map; a driver's "⋯" has no line of its own; enlarged letters stay in their circle.
  async 'social-phone-pass'() {
    const page = await newPage(site.url, { ...PHONE, viewport: { width: 360, height: 740 } }), out = foreign(page)
    try {
      const top = () => page.$eval('#nav', (n) => n.getBoundingClientRect().top)
      await step('no video', async () => {
        await page.goto(page.base)
        for (const [id, none] of [['s1', true], ['s4', false]]) {
          await hash(page, `#/lap/${id}`)
          await page.waitForSelector('.soc-lap .soc-key')
          expect(/No video/.test(await text(page, '.soc-key')) === none, `${id}'s page: ${await text(page, '.soc-key')}`)
          await hash(page, `#/watch/${id}`)
          await page.waitForSelector(`.w-lap[data-id="${id}"]:not([inert]) .w-what`)
          expect(/No video/.test(await text(page, '.w-lap:not([inert]) .w-what')) === none, `${id} in Watch: ${await text(page, '.w-lap:not([inert]) .w-what')}`)
        }
      })
      await step('two presses', async () => {
        await hash(page, '#/')
        await page.waitForSelector('#nav.dock')
        expect((await page.$$eval('#nav > *', (a) => a.filter((e) => e.offsetWidth).length)) === 6, 'not six in the bar')
        await page.tap('#nav >> text=Explore')
        await page.tap('.soc-explore a[href="#/records"]')
        await page.waitForSelector('.soc-record')
        const held = await page.$$eval('.soc-held', (h) => h.map((e) => e.textContent))
        expect(held.every((t) => /^(Never broken|Broken (once|\d+ times))$/.test(t)) && held.includes('Never broken'), `${held}`)
        await page.tap('#nav >> text="Me"')
        await page.tap('.soc-profile-head a[href="#/library"]')
        await page.waitForSelector('.soc-library')
      })
      await step('challenges', async () => {
        for (const h of ['#/explore', '#/challenges']) {
          await hash(page, h)
          await page.waitForSelector('.soc-chals li')
          const lists = await page.$$eval('.soc-chals', (u) => u.map((l) => [...l.children].map((li) => /No lap in it yet|Nobody had/.test(li.textContent))))
          expect(!lists[0][0] && lists.every((l) => l.every((empty, i) => !i || empty >= l[i - 1])), `${h}: ${JSON.stringify(lists)}`)
        }
      })
      await step('a driver', async () => {
        await hash(page, '#/u/oversteer_owl')
        await page.waitForSelector('.soc-profile-head .soc-more-act')
        const [head, more, name] = await page.evaluate(() => ['.soc-profile-head', '.soc-more-act', '.soc-profile-head h1'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom] }))
        expect(more[0] - head[0] < 8 && more[1] > name[0], `"⋯" at ${more}, the head at ${head}, the name at ${name}`)
        await enlarge(page, 2)
        await page.waitForFunction(() => getComputedStyle(document.body).fontSize === '30px')
        const past = await page.$$eval('.soc-av', (a) => a.filter((e) => { const r = document.createRange(), b = e.getBoundingClientRect(); r.selectNodeContents(e); const t = r.getBoundingClientRect(); return t.width > b.width || t.height > b.height }).length)
        expect(!past, `${past} circles with their letters outside`)
      })
      await step('the analysis', async () => {
        await page.goto(`${page.base}?p`)
        expect(await open(page, gp()) === 'laps', 'no laps')
        await page.waitForSelector('.line-key')
        await page.waitForSelector('.sector-hs', { state: 'attached' })
        const [ctl, map, ends] = await page.evaluate(() => ['.line-ctl', '.slot-map canvas', '.sector-hs'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom] }))
        expect(ctl[1] <= map[0] && Math.abs(ends[0] - map[0]) < 1 && Math.abs(ends[1] - map[1]) < 1, `the choice at ${ctl}, the map at ${map}, the lines' ends in ${ends}`)
      })
      const { id } = await step('my lap', async () => {
        const mine = await shareLap(page, 2, { track: 'Tinder Hollow' })
        await page.goto(`${page.base}?q#/lap/${mine.id}`)      // no recording open
        await page.waitForSelector('.soc-lap-head .soc-fold')
        const shown = () => page.$$eval('.soc-lap-head .soc-acts :is(a, button, select)', (b) => b.map((e) => e.getAttribute('aria-label') ?? e.textContent))
        const few = await shown()
        expect(few.join() === `Notes by corner,Open in analysis,${few[2]},More` && /like/i.test(few[2]), `it offers ${few}`)
        const at = await page.locator('.soc-fold').boundingBox()
        await more(page)
        const all = await shown(), now = await page.locator('.soc-fold').boundingBox()
        for (const t of ['Edit…', 'Save a picture…', 'Save a vertical clip…', 'Save as file…', 'Who can see it', 'Delete']) expect(all.includes(t), `no ${t} behind More: ${all}`)
        expect(now.x === at.x && now.y === at.y, `More went from ${at.x}, ${at.y} to ${now.x}, ${now.y}`)
        await fitsAll(page, (w) => `my lap, More open, at ${w}`)
        await page.setViewportSize({ width: 360, height: 740 })
        return mine
      })
      await step('Me', async () => {
        await hash(page, '#/me')
        await page.waitForSelector(`.soc-tile a[href="#/lap/${id}"], a.soc-tile[href="#/lap/${id}"]`)
        const bar = await top(), [tabs, tile] = await page.evaluate(() => [document.querySelector('.soc-profile .soc-filter').getBoundingClientRect().bottom, document.querySelector('.soc-tile').getBoundingClientRect().top])
        expect(tabs < 0.55 * bar && tile + 60 < bar, `the tabs end at ${tabs}, the first lap starts at ${tile}, the bar is at ${bar}`)
        await more(page)
        await fitsAll(page, (w) => `Me with its settings at ${w}`)
        await readable(page, 'Me with its settings')
      })
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      expect(!page.errors.length, page.errors.join(' | '))
      return 'no video said on its page and in Watch; six in the bar, records and library two presses away; laps before empty challenges; the line\'s choice off the map; four things on my lap, the rest behind More; my tabs and first lap on the first screen; 0 foreign requests'
    } finally { await page.context().close() }
  },
}

/** Held to the desktop's texts, which are made in UTC. */
const IN_UTC = new Set(['stats-summary', 'report-save', 'units-mph-stats'])
/** One case on a page of its own; resolves to its line. */
async function runCase(name) {
  const run = cases[name]
  const page = run.length ? await newPage(site.url, IN_UTC.has(name) ? { timezoneId: 'UTC' } : {}) : null
  try {
    const said = await run(page)
    const csp = page && !page.isClosed() ? await page.evaluate(() => window.__csp ?? []) : []
    expect(!csp.length, `CSP violations: ${csp.join('; ')}`)
    if (page && !page.isClosed()) await page.waitForTimeout(300)
    expect(!page?.errors.length, page?.errors.join(' | '))
    return said
  } catch (e) {
    // What the page itself complained of is often why a wait never ended.
    if (page?.errors.length && !e.message.includes(page.errors[0])) e.beside = page.errors.slice(0, 3)
    throw e
  } finally {
    await page?.context().close()
  }
}

if (worker) await serve(runCase, () => browser.close())
process.exit(await runAll({ script: new URL(import.meta.url).pathname, names: Object.keys(cases), only, repeat, throttle,
  preview: () => preview(dist), env: { PACER_FFMPEG: ffmpeg }, o: options(args) }).catch((e) => (console.error(e.message), 2)))
