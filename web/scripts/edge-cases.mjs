// The cases that guard what a person would lose or be wronged by (WEB-41; cut down to these in WEB-227): recordings that are odd, cut
// short or missing a chapter; a lap file or a backup made to do harm; the store under an older or a newer build; a tab left open over
// deploys; the policy that lets no request out; the frames of the player and of the exports. How the pages work is scripts/smoke.mjs.
// Starts `vite preview` on a free port, drives the installed Chrome, exits non-zero if a case fails. Synthetic recordings only, in a
// `mktemp -d` directory that goes at the end: studio/dev/synth_gopro.py (numpy + ffmpeg).
//
//   npm run build && npm run edge [-- --only name,name] [--skip name,name] [--dist DIR] [--repeat N] [--throttle X] [--jobs N] [--shard I/N] [--list]
//   PACER_PYTHON=<python with numpy>  (default python3)
//
// --dist previews another build (the base branch's, to see a case fail before its fix) · --repeat, --throttle (CDP) for a flake of a slow
// runner · --browser webkit|firefox: Playwright's · --jobs, --shard, --list: edge-runner.mjs, which also tells the line a case failed on.

import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { firefox, webkit } from './quiet.mjs'
import { options, runAll, serve, shared } from './edge-runner.mjs'
import { guardWaits } from './wait-guard.mjs'
import { AWAKE, awake, stands } from './awake.mjs'

const args = process.argv.slice(2)
let only = null
let skip = []
let dist = null
let repeat = 1
let throttle = 1
let browserName = 'chrome'
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--skip') skip = args[++i].split(',')
  else if (args[i] === '--only') only = new Set(args[++i].split(','))
  else if (args[i] === '--dist') dist = args[++i]
  else if (args[i] === '--repeat') repeat = Number(args[++i])
  else if (args[i] === '--throttle') throttle = Number(args[++i])
  else if (args[i] === '--browser') browserName = args[++i]
}
const web = fileURLToPath(new URL('..', import.meta.url))
const root = join(web, '..')
const python = process.env.PACER_PYTHON || 'python3'
// WEB-130: this file is the parent (no browser, no directory: it hands out the cases) or one of its workers.
const worker = JSON.parse(process.env.PACER_EDGE_WORKER ?? 'null')
const tmp = worker?.tmp, fixtures = worker?.fixtures   // the worker's own; the recordings, made once for all of them

// ---- the recordings -----------------------------------------------------------------------------

// What synth_gopro.py made before is kept beside the packages (WEB-163: studio/dev/synth_cache.py, keyed by the generator's own source,
// its arguments and ffmpeg): a recording this file changes on the way is made anew, but its flat picture is not encoded again.
const KEPT_RECORDINGS = join(web, 'node_modules', '.cache', 'pacer-synth')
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
if os.environ.get('EDGE_STOP'):
    # WEB-161: the kart stands (its speeds 0 for 4.5 s) at each of these seconds: the lap it is in is left out
    orig3 = sg._gps_rows
    def stops(*a, **k):
        media, rows = orig3(*a, **k)
        at = [float(x) for x in os.environ['EDGE_STOP'].split(',')]
        return media, [struct.pack('>7i2H', *f[:3], 0, 0, *f[5:]) if any(s <= t < s + 4.5 for s in at) else r
                       for t, r in zip(media, rows) for f in [struct.unpack('>7i2H', r)]]
    sg._gps_rows = stops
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
    # WEB-192: or another camera's picture, "width height frames-a-payload encoder options": the columns fill its width too
    W, H, PER, *CODEC = (os.environ.get('EDGE_PICTURE') or '320 180 30 libx264 -preset ultrafast').split()
    W, H, PER = int(W), int(H), int(PER)
    def marked(path, truth, first_payload, n_payloads, ffmpeg):
        k = first_payload * PER + np.arange(n_payloads * PER)
        enc = subprocess.Popen([ffmpeg, '-nostdin', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}',
                                '-r', f'{PER * 1000}/1001', '-i', 'pipe:0', '-c:v', *CODEC, '-pix_fmt', 'yuv420p',
                                *(['-x264-params', 'keyint=30:min-keyint=30:scenecut=0:bframes=0'] if 'libx264' in CODEC else ['-g', str(PER), '-bf', '0']),
                                '-video_track_timescale', str(PER * 1000),
                                '-n', path], stdin=subprocess.PIPE)
        for n in k:
            row = np.repeat(np.where((n >> np.arange(16)) & 1, 235, 20).astype(np.uint8), W // 16)
            f = np.full((H, W), 90, np.uint8)
            f[H // 3:H * 2 // 3] = row
            enc.stdin.write(f.tobytes())
        enc.stdin.close()
        assert enc.wait() == 0
    kw = {'video': marked, 'audio': True, 'frames_per_payload': PER}
for p in sg.generate(out, laps=laps, chapters=chapters, **kw).paths:
    print(p)
`
const gen = (name, laps, chapters, still = false, park = 0, env = {}) =>
  execFileSync(python, ['-c', GEN, root, join(fixtures, name), String(laps), String(chapters), still ? '1' : '0',
    ...(park ? [String(park)] : [])], { encoding: 'utf8', env: { PACER_TEST_CACHE: KEPT_RECORDINGS, ...process.env, ...env } })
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
const long = () => need('long', () => gen('long', 13, 2))  // WEB-82: dropouts
const slow = () => need('slow', () => gen('slow', 16, 2, false, 0, { EDGE_SLOW: '3:2:0.35,9:0:0.9,14:7:0.45' }))  // WEB-174: a slow pass, on over the join of its two chapters
const marked = () => need('marked', () => gen('marked', 6, 2, false, 0, { EDGE_MARKED: '1' }))  // WEB-150: the same, with laps enough to play that corner
const marked3 = () => need('marked3', () => gen('marked3', 8, 3, false, 0, { EDGE_MARKED: '1' }))  // WEB-248: two joins, so two laps that each run over one
const slower = () => need('slower', () => gen('slower', 4, 1, false, 0, { EDGE_KNOWN: '1', EDGE_DAY: '-2', EDGE_SLOW: [0, 1, 2, 3, 4].map((k) => `${k}:0:0.95`).join() }))  // WEB-113.17: two days before known(), every lap slower
const later = () => need('later', () => gen('later', 4, 1, false, 0, { EDGE_DAY: '3' }))  // WEB-68: no lap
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
      error: line('.error span'), video: line('.video-only-line > span:not([id])'),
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
  await page.getByRole('tab', { name: 'Stats', exact: true }).click()
  await page.waitForSelector('.stats-tab', { timeout: 30000 })
  for (const t of await page.$$('.stats-tab')) if (!(await page.$('dl.trust'))) await t.click()
  await page.waitForSelector('dl.trust')
  return page.$$eval('dl.trust > div', (r) => r.map((x) => [x.querySelector('dt').textContent, x.querySelector('dd').textContent, x.classList.contains('caveat')]))
}

/** The first <video> plays: readyState ≥ 2, and once played its clock moves on by itself. */
async function videoPlays(page) {
  await page.waitForFunction(() => (document.querySelector('video')?.readyState ?? 0) >= 2, null, { timeout: 60000 })
  // One that plays by itself may be about to end: from its start then, or there is nothing left of it to move on in (WEB-348).
  const t0 = await page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; if (v.duration - v.currentTime < 1.5) v.currentTime = 0; v.play().catch((e) => { window.__noPlay = String(e) }); return v.currentTime })
  // GitHub's machine decodes in software, three cases at once: 10 s were too few there twice. By the clock: once it had played on for 30 s and the
  // page drew no frame in which to be asked (WEB-316).
  await page.waitForFunction((a) => !document.querySelector('video').seeking && document.querySelector('video').currentTime > a + 0.3, t0, { timeout: 30000, polling: 200 }).catch(async (e) => {
    throw new Error(`${e.message.split('\n')[0]} The video: ${await page.evaluate(() => { const v = document.querySelector('video'); return JSON.stringify({ at: v?.currentTime, paused: v?.paused, seeking: v?.seeking, ready: v?.readyState, error: v?.error?.message, play: window.__noPlay }) })}, from ${t0}`)
  })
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
/** Where each version stands, for a case that waited for one in vain. */
const versionsOf = (page) => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return ['installing', 'waiting', 'active'].map((k) => `${k} ${r[k]?.state ?? 'none'}`).join(', ') + '; kept: ' + (await caches.keys()).join(' ') })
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
  const files = [...assets, core].map((u) => [u, sha(u.split('?')[0]), u.endsWith('.css') ? 'css' : u.endsWith('.bin') ? '' : u.startsWith('core') ? 'wasm' : 'javascript'])
  const film = readdirSync(join(copy, 'assets')).filter((f) => /^demo-.*\.mp4$/.test(f)).map((f) => `assets/${f}`)   // the one file that is not kept (WEB-176)
  return { ...own, assets, files, film,
    /** On the quick line this machine is to itself; on a slow one it is not kept (sw-slow-line). The first version is kept whole: until then there is nothing of it but what the server has. */
    kept: (page) => until(page, async () => {
      if (!navigator.serviceWorker.controller) return false
      const n = JSON.parse((await (await fetch('./sw.js', { cache: 'no-store' })).text()).match(/const MANIFEST = (\[.*?\])\n/)[1]).length
      return (await (await caches.open((await caches.keys()).find((k) => k.startsWith('pacer-')))).keys()).length >= n
    }, 'the first version was not kept'),
    /** `busy`: how the page is at it as the versions change places: 'before', as any page is; 'then' too, in the very moment (WEB-337). */
    async deploy(page, n, busy = 'before') {
      for (const f of [...assets, ...film]) rmSync(join(copy, f), { force: true })
      writeFileSync(join(copy, 'core.wasm'), `core ${n}`)
      const next = manifest.filter((e) => !assets.includes(e.url)).map((e) => (e.url === core ? { ...e, url: `core.wasm?v=0000000${n}` } : e))
      writeFileSync(join(copy, 'sw.js'), sw.replace(/const MANIFEST = \[.*?\]\n/, `const MANIFEST = ${JSON.stringify(next)}\n`).replace(/"pacer-[0-9a-f]{12}"/, `"pacer-deploy0000${n}"`))
      // The page goes on asking for its files meanwhile, as one still at its later chunks does (WEB-174): after a change of versions in the
      // middle of that, Chrome sent its requests past the service worker.
      await page.evaluate((then) => navigator.serviceWorker.getRegistration().then((r) => {
        const mine = document.querySelector('script[src]').src
        let until = performance.now() + 1500
        const ask = () => { if (performance.now() < until) { void fetch(mine).then((x) => x.text()).catch(() => {}); setTimeout(ask, 7) } }
        window.__was = r.active
        ask()
        if (then) r.addEventListener('updatefound', () => {
          const next = r.installing
          next.addEventListener('statechange', () => { if (next.state === 'installed') { window.__held = r.active === window.__was; until = performance.now() + 400; ask() } })
        }, { once: true })
        return r.update()
      }).then(() => {}), busy === 'then')
      await until(page, async () => { const r = await navigator.serviceWorker.getRegistration(); return r.active !== window.__was && r.active.state === 'activated' && navigator.serviceWorker.controller === r.active && !r.installing && !r.waiting }, `deploy ${n} did not take over`, 90000)   // sw.js itself waits a minute for a rest in the page's requests (WEB-316)
        .catch(async (e) => { throw new Error(`${e.message}: ${await versionsOf(page)}`) })
    } }
}

const LAPS = 'section.laps tbody tr'
if (!['chrome', 'webkit', 'firefox'].includes(browserName)) throw new Error(`--browser chrome|webkit|firefox, not ${browserName}`)
if (browserName !== 'chrome' && throttle > 1) throw new Error('--throttle is Chrome-only (CDP)')
// Firefox keeps the isolated pages of a site in one process, and there, in Playwright's, a second tab takes the first one's Enter and Space
// for good: a button has the key and is not pressed (seen on a page of two lines too). A process each, as two sites have.
const browser = !worker ? null : browserName === 'webkit' ? await webkit.launch({ headless: true })
  : browserName === 'firefox' ? await firefox.launch({ headless: true, firefoxUserPrefs: { 'dom.ipc.processCount.webCOOP+COEP': 8 } }) : await chromium.launch({ channel: 'chrome', headless: true, args: AWAKE })
/** A Chrome that draws nothing more is woken here as beside the walks (awake.mjs): "Stats" was pressed for 30 s in a page that got no frame. A second time in one case is the page's. */
let woken = 0
/** The pages of the case under way, those it opened itself too. */
const pages = new Set()
const lookAfter = worker && browserName === 'chrome' ? awake(browser, (p) => { woken++; console.error(`      woken: Chrome drew nothing more at ${p.url()}, and its drawing was begun anew (awake.mjs)`) }, 3, 2000) : null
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

/** One page error is none: of a ResizeObserver whose news waits for the next frame, as the specification has it wait, only Playwright's WebKit
 *  tells. Seen where the seek bar or a list gets its size in the frame it is drawn (WEB-182). */
const noError = (e) => browserName === 'webkit' && /^ResizeObserver loop completed/.test(e.message)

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
  if (lookAfter) ctx.on('page', (p) => { pages.add(p); p.once('close', () => pages.delete(p)); void lookAfter(p) })
  const page = guardWaits(await ctx.newPage())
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
  page.on('pageerror', (e) => noError(e) || page.errors.push(`page error: ${e.message} ${(e.stack ?? '').split('\n')[1]?.trim() ?? ''}`))
  page.on('console', (m) => isError(m) && page.errors.push(`console error: ${m.text()} @ ${m.location().url}:${m.location().lineNumber}`))
  // These cases are about the analysis itself: the choice of a driver who has it open first (WEB-289); smoke's `first-recording` is about the debrief.
  await page.addInitScript(() => { try { localStorage.setItem('pacer.land', 'analysis'); if (localStorage.getItem('pacer.tools') === null) localStorage.setItem('pacer.tools', '1') } catch { /* a page without storage */ } })
  await page.addInitScript(() => {
    window.__csp = []
    // What the browser answered to each removal of a file, for a case that finds one left.
    const remove = globalThis.FileSystemFileHandle?.prototype.remove, said = window.__removals = []
    if (remove) FileSystemFileHandle.prototype.remove = function (...a) { return remove.apply(this, a).then(() => { said.push('removed') }, (e) => { said.push(e.name); throw e }) }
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

/** The clipboard, to be read by copied(): Chrome can be allowed it; no other lets a page read it unasked, so there what the page hands over is read. */
const clipboard = (page) => (browserName === 'chrome' ? page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.base).origin })
  : page.addInitScript(() => { const c = navigator.clipboard, write = c.writeText.bind(c); c.writeText = (s) => write(s).then(() => { window.__copied = s }) }))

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

async function exportDialog(page, what) {
  if (!(await page.$('dialog.xp[open]'))) await page.click('.xp-open')
  await page.waitForSelector('[data-export-go]')
  // Pressed in the page: a click from here waits for two drawn frames, and GitHub's machine twice drew none for 30 s (WEB-317).
  if (what) await page.locator(`[data-chip="${what}"]:enabled`).evaluate((e) => e.click())
}
async function exportStart(page, what = 'lap') {
  await exportDialog(page, what)
  // As the chip above, and for the same reason: "element is not stable" for 30 s (SRV-99).
  await page.locator('[data-export-go]:enabled').evaluate((e) => e.click())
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
/** Nothing past the right edge of a phone's page, in the page's own font and in a wide one (WEB-103: a
 *  Linux system font is a sixth wider than the Mac's, and a table fitted only the Mac's). Verdana, or
 *  DejaVu Sans, which has its widths, is on every machine this runs on; checked, or the second pass
 *  would prove nothing. A failure names the outermost of the widest elements: what a box of its own
 *  clips or scrolls does not count. A table stays inside its panel too, or it is drawn over the next. */
const WIDE = 'Verdana, "DejaVu Sans"'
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
      for (const e of document.body.querySelectorAll('*')) {   // seen ones: Firefox lays out what a closed panel holds too
        const r = e.getBoundingClientRect()
        if (r.width && r.right > right && !boxed(e) && e.checkVisibility()) { right = r.right; worst = `<${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> "${e.textContent.trim().slice(0, 40)}" ends at ${right.toFixed(1)}` }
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
/** The window this wide, and its media queries asked again: they are with the next frame, not with the size. */
const sized = async (page, width) => {
  await page.setViewportSize({ width, height: 800 })
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
}
/** What is behind "More" on one's own lap or session, and under "Settings" on Me (WEB-145, WEB-178), in sight. */
const more = async (page) => {
  if (await page.evaluate(() => location.hash.startsWith('#/me'))) {
    await page.click('.soc-profile .soc-filter >> text=Settings')
    return page.waitForSelector('.soc-set')
  }
  const b = page.locator('.soc-fold')
  if (await b.getAttribute('aria-expanded') === 'false') await b.click()
  await page.waitForSelector('.soc-own')
}
/** Waits until a social record whose id ends so is in the store, and says its id: a button shows a press before it is kept. */
const keptAs = async (page, end) => {
  for (let i = 0; i < 300; i++) {
    const id = await page.evaluate((end) => new Promise((ok) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => { const k = o.result.transaction('social').objectStore('social').getAllKeys(); k.onsuccess = () => { o.result.close(); ok(k.result.find((x) => x.endsWith(end)) ?? null) } }
    }), end)
    if (id) return id
    await page.waitForTimeout(100)
  }
  throw new Error(`no record …${end} was kept`)
}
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
  expect(b.toString('latin1', 0, 8) === 'PACERLAP' && b.readUInt16LE(8) === 1, `not a lap file: ${b.subarray(0, 16).toString('hex')}`)
  expect(sealOf(b.subarray(0, b.length - 32)).equals(b.subarray(b.length - 32)), 'its hash is not that of what is in it')
  let at = 16 + b.readUInt32LE(12)
  const m = JSON.parse(b.toString('utf8', 16, at)), parts = {}
  for (const p of m.parts) parts[p.name] = b.subarray(at, (at += p.bytes))
  expect(at === b.length - 32, `its parts end at ${at} of ${b.length - 32}`)
  return { m, parts }
}
/** A lap of `files` posted, and its page open. */
async function lapToSave(page, files, { caption = '' } = {}) {
  expect(await open(page, files, '?tosave') === 'laps', 'no laps')
  await page.getByRole('main').getByRole('button', { name: 'Share', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Post lap/ }).click()
  const sheet = page.getByRole('dialog').filter({ hasText: 'Post a lap' })
  await sheet.getByRole('combobox', { name: 'Caption' }).fill(caption)
  await sheet.getByRole('button', { name: 'Post', exact: true }).click()
  await page.getByRole('article').filter({ hasText: caption }).first().waitFor()
  const id = await page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAllKeys(); g.onsuccess = () => { o.result.close(); ok(g.result.find((k) => k.startsWith('post:u-')).slice(5)) } } }))
  await hash(page, `#/lap/${id}`)
  return id
}
/** The page's lap saved where there is no save dialog: the browser's own download, as bytes. */
async function download(page) {
  await page.getByRole('main').getByRole('button', { name: 'More', exact: true }).first().click()
  await page.getByText('Send to a friend').click()
  const go = page.getByRole('dialog').getByRole('button', { name: /^Save file/ }), who = page.getByRole('dialog', { name: 'Your name and picture' })
  await go.or(who).first().waitFor()
  if (await who.isVisible()) {   // it leaves with a name on it
    await who.getByRole('textbox').first().fill('Anna Öz')
    await who.locator('button[type=submit]').click()
  }
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), go.click()])
  expect(/ \d\.\d\d\.\d{3} .*\.pacerlap$/.test(d.suggestedFilename()), `it is called ${d.suggestedFilename()}`)
  return readFileSync(await d.path())
}
/** What is kept: the social records' keys (and, asked, their text) and the clips' files. */
const stored = (page, all = false) => page.evaluate(async (all) => {
  const files = [], d = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
  for await (const n of d.keys()) if (!n.startsWith('w')) files.push(n)   // w: the sample films, made meanwhile
  const recs = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(); g.onsuccess = () => { o.result.close(); ok(g.result) } } })
  return { files: files.sort(), keys: recs.map((r) => r.id).sort(), ...(all ? { text: JSON.stringify(recs) } : {}) }
}, all)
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
/** All that is kept, but for what is this browser's own: the marks of its changes, the ways to files and the computed Sessions. */
const allKept = async (page) => {
  const r = await page.evaluate(async () => {
    const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) })
    const of = (s) => new Promise((ok) => { const g = db.transaction(s).objectStore(s).getAll(); g.onsuccess = () => ok(g.result) })
    const social = await of('social'), sessions = await of('sessions'), pbs = await of('pbs'), files = {}
    db.close()
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
    for await (const [n, h] of dir.entries()) if (/^[uf]-/.test(n)) files[n] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await h.getFile()).arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    return { social: social.filter((x) => !/^(key:|rev$)/.test(x.id)), sessions: sessions.map(({ dir: _, cached: __, ...x }) => ({ ...x, chapters: x.chapters.map(({ handle: ___, ...c }) => c) })), pbs, files, settings: Object.fromEntries(['pacer.units', 'pacer.previews', 'pacer.cues', 'pacer.small-video'].map((k) => [k, localStorage.getItem(k)])) }
  })
  const byName = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, byName(o[k])])) : Array.isArray(o) ? o.map(byName) : o)
  // A lap's trace is in its record or beside it (WEB-148); one of no lap is left to be seen.
  const recs = new Map(r.social.map((x) => [x.id, x]))
  for (const x of r.social) { const t = x.post && !x.post.trace && recs.get(`~trace:${x.post.id}`); if (t) { x.post.trace = t.trace; recs.delete(t.id) } }
  return { ...byName(r), social: Object.fromEntries([...recs.values()].map((x) => [x.id, byName(x)])) }
}
/** Restore… with this file: resolves once it says what it holds, or why it can't be read. */
async function openRestoring(page, path) {
  if (!(await page.evaluate(() => location.hash)).startsWith('#/library')) await hash(page, '#/library')
  await page.getByRole('button', { name: 'Back up, restore and your data' }).click()
  const pick = page.waitForEvent('filechooser')
  await page.getByRole('dialog').getByRole('button', { name: /^Restore/ }).click()
  await (await pick).setFiles(path)
  await page.waitForSelector('.bak-dialog [data-adds], .bak-dialog .soc-err', { timeout: 60000 })
}
const restoring = async (page) => {
  await page.click('.bak-dialog button.primary')
  await page.locator('.bak-dialog h2:text-is("Restored"), .bak-dialog .soc-err').first().waitFor({ timeout: 60000 })
  expect(!await page.$('.bak-dialog .soc-err'), await text(page, '.bak-dialog .soc-err'))
  const said = await text(page, '.bak-dialog [role=status]')
  await page.click('.bak-dialog >> text=Done')
  await page.waitForSelector('.bak-dialog', { state: 'detached' })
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
const driveRow = (n, more = {}) => { const at = Date.UTC(2026, 10, n), c = { name: `GX01${n}000.MP4`, size: 1000 + n, lastModified: at }; return ['recording', { id: `GX${n}000:${c.size}:${at}`, key: `GX${n}000`, name: c.name, date: at, bytes: c.size, track: 'Known', lapCount: 1, fastestS: 50, fastestN: 1, lapTimes: [50], chapters: [c], savedAt: at, cached: false, ...more }] }
const firstUnlike = (a, b, at = '') => {
  if (JSON.stringify(a) === JSON.stringify(b)) return null
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return `${at}: ${JSON.stringify(a)?.slice(0, 80)} became ${JSON.stringify(b)?.slice(0, 80)}`
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = firstUnlike(a[k], b[k], `${at}.${k}`); if (d) return d }
  return `${at}: in another order`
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

const cases = {
  // 1. A GoPro recording plus a NEWER clip with no GPS: the GoPro one opens.
  async 'mixed-drop-newer-clip'(page) {
    const got = await open(page, [...gp(), ...clip()])
    expect(got === 'laps', `showed ${got}: ${await text(page, '.error')}`)
    const line = await text(page, '.notice span')
    expect(line === 'Opened recording 9001 · 2 chapters; set aside VID_20261219.mp4 (no GoPro telemetry).', `notice: ${line}`)
    return `${await lapCount(page)} laps from ${basename(gp()[0])}; "${line}"`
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
      await exportStart(page)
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
  // away. With that one closed, the first reloaded leaves two versions kept, not four.
  async 'sw-old-tab-keeps-all'() {
    const own = await deployed()
    let page = await newPage(own.url)
    const context = page.context()
    try {
      await page.goto(own.url)
      await own.kept(page)
      const three = await context.newPage(), film = []   // of the same build; what it does about the demo's film
      const ofFilm = (what) => (r) => /demo-.*\.mp4$/.test(r.url()) && film.push(`${what(r)} at ${((Date.now() - from) / 1000).toFixed(1)} s`)
      let from = Date.now()
      three.on('request', ofFilm(() => 'asked for')).on('response', ofFilm((r) => `answered ${r.status()}`)).on('requestfailed', ofFilm((r) => r.failure()?.errorText))
      await three.goto(own.url)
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
      // WEB-181. The demo, first opened now: its laps were kept with the rest; its film was not, and is gone from the server: the drawn view.
      expect(own.film.length === 1 && own.files.some(([u]) => /demo-.*\.bin$/.test(u)), `the demo's files: ${own.film}`)
      await hash(three, '#/analyse')
      from = Date.now()
      await three.click('#demo')
      await three.waitForSelector(`${LAPS}, .error`, { timeout: 30000 })
      expect((await three.$$(LAPS)).length === 8, `the demo after the deploys: ${await three.$('.error') ? await text(three, '.error') : 'not eight laps'}`)
      // By the clock and with time: a machine this busy draws no frame for seconds, and the line stood there when the 15 s were over (WEB-270).
      await three.waitForFunction(() => /^No video/.test(document.querySelector('.slot-video .player-note')?.textContent ?? ''), null, { timeout: 45000, polling: 200 }).catch(async () => expect(false, `the demo without its film says "${await text(three, '.slot-video .player-note')}" ${((Date.now() - from) / 1000).toFixed(1)} s after the click; the film: ${film.join(', ') || 'never asked for'}`))
      expect(!await three.$('.slot-video video, .error'), 'a player without a film, or an error')
      await three.close()
      await page.setInputFiles('#file', gp())
      await page.waitForSelector(`${LAPS}, .error`, { timeout: 30000 })
      expect(await page.$(LAPS), `a recording dropped after the deploys: ${await text(page, '.error')}`)
      const versions = () => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('pacer-')).length)
      expect(await versions() === 4, `${await versions()} versions kept while the tab is open`)
      await two.close()
      // The page asks for files of the version before all the while, as one does that is long at its chunks: a store looked into as it was tidied away was made anew by that, empty, and
      // stood there for good as if it were the newest (SRV-94).
      await page.addInitScript((u) => { const end = Date.now() + 5000, ask = () => { if (Date.now() < end) { for (let i = 0; i < 6; i++) void fetch(`${u}?${i}`).catch(() => {}); setTimeout(ask, 2) } }; ask() }, own.assets.at(-1))
      await page.reload()   // the one page there is; as it is asked for, the page it replaces is still open (WEB-174)
      await until(page, async () => (await caches.keys()).filter((k) => k.startsWith('pacer-')).length === 2, 'the old versions are not tidied away', 10000).catch(async (e) => { throw new Error(`${e.message}: ${await versionsOf(page)}`) })
      return `three deploys: ${own.files.length} files of the open tab's build still there, ${dead.length} workers start, the demo opens without its film, a drop opens; reloaded alone, 4 versions become 2`
    } finally {
      await context.close()
      own.server.kill()
    }
  },

  // WEB-337. The page asks for something in the very moment the versions change places, three deploys running: Chrome started the old version anew
  // for it, let it stay until nobody had asked for anything for 30 s, and then the page's requests went past every version to the server, which
  // has its files no more. The new version is in charge within seconds of that, and the page has its own files still, with no reload.
  async 'sw-asked-in-the-change'() {
    const own = await deployed(), page = await newPage(own.url), took = []
    let held = 0
    try {
      await page.goto(own.url)
      await own.kept(page)
      await page.evaluate(() => { window.__same = true })
      for (const n of [1, 2, 3]) {
        const from = Date.now()
        await own.deploy(page, n, 'then')
        took.push(((Date.now() - from) / 1000).toFixed(1))
        held += await page.evaluate(() => Number(window.__held))
        const wrong = await page.evaluate(async (urls) => (await Promise.all(urls.map(async (u) => (/html/.test((await fetch(u)).headers.get('content-type')) ? u : null)))).filter(Boolean), own.assets.filter((f) => f.endsWith('.js')))
        expect(!wrong.length, `after deploy ${n}, ${wrong.length} of the page's own files came from the server: ${wrong.slice(0, 3).join(' ')}`)
      }
      expect(await page.evaluate(() => window.__same === true), 'the page was loaded anew')
      expect(held > 0, 'no request came in the change: this proves nothing')
      return `asked in the middle of ${held} changes of three, the new versions were in charge after ${took.join(', ')} s; the page's own files still come`
    } finally {
      await page.context().close()
      own.server.kill()
    }
  },

  // SRV-99. On a slow line the app is not put by; Settings says so, and who asks for it there has it.
  async 'sw-slow-line'() {
    if (browserName !== 'chrome') return 'only Chrome has a line here that can be made slow'
    const own = await deployed(), page = await newPage(own.url), context = page.context(), line = await context.newCDPSession(page), at = (mbit) => line.send('Network.emulateNetworkConditions', { offline: false, latency: mbit ? 150 : 0, downloadThroughput: mbit ? (mbit * 1e6) / 8 : -1, uploadThroughput: -1 })
    try {
      await at(1.6)
      await page.goto(own.url + '#/me?privacy')
      await until(page, () => Number(localStorage.getItem('pacer.line.slow')) > 0, 'the line was not found to be slow')
      expect(await page.evaluate(async () => !(await navigator.serviceWorker.getRegistration()) && !(await caches.keys()).length), 'it was put by on a slow line')
      const said = page.locator('.st-line', { hasText: 'Works offline' })
      expect(/Not yet/.test(await said.innerText()), 'Settings does not say that it is not kept')
      await at(0)
      await said.getByRole('button', { name: 'Get it now' }).click()
      await own.kept(page)
      await said.getByLabel('On').waitFor()
      return 'at 1.6 Mbit/s nothing is put by, and Settings says so; asked for there, all of it is'
    } finally {
      await context.close()
      own.server.kill()
    }
  },

  // SRV-45. An app on a phone is only come back to, never opened: after a while away it is the new version's, but for a page something is typed on.
  async 'sw-app-comes-back'() {
    const own = await deployed(), page = await newPage(own.url)
    try {
      // Away for so many minutes: hidden, the clock put on, there again.
      const away = (min) => page.evaluate((min) => {
        const now = Date.now, hide = (on) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => on }); document.dispatchEvent(new Event('visibilitychange')) }
        hide(true)
        Date.now = () => now() + min * 60_000
        hide(false)
      }, min)
      const same = () => page.evaluate(() => window.__same === true)
      await page.goto(own.url + '#/search')
      await own.kept(page)
      await page.waitForSelector('main input[type=search]')
      await page.evaluate(() => { window.__same = true })
      await away(20)
      await page.waitForTimeout(500)
      expect(await same(), 'with no new version the page was opened anew')
      await own.deploy(page, 1)
      await page.fill('main input[type=search]', 'half a wor')
      await away(40)
      await page.waitForTimeout(500)
      expect(await same() && await page.inputValue('main input[type=search]') === 'half a wor', 'what was typed went with the old version')
      await page.fill('main input[type=search]', '')
      await away(1)
      await page.waitForTimeout(500)
      expect(await same(), 'opened anew after a minute away')
      await away(19)
      await page.waitForFunction(() => window.__same !== true && document.querySelector('main input[type=search]'), null, { timeout: 45000 }).catch(() => { throw new Error('after a while away the page is still the old version') })
      return 'kept while something was typed and after a minute away, opened anew after nineteen'
    } finally {
      await page.context().close()
      own.server.kill()
    }
  },

  // WEB-187. A tab closed while a new version waits for its moment (WEB-174): the version is there at the next visit all the same, whole.
  async 'sw-closed-while-waiting'() {
    const own = await deployed(), page = await newPage(own.url), context = page.context()
    try {
      await page.goto(own.url)
      await own.kept(page)
      const over = own.deploy(page, 1).then(() => 'took over', () => 'closed')
      await until(page, async () => (await caches.keys()).includes('pacer-deploy00001') && !!(await navigator.serviceWorker.getRegistration()).installing, 'no new version came')
      await page.close()
      expect(await over === 'closed', 'it took over before the tab was closed: this proves nothing')
      const next = await context.newPage(), from = Date.now()
      await next.goto(own.url)
      // A page asks for its last files as Home comes in, and the new version waits for a rest in that (sw.js): it is timed from there (WEB-280).
      await next.waitForFunction(() => document.querySelector('#social article') && !document.querySelector('#social [aria-busy=true]'), null, { timeout: 45000 }).catch(() => { throw new Error('Home did not come in at the next visit') })
      const inCharge = (tab) => until(tab, async () => { const r = await navigator.serviceWorker.getRegistration(); return !r.installing && !r.waiting && r.active.state === 'activated' && !!(await (await caches.open('pacer-deploy00001')).match('./')) && (await (await fetch('core.wasm?v=00000001')).text()) === 'core 1' }, 'the new version never took over', 20000)
      // Opened again in the very second the new version steps in, this visit's requests hold the browser back from the change (WEB-305): the page has to
      // work as it is, and the visit after it be the new version's.
      let visit = 'the next visit'
      await inCharge(next).catch(async (e) => {
        if (await next.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting?.state) !== 'installed') throw e
        await next.evaluate(() => { location.hash = '#/compare' })
        await next.waitForSelector('main h1, main h2', { timeout: 20000 })
        visit = 'the visit after the next'
        const last = await context.newPage()
        await next.close()
        await last.goto(own.url)
        await inCharge(last).catch(async (e) => { throw new Error(`${e.message}: ${await versionsOf(last)}`) })
      })
      return `closed while it waited, the new version is in charge ${((Date.now() - from) / 1000).toFixed(1)} s after the start of the next visit, in ${visit}`
    } finally {
      await context.close()
      own.server.kill()
    }
  },

  // 4 + 6. A drop while an export runs: one line, not opened. Then Cancel: no empty file left, and
  //    the held drop opens (WEB-69).
  //    WEB-264: a file being written is locked, and a worker inside a long codec or canvas call is not over when it is ended: the empty file
  //    stayed behind. So here it is held up in the picture it draws, for longer than anything below waits. Before that, a cancel at once
  //    after the pick, and a little later, as the file is opened. No service worker: its copy of the script would not be held up.
  async 'export-cancel-and-drop'() {
    const page = await newPage(site.url, { serviceWorkers: 'block' })
    try {
    // WEB-39: the dropped recording is made BEFORE the export starts. short() is lazy and its
    // first call runs synth_gopro synchronously, which blocked this script for as long as a CI
    // runner's whole export took: the export was saved, the drop rightly accepted, no line shown.
    short()
    expect((await open(page, gp())) === 'laps', 'no laps')
    const before = await lapCount(page)
    const there = () => page.evaluate(async () => {
      try {
        const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()
        return `${f.size} bytes`
      } catch {
        return null
      }
    })
    const removals = () => page.evaluate(() => window.__removals.join(', ') || 'none')
    for (const ms of [0, 20, 80, 300]) {
      await exportDialog(page, 'lap')
      await page.evaluate(async (ms) => {
        const pick = window.showSaveFilePicker, soon = () => new Promise((ok) => setTimeout(ok, 1))
        let to = null
        window.showSaveFilePicker = async (o) => (to = await pick(o))
        document.querySelector('[data-export-go]').click()
        while (!to) await soon()
        window.showSaveFilePicker = pick
        await new Promise((ok) => setTimeout(ok, ms))
        while (!document.querySelector('.xp-stop')) await soon()
        document.querySelector('.xp-stop').click()
      }, ms)
      await page.waitForSelector('[data-export=running]', { state: 'detached', timeout: 10000 })
      expect(await there() === null, `cancelled ${ms} ms after the pick: a file of ${await there()} is left; its removals: ${await removals()}`)
    }
    await page.evaluate(() => { new BroadcastChannel('edge-held').onmessage = () => { window.__held = true } })
    await page.context().route(/export\.worker-.*\.js/, async (r) => {
      const res = await r.fetch().catch(() => null)   // the page has gone, or ended the worker that asked
      if (res) await r.fulfill({ response: res, body: `{ const C = OffscreenCanvasRenderingContext2D.prototype, draw = C.drawImage; let n = 0
        C.drawImage = function (...a) { if (n++ === 2) { new BroadcastChannel('edge-held').postMessage(0); for (const end = Date.now() + 30000; Date.now() < end;); } return draw.apply(this, a) } }
        ${await res.text()}` }).catch(() => {})
    })
    await exportStart(page)
    await page.waitForFunction(() => window.__held, null, { timeout: 60000 })
    await drop(page, short())
    await page.waitForSelector('.error', { timeout: 5000 })
    const line = await text(page, '.error span')
    expect(line === 'Export in progress — the new recording opens when it finishes or you cancel.', `line: ${line}`)
    expect((await lapCount(page)) === before && (await page.$('[data-export=running]')), 'the drop replaced the session')
    const took = await page.evaluate(async () => {
      const from = performance.now()
      document.querySelector('.xp-stop').click()
      while (document.querySelector('[data-export=running]')) await new Promise((ok) => setTimeout(ok, 5))
      return performance.now() - from
    })
    expect(took < 2500, `cancelled, it took ${(took / 1000).toFixed(1)} s to say so: the worker was waited for (3 s) before it was ended`)
    const left = await there()   // gone before the panel says it is over
    expect(left === null, `a cancelled export left ${await page.evaluate(() => window.__savedAs)} (${left}); its removals: ${await removals()}`)
    // WEB-69: the line's promise kept — the held drop opens once the export ends, the line goes.
    const opened = await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length !== n &&
      !document.querySelector('.error'), [LAPS, before], { timeout: 60000 }).then(() => true, () => false)
    expect(opened, `after Cancel the dropped recording did not open (${await lapCount(page)} laps, was ${before}; line: ${await text(page, '.error span')})`)
    expect(!page.errors.length, page.errors.join(' | '))
    return `"${line}"; after Cancel no file is left, 0 to 300 ms after the pick and with the worker held up (over in ${took.toFixed(0)} ms), and the dropped recording opens (${before} → ${await lapCount(page)} laps)`
    } finally {
      await page.context().close()
    }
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
    {
      for (const ms of [0, 10, 50, 200]) {
        expect((await open(page, gp())) === 'laps', 'no laps')
        const before = await lapCount(page)
        // The real button is a chunk of its own, a moment behind the laps when others share the machine (WEB-130).
        await exportDialog(page, 'lap')
        const cdp = browserName === 'chrome' ? await page.context().newCDPSession(page) : null
        await cdp?.send('Emulation.setCPUThrottlingRate', { rate: 8 })
        await stageDrop(page, short())
        await page.evaluate(async (wait) => {
          document.querySelector('[data-export-go]').click()
          if (wait) await new Promise((ok) => setTimeout(ok, wait))
          window.__fireDrop()
        }, ms)
        await page.waitForSelector('.error', { timeout: 10000 }).catch(() => null)
        const line = await text(page, '.error span')
        const at = `${ms}`
        if (line !== 'Export in progress — the new recording opens when it finishes or you cancel.') bad.push(`${at}: line ${line}`)
        else {
          // Cancel is pressed in the task that finds it (WEB-130): a pointer's way there could take longer than the export.
          const laps = await page.waitForFunction((sel) => {
            const b = document.querySelector('[data-export=running]') && document.querySelector('.xp-stop'), n = document.querySelectorAll(sel).length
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
    return `refused at ${seen.join(' ')} ms after the click (8x CPU throttle)`
  },

  // 4b. A reload mid-export (WEB-42): the picked file is never left PARTIAL. The writable writes
  //    to a swap file that only replaces the picked one on close, so what can be left is the empty
  //    file the picker created (when the pagehide removal does not finish) — or nothing.
  async 'reload-mid-export'(page) {
    expect((await open(page, gp())) === 'laps', 'no laps')
    await exportStart(page)
    // "Exporting 0%" stands there before a file is picked.
    // On CI's processor, three cases at once, a green run waited most of 15 s for the first frames (WEB-251). A failure says how far it was.
    const far = () => page.evaluate(() => ({ kind: document.querySelector('[data-export]')?.dataset.export, says: ['.xp-open', '.export-foot'].map((q) => document.querySelector(q)?.textContent).join(', '), name: window.__savedAs }))
    let is = await far()
    for (const end = Date.now() + 60000; is.kind === 'running' && !(is.name && /[1-9]\d*%/.test(is.says)) && Date.now() < end; is = await far()) await page.waitForTimeout(50)
    expect(is.kind === 'running' && /[1-9]\d*%/.test(is.says), `no export under way to reload in: ${JSON.stringify(is)}`)
    const name = await page.evaluate(() => window.__savedAs)
    expect(name, 'the export wrote before a file was picked: nothing to look for')
    await page.reload()
    const look = () => page.evaluate(async (n) => {
      const dir = await navigator.storage.getDirectory()
      const names = []
      for await (const k of dir.keys()) names.push(k)
      try {
        return { size: (await (await dir.getFileHandle(n)).getFile()).size, names }
      } catch {
        return { size: null, names }
      }
    }, name)
    // The browser takes its swap file away itself once the old page's worker is gone: not at once on a slow machine.
    let left = await look()
    const from = Date.now()
    for (; left.names.some((k) => k.endsWith('.crswap')) && Date.now() - from < 10000; left = await look()) await page.waitForTimeout(200)
    expect(left.size === null || left.size === 0, `a reload left ${name} at ${left.size} bytes`)
    expect(!left.names.some((k) => k.endsWith('.crswap')), `a swap file was left: ${left.names.join(', ')}`)
    return `after the reload ${name} is ${left.size === null ? 'gone' : 'empty (0 bytes)'}; no swap file ${Date.now() - from} ms later`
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
    const line = await text(page, '.video-only-line > span:not([id])')
    expect(got === 'video-only' && line === 'The kart never moved in this recording, so there are no laps.',
      `showed ${got}: ${line ?? (await text(page, '.error'))}`)
    return `"${line}"`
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
    await page.waitForFunction(() => document.getElementById('msg').textContent === 'No video in what you chose (GOPR0001.JPG) — drop the GoPro video or its folder, or a .vbo, .csv or .gpx of another logger.', null, { timeout: 5000 })
    let slow = [0, '']
    for (const [name, want] of Object.entries(KEPT)) await step(name, async () => {
      const got = await dropped(page, () => drop(page, o[name])), file = basename(o[name][0])
      if (got.ms > slow[0]) slow = [got.ms, name]
      if (want) expect(got.laps === (typeof want === 'number' ? want : 0), `${got.laps} valid laps, the desktop ${want}: ${JSON.stringify(got)}`)
      else expect(got.video?.startsWith(`${file}: This recording has no GPS, so no lap can be timed; the video still plays. `), `says ${JSON.stringify(got)}`)
      if (typeof want === 'string') {
        const plain = name === 'phone' || name === 'pcm', line = plain || name === 'timelapse' ? got.video : got.error   // the page has more to offer for one than the desktop (WEB-313)
        expect(line === (plain ? `${file}: this video does not know where the kart was, so no lap can be timed from it.` : `${file}: ${want}${got.video ? ' The video still plays.' : ''}`), `says ${JSON.stringify(got)}`)
      }
      expect(!got.notices.length, `a notice: ${got.notices}`)
      // By the clock, not by frames drawn (WEB-291): run 51658721745 had the right line on screen and 15 s without a look at it.
      if (name === 'unplayable') await page.waitForFunction(() => /^This browser can't play this video \(.*Laps, map and chart still work/.test(document.querySelector('.player-fail')?.textContent), null, { timeout: 15000, polling: 100 }).catch(async () => expect(false, `no line on a film that does not play; ${await page.evaluate(() => `it says ${JSON.stringify(document.querySelector('.player-fail, .player-status')?.textContent ?? null)}, the player went through ${JSON.stringify(window.__pacerProxy?.events.map((e) => `${Math.round(e.at)} ${e.what}`))} by ${Math.round(performance.now())} ms`)}`))
      else if (['big', 'tall240', 'timelapse'].includes(name)) await videoPlays(page)
      if (name === 'junk') for (const w of [360, 768, 1280]) { await sized(page, w); await fits(page, `its line at ${w}`) }
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${Object.keys(KEPT).length} kinds of file as on the desktop${desk ? '' : ' (kept answers)'}; the slowest, ${slow[1]}, in ${slow[0]} ms; 0 foreign requests`
  },

  // 13h. WEB-285: another logger's files, whole, cut, foreign and hostile: laps, or one plain line, and the page goes on.
  async 'logger-files'(page) {
    const dir = mkdtempSync(join(tmpdir(), 'pacer-edge-logger-')), out = foreign(page), at = (n) => join(dir, n)
    try {
      const make = (n, ...kind) => { execFileSync(join(web, 'node_modules/.bin/tsx'), [join(web, 'src/demux/logger_synth.ts'), at(n), ...kind], { stdio: 'pipe' }); return at(n) }
      const put = (n, body) => { writeFileSync(at(n), body); return at(n) }
      const vbo = make('whole.vbo'), text = readFileSync(vbo, 'latin1'), head = text.slice(0, text.indexOf('[data]'))
      const good = { vbo, 'RaceChrono CSV': make('chrono.csv', 'racechrono'), 'AiM CSV': make('aim.csv', 'aim'), 'RaceChrono v2': make('chrono2.csv', 'racechrono2'), 'a plain CSV': make('plain.csv', 'plain'), GPX: make('watch.gpx') }
      const cut = put('cut.vbo', text.slice(0, Math.floor(text.length * 0.6) - 9))
      const bad = {
        'empty.vbo': ['', 'it is empty (0 bytes)'],
        'noise.vbo': [Buffer.from(Array.from({ length: 40000 }, (_, i) => (i * 7919 + (i >> 3)) & 255)), ''],
        'shopping.csv': ['item,price\nmilk,1.20\nbread,2.10\n', 'it has no table with latitude, longitude, speed and time'],
        'noplace.csv': ['time,speed\n' + Array.from({ length: 500 }, (_, i) => `${i / 10},${40 + (i % 9)}`).join('\n'), ''],
        'headonly.vbo': [head, ''],
        'untimed.gpx': [`<gpx>${'<trkpt lat="47.1" lon="8.2"/>'.repeat(500)}</gpx>`, 'its points have no times, so no lap can be timed'],
        'oneline.csv': ['a'.repeat(3e6), 'it has a line too long for a log'],
        '<img src=x onerror=alert(1)>.csv': ['x,y\n1,2\n', ''],
      }
      await page.goto(page.base + '?perf')
      await step('AiM\'s own file', async () => {
        await drop(page, [put('friday.xrk', 'x')])
        await page.waitForFunction(() => /^AiM's own files can't be read here \(friday\.xrk\): export the session as CSV/.test(document.getElementById('msg').textContent), null, { timeout: 30000, polling: 200 })
          .catch(async () => expect(false, `after 30 s the page says "${await page.evaluate(() => document.getElementById('msg')?.textContent)}"`))   // the first drop loads the reader: as long as any other (WEB-309)
      })
      for (const [name, file] of Object.entries(good)) await step(name, async () => {
        const got = await dropped(page, () => drop(page, [file]))
        expect(got.laps === 8 && !got.error, `not its eight laps: ${JSON.stringify(got)}`)
        await page.getByText(/^No video: another logger's/).waitFor({ timeout: 5000 })
        expect(!(await page.locator('.session video').count()), 'a video element for a file with none')
      })
      await step('a GoPro that knows no place, and a log beside it', async () => {
        const got = await dropped(page, () => drop(page, [...still(), vbo]))
        expect(got.laps === 8 && !got.error, `not the log's eight laps: ${JSON.stringify(got)}`)
        await page.locator('.lu, .session video').first().waitFor({ timeout: 10000 })   // its film: placed, or asked about
        if (await page.locator('.lu').count()) await page.getByRole('button', { name: 'Close' }).click()
      })
      await step('cut short', async () => {
        const got = await dropped(page, () => drop(page, [cut]))
        expect(got.laps >= 3 && got.laps < 8 && !got.error, `the laps before the cut: ${JSON.stringify(got)}`)
      })
      let slow = 0
      for (const [name, [body, why]] of Object.entries(bad)) await step(name, async () => {
        const got = await dropped(page, () => drop(page, [put(name, body)]))
        expect(got.error?.startsWith(`${name} can't be opened: ${why}`) && got.error.endsWith('.') && !got.laps, `says ${JSON.stringify(got)}`)
        slow = Math.max(slow, got.ms)
      })
      expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
      return `${Object.keys(good).length} formats, 8 laps each; ${Object.keys(bad).length} refused in a line, the slowest in ${slow} ms; 0 foreign requests`
    } finally { rmSync(dir, { recursive: true, force: true }) }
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
        Object.defineProperty(e, 'dataTransfer', { value: { files: [], types: ['Files'], items: [{ kind: 'file', getAsFileSystemHandle: () => Promise.resolve(root) }] } })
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
      const one = got.laps === 4 ? [4, '0070 · 3 chapters; set aside GX010070.MP4'] : [3, '0070; set aside recording 0070 · 3 chapters']
      expect(got.laps === one[0] && got.notices.join() === `Opened recording ${one[1]} (another recording — open it separately).`, JSON.stringify(got))
    })
    await step('a file of the folder that cannot be had', async () => {
      const got = await dropped(page, pick([[a, 'GX010070.MP4'], [b, 'GX020070.MP4'], [c, 'GX030070.MP4']], 'GX020070.MP4'))
      expect(got.laps === 2 && got.notices.join() === 'Skipped GX020070.MP4 (not there any more): the recording jumps across it, so a lap timed across the gap is wrong.', JSON.stringify(got))
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${Object.keys(drops).length} mixed drops as on the desktop${desk ? '' : ' (kept answers)'}; a card's folder opens in silence; two cards' 0070 stay two; 0 foreign requests`
  },

  // WEB-165. A tab of an older build that does not let go of the store, for it hangs or keeps it: the page says which
  // tab to close and shows nobody an empty store; once it is free, what was kept is there and what was done meanwhile is kept, by itself.
  async 'store-older-tab'(page) {
    const out = foreign(page)
    await page.goto(`${page.base}?perf`)
    await keepIn(page, 'gp', gp())
    await openFrom(page, 'gp')
    await putRecs(page, [['social', { id: 'like:s9', at: 5 }]])
    const older = await page.context().newPage()
    await page.goto('about:blank')
    await older.goto(page.base + 'icons/icon-192.png')
    // the same store as the build before kept it, held by a tab that lets go when asked (`keeps`: it does not)
    const hold = (keeps) => older.evaluate((keeps) => new Promise((ok, no) => {
      const names = ['sessions', 'cache', 'pbs', 'social'], o = indexedDB.open('pacer')
      o.onsuccess = () => {
        const from = o.result, t = from.transaction(names), all = names.map((n) => t.objectStore(n).getAll())
        t.oncomplete = () => {
          from.close()
          const d = indexedDB.deleteDatabase('pacer')
          d.onerror = d.onblocked = () => no(new Error('not deleted'))
          d.onsuccess = () => {
            const q = indexedDB.open('pacer', 2)
            q.onupgradeneeded = () => names.forEach((n, i) => { const s = q.result.createObjectStore(n, { keyPath: n === 'pbs' ? 'track' : 'id' }); for (const r of all[i].result) s.put(r) })
            q.onsuccess = () => { window.__db = q.result; if (!keeps) q.result.onversionchange = () => q.result.close(); ok() }
          }
        }
      }
    }), keeps)
    const waits = async (p) => {
      await p.waitForSelector('#pacer-wait', { timeout: 15000 })
      const said = await text(p, '#pacer-wait')
      expect(/^Pacer is open in another tab.*Close that tab.*by itself\./.test(said), said)
    }
    await step('a tab that keeps it', async () => {
      await hold(true)
      await page.goto(`${page.base}#/library`)
      await waits(page)
      expect(!(await page.$('.soc-library .soc-empty')), 'an empty library is shown')
      await fitsAll(page, (w) => `the line at ${w}`)
      await older.evaluate(() => window.__db.close())
      await page.waitForSelector('main li[data-id]', { timeout: 10000 })
      expect(!(await page.$('#pacer-wait')), 'the line stays')
    })
    await step('a tab that hangs, of which the browser says nothing, and a recording meanwhile', async () => {
      await page.goto('about:blank')
      await hold(false)
      const hung = older.evaluate(() => new Promise((ok) => { setTimeout(() => { for (const until = Date.now() + 12000; Date.now() < until;); ok() }) }))   // it answers nobody
      await page.goto(`${page.base}?perf`)
      await waits(page)
      expect(!(await page.$('#recent .recent-open')), 'the store is open: this proves nothing')
      await page.setInputFiles('#file', slower())
      await page.waitForSelector(LAPS, { timeout: 30000 })
      await hung
      await page.waitForSelector('#pacer-wait', { state: 'detached', timeout: 10000 })
      // It is kept once the store is there, its Session copied: the page is left only then (a second was not enough on CI's processor).
      const kept = async () => (await allKept(page)).sessions.map((r) => r.name)
      for (const end = Date.now() + 30000; (await kept()).length < 2;) {
        expect(Date.now() < end, `30 s after the store was free it holds ${await kept()}; the page says ${await text(page, '#pacer-wait, #pacer-old, .error')}`)
        await page.waitForTimeout(100)
      }
      await page.goto(`${page.base}#/library`)
      await page.waitForFunction(() => document.querySelectorAll('main li[data-id]').length === 2, null, { timeout: 10000 }).catch(async () => expect(false, `the library lists ${await page.$$eval('main li[data-id]', (l) => l.length)} of the ${(await kept()).length} recordings kept`))
      expect(JSON.stringify(await allKept(page)).includes('like:s9'), 'a like went')
    })
    expect(!out.length, `requests elsewhere: ${out}`)
    return 'an older tab that keeps the store and one that hangs: one line says to close it, no empty library; once it is free both recordings and a like are there; whole at 360, 768 and 1280 px; 0 foreign requests'
  },

  async 'csp-header'(page) {
    const res = await page.goto(page.base)
    const csp = res.headers()['content-security-policy'] ?? ''
    expect(/script-src 'self' 'wasm-unsafe-eval' 'sha256-/.test(csp) && /connect-src 'self'/.test(csp), `CSP: ${csp || 'none'}`)
    await hash(page, '#/analyse')
    await page.click('#demo')
    await page.waitForSelector(LAPS, { timeout: 30000 })
    return `${csp.split(';').length} directives; the demo runs under them`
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
    const chip = (of, n) => page.locator('.xp-ab').nth(of).getByRole('button', { name: new RegExp(`^(Lap )?${n}\\b`) }).first().click()
    const seg = (name, i) => page.click(`[data-seg="${name} ${i}"]`)
    const pair = async (layout) => { await exportDialog(page, 'compare'); await chip(0, A); await chip(1, B); await seg('Layout', layout); await seg('Size', 99999) }
    // One export of the pair: the panes at (0, 0) and `at`, in a w × h file whose numbers say which frames it shows.
    const exported = async (w, h, at) => {
      const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[export]'), timeout: 180000 })
      await page.click('[data-export-go]')
      await Promise.race([said, page.waitForSelector('[data-export=error]', { timeout: 180000 })])
      expect(!(await page.$('[data-export=error]')), await text(page, '[data-export=error] [role=alert]'))
      await page.waitForSelector('.xp-ok')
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
    await pair('stack')
    const { ratio, name, v } = await exported(320, 360, [0, 180])
    if (throttle === 1 && !process.env.CI) expect(ratio > 1, `exported at ${ratio}x real time`)

    await pair('side')
    const wide = await exported(640, 180, [320, 0])
    // again: a drop during it is held, Cancel leaves nothing, the drop then opens
    const before = await lapCount(page)
    await exportStart(page, 'compare')
    await page.waitForFunction(() => /\d+%/.test(document.querySelector('[data-export=running]')?.textContent ?? ''), null, { timeout: 15000 })
    await drop(page, short())
    await page.waitForSelector('.error', { timeout: 5000 })
    expect((await text(page, '.error span')) === 'Export in progress — the new recording opens when it finishes or you cancel.', `line: ${await text(page, '.error span')}`)
    expect((await lapCount(page)) === before && !!(await page.$('[data-export=running]')), 'the drop replaced the session')
    await page.click('.xp-stop')
    await page.waitForSelector('[data-export=running]', { state: 'detached', timeout: 10000 })
    await page.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > 0 && document.querySelectorAll(sel).length !== n && !document.querySelector('.error'), [LAPS, before], { timeout: 15000 })
    const left = await page.evaluate(async () => { const k = []; for await (const n of (await navigator.storage.getDirectory()).keys()) k.push(n); return k.filter((n) => /mp4|crswap/.test(n)) })
    expect(!left.length, `a cancelled comparison left ${left.join(', ')}`)
    expect(!out.length, `asked ${out.slice(0, 3)}`)
    return `lap ${A} (across the seam) over lap ${B}: ${name}, ${v.width}×${v.height}, ${KEPT.n} frames, ${v.duration} s, ${KEPT.at.length} sampled frames show the desktop's moment of both laps` +
      `${desk ? '' : ' (the desktop not importable here: its kept answer)'}; ${ratio}x real time; side by side ${wide.v.width}×${wide.v.height}, the same frames; cancelled: no file, the held drop opened`
  },

  // WEB-248. "Save a clip" of a comparison whose laps run over from one of the recording's files into the next: every frame of the saved clip shows
  // the source frame of its moment, over the join too, the whole lap and a corner that lies on it, at half speed as well; cancelled, no file is left.
  async 'duo-seam'(page) {
    const files = marked3(), out = foreign(page), FPS = 30000 / 1001
    const probe = (f, ...more) => JSON.parse(execFileSync(join(dirname(ffmpeg), 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_streams', ...more, '-of', 'json', f], { encoding: 'utf8', maxBuffer: 1 << 27 }))
    const first = files.reduce((all, f) => [...all, all.at(-1) + Number(probe(f).streams[0].nb_read_frames)], [0])   // each file's first number
    await page.addInitScript(() => {   // what the worker is given: the laps' times and the files
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (m, ...more) { if (m?.mode === 'duo') window.__duo = { duo: m.duo, films: m.films.map((f) => f?.map((c) => ({ name: c.file.name, at: c.mediaStartS }))) }; return post.call(this, m, ...more) }
    })
    const inside = (v, f) => { const p = Math.min(1, Math.max(0, f)) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(p)); return v[i] + (v[i + 1] - v[i]) * (p - i) }
    const place = (v, x) => { let i = 0; while (i < v.length - 2 && v[i + 1] <= x) i++; return Math.min(1, (i + (x - v[i]) / (v[i + 1] - v[i])) / (v.length - 1)) }
    const box = page.locator('.duo'), told = []
    const sheet = async (a, b, part, slow) => {
      await hash(page, `#/compare/open-${a}/open-${b}`)
      // Pressed before the two are compared, the button only says that they still are (SRV-62: beside three others that was the usual case).
      await page.waitForFunction((a) => document.querySelector('.cs-lap')?.textContent.includes(`Lap ${a}`) && document.querySelector('.cs-loss li'), a, { timeout: 15000 })
      await page.getByRole('button', { name: 'Save a clip' }).click({ timeout: 15000 })
      await box.getByRole('button', { name: part ? `Corner ${part}` : 'Whole lap' }).click({ timeout: 15000 })
      await box.getByRole('radio', { name: '16:9' }).click()   // the whole width of both pictures
      if (slow) await box.getByRole('button', { name: 'Slow motion' }).click()
    }
    const shut = async () => { await page.keyboard.press('Escape'); await box.waitFor({ state: 'detached' }) }
    // `over`: which of the two runs over a join within the clip.
    const saved = async (a, b, part, slow, over) => {
      const what = `lap ${a} v lap ${b}, ${part ? `C${part}` : 'whole'}${slow ? ', slow' : ''}`
      await sheet(a, b, part, slow)
      await box.getByRole('button', { name: /^Save/ }).click()
      await page.waitForFunction(() => /Saved/.test(document.querySelector('.card-said')?.textContent ?? '') || document.querySelector('.duo .soc-err'), null, { timeout: 180000 })
      expect(!(await page.$('.duo .soc-err')), `${what}: ${await text(page, '.duo .soc-err')}`)
      const { duo: d, films } = await page.evaluate(() => window.__duo), file = join(tmp, `duo-${told.length}.mp4`)
      writeFileSync(file, Buffer.from(await page.evaluate(async () => {
        const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()
        return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(f) })
      }), 'base64'))
      await shut()
      if (process.env.LOOK) cpSync(file, join(process.env.LOOK, `${what.replace(/\W+/g, '-')}.mp4`))
      // Lap a's clock goes on by a frame a frame, by half of one in the slow part; lap b is at the same place.
      const [la, lb] = d.laps, start = inside(la.t, d.from), end = inside(la.t, d.to), frames = []
      for (let s = start, f = d.from; s < end - 1e-6; f = place(la.t, s)) { frames.push(f); s += (d.slow && f >= d.slow[0] && f < d.slow[1] ? 0.5 : 1) / FPS }
      const v = probe(file, '-show_frames').frames, live = frames.length
      expect(v.length > live, `${what}: ${v.length} frames, ${live} of them to move`)
      expect(v.every((f, k) => Math.abs(Number(f.pts_time) - k / FPS) < 2e-3), `${what}: the frames are not evenly spaced`)
      const spans = d.laps.map((l, i) => [inside(l.at, d.from), films[i][1]?.at, inside(l.at, d.to)])
      expect(!d.slow === !slow && JSON.stringify([0, 1].filter((i) => spans[i][1] > spans[i][0] + 0.2 && spans[i][1] < spans[i][2] - 0.2)) === JSON.stringify(over), `${what}: the joins are not where the case has them: ${JSON.stringify(spans)}`)
      for (const i of [0, 1]) {
        const p = d.panes[i], at = d.laps[i].at, base = first[files.findIndex((f) => basename(f) === films[i][0].name)], y = 2 * Math.round((p.y + p.h * 0.42) / 2)
        const px = execFileSync(ffmpeg, ['-nostdin', '-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `crop=${p.w}:2:${p.x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 29 })
        const shown = frames.map((_, k) => Array.from({ length: 16 }, (_, c) => (px[k * p.w * 2 + Math.round(((c + 0.5) * p.w) / 16)] > 128 ? 1 << c : 0)).reduce((x, z) => x + z, 0))
        // A moment within a hair of a frame's edge may be either's.
        const wrong = shown.flatMap((n, k) => { const x = base + inside(at, frames[k]) * FPS; return n >= Math.floor(x - 0.004) && n <= Math.floor(x + 0.004) ? [] : [`frame ${k} shows ${n}, not ${x.toFixed(2)}`] })
        expect(!wrong.length, `${what}: ${wrong.length} of ${live} frames of the ${i ? 'second' : 'first'} lap show another moment: ${wrong.slice(0, 4).join('; ')}`)
        if (over.includes(i)) {
          const join = first[files.findIndex((f) => basename(f) === films[i][1].name)], k = shown.findIndex((n) => n >= join)
          expect(shown[k - 1] < join && shown[k] - shown[k - 1] <= 2, `${what}: over the join from ${shown[k - 1]} to ${shown[k]}`)
          told.push(`${what}: ${shown.slice(k - 3, k + 3)} at ${(k / FPS).toFixed(1)} s`)
        }
      }
      return live
    }
    expect((await open(page, files)) === 'laps', 'no laps')
    let n = 0
    for (const c of [[3, 6, null, false, [0, 1]], [6, 5, 5, false, [0]], [6, 5, 5, true, [0]], [5, 6, 5, true, [1]]]) n += await saved(...c)
    // Cancelled part way: no file, and none half made.
    await page.evaluate(async () => { const d = await navigator.storage.getDirectory(); for await (const k of d.keys()) if (/mp4/.test(k)) await d.removeEntry(k) })
    await sheet(3, 6, null, true)
    await box.getByRole('button', { name: /^Save/ }).click()
    await page.waitForFunction(() => Number(document.querySelector('.duo .card-run')?.getAttribute('aria-valuenow')) >= 10, null, { timeout: 60000 })
    await box.getByRole('button', { name: 'Cancel' }).click()
    await box.getByRole('button', { name: /^Save/ }).waitFor({ timeout: 10000 })
    const left = await page.evaluate(async () => { const k = []; for await (const x of (await navigator.storage.getDirectory()).keys()) k.push(x); return k.filter((x) => /mp4|crswap/.test(x)) })
    expect(!left.length, `a cancelled clip left ${left.join(', ')}`)
    expect(!out.length, `asked ${out.slice(0, 3)}`)
    return `all ${n} moving frames show both laps' moment; over the joins ${told.join(' · ')}; cancelled: no file`
  },

  // WEB-180. The room for an export runs out part way (Chrome's own quota, set while it runs): one clear line, no file and no swap
  // file, for a picked file, for a folder of laps (the whole ones stay) and for the browser's own storage; with room again it is made.
  // Before it starts, the browser's own storage says when it has too little.
  async 'export-no-room'(page) {
    const files = marked(), out = foreign(page), stem = basename(files[0]).replace(/\.[^.]*$/, ''), origin = new URL(page.base).origin
    await page.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('laps', { create: true })
    })
    expect((await open(page, files)) === 'laps', 'no laps')
    const cdp = await page.context().newCDPSession(page)
    // The quota goes to nothing while an export runs: every write from then on is one too many. (What a removal freed is counted
    // late, so a quota set beforehand from the usage is sometimes too wide, sometimes too narrow for the empty file.)
    const quota = (quotaSize) => cdp.send('Storage.overrideQuotaForOrigin', quotaSize === null ? { origin } : { origin, quotaSize })
    const left = () => page.evaluate(async () => {
      const k = [], walk = async (d, at) => { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, `${at}${n}/`); else if (/mp4|crswap/.test(n)) k.push([at + n, (await h.getFile()).size]) } }
      await walk(await navigator.storage.getDirectory(), '')
      return k.filter(([n]) => !n.startsWith('clips/')).sort()   // the sample films there are the page's own
    })
    const go = (what) => exportStart(page, what)
    const fails = async (want) => {
      await page.waitForSelector('.export[data-export=saved], .export[data-export=error]', { timeout: 240000 })
      const said = (await page.$('[data-export=error]')) ? await text(page, '[data-export=error] [role=alert]') : 'saved'
      expect(said === want, `it says ${said}`)
    }
    const DISK = 'The disk is full, was taken out, or takes no file this big: the video was not finished, and nothing of it is left there. Free some room, or pick another disk, and export again.'
    const HERE = 'This browser has no more room for the video, so it was not finished and nothing of it is left. Free some room, or export one lap at a time.'
    // (Chrome's swap file goes a moment after the writer lets go of it.)
    const holdsOnly = async (n) => { let k; for (let i = 0; (k = await left()).length > n && i < 40; i++) await page.waitForTimeout(50); expect(k.length === n, `left ${JSON.stringify(k)}`); return k }
    const partWay = async (what, from, want) => {
      await quota(null)
      await go(what)
      await page.waitForFunction((n) => Number(document.querySelector('.xp-run')?.getAttribute('aria-valuenow') ?? 0) >= n, from, { timeout: 240000 })
      await quota(1000)
      await fails(want)
    }
    // A lap is less than one of the writer's 4 MB blocks: all of it is written at the end. The whole recording is several.
    await step('a picked file, all of it at the end', async () => {
      await partWay('lap', 1, DISK)
      await holdsOnly(0)
      await fitsAll(page, (w) => `the line at ${w}`)
      await sized(page, 1280)
    })
    await step('a picked file, part way', async () => { await partWay('session', 40, DISK); await holdsOnly(0) })
    await step('a folder of laps', async () => {
      await quota(null)
      await go('laps')
      await page.waitForFunction(() => /Lap 2, file 2/.test(document.querySelector('[data-export=running]')?.textContent ?? ''), null, { timeout: 120000 })
      await quota(1000)
      // from here on a browser with no save dialog, and little room: the box is made anew as this ends
      await page.evaluate(() => {
        window.showSaveFilePicker = undefined
        navigator.storage.estimate = async () => ({ quota: 3e6, usage: 1e6 })
      })
      await fails(`${DISK} (1 of 6 laps is saved)`)
      const now = await holdsOnly(1)
      expect(now[0][0] === `laps/${stem}_lap1_overlay.mp4` && now[0][1] > 1e5, `the folder has ${JSON.stringify(now)}`)
    })
    await step('its own storage, found out part way', async () => {
      await partWay('session', 40, HERE)
      await holdsOnly(1)
      await quota(null)
      await exportDialog(page, 'lap')
      const [d] = await Promise.all([page.waitForEvent('download', { timeout: 240000 }), page.click('[data-export-go]')])
      // one ordinary file, its index in front
      const b = readFileSync(await d.path()), kinds = []
      for (let p = 0; p + 8 <= b.length; p += b.readUInt32BE(p) === 1 ? Number(b.readBigUInt64BE(p + 8)) : b.readUInt32BE(p)) kinds.push(b.toString('latin1', p + 4, p + 8))
      expect(kinds.join(' ') === 'ftyp moov free mdat' && b.length > 1e6, `with room again the file is ${kinds.join(' ')}, ${b.length} bytes`)
    })
    expect(!out.length, `asked ${out.slice(0, 3)}`)
    return `a lap and the whole recording, the room gone while they were made: one line, nothing left; a folder keeps lap 1; the browser's own storage says so part way, and with room again the file is an ordinary one`
  },

  // WEB-142. The store taken over by a build with a higher number: this tab says so once, writes and reads nothing more, and keeps what is typed.
  async 'store-newer-build'(page) {
    const out = foreign(page)
    await page.goto(page.base + '#/lap/s9')
    await page.getByRole('button', { name: /^Like, / }).first().waitFor()
    const kept = () => page.evaluate(() => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('social').objectStore('social').getAll(); g.onsuccess = () => { o.result.close(); ok(JSON.stringify(g.result.filter((r) => !('rev' in r)))) } } }))
    const like = page.getByRole('button', { name: /^Like, / }).first(), say = page.getByRole('combobox', { name: 'Add a comment' }), stays = () => page.getByText('this page saves nothing more')
    await like.click()
    await page.getByRole('button', { name: /^Like, /, pressed: true }).first().waitFor()
    await keptAs(page, 'like:s9')
    await say.fill('Half a thought')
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
      await say.press('Enter')
      await stays().nth(1).waitFor()   // the first is the line itself
      await like.click()
      await page.waitForTimeout(500)
      expect(await like.getAttribute('aria-pressed') === 'true', 'a like taken back that was not')
      expect(await kept() === was && /"newer":"field"/.test(was), 'the newer record was written over')
    })
    expect(await say.inputValue() === 'Half a thought', 'what was typed went')
    expect((await page.$$('#pacer-old')).length === 1, 'it says so more than once')
    await fitsAll(page, (w) => `the line at ${w}`)
    await page.focus('#pacer-old button')
    await page.keyboard.press('Enter')
    await page.waitForSelector('#pacer-old', { state: 'detached' })
    await step('another page says why', async () => {
      await hash(page, '#/me')
      await stays().first().waitFor()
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
    page.errors = page.errors.filter((e) => !/this page saves nothing more/.test(e))   // logged too
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'a store with a higher number: taken at once; this tab says it in one line, once, closed by the keyboard; a comment and a like refused with the same words, the newer record as it was, the comment still in its field; inside 360, 768 and 1280 px; a tab opened later says it too and still reads a recording; 0 foreign requests'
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
      await p.getByRole('heading').first().waitFor()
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
        // By its size alone. Held to five seconds of a clock it was red on a machine that had other work (5,227 ms, SRV-94): so what is read of it is counted, in all the ways a page can.
        await p.evaluate(() => {
          window.__read = 0
          for (const f of ['arrayBuffer', 'text', 'stream', 'bytes']) { const was = Blob.prototype[f]; if (was) Blob.prototype[f] = function (...a) { window.__read += this.size; return was.apply(this, a) } }
          for (const f of ['readAsArrayBuffer', 'readAsText', 'readAsDataURL', 'readAsBinaryString']) { const was = FileReader.prototype[f]; FileReader.prototype[f] = function (b, ...a) { window.__read += b.size; return was.call(this, b, ...a) } }
        })
        await refused('600 MB', path)
        const read = await p.evaluate(() => window.__read)
        expect(read > 0 && read < 1e6, `${read} bytes are read of a file of 600 MB to say that it is too big`)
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
        let id
        for (const end = Date.now() + 20000; !id; await p.waitForTimeout(100)) { id = (await stored(p)).keys.find((k) => k.startsWith('post:f-')); expect(id || Date.now() < end, 'it is not kept') }
        await hash(p, `#/lap/${id.slice(5)}`)
        await p.getByText('a < b, <3 & &lt;b&gt;').first().waitFor().catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} The page is at ${await p.evaluate(() => location.hash)} and says: ${(await p.evaluate(() => document.querySelector('main')?.innerText ?? 'nothing')).slice(0, 200)}`) })
        await p.locator('main video').first().waitFor()   // the very clip that is refused above with another's figures or a wrong poster
        const s = await stored(p, true)
        expect(!/weather|"lat"|ghost|later/.test(s.text), 'what this version does not know is kept')
      })
      await step('another page opened while it is read', async () => {
        const path = join(dir, 'late.pacerlap')
        writeFileSync(path, good)
        await hash(p, '#/library')
        // The moment the line says it is being opened, the reader goes on to Tracks: they stay there, and the lap is a press away (WEB-323).
        await p.evaluate(() => { new MutationObserver((_, o) => { if (document.getElementById('lapnote')) { o.disconnect(); location.hash = '#/tracks' } }).observe(document.body, { childList: true }) })
        await drop(p, [path])
        const see = p.getByRole('button', { name: 'See lap' })
        await see.waitFor()
        expect(await p.evaluate(() => location.hash) === '#/tracks', `taken away to ${await p.evaluate(() => location.hash)}`)
        await see.evaluate((e) => e.click())
        await p.waitForFunction(() => /^#\/(compare|lap)\//.test(location.hash), null, { polling: 100 })
      })
      expect(!p.errors.length, p.errors.join(' | '))
      expect(!out.length && !out2.length, `requests beyond the origin: ${[...out, ...out2].join(' ')}`)
      return `${i + 1} files refused, each with one of ${lines.size} lines, nothing kept, nothing run; 600 MB refused by their size; a later minor version opens, without what is not known here; 0 foreign requests`
    } finally { await p.context().close() }
  },

  // WEB-157. A backup may be anybody's file. One that is cut short, damaged, newer or no backup at all gets one line and changes nothing. In one that is whole,
  // each thing that could do harm is left out and counted: another's files, a sample lap or driver spoken for, a line without end, a recording for a video.
  async 'backup-hostile'(page) {
    const out = foreign(page), dir = mkdtempSync(join(tmp, 'hostile-'))
    await page.goto(`${page.base}#/library`)
    await page.getByRole('button', { name: 'Back up, restore and your data' }).waitFor()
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
      const line = await text(page, '.bak-dialog .soc-err')
      expect(line && says.test(line) && /^This backup can't be read: [^\n]{8,110}\. Nothing was changed\.$/.test(line) && !(await page.$('.bak-dialog button.primary')), `"${line}"`)
      if (i === 5) await fitsAll(page, (w) => `the line at ${w}`)
      expect(JSON.stringify(await allKept(page)) === before, 'something of it is kept')
      await page.click('.bak-dialog >> text=Close')
      await page.waitForSelector('.bak-dialog', { state: 'detached' })
    })
    const film = readFileSync(clip()[0]), gopro = readFileSync(short()[0]), tags = film.indexOf('udta', 'latin1')
    if (tags > 0) { film.write('free', tags, 'latin1'); film.fill(0, tags + 4, tags - 4 + film.readUInt32BE(tags - 4)) }
    const video = (b) => ({ media: { state: 'ready', video: { bytes: b.length, width: 320, height: 180, durationS: 4, fps: 30, t: [...Array(101).keys()].map((k) => k / 25) }, poster: true } }), friend = (name, more = {}) => ({ source: 'file', by: { id: `f:bo:${name}`, handle: 'bo', name, avatarSeed: 1, homeTrackId: null, bio: '', ...more } })
    const bad = [lapRow('s1'), lapRow('../../x'), lapRow('u-sample', { by: 's-3' }), lapRow('u-both', { source: 'file', by: 's-3' }), lapRow('u-far', { r: 3e6 }), lapRow('u-time', { timeS: 1e300 }), lapRow('u-class', { vehicleClass: '__proto__' }), lapRow('u-line', friend('Bo', { id: 'f:bo\u2028b' })), lapRow('u-nowhere', { trackId: 'u-gone' }), null, 7, { post: null }]
    const wrong = [['social', { id: 'rev', rev: 'x' }], ['social', { id: 'key:x', key: 'x', of: 'y' }], ['social', { id: '~tele:u-good', telemetry: {} }], ['social', { id: 'by:s-1:follow:me' }], ['social', { id: 'constructor:1' }], ['social', { id: 'comment:~u-1-2', comment: { id: '~u-1-2', postId: 's1', text: 'x', createdAt: 1 } }], ['social', { id: 'comment:00000000-0001', comment: { id: '00000000-0001', postId: 's1', text: '\u200b', createdAt: 1 } }],
      ['social', { id: 'track:marrow-bay', track: { id: 'marrow-bay', name: 'Mine now', country: '', lengthM: 900, outline: [[0, 0], [1, 1]] } }], ['social', { id: 'profile', user: { id: 's-1', handle: 'x', name: 'x', avatarSeed: 1, homeTrackId: null, bio: '' } }], ['social', { id: 'challenge:c1', challenge: { title: 'x', trackId: 'tinder-hollow', vehicleClass: 'Junior', startsAt: 5, endsAt: 1, by: 'me' } }],
      ['setting', ['pacer.later', '9']], ['setting', ['pacer.units', '<b>']], driveRow(4, { id: 'other' }), ['best', { track: 'x', timeS: -1, date: 0, sessionId: 'x' }], ['nothing', {}], 5]
    // Of `wrong`: a kind, a setting and a list nobody knows. With them the part of a later version, and two records and a kept lap with a field more.
    const NEW = 3, path = join(dir, 'mixed.pacerbackup')
    writeFileSync(path, pacerbackup([['RECS', '', [...rows, ...wrong, ['social', { id: 'comment:00000000-0002', comment: { id: '00000000-0002', postId: 's1', later: { deep: [{ more: 1 }] }, text: `<img src=x onerror="window.__ran=1"> Z${'\u0300'.repeat(90)}\u202e`, createdAt: 9e12, evil: 1 } }]]], ['LATR', 'x', 'of a later version'],
      ['LAPS', '', [...bad, lapRow('u-good', { ...video(film), evil: 1 }), lapRow('u-text', video(Buffer.from('x'.repeat(500)))), lapRow('u-gps', video(gopro)), lapRow('f-you', friend('You'))]],
      ['FILE', '../../library.json', '{}'], ['FILE', 's1.mp4', film], ['FILE', 'u-good.mp4', film], ['FILE', 'u-good.jpg', '<svg onload="window.__ran=1">'], ['FILE', 'u-text.mp4', 'x'.repeat(500)], ['FILE', 'u-gps.mp4', gopro]]))
    await step('a whole file with all sorts in it', async () => {
      await openRestoring(page, path)
      expect(/^Will be added: 1 recording, 3 shared laps, 1 lap from a file, 3 videos, 1 comment\./.test(await text(page, '[data-adds]')), await text(page, '.bak-dialog'))
      expect(await text(page, '[data-left]') === `${bad.length + wrong.length + 2 - NEW} things in it can't be read or belong to nothing here, and are left out.`, `${bad.length + wrong.length + 2 - NEW}: ${await text(page, '[data-left]')}`)
      expect((await text(page, '[data-strange]')).startsWith(`${NEW + 3} things in it are new to this version of Pacer, and are left out, or a part of them.`), `${NEW + 3}: ${await text(page, '[data-strange]')}`)
      await fitsAll(page, (w) => `what is new to this version, at ${w}`)
      expect(/ 2 videos can't be played in this browser and were left out\.$/.test(await restoring(page)), 'the two videos that are none are not told')
      const k = await allKept(page), now = Date.now()
      expect(Object.keys(k.social).filter((x) => x.startsWith('post:')).join() === 'post:f-you,post:u-good,post:u-gps,post:u-text' && Object.keys(k.files).join() === 'u-good.mp4' && k.sessions.length === 1 && !k.pbs.length && k.settings['pacer.units'] === null, `kept: ${Object.keys(k.social)} ${Object.keys(k.files)}`)
      expect(Object.keys(k.social).filter((x) => !x.startsWith('post:')).join() === 'comment:00000000-0002,like:s1' && !/evil|later/.test(JSON.stringify(k)), `kept: ${Object.keys(k.social)}`)
      const c = k.social['comment:00000000-0002'].comment
      expect(c.createdAt <= now && c.text.endsWith(`Z${'\u0300'.repeat(4)}`) && k.social['post:f-you'].post.by.name === 'A friend' && k.social['post:u-gps'].post.media.state === 'failed' && !k.social['post:u-good'].post.media.poster, JSON.stringify([c, k.social['post:f-you'].post.by, k.social['post:u-gps'].post.media]))
      await page.goto(`${page.base}?seen#/lap/s1`)
      await page.getByText('onerror').first().waitFor()
      await page.goto(`${page.base}?film#/lap/u-good`)
      await videoPlays(page)
      expect(!(await page.evaluate(() => window.__ran)), 'a script of the file has run')
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `${i} files refused with a line each and nothing changed; of a whole one ${bad.length + wrong.length + 2} things left out and 2 videos that are none; 0 foreign requests`
  },

  // WEB-134. The start clears up after a page that was closed between a clip's file and its record, once Home has long been there: a
  // file of no lap goes, and a sample lap's stays. Nothing of it is fetched before.
  async 'storage-cleanup'(page) {
    const out = foreign(page), asked = []
    page.on('request', (r) => asked.push(r.url()))
    await page.goto(`${page.base}#/analyse`)
    const files = () => page.evaluate(async () => { const n = []; for await (const k of (await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })).keys()) n.push(k); return n.filter((k) => !k.startsWith('w')).sort().join() })
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true })
      for (const n of ['u-nobody.mp4', 'u-nobody.jpg']) { const w = await (await dir.getFileHandle(n, { create: true })).createWritable(); await w.write('left'); await w.close() }
    })
    await page.clock.install({ time: Date.now() + 2 * 36e5 })
    await page.goto('about:blank')
    await page.goto(page.base)
    await page.waitForSelector('article')
    expect(!asked.some((u) => /\/inOut-/.test(u)) && await files() === 'u-nobody.jpg,u-nobody.mp4', `it began before Home had long been there; the files: ${await files()}`)
    await page.waitForFunction(() => !document.querySelector('#social [aria-busy=true]')).catch(() => { throw new Error('Home still loads something after 30 s') })
    await page.clock.runFor(12_000)
    // Home comes in part by part, and between two of them nothing says it loads: where one began in that moment, the page counts its 10 s from when that
    // one was there (SRV-71: the files were left once, for the 10 s waited here were the same 10). So its clock goes on until they are gone.
    for (let i = 0; i < 40 && await files(); i++) { await new Promise((ok) => setTimeout(ok, 250)); await page.clock.runFor(1000) }
    expect(!await files(), `left: ${await files()}`)
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'two files of no lap gone 10 s after Home was there, none fetched for it before; 0 foreign requests'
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
      await page.locator('.strip-action .export > .primary').click({ force: true })
      await one('.k-toast', /^Export needs /)
      await videoPlays(page)
    })
    await step('a sample lap and Watch', async () => {
      await hash(page, '#/lap/s4')
      await page.locator('main canvas, main video').filter({ visible: true }).first().waitFor()
      await hash(page, '#/watch')
      await page.locator('article canvas, article video').filter({ visible: true }).first().waitFor()
    })
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return 'export says so in one line; laps, their video, a sample lap and Watch work; 0 foreign requests'
  },

  // WEB-147. What Firefox tells of a video's frames, told here in any browser: a paused seek's frame has the time asked for, not its own
  // start, and once in a while a frame is named 0.3 s before it is on the screen. A step is one frame all the same, and the clock never runs ahead:
  // nor where the picture is 0.12 s late, always or in that very moment, as on a slow machine (WEB-350: the clock jumped by the rest of the 0.3 s).
  async 'frame-stamps'(page) {
    const out = foreign(page)
    await page.addInitScript(() => {
      const P = HTMLVideoElement.prototype, ask = P.requestVideoFrameCallback
      window.__n = 0   // frames played; each twentieth is named early
      window.__early = 0
      window.__late = [0, 0]   // how late the picture is, s: of any frame, and of one named early
      P.requestVideoFrameCallback = function (f) {
        return ask.call(this, (now, m) => {
          if (window.__mute) return void this.requestVideoFrameCallback(f)   // drawn, and not told of
          const early = !this.paused && !this.seeking && ++window.__n % 20 === 0
          if (early) window.__early++
          f(now, { mediaTime: this.paused ? this.currentTime : m.mediaTime + (this.paused || this.seeking ? 0 : early ? 0.3 - window.__late[1] : -window.__late[0]), presentedFrames: m.presentedFrames, presentationTime: m.presentationTime })
        })
      }
    })
    expect(await open(page, short()) === 'laps', 'no laps')
    await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
    const landed = async () => { await page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 10000 }); await page.waitForTimeout(150) }
    /** Where the clock is and where the picture, as frames, with no file on its way: a light copy that is ready takes the film's place whenever it likes, and until it has jumped its own time is 0. Read in that
     *  moment "the clock is at 900.52 and the picture at 0.00", three times in a day on GitHub (SRV-94). A copy may begin later than the film. */
    const at = async () => (await page.waitForFunction(() => { const S = window.__pacerProxy.sync(), v = document.querySelector('.slot-video video'); return !S.firstFrameAim && !S.seekBusy && !S.loading && !v.seeking && [S.currentT, v.currentTime + (S.alt?.startLocal ?? 0)].map((t) => (t * 30000) / 1001) }, null, { timeout: 10000 })).jsonValue()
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
    const fars = []
    // The last: early from its first frame on, with none before it to hold it against (SRV-94: by chance on a slow machine, 0.17 s).
    for (const [late, first] of [[[0, 0]], [[0.12, 0.12]], [[0, 0.12]], [[0, 0.12], true]]) {
      const { far, early, moved } = await page.evaluate(([late, first]) => new Promise((ok) => {
        const S = window.__pacerProxy.sync(), v = document.querySelector('.slot-video video'), from = S.currentT, t0 = performance.now()
        let far = 0
        window.__early = 0
        window.__late = late
        window.__n = first ? 19 : 0
        const off = S.onFrame((_, t) => { far = Math.max(far, t - v.currentTime) })
        S.play()
        const look = () => (window.__early < 3 && performance.now() - t0 < 20000 ? requestAnimationFrame(look) : (S.pause(), off(), ok({ far, early: window.__early, moved: S.currentT - from })))
        look()
      }), [late, first])
      expect(early === 3 && moved > 1, `${early} frames told early, ${moved.toFixed(1)} s played`)
      expect(far < 0.15, `the clock ran ${far.toFixed(2)} s ahead of the video, its picture ${late.join(' and ')} s late${first ? ', from the first frame on' : ''}`)
      fars.push((1000 * far).toFixed(0))
      await landed()
    }
    // Paused just as a seek lands, or half a second on, before a frame of it was told: it is known all the same, and the next step goes out (SRV-94: red three times on GitHub, 10 s and nothing).
    for (const ms of [0, 500]) {
      await page.evaluate((ms) => new Promise((ok) => {
        const late = (f) => (ms ? setTimeout(f, ms) : f())
        const S = window.__pacerProxy.sync(), v = document.querySelector('.slot-video video')
        window.__late = [0, 0]; window.__n = 0; window.__mute = true
        S.play()
        v.addEventListener('timeupdate', () => { v.addEventListener('seeked', () => { late(() => { S.pause(); ok() }) }, { once: true }); S.seek((900.5 * 1001) / 30000) }, { once: true })
      }), ms)
      await landed()
      await page.evaluate(() => { window.__mute = false })
      const [clock, picture] = await at()
      expect(Math.abs(clock - picture) < 1.01, `paused as a seek landed, the clock is at frame ${clock.toFixed(2)} and the picture at ${picture.toFixed(2)}`)
      await page.keyboard.press('Alt+Shift+ArrowRight')
      await landed()
      const [next] = await at()
      expect(Math.floor(next + 1e-3) === Math.floor(clock + 1e-3) + 1, `and a step from ${clock.toFixed(2)} leads to ${next.toFixed(2)}`)
    }
    // A press just as the player goes over to such a copy: with the keys on the bar it was lost, and "a step from 915.50 led to 915.53".
    await page.evaluate(() => window.__pacerProxy.sync().onRough?.(30, 100))
    await page.waitForFunction(() => window.__pacerProxy.sync().alt, null, { timeout: 30000 })
    for (const back of [true, false]) {
      const [from] = await at(), had = await page.evaluateHandle(() => window.__pacerProxy.sync().alts.slice())
      if (!back) await page.evaluate(() => window.__pacerProxy.sync().setAlternates([]))
      await at()
      await page.evaluate(([had, back]) => { const S = window.__pacerProxy.sync(); S.setAlternates(back ? [] : had); window.__swaps = S.loading; for (const repeat of back ? [false] : [false, true] /* held on a moment too long: still one */) document.querySelector('.slot-video .seek[role=slider]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, repeat, bubbles: true, cancelable: true })) }, [had, back])
      expect(await page.evaluate(() => window.__swaps), 'the player did not go over to the other file')
      const on = await page.waitForFunction((k) => { const S = window.__pacerProxy.sync(), n = (S.currentT * 30000) / 1001; return !S.loading && Math.floor(n + 1e-3) === k && n }, Math.floor(from + 1e-3) + 1, { timeout: 15000 }).then(() => true, () => false)
      expect(on, `a press as the film's file changes, from ${from.toFixed(2)}: still at ${(await at())[0].toFixed(2)}`)
      if (back) await page.evaluate((had) => window.__pacerProxy.sync().setAlternates(had), had)
      await at()
    }
    expect(!out.length, `requests beyond the origin: ${out.join(' ')}`)
    return `one frame a step from the start, the middle and the end of a frame; 3 frames told 0.3 s early while playing, the picture in time, late, late just then, and from the first frame on: the clock at most ${fars.join(', ')} ms ahead; 0 foreign requests`
  },
}

/** Held to the desktop's texts, which are made in UTC. */
/** One case on a page of its own; resolves to its line. */
async function runCase(name) {
  const run = cases[name]
  woken = 0
  const page = run.length ? await newPage(site.url) : null
  try {
    const said = await run(page)
    const csp = page && !page.isClosed() ? await page.evaluate(() => window.__csp ?? []) : []
    expect(!csp.length, `CSP violations: ${csp.join('; ')}`)
    if (page && !page.isClosed()) await page.waitForTimeout(300)
    expect(!page?.errors.length, page?.errors.join(' | '))
    expect(woken < 2, `Chrome stopped drawing ${woken} times in this case alone: once is Chrome's, more is what the page asks of it`)
    return said
  } catch (e) {
    if (lookAfter && /Timeout|not so after|does not come to rest/.test(e.message)) e.beside = await Promise.all([...pages].map(async (p) => `${pages.size > 1 ? `${p.url()}: ` : ''}${await stands(p).catch(() => 'it could not be asked whether it draws')}`))
    // What the page itself complained of is often why a wait never ended.
    if (page?.errors.length && !e.message.includes(page.errors[0])) e.beside = [...e.beside ?? [], ...page.errors.slice(0, 3)]
    throw e
  } finally {
    await page?.context().close()
  }
}

if (worker) await serve(runCase, () => browser.close())
process.exit(await runAll({ script: fileURLToPath(import.meta.url), names: Object.keys(cases), only: skip.length ? new Set(Object.keys(cases).filter((n) => !skip.includes(n) && (!only || only.has(n)))) : only, repeat, throttle,
  preview: () => preview(dist), env: { PACER_FFMPEG: ffmpeg }, o: options(args) }).catch((e) => (console.error(e.message), 2)))
