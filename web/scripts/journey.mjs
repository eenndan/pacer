// The journey in the installed Chrome (WEB-18a, WEB-18b): starts `vite preview` on a free
// port, opens the page with ?perf, sets the given files on the hidden file input, and waits
// for the lap table or a one-line error. Prints what a user would read plus the perf marks.
// With --full it goes on through steps 5 and 6: clicks a lap row and waits for its first frame,
// checks the marker follows the playing video, pauses with Space, then exports the fastest lap
// into OPFS (the save picker stubbed) and, with --ffprobe, checks the file.
// With --reopen (step 7, WEB-20) the files are first copied into OPFS and opened through OPFS
// file handles — stand-ins for a real picker's, which can't be scripted — then the page is
// reloaded ("tomorrow"), the Recent entry is clicked and reopen → lap table is timed; then a
// chapter is deleted from OPFS and the click must give the one-line "Can't find" and keep the entry.
// --profile DIR (WEB-69) runs Chrome on that user-data dir, OPFS on disk (needed for a real recording).
// With --sectors N (WEB-54) N sector lines are added (Add sector) before the reload, and the
// reopen must show them on the map and their Sectors tab with no click.
//
//   npm run build && node scripts/journey.mjs [--dev] [--shot out.png] [--full] [--reopen]
//        [--ffprobe BIN] FILE.MP4 [FILE2.MP4 ...]
//
// With --demo (WEB-22) no file is given: it clicks **Try the demo**, waits for the laps, clicks a
// lap, checks the marker moves while the drawn player plays, pauses with Space, and checks the demo
// was not kept in the Recent list.
//
// A recording with real video for --full: scripts/make_journey_gopro.py.
//
// With --measure (WEB-40, real footage) it times instead: --runs N drops of the files, each in a
// fresh browser context (no Recent cache), ack / first-lap / scan-done as median and max; the
// probe's verdict; --clicks N lap clicks → first frame; the frame each click LANDS on (its
// requestVideoFrameCallback mediaTime) against the lap start --oracle gives (dump_oracle.py
// --real: the desktop's Session.load), and the marker's sample against the desktop's lap start
// index; 10 s of play: dropped frames and the marker; a lap that crosses a chapter boundary played
// across it. WEB-43: then the first "Where the time is" row: the lap it selects, the marker, and the
// video's time against the desktop's entry to that corner on the fastest lap (the oracle's
// best_entry_media_t); with --shot, the speed chart (its braking/coasting bands) saved there.
// With --keep-export DIR the export goes to DIR (yours to delete) instead of a temp dir;
// --quick also exports the Quick clip. Prints counts, Δ and ms only: nothing that shows where or
// when the recording was made. Files are only ever read (Playwright hands Chrome their paths).
//
// WEB-44: --measure also waits for the late g-meter message (perf mark g-late, median/max), and
// with --panels it then drives compare, the g-meter and Stats: a reference picked with C and with
// a row's "vs" (the chip, the dashed trace and the pair's Δ in the chart's description), a scrub
// across the speed chart with the reference and the g-meter open (rAF frame time p50/p95, long
// tasks > 50 ms), 5 s of play with the g-meter open (draws, the dot, the readout), and a BRAKING
// row clicked (the marker moves). With --shot, PREFIX-{compare,gmeter,stats}-{1400,360}.png.
//
// --browser webkit|firefox (WEB-42) drives Playwright's own WebKit or Firefox instead of the
// installed Chrome; --no-export stops --full after step 5 (drop → laps → lap click → first frame);
// --clicks N given with --full clicks N laps in turn after step 5 and prints the first-frame
// median and max (budgets.mjs reads that line for its report-only WebKit/Firefox rows).
//
// --compare-video (WEB-37, any recording with video) times compare's second pane: lap clicks →
// first frame with no reference (the baseline), a reference picked with a row's "vs" → pane B's
// first frame, lap clicks with it on (pane A's first frame), 10 s of dual play (dropped frames
// per pane, long tasks > 50 ms), Space → pane B settled at pane A's place, and 50 pick/reset
// cycles (<video> elements, live object URLs, the JS heap). WEB-52: --clicks N sets the lap clicks
// each way (6 by default); a with-reference click fails the run if pane B seeks between the click
// and pane A's first frame (B waits for A's frame, so the two never seek at once); --throttle N
// slows Chrome's page N× (CDP), as budgets.mjs's 4× rows do.
// WEB-58: --picks N (12) references picked with "vs", each timed pointerdown → pane B's first frame,
// printed by class (first of the run / same chapter as pane A / other chapter / a repeat), broken
// down (chunk, <video>, object URL, loadedmetadata, seeking, seeked, frame) with the frames from the
// keyframe before (--gop N, 60). The run FAILS when one takes over --pick-max ms: 100 by default,
// twice the worst of 120 picks on the 2-chapter synthetic recording (10 runs: max 44-49 ms, load
// average 2.7-5.4), 300 (the budget) with --throttle; give 300 on 4K footage.
// --hover-ms N rests the pointer on "vs" N ms before pressing (0: Playwright's move-and-press).
// WEB-63, with --measure: --trace-worker traces each drop (CDP) for the scan worker's script — the
// worker started, its script in, V8's compile / evaluate / code-cache write, its first message
// handled, all from the drop — and prints median / max over the runs (each a fresh context) and for
// three reloads + drops in the last run's context (warm: its HTTP and code caches). --modes then drives the map line and Quickest passes: the "Line:"
// options offered at the first lap and after the late message, each mode picked (pick → map
// redrawn, median of 5), its bucket count and legend against the --oracle's (dump_oracle.py --real:
// real_extra.mapline, equal or not), the setMarker blit while a coloured lap plays, the mode kept
// over a fresh drop of the same files; Quickest passes with no line and after each Add sector
// (1-4) against real_extra.quickest's states (rows, cells, ★, legend, not-counted), a row click →
// the lap it names selected, the video's first frame, the second click's cycling text; and 10 s of
// play with a coloured mode, the lines, a reference (C) and Stats open: dropped frames per pane,
// rAF frame times, long tasks, and the draw time per canvas. Counts, ms and equal / not equal only.
// WEB-69, with --measure: --stats opens Stats and drives the Session tab (tile counts per group,
// DISTRIBUTIONS and the friction circle: canvases inked, labelled, time to first draw on the first
// and a later open), Pace (the sparkline), Stints, Moments (each row clicked: the lap it names
// selected, the video's first frame) and Ideal lap (tiles, rows; a row click moves the marker),
// counts against --oracle's (real_extra.tiles / statsMore / charts), console errors, and each tab
// at 360 px (horizontal page scroll or not). --stress: a coloured line, 4 sector lines, a reference,
// Stats on its Session tab and the g-meter open, 20 s of play (across a chapter join when a lap
// has one): dropped frames per pane, rAF frame times, long tasks; then 50 lap clicks and 50 tab
// switches with the JS heap (CDP, after a GC) before and after, live object URLs and <video>s.
// --robust: fresh contexts, files dropped (a DataTransfer of real Files): in the wrong order, only
// chapter 2, a chapter twice, a drop while an export runs, an export cancelled midway (whether the
// picked file is left), a reload mid-scan — what the user reads (digits masked) and any error.
//
// WEB-84, with --measure: --seek drives the seek bar and the quality bar under it (seekStep);
// --seeks N presses (30), --seek-out FILE the quality model's runs at each width the bar took.
// WEB-87, with --measure: --ruler drives the WEB-85 lap ruler on the seek bar and the ⌥⇧←/→ frame
// step (rulerStep, frameStepStep).
//
// WEB-101: --features LIST (comma-separated: report,copy,slow,compare,share,vertical,session) drives the newer features on
// the files given (featuresAll), each check a pass / FAIL line, exit 1 on a FAIL. report: Save session
// report… (click → written, the file opened with the network blocked: requests, pictures, sections,
// long tasks); copy: Copy stats summary (its lines counted, nothing put on the machine's clipboard);
// slow: the lap table's ▼ cues, hovers, "next ›" and every cue's click → first frame; compare: the
// comparison video (speed, memory, the file probed, its frames matched to the source's, a cancel);
// session (WEB-180): the whole recording as one video (speed, memory, the file probed): twice its size free on --keep-export's disk;
// share: "Share lap…" with its video for --shares N laps (the post, the clip, the cursor against the
// picture's mediaTime, a reload, "Compare with my lap", the delete). With --ffprobe BIN (ffmpeg beside
// it) the written videos are checked too. --keep-export DIR and --profile DIR are yours to make and
// delete: the videos go to DIR for the probe, and OPFS onto the profile's disk instead of into memory.
//
// Not a gate yet (WEB-24 adds budgets); a probe to drive the real page by hand.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium, firefox, webkit } from 'playwright'
import { guardWaits } from './wait-guard.mjs'

const args = process.argv.slice(2)
let shot = null
let dev = false
let full = false
let lateExport = false
let reopen = false
let sectors = 0
let ffprobe = null
let demo = false
let measure = false
let runs = 5
let clicks = 10
let oracle = null
let keepExport = null
let quick = false
let panels = false
let compareVideo = false
let browserName = 'chrome'
let noExport = false
let clicksGiven = false
let throttle = 1
let pickN = 12
let pickBound = null
let hoverMs = 0
let gop = 60
let modes = false
let traceWorker = false
let statsTabs = false
let stress = false
let robust = false
let profileDir = null
let lateProfile = false
let hovers = false
let tabOpen = false
let unread = false
let seek = false
let seekN = 30
let seekOut = null
let ruler = false
let features = null
let shares = 1
const files = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--shot') shot = args[++i]
  else if (args[i] === '--dev') dev = true // the dev server instead of the built site
  else if (args[i] === '--full') full = true
  // Hold the export chunk back until the button is clicked: the stand-in's load-then-start path.
  else if (args[i] === '--late-export') lateExport = true
  else if (args[i] === '--ffprobe') ffprobe = args[++i]
  else if (args[i] === '--reopen') reopen = true
  else if (args[i] === '--sectors') sectors = Number(args[++i])
  else if (args[i] === '--demo') demo = true
  else if (args[i] === '--measure') measure = true
  else if (args[i] === '--runs') runs = Number(args[++i])
  else if (args[i] === '--clicks') { clicks = Number(args[++i]); clicksGiven = true }
  else if (args[i] === '--browser') browserName = args[++i]
  else if (args[i] === '--no-export') noExport = true
  else if (args[i] === '--oracle') oracle = args[++i]
  else if (args[i] === '--keep-export') keepExport = args[++i]
  else if (args[i] === '--quick') quick = true
  else if (args[i] === '--panels') panels = true
  else if (args[i] === '--compare-video') compareVideo = true
  else if (args[i] === '--throttle') throttle = Number(args[++i])
  else if (args[i] === '--picks') pickN = Number(args[++i])
  else if (args[i] === '--pick-max') pickBound = Number(args[++i])
  else if (args[i] === '--hover-ms') hoverMs = Number(args[++i])
  else if (args[i] === '--gop') gop = Number(args[++i])
  else if (args[i] === '--modes') modes = true
  else if (args[i] === '--trace-worker') traceWorker = true
  else if (args[i] === '--stats') statsTabs = true
  else if (args[i] === '--stress') stress = true
  else if (args[i] === '--robust') robust = true
  else if (args[i] === '--profile') profileDir = args[++i]
  else if (args[i] === '--late-profile') { lateProfile = true; traceWorker = true }
  else if (args[i] === '--hovers') hovers = true
  else if (args[i] === '--tab-open') tabOpen = true
  else if (args[i] === '--unread') unread = true
  else if (args[i] === '--seek') seek = true
  else if (args[i] === '--seeks') seekN = Number(args[++i])
  else if (args[i] === '--seek-out') seekOut = args[++i]
  else if (args[i] === '--ruler') ruler = true
  else if (args[i] === '--features') features = args[++i].split(',')
  else if (args[i] === '--shares') shares = Number(args[++i])
  else files.push(args[i])
}
if (!files.length && !demo) {
  console.error('usage: node scripts/journey.mjs [--dev] [--shot out.png] FILE.MP4 [...]')
  process.exit(2)
}
pickBound ??= throttle > 1 ? 300 : 100
if (throttle > 1 && browserName !== 'chrome') {
  console.error('--throttle is CDP: Chrome only')
  process.exit(2)
}

let releaseExport = null
const perfOf = (page) => page.evaluate(() => window.__pacerPerf())

/** --clicks N: N lap clicks in turn (every valid lap but the fastest, round robin), each timed
 *  play → first-frame, with a short play between so each click interrupts a playing video. */
async function clickLaps(page) {
  const idx = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr, i) => (tr.classList.contains('invalid') ? -1 : i)).filter((i) => i >= 0))
  const ms = []
  for (let k = 0; k < clicks; k++) {
    const row = (await page.$$('section.laps tbody tr'))[idx[k % idx.length]]
    const before = (await perfOf(page)).play ?? -1
    await row.click()
    await page.waitForFunction((b) => { const p = window.__pacerPerf(); return p.play > b && p['first-frame'] > p.play }, before, { timeout: 10000 })
    const p = await perfOf(page)
    ms.push(p['first-frame'] - p.play)
    await page.waitForTimeout(300)
  }
  const s = [...ms].sort((a, b) => a - b)
  console.log(`clicks ${ms.length}:     first frame median ${med(ms).toFixed(0)} max ${s.at(-1).toFixed(0)} ms (p90 ${s[Math.floor(0.9 * (s.length - 1))].toFixed(0)}; all: ${ms.map((m) => m.toFixed(0)).join(' ')})`)
}

async function steps5and6(page) {
  // Scan end selects the fastest lap and shows its first frame, paused (not played).
  await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 }).catch(async (e) => {
    // WebKit on CI's Linux gets this far and no further: the laps' time stands, and what the video says of itself is told (WEB-137).
    const [perf, v] = await page.evaluate(() => { const v = document.querySelector('video'); return [window.__pacerPerf(), v && { src: v.currentSrc.slice(0, 5), readyState: v.readyState, networkState: v.networkState, error: v.error && `${v.error.code} ${v.error.message}`, plays: v.canPlayType('video/mp4; codecs="avc1.640028"') }] })
    console.log('perf (ms from drop):', JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, x]) => [k, Math.round(x)]))))
    console.log(`no first frame in 15 s: the video is ${JSON.stringify(v)}`)
    throw e
  })
  const shown = await page.evaluate(() => ({ paused: document.querySelector('video')?.paused, t: document.querySelector('video')?.currentTime }))
  console.log(`scan end:      fastest lap's first frame shown, paused=${shown.paused} at ${shown.t?.toFixed(3)} s`)
  if (shot && !demo) {
    await page.screenshot({ path: shot.replace(/\.png$/, '') + '-before.png' })
    console.log(`screenshot:    ${shot.replace(/\.png$/, '')}-before.png`)
  }

  // Step 5: a click on a lap row (not the fastest: that one is already on screen) plays it.
  const rows = await page.$$('section.laps tbody tr')
  const pick = (await page.$$eval('section.laps tbody tr', (trs) => trs.findIndex((tr) => !tr.classList.contains('fastest') && !tr.classList.contains('invalid')))) 
  const row = rows[Math.max(0, pick)]
  const lapN = (await row.$eval('td', (td) => td.textContent)).trim()
  await row.click()
  await page.waitForFunction(() => {
    const p = window.__pacerPerf()
    return p.play !== undefined && p['first-frame'] !== undefined && p['first-frame'] > p.play
  }, null, { timeout: 10000 })
  const p5 = await perfOf(page)
  console.log(`step 5:        click on lap ${lapN} → first frame in ${(p5['first-frame'] - p5.play).toFixed(0)} ms (budget 300)`)
  if (clicksGiven) await clickLaps(page)
  const m1 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  await page.waitForTimeout(1500)
  const m2 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  const v = await page.evaluate(() => ({ paused: document.querySelector('video').paused, t: document.querySelector('video').currentTime }))
  console.log(`playing:       paused=${v.paused} t=${v.t.toFixed(2)} s; marker ${m1} → ${m2} over 1.5 s ${m2 > m1 ? '(follows the video)' : '(DID NOT MOVE)'}`)
  if (!(m2 > m1) || v.paused) throw new Error('the marker does not follow the playing video')

  // Space pauses (the lap has played, so Space toggles).
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
  const paused = await page.evaluate(() => document.querySelector('video').paused)
  console.log(`Space:         paused=${paused}`)
  if (!paused) throw new Error('Space did not pause')
  if (noExport) return

  // Step 6: Export fastest lap, into the stubbed picker's OPFS file.
  if (lateExport) {
    const real = await page.evaluate(() => document.querySelector('[data-export]') !== null)
    console.log(`export chunk:  ${real ? 'ALREADY LOADED (the hold-back failed)' : 'held back; the stand-in button is showing'}`)
    releaseExport?.()
  }
  await page.click('text=Export fastest lap')
  await page.waitForFunction(() => window.__pacerPerf()['export-done'] !== undefined || !!document.querySelector('[data-export=error]'), null, { timeout: 180000 })
  const err = await page.$('[data-export=error] [role=alert]')
  if (err) throw new Error(`export failed: ${await err.textContent()}`)
  const p6 = await perfOf(page)
  console.log(`save picker:   called with transient user activation = ${await page.evaluate(() => window.__pickerActivation)}`)
  const lapS = await page.evaluate(() => {
    const t = document.querySelector('.strip .stat .stat-value')?.textContent ?? ''
    const m = t.match(/(?:(\d+):)?(\d+(?:\.\d+)?)/)
    return m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) : NaN
  })
  const wallS = (p6['export-done'] - p6['export-start']) / 1000
  console.log(`step 6:        exported a ${lapS.toFixed(3)} s lap in ${wallS.toFixed(2)} s (click → saved) = ${(lapS / wallS).toFixed(2)}× real time`)
  await page.waitForSelector('[data-export=saved]', { timeout: 5000 })

  if (ffprobe) {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { execFileSync } = await import('node:child_process')
    const b64 = await page.evaluate(async () => {
      const dir = await navigator.storage.getDirectory()
      const f = await (await dir.getFileHandle(window.__savedAs)).getFile()
      const u8 = new Uint8Array(await f.arrayBuffer())
      let s = ''
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
      return btoa(s)
    })
    const tmp = keepExport ?? mkdtempSync(join(tmpdir(), 'pacer-journey-'))
    try {
      const out = join(tmp, 'export.mp4')
      writeFileSync(out, Buffer.from(b64, 'base64'))
      const probe = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-show_entries',
        'stream=codec_type,codec_name,width,height,nb_read_frames,duration:format=duration,size', '-of', 'json', out]))
      const vs = probe.streams.find((s) => s.codec_type === 'video')
      const as = probe.streams.find((s) => s.codec_type === 'audio')
      console.log(`exported file: ${(probe.format.size / 1e6).toFixed(1)} MB, ${Number(probe.format.duration).toFixed(3)} s; ` +
        `video ${vs?.codec_name} ${vs?.width}x${vs?.height} ${vs?.nb_read_frames} frames; ` +
        `audio ${as ? `${as.codec_name} ${Number(as.duration).toFixed(3)} s` : 'NONE'}`)
      if (!vs || !as || Math.abs(Number(probe.format.duration) - lapS) > 0.2) throw new Error('the exported file is not the lap')
    } finally {
      if (!keepExport) rmSync(tmp, { recursive: true, force: true })
    }
  }
}

async function demoSteps(page) {
  const head = await page.evaluate(() => ({
    tag: document.querySelector('.demo-tag')?.textContent,
    own: document.querySelector('.demo-own')?.textContent,
    exportLine: document.querySelector('.strip-action')?.textContent,
  }))
  console.log(`demo header:   "${head.tag}" · link "${head.own}" · export: "${head.exportLine}"`)
  if (!head.tag || !head.own) throw new Error('the demo is not labelled')
  const rows = await page.$$('section.laps tbody tr')
  const pick = await page.$$eval('section.laps tbody tr', (trs) => trs.findIndex((tr) => !tr.classList.contains('fastest') && !tr.classList.contains('invalid')))
  const row = rows[Math.max(0, pick)]
  const lapN = (await row.$eval('td', (td) => td.textContent)).trim()
  await row.click()
  await page.waitForFunction(() => {
    const p = window.__pacerPerf()
    return p.play !== undefined && p['first-frame'] !== undefined && p['first-frame'] > p.play
  }, null, { timeout: 10000 })
  const p5 = await perfOf(page)
  console.log(`step 5:        click on lap ${lapN} → first drawn frame in ${(p5['first-frame'] - p5.play).toFixed(0)} ms`)
  const m1 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  await page.waitForTimeout(1500)
  const m2 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  console.log(`playing:       marker ${m1} → ${m2} over 1.5 s ${m2 > m1 ? '(follows the clock)' : '(DID NOT MOVE)'}`)
  if (!(m2 > m1)) throw new Error('the marker does not follow the demo clock')
  await page.keyboard.press('Space')
  await page.waitForTimeout(200)
  const m3 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  await page.waitForTimeout(400)
  const m4 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  console.log(`Space:         marker ${m3} → ${m4} after pausing`)
  if (m3 !== m4) throw new Error('Space did not pause the demo')
  // WEB-32: "Where the time is", collapsed below the panels; its first corner row goes to that
  // corner on the fastest lap. The demo plants a habit at C1, so the sentence must name C1.
  const where = await page.evaluate(() => {
    const d = document.querySelector('details.where')
    if (!d) return null
    const closed = !d.open
    const below = d.getBoundingClientRect().top >= (document.querySelector('.main')?.getBoundingClientRect().bottom ?? 0)
    d.open = true
    const rows = [...d.querySelectorAll('.where-rows button')]
    return { closed, below, head: d.querySelector('.where-head')?.textContent,
      sentence: d.querySelector('.where-sentence')?.textContent, rows: rows.map((b) => b.textContent),
      minRowPx: Math.min(...rows.map((b) => b.getBoundingClientRect().height)) }
  })
  if (!where) throw new Error('no "Where the time is" panel')
  console.log(`where:         ${where.closed ? 'collapsed' : 'OPEN'}, ${where.below ? 'below the panels' : 'NOT below'}; "${where.head}"`)
  console.log(`               "${where.sentence}" · rows ${JSON.stringify(where.rows)} (≥ ${where.minRowPx.toFixed(0)} px)`)
  if (!where.closed || !where.below) throw new Error('the panel must start collapsed, below the main panels')
  if (!/\bC1\b/.test(where.sentence ?? '')) throw new Error('the demo sentence does not name its planted C1 habit')
  if (!(where.minRowPx >= 44)) throw new Error('a corner row is under 44 px')
  await page.click('details.where .where-rows button')
  await page.waitForTimeout(600)
  const went = await page.evaluate(() => ({ sel: document.querySelector('section.laps tr.sel')?.classList.contains('fastest'),
    m: window.__pacerMarkerIdx?.() }))
  console.log(`corner row:    fastest lap selected ${went.sel}, marker at ${went.m}`)
  if (!went.sel || went.m == null) throw new Error('the corner row did not go to the fastest lap')
  // Nothing kept: the start screen, reloaded, lists no session.
  await page.waitForTimeout(500)
  await page.goto(page.url().replace(/[?&]demo\b/, ''))
  await page.waitForTimeout(800)
  const recent = await page.evaluate(() => document.querySelectorAll('#recent .recent-open').length)
  console.log(`kept:          ${recent} Recent entries after the demo (expect 0)`)
  if (recent) throw new Error('the demo was saved to Recent')
}

/** Copies the recording into OPFS from a throwaway <input>, then opens it through OPFS handles. */
async function openThroughOpfs(page) {
  await page.evaluate(() => {
    const i = document.createElement('input')
    i.type = 'file'
    i.multiple = true
    i.id = '__opfs'
    i.hidden = true
    document.body.append(i)
  })
  await page.setInputFiles('#__opfs', files)
  const names = await page.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    const out = []
    for (const f of document.getElementById('__opfs').files) {
      const w = await (await dir.getFileHandle(f.name, { create: true })).createWritable()
      await f.stream().pipeTo(w)
      out.push(f.name)
    }
    document.getElementById('__opfs').remove()
    return out
  })
  console.log(`opfs:          ${names.join(', ')} copied; opened through their handles`)
  await page.evaluate((n) => void window.__pacerOpenOpfs(n), names)
  return names
}

async function step7(page, names, before) {
  // "Comes back tomorrow": a fresh load of the page, the session on the start screen.
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      const r = document.getElementById('choose')?.getBoundingClientRect()
      window.__chooseTop = r?.top
      window.__recentReserved = document.getElementById('recent')?.style.minHeight
    })
  })
  await page.reload()
  await page.waitForSelector('#recent .recent-open', { timeout: 10000 })
  const list = await page.evaluate(() => ({
    rows: [...document.querySelectorAll('#recent .recent-open')].map((b) => [...b.children].map((c) => c.textContent).join(' | ')),
    reserved: window.__recentReserved,
    moved: document.getElementById('choose').getBoundingClientRect().top - window.__chooseTop,
  }))
  console.log(`start screen:  Recent: ${list.rows.join(' ;; ')}`)
  console.log(`layout:        ${list.reserved || 'no'} reserved before paint; Choose files moved ${list.moved.toFixed(1)} px when the list arrived`)
  await page.click('#recent .recent-open')
  await page.waitForSelector('section.laps tbody tr', { timeout: 10000 })
  await page.waitForFunction(() => window.__pacerPerf()['first-lap'] !== undefined, null, { timeout: 5000 })
  const p = await perfOf(page)
  const after = await page.evaluate(() => ({
    laps: document.querySelectorAll('section.laps tbody tr').length,
    fastest: document.querySelector('.strip .stat .stat-value')?.textContent,
    why: document.querySelector('.strip .stat .stat-why')?.textContent,
  }))
  console.log(`step 7:        click on the Recent entry → lap table in ${p['first-lap'].toFixed(0)} ms (budget 1000); ` +
    `${after.laps} laps (before: ${before.laps}), fastest ${after.fastest} (${after.why})`)
  if (after.laps !== before.laps || after.fastest !== before.fastest) throw new Error('the reopened session differs')
  if (sectors) {
    const got = await page.evaluate(() => ({
      lines: document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0,
      tab: !!document.getElementById('stats-tab-sectors') }))
    console.log(`sectors:       reopened with ${got.lines} line(s) on the map, Sectors tab ${got.tab ? 'shown' : 'MISSING'} (no click)`)
    if (got.lines !== sectors || !got.tab) throw new Error('the reopened session lost its sector lines or tables')
  }
  await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
  console.log(`video:         first frame ${((await perfOf(page))['first-frame']).toFixed(0)} ms after the click (the files re-attached)`)
  // WEB-69: --runs N given: N − 1 more reloads + Recent clicks, reopen → lap table each
  if (runs > 1) {
    const ms = [p['first-lap']]
    for (let k = 1; k < runs; k++) {
      await page.reload()
      await page.waitForSelector('#recent .recent-open', { timeout: 10000 })
      await page.waitForTimeout(300)
      await page.click('#recent .recent-open')
      await page.waitForSelector('section.laps tbody tr', { timeout: 10000 })
      await page.waitForFunction(() => window.__pacerPerf()['first-lap'] !== undefined, null, { timeout: 5000 })
      ms.push((await perfOf(page))['first-lap'])
    }
    console.log(`reopens ${ms.length}:    lap table median ${med(ms).toFixed(0)} max ${Math.max(...ms).toFixed(0)} ms (all: ${ms.map((m) => m.toFixed(0)).join(' ')})`)
  }

  // The file gone: one line, the entry kept.
  await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n), names.at(-1))
  await page.reload()
  await page.waitForSelector('#recent .recent-open', { timeout: 10000 })
  await page.click('#recent .recent-open')
  await page.waitForFunction(() => document.getElementById('msg')?.textContent, null, { timeout: 5000 })
  const gone = await page.evaluate(() => ({ line: document.getElementById('msg').textContent, kept: document.querySelectorAll('#recent .recent-open').length }))
  console.log(`file gone:     "${gone.line}"; entries still listed: ${gone.kept}`)
  if (!/^Can't find /.test(gone.line) || !gone.kept) throw new Error('a missing file is not one line, or its entry was dropped')
  // Forget: the × takes it off the list (and the reserved space with it on the next load).
  await page.click('#recent .recent-x')
  const left = await page.evaluate(() => document.querySelectorAll('#recent .recent-open').length)
  console.log(`forget:        × → ${left} entries left`)
}


const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2 }
const stub = () => {
  window.showSaveFilePicker = async (o) => {
    const dir = await navigator.storage.getDirectory()
    window.__savedAs = o?.suggestedName ?? 'export.mp4'
    window.__pickerActivation = navigator.userActivation?.isActive ?? null
    return dir.getFileHandle(window.__savedAs, { create: true })
  }
}

/** Copy the OPFS file the stubbed picker wrote out to `dir/name` (base64 through evaluate). */
async function saveOut(page, dir, name) {
  const { writeFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const b64 = await page.evaluate(async () => {
    const f = await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()
    const u8 = new Uint8Array(await f.arrayBuffer())
    let s = ''
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000))
    return btoa(s)
  })
  const out = join(dir, name)
  writeFileSync(out, Buffer.from(b64, 'base64'))
  return out
}

async function probeFile(out) {
  const { execFileSync } = await import('node:child_process')
  const p = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-count_frames', '-show_entries',
    'stream=codec_type,codec_name,width,height,r_frame_rate,nb_read_frames,duration:format=duration,size', '-of', 'json', out]))
  const vs = p.streams.find((s) => s.codec_type === 'video'), as = p.streams.find((s) => s.codec_type === 'audio')
  return `${(p.format.size / 1e6).toFixed(1)} MB, ${Number(p.format.duration).toFixed(3)} s; video ${vs?.codec_name} ${vs?.width}x${vs?.height} ` +
    `${vs?.r_frame_rate} ${vs?.nb_read_frames} frames; audio ${as ? `${as.codec_name} ${Number(as.duration).toFixed(3)} s` : 'NONE'}`
}

async function measureRun(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await ctx.addInitScript(stub)
  // --stress counts live object URLs from the page's start
  if (stress) await ctx.addInitScript(() => {
    const live = (window.__liveUrls = new Set())
    const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (o) => { const u = c(o); live.add(u); return u }
    URL.revokeObjectURL = (u) => { live.delete(u); r(u) }
  })
  // --seek: drop → the quality bar's first draw (its debug object appears with the first draw)
  if (seek) await ctx.addInitScript(() => {
    const poll = () => {
      const q = window.__pacerQuality
      if (q?.runs?.().runs.length) {
        const d = performance.getEntriesByName('pacer:drop').pop()?.startTime ?? 0
        window.__qFirst = { draw: performance.now() - d, late: window.__pacerPerf?.()['g-late'] ?? NaN }
      } else requestAnimationFrame(poll)
    }
    requestAnimationFrame(poll)
  })
  // --ruler: drop → the lap ruler's first draw with ticks (its debug object appears when its chunk lands)
  if (ruler) await ctx.addInitScript(() => {
    const poll = () => {
      const R = window.__pacerRuler
      if (R?.last && !R.cv.hidden && R.cv.isConnected) {
        const d = performance.getEntriesByName('pacer:drop').pop()?.startTime ?? 0
        window.__rFirst = { draw: performance.now() - d, firstLap: window.__pacerPerf?.()['first-lap'] ?? NaN }
      } else requestAnimationFrame(poll)
    }
    requestAnimationFrame(poll)
  })
  const page = guardWaits(await ctx.newPage())
  page.on('pageerror', (e) => { globalThis.__journeyErrors = (globalThis.__journeyErrors ?? 0) + 1; console.error('page error:', e.message) })
  await page.goto(`${url}/?perf`)
  await page.waitForTimeout(500)
  const { perf, worker, offered } = await dropOnce(browser, page)
  return { ctx, page, perf, worker, offered }
}

/** One drop of `files` into `page`, timed; with --trace-worker the scan worker's fetch and
 *  compile + evaluate (ms from the drop); with --modes the "Line:" options offered at the first lap. */
async function dropOnce(browser, page) {
  if (traceWorker) await browser.startTracing(page, { categories: ['devtools.timeline', 'v8', 'disabled-by-default-devtools.timeline', 'blink.user_timing', 'loading',
    ...(lateProfile ? ['disabled-by-default-v8.cpu_profiler', 'disabled-by-default-v8.cpu_profiler.hires'] : [])] })
  await page.setInputFiles('#file', files)
  await page.waitForSelector('section.laps tbody tr', { timeout: 60000 })
  const offered = modes ? await page.evaluate(() => ({ late: window.__pacerPerf()['g-late'] !== undefined,
    off: [...document.querySelectorAll('.line-ctl option')].filter((o) => o.disabled).map((o) => o.value) })) : null
  await page.waitForFunction(() => window.__pacerPerf()['scan-done'] !== undefined, null, { timeout: 60000 })
  // WEB-44: the late g-meter message (none on a recording without an IMU: then NaN).
  await page.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined, null, { timeout: 30000 }).catch(() => {})
  const perf = await perfOf(page)
  perf['g-late'] ??= NaN
  let worker = null
  if (traceWorker) {
    const ev = JSON.parse(String(await browser.stopTracing())).traceEvents ?? []
    worker = workerCost(ev)
    if (lateProfile) worker.late = lateCost(ev)
  }
  return { perf, worker, offered }
}

/** --trace-worker: from a trace, the scan worker's start (its host created), its script's
 *  response, V8's compile / evaluate / code-cache work on its thread, and its first message
 *  handler (the drop's files): ms from the `pacer:drop` mark. */
function workerCost(ev) {
  const drop = ev.filter((e) => e.name === 'pacer:drop').map((e) => e.ts).sort((a, b) => b - a)[0]
  const isScan = (e) => /scan\.worker/.test(JSON.stringify(e.args ?? {}))
  const one = (name) => ev.find((e) => e.name === name && isScan(e))
  const host = one('DedicatedWorkerHostFactoryImpl::CreateWorkerHostAndStartScriptLoad')
  const resp = one('DedicatedWorkerHost::DidStartScriptLoad')
  const comp = one('v8.compileModule'), evalM = one('v8.evaluateModule'), cache = one('v8.produceModuleCache')
  const msg = comp && ev.filter((e) => e.tid === comp.tid && e.name === 'v8.callFunction' && /onmessage/.test(JSON.stringify(e.args ?? {})))
    .sort((a, b) => a.ts - b.ts)[0]
  const ms = (us) => (us == null || drop == null ? NaN : (us - drop) / 1000)
  return {
    start: ms(host?.ts), response: ms(resp && resp.ts + resp.dur), compileMs: comp ? comp.dur / 1000 : NaN,
    consumed: comp ? /consumedCacheSize|cacheConsume/.test(JSON.stringify(comp.args)) : false,
    evalMs: evalM ? evalM.dur / 1000 : NaN, cacheMs: cache ? cache.dur / 1000 : 0, ready: ms(msg?.ts),
  }
}

async function measureAll(browser, url) {
  const { readFileSync } = await import('node:fs')
  const want = oracle ? JSON.parse(readFileSync(oracle, 'utf8')).cases[0].expect : null
  const marks = { ack: [], 'first-lap': [], 'scan-done': [], 'g-late': [] }
  const workers = [], offered = []
  let last = null
  for (let r = 0; r < runs; r++) {
    if (last) await last.ctx.close()
    last = await measureRun(browser, url)
    for (const k of Object.keys(marks)) marks[k].push(last.perf[k])
    console.log(`run ${r + 1}:         ` + Object.keys(marks).map((k) => `${k} ${last.perf[k].toFixed(0)}`).join(', ') + ' ms' + (r === 0 ? ' (cold OS file cache or not: not controlled)' : ''))
    if (last.worker) { workers.push(last.worker); console.log(`  worker:      ${fmtWorker(last.worker)}`) }
    if (last.offered) offered.push(last.offered)
  }
  console.log(`runs ${runs}:        ` + Object.entries(marks).map(([k, v]) => `${k} median ${med(v).toFixed(0)} max ${Math.max(...v).toFixed(0)}`).join('; ') + ' ms')
  if (workers.length) {
    const st = (k) => `median ${med(workers.map((w) => w[k])).toFixed(2)} max ${Math.max(...workers.map((w) => w[k])).toFixed(2)}`
    console.log(`worker cold:   ${workers.length} fresh contexts: script in ${st('response')}, compile ${st('compileMs')}, evaluate ${st('evalMs')}, cache written ${st('cacheMs')}, first message ${st('ready')} ms from the drop`)
  }
  const page = last.page
  if (traceWorker) {
    // warm: a second drop of the same files in the same page (HTTP and V8 code caches warm)
    const warm = []
    for (let k = 0; k < 3; k++) {
      // the drop screen again: a reload in the same context (its HTTP and V8 code caches)
      await page.reload(); await page.waitForTimeout(500)
      const d = await dropOnce(browser, page)
      warm.push(d.worker)
      console.log(`  warm drop ${k + 1}: first-lap ${d.perf['first-lap'].toFixed(0)} ms; worker ${fmtWorker(d.worker)}`)
    }
    const st = (k) => `median ${med(warm.map((w) => w[k])).toFixed(2)} max ${Math.max(...warm.map((w) => w[k])).toFixed(2)}`
    console.log(`worker warm:   ${warm.length} reloads + drops in one context: script in ${st('response')}, compile ${st('compileMs')}, evaluate ${st('evalMs')}, cache written ${st('cacheMs')}, first message ${st('ready')} ms from the drop`)
  }
  if (hovers) {
    // WEB-81: main-thread long tasks from the first lap until 1 s after the late message lands,
    // with Stats opened at the first lap (it re-renders when the late message brings its tables)
    for (let k = 0; k < 3; k++) {
      await page.reload(); await page.waitForTimeout(500)
      await page.evaluate(() => { window.__ltl = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ltl.push([e.startTime, e.duration]) }).observe({ type: 'longtask' }) })
      await page.setInputFiles('#file', files)
      await page.waitForSelector('section.laps tbody tr', { timeout: 60000 })
      await page.waitForSelector('details.stats > summary', { timeout: 10000 })
      const opened = await page.evaluate(() => { const d = document.querySelector('details.stats'); if (!d.open) d.querySelector('summary').click(); return window.__pacerPerf()['g-late'] === undefined })
      await page.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined, null, { timeout: 30000 }).catch(() => {})
      await page.waitForTimeout(1000)
      const r = await page.evaluate(() => { const d = performance.getEntriesByName('pacer:drop').pop()?.startTime ?? 0; return { p: window.__pacerPerf(), lt: window.__ltl.map(([s, ms]) => [s - d, ms]) } })
      const after = r.lt.filter(([s]) => s >= r.p['first-lap'] - 50)
      console.log(`late + Stats ${k + 1}: first-lap ${r.p['first-lap'].toFixed(0)}, g-late ${r.p['g-late'].toFixed(0)} ms (Stats opened before the late message: ${opened}); ` +
        `long tasks after the first lap: ${after.length}${after.length ? ` (${after.map(([s, ms]) => `${ms.toFixed(0)} ms at ${s.toFixed(0)}`).join(', ')})` : ''}`)
    }
  }
  if (offered.length) {
    const lateOff = await page.evaluate(() => [...document.querySelectorAll('.line-ctl option')].filter((o) => o.disabled).map((o) => o.value))
    console.log(`line options:  at the first lap (${offered.length} runs, late message in before it in ${offered.filter((o) => o.late).length}): disabled ` +
      `${[...new Set(offered.map((o) => o.off.join('+') || 'none'))].join(' / ')}; after the late message: disabled ${lateOff.join('+') || 'none'}`)
  }
  const nRows = await page.$$eval('section.laps tbody tr', (t) => t.length)
  console.log(`laps in table: ${nRows}` + (want ? ` (desktop ${want.lap_count})` : ''))
  if (unread) {
    // WEB-81 --unread: a drop with an unreadable chapter — the scan line (digits and names masked),
    // DATA TRUST's row labels (the product's terms, not the recording's), any error line
    const u = await page.evaluate(async () => {
      const d = document.querySelector('details.stats')
      if (d && !d.open) d.querySelector('summary').click()
      await new Promise((r) => setTimeout(r, 400))
      document.getElementById('stats-tab-trust')?.click()
      await new Promise((r) => setTimeout(r, 400))
      return { terms: [...document.querySelectorAll('table.stats-trust tbody tr th')].map((th) => th.textContent.trim()),
        errors: document.querySelectorAll('.error').length }
    })
    console.log(`unread lines:  ${JSON.stringify(await userLines(page))}`)
    console.log(`unread trust:  ${u.terms.length} rows: ${u.terms.join(' | ')}; error lines ${u.errors}`)
  }
  // WEB-50: the speed chart has ink once the late message has landed (WEB-45 found it blank).
  const ink = await page.evaluate(() => {
    const c = [...document.querySelectorAll('canvas')].find((e) => /^Speed/.test(e.getAttribute('aria-label') ?? ''))
    if (!c) return null
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
    return { n, of: c.width * c.height, late: window.__pacerPerf()['g-late'] !== undefined }
  })
  console.log(`speed chart:   ${ink ? `${ink.n} of ${ink.of} pixels inked (${(100 * ink.n / ink.of).toFixed(1)} %), after the late message: ${ink.late}` : 'NO CANVAS'}`)

  await page.waitForFunction(() => window.__pacerProxy?.probe, null, { timeout: 15000 }).catch(() => {})
  const probe = await page.evaluate(() => {
    const v = document.querySelector('video')
    return { probe: window.__pacerProxy?.probe, events: (window.__pacerProxy?.events ?? []).map((e) => e.what), w: v?.videoWidth, h: v?.videoHeight }
  })
  console.log(`probe:         ${JSON.stringify(probe.probe)}; <video> ${probe.w}x${probe.h}`)
  console.log(`proxy events:  ${probe.events.join(' | ')}`)

  // Which laps to click: spread over the session, plus every lap that crosses a chapter boundary
  // and the first lap starting in each later chapter.
  const starts = want?.chapter_starts ?? [0]
  const chapterOf = (t) => starts.reduce((c, s, i) => (t >= s ? i : c), 0)
  // A lap that does not count has no row (WEB-161): the laps are picked, and found, by the number on their row.
  const there = await rowNs(page), laps = (want?.laps ?? []).filter((l) => there.includes(l.n))
  const picks = new Set()
  for (const L of laps) if (chapterOf(L.start_media_t) !== chapterOf(L.end_media_t)) picks.add(L.n)
  for (let c = 1; c < starts.length; c++) { const L = laps.find((l) => chapterOf(l.start_media_t) === c); if (L) picks.add(L.n) }
  for (let k = 0; picks.size < Math.min(clicks, nRows); k++) picks.add(there[(clicks < nRows ? Math.round((k * (nRows - 1)) / Math.max(1, clicks - 1)) : k) % nRows])
  const firstMs = []
  const syncMs = []
  const idxD = []
  for (const n of [...picks].slice(0, clicks)) {
    const L = laps.find((l) => l.n === n)
    const ch = L ? chapterOf(L.start_media_t) : -1
    const aimLocal = L ? L.start_media_t - starts[ch] + 0.01 : NaN
    await page.evaluate(() => {
      const v = document.querySelector('video')
      window.__frames = []
      const arm = () => v.requestVideoFrameCallback((now, m) => { window.__frames.push([m.mediaTime, v.duration]); if (window.__frames.length < 90) arm() })
      arm()
      v.addEventListener('loadedmetadata', arm, { once: true })
    })
    const row = (await page.$$('section.laps tbody tr'))[there.indexOf(n)]
    const rowN = parseInt((await row.$eval('td', (td) => td.textContent)).trim().match(/\d+/)?.[0] ?? 'NaN', 10)
    await row.click()
    await page.waitForFunction(() => { const p = window.__pacerPerf(); return p.play !== undefined && p['first-frame'] > p.play }, null, { timeout: 15000 })
    const p = await perfOf(page)
    const marker = await page.evaluate(() => window.__pacerMarkerIdx?.())
    await page.waitForTimeout(400)
    const frames = await page.evaluate(() => window.__frames)
    const land = frames.find(([mt]) => Math.abs(mt - aimLocal) < 2)
    firstMs.push(p['first-frame'] - p.play)
    let line = `click lap ${rowN}${rowN !== n ? ` (WANTED ${n})` : ''} [chapter ${ch + 1}${L && chapterOf(L.end_media_t) !== ch ? `→${chapterOf(L.end_media_t) + 1}` : ''}]: first frame ${(p['first-frame'] - p.play).toFixed(0)} ms`
    if (L) {
      if (land) { const d = (land[0] - aimLocal) * 1000; syncMs.push(d); line += `; landed frame − desktop lap start (+10 ms) ${d.toFixed(1)} ms` }
      else line += `; NO frame near the desktop's lap start (frames at ${frames.slice(0, 3).map((f) => f[0].toFixed(2)).join(', ')}…)`
      idxD.push(marker - L.start_idx)
      line += `; marker − desktop start idx ${marker - L.start_idx} samples`
    }
    console.log(line)
  }
  console.log(`clicks ${firstMs.length}:     first frame median ${med(firstMs).toFixed(0)} max ${Math.max(...firstMs).toFixed(0)} ms` +
    (syncMs.length ? `; landed − desktop start: min ${Math.min(...syncMs).toFixed(1)} max ${Math.max(...syncMs).toFixed(1)} ms (one frame = 16.7 ms)` : '') +
    (idxD.length ? `; marker Δ samples min ${Math.min(...idxD)} max ${Math.max(...idxD)}` : ''))

  // WEB-43: "Where the time is" — its first corner row selects the fastest lap and puts the marker
  // and the video at that corner's entry; the frame it lands on against the desktop's entry on the
  // same lap (dump_oracle.py --real: best_entry_media_t), and the braking/coasting bands drawn.
  const dOnly = oracle ? JSON.parse(readFileSync(oracle, 'utf8')).corners?.real?.desktop_only : null
  await page.evaluate(() => { const v = document.querySelector('video'); if (!v.paused) v.pause() })
  const where = await page.evaluate(() => {
    const d = document.querySelector('details.where')
    if (!d) return null
    d.open = true
    return { rows: [...d.querySelectorAll('.where-rows button')].map((b) => b.querySelector('.where-c')?.textContent) }
  })
  if (!where?.rows.length) console.log('where:         NO "Where the time is" rows')
  else {
    await page.evaluate(() => {
      const v = document.querySelector('video')
      window.__frames = []
      const arm = () => v.requestVideoFrameCallback((now, m) => { window.__frames.push(m.mediaTime); arm() })
      arm()
    })
    await page.click('details.where .where-rows button')
    await page.waitForTimeout(1500)
    const went = await page.evaluate(() => {
      const v = document.querySelector('video')
      return { sel: document.querySelector('section.laps tr.sel td')?.textContent?.trim(),
        fastest: document.querySelector('section.laps tr.sel')?.classList.contains('fastest'),
        m: window.__pacerMarkerIdx?.(), cur: v.currentTime, paused: v.paused, frames: window.__frames }
    })
    const cid = Number(where.rows[0].slice(1))
    const entry = dOnly?.best_entry_media_t?.[cid]
    const starts = want?.chapter_starts ?? [0]
    const ch = entry == null ? 0 : starts.reduce((c, s, i) => (entry >= s ? i : c), 0)
    const landed = went.paused ? went.cur : went.frames[0]
    let line = `where row:     ${where.rows.join(' ')}; clicked ${where.rows[0]} → lap ${went.sel} selected (fastest ${went.fastest}), marker at ${went.m}, video paused=${went.paused}`
    if (entry != null && landed != null) line += `; video at − desktop ${where.rows[0]} entry on lap ${want.best_n} = ${((landed + starts[ch] - entry) * 1000).toFixed(1)} ms`
    console.log(line)
    const chart = await page.$('canvas[aria-label^="Speed against distance"]')
    if (chart && shot) { await chart.screenshot({ path: shot }); console.log(`speed chart:   ${shot}`) }
  }

  // 10 s of play from a lap in the middle: dropped frames, the marker.
  const mid = Math.max(1, Math.round(nRows / 3))
  await (await page.$$('section.laps tbody tr'))[mid - 1].click()
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
  await page.waitForTimeout(500)
  const q0 = await page.evaluate(() => { const q = document.querySelector('video').getVideoPlaybackQuality(); return { d: q.droppedVideoFrames, t: q.totalVideoFrames, m: window.__pacerMarkerIdx(), c: document.querySelector('video').currentTime } })
  await page.waitForTimeout(10000)
  const q1 = await page.evaluate(() => { const v = document.querySelector('video'); const q = v.getVideoPlaybackQuality(); return { d: q.droppedVideoFrames, t: q.totalVideoFrames, m: window.__pacerMarkerIdx(), c: v.currentTime, paused: v.paused } })
  console.log(`10 s of play:  lap ${there[mid - 1]}: ${q1.t - q0.t} frames presented, ${q1.d - q0.d} dropped; video advanced ${(q1.c - q0.c).toFixed(2)} s; marker ${q0.m} → ${q1.m}; paused=${q1.paused}`)

  // A lap that crosses a chapter boundary, played across it.
  const cross = laps.find((l) => chapterOf(l.start_media_t) !== chapterOf(l.end_media_t))
  if (cross && !process.env.JOURNEY_NO_ROLL) {
    const b = starts[chapterOf(cross.end_media_t)]
    const row = (await page.$$('section.laps tbody tr'))[(await rowNs(page)).indexOf(cross.n)]
    await row.click()
    await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
    // Jump to 3 s before the boundary by playing from there: seek through a scrub is not scripted,
    // so wait out the lap's own run-up to the boundary (+3 s).
    const waitS = b - cross.start_media_t + 3
    const m0 = await page.evaluate(() => window.__pacerMarkerIdx())
    await page.waitForTimeout(waitS * 1000)
    const st = await page.evaluate(() => { const v = document.querySelector('video'); return { m: window.__pacerMarkerIdx(), c: v.currentTime, d: v.duration, paused: v.paused } })
    const st2 = await (async () => { await page.waitForTimeout(1000); return page.evaluate(() => window.__pacerMarkerIdx()) })()
    console.log(`chapter roll:  lap ${cross.n} played ${waitS.toFixed(0)} s across the boundary: marker ${m0} → ${st.m} → ${st2} (1 s later); ` +
      `element now at ${st.c.toFixed(2)} s of a ${st.d.toFixed(1)} s chapter, paused=${st.paused}`)
  } else console.log(`chapter roll:  ${cross ? `skipped (JOURNEY_NO_ROLL; lap ${cross.n} crosses one)` : want ? 'no lap crosses a chapter boundary' : 'not looked for: the chapters come with --oracle'}`)

  if (seek) await seekStep(page, want)
  if (ruler) { await rulerStep(page); await frameStepStep(page) }
  if (panels) await panelsStep(page, want)
  if (modes) await modesStep(browser, page, oracle ? JSON.parse(readFileSync(oracle, 'utf8')).real_extra ?? null : null)
  if (statsTabs) await statsStep(page, oracle ? JSON.parse(readFileSync(oracle, 'utf8')).real_extra ?? null : null)
  if (stress) await stressStep(page, want)
  if (hovers) await hoversStep(browser, url, page, oracle ? JSON.parse(readFileSync(oracle, 'utf8')).real_extra ?? null : null)
  if (tabOpen) await tabOpenStep(page)

  if (full) {
    if (keepExport) console.log('export:        (kept in --keep-export dir)')
    await page.keyboard.press('Space')
    await page.click('text=Export fastest lap')
    await page.waitForFunction(() => window.__pacerPerf()['export-done'] !== undefined || !!document.querySelector('[data-export=error]'), null, { timeout: 600000 })
    const p6 = await perfOf(page)
    const lapS = await page.evaluate(() => {
      const t = document.querySelector('.strip .stat .stat-value')?.textContent ?? ''
      const m = t.match(/(?:(\d+):)?(\d+(?:\.\d+)?)/)
      return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : NaN
    })
    const wallS = (p6['export-done'] - p6['export-start']) / 1000
    console.log(`export:        overlay, ${wallS.toFixed(2)} s for the fastest lap = ${(lapS / wallS).toFixed(2)}× real time`)
    if (keepExport && ffprobe) console.log(`export file:   ${await probeFile(await saveOut(page, keepExport, 'overlay.mp4'))} (lap ${lapS.toFixed(3)} s)`)
    if (quick) {
      await page.click('details.more summary')
      const t0 = Date.now()
      await page.click('button:has-text("Quick clip")')
      await page.waitForFunction(() => /Clip saved/.test(document.querySelector('details.more')?.textContent ?? '') || !!document.querySelector('[data-export=error]'), null, { timeout: 600000 })
      const err = await page.$('[data-export=error] [role=alert]')
      if (err) throw new Error(`quick clip failed: ${await err.textContent()}`)
      const qs = (Date.now() - t0) / 1000
      console.log(`quick clip:    ${qs.toFixed(2)} s = ${(lapS / qs).toFixed(2)}× real time (click → saved, measured from node)`)
      if (keepExport && ffprobe) console.log(`quick file:    ${await probeFile(await saveOut(page, keepExport, 'quick.mp4'))}`)
    }
  }
  await last.ctx.close()
  if (robust) await robustStep(browser, url, want)
}

const pauseAll = (page) => page.evaluate(() => { for (const v of document.querySelectorAll('video')) if (!v.paused) v.pause() })
const pct = (a, q) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(q * (b.length - 1)))] : NaN }
/** What the user reads in the page's status and error lines, file names and digits masked. */
const userLines = (page) => page.evaluate(() => [...document.querySelectorAll('#msg, .app-live, .error, [role=alert], .notice, .export-line, .export')]
  .filter((e) => getComputedStyle(e).display !== 'contents' && e.getClientRects().length && e.textContent.trim())
  .map((e) => e.textContent.trim().replace(/G[A-Z]\d{6}\.MP4/gi, '<file>').replace(/\d/g, '#').slice(0, 160)))

/** WEB-84 (--seek): the WEB-83 seek bar and the WEB-82 quality bar under it, on the files dropped.
 *  Seek bar: press → first frame over --seeks N presses spread across every chapter (those that
 *  change chapter counted apart), a 5 s drag across a chapter join (seeks issued against seeks
 *  landed, the frame it ends on, the chapter shown), ←/→/Shift/Home/End, the playhead against the
 *  presented frame's media time over 20 s of play, and 20 s of play with both bars visible (dropped
 *  frames, rAF frame times, long tasks, quality-bar draws); in compare the bar's span against lap
 *  A's window and a seek inside it settling pane B. Quality bar: drop → its first draw, present
 *  after the late message, the canvas's non-good segments against the model's at 1400 and 360 px,
 *  the hover inside the viewport and gone on leave, a seek to the first non-good run's start, one
 *  redraw per resize. Counts, px, ms and equal / not equal only. With --seek-out FILE the model's
 *  runs at each width the bar took go to FILE (for the desktop's runs at the same widths). */
async function seekStep(page, want) {
  const BAR = '.slot-video .player > .player-row .seek'
  const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
  const st = () => page.evaluate((sel) => {
    const S = window.__pacerProxy.sync(), el = document.querySelector(sel), head = el.querySelector('.seek-head')
    const starts = [...S.table.starts], durs = [...S.table.durations]
    return { t: S.currentT, ch: S.chapter, f: S.frameDt, starts, end: Math.max(...starts.map((a, k) => a + durs[k])),
      lo: Number(el.getAttribute('aria-valuemin')), hi: Number(el.getAttribute('aria-valuemax')),
      x: new DOMMatrix(getComputedStyle(head).transform).m41, w: el.clientWidth, playing: S.playing, text: el.getAttribute('aria-valuetext') }
  }, BAR)
  const chOf = (t, starts) => starts.filter((a) => a <= t + 1e-6).length - 1
  await pauseAll(page)
  await page.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined, null, { timeout: 30000 }).catch(() => {})
  // press → first frame: the pointerdown's own timestamp to the seek's first presented frame
  // (VideoSync.onSeekFrame, the clock lap clicks are timed on), and VideoSync's own issue → frame
  await page.evaluate(() => {
    window.__pd = 0; window.__sf = 0; window.__issued = 0; window.__seeked = 0
    document.addEventListener('pointerdown', (e) => { window.__pd = e.timeStamp }, true)
    const wrap = () => {
      const S = window.__pacerProxy.sync()
      if (S.__w) return
      S.__w = true
      const o = S.onSeekFrame, sk = S.seek.bind(S)
      S.onSeekFrame = (ms) => { window.__sf = performance.now(); o?.(ms) }
      S.seek = (t) => { window.__issued++; sk(t) }
    }
    wrap(); window.__wrap = wrap
    for (const v of document.querySelectorAll('video')) v.addEventListener('seeked', () => window.__seeked++)
  })
  let s = await st()
  const box = await (await page.$(BAR)).boundingBox(), y = box.y + box.height / 2
  // the bar's true end: aria-valuemax is the end rounded up to a whole second
  const hiT = s.hi === Math.ceil(s.end) ? s.end : s.hi
  const xAt = (t) => box.x + ((t - s.lo) / (hiT - s.lo)) * box.width
  const tAt = (x) => s.lo + ((x - box.x) / box.width) * (hiT - s.lo)
  console.log(`seek bar:      ${box.width.toFixed(0)} px wide, range ${s.lo}–${s.hi} s against the chapters' video end ${s.end.toFixed(2)} s; ${s.starts.length} chapters`)
  // 1. presses spread over the whole bar, every chapter visited, chapter changes counted apart
  const N = seekN, press = [], cross = [], same = [], own = [], perCh = new Array(s.starts.length).fill(0)
  let off = 0
  for (let k = 0; k < N; k++) {
    // chapter ⌊k/2⌋ mod n, at a golden-ratio spread inside it: every chapter visited, about half
    // the presses changing chapter
    const c = Math.floor(k / 2) % s.starts.length, a = s.starts[c], b = s.starts[c + 1] ?? s.end
    const f = (a + (b - a) * (((k * 0.618034) % 0.9) + 0.05) - s.lo) / (hiT - s.lo)
    const before = await st()
    await page.evaluate(() => { window.__wrap(); window.__sf = 0 })
    await page.mouse.click(box.x + box.width * f, y)
    await landed()
    await page.waitForFunction(() => window.__sf > 0, null, { timeout: 5000 }).catch(() => {})
    const r = await page.evaluate(() => ({ pd: window.__pd, sf: window.__sf, ms: window.__pacerProxy.sync().lastSeekMs }))
    const g = await st()
    const aim = tAt(box.x + box.width * f)
    off = Math.max(off, Math.abs(g.t - aim))
    const ms = r.sf - r.pd
    if (process.env.JOURNEY_SEEK_DEBUG) {
      const nowBox = await (await page.$(BAR)).boundingBox()
      console.log(`  press ${k}: f ${f.toFixed(3)} aim ${aim.toFixed(1)} got ${g.t.toFixed(1)} ch ${before.ch}→${g.ch} head ${g.x.toFixed(1)} want ${(box.width * f).toFixed(1)} box ${box.x.toFixed(1)}/${box.y.toFixed(1)}/${box.width.toFixed(1)} now ${nowBox.x.toFixed(1)}/${nowBox.y.toFixed(1)}/${nowBox.width.toFixed(1)} clientW ${g.w} ${ms.toFixed(0)} ms`)
    }
    press.push(ms); own.push(r.ms)
    perCh[g.ch]++;
    (g.ch !== before.ch ? cross : same).push(ms)
    await page.waitForTimeout(150)
  }
  const fm = (a) => a.length ? `median ${med(a).toFixed(0)} / p95 ${pct(a, 0.95).toFixed(0)} / max ${Math.max(...a).toFixed(0)} ms (${a.length})` : 'none'
  console.log(`seek presses:  press → first frame ${fm(press)}; across a chapter ${fm(cross)}; same chapter ${fm(same)}; ` +
    `VideoSync issue → frame median ${med(own).toFixed(0)} max ${Math.max(...own).toFixed(0)} ms; per chapter ${perCh.join('/')}; ` +
    `max |landed − the pointer's time| ${(off * 1000).toFixed(1)} ms (budget < 300 ms)`)
  // 2. a 5 s drag across the first chapter join, the pointer moving every ~16 ms
  const join = s.starts[1] ?? s.end / 2
  const xa = xAt(join) - Math.min(60, box.width * 0.1), xb = xAt(join) + Math.min(60, box.width * 0.1)
  await page.evaluate(() => { window.__wrap(); window.__issued = 0; window.__seeked = 0 })
  await page.mouse.move(xa, y); await page.mouse.down()
  const t0 = Date.now()
  let moves = 0
  while (Date.now() - t0 < 5000) {
    const u = (Date.now() - t0) / 5000
    await page.mouse.move(xa + (xb - xa) * u, y); moves++
    await page.waitForTimeout(16)
  }
  await page.mouse.move(xb, y); await page.mouse.up()
  const dragMs = Date.now() - t0
  await landed()
  await page.waitForTimeout(300)
  const dz = await page.evaluate(() => ({ issued: window.__issued, seeked: window.__seeked }))
  s = await st()
  const dragTo = tAt(xb)
  const shown = await page.evaluate(() => new Promise((res) => {
    const S = window.__pacerProxy.sync(), v = [...document.querySelectorAll('video')].find((e) => e.getClientRects().length) ?? document.querySelector('video')
    v.requestVideoFrameCallback((_n, m) => res({ mt: m.mediaTime, ch: S.chapter, start: S.table.starts[S.chapter] }))
    setTimeout(() => res({ mt: v.currentTime, ch: S.chapter, start: S.table.starts[S.chapter], still: true }), 400)
  }))
  // one frame of the recording (VideoSync's frameDt is a 24 fps guess until playback has measured it)
  const fr = Math.min(s.f, 1 / 59.94)
  const dragOk = s.ch === chOf(dragTo, s.starts) && Math.abs(s.t - dragTo) <= fr + 1e-3 && Math.abs(shown.mt + shown.start - dragTo) <= fr + 1e-3
  console.log(`seek drag:     ${(dragMs / 1000).toFixed(1)} s across join 1, ${moves} pointer moves → ${dz.issued} seeks issued, ${dz.seeked} landed (seeked); ` +
    `final frame − target ${((s.t - dragTo) * 1000).toFixed(1)} ms (one frame ≤ ${(fr * 1000).toFixed(1)}), picture's frame − target ${((shown.mt + shown.start - dragTo) * 1000).toFixed(1)} ms, ` +
    `chapter ${s.ch + 1} (target's ${chOf(dragTo, s.starts) + 1}): ${dragOk ? 'ok' : 'WRONG'}`)
  // 3. keys
  await page.focus(BAR)
  const keyTo = async (k, aim) => {
    await page.keyboard.press(k)
    await landed()
    const g = await st()
    return { g, ok: Math.abs(g.t - aim) <= Math.min(g.f, 1 / 59.94) + 1e-3, d: (g.t - aim) * 1000 }
  }
  const ks = []
  let g = s
  for (const [k, d] of [['ArrowRight', 1], ['Shift+ArrowRight', 5], ['ArrowLeft', -1], ['Shift+ArrowLeft', -5]]) { const r = await keyTo(k, g.t + d); ks.push([k, r.ok, r.d]); g = r.g }
  { const r = await keyTo('Home', s.lo); ks.push(['Home', r.ok, r.d]) }
  { const r = await keyTo('End', s.end); ks.push(['End', r.ok, r.d]); g = r.g }
  console.log(`seek keys:     ${ks.map(([k, ok, d]) => `${k} ${ok ? 'ok' : 'OFF'} (${d.toFixed(1)} ms)`).join(', ')}; at End chapter ${g.ch + 1} of ${s.starts.length}, label pattern ${/^\d+:\d\d of \d+:\d\d$/.test(g.text) ? 'ok' : 'WRONG'}`)
  // 4. 20 s of play from 30 %: the playhead against each presented frame's media time, dropped
  //    frames, rAF frame times, long tasks, and the quality bar's draws (expect none)
  await page.mouse.click(box.x + box.width * 0.3, y)
  await landed()
  await page.evaluate((sel) => {
    const S = window.__pacerProxy.sync(), el = document.querySelector(sel), head = el.querySelector('.seek-head')
    const v = document.querySelector('video')
    window.__lt = []; window.__rf = []; window.__px = 0; window.__pxN = 0
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask' })
    window.__mt = null
    const arm = () => v.requestVideoFrameCallback((_n, m) => { window.__mt = [m.mediaTime, S.chapter]; if (window.__run) arm() })
    window.__run = true; arm()
    const lo = Number(el.getAttribute('aria-valuemin')), w = el.clientWidth
    const [blo, bhi] = [Number(el.getAttribute('aria-valuemin')), Number(el.getAttribute('aria-valuemax'))]
    void lo
    let last = performance.now()
    const tick = (now) => {
      window.__rf.push(now - last); last = now
      if (window.__mt) {
        const [mt, ch] = window.__mt
        const t = mt + S.table.starts[ch]
        const end = Math.max(...[...S.table.starts].map((a, k) => a + S.table.durations[k]))
        const x = new DOMMatrix(getComputedStyle(head).transform).m41
        void blo; void bhi
        window.__px = Math.max(window.__px, Math.abs(x - (Math.min(t, end) / end) * w)); window.__pxN++
      }
      if (window.__run) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window.__q0 = v.getVideoPlaybackQuality(); window.__d0 = window.__pacerQuality?.draws.length ?? 0
    S.play()
  }, BAR)
  await page.waitForTimeout(20000)
  const pl = await page.evaluate(() => {
    window.__run = false
    const v = document.querySelector('video'), q = v.getVideoPlaybackQuality(), S = window.__pacerProxy.sync()
    S.pause()
    return { dropped: q.droppedVideoFrames - window.__q0.droppedVideoFrames, total: q.totalVideoFrames - window.__q0.totalVideoFrames,
      rf: window.__rf.slice(2), lt: window.__lt, px: window.__px, n: window.__pxN, draws: (window.__pacerQuality?.draws.length ?? 0) - window.__d0 }
  })
  console.log(`seek play 20 s: playhead − presented frame's time max ${pl.px.toFixed(2)} px over ${pl.n} frames; ${pl.dropped} of ${pl.total} frames dropped; ` +
    `rAF p50 ${pct(pl.rf, 0.5).toFixed(1)} / p95 ${pct(pl.rf, 0.95).toFixed(1)} / max ${Math.max(...pl.rf).toFixed(1)} ms; long tasks ${pl.lt.length}${pl.lt.length ? ` (max ${Math.max(...pl.lt).toFixed(0)} ms)` : ''}; quality-bar draws ${pl.draws}`)

  // 5. the quality bar: present, its canvas against the model at this width, the hover, the seek
  const read = () => page.evaluate(() => {
    const cv = document.querySelector('.slot-video .seek canvas.qbar'), m = window.__pacerQuality?.runs?.()
    if (!cv || !m) return null
    const g2 = cv.getContext('2d'), W = cv.width, H = cv.height, d = g2.getImageData(0, 0, W, H).data, dpr = W / m.w
    const cols = []
    for (let x = 0; x < m.w; x++) {
      const rows = [], X = Math.min(W - 1, Math.floor(x * dpr + dpr / 2))
      for (let j = 0; j < 4; j++) { const Y = Math.min(H - 1, Math.floor(j * dpr + dpr / 2)), o = (Y * W + X) * 4; rows.push(d[o + 3] > 0 ? [d[o], d[o + 1]] : null) }
      const on = rows.map(Boolean), red = rows.find(Boolean)?.[0] > 200 && rows.find(Boolean)?.[1] < 120
      cols.push(!on.some(Boolean) ? 0 : !on[0] && !on[1] && on[2] && on[3] ? 2 : on.every(Boolean) && !red ? 3 : red ? 1 : 4)
    }
    const r = cv.getBoundingClientRect(), bar = cv.parentElement.getBoundingClientRect()
    return { m, cols, hidden: cv.hidden, left: r.left, cssW: r.width, barLeft: bar.left, barW: bar.width, draws: window.__pacerQuality.draws.length }
  })
  // the canvas's runs of drawn columns: a column is "not good" unless inked as the good band
  const drawnRuns = (cols) => { let n = 0; for (let x = 0; x < cols.length; x++) if (cols[x] !== 3 && (x === 0 || cols[x - 1] === 3 || cols[x - 1] !== cols[x])) n++; return n }
  const judge = (q) => {
    const wantC = new Array(q.m.w).fill(0), edges = []
    for (const [x, w, c] of q.m.runs) { for (let k = x; k < x + w; k++) wantC[k] = c; edges.push(x, x + w) }
    let bad = 0
    for (let x = 0; x < q.m.w; x++) if (q.cols[x] !== wantC[x] && !edges.some((e) => Math.abs(e - x) <= 1)) bad++
    // the drawn segments as the canvas shows them: a run of equal drawn classes, gaps included,
    // inside the model's span (columns past the strip are empty in both)
    const span = q.m.runs.length ? q.m.runs.at(-1)[0] + q.m.runs.at(-1)[1] : 0
    return { model: q.m.runs.filter(([, , c]) => c !== 3).length, drawn: drawnRuns(q.cols.slice(0, span)), bad, span }
  }
  const qOut = {}
  let q = await read()
  if (!q || q.hidden || !q.m.runs.length) console.log(`quality bar:   ${q ? (q.hidden ? 'HIDDEN' : 'no runs') : 'NOT PRESENT'}`)
  else {
    const j1 = judge(q)
    qOut[q.m.w] = q.m.runs
    const firstDraw = await page.evaluate(() => window.__qFirst ?? null)
    console.log(`quality bar:   present after the late message; drop → first draw ${firstDraw ? `${firstDraw.draw.toFixed(0)} ms (late message ${firstDraw.late.toFixed(0)} ms)` : 'not timed'}; ` +
      `${q.m.w} px: model ${j1.model} non-good segments, canvas ${j1.drawn}: ${j1.model === j1.drawn ? 'equal' : 'NOT EQUAL'}; ${j1.bad} columns off the model (±1 px at edges); ` +
      `the strip's runs end at ${j1.span} of ${q.m.w} px, ${q.cols.slice(j1.span).filter((c) => c !== 0).length} columns inked past them; ` +
      `canvas ${Math.abs(q.left - q.barLeft) < 0.5 && Math.abs(q.cssW - q.barW) < 0.5 ? 'aligned with' : 'NOT aligned with'} the seek bar (Δleft ${(q.left - q.barLeft).toFixed(2)} px, Δwidth ${(q.cssW - q.barW).toFixed(2)} px)`)
    const bad = q.m.runs.filter(([, , c]) => c !== 3)
    if (bad.length) {
      const [x0] = bad[0], t = q.m.lo + (x0 / q.m.w) * (q.m.hi - q.m.lo)
      await page.evaluate((t) => window.__pacerProxy.sync().seek(t), t)
      await landed()
      const head = await page.evaluate((sel) => new DOMMatrix(getComputedStyle(document.querySelector(sel + ' .seek-head')).transform).m41, BAR)
      const segX = x0 * (q.cssW / q.m.w)
      const b2 = await (await page.$(BAR)).boundingBox()
      await page.mouse.move(b2.x + segX + 1, b2.y + b2.height * 0.8)
      const shownTip = await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 }).then(() => true).catch(() => false)
      const tip = await page.evaluate(() => { const e = document.querySelector('.qbar-tip'), r = e.getBoundingClientRect(); return { n: e.textContent.length, inV: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight } })
      await page.mouse.move(b2.x + b2.width / 2, b2.y - 200)
      await page.waitForTimeout(150)
      const gone = await page.$eval('.qbar-tip', (e) => e.hidden)
      console.log(`quality seek:  to the first non-good segment's start: playhead − its left edge ${(head - segX).toFixed(2)} px (${Math.abs(head - segX) <= 1 ? 'ok' : 'OFF'}); ` +
        `hover: ${shownTip ? `${tip.n} chars, inside the viewport ${tip.inV}` : 'NOT SHOWN'}; gone on leave ${gone}`)
    } else console.log('quality seek:  no non-good segment at this width')
    // a resize redraws once; then 360 px
    const d0 = q.draws
    await page.setViewportSize({ width: 1200, height: 900 })
    await page.waitForTimeout(400)
    const d1 = (await read()).draws
    await page.setViewportSize({ width: 360, height: 740 })
    await page.waitForFunction((w) => window.__pacerQuality.runs().w !== w, q.m.w, { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(400)
    const q2 = await read()
    const j2 = judge(q2)
    qOut[q2.m.w] = q2.m.runs
    const sb = await page.evaluate((sel) => { const el = document.querySelector(sel), r = el.getBoundingClientRect(), row = el.parentElement.getBoundingClientRect(); return { inRow: r.left >= row.left && r.right <= row.right, wide: document.documentElement.scrollWidth } }, BAR)
    console.log(`quality 360:   resize 1400 → 1200 px: ${d1 - d0} draw(s); ${q2.m.w} px: model ${j2.model} non-good segments, canvas ${j2.drawn}: ${j2.model === j2.drawn ? 'equal' : 'NOT EQUAL'}; ` +
      `${j2.bad} columns off; bar in its row ${sb.inRow}, page ${sb.wide} px wide`)
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.waitForTimeout(400)
    const q3 = await read()
    qOut[q3.m.w] = q3.m.runs
    // 10 s of play: draws
    await page.evaluate(() => { window.__d0 = window.__pacerQuality.draws.length; window.__pacerProxy.sync().play() })
    await page.waitForTimeout(10000)
    const dPlay = await page.evaluate(() => { window.__pacerProxy.sync().pause(); return window.__pacerQuality.draws.length - window.__d0 })
    console.log(`quality play:  ${dPlay} draws over 10 s of play`)
  }
  if (seekOut) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(seekOut, JSON.stringify({ lo: q?.m.lo, hi: q?.m.hi, runs: qOut }))
  }

  // 6. compare: the bar spans lap A's window; a seek inside it moves both panes
  const laps = want?.laps ?? []
  const rows = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr) => ({ n: parseInt(tr.querySelector('td').textContent, 10), valid: !tr.classList.contains('invalid') })))
  const ok = rows.filter((r) => r.valid)
  if (ok.length >= 2) {
    const a = ok[Math.floor(ok.length / 3)].n, b = ok.at(-2).n
    const ri = (n) => rows.findIndex((r) => r.n === n)
    await (await page.$$('section.laps tbody tr'))[ri(a)].$('td:nth-child(2)').then((e) => e.click())
    await page.waitForTimeout(300)
    await (await page.$$('section.laps tbody tr'))[ri(b)].$('button.vs').then((e) => e.click())
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 15000 })
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await page.waitForTimeout(800)
    const L = laps.find((l) => l.n === a)
    const c0 = await st()
    const bc = await (await page.$(BAR)).boundingBox()
    await page.evaluate(() => { if (window.__pacerCompare.settle) window.__pacerCompare.settle.doneAt = 0 })
    await page.mouse.click(bc.x + bc.width * 0.6, bc.y + bc.height / 2)
    const settled = await page.waitForFunction(() => window.__pacerCompare.settle?.doneAt > 0 && document.querySelectorAll('video')[1]?.paused, null, { timeout: 8000 }).then(() => true).catch(() => false)
    await page.waitForTimeout(800)
    const c = await page.evaluate(() => {
      const d = window.__pacerCompare, S = window.__pacerProxy.sync()
      return { aT: S.currentT, tA: d.settle?.tA, target: d.settle?.target, bT: d.bT(), f: d.frameS, ms: d.settle ? d.settle.doneAt - d.settle.at : NaN }
    })
    const span = L ? `lo − lap A start ${(c0.lo - Math.floor(L.start_media_t)).toFixed(0)} s, hi − lap A end ${(c0.hi - Math.ceil(L.end_media_t)).toFixed(0)} s (aria, whole seconds)` : `${(c0.hi - c0.lo).toFixed(0)} s wide`
    const inA = L ? c.aT >= L.start_media_t - 1e-3 && c.aT <= L.end_media_t : true
    console.log(`seek compare:  the bar spans lap A: ${span}; a press at 60 %: pane A ${inA ? 'inside' : 'OUTSIDE'} lap A, ` +
      `${settled ? `pane B settled in ${c.ms.toFixed(0)} ms, B − its target ${((c.bT - c.target) * 1000).toFixed(1)} ms, A − settle's A ${((c.aT - c.tA) * 1000).toFixed(1)} ms (frame ${(c.f * 1000).toFixed(1)}): ${Math.abs(c.bT - c.target) <= c.f && Math.abs(c.aT - c.tA) <= c.f ? 'ok' : 'OFF'}` : 'pane B DID NOT SETTLE'}`)
    await page.keyboard.press('c')
  }
}

/** WEB-87 (--ruler): the WEB-85 lap ruler on the files dropped. Present after the laps, drop → its
 *  first draw; the canvas's ink against the plan it drew (R.last) and that plan's tick xs against
 *  the laps' own (xFor) at the bar's actual width, at 1400 and 360 px; the ruler, seek bar and
 *  quality bar aligned; the hover on the upper half; clicks on the ruler (press → first frame, the
 *  lap selection unchanged); the bracket against the lap holding each presented frame while play
 *  crosses three lap boundaries (at the first width that brackets); compare clears it; 20 s of play
 *  with the quality bar and Stats open (redraws and why, long tasks, dropped frames, rAF times).
 *  Counts, px, ms and equal / not equal only. */
async function rulerStep(page) {
  const BAR = '.slot-video .player > .player-row .seek'
  const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
  await pauseAll(page)
  await page.waitForFunction(() => window.__pacerRuler?.last && window.__pacerQuality?.runs, null, { timeout: 15000 }).catch(() => {})
  const fr = await page.evaluate(() => window.__rFirst ?? null)
  // the canvas against the plan it drew, and the plan's xs against the laps at the bar's width
  const read = () => page.evaluate((sel) => {
    const R = window.__pacerRuler, X = window.__pacerRulerX, cv = R.cv, m = R.last, g = cv.getContext('2d'), W = cv.width, H = cv.height, dpr = W / (m.span + 2)
    const d = g.getImageData(0, 0, W, H).data, ink = []
    for (let c = 0; c < m.span + 2; c++) {
      let on = false
      for (let x = Math.floor(c * dpr); x < Math.floor((c + 1) * dpr) && !on; x++) for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 0) { on = true; break }
      ink.push(on)
    }
    const bar = document.querySelector(sel), br = bar.getBoundingClientRect(), cr = cv.getBoundingClientRect(), q = bar.querySelector('canvas.qbar')?.getBoundingClientRect()
    const ticks = [...new Set(R.laps.flatMap((l) => [l[0], l[1]]))].sort((a, b) => a - b)
    const xs = [...new Set(ticks.map((v) => X(m.lo, m.hi, m.span, v)))].sort((a, b) => a - b)
    const S = window.__pacerProxy.sync(), T = S.table, end = Math.round(1000 * Math.max(...[...T.starts].map((a, k) => a + T.durations[k])))
    const clock = bar.parentElement.querySelector('.player-clock')?.getBoundingClientRect()
    return { m, ink, plateW: R.plateW, hidden: cv.hidden, laps: R.laps.length, xsEq: JSON.stringify(xs) === JSON.stringify(R.xs), nXs: xs.length,
      travel: bar.clientWidth, endMs: end, dl: cr.left + 1 - br.left, dw: cr.width - 2 - br.width, ql: q ? q.left - br.left : NaN, qw: q ? q.width - br.width : NaN,
      clockGap: clock ? clock.left - br.right : NaN, vw: innerWidth, pageW: document.documentElement.scrollWidth, rest: R.rest(), draws: R.draws.length }
  }, BAR)
  const judge = (st) => {
    const lines = [...st.m.plan.minor, ...st.m.plan.major, ...(st.m.plan.current ?? [])].map((x) => x + 1)
    const plates = st.m.marks.map(([x]) => [x + 1 - st.plateW / 2 - 1, x + 1 + st.plateW / 2 + 1])
    const missing = lines.filter((c) => ![c - 1, c, c + 1].some((k) => st.ink[k])).length
    const off = st.ink.filter((on, c) => on && !lines.some((l) => Math.abs(l - c) <= 1) && !plates.some(([a, b]) => c >= a && c <= b)).length
    const clipped = st.m.marks.filter(([x]) => x + 1 - st.plateW / 2 < 0 || x + 1 + st.plateW / 2 > st.m.span + 2).length
    const gaps = []
    const drawn = [...st.m.plan.minor, ...st.m.plan.major].sort((a, b) => a - b)
    for (let i = 1; i < drawn.length; i++) gaps.push(drawn[i] - drawn[i - 1])
    return `${st.m.span} px bar (travel ${st.travel}, range ${st.m.lo}…${st.m.hi} ms vs the chapters' end ${st.endMs}): ${st.laps} laps, ${st.nXs} boundaries, xs equal to the laps' ${st.xsEq}; ` +
      `step ${st.m.plan.step}, ${st.m.plan.minor.length} minor + ${st.m.plan.major.length} major ticks (min gap ${gaps.length ? Math.min(...gaps) : '-'} px), bracketable ${st.m.plan.bracketable}, bracket ${st.m.plan.current ? 'drawn' : 'none'}, ★ ${st.m.marks.length} (clipped ${clipped}); ` +
      `canvas: ${missing} model lines without ink, ${off} ink columns off the model; Δleft ruler ${st.dl.toFixed(2)} / quality ${st.ql.toFixed(2)} px, Δwidth ruler ${st.dw.toFixed(2)} / quality ${st.qw.toFixed(2)} px; ` +
      `bar → clock gap ${st.clockGap.toFixed(1)} px; page ${st.pageW} of ${st.vw} px`
  }
  let st = await read()
  console.log(`ruler:         present ${!st.hidden}; drop → first draw ${fr ? `${fr.draw.toFixed(0)} ms (first lap ${fr.firstLap.toFixed(0)} ms)` : 'not timed'}; ${judge(st)}`)
  // the tick under the head: a seek to a lap's start puts the head's centre on its tick (page px)
  const mid = await page.evaluate(() => window.__pacerRuler.laps[window.__pacerRuler.laps.length >> 1])
  await page.evaluate((t) => window.__pacerProxy.sync().seek(t), mid[0] / 1000 + 0.01)
  await landed(); await page.waitForTimeout(150)
  const headTick = await page.evaluate(([sel, v]) => {
    const R = window.__pacerRuler, m = R.last, bar = document.querySelector(sel), head = bar.querySelector('.seek-head').getBoundingClientRect()
    return head.left + head.width / 2 - (R.cv.getBoundingClientRect().left + 1 + window.__pacerRulerX(m.lo, m.hi, m.span, v) + 0.5)
  }, [BAR, mid[0]])
  console.log(`ruler head:    head centre − its lap's start tick ${headTick.toFixed(2)} px`)
  // hover on the upper half over a lap's middle, then leave
  const box = await (await page.$(BAR)).boundingBox()
  const hx = await page.evaluate((l) => { const m = window.__pacerRuler.last, X = window.__pacerRulerX; return (X(m.lo, m.hi, m.span, l[0]) + X(m.lo, m.hi, m.span, l[1])) / 2 }, mid)
  await page.mouse.move(box.x + hx, box.y + box.height * 0.25)
  const shown = await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 5000 }).then(() => true).catch(() => false)
  const tip = await page.evaluate(() => { const e = document.querySelector('.qbar-tip'), r = e.getBoundingClientRect(); return { n: e.textContent.length, lap: /^Lap \d+ · \d+:\d\d\.\d{3}/.test(e.textContent), rest: e.textContent.includes('\nSeek — click or drag'), inV: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight } })
  await page.mouse.move(box.x + box.width / 2, box.y - 200)
  await page.waitForTimeout(150)
  const gone = await page.$eval('.qbar-tip', (e) => e.hidden)
  console.log(`ruler hover:   ${shown ? `${tip.n} chars, a lap line ${tip.lap}, over the resting tooltip ${tip.rest}, inside the viewport ${tip.inV}` : 'NOT SHOWN'}; hidden on leave ${gone}`)
  // clicks on the ruler (the canvas band above the track): seek, the selected lap unchanged
  await page.evaluate(() => {
    window.__pd = 0; window.__sf = 0
    document.addEventListener('pointerdown', (e) => { window.__pd = e.timeStamp }, true)
    const S = window.__pacerProxy.sync()
    if (!S.__rw) { S.__rw = true; const o = S.onSeekFrame; S.onSeekFrame = (ms) => { window.__sf = performance.now(); o?.(ms) } }
  })
  const sel0 = await page.evaluate(() => document.querySelector('section.laps tr.sel td')?.textContent ?? null)
  const cms = []
  let selMoved = 0, cOff = 0
  for (let k = 0; k < 12; k++) {
    const f = ((k * 0.618034) % 0.9) + 0.05
    await page.evaluate(() => { window.__sf = 0 })
    await page.mouse.click(box.x + box.width * f, box.y + box.height * 0.25)
    await landed()
    await page.waitForFunction(() => window.__sf > 0, null, { timeout: 5000 }).catch(() => {})
    const r = await page.evaluate(() => ({ ms: window.__sf - window.__pd, t: window.__pacerProxy.sync().currentT, sel: document.querySelector('section.laps tr.sel td')?.textContent ?? null, hi: window.__pacerRuler.last.hi }))
    cms.push(r.ms)
    if (r.sel !== sel0) selMoved++
    cOff = Math.max(cOff, Math.abs(r.t - f * r.hi / 1000))
    await page.waitForTimeout(150)
  }
  console.log(`ruler clicks:  ${cms.length}: press → first frame median ${med(cms).toFixed(0)} / p95 ${pct(cms, 0.95).toFixed(0)} / max ${Math.max(...cms).toFixed(0)} ms; max |landed − pointer's time| ${(cOff * 1000).toFixed(0)} ms; lap selection changed by ${selMoved}`)
  // the bracket: at the first width that brackets (a typical lap ≥ the 14 px head + 18 px)
  let bw = null
  for (const w of [1400, 2560, 3840, 5120, 7680]) {
    await page.setViewportSize({ width: w, height: 900 })
    await page.waitForTimeout(400)
    const b = await page.evaluate(() => ({ br: window.__pacerRuler.last.plan.bracketable, span: window.__pacerRuler.last.span }))
    console.log(`ruler width:   viewport ${w} px → bar ${b.span} px, bracketable ${b.br}`)
    if (b.br) { bw = w; break }
  }
  // the layout caps the bar (at 569 px here): when no viewport brackets, an inline style widens the bar
  // itself to 3,200 px, so the bracket's logic still runs on the real laps (not a user's view)
  let forced = false
  if (!bw) {
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.evaluate((sel) => { const e = document.querySelector(sel); e.style.flex = '0 0 3200px'; e.style.minWidth = '3200px' }, BAR)
    await page.waitForTimeout(500)
    const b = await page.evaluate(() => ({ br: window.__pacerRuler.last.plan.bracketable, span: window.__pacerRuler.last.span }))
    console.log(`ruler forced:  the bar styled 3,200 px wide → ruler ${b.span} px, bracketable ${b.br}`)
    if (b.br) { bw = 'forced 3,200 px bar at 1400'; forced = true }
  }
  if (bw) {
    console.log(`ruler wide:    ${judge(await read())}`)
    // three lap boundaries in the middle, each played across from 2.5 s before for 5 s
    // three boundaries where one valid lap ends as the next starts, from the middle on
    const bounds = await page.evaluate(() => { const L = window.__pacerRuler.laps, b = []; for (let k = L.length >> 1; k + 1 < L.length && b.length < 3; k++) if (L[k][1] === L[k + 1][0]) b.push(L[k + 1][0]); return b })
    const tot = { n: 0, bad: 0, edge: 0, gap: 0, short: 0, vxOff: 0, crossed: 0 }
    for (const b of bounds) {
      await page.evaluate((t) => window.__pacerProxy.sync().seek(t), b / 1000 - 2.5)
      await landed(); await page.waitForTimeout(200)
      await page.evaluate(() => {
        const S = window.__pacerProxy.sync(), R = window.__pacerRuler, X = window.__pacerRulerX
        window.__bk = { n: 0, bad: 0, edge: 0, gap: 0, short: 0, vxOff: 0, laps: new Set(), dbg: [] }
        window.__bkOff = S.onFrame((_i, t) => {
          const m = R.last, ms = Math.round(t * 1000), L = R.laps, x = (v) => X(m.lo, m.hi, m.span, v)
          const want = L.findIndex((l) => l[0] <= ms && ms < l[1])
          const cur = m.plan.current, got = cur ? L.findIndex((l) => x(l[0]) === cur[0] && x(l[1]) === cur[1]) : -2
          const B = window.__bk
          B.n++
          if (R.vx !== x(ms)) B.vxOff++
          if (want < 0) { B.gap++; return }
          B.laps.add(want)
          if (got === want) return
          if (R.vx === x(L[want][0]) && (got === want - 1 || got === -1)) B.edge++
          else if (x(L[want][1]) - x(L[want][0]) < 14 + 18) B.short++
          else { B.bad++; if (B.dbg.length < 8) B.dbg.push({ want, got, vx: R.vx, a: x(L[want][0]), b: x(L[want][1]), cur }) }
        })
        S.play()
      })
      await page.waitForTimeout(5000)
      const r = await page.evaluate(() => { const S = window.__pacerProxy.sync(); S.pause(); window.__bkOff(); const B = window.__bk; return { ...B, laps: B.laps.size } })
      for (const k of ['n', 'bad', 'edge', 'gap', 'short', 'vxOff']) tot[k] += r[k]
      if (process.env.JOURNEY_RULER_DEBUG && r.dbg.length) console.log(`  bracket off: ${JSON.stringify(r.dbg)}`)
      if (r.laps >= 2) tot.crossed++
    }
    console.log(`ruler bracket: viewport ${bw} px, ${tot.crossed} of ${bounds.length} boundaries crossed in play, ${tot.n} frames sampled: bracket ≠ the frame's lap ${tot.bad} (besides ${tot.edge} on the lap's start pixel, documented, and ${tot.short} in a lap too short to bracket), ${tot.gap} frames outside any valid lap, ruler's playhead pixel ≠ the frame's ${tot.vxOff}`)
  } else console.log('ruler bracket: NOT bracketable at any width tried')
  if (forced) await page.evaluate((sel) => { const e = document.querySelector(sel); e.style.flex = ''; e.style.minWidth = '' }, BAR)
  // 360 px
  await page.setViewportSize({ width: 360, height: 740 })
  await page.waitForTimeout(500)
  st = await read()
  const lab = await page.evaluate((sel) => {
    const row = document.querySelector(sel).parentElement, kids = [...row.children].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect())
    let ov = 0
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i], b = kids[j]; if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) ov++ }
    return { n: kids.length, ov }
  }, BAR)
  const star = await page.evaluate(() => { const R = window.__pacerRuler, m = R.last, X = window.__pacerRulerX, L = R.laps.find((l) => l[2]); return L ? { x: Math.floor((X(m.lo, m.hi, m.span, L[0]) + X(m.lo, m.hi, m.span, L[1])) / 2), vx: m.vx } : null })
  console.log(`ruler 360:     ${judge(st)}; the player row's ${lab.n} items overlapping in ${lab.ov} pairs; the ★'s lap ${star ? `${Math.abs(star.x - star.vx)} px from the head's centre (hidden under the head when ≤ ${7 + 7 + 1} px)` : 'none'}`)
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.waitForTimeout(500)
  // 20 s of play with the ruler, the quality bar and Stats open: redraws (and what changed), long tasks
  await page.evaluate(() => { const d = document.querySelector('details.stats'); if (d && !d.open) d.querySelector('summary').click() })
  await page.waitForTimeout(800)
  await page.evaluate((t) => window.__pacerProxy.sync().seek(t), mid[0] / 1000 - 10)
  await landed(); await page.waitForTimeout(300)
  await page.evaluate(() => {
    const R = window.__pacerRuler, S = window.__pacerProxy.sync(), v = document.querySelector('video')
    window.__rd = { n: 0, bracket: 0, star: 0, other: 0 }
    let prev = R.last
    const draw = R.draw.bind(R)
    R.draw = (p, marks) => {
      const B = window.__rd
      B.n++
      const br = JSON.stringify(p.current) !== JSON.stringify(prev?.plan.current), sm = JSON.stringify(marks) !== JSON.stringify(prev?.marks)
      if (br) B.bracket++
      if (sm) B.star++
      if (!br && !sm) B.other++
      draw(p, marks); prev = R.last
    }
    window.__lt2 = []; window.__rf2 = []; window.__run2 = true
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (window.__run2) window.__lt2.push(e.duration) }).observe({ type: 'longtask' })
    let last = performance.now()
    const tick = (now) => { window.__rf2.push(now - last); last = now; if (window.__run2) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    window.__q2 = v.getVideoPlaybackQuality(); window.__qd2 = window.__pacerQuality?.draws.length ?? 0; window.__t2 = S.currentT
    S.play()
  })
  await page.waitForTimeout(20000)
  const pl = await page.evaluate(() => {
    window.__run2 = false
    const S = window.__pacerProxy.sync(), v = document.querySelector('video'), q = v.getVideoPlaybackQuality()
    S.pause()
    return { rd: window.__rd, lt: window.__lt2, rf: window.__rf2.slice(2), dropped: q.droppedVideoFrames - window.__q2.droppedVideoFrames, total: q.totalVideoFrames - window.__q2.totalVideoFrames,
      qd: (window.__pacerQuality?.draws.length ?? 0) - window.__qd2, adv: S.currentT - window.__t2, stats: !!document.querySelector('details.stats[open]') }
  })
  console.log(`ruler play 20 s (Stats open ${pl.stats}, video +${pl.adv.toFixed(1)} s): ruler redraws ${pl.rd.n} (bracket changed ${pl.rd.bracket}, ★ changed ${pl.rd.star}, neither ${pl.rd.other}); quality-bar draws ${pl.qd}; ` +
    `${pl.dropped} of ${pl.total} frames dropped; rAF p50 ${pct(pl.rf, 0.5).toFixed(1)} / p95 ${pct(pl.rf, 0.95).toFixed(1)} / max ${Math.max(...pl.rf).toFixed(1)} ms; long tasks ${pl.lt.length}${pl.lt.length ? ` (max ${Math.max(...pl.lt).toFixed(0)} ms)` : ''}`)
  // compare: the ruler cleared, the span note in the resting tooltip
  const rows = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr) => ({ valid: !tr.classList.contains('invalid') })))
  const ok = rows.map((r, i) => (r.valid ? i : -1)).filter((i) => i >= 0)
  if (ok.length >= 2) {
    await (await page.$$('section.laps tbody tr'))[ok[ok.length >> 1]].$('td:nth-child(2)').then((e) => e.click())
    await page.waitForTimeout(300)
    await (await page.$$('section.laps tbody tr'))[ok.at(-1)].$('button.vs').then((e) => e.click())
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 15000 }).catch(() => {})
    await page.evaluate(() => window.__pacerProxy.sync().pause())
    await page.waitForTimeout(500)
    const c = await page.evaluate(() => { const R = window.__pacerRuler; return { hidden: R.cv.hidden, laps: R.laps.length, note: R.rest().includes('this bar spans the compared lap'), ticks: / · the ticks mark /.test(R.rest()) } })
    const b2 = await (await page.$(BAR)).boundingBox()
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height * 0.25)
    const tipC = await page.waitForFunction(() => !document.querySelector('.qbar-tip').hidden, null, { timeout: 3000 }).then(() => page.$eval('.qbar-tip', (e) => ({ lap: /^Lap \d+/.test(e.textContent), note: e.textContent.includes('this bar spans the compared lap') }))).catch(() => null)
    await page.mouse.move(b2.x + b2.width / 2, b2.y - 200)
    await page.keyboard.press('c')
    await page.waitForTimeout(500)
    const back = await page.evaluate(() => ({ hidden: window.__pacerRuler.cv.hidden, laps: window.__pacerRuler.laps.length }))
    console.log(`ruler compare: cleared ${c.hidden && c.laps === 0} (laps ${c.laps}), span note in the tooltip ${c.note}, tick sentence ${c.ticks}; hover ${tipC ? `a lap line ${tipC.lap}, the note ${tipC.note}` : 'NOT SHOWN'}; after C: drawn again ${!back.hidden} (${back.laps} laps)`)
  }
}

/** WEB-87 (--ruler): ⌥⇧→ ×30 then ⌥⇧← ×30, paused, at three places (mid chapter 1, across the
 *  1→2 join, near the end of the last chapter): each press against the presented frames' media
 *  time (rVFC on the picture, chained by the chapter shown): Δ against one frame of 1001/60000 s,
 *  doubles and misses, press → its frame, frames presented per press and the chapters they show;
 *  then steps during play. Counts, ms and equal / not equal only. */
async function frameStepStep(page) {
  const BAR = '.slot-video .player > .player-row .seek'
  const landed = () => page.waitForFunction(() => { const S = window.__pacerProxy.sync(); return !S.firstFrameAim && !S.seekBusy && !S.loading }, null, { timeout: 15000 })
  await pauseAll(page)
  const FR = 1001 / 60000
  await page.evaluate(() => {
    const S = window.__pacerProxy.sync()
    window.__pf = []; window.__kd = 0
    document.addEventListener('keydown', (e) => { if (e.altKey && e.shiftKey) window.__kd = e.timeStamp }, true)
    const arm = (v) => v.requestVideoFrameCallback((now, m) => {
      if (v.getClientRects().length && !S.loading) window.__pf.push([performance.now(), m.mediaTime + (S.alt?.startLocal ?? 0) + S.table.starts[S.chapter], S.chapter])
      arm(v)
    })
    for (const v of document.querySelectorAll('.slot-video video')) arm(v)
  })
  const starts = await page.evaluate(() => { const T = window.__pacerProxy.sync().table; return { s: [...T.starts], d: [...T.durations] } })
  const n = starts.s.length, end = starts.s[n - 1] + starts.d[n - 1]
  const places = [['mid chapter 1', starts.s[0] + starts.d[0] / 2], ['across the 1→2 join', starts.s[1] - 15 * FR], [`near the end of chapter ${n}`, end - 1.5]]
  const all = { err: 0, bad: 0, ms: [], extra: 0, flick: 0, n: 0, sent: 0 }
  for (const [tag, t0] of places) {
    await page.evaluate((t) => window.__pacerProxy.sync().seek(t), t0)
    await landed(); await page.waitForTimeout(300)
    await page.focus(BAR)
    const r = { err: 0, bad: 0, ms: [], extra: 0, flick: 0, chs: new Set(), noFrame: 0 }
    for (const [key, dir] of [['Alt+Shift+ArrowRight', 1], ['Alt+Shift+ArrowLeft', -1]]) {
      for (let k = 0; k < 30; k++) {
        const before = await page.evaluate(() => window.__pf.at(-1))
        await page.keyboard.press(key)
        await landed()
        const got = await page.waitForFunction(() => window.__pf.some((f) => f[0] > window.__kd), null, { timeout: 3000 }).then(() => true).catch(() => false)
        await page.waitForTimeout(120)
        const a = await page.evaluate(() => ({ kd: window.__kd, fs: window.__pf.filter((f) => f[0] > window.__kd) }))
        if (!got || !a.fs.length) { r.noFrame++; r.bad++; continue }
        const last = a.fs.at(-1), d = last[1] - before[1]
        r.err = Math.max(r.err, Math.abs(d - dir * FR))
        if (Math.round(d / FR) !== dir) r.bad++
        r.ms.push(a.fs[0][0] - a.kd)
        if (a.fs.length > 1) r.extra++
        if (a.fs.some((f) => f[2] !== before[2] && f[2] !== last[2])) r.flick++
        for (const f of a.fs) r.chs.add(f[2])
        all.n++
      }
    }
    console.log(`frame step:    ${tag}: 60 presses (30 → then 30 ←): max |Δ − one frame| ${(r.err * 1000).toFixed(3)} ms; double or missed steps ${r.bad}${r.noFrame ? ` (${r.noFrame} with no new frame)` : ''}; ` +
      `press → frame median ${med(r.ms).toFixed(0)} / max ${Math.max(...r.ms).toFixed(0)} ms; presses showing > 1 frame ${r.extra}; a third chapter shown ${r.flick}; chapters shown ${[...r.chs].map((c) => c + 1).join('+')}`)
    all.err = Math.max(all.err, r.err); all.bad += r.bad; all.ms.push(...r.ms); all.extra += r.extra; all.flick += r.flick
  }
  console.log(`frame steps:   ${all.n} measured: max error ${(all.err * 1000).toFixed(3)} ms, double/missed ${all.bad}, press → frame median ${med(all.ms).toFixed(0)} / max ${Math.max(...all.ms).toFixed(0)} ms, > 1 frame ${all.extra}, flicker ${all.flick}`)
  // during play: steps sent, no error, play goes on, the state sane afterwards
  const e0 = globalThis.__journeyErrors ?? 0
  await page.evaluate((t) => window.__pacerProxy.sync().seek(t), starts.s[0] + starts.d[0] / 3)
  await landed()
  await page.evaluate(() => window.__pacerProxy.sync().play())
  await page.waitForTimeout(1000)
  await page.focus(BAR)
  for (let k = 0; k < 10; k++) {
    await page.keyboard.press(k % 2 ? 'Alt+Shift+ArrowLeft' : 'Alt+Shift+ArrowRight')
    await page.waitForTimeout(250)
  }
  const p0 = await page.evaluate(() => { const S = window.__pacerProxy.sync(); return { t: S.currentT, playing: S.playing, want: S.playWanted } })
  await page.waitForTimeout(1500)
  const p1 = await page.evaluate(() => { const S = window.__pacerProxy.sync(); const r = { t: S.currentT, playing: S.playing, busy: S.seekBusy, loading: S.loading }; S.pause(); return r })
  await page.waitForTimeout(300)
  await landed()
  const b0 = await page.evaluate(() => window.__pf.at(-1))
  await page.focus(BAR)
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await landed(); await page.waitForTimeout(300)
  const b1 = await page.evaluate(() => window.__pf.at(-1))
  console.log(`frame in play: 10 presses during play: page errors ${(globalThis.__journeyErrors ?? 0) - e0}; still playing ${p0.playing && p1.playing}, video +${(p1.t - p0.t).toFixed(2)} s in 1.5 s; seek busy ${p1.busy}, loading ${p1.loading}; ` +
    `a paused step afterwards: Δ − one frame ${((b1[1] - b0[1] - FR) * 1000).toFixed(3)} ms`)
}

/** WEB-69 (--stats): the Session, Pace, Stints, Moments and Ideal lap tabs on real data. */
async function statsStep(page, extra) {
  const tilesW = extra?.tiles?.sessions?.real ?? null
  const moreW = extra?.statsMore?.sessions?.real ?? null
  const chartsW = extra?.charts?.sessions?.real ?? null
  const errs = []
  const onCon = (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)) }
  const onErr = (e) => errs.push(`pageerror ${e.message.slice(0, 120)}`)
  page.on('console', onCon); page.on('pageerror', onErr)
  await pauseAll(page)
  await page.waitForSelector('details.stats', { timeout: 15000 })
  // Each chart draw, timed in the page: StatsCharts' tally creates its entry on the first draw
  // (`??=` hands back the plain object) and bumps `n` on every later one.
  await page.evaluate(() => {
    window.__drawAt = {}
    const at = (k) => (window.__drawAt[k] ??= []).push(performance.now())
    const wrap = (k, v) => new Proxy(v, { set(s, f, x) { s[f] = x; if (f === 'n') at(k); return true } })
    const raw = window.__pacerStatsCharts ?? {}
    for (const k of Object.keys(raw)) raw[k] = wrap(k, raw[k])
    window.__pacerStatsCharts = new Proxy(raw, { set(o, k, v) { o[k] = wrap(k, v); at(k); return true } })
  })
  if (!(await page.evaluate(() => document.querySelector('details.stats').open))) await page.click('details.stats > summary')
  await page.waitForSelector('#stats-tab-session', { timeout: 10000 }).catch(() => {})
  const tabs = await page.$$eval('.stats-tabs [role=tab]', (b) => b.map((x) => x.id.replace('stats-tab-', '')))
  console.log(`stats tabs:    ${tabs.length}: ${tabs.join(' ')}`)
  const openTab = async (id) => {
    const t0 = await page.evaluate((id) => { window.__drawAt = {}; const t = performance.now(); document.getElementById(`stats-tab-${id}`)?.click(); return t }, id)
    await page.waitForTimeout(1200)
    return page.evaluate(([id, t0]) => {
      const panel = document.getElementById(`stats-panel-${id}`)
      const cvs = [...(panel?.querySelectorAll('canvas') ?? [])].map((c) => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        let n = 0
        for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++
        return { label: (c.getAttribute('aria-label') ?? '').length, w: c.width, h: c.height, ink: n / Math.max(1, c.width * c.height) }
      })
      const first = Object.entries(window.__drawAt).filter(([k]) => !k.endsWith('-build')).map(([k, v]) => `${k} ${(v[0] - t0).toFixed(0)}`)
      return { ok: !!panel, cvs, first, heads: [...(panel?.querySelectorAll('h3.stats-h') ?? [])].map((h) => h.textContent.replace(/\d/g, '#')),
        groups: [...(panel?.querySelectorAll('table.stats-tilegroup') ?? [])].map((t) => t.tBodies[0].rows.length),
        caps: panel?.querySelectorAll('.stats-charts .stats-cap').length ?? 0 }
    }, [id, t0])
  }
  const fmtC = (r) => r.cvs.map((c) => `${c.w}x${c.h} ${(100 * c.ink).toFixed(1)} % inked, label ${c.label ? 'yes' : 'NO'}`).join('; ')
  if (tabs.includes('session')) {
    const a = await openTab('session')
    const want = tilesW ? [tilesW.session?.tiles?.length, tilesW.speed?.tiles?.length, tilesW.driving?.tiles?.length].join('/') : '?'
    console.log(`session tab:   tiles ${a.groups.join('/')} (desktop ${want}); headings ${a.heads.join(' | ')}; ${a.cvs.length} canvases: ${fmtC(a)}; chart keys/notes ${a.caps}`)
    console.log(`session draw:  first open (charts chunk fetched): ${a.first.join(', ') || 'NO DRAW'} ms from the click`)
    if (tabs.includes('pace')) await openTab('pace')
    const b = await openTab('session')
    console.log(`session draw:  reopened: ${b.first.join(', ') || 'NO DRAW'} ms from the click`)
  } else console.log('session tab:   ABSENT')
  if (tabs.includes('pace')) {
    const p = await openTab('pace')
    console.log(`pace tab:      ${p.cvs.length} sparkline canvas: ${fmtC(p)}; drawn ${p.first.join(', ') || 'NO DRAW (or no change)'} ms; desktop spark ${chartsW?.spark ? `${chartsW.spark.laps.length} laps` : 'hidden'}`)
  } else console.log('pace tab:      ABSENT')
  if (tabs.includes('stints')) {
    await openTab('stints')
    const n = await page.$$eval('table.stats-stints tbody tr', (r) => r.length)
    console.log(`stints tab:    ${n} rows (desktop ${moreW?.stints?.rows.length ?? 'hidden'})`)
  } else console.log(`stints tab:    ABSENT (desktop ${moreW?.stints?.rows.length ?? 'hidden'})`)
  const timedClick = (sel, i) => page.evaluate(([sel, i]) => new Promise((res) => {
    const v = document.querySelector('.slot-video video') ?? document.querySelector('video')
    const c0 = v.currentTime, m0 = window.__pacerMarkerIdx?.()
    const t0 = performance.now()
    let done = false
    const end = (ms) => { if (!done) { done = true; res({ ms, moved: v.currentTime !== c0, m0 }) } }
    v.requestVideoFrameCallback(() => end(performance.now() - t0))
    document.querySelectorAll(sel)[i].querySelector('button.stats-go').click()
    setTimeout(() => end(NaN), 3000)
  }), [sel, i])
  if (tabs.includes('moments')) {
    await openTab('moments')
    const rows = await page.$$eval('table.stats-moments tbody tr', (trs) => trs.map((tr) => {
      const b = tr.querySelector('button.stats-go')
      return { off: !b || b.disabled, lap: Number(b?.getAttribute('aria-label')?.match(/select lap (\d+)/)?.[1] ?? NaN), corner: /show C\d/.test(b?.getAttribute('aria-label') ?? '') }
    }))
    const out = []
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].off) { out.push(`row ${i + 1} disabled`); continue }
      // Start from another lap, so the row's click has to move the selection and the video.
      const sel = await page.evaluate(() => parseInt(document.querySelector('section.laps tr.sel td')?.textContent ?? '', 10))
      if (sel === rows[i].lap) {
        const other = await page.$$eval('section.laps tbody tr', (trs, n) => trs.findIndex((tr) => !tr.classList.contains('invalid') && parseInt(tr.querySelector('td')?.textContent ?? '', 10) !== n), rows[i].lap)
        await (await page.$$('section.laps tbody tr'))[other].click()
        await page.waitForTimeout(400)
      }
      await pauseAll(page)
      await page.waitForTimeout(300)
      const r = await timedClick('table.stats-moments tbody tr', i)
      await page.waitForTimeout(300)
      const st = await page.evaluate(() => ({ sel: parseInt(document.querySelector('section.laps tr.sel td')?.textContent ?? '', 10), m: window.__pacerMarkerIdx?.() }))
      out.push(`row ${i + 1}${rows[i].corner ? ' (corner)' : ''}: lap ${st.sel === rows[i].lap ? 'the row\'s' : 'NOT THE ROW\'S'} selected, first frame ${r.ms.toFixed(0)} ms, video moved ${r.moved}, marker moved ${st.m !== r.m0}`)
    }
    console.log(`moments tab:   ${rows.length} rows (desktop ${moreW?.moments?.rows.length ?? 'hidden'}); ${out.join('; ')}`)
  } else console.log(`moments tab:   ABSENT (desktop ${moreW?.moments?.rows.length ?? 'hidden'})`)
  if (tabs.includes('ideal')) {
    await openTab('ideal')
    const n = await page.evaluate(() => ({ tiles: document.querySelectorAll('table.stats-ideal-tiles tbody tr').length,
      rows: document.querySelectorAll('table.stats-ideal tbody tr').length,
      on: [...document.querySelectorAll('table.stats-ideal tbody tr')].map((tr, i) => (tr.querySelector('button.stats-go:not([disabled])') ? i : -1)).filter((i) => i >= 0) }))
    const out = []
    for (const i of n.on.slice(0, 3)) {
      await pauseAll(page)
      await page.waitForTimeout(300)
      const r = await timedClick('table.stats-ideal tbody tr', i)
      await page.waitForTimeout(300)
      const m1 = await page.evaluate(() => window.__pacerMarkerIdx?.())
      out.push(`row ${i + 1}: marker moved ${m1 !== r.m0}, first frame ${r.ms.toFixed(0)} ms`)
    }
    console.log(`ideal tab:     ${n.tiles} tiles (desktop ${moreW?.ideal?.tiles.length ?? 'hidden'}), ${n.rows} rows (desktop ${moreW?.ideal?.rows.length ?? 'hidden'}), ${n.on.length} clickable; ${out.join('; ')}`)
  } else console.log(`ideal tab:     ABSENT (desktop ${moreW?.ideal ? 'shown' : 'hidden'})`)
  // 360 px: no horizontal page scroll on any of these tabs (tables scroll inside their own region)
  await page.setViewportSize({ width: 360, height: 800 })
  await page.waitForTimeout(500)
  const narrow = []
  for (const id of ['session', 'pace', 'stints', 'moments', 'ideal'].filter((t) => tabs.includes(t))) {
    await page.evaluate((id) => document.getElementById(`stats-tab-${id}`)?.click(), id)
    await page.waitForTimeout(500)
    narrow.push(await page.evaluate((id) => {
      const cw = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth
      const over = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > cw + 0.5 && !e.closest('.stats-scroll') && e.offsetParent !== null)
      const cv = [...document.querySelectorAll(`#stats-panel-${id} canvas`)].map((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) k++; return `${Math.round(c.getBoundingClientRect().width)}px ${k ? 'inked' : 'BLANK'}` })
      return `${id} ${sw > cw ? `SCROLLS ${sw - cw}px (${[...new Set(over.map((e) => e.className || e.tagName))].slice(0, 4).join(', ')})` : 'no scroll'}${cv.length ? ` [${cv.join(', ')}]` : ''}`
    }, id))
  }
  console.log(`at 360 px:     ${narrow.join('; ')}`)
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.waitForTimeout(500)
  page.off('console', onCon); page.off('pageerror', onErr)
  console.log(`stats errors:  ${errs.length}${errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''}`)
}

/** WEB-69 (--stress): everything on at once, 20 s of play, then a leak check. */
async function stressStep(page, want) {
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(200); await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6 }
  await pauseAll(page)
  const mode = await page.evaluate(() => [...document.querySelectorAll('.line-ctl option')].find((o) => !o.disabled && o.value === 'grip')?.value
    ?? [...document.querySelectorAll('.line-ctl option')].find((o) => !o.disabled && !['off', 'speed'].includes(o.value))?.value)
  if (mode) await page.selectOption('.line-ctl select', mode)
  for (let n = await page.evaluate(() => document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').filter(Boolean).length ?? 0); n < 4; n++) {
    await page.click('.sector-ctl button:has-text("Add sector")')
    await page.waitForFunction((w) => document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length === w, n + 1, { timeout: 10000 })
  }
  if (!(await page.evaluate(() => document.querySelector('details.stats')?.open))) await page.click('details.stats > summary')
  await page.click('#stats-tab-session')
  if (!(await page.evaluate(() => document.querySelector('details.gmeter')?.open))) await page.click('details.gmeter summary')
  // the lap: one crossing a chapter join if the recording has one, else one in the middle
  const starts = want?.chapter_starts ?? [0]
  const chapterOf = (t) => starts.reduce((c, s, i) => (t >= s ? i : c), 0)
  const there = await rowNs(page), cross = (want?.laps ?? []).find((l) => there.includes(l.n) && chapterOf(l.start_media_t) !== chapterOf(l.end_media_t))
  const valid = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr, i) => (tr.classList.contains('invalid') || tr.classList.contains('fastest') ? -1 : i)).filter((i) => i >= 0))
  // 20 s of play with everything on, pane A's frames and drops summed over a source change
  // (a chapter roll resets getVideoPlaybackQuality), polled every 250 ms
  const play20 = async (rowI, lead, what) => {
    await (await page.$$('section.laps tbody tr'))[rowI].click()
    await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
    await pauseAll(page)
    await page.locator('section.laps table').focus()
    if (!(await page.$('.vs-chip'))) await page.keyboard.press('c')
    await page.waitForFunction(() => document.querySelectorAll('.slot-video video').length >= 2, null, { timeout: 5000 }).catch(() => {})
    await page.waitForTimeout(800)
    const on = await page.evaluate(() => ({ mode: document.querySelector('.line-ctl select')?.value, lines: document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0,
      chip: !!document.querySelector('.vs-chip'), stats: !!document.querySelector('details.stats[open]'), tab: document.querySelector('.stats-tab[aria-selected=true]')?.id,
      g: !!document.querySelector('details.gmeter[open]'), panes: document.querySelectorAll('.slot-video video').length,
      charts: document.querySelectorAll('#stats-panel-session canvas').length }))
    console.log(`stress on:     ${what}: line ${on.mode}, ${on.lines} sector lines, reference ${on.chip}, Stats open ${on.stats} (${on.tab}, ${on.charts} charts), g-meter open ${on.g}, ${on.panes} panes`)
    await page.keyboard.press('Space')
    // Space toggles from the sync's own state, which the element-level pause above bypassed
    await page.waitForTimeout(300)
    if (await page.evaluate(() => document.querySelector('.slot-video video')?.paused)) await page.keyboard.press('Space')
    await page.waitForTimeout(300)
    // run up to `lead` s unmeasured (a seek is not scripted), then measure 20 s
    if (lead) await page.waitForTimeout(lead * 1000)
    await page.evaluate(() => {
      window.__ft = []; window.__lt2 = []; window.__run = true
      const acc = (window.__acc = [])
      const poll = () => {
        ;[...document.querySelectorAll('.slot-video video')].forEach((v, i) => {
          const k = v.getVideoPlaybackQuality(), a = (acc[i] ??= { n: 0, d: 0, ln: k.totalVideoFrames, ld: k.droppedVideoFrames, src: v.currentSrc, rolls: 0, t0: v.currentTime, adv: 0, lt: v.currentTime })
          if (v.currentSrc !== a.src || k.totalVideoFrames < a.ln) { a.rolls++; a.src = v.currentSrc; a.ln = 0; a.ld = 0; a.lt = v.currentTime }
          a.n += k.totalVideoFrames - a.ln; a.d += k.droppedVideoFrames - a.ld; a.ln = k.totalVideoFrames; a.ld = k.droppedVideoFrames
          a.adv += Math.max(0, v.currentTime - a.lt); a.lt = v.currentTime; a.p = v.paused
        })
        if (window.__run) setTimeout(poll, 250)
      }
      poll()
      let last = performance.now()
      const tick = (t) => { window.__ft.push(t - last); last = t; if (window.__run) requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
      try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt2.push(e.duration) }).observe({ type: 'longtask' }) } catch {}
    })
    await page.waitForTimeout(20000)
    const r = await page.evaluate(() => { window.__run = false; return { ft: window.__ft.slice(2), lt: window.__lt2, acc: window.__acc } })
    await pauseAll(page)
    console.log(`stress 20 s:   ${what}: ` + r.acc.map((a, i) => `pane ${'AB'[i]}: ${a.n} frames, ${a.d} dropped, advanced ${a.adv.toFixed(2)} s, ${a.rolls} source change(s), paused=${a.p}`).join('; '))
    console.log(`stress frames: ${r.ft.length} rAF, p50 ${pct(r.ft, 0.5).toFixed(1)} p95 ${pct(r.ft, 0.95).toFixed(1)} max ${Math.max(...r.ft).toFixed(1)} ms, ${r.ft.filter((x) => x > 25).length} over 25 ms; long tasks ${r.lt.length}${r.lt.length ? ` (max ${Math.max(...r.lt).toFixed(0)} ms)` : ''}`)
  }
  const validCross = cross && cross.valid !== false
  await play20(valid[Math.floor(valid.length / 2)], 0, 'a valid middle lap (compare needs a valid pair)')
  if (cross) await play20(there.indexOf(cross.n), Math.max(0, starts[chapterOf(cross.end_media_t)] - cross.start_media_t - 10), `lap across a chapter join (${validCross ? 'valid' : 'not valid: no second pane'})`)
  else console.log('stress 20 s:   no lap crosses a chapter join')
  const u0 = await page.evaluate(() => window.__liveUrls?.size ?? NaN)
  // leak check: 50 lap clicks, 50 tab switches, heap after a GC each side
  const hA = await heap()
  const idx = valid.length ? valid : [0]
  const ff = []
  for (let k = 0; k < 50; k++) {
    const before = (await perfOf(page)).play ?? -1
    await (await page.$$('section.laps tbody tr'))[idx[k % idx.length]].click()
    await page.waitForFunction((b) => { const p = window.__pacerPerf(); return p.play > b && p['first-frame'] > p.play }, before, { timeout: 15000 }).catch(() => {})
    const p = await perfOf(page)
    ff.push(p['first-frame'] - p.play)
    await page.waitForTimeout(150)
  }
  await pauseAll(page)
  const hB = await heap()
  const tabs = await page.$$eval('.stats-tabs [role=tab]', (b) => b.map((x) => x.id))
  for (let k = 0; k < 50; k++) {
    await page.evaluate((id) => document.getElementById(id)?.click(), tabs[k % tabs.length])
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  await page.click('#stats-tab-session')
  await page.waitForTimeout(500)
  const hC = await heap()
  const end = await page.evaluate(() => ({ v: document.querySelectorAll('video').length, u: window.__liveUrls?.size ?? NaN }))
  console.log(`leak check:    heap after GC ${hA.toFixed(1)} MB → ${hB.toFixed(1)} after 50 lap clicks (first frame median ${med(ff).toFixed(0)} max ${Math.max(...ff).toFixed(0)} ms) → ` +
    `${hC.toFixed(1)} after 50 tab switches over ${tabs.length} tabs; at the end ${end.v} <video> elements, live object URLs ${u0} before the clicks → ${end.u}`)
}

/** WEB-69 (--robust): drops a user can make by mistake, each in a fresh context. */
async function robustStep(browser, url, want) {
  const [c1, c2, c3] = files
  const fresh = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
    await ctx.addInitScript(stub)
    const page = guardWaits(await ctx.newPage())
    const errs = []
    page.on('pageerror', (e) => errs.push(`pageerror ${e.message.slice(0, 100)}`))
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 100)))
    await page.goto(`${url}/?perf`)
    await page.waitForTimeout(500)
    return { ctx, page, errs }
  }
  // A real drop: the Files from a stash input (Playwright hands Chrome the paths), in a DataTransfer.
  const drop = async (page, paths) => {
    await page.evaluate(() => { if (!document.getElementById('__stash')) { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.id = '__stash'; i.hidden = true; document.body.append(i) } })
    await page.setInputFiles('#__stash', paths)
    return page.evaluate(() => {
      const dt = new DataTransfer()
      for (const f of document.getElementById('__stash').files) dt.items.add(f)
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
      return dt.files.length
    })
  }
  const settle = async (page) => {
    await Promise.race([page.waitForSelector('section.laps tbody tr', { timeout: 30000 }), page.waitForSelector('.error', { timeout: 30000 })]).catch(() => {})
    await page.waitForFunction(() => window.__pacerPerf()['scan-done'] !== undefined || !!document.querySelector('.error'), null, { timeout: 30000 }).catch(() => {})
    await page.waitForTimeout(800)
    return page.evaluate(() => document.querySelectorAll('section.laps tbody tr').length)
  }
  const line = async (what, page, errs, extra = '') => console.log(`robust:        ${what}: ${await settle(page)} laps (desktop on all three ${want?.lap_count ?? '?'})${extra}; reads ${JSON.stringify(await userLines(page))}; errors ${errs.length}${errs.length ? ` ${errs.slice(0, 2).join(' | ')}` : ''}`)
  for (const [what, paths] of [['wrong order 3,1,2', [c3, c1, c2]], ['only chapter 2', [c2]], ['chapter 1 twice', [c1, c1, c2, c3]]]) {
    const { ctx, page, errs } = await fresh()
    const n = await drop(page, paths)
    await line(what, page, errs, `, ${n} files in the drop`)
    await ctx.close()
  }
  // a drop while an export runs, then Cancel midway: the picked file left or not
  {
    const { ctx, page, errs } = await fresh()
    await drop(page, [c1, c2, c3])
    await settle(page)
    await pauseAll(page)
    await page.click('text=Export fastest lap')
    await page.waitForFunction(() => Number(document.querySelector('.export-run')?.getAttribute('aria-valuenow') ?? 0) >= 10, null, { timeout: 120000 })
    const lapsBefore = await page.evaluate(() => document.querySelectorAll('section.laps tbody tr').length)
    await drop(page, [c2])
    await page.waitForTimeout(1500)
    const mid = await page.evaluate(() => ({ laps: document.querySelectorAll('section.laps tbody tr').length, running: !!document.querySelector('[data-export=running]'), pct: document.querySelector('.export-run')?.getAttribute('aria-valuenow') }))
    console.log(`robust:        drop while exporting: laps ${lapsBefore} → ${mid.laps}, export still running ${mid.running}; reads ${JSON.stringify(await userLines(page))}`)
    await page.waitForFunction(() => window.__pacerPerf()['export-done'] !== undefined || !!document.querySelector('[data-export=error]'), null, { timeout: 300000 })
    await page.waitForTimeout(2000)
    console.log(`robust:        that export finished: ${await page.evaluate(() => document.querySelectorAll('section.laps tbody tr').length)} laps (the dropped chapter alone opens 30); reads ${JSON.stringify(await userLines(page))}; errors ${errs.length}`)
    await ctx.close()
  }
  {
    const { ctx, page, errs } = await fresh()
    await drop(page, [c1, c2, c3])
    await settle(page)
    await pauseAll(page)
    await page.click('text=Export fastest lap')
    await page.waitForFunction(() => Number(document.querySelector('.export-run')?.getAttribute('aria-valuenow') ?? 0) >= 40, null, { timeout: 300000 })
    const name = await page.evaluate(() => window.__savedAs)
    const sizeAt = await page.evaluate(async (n) => (await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()).size, name).catch(() => NaN)
    await page.click('.export-run button:has-text("Cancel")')
    await page.waitForFunction(() => !document.querySelector('[data-export=running]'), null, { timeout: 30000 }).catch(() => {})
    await page.waitForTimeout(1500)
    const left = await page.evaluate(async (n) => { try { return (await (await (await navigator.storage.getDirectory()).getFileHandle(n)).getFile()).size } catch (e) { return e.name } }, name)
    const after = await page.evaluate(() => document.querySelector('.export')?.getAttribute('data-export'))
    console.log(`robust:        export cancelled at >= 40 %: the picked file ${typeof left === 'number' ? `LEFT (${left} bytes)` : `removed (${left})`} (size visible before the cancel: ${sizeAt} bytes); export state ${after}; reads ${JSON.stringify(await userLines(page))}; errors ${errs.length}${errs.length ? ` ${errs.slice(0, 2).join(' | ')}` : ''}`)
    await ctx.close()
  }
  // reload mid-scan
  {
    const { ctx, page, errs } = await fresh()
    await drop(page, [c1, c2, c3])
    await page.waitForTimeout(150)
    const laps0 = await page.evaluate(() => document.querySelectorAll('section.laps tbody tr').length)
    await page.reload()
    await page.waitForTimeout(1500)
    const st = await page.evaluate(() => ({ drop: !!document.querySelector('#drop') && document.querySelector('#drop').offsetParent !== null, recent: document.querySelectorAll('.recent li, .recent button').length }))
    console.log(`robust:        reload 150 ms into the scan (${laps0} laps shown then): drop screen ${st.drop}, Recent entries ${st.recent}; reads ${JSON.stringify(await userLines(page))}`)
    await drop(page, [c1, c2, c3])
    await line('the same drop after that reload', page, errs)
    await ctx.close()
  }
}

/** WEB-44 (--panels): compare, the g-meter and Stats on the opened session (see the header). */
async function panelsStep(page, want) {
  const shotAt = async (name) => {
    if (!shot) return
    for (const w of [1400, 360]) {
      await page.setViewportSize({ width: w, height: 900 })
      await page.waitForTimeout(400)
      const p = `${shot.replace(/\.png$/, '')}-${name}-${w}.png`
      await page.screenshot({ path: p, fullPage: true })
      console.log(`screenshot:    ${p}`)
    }
    await page.setViewportSize({ width: 1400, height: 900 })
    await page.waitForTimeout(300)
  }
  const pause = () => page.evaluate(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause() })
  const state = () => page.evaluate(() => ({
    sel: document.querySelector('section.laps tr.sel td')?.textContent?.trim(),
    chip: document.querySelector('.vs-chip')?.getAttribute('aria-label') ?? null,
    chart: document.querySelector('canvas[aria-label^="Speed against distance"]')?.getAttribute('aria-label') ?? null,
    pressed: [...document.querySelectorAll('section.laps button.vs[aria-pressed=true]')].length,
  }))
  const laps = want?.laps ?? []
  const best = want?.best_n
  const rowsOf = () => page.$$('section.laps tbody tr')
  // (a) C on a non-best lap: the reference is the fastest lap; C again clears it.
  const nRows = (await rowsOf()).length
  const a = laps.find((l) => l.valid && l.n !== best && l.n > nRows / 2)?.n ?? 2
  await (await rowsOf())[a - 1].click()
  await page.waitForTimeout(300); await pause()
  await page.locator('section.laps table').focus()
  await page.keyboard.press('c'); await page.waitForTimeout(300)
  let st = await state()
  console.log(`C on lap ${a}:   selected ${st.sel}; chip ${JSON.stringify(st.chip)}; chart ${JSON.stringify(st.chart)}`)
  await page.keyboard.press('c'); await page.waitForTimeout(200)
  console.log(`C again:       chip ${JSON.stringify((await state()).chip)}`)
  // (b) a row's "vs": compare lap a with another valid lap.
  const b = laps.find((l) => l.valid && l.n !== best && l.n !== a && l.n > 3)?.n ?? 3
  await (await (await rowsOf())[b - 1].$('button.vs')).click(); await page.waitForTimeout(300)
  st = await state()
  const la = laps.find((l) => l.n === a), lb = laps.find((l) => l.n === b)
  console.log(`vs lap ${b}:      chip ${JSON.stringify(st.chip)}; vs pressed ${st.pressed}; chart ${JSON.stringify(st.chart)}`
    + (la && lb ? `; desktop lap-time gap ${(la.time_s - lb.time_s).toFixed(3)} s` : ''))
  await shotAt('compare')
  // (c) open the g-meter, scrub the speed chart with the reference on.
  await page.click('details.gmeter summary'); await page.waitForTimeout(300)
  const chart = await page.$('canvas[aria-label^="Speed against distance"]')
  const box = await chart.boundingBox()
  await page.evaluate(() => {
    window.__ft = []; window.__lt = []; window.__run = true
    let last = performance.now()
    const f = (t) => { window.__ft.push(t - last); last = t; if (window.__run) requestAnimationFrame(f) }
    requestAnimationFrame(f)
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask' }) } catch {}
  })
  const d0 = await page.evaluate(() => ({ n: 0, ms: 0, ...(window.__pacerGDraw ?? {}) }))
  const m0 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 8, y); await page.mouse.down()
  for (let pass = 0; pass < 3; pass++) {
    for (let k = 0; k <= 60; k++) {
      const f = pass % 2 ? 1 - k / 60 : k / 60
      await page.mouse.move(box.x + 8 + f * (box.width - 16), y)
      await page.waitForTimeout(16)
    }
  }
  await page.mouse.up()
  await page.waitForTimeout(200)
  const sc = await page.evaluate(() => { window.__run = false; return { ft: window.__ft.slice(2), lt: window.__lt, g: { n: 0, ms: 0, ...window.__pacerGDraw }, m: window.__pacerMarkerIdx?.() } })
  const q = (v, p) => { const s2 = [...v].sort((x, y2) => x - y2); return s2[Math.min(s2.length - 1, Math.floor(p * s2.length))] }
  console.log(`scrub:         ${sc.ft.length} frames, frame time p50 ${q(sc.ft, 0.5).toFixed(1)} p95 ${q(sc.ft, 0.95).toFixed(1)} max ${Math.max(...sc.ft).toFixed(1)} ms; `
    + `long tasks > 50 ms: ${sc.lt.length}${sc.lt.length ? ` (max ${Math.max(...sc.lt).toFixed(0)} ms)` : ''}; g-meter draws ${sc.g.n - d0.n} `
    + `(${((sc.g.ms - d0.ms) / Math.max(1, sc.g.n - d0.n)).toFixed(2)} ms each); marker ${m0} → ${sc.m}`)
  // (d) 5 s of play with the g-meter open.
  await (await rowsOf())[a - 1].click()
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
  const read = () => page.evaluate(() => ({ ...window.__pacerGDraw, r: document.querySelector('.gmeter-readout')?.textContent, m: window.__pacerMarkerIdx() }))
  const g0 = await read()
  const seen = new Set()
  for (let k = 0; k < 10; k++) { await page.waitForTimeout(500); seen.add(await page.evaluate(() => document.querySelector('.gmeter-readout')?.textContent)) }
  const g1 = await read()
  await pause()
  console.log(`g-meter play:  5 s: ${g1.n - g0.n} draws, dot (${g0.lat?.toFixed(2)}, ${g0.long?.toFixed(2)}) → (${g1.lat?.toFixed(2)}, ${g1.long?.toFixed(2)}) g, `
    + `${seen.size} distinct readouts in 10 polls, marker ${g0.m} → ${g1.m}; readout now ${JSON.stringify(g1.r)}`)
  await shotAt('gmeter')
  // (e) Stats: a BRAKING row moves the marker.
  await page.click('details.stats summary'); await page.waitForTimeout(300)
  const rows = await page.$$('table.stats-braking tbody tr')
  const s0 = await page.evaluate(() => window.__pacerMarkerIdx())
  const moved = []
  for (const r of rows.slice(0, 3)) {
    await r.click(); await page.waitForTimeout(250)
    moved.push(await page.evaluate(() => window.__pacerMarkerIdx()))
  }
  console.log(`stats:         BRAKING ${rows.length} rows; marker ${s0} → ${moved.join(' → ')} after clicking rows 1–3; selected lap ${(await state()).sel}`)
  await shotAt('stats')
}

/** WEB-37 (--compare-video): compare's second video pane, timed (see the header). */
async function compareVideoStep(page) {
  await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
  // Live object URLs and long tasks, counted in the page from here on.
  await page.evaluate(() => {
    const live = (window.__liveUrls = new Set())
    const c = URL.createObjectURL.bind(URL), r = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (o) => { const u = c(o); live.add(u); window.__urlAt = performance.now(); return u }
    URL.revokeObjectURL = (u) => { live.delete(u); r(u) }
    window.__lt = []
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask' }) } catch {}
  })
  const med2 = (v) => { const s2 = [...v].sort((x, y) => x - y); return s2[Math.floor((s2.length - 1) / 2)] }
  const rowsOf = () => page.$$('section.laps tbody tr')
  const valid = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr, i) => (tr.classList.contains('invalid') ? -1 : i)).filter((i) => i >= 0))
  const pause = () => page.evaluate(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause() })
  // WEB-52: pane B's seeks issued between a click and pane A's first frame (settle.at, perf.ts's
  // marks on the same performance.now() clock): the lap click is A's alone until A's frame shows.
  let early = 0
  const clickTimes = async (n, skip) => {
    const ms = []
    const pool = valid.filter((j) => j !== skip)
    for (let k = 0; k < n; k++) {
      const before = (await perfOf(page)).play ?? -1
      await (await rowsOf())[pool[k % pool.length]].click()
      await page.waitForFunction((b) => { const p = window.__pacerPerf(); return p.play > b && p['first-frame'] > p.play }, before, { timeout: 10000 })
      const p = await perfOf(page)
      ms.push(p['first-frame'] - p.play)
      await page.waitForTimeout(400)
      early += await page.evaluate(() => {
        const c = window.__pacerCompare
        if (!c) return 0
        const at = (n) => performance.getEntriesByName(`pacer:${n}`, 'mark').at(-1)?.startTime ?? NaN
        return c.settleLog.filter((t) => t >= at('play') && t < at('first-frame')).length
      })
    }
    await pause()
    return ms
  }
  const cmpClicks = clicksGiven ? clicks : 6
  const fmt = (ms) => `median ${med2(ms).toFixed(0)} max ${Math.max(...ms).toFixed(0)} ms`
  const refI = valid.at(-1)
  const base = await clickTimes(cmpClicks, refI)
  console.log(`cmp baseline:  lap click → first frame, no reference: ${fmt(base)}`)
  // WEB-58: --picks N references picked with a row's "vs", each timed pointerdown → pane B's first
  // frame and classed: "first" (the first pick of the run), "repeat" (the lap just picked, picked
  // again), else "same" / "other" chapter (pane B's frame against pane A's). Each is broken down on
  // the same clock: the chunk's fetch (resource timing), pane B's <video> in the DOM, its object
  // URL, loadedmetadata, the seek's `seeking` / `seeked`, and the frame (rVFC, VideoSync).
  await page.evaluate(() => {
    const ev = (window.__cmpEv = [])
    for (const n of ['loadedmetadata', 'seeking', 'seeked'])
      document.addEventListener(n, (e) => e.target.closest?.('[data-compare-pane]') && ev.push([n, performance.now()]), true)
    new MutationObserver(() => {
      const v = document.querySelector('[data-compare-pane] video')
      if (v && v !== window.__cmpV) { window.__cmpV = v; ev.push(['mount', performance.now()]) }
    }).observe(document.body, { childList: true, subtree: true })
  })
  const chapterOf = (starts, t) => { let c = 0; for (let i = 0; i < starts.length; i++) if (starts[i] <= t + 1e-6) c = i; return c }
  const aRowI = await page.$$eval('section.laps tbody tr', (trs) => trs.findIndex((tr) => tr.classList.contains('sel')))
  const pool = valid.filter((j) => j !== aRowI)
  // Each reference twice running (the second a repeat), spread over the laps, the last valid first.
  const refs = []
  for (let k = 0; refs.length < pickN; k++) {
    const r = pool[pool.length - 1 - (Math.round((k * (pool.length - 1)) / Math.max(1, Math.ceil(pickN / 2) - 1)) % pool.length)]
    refs.push(r, r)
  }
  refs.length = pickN
  const picks = []
  for (let k = 0; k < pickN; k++) {
    if (await page.$('.vs-chip[aria-pressed="true"], [data-compare-pane]')) { await page.click('.vs-chip'); await page.waitForTimeout(300) }
    await page.evaluate(() => { window.__pickAt = 0; window.__cmpEv.length = 0; addEventListener('pointerdown', () => (window.__pickAt = performance.now()), { capture: true, once: true }) })
    const vs = await (await rowsOf())[refs[k]].$('button.vs')
    // --hover-ms N: the pointer rests on "vs" N ms before the press, as a hand's does (0: Playwright's
    // click, which moves and presses at once).
    if (hoverMs) { await vs.hover(); await page.waitForTimeout(hoverMs) }
    await vs.click()
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 })
    await page.waitForTimeout(50)
    const r = await page.evaluate(() => {
      const c = window.__pacerCompare, t0 = window.__pickAt
      const at = (n) => (window.__cmpEv.find((e) => e[0] === n)?.[1] ?? NaN) - t0
      const chunk = performance.getEntriesByType('resource').find((e) => /ComparePane-/.test(e.name) && e.startTime >= t0)
      return { ms: c.firstFrameAt - t0, chunk: chunk ? chunk.responseEnd - t0 : null, mount: at('mount'), meta: at('loadedmetadata'), seeking: at('seeking'), seeked: at('seeked'),
        url: (window.__urlAt ?? NaN) - t0, aT: c.aT(), bT: c.bT(), starts: [...c.chapterStarts], frameS: c.frameS }
    })
    const same = chapterOf(r.starts, r.aT) === chapterOf(r.starts, r.bT)
    r.cls = k === 0 ? 'first' : refs[k] === refs[k - 1] ? 'repeat' : same ? 'same' : 'other'
    // Frames from the chapter's last keyframe to pane B's frame, IF keyframes fall every --gop N
    // frames from 0 (a GoPro's 60 at 59.94 fps): what the decoder had to decode for the seek.
    r.gop = Math.round((r.bT - r.starts[chapterOf(r.starts, r.bT)]) / r.frameS) % gop
    picks.push(r)
  }
  const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '-')
  for (const [k, r] of picks.entries())
    console.log(`cmp pick ${String(k + 1).padStart(2)}:   ${r.cls.padEnd(6)} ${f0(r.ms)} ms  (chunk ${r.chunk === null ? 'cached' : f0(r.chunk)}, <video> ${f0(r.mount)}, url ${f0(r.url)}, metadata ${f0(r.meta)}, seeking ${f0(r.seeking)}, seeked ${f0(r.seeked)}, frame ${f0(r.ms)}; keyframe +${r.gop})`)
  for (const cls of ['first', 'same', 'other', 'repeat']) {
    const ms = picks.filter((r) => r.cls === cls).map((r) => r.ms)
    if (ms.length) console.log(`cmp pick ${cls.padEnd(6)} "vs" → pane B's first frame: ${ms.length} picks, median ${med(ms).toFixed(0)} max ${Math.max(...ms).toFixed(0)} ms`)
  }
  const pickMax = Math.max(...picks.map((r) => r.ms))
  console.log(`cmp pick:      all ${picks.length}: median ${med(picks.map((r) => r.ms)).toFixed(0)} max ${pickMax.toFixed(0)} ms (budget 300; the run fails above ${pickBound})`)
  if (pickMax > pickBound) throw new Error(`pane B's first frame took ${pickMax.toFixed(0)} ms after "vs", over ${pickBound} ms (WEB-58)`)
  if (refs.at(-1) !== refI) {
    await page.click('.vs-chip'); await page.waitForTimeout(300)
    await (await (await rowsOf())[refI].$('button.vs')).click()
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 })
  }
  early = 0
  const withRef = await clickTimes(cmpClicks, refI)
  console.log(`cmp lap click: with the reference on, pane A's first frame ${fmt(withRef)} (${((med2(withRef) / med2(base) - 1) * 100).toFixed(0)} % vs no reference; budget +10 %); `
    + `pane B seeks before A's first frame: ${early} of ${withRef.length} clicks`)
  if (early) throw new Error(`pane B sought before pane A's first frame on ${early} lap clicks (WEB-52)`)
  // 10 s of dual play.
  await (await rowsOf())[valid[0]].click()
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 10000 })
  await page.waitForTimeout(300)
  const q = () => page.evaluate(() => [...document.querySelectorAll('.slot-video video')].map((v) => {
    const k = v.getVideoPlaybackQuality(); return { d: k.droppedVideoFrames, n: k.totalVideoFrames, t: v.currentTime, p: v.paused }
  }))
  // WEB-49: pane B's own count too (VideoSync.quality: rVFC), the one its still-frame rule reads;
  // the per-pane line is getVideoPlaybackQuality, which WebKit inflates 10-13 % at 1×.
  const own = () => page.evaluate(() => window.__pacerCompare.quality())
  const q0 = await q()
  const o0 = await own()
  const lt0 = await page.evaluate(() => window.__lt.length)
  await page.waitForTimeout(10000)
  const q1 = await q()
  const o1 = await own()
  const lt = await page.evaluate((n) => window.__lt.slice(n), lt0)
  const badges = await page.$$eval('.cmp-badge', (b) => b.map((e) => `${e.dataset.badge}:"${e.textContent}"${e.classList.length > 1 ? '/' + e.classList[1] : ''}`))
  const bState = await page.evaluate(() => `${window.__pacerCompare.bKind()}${window.__pacerCompare.still ? ' (STILL ONLY)' : ''}`)
  console.log(`cmp dual play: 10 s: ${q1.map((v, i) => `pane ${'AB'[i]} ${v.d - q0[i].d}/${v.n - q0[i].n} dropped (${(100 * (v.d - q0[i].d) / Math.max(1, v.n - q0[i].n)).toFixed(1)} %), t ${q0[i].t.toFixed(2)} → ${v.t.toFixed(2)}${v.p ? ' PAUSED' : ''}`).join('; ')}; `
    + `pane B by rVFC ${o1.dropped - o0.dropped}/${o1.total - o0.total} dropped; long tasks > 50 ms: ${lt.length}${lt.length ? ` (max ${Math.max(...lt).toFixed(0)})` : ''}; badges ${badges.join(' ')}; B on ${bState}`)
  // Space → pane B settled at pane A's place.
  const settle = []
  for (let k = 0; k < 3; k++) {
    await page.locator('section.laps table').focus()
    if (k) { await page.keyboard.press('Space'); await page.waitForTimeout(1500) }
    await page.evaluate(() => { window.__pauseAt = 0; addEventListener('keydown', () => (window.__pauseAt = performance.now()), { capture: true, once: true }) })
    await page.keyboard.press('Space')
    const ok = await page.waitForFunction(() => window.__pauseAt > 0 && window.__pacerCompare.settle?.at >= window.__pauseAt && window.__pacerCompare.settle.doneAt > 0, null, { timeout: 5000 }).then(() => true, () => false)
    if (!ok) { console.log(`cmp pause:     NOT SETTLED in 5 s: ${await page.evaluate(() => JSON.stringify({ pauseAt: window.__pauseAt, aPaused: document.querySelector("video").paused, settle: window.__pacerCompare.settle, settles: window.__pacerCompare.settles, bT: window.__pacerCompare.bT(), aT: window.__pacerCompare.aT() }))}`); continue }
    settle.push(await page.evaluate(() => { const s = window.__pacerCompare.settle; return { ms: s.doneAt - window.__pauseAt, err: window.__pacerCompare.bT() - s.target } }))
  }
  const frameS = await page.evaluate(() => window.__pacerCompare.frameS)
  const fallbacks = await page.evaluate(() => window.__pacerCompare.fallbacks())
  console.log(`cmp pause:     Space → pane B settled in ${settle.map((r) => r.ms.toFixed(0)).join(' ')} ms (budget 300); B's frame vs its target ${settle.map((r) => (r.err * 1000).toFixed(1)).join(' ')} ms`
    + ` = ${settle.map((r) => (r.err / frameS).toFixed(2)).join(' ')} frames; the 250 ms currentTime fallback fired ${fallbacks}× so far`)
  // WEB-50, with --oracle: a reference lap that crosses a chapter boundary while it plays.
  if (oracle) await compareAcrossChapter(page, refI)
  // 50 pick/reset cycles.
  const count = () => page.evaluate(() => ({ v: document.querySelectorAll('video').length, u: window.__liveUrls.size, h: performance.memory?.usedJSHeapSize ?? NaN }))
  await page.click('.vs-chip'); await page.waitForTimeout(300)
  const c0 = await count()
  for (let k = 0; k < 50; k++) {
    await (await (await rowsOf())[refI].$('button.vs')).click()
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 })
    await page.click('.vs-chip')
    await page.waitForFunction(() => !document.querySelector('[data-compare-pane]'), null, { timeout: 5000 })
  }
  await page.waitForTimeout(500)
  const c1 = await count()
  console.log(`cmp 50 cycles: <video> ${c0.v} → ${c1.v}; live object URLs ${c0.u} → ${c1.u}; JS heap ${(c0.h / 1e6).toFixed(1)} → ${(c1.h / 1e6).toFixed(1)} MB`)
  if (c1.v !== 1 || c1.u > c0.u) throw new Error('compare pane leaked a <video> or an object URL')
  if (settle.length < 3) throw new Error(`pane B settled after ${settle.length} of 3 pauses`)
}

/** WEB-50: pane B on a reference lap that spans a chapter join (the oracle's lap media spans and
 *  chapter starts), played from pane A's start: does B roll into the next chapter still playing, and
 *  how long does its clock stand still there (rAF-sampled)? Pane A is the fastest valid lap. */
async function compareAcrossChapter(page, refI) {
  const { readFileSync } = await import('node:fs')
  const want = JSON.parse(readFileSync(oracle, 'utf8')).cases[0].expect
  const joins = want.chapter_starts.slice(1)
  const span = want.laps.filter((l) => l.valid && joins.some((j) => l.start_media_t < j && j < l.end_media_t))
  if (!span.length) { console.log('cmp chapter:   no valid lap spans a chapter join'); return }
  const nums = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr) => tr.querySelector('td').firstChild.textContent.trim()))
  if (await page.$('.vs-chip')) { await page.click('.vs-chip'); await page.waitForTimeout(300) }
  for (const lap of span) {
    const join = joins.find((j) => lap.start_media_t < j && j < lap.end_media_t)
    const bRow = nums.indexOf(String(lap.n))
    await (await (await page.$$('section.laps tbody tr'))[bRow].$('button.vs')).click()
    await page.waitForFunction(() => window.__pacerCompare?.firstFrameAt > 0, null, { timeout: 10000 })
    const aRow = nums.indexOf(String(want.best_n)) >= 0 && want.best_n !== lap.n ? nums.indexOf(String(want.best_n)) : refI
    const f0 = await page.evaluate(() => window.__pacerCompare.fallbacks())
    await page.evaluate(() => {
      const c = window.__pacerCompare, log = (window.__bLog = [])
      const tick = () => { if (window.__bLog !== log) return; log.push([performance.now(), c.bT(), c.bPlaying()]); requestAnimationFrame(tick) }
      requestAnimationFrame(tick)
    })
    await (await page.$$('section.laps tbody tr'))[aRow].click()
    const into = join - lap.start_media_t
    // B follows A by distance, so it reaches the join about `into` s after A's start.
    const ok = await page.waitForFunction((j) => window.__bLog.some((r) => r[1] > j + 2), join, { timeout: (into + 20) * 1000, polling: 250 }).then(() => true, () => false)
    const log = await page.evaluate(() => { const l = window.__bLog; window.__bLog = null; return l })
    const pre = log.filter((r) => r[1] < join), post = log.filter((r) => r[1] >= join)
    // The stall: the longest wall time B's clock stood still within 2 s of media time of the join.
    let stall = 0
    for (let k = 1; k < log.length; k++) {
      if (Math.abs(log[k][1] - join) > 2) continue
      let m = k
      while (m < log.length && log[m][1] === log[k - 1][1]) m++
      if (m > k) stall = Math.max(stall, log[Math.min(m, log.length - 1)][0] - log[k - 1][0])
    }
    const last = log.at(-1)
    const rate = post.length > 1 ? (post.at(-1)[1] - post[0][1]) / ((post.at(-1)[0] - post[0][0]) / 1000) : NaN
    const q = await page.evaluate(() => window.__pacerCompare.quality())
    console.log(`cmp chapter:   B = a lap spanning join ${joins.indexOf(join) + 1} (${into.toFixed(1)} s in): ${ok ? 'crossed' : 'DID NOT CROSS'}; `
      + `B playing after it: ${last?.[2]} (clock rate ${rate.toFixed(2)}× over ${post.length} frames, ${pre.length} before); longest stand-still near the join ${stall.toFixed(0)} ms; `
      + `B dropped ${q?.dropped}/${q?.total}; fallbacks +${(await page.evaluate(() => window.__pacerCompare.fallbacks())) - f0}`)
    await page.evaluate(() => { const v = document.querySelector('video'); if (v && !v.paused) v.pause() })
    // the 50 cycles that follow start by clicking the chip off: leave the last reference on
    if (lap !== span.at(-1)) { await page.click('.vs-chip'); await page.waitForTimeout(300) }
  }
}

const fmtWorker = (w) => `started ${w.start.toFixed(1)}, script in ${w.response.toFixed(1)}, compile ${w.compileMs.toFixed(2)}${w.consumed ? ' (code cache)' : ''} + evaluate ${w.evalMs.toFixed(2)}` +
  ` + code cache written ${w.cacheMs.toFixed(2)} ms, first message handled ${w.ready.toFixed(1)} ms after the drop` +
  (w.late ? `\n  late cpu:    ${fmtLate(w.late)}` : '')

// WEB-81 --late-profile: the scan worker's own CPU profile (V8's sampler, in the same trace), ms of
// samples whose stack holds each name — inclusive, so a caller's figure contains its callees'. The
// `late` column is the samples under analysis.late() (the work after the first lap is posted); the
// `all` column is the whole scan (timing's census and the strip run before the first lap). The names
// are only there in an unminified build: JOURNEY_DIST=DIR after `npx vite build --minify false --outDir DIR`.
const LATE_NAMES = ['late', 'postLate', 'gmeterOf', 'derive', 'perLap', 'perLapRows', 'gripCells', 'bestRollingLap', 'paceTable',
  'trustRows', 'trustTips', 'qualityRow', 'stripRow', 'rotation', 'crossCheck', 'rotationInputs', 'lagOf', 'statsTiles', 'stintTable',
  'cornerMatrix', 'momentsView', 'idealSection', 'phaseReport', 'gridCols', 'judge', 'censusOf', 'buildStrip', 'analyzeDetailed', 'readRecording']
function lateCost(ev) {
  const prof = new Map()
  for (const e of ev) {
    if (e.name === 'Profile') prof.set(`${e.pid}:${e.id}`, { start: e.args.data.startTime, nodes: new Map(), samples: [], deltas: [] })
    else if (e.name === 'ProfileChunk') {
      const p = prof.get(`${e.pid}:${e.id}`)
      if (!p) continue
      const c = e.args.data.cpuProfile ?? {}
      for (const n of c.nodes ?? []) p.nodes.set(n.id, n)
      p.samples.push(...(c.samples ?? [])); p.deltas.push(...(e.args.data.timeDeltas ?? []))
    }
  }
  const scan = [...prof.values()].find((p) => [...p.nodes.values()].some((n) => /scan\.worker/.test(n.callFrame?.url ?? '')))
  if (!scan) return null
  const memo = new Map()
  const stack = (id) => {
    if (memo.has(id)) return memo.get(id)
    const n = scan.nodes.get(id)
    const s = new Set(n?.parent ? stack(n.parent) : [])
    if (n?.callFrame?.functionName) s.add(n.callFrame.functionName)
    memo.set(id, s)
    return s
  }
  const late = Object.fromEntries(LATE_NAMES.map((k) => [k, 0])), all = { ...late }
  let t = scan.start, t0 = null, t1 = null
  for (let i = 0; i < scan.samples.length; i++) {
    t += scan.deltas[i]
    const w = (scan.deltas[i + 1] ?? 0) / 1000
    const s = stack(scan.samples[i])
    for (const k of LATE_NAMES) if (s.has(k)) all[k] += w
    if (!s.has('late')) continue
    t0 ??= t; t1 = t
    for (const k of LATE_NAMES) if (s.has(k)) late[k] += w
  }
  return { spanMs: t0 == null ? NaN : (t1 - t0) / 1000, late, all }
}
const fmtLate = (L) => !L ? 'NO worker profile' : `late() span ${L.spanMs.toFixed(0)} ms; under late: ` +
  Object.entries(L.late).filter(([, v]) => v >= 0.5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ') +
  `; whole scan: ` + ['readRecording', 'analyzeDetailed', 'judge', 'censusOf', 'buildStrip'].map((k) => `${k} ${L.all[k].toFixed(1)}`).join(', ') + ' ms'

/** WEB-81 (--hovers): the Data trust tab and the Stats hovers on real data, then a 360 px touch
 *  context. Prints counts, ms, equal / not equal and in / out of the viewport only. */
async function hoversStep(browser, url, page, extra) {
  const errs = []
  const onCon = (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)) }
  const onErr = (e) => errs.push(`pageerror ${e.message.slice(0, 120)}`)
  page.on('console', onCon); page.on('pageerror', onErr)
  await pauseAll(page)
  // two sector lines, so the Sectors and Splits tables exist
  for (let n = 1; n <= 2; n++) {
    await page.click('.sector-ctl button:has-text("Add sector")').catch(() => {})
    await page.waitForFunction((w) => (document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0) >= w, n, { timeout: 10000 }).catch(() => {})
  }
  await page.evaluate(() => {
    window.__cls = 0; window.__lt2 = []; window.__ev = []; window.__tipLog = []
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift' })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt2.push([e.startTime, e.duration]) }).observe({ type: 'longtask' })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ev.push([e.name, e.duration, e.startTime]) }).observe({ type: 'event', durationThreshold: 16 })
    new MutationObserver(() => { const t = document.getElementById('stats-hover'); window.__tipLog.push([performance.now(), !!t && !t.hidden]) })
      .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'], characterData: true })
  })
  if (!(await page.evaluate(() => document.querySelector('details.stats')?.open))) await page.click('details.stats > summary')
  await page.waitForSelector('#stats-tab-trust', { timeout: 10000 }).catch(() => {})
  await page.waitForSelector('#stats-tab-splits', { timeout: 10000 }).catch(() => {})
  const tabs = await page.$$eval('.stats-tabs [role=tab]', (b) => b.map((x) => x.id.replace('stats-tab-', '')))
  const tab = async (id) => { await page.evaluate((id) => document.getElementById(`stats-tab-${id}`)?.click(), id); await page.waitForTimeout(250) }
  const tipState = () => page.evaluate(() => {
    const t = document.getElementById('stats-hover')
    if (!t || t.hidden) return { on: false }
    const r = t.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight
    const pinned = getComputedStyle(t).position === 'absolute'
    return { on: true, len: t.textContent.trim().length, inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5,
      over: Math.round(Math.max(0, r.bottom - vh, r.right - vw, -r.left, -r.top)), h: Math.round(r.height), vh, pinned,
      reach: pinned && r.top >= -0.5 && r.left >= -0.5 && r.right <= vw + 0.5 && r.bottom + scrollY <= document.documentElement.scrollHeight + 1 }
  })
  const hidden = async () => !(await tipState()).on
  const park = () => page.mouse.move(1, 1)
  const fmtTip = (s) => (s.on ? `shown, ${s.len} chars, ${s.inside ? 'inside the viewport' : s.reach ? `taller than the viewport (${s.h}/${s.vh}px), pinned to the page, its end reachable by scrolling`
    : `OUT of the viewport by ${s.over}px (tip ${s.h}px, viewport ${s.vh}px)`}` : 'NOT SHOWN')
  /** Rest the mouse on the element `sel`[i] (a cell: its row r, cell c, scrolled into view first) and
   *  time move → tooltip shown; then Escape, then a second rest and a leave. */
  const mouse = async (sel, pick = 'mid') => {
    await park(); await page.waitForTimeout(80)
    const box = await page.evaluate(([sel, pick]) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)
      if (!all.length) return null
      let el = all[pick === 'last' ? all.length - 1 : pick === 'first' ? 0 : Math.floor(all.length / 2)]
      if (pick === 'last' && el.tagName === 'TR') el = el.cells[el.cells.length - 1]
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      const r = el.getBoundingClientRect()
      return { x: r.left + Math.min(r.width / 2, 20), y: r.top + r.height / 2, n: all.length }
    }, [sel, pick])
    if (!box) return { ok: false, why: 'no element' }
    await page.waitForTimeout(120)
    const t0 = await page.evaluate(() => performance.now())
    await page.mouse.move(box.x, box.y)
    await page.waitForFunction(() => { const t = document.getElementById('stats-hover'); return t && !t.hidden }, null, { timeout: 4000 }).catch(() => {})
    const at = await page.evaluate((t0) => window.__tipLog.find((e) => e[0] > t0 && e[1])?.[0] - t0, t0)
    const st = await tipState()
    await page.keyboard.press('Escape'); await page.waitForTimeout(60)
    const esc = await hidden()
    await park(); await page.waitForTimeout(80); await page.mouse.move(box.x, box.y)
    await page.waitForTimeout(700)
    const again = (await tipState()).on
    await park(); await page.waitForTimeout(80)
    const leave = await hidden()
    return { ok: st.on && st.len > 0 && (st.inside || st.reach) && esc && leave, st, ms: at, esc, leave, again, n: box.n }
  }
  const fmtM = (m) => (m.why ? m.why : `${fmtTip(m.st)} ${Number.isFinite(m.ms) ? m.ms.toFixed(0) : '?'} ms after the move; Escape hides ${m.esc}; re-shown ${m.again}; leave hides ${m.leave}`)
  /** Keyboard: Tab from the tab button until the focus is on `sel` (at most 80 presses). */
  const keyb = async (id, sel) => {
    await park()
    await page.focus(`#stats-tab-${id}`)
    for (let k = 1; k <= 80; k++) {
      await page.keyboard.press('Tab')
      if (await page.evaluate((sel) => document.activeElement?.matches(sel), sel)) {
        await page.waitForTimeout(150)
        const st = await tipState()
        await page.keyboard.press('Escape'); await page.waitForTimeout(60)
        return `${k} Tab: ${fmtTip(st)}; Escape hides ${await hidden()}`
      }
    }
    return 'NOT REACHED in 80 Tab presses'
  }
  const chunks = () => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /(StatsHovers|statsHover(Tiles|Cells|More))-/.test(e.name))
    .map((e) => `${e.name.match(/(StatsHovers|statsHover\w+)-/)[1]} ${e.duration.toFixed(0)} ms`))

  // (a) Data trust: rows and order against the oracle, no "not stated", the card's hover
  const trustW = extra?.stats?.trust ?? null
  if (tabs.includes('trust')) {
    await tab('trust')
    const tr = await page.evaluate(() => ({ terms: [...document.querySelectorAll('#stats-panel-trust table.stats-trust tbody tr th')].map((th) => th.textContent.replace(/^⚠\s*/, '').trim()),
      notStated: /not stated/i.test(document.getElementById('stats-panel-trust')?.textContent ?? '') }))
    const same = trustW ? JSON.stringify(tr.terms) === JSON.stringify(trustW.map((r) => r[0])) : null
    console.log(`trust tab:     ${tr.terms.length} rows (desktop ${trustW?.length ?? '?'}), terms in the same order: ${same}; "not stated" on the tab: ${tr.notStated}`)
    console.log(`trust hover:   mouse: ${fmtM(await mouse('[data-hover=trust]', 'first'))}`)
    console.log(`trust hover:   keyboard: ${await keyb('trust', '[data-hover=trust]')}`)
    console.log(`chunks:        ${(await chunks()).join(', ') || 'none'} (after the first hover)`)
  } else console.log('trust tab:     ABSENT')

  // (b) every table, tile group and chart: one mouse hover (a middle element, then the last row's
  // last cell), one keyboard reach where there is one; the first hover per chunk is timed
  const T = [
    ['session', 'tiles', 'table.stats-tilegroup tbody tr', 'table.stats-tilegroup tbody tr[data-hover]'],
    ['session', 'bands chart', 'canvas[data-hover=bands]', 'canvas[data-hover=bands]'],
    ['session', 'gg chart', 'canvas[data-hover=gg]', 'canvas[data-hover=gg]'],
    ['pace', 'pace tiles', '#stats-panel-pace tr[data-hover^="tile:"]', '#stats-panel-pace tr[data-hover^="tile:"]'],
    ['pace', 'pace table', '[data-hover=pace]', '[data-hover=pace]'],
    ['stints', 'stints cells', '[data-hover=stints] tbody td', '[data-hover=stints]'],
    ['moments', 'moments heading', '[data-hover=momentsHead]', '[data-hover=momentsHead]'],
    ['moments', 'moments cells', '[data-hover=momentsTable] tbody td', '[data-hover=momentsTable] .stats-go'],
    ['ideal', 'ideal tiles', '#stats-panel-ideal tr[data-hover^="tile:"]', '#stats-panel-ideal tr[data-hover^="tile:"]'],
    ['ideal', 'ideal cells', '[data-hover=ideal] tbody td', '[data-hover=ideal] .stats-go'],
    ['corners', 'corners cells', '[data-hover=corners] tbody td', '[data-hover=corners]'],
    ['corners', 'quickest cells', '[data-hover=quickest] tbody td', '[data-hover=quickest]'],
    ['braking', 'braking cells', '[data-hover=braking] tbody td', '[data-hover=braking]'],
    ['coasting', 'coasting table', '[data-hover=coasting] tbody td', '[data-hover=coasting]'],
    ['straights', 'straights cells', '[data-hover=straights] tbody td', '[data-hover=straights]'],
    ['straights', 'straights note', '[data-hover=straightsNote]', '[data-hover=straightsNote]'],
    ['perlap', 'per-lap cells', '[data-hover=perlap] tbody td', '[data-hover=perlap] .stats-go'],
    ['bylap', 'by-lap cells', '[data-hover=bylap] tbody td', '[data-hover=bylap] .stats-go'],
    ['sectors', 'sectors cells', '[data-hover=sectors] tbody td', '[data-hover=sectors]'],
    ['splits', 'splits cells', '[data-hover=splits] tbody td', '[data-hover=splits]'],
  ]
  const lastSel = (s) => s.replace(/ tbody td$/, ' tbody tr')
  for (const [id, name, sel, kSel] of T) {
    if (!tabs.includes(id)) { console.log(`${name.padEnd(15)}tab ${id} ABSENT`); continue }
    await tab(id)
    const before = (await chunks()).length
    const m = await mouse(sel)
    const fetched = (await chunks()).slice(before)
    const warm = await mouse(sel, 'first')
    const last = sel.endsWith('tbody td') ? await mouse(lastSel(sel), 'last') : null
    console.log(`${name.padEnd(15)}mouse ${fmtM(m)}${fetched.length ? ` [fetched ${fetched.join(', ')}]` : ''}; warm ${Number.isFinite(warm.ms) ? warm.ms.toFixed(0) : '?'} ms ${warm.st?.on ? 'shown' : 'NOT SHOWN'}` +
      (last ? `; last row/col ${fmtTip(last.st)}` : '') + `; keyboard ${await keyb(id, kSel)}`)
  }

  // (c) a row click under the tooltip: PER LAP, rest on a cell, then click the row button the tip covers
  if (tabs.includes('perlap')) {
    await tab('perlap')
    await park()
    const pt = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-hover=perlap] tbody tr')]
      const r = rows[Math.min(3, rows.length - 1)]
      r.scrollIntoView({ block: 'start' }); window.scrollBy(0, -120)
      const c = r.cells[3].getBoundingClientRect()
      return { x: c.left + 8, y: c.top + c.height / 2 }
    })
    await page.mouse.move(pt.x, pt.y)
    await page.waitForFunction(() => { const t = document.getElementById('stats-hover'); return t && !t.hidden }, null, { timeout: 4000 }).catch(() => {})
    const hit = await page.evaluate(() => {
      const t = document.getElementById('stats-hover')?.getBoundingClientRect()
      if (!t) return null
      for (const b of document.querySelectorAll('[data-hover=perlap] tbody td')) {
        const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
        if (x > t.left && x < t.right && y > t.top && y < t.bottom && !b.closest('tr').classList.contains('current'))
          return { x, y, lap: parseInt(b.closest('tr').querySelector('.stats-go').textContent, 10), under: document.elementFromPoint(x, y) === b }
      }
      return { none: true }
    })
    if (hit && !hit.none) {
      const c0 = await page.evaluate(() => document.querySelector('.slot-video video')?.currentTime)
      await page.mouse.click(hit.x, hit.y)
      await page.waitForTimeout(800)
      const st = await page.evaluate(() => ({ sel: parseInt(document.querySelector('section.laps tr.sel td')?.textContent ?? '', 10), c: document.querySelector('.slot-video video')?.currentTime }))
      await pauseAll(page)
      console.log(`click under:   the cell under the tooltip (another row's) is the hit target: ${hit.under}; its lap selected: ${st.sel === hit.lap}; video moved: ${st.c !== c0}`)
    } else console.log(`click under:   ${hit ? 'the tooltip covers no other row button' : 'NO tooltip'}`)

    // (d) the sweep: rest on the first cell (the tip up), then cross every body cell of PER LAP
    await park()
    const cells = await page.$$eval('[data-hover=perlap] tbody tr', (trs) => trs.map((tr) => tr.cells.length))
    await mouse('[data-hover=perlap] tbody td', 'first').catch(() => {})
    const p0 = await page.evaluate(() => { const r = document.querySelector('[data-hover=perlap] tbody td').getBoundingClientRect(); return { x: r.left + 8, y: r.top + r.height / 2 } })
    await page.mouse.move(p0.x, p0.y); await page.waitForTimeout(700)
    const m0 = await page.evaluate(() => { window.__ev = []; window.__lt2 = []; window.__cls = 0; return performance.now() })
    const w0 = Date.now()
    let n = 0
    for (let r = 0; r < cells.length; r++) {
      for (let c = 1; c < cells[r]; c++) {
        const q = await page.evaluate(([r, c]) => {
          const el = document.querySelectorAll('[data-hover=perlap] tbody tr')[r].cells[c]
          el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          const b = el.getBoundingClientRect()
          return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
        }, [r, c])
        await page.mouse.move(q.x, q.y)
        n++
      }
    }
    const sw = await page.evaluate((m0) => ({ ms: performance.now() - m0, ev: window.__ev, lt: window.__lt2, cls: window.__cls, tip: !document.getElementById('stats-hover')?.hidden }), m0)
    const slow = sw.ev.reduce((a, e) => (e[1] > (a?.[1] ?? -1) ? e : a), null)
    console.log(`sweep:         PER LAP ${cells.length} rows, ${n} cells crossed in ${((Date.now() - w0) / 1000).toFixed(1)} s (node-driven); events ≥16 ms: ${sw.ev.length}` +
      `${slow ? `, slowest ${slow[0]} ${slow[1].toFixed(0)} ms` : ''}; long tasks ${sw.lt.length}${sw.lt.length ? ` (max ${Math.max(...sw.lt.map((x) => x[1])).toFixed(0)} ms)` : ''}; CLS ${sw.cls.toFixed(4)}; tip still up ${sw.tip}`)
    // the in-page cost of one cell's text: the controller's textOf over every cell (via a pointerover replay)
  }
  const cls = await page.evaluate(() => window.__cls)
  console.log(`hovers CLS:    ${cls.toFixed(4)} since the sweep; chunks fetched: ${(await chunks()).join(', ')}`)
  page.off('console', onCon); page.off('pageerror', onErr)
  console.log(`hovers errors: ${errs.length}${errs.length ? `: ${errs.slice(0, 3).join(' | ')}` : ''}`)

  // (e) 360 px, a touch context: the page scrolls sideways on no tab; taps show the tooltip inside
  // the viewport (the trust card, a tile, every table's last row's last cell); a second tap hides it
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true })
  await ctx.addInitScript(stub)
  const p = await ctx.newPage()
  const e2 = []
  p.on('pageerror', (e) => e2.push(e.message.slice(0, 120))); p.on('console', (m) => m.type() === 'error' && e2.push(m.text().slice(0, 120)))
  await p.goto(`${url}/?perf`); await p.waitForTimeout(500)
  await p.setInputFiles('#file', files)
  await p.waitForSelector('section.laps tbody tr', { timeout: 60000 })
  await p.waitForFunction(() => window.__pacerPerf()['g-late'] !== undefined, null, { timeout: 30000 }).catch(() => {})
  for (let n = 1; n <= 2; n++) {
    await p.click('.sector-ctl button:has-text("Add sector")').catch(() => {})
    await p.waitForFunction((w) => (document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0) >= w, n, { timeout: 10000 }).catch(() => {})
  }
  await p.evaluate(() => { const d = document.querySelector('details.stats'); if (d && !d.open) d.querySelector('summary').click() })
  await p.waitForSelector('#stats-tab-trust', { timeout: 10000 }).catch(() => {})
  const tabs2 = await p.$$eval('.stats-tabs [role=tab]', (b) => b.map((x) => x.id.replace('stats-tab-', '')))
  const tip2 = () => p.evaluate(() => {
    const t = document.getElementById('stats-hover')
    if (!t || t.hidden) return { on: false }
    const r = t.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight
    const pinned = getComputedStyle(t).position === 'absolute'
    return { on: true, len: t.textContent.trim().length, inside: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5,
      over: Math.round(Math.max(0, r.bottom - vh, r.right - vw, -r.left, -r.top)), h: Math.round(r.height), vh, pinned,
      reach: pinned && r.top >= -0.5 && r.left >= -0.5 && r.right <= vw + 0.5 && r.bottom + scrollY <= document.documentElement.scrollHeight + 1 }
  })
  const tapOn = async (sel, last) => {
    const q = await p.evaluate(([sel, last]) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length)
      if (!all.length) return null
      let el = all[last ? all.length - 1 : 0]
      if (last && el.tagName === 'TR') el = el.cells[el.cells.length - 1]
      const box = el.closest('.stats-scroll')
      if (box && last) box.scrollLeft = box.scrollWidth
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      const r = el.getBoundingClientRect()
      return { x: Math.min(r.left + r.width / 2, document.documentElement.clientWidth - 2), y: r.top + Math.min(r.height / 2, 20) }
    }, [sel, last])
    if (!q) return 'no element'
    await p.waitForTimeout(150)
    await p.touchscreen.tap(q.x, q.y)
    await p.waitForTimeout(250)
    const st = await tip2()
    await p.touchscreen.tap(q.x, q.y)
    await p.waitForTimeout(200)
    return `${fmtTip(st)}; second tap hides ${!(await tip2()).on}`
  }
  const narrow = [], taps = []
  for (const id of tabs2) {
    await p.evaluate((id) => document.getElementById(`stats-tab-${id}`)?.click(), id)
    await p.waitForTimeout(300)
    narrow.push(await p.evaluate((id) => { const cw = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth; return `${id} ${sw > cw ? `SCROLLS ${sw - cw}px` : 'ok'}` }, id))
    const sels = T.filter(([t]) => t === id).map(([, name, sel]) => [name, sel])
    if (id === 'trust') sels.push(['trust card', '[data-hover=trust]'])
    for (const [name, sel] of sels) taps.push(`${name}: ${await tapOn(sel.endsWith('tbody td') ? lastSel(sel) : sel, sel.endsWith('tbody td'))}`)
  }
  console.log(`360 px scroll: ${narrow.join('; ')}`)
  for (const t of taps) console.log(`360 px tap:    ${t}`)
  console.log(`360 px errors: ${e2.length}${e2.length ? `: ${e2.slice(0, 3).join(' | ')}` : ''}`)
  await ctx.close()
}

/** WEB-81 (--tab-open): each Stats tab opened 30 times (click → the frame after), at 1× and 4× CPU. */
async function tabOpenStep(page) {
  await pauseAll(page)
  for (let n = 1; n <= 2 && !(await page.$('#stats-tab-splits')); n++) {
    await page.click('.sector-ctl button:has-text("Add sector")').catch(() => {})
    await page.waitForFunction((w) => (document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0) >= w, n, { timeout: 10000 }).catch(() => {})
  }
  if (!(await page.evaluate(() => document.querySelector('details.stats')?.open))) await page.click('details.stats > summary')
  await page.waitForSelector('.stats-tabs [role=tab]', { timeout: 10000 })
  const tabs = await page.$$eval('.stats-tabs [role=tab]', (b) => b.map((x) => x.id.replace('stats-tab-', '')))
  const cdp = await page.context().newCDPSession(page)
  for (const rate of [1, 4]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    const out = []
    for (const id of tabs) {
      const other = tabs.find((t) => t !== id)
      const ms = []
      for (let k = 0; k < 30; k++) {
        await page.evaluate((o) => document.getElementById(`stats-tab-${o}`)?.click(), other)
        await page.waitForTimeout(30)
        ms.push(await page.evaluate((id) => new Promise((res) => {
          const t0 = performance.now()
          document.getElementById(`stats-tab-${id}`).click()
          requestAnimationFrame(() => setTimeout(() => res(performance.now() - t0)))
        }), id))
      }
      out.push(`${id} ${med(ms).toFixed(1)} (${Math.max(...ms).toFixed(0)})`)
    }
    console.log(`tab open ${rate}×:   median (max) of 30, ms: ${out.join(', ')}`)
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
}

/** WEB-63 --modes (the header): the map line, Quickest passes, and play with everything on. */
async function modesStep(browser, page, extra) {
  const pctl = (a, q) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(q * (b.length - 1)))] : NaN }
  const pause = () => page.evaluate(() => { for (const v of document.querySelectorAll('video')) if (!v.paused) v.pause() })
  const selN = () => page.evaluate(() => parseInt(document.querySelector('section.laps tr.sel td')?.textContent ?? '', 10))
  // Per-canvas draw time: drawImage (the marker blit), stroke and fill, by the canvas's aria-label.
  const wrapDraw = () => page.evaluate(() => {
    window.__draw = {}
    const P = CanvasRenderingContext2D.prototype
    for (const f of ['drawImage', 'stroke', 'fill', 'fillRect', 'clearRect']) {
      const o = P[f]
      P[f] = function (...a) {
        const t = performance.now(); const r = o.apply(this, a); const d = performance.now() - t
        const el = this.canvas
        const k = el.closest?.('.slot-map') ? 'map' : (el.getAttribute?.('aria-label') ?? 'offscreen').split(/[,:(]/)[0].slice(0, 28)
        const w = (window.__draw[k] ??= { calls: 0, ms: 0, blit: [] })
        w.calls++; w.ms += d
        if (f === 'drawImage' && el.closest?.('.slot-map')) w.blit.push(d)
        return r
      }
    }
  })
  await wrapDraw()
  await pause()
  const lapN = await selN()
  const want = extra?.mapline?.cases?.real?.[String(lapN)] ?? null
  // (1) each mode: pick → the map's layer rebuilt in the change event, then the frame it shows in
  const ORDER = ['speed', 'delta', 'delta_rate', 'grip', 'brake_throttle', 'elevation', 'off']
  const rows = []
  for (const m of ORDER) {
    const ms = []
    let got = null
    for (let k = 0; k < 10; k++) {
      const to = k % 2 ? 'off' : m
      if (m === 'off' && k % 2) continue
      const r = await page.evaluate((to) => new Promise((res) => {
        const sel = document.querySelector('.line-ctl select')
        if (sel.value === to) { sel.value = to === 'speed' ? 'off' : 'speed'; sel.dispatchEvent(new Event('change', { bubbles: true })) }
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const t0 = performance.now()
          sel.value = to
          sel.dispatchEvent(new Event('change', { bubbles: true }))
          const sync = performance.now() - t0
          requestAnimationFrame(() => setTimeout(() => {
            const c = document.querySelector('.slot-map canvas'), key = document.querySelector('.line-key')
            res({ sync, frame: performance.now() - t0, buckets: c?.dataset.lineBuckets ?? null,
              legend: key?.dataset.lineLegend ?? null, shown: !!key && key.getBoundingClientRect().width > 0, opt: sel.selectedOptions[0]?.disabled })
          }))
        }))
      }), to)
      if (to === m) { ms.push(r.frame); got = { ...r, sync: r.sync } }
    }
    await page.waitForTimeout(150)
    const w = want?.[m]
    const wantLegend = w ? (w.status === 'painted' ? `${w.loText}|${w.hiText}` : w.status === 'hint' ? 'hint' : null) : undefined
    const wantB = w?.status === 'painted' ? new Set([...w.buckets].filter((c) => c !== '-')).size : 0
    const eq = m === 'off' ? (got.buckets === '0' && got.legend === null) : w === undefined ? null
      : (got.legend === wantLegend && Number(got.buckets) === wantB)
    rows.push(`${m} ${got.buckets} buckets, legend ${got.shown ? 'shown' : 'none'}, pick → frame median ${med(ms).toFixed(1)} max ${Math.max(...ms).toFixed(1)} ms (sync ${got.sync.toFixed(1)})${eq === null ? '' : eq ? ', = desktop' : ', ≠ DESKTOP'}`)
  }
  console.log(`line modes:    lap ${lapN}: ${rows.join('; ')}`)

  // (2) the setMarker blit while a coloured lap plays (Grip)
  await page.selectOption('.line-ctl select', 'grip')
  const nRows = await page.$$eval('section.laps tbody tr', (t) => t.length)
  const playRow = Math.max(1, Math.round(nRows / 2))
  await (await page.$$('section.laps tbody tr'))[playRow - 1].click()
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
  await page.evaluate(() => { window.__draw.map = { calls: 0, ms: 0, blit: [] } })
  await page.waitForTimeout(5000)
  const blit = await page.evaluate(() => window.__draw.map?.blit ?? [])
  console.log(`marker blit:   5 s of play, Grip on: ${blit.length} map blits, median ${med(blit).toFixed(2)} p95 ${pctl(blit, 0.95).toFixed(2)} max ${Math.max(...blit).toFixed(2)} ms`)
  await pause()
  // (3) the mode kept over a fresh drop of the same files
  await page.waitForTimeout(800)
  await page.reload(); await page.waitForTimeout(500)
  await dropOnce(browser, page)
  await page.waitForTimeout(500)
  await wrapDraw()
  console.log(`mode kept:     after a fresh drop of the same files the line reads ${JSON.stringify(await page.$eval('.line-ctl select', (e) => e.value))} (picked "grip")`)

  // (4) Quickest passes: no line, then Add sector 1..4
  await page.evaluate(() => { const d = document.querySelector('details.stats'); if (d) d.open = true })
  await page.click('#stats-tab-corners').catch(() => {})
  await page.waitForTimeout(300)
  const states = extra?.quickest?.sessions?.real ?? []
  const readQ = () => page.evaluate(() => {
    const rows = [...document.querySelectorAll('table.stats-quickest tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\s*[↰↱]\s*$/, '').trim()))
    const cap = document.querySelector('#stats-cap-quickest')?.textContent ?? ''
    return { rows, level: document.querySelector('.stats-level')?.textContent ?? null, cap }
  })
  const cmpQ = (label, got) => {
    const st = states.find((x) => x.label === label)
    if (!st) return `${label}: ${got.rows.length} rows (no oracle)`
    let cells = 0, bad = 0
    st.rows.forEach((r, i) => r.cells.forEach((c, k) => { cells++; if ((got.rows[i]?.[k] ?? '').replace(/\s+/g, ' ') !== c.replace(/\s+/g, ' ')) bad++ }))
    const stars = got.rows.filter((r) => r[1]?.endsWith('★')).length
    const legend = got.level === st.level && (!st.notCounted || got.cap.includes(st.notCounted))
    return `${label}: ${got.rows.length} rows (desktop ${st.rows.length}), ${stars} ★, ${cells - bad}/${cells} cells equal, legend + not-counted ${legend ? 'equal' : 'DIFFER'}`
  }
  const qOut = [cmpQ('no lines', await readQ())]
  for (let n = 1; n <= 4; n++) {
    await page.click('.sector-ctl button:has-text("Add sector")')
    await page.waitForFunction((w) => document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length === w, n, { timeout: 10000 })
    await page.waitForTimeout(600)
    await page.click('#stats-tab-corners').catch(() => {})
    qOut.push(cmpQ(`even ${n}`, await readQ()))
  }
  console.log(`quickest:      ${qOut.join('; ')}`)
  // a row click: the lap it names selected, the video's first frame there; again: the cycle text
  const pick = await page.evaluate(() => [...document.querySelectorAll('table.stats-quickest tbody tr')].findIndex((tr) => /\d/.test(tr.children[2]?.textContent ?? '') && !tr.querySelector('button[disabled]')))
  if (pick >= 0) {
    const rowLap = await page.evaluate((i) => Number(document.querySelectorAll('table.stats-quickest tbody tr')[i].children[2].textContent.trim()), pick)
    const t = []
    for (let k = 0; k < 2; k++) {
      await pause()
      const r = await page.evaluate((i) => new Promise((res) => {
        const v = document.querySelector('.slot-video video')
        const t0 = performance.now()
        let done = false
        v.requestVideoFrameCallback(() => { if (!done) { done = true; res({ ms: performance.now() - t0 }) } })
        document.querySelectorAll('table.stats-quickest tbody tr')[i].querySelector('button.stats-go').click()
        setTimeout(() => { if (!done) { done = true; res({ ms: NaN }) } }, 3000)
      }), pick)
      await page.waitForTimeout(300)
      const st = await page.evaluate((i) => ({ sel: parseInt(document.querySelector('section.laps tr.sel td')?.textContent ?? '', 10), m: window.__pacerMarkerIdx?.(),
        level: document.querySelectorAll('table.stats-quickest tbody tr')[i].children[3].textContent.trim() }), pick)
      t.push({ ...r, ...st })
    }
    const st = states.find((x) => x.label === 'even 4')
    const wantCycle = st?.rows[pick]?.cycle ?? []
    const okCycle = wantCycle.length < 2 || t[1].level === wantCycle[1]
    console.log(`quickest row:  row ${pick + 1} (lap ${rowLap}): click 1 → lap ${t[0].sel} selected (${t[0].sel === rowLap ? 'the row\'s' : 'NOT the row\'s'}), first frame ${t[0].ms.toFixed(0)} ms; ` +
      `click 2 → lap ${t[1].sel}, first frame ${t[1].ms.toFixed(0)} ms, Level with text ${okCycle ? '= desktop cycle' : '≠ DESKTOP cycle'} (${wantCycle.length} steps)`)
  } else console.log('quickest row:  NO clickable row')

  // (5) everything on: Grip + 4 lines + a reference (C) + Stats open; 10 s of play
  const valid = await page.$$eval('section.laps tbody tr', (trs) => trs.map((tr, i) => (tr.classList.contains('invalid') || tr.classList.contains('fastest') ? -1 : i)).filter((i) => i >= 0))
  await (await page.$$('section.laps tbody tr'))[valid[Math.floor(valid.length / 2)]].click()
  await page.waitForFunction(() => { const p = window.__pacerPerf(); return p['first-frame'] > p.play }, null, { timeout: 15000 })
  await pause()
  await page.locator('section.laps table').focus()
  await page.keyboard.press('c')
  await page.waitForFunction(() => document.querySelectorAll('.slot-video video').length >= 2, null, { timeout: 10000 }).catch(() => {})
  await page.waitForTimeout(800)
  const on = await page.evaluate(() => ({ mode: document.querySelector('.line-ctl select')?.value, lines: document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length ?? 0,
    chip: !!document.querySelector('.vs-chip'), stats: !!document.querySelector('details.stats[open]'), panes: document.querySelectorAll('.slot-video video').length }))
  await page.keyboard.press('Space')
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    window.__ft = []; window.__lt = []; window.__run = true
    for (const v of Object.values(window.__draw)) { v.calls = 0; v.ms = 0; v.blit = [] }
    let last = performance.now()
    const tick = (t) => { window.__ft.push(t - last); last = t; if (window.__run) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration) }).observe({ type: 'longtask' }) } catch {}
  })
  const q = () => page.evaluate(() => [...document.querySelectorAll('.slot-video video')].map((v) => { const k = v.getVideoPlaybackQuality(); return { d: k.droppedVideoFrames, n: k.totalVideoFrames, t: v.currentTime, p: v.paused } }))
  const q0 = await q(), m0 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  await page.waitForTimeout(10000)
  const q1 = await q(), m1 = await page.evaluate(() => window.__pacerMarkerIdx?.())
  const r = await page.evaluate(() => { window.__run = false; return { ft: window.__ft.slice(2), lt: window.__lt, draw: window.__draw } })
  await pause()
  console.log(`all on:        line ${on.mode}, ${on.lines} sector lines, reference ${on.chip}, Stats open ${on.stats}, ${on.panes} panes`)
  console.log(`10 s all on:   ` + q1.map((b, i) => `pane ${'AB'[i]}: ${b.n - (q0[i]?.n ?? 0)} frames, ${b.d - (q0[i]?.d ?? 0)} dropped, advanced ${(b.t - (q0[i]?.t ?? 0)).toFixed(2)} s, paused=${b.p}`).join('; ') +
    `; marker ${m0} → ${m1}`)
  console.log(`frames:        ${r.ft.length} rAF, p50 ${pctl(r.ft, 0.5).toFixed(1)} p95 ${pctl(r.ft, 0.95).toFixed(1)} max ${Math.max(...r.ft).toFixed(1)} ms, ${r.ft.filter((x) => x > 25).length} over 25 ms; long tasks ${r.lt.length}${r.lt.length ? ` (max ${Math.max(...r.lt).toFixed(0)} ms)` : ''}`)
  console.log(`draw / canvas: ` + Object.entries(r.draw).filter(([, v]) => v.calls).map(([k, v]) => `${k} ${v.calls} calls ${v.ms.toFixed(0)} ms (${(v.ms / Math.max(1, r.ft.length)).toFixed(2)} ms/frame)`).join('; '))
}

// ---- WEB-101: --features ---------------------------------------------------------------------------
const stat = (a) => `median ${med(a).toFixed(0)} max ${Math.max(...a).toFixed(0)}`
let failed = 0
/** One check's line. `detail` carries counts, ms, bytes and equal / not equal only. */
const verdict = (name, pass, detail) => {
  if (!pass) failed++
  console.log(`${pass ? 'pass' : 'FAIL'}  ${name}: ${detail}`)
}

async function featuresAll(browser, url) {
  const ctx = persistent ?? await browser.newContext({ viewport: { width: 1400, height: 900 } })
  // Safari and Firefox have no save picker: there the report is a download, as it is for a user.
  if (browserName === 'chrome') await ctx.addInitScript(stub)
  await ctx.addInitScript(() => {
    // The summary is counted here and goes no further: a headless browser may share the machine's clipboard.
    if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { window.__copied = t.split('\n').length }
    window.__long = []
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ entryTypes: ['longtask'] })
    else window.__long = null
  })
  const page = guardWaits(ctx.pages()[0] ?? await ctx.newPage())
  let errors = 0
  const outside = []
  page.on('pageerror', (e) => { errors++; console.error('page error:', e.name, e.message.split('\n')[0]) })
  page.on('request', (r) => { if (!/^(blob:|data:)/.test(r.url()) && new URL(r.url()).origin !== url) outside.push(1) })
  const open = async () => {
    await page.goto(`${url}/?perf&x=${Date.now()}`)
    await page.waitForTimeout(500)
    await dropOnce(browser, page)
    await page.waitForFunction(() => window.__pacerProxy?.sync?.()?.session.stats, null, { timeout: 30000 })
  }
  await open()
  const steps = { report: reportFeature, copy: copyFeature, slow: slowFeature, compare: compareFeature, share: shareFeature, vertical: verticalFeature, session: sessionFeature }
  for (const f of features) {
    if (!steps[f]) throw new Error(`--features ${f}: one of ${Object.keys(steps).join(', ')}`)
    try { await steps[f](page, open, url) } catch (e) { verdict(f, false, `stopped: ${String(e.message).split('\n')[0].slice(0, 200)} (at ${String(e.stack).match(/journey\.mjs:\d+/)?.[0]})`) }
  }
  verdict('page', !errors && !outside.length, `${errors} page errors, ${outside.length} requests beyond the origin`)
  if (!persistent) await ctx.close()
  if (failed) code = 1
}

/** The Stats page opened, its report controls there. */
async function statsOpen(page) {
  await page.evaluate(() => { const d = document.querySelector('details.stats'); if (!d.open) d.querySelector('summary').click() })
  await page.waitForSelector('[data-report="save"]', { timeout: 30000 })
}

async function reportFeature(page) {
  await statsOpen(page)
  await pauseAll(page)
  let file = null
  const save = async () => {
    const down = browserName === 'chrome' ? null : page.waitForEvent('download', { timeout: 60000 })
    await page.evaluate(() => { if (window.__long) window.__long.length = 0; window.__pacerReportDoc = undefined })
    const t0 = Date.now()
    await page.click('[data-report="save"]')
    await page.waitForFunction(() => window.__pacerReportDoc || /failed/.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 60000 })
    if (down) file = await (await down).path()   // Playwright's own temp dir, gone with the context
    const wall = Date.now() - t0
    await page.waitForTimeout(150)
    return { wall, ...(await page.evaluate(() => ({ doc: window.__pacerReportDoc, long: window.__long && Math.max(0, ...window.__long), said: /^exported /.test(document.querySelector('[data-report="said"]').textContent) }))) }
  }
  const got = [await save(), await save(), await save()]
  verdict('report written', got.every((g) => g.said && g.doc), `click → written ${got.map((g) => `${g.wall} ms (${g.doc?.ms.toFixed(0)} in the page)`).join(', ')}; ${got[0].doc?.bytes} bytes`)
  verdict('report long tasks', got.every((g) => g.long === null || g.long <= 200), got[0].long === null ? 'not measurable in this browser' : `longest ${got.map((g) => g.long.toFixed(0)).join(', ')} ms (≤ 200)`)
  const html = file ? (await import('node:fs')).readFileSync(file, 'utf8') : await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle(window.__savedAs)).getFile()).text())
  const alone = await page.context().newPage()
  let asks = 0, errs = 0
  await alone.route('**/*', (r) => { asks++; return r.abort() })
  alone.on('request', (r) => { if (!r.url().startsWith('data:')) asks++ })
  alone.on('pageerror', () => errs++)
  await alone.setContent(html, { waitUntil: 'load' })
  const seen = await alone.evaluate(async () => {
    const imgs = []
    for (const i of document.images) {
      const ok = await i.decode().then(() => true, () => false)
      const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight
      const g = c.getContext('2d'); g.drawImage(i, 0, 0)
      const d = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer), n = new Map()
      for (const v of d) n.set(v, (n.get(v) ?? 0) + 1)
      imgs.push({ ok, size: `${i.naturalWidth}x${i.naturalHeight}@${i.getAttribute('width')}`, ink: 1 - Math.max(...n.values()) / d.length })
    }
    return { imgs, heads: [...document.querySelectorAll('h2')].map((h) => h.textContent.replace(/\d+/g, '#')),
      outside: document.querySelectorAll('script, link, iframe, [href], [src]:not([src^="data:"])').length }
  })
  await alone.close()
  verdict('report alone', !asks && !errs && !seen.outside, `${asks} requests, ${seen.outside} outside references, ${errs} page errors, the network blocked`)
  // on an unverified track the desktop leaves the lap card and the strip out
  const named = await page.evaluate(() => !window.__pacerProxy.sync().session.track.provisional)
  verdict('report pictures', seen.imgs.map((i) => i.size).join() === (named ? '1080x1350@360,960x600@960,960x480@960,1080x1350@540' : '960x600@960,960x480@960') && seen.imgs.every((i) => i.ok && i.ink > 0.02),
    `${seen.imgs.filter((i) => i.ok).length} decode: ${seen.imgs.map((i) => `${i.size} ${(100 * i.ink).toFixed(0)} % drawn`).join(', ')}`)
  console.log(`      report sections: ${seen.heads.length}: ${seen.heads.join(' | ')}`)
}

async function copyFeature(page) {
  await statsOpen(page)
  const ms = [], lines = []
  for (let k = 0; k < 3; k++) {
    await page.evaluate(() => { window.__copied = undefined; window.__pacerReportMs = undefined })
    await page.click('[data-report="copy"]')
    await page.waitForFunction(() => window.__pacerReportMs !== undefined || /could not/.test(document.querySelector('[data-report="said"]').textContent), null, { timeout: 10000 })
    const r = await page.evaluate(() => [window.__pacerReportMs, window.__copied, document.querySelector('[data-report="said"]').textContent])
    ms.push(r[0] ?? NaN); lines.push(/copied/.test(r[2]) ? r[1] : 0)
  }
  verdict('copy stats summary', lines[0] > 0 && lines.every((n) => n === lines[0]), `${lines[0]} lines; ${ms.map((m) => m.toFixed(1)).join(', ')} ms`)
}

async function slowFeature(page) {
  await pauseAll(page)
  const t = await page.evaluate(() => {
    const S = window.__pacerProxy.sync().session, slow = S.stats.slow, trs = [...document.querySelectorAll('section.laps tbody tr')]
    const f = document.querySelector('.slow-find:not([hidden]) span')
    return { notes: slow?.notes.length ?? 0, cued: slow?.notes.filter((n) => n[1]).length ?? 0, foot: f ? Number(/\d+/.exec(f.textContent)?.[0]) : 0,
      cues: trs.flatMap((tr, i) => ([...tr.querySelectorAll('.mark')].some((m) => m.textContent.includes('▼')) ? [i] : [])),
      // a note's words are in the hovers of its own row's Lap and Time cells; the Time cell of any lap may say more (WEB-161)
      ...Object.fromEntries([['lap', 0], ['time', 1]].map(([k, c]) => [k, trs.filter((tr) => { const n = slow?.notes.find((x) => x[0] === parseInt(tr.cells[0].textContent, 10)); return n && tr.cells[c].title.includes(n[2]) }).length])), footTip: !!f?.title,
      rows: trs.length, laps: S.laps.filter((l) => l.valid).length }   // the laps left out are under the table (WEB-161)
  })
  verdict('slow-lap counts', t.cues.length === t.foot && t.cued === t.foot && t.rows === t.laps, `${t.cues.length} ▼ cues, ${t.cued} cued of ${t.notes} notes, the footer says ${t.foot} (${t.rows} rows)`)
  verdict('slow-lap hovers', t.lap === t.notes && t.time === t.notes && (t.footTip || !t.foot), `${t.lap} Lap and ${t.time} Time cells for ${t.notes} notes`)
  if (!t.cues.length) return
  await page.evaluate(() => { document.querySelector('section.laps').scrollTop = 0 })
  const walked = []
  for (let k = 0; k <= t.cues.length; k++) {
    await page.click('.slow-find button')
    await page.waitForTimeout(60)
    walked.push(await page.evaluate(() => [...document.querySelectorAll('section.laps tbody tr')].findIndex((r) => r.getAnimations().length)))
  }
  verdict('slow-lap next ›', JSON.stringify(walked) === JSON.stringify([...t.cues, t.cues[0]]), `${walked.length} presses reach ${new Set(walked).size} of ${t.cues.length} cue rows, ${walked.at(-1) === t.cues[0] ? 'then wrap' : 'NO wrap'}`)
  const ms = [], moved = [], off = [], aim = []
  let rings = 0, chapter = 0
  for (const i of t.cues) {
    await page.evaluate(() => {
      window.__first = null
      const S = window.__pacerProxy.sync()
      let at = 0
      addEventListener('click', () => { at = performance.now() }, { once: true, capture: true })
      const un = S.onFrame((_, tm) => { if (at && !S.firstFrameAim && !S.seekBusy && !S.loading && !window.__first) { window.__first = { ms: performance.now() - at, t: tm }; un() } })
    })
    await page.locator(`section.laps tbody tr:nth-child(${i + 1}) .mark`, { hasText: '▼' }).click()
    await page.waitForFunction(() => window.__first, null, { timeout: 15000 })
    const r = await page.evaluate((k) => {
      const P = window.__pacerProxy.sync(), s = P.session, lap = parseInt(document.querySelectorAll('section.laps tbody tr')[k].cells[0].textContent, 10), note = s.stats.slow.notes.find((n) => n[0] === lap), ring = document.querySelectorAll('.corner-ring')
      const c = document.querySelector('.slot-map canvas'), q = ring[0]?.getBoundingClientRect(), m = c.getBoundingClientRect(), cor = s.corners.list.find((x) => `C${x.n}` === ring[0]?.dataset.corner), p = cor && c.__map.toPx(cor.x, cor.y)
      return { ...window.__first, ringed: ring.length === 1 && ring[0].dataset.corner === /C\d+/.exec(note[1])[0], off: p ? Math.hypot(q.x + q.width / 2 - m.x - p[0], q.y + q.height / 2 - m.y - p[1]) : NaN,
        aim: window.__first.t - note[4][0], sel: document.querySelector('section.laps tr.sel') === document.querySelectorAll('section.laps tbody tr')[k],
        ch: s.raw.chapterMediaStartS.filter((x) => x <= note[4][0]).length }
    }, i)
    ms.push(r.ms); off.push(r.off); aim.push(r.aim)
    if (r.ringed && r.sel) rings++
    if (chapter && r.ch !== chapter) moved.push(r.ms)
    chapter = r.ch
    await page.waitForTimeout(400)
  }
  verdict('slow-lap cue clicks', Math.max(...ms) < 300 && Math.max(...aim.map(Math.abs)) < 0.12, `${ms.length} clicks, first frame ${stat(ms)} ms (${moved.length} change chapter${moved.length ? `: ${stat(moved)}` : ''}); within ${(1000 * Math.max(...aim.map(Math.abs))).toFixed(0)} ms of the pass's start`)
  verdict('slow-lap ring', rings === ms.length && Math.max(...off) < 1, `${rings} of ${ms.length} drawn on the lap selected, at most ${Math.max(...off).toFixed(2)} px off the corner`)
  await pauseAll(page)
}

/** RSS of this run's own Chrome by process type (ps, the children of the one on --profile). A hardware
 *  codec's surfaces are not all in it. */
async function rss() {
  if (!persistent) return null
  const { execFileSync } = await import('node:child_process')
  const all = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean)
  const main = all.find((m) => m[4].includes(`--user-data-dir=${profileDir}`) && !m[4].includes('--type='))
  if (!main) return null
  const out = { browser: main[3] / 1024, renderer: 0, gpu: 0 }
  for (const m of all) if (m[2] === main[1]) { if (m[4].includes('--type=renderer')) out.renderer = Math.max(out.renderer, m[3] / 1024); if (m[4].includes('--type=gpu')) out.gpu = m[3] / 1024 }
  return out
}
/** Samples memory twice a second until stopped: MB at the start and at the peak. */
async function sampler(page) {
  const cdp = browserName === 'chrome' ? await page.context().newCDPSession(page) : null
  await cdp?.send('Performance.enable')
  const one = async () => ({ heap: cdp ? (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576 : NaN, ...(await rss()) })
  const first = await one(), peak = { ...first }
  let on = true
  const loop = (async () => { while (on) { const m = await one(); for (const k of Object.keys(m)) peak[k] = Math.max(peak[k] ?? 0, m[k]); await new Promise((r) => setTimeout(r, 500)) } })()
  return async () => { on = false; await loop; await cdp?.detach(); return `peak (before) MB: ${Object.keys(peak).map((k) => `${k === 'heap' ? 'page JS heap' : `${k} RSS`} ${peak[k].toFixed(0)} (${(first[k] ?? NaN).toFixed(0)})`).join(', ')}` }
}

/** An OPFS file (`path`, under `dir` when given) copied to --keep-export's `name`, 8 MB at a time. */
async function copyOut(page, dir, path, name) {
  const { writeFileSync, appendFileSync } = await import('node:fs')
  const { join } = await import('node:path')
  const out = join(keepExport, name)
  writeFileSync(out, '')
  for (let at = 0; ; at += 8 << 20) {
    const b64 = await page.evaluate(async ([d, p, from]) => {
      let h = await navigator.storage.getDirectory()
      if (d) h = await h.getDirectoryHandle(d)
      const b = (await (await h.getFileHandle(p)).getFile()).slice(from, from + (8 << 20))
      if (!b.size) return ''
      return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(b) })
    }, [dir, path, at])
    if (!b64) return out
    appendFileSync(out, Buffer.from(b64, 'base64'))
  }
}

/** ffprobe's facts of a written video: its streams, and the spacing of its frames' timestamps. */
async function videoFacts(file) {
  const { execFileSync } = await import('node:child_process')
  const run = (...a) => JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-of', 'json', ...a, file], { encoding: 'utf8', maxBuffer: 1 << 28 }))
  const p = run('-count_frames', '-show_streams', '-show_format')
  const v = p.streams.find((s) => s.codec_type === 'video'), a = p.streams.find((s) => s.codec_type === 'audio')
  const pts = run('-select_streams', 'v', '-show_entries', 'packet=pts_time').packets.map((x) => Number(x.pts_time)).sort((x, y) => x - y)
  const gaps = pts.slice(1).map((t, i) => t - pts[i])
  return { codec: v.codec_name, w: v.width, h: v.height, frames: Number(v.nb_read_frames), dur: Number(v.duration), fps: 1 / med(gaps), pts, gap: gaps.reduce(([lo, hi], g) => [Math.min(lo, g), Math.max(hi, g)], [Infinity, 0]), // (an hour is too many to spread)
   
    audio: a?.codec_name ?? 'NONE', audioOff: a ? Number(a.duration) - Number(v.duration) : NaN,
    others: p.streams.length - (a ? 2 : 1), bytes: Number(p.format.size) }
}

/** Which source frame a written frame shows, in frames off the one expected (0: that one), matched by
 *  picture among the ±6 around it. `crop` keeps the burned-in text and the other pane out of it. */
async function sourceOffset(file, pts, crop, localT, src, srcFps, theirCrop = 'crop=iw:ih*0.4:0:ih*0.3') {
  const { execFileSync } = await import('node:child_process')
  const { join, dirname } = await import('node:path')
  const W = 192, H = 48
  const grab = (f, from, n, vf) => {
    const b = execFileSync(join(dirname(ffprobe), 'ffmpeg'), ['-nostdin', '-v', 'error', '-ss', Math.max(0, from).toFixed(6), '-i', f, '-frames:v', String(n), '-an', '-vf', `${vf},scale=${W}:${H}:flags=area,format=gray`, '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1'], { maxBuffer: 1 << 26 })
    return Array.from({ length: b.length / (W * H) }, (_, i) => b.subarray(i * W * H, (i + 1) * W * H))
  }
  const [mine] = grab(file, pts - 0.004, 1, crop)
  const theirs = grab(src, localT - 6.5 / srcFps, 13, theirCrop)
  // Means taken out: two scalers and an encode apart, the light may differ, the picture may not.
  const err = theirs.map((x) => { let s = 0, d = 0; for (let i = 0; i < x.length; i++) d += x[i] - mine[i]; d /= x.length; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - mine[i] - d); return s / x.length })
  return err.indexOf(Math.min(...err)) - 6
}

/** The recording's facts the video checks need; they stay in this process. */
/** The lap on each row of the table: not every lap has one, the laps left out are told under it (WEB-161). */
const rowNs = (page) => page.$$eval('section.laps tbody tr', (r) => r.map((x) => parseInt(x.querySelector('td').textContent, 10)))
const lapsOf = (page) => page.evaluate(() => {
  const s = window.__pacerProxy.sync().session
  return { fastest: s.summary.fastestN, starts: Array.from(s.raw.chapterMediaStartS), laps: s.laps.map((l) => ({ n: l.n, valid: l.valid, timeS: l.timeS, a: l.startMediaT, b: l.endMediaT })) }
})
const srcFpsOf = async () => {
  const { execFileSync } = await import('node:child_process')
  const [a, b] = execFileSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', files[0]], { encoding: 'utf8' }).trim().split('/').map(Number)
  return a / b
}

/** WEB-180: the whole recording as one video: how long, how much memory (each Chrome process's highest RSS, sampled twice a second;
 *  GPU counts the decoded frames), and the file read back: every frame there, evenly spaced, the sound as long as the picture. */
async function sessionFeature(page) {
  await page.waitForSelector('.export[data-export]')
  if (!(await page.$('.export details[open]'))) await page.click('.export summary')
  await page.waitForSelector('[data-scopes]')
  await page.selectOption('[data-scope=what]', 'session')
  console.log(`      it says: ${await page.$eval('[data-scope=cost]', (e) => e.textContent.trim())}`)
  const S = await page.evaluate(() => { const r = window.__pacerProxy.sync().session.raw; return { starts: Array.from(r.chapterMediaStartS), durs: Array.from(r.chapterDurationS) } })
  const secs = S.starts.at(-1) + S.durs.at(-1), wait = Math.max(600e3, secs * 1500)
  const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[export]'), timeout: wait }).catch(() => null)
  const stop = await sampler(page), t0 = Date.now()
  await page.click('[data-scope=go]')
  await page.waitForSelector('[data-export=saved], [data-export=error]', { timeout: wait })
  const wall = (Date.now() - t0) / 1000, mem = await stop(), err = await page.$('[data-export=error] [role=alert]')
  if (err) return verdict('whole recording', false, `the export says: ${(await err.textContent()).replace(/G[A-Z]\d{6}\.MP4/gi, '<file>').slice(0, 200)}`)
  const frames = Number(/: (\d+) frames/.exec((await said)?.text() ?? '')?.[1])
  verdict('whole recording', frames > 0, `${(secs / 60).toFixed(1)} min of ${S.starts.length} chapter(s), ${frames} frames in ${wall.toFixed(0)} s = ${(secs / wall).toFixed(2)}× real time`)
  console.log(`      memory: ${mem}`)
  const name = await page.evaluate(() => window.__savedAs)
  if (keepExport && ffprobe) {
    const v = await videoFacts(await copyOut(page, null, name, 'session.mp4')), step = 1 / v.fps
    verdict('whole recording file', v.codec === 'h264' && v.frames === frames && Math.abs(v.dur - secs) < 0.1 + step && v.gap[0] > step / 2 && v.gap[1] < step * 2.5 && Math.abs(v.audioOff) < 0.1,
      `${v.codec} ${v.w}×${v.h}, ${v.frames - frames} frames off; ${(v.bytes / 1e9).toFixed(2)} GB; ${v.dur.toFixed(2)} s of ${secs.toFixed(2)}; steps ${v.gap.map((g) => (g * 1000).toFixed(1)).join('–')} ms; audio ${v.audio}, ${(v.audioOff * 1000).toFixed(0)} ms off the picture`)
  }
  await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n), name)
}

async function compareFeature(page) {
  const S = await lapsOf(page), rows = await rowNs(page), row = (n) => `section.laps tbody tr:nth-child(${rows.indexOf(n) + 1})`
  const ch = (t) => S.starts.filter((x) => x <= t + 1e-6).length - 1
  const A = S.laps.find((l) => l.n === S.fastest), others = S.laps.filter((l) => l.valid && l !== A)
  const B = others.find((l) => ch(l.a) !== ch(A.a)) ?? others[0]
  await page.click(`${row(A.n)} td:nth-child(2)`)
  await page.waitForSelector('.export[data-export]')
  await page.click(`${row(B.n)} button.vs`)
  await page.waitForTimeout(1500)
  await pauseAll(page)
  const button = '.export .more-body button:has-text("omparison")'
  await page.click('.export summary')
  const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[export]'), timeout: 900000 }).catch(() => null)
  await page.evaluate(() => { if (window.__long) window.__long.length = 0 })
  const stop = await sampler(page), t0 = Date.now()
  await page.click(button)
  await page.waitForSelector('[data-export=saved], [data-export=error]', { timeout: 900000 })
  const wall = (Date.now() - t0) / 1000, mem = await stop()
  const err = await page.$('[data-export=error] [role=alert]')
  if (err) return verdict('comparison video', false, `the export says: ${(await err.textContent()).replace(/G[A-Z]\d{6}\.MP4/gi, '<file>').replace(/\d+/g, '#').slice(0, 160)}`)
  const line = (await said).text(), wallS = Number(/in ([\d.]+) s/.exec(line)[1]), planned = Number(/: (\d+) frames/.exec(line)[1])
  const long = await page.evaluate(() => window.__long && Math.max(0, ...window.__long))
  verdict('comparison video', wallS > 0 && (A.b - A.a) / wallS > 1, `two laps${ch(B.a) !== ch(A.a) ? ' of two chapters' : ''}: ${((A.b - A.a) / wallS).toFixed(2)}× real time (${/\(([\w-]+)\)/.exec(line)?.[1]}); click → saved ${wall.toFixed(1)} s; longest page task ${long?.toFixed(0) ?? '—'} ms`)
  console.log(`      memory: ${mem}`)
  const name = await page.evaluate(() => window.__savedAs)
  if (keepExport && ffprobe) {
    const out = await copyOut(page, null, name, 'compare.mp4'), v = await videoFacts(out), fps = await srcFpsOf()
    const want = Math.ceil((A.b + 1 / fps - A.a - 1e-9) * fps)
    verdict('comparison file', v.codec === 'h264' && v.frames === want && planned === want && Math.abs(v.dur - want / fps) < 1 / fps && !v.others,
      `${v.codec} ${v.w}×${v.h}, ${v.fps.toFixed(2)} fps from ${fps.toFixed(2)}, ${v.bytes} bytes; ${v.frames - want} frames off the plan (lap A and its finish frame); duration ${((v.dur - want / fps) * 1000).toFixed(1)} ms off; audio ${v.audio}, ${(v.audioOff * 1000).toFixed(0)} ms off the picture`)
    const top = 'crop=iw:ih*0.2:0:ih*0.15', low = 'crop=iw:ih*0.2:0:ih*0.65', got = []
    // The source frame showing at a media time: the last at or before it, in its own chapter.
    const show = async (i, crop, media) => {
      const c = ch(media), local = Math.floor((media - S.starts[c]) * fps + 1e-3) / fps
      got.push(await sourceOffset(out, v.pts[i], crop, local, [...files].sort()[c], fps))
    }
    for (const u of [0, 0.23, 0.5, 0.77, 1]) { const i = Math.round(u * (want - 1)); await show(i, top, A.a + i / fps) }
    const a = got.splice(0)
    await show(0, low, B.a)
    await show(want - 1, low, B.b)
    verdict('comparison picture', [...a, ...got].every((d) => Math.abs(d) <= 1), `frames off the source: pane A ${a.join(' ')} at 5 places, pane B ${got.join(' ')} at its start and finish`)
  }
  await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n), name)
  // again, cancelled part way: no file, and the control back
  if (!(await page.$('.export details[open]'))) await page.click('.export summary')
  await page.click(button)
  await page.waitForFunction(() => Number(/(\d+)%/.exec(document.querySelector('[data-export=running]')?.textContent ?? '')?.[1]) >= 5, null, { timeout: 120000 })
  const c0 = Date.now()
  await page.click('[data-export=running] button')
  await page.waitForSelector('[data-export=idle]', { timeout: 15000 })
  const cancelMs = Date.now() - c0
  await page.waitForTimeout(300)
  const left = await page.evaluate(async () => { const k = []; for await (const n of (await navigator.storage.getDirectory()).keys()) k.push(n); return k.filter((n) => /mp4|crswap/.test(n)).length })
  verdict('comparison cancelled', !left, `${left} files left, the control back in ${cancelMs} ms`)
  await page.click(`${row(B.n)} button.vs`)
}

/** WEB-128's upright clips, of the fastest lap and of its second corner (WEB-125): whole and to spec, and the clock drawn in the frames,
 *  read off their pixels, against the source frame each shows. The picture is over the data and at its left edge, so the clock is on black. */
async function verticalFeature(page) {
  if (!ffprobe || !keepExport) throw new Error('--features vertical needs --ffprobe and --keep-export')
  const { execFileSync } = await import('node:child_process'), { dirname, join } = await import('node:path')
  const S = await lapsOf(page), rows = await rowNs(page), ch = (t) => S.starts.filter((x) => x <= t + 1e-6).length - 1, L = S.laps.find((l) => l.n === S.fastest)
  await page.click(`section.laps tbody tr:nth-child(${rows.indexOf(L.n) + 1}) td:nth-child(2)`)
  await page.waitForTimeout(800)
  await pauseAll(page)
  if (!(await page.$('.export details[open]'))) await page.click('.export summary')
  const offer = await page.locator('.more-body >> text=/Save a vertical clip of lap/').textContent()
  if (parseInt(/of lap (\d+)/.exec(offer)?.[1], 10) !== L.n) throw new Error('the clip offered is of another lap than the fastest')
  await page.click('.more-body >> text=/Save a vertical clip of lap/')
  const field = (t) => page.locator('.card-set label', { hasText: t })
  await field('Picture').locator('select').selectOption('below')
  await page.waitForFunction(() => !document.querySelectorAll('.card-set input[type=range]')[1].disabled && document.querySelector('.card-set select').options.length > 3, null, { timeout: 30000 })
  await field('Left to right').locator('input').evaluate((e) => { e.value = 0; e.dispatchEvent(new Event('input', { bubbles: true })) })
  const glyphs = await page.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    c.canvas.width = 120; c.canvas.height = 110; c.font = '700 120px -apple-system, BlinkMacSystemFont, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
    const w = (s) => c.measureText(s).width, digits = '0123456789'.split('')
    const of = digits.map((d) => { c.fillStyle = '#000'; c.fillRect(0, 0, 120, 110); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(d, 60, 100); return [...c.getImageData(0, 0, 120, 110).data].filter((_, i) => i % 4 === 0) })
    return { cell: Math.max(...digits.map(w)), colon: w(':'), dot: w('.'), of }
  })
  const fps = await srcFpsOf(), every = Math.max(1, Math.round(fps / 60)), src = [...files].sort()[ch(L.a)]
  for (const what of ['the lap', 'a corner']) {
    if (what === 'a corner') await page.locator('.card-set select').first().selectOption({ index: 2 })
    await page.evaluate(() => { if (window.__long) window.__long.length = 0 })
    const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[vertical]'), timeout: 900000 }).catch(() => null), stop = await sampler(page)
    await page.click('.card-dialog button.primary')
    await page.waitForSelector('.card-run')
    await page.waitForSelector('.card-run', { state: 'detached', timeout: 900000 })
    const mem = await stop(), told = await page.$eval('.card-said', (e) => e.textContent.trim()), long = await page.evaluate(() => window.__long && Math.max(0, ...window.__long))
    if (!told.startsWith('Saved: ')) { verdict(`vertical, ${what}`, false, `the sheet says: ${told.replace(/\d+/g, '#').slice(0, 160)}`); continue }
    const line = (await said).text(), name = await page.evaluate(() => window.__savedAs), out = await copyOut(page, null, name, 'vertical.mp4'), v = await videoFacts(out)
    await page.evaluate(async (n) => (await navigator.storage.getDirectory()).removeEntry(n), name)
    // M:SS.mmm from x 72 on the baseline 1450, each digit the glyph it is nearest to
    const cw = 640, chh = 110, size = cw * chh, px = execFileSync(join(dirname(ffprobe), 'ffmpeg'), ['-nostdin', '-v', 'error', '-i', out, '-an', '-fps_mode', 'passthrough', '-vf', `crop=${cw}:${chh}:60:1350`, '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1'], { maxBuffer: 1 << 30 })
    const { cell, colon, dot, of } = glyphs, places = [0, cell + colon, 2 * cell + colon, 3 * cell + colon + dot, 4 * cell + colon + dot, 5 * cell + colon + dot].map((x) => 12 + x + cell / 2)
    const clock = Array.from({ length: px.length / size }, (_, k) => {
      const f = px.subarray(k * size, (k + 1) * size), top = f.reduce((a, b) => Math.max(a, b), 101)
      const d = places.map((mid) => of.map((g) => { let s = 0; for (let y = 8; y < 104; y += 3) for (let x = -34; x <= 34; x += 3) s += Math.abs(Math.max(0, f[y * cw + Math.round(mid + x)] - 100) * (255 / (top - 100)) - g[y * 120 + 60 + x]); return s })).map((e) => e.indexOf(Math.min(...e)))
      return d[0] * 60 + 10 * d[1] + d[2] + d[3] / 10 + d[4] / 100 + d[5] / 1000
    })
    const whole = what === 'the lap', want = Math.ceil((Math.ceil((L.b - S.starts[ch(L.a)] - 1e-4) * fps) - Math.ceil((L.a - S.starts[ch(L.a)] - 1e-4) * fps)) / every)
    const k = (L.b - L.a) / L.timeS, off = clock.slice(0, whole ? -1 : undefined).map((t, i) => Math.abs((t - clock[0]) * k - v.pts[i] + v.pts[0]))
    verdict(`vertical, ${what}: file`, v.codec === 'h264' && v.w === 1080 && v.h === 1920 && !v.others && v.audio === 'aac' && v.gap[1] - v.gap[0] < 0.002 && Math.abs(v.fps - fps / every) < 0.02 && (!whole || Math.abs(v.frames - want) <= 1) && clock.length === v.frames,
      `${v.codec} ${v.w}×${v.h}, ${v.fps.toFixed(3)} fps from ${fps.toFixed(3)}, ${(v.bytes / 1e6 / v.dur * 60).toFixed(0)} MB a minute; ${whole ? `${v.frames - want} frames off the lap's; ` : ''}steps ${(1000 * v.gap[0]).toFixed(2)}–${(1000 * v.gap[1]).toFixed(2)} ms; audio ${v.audio}, ${(v.audioOff * 1000).toFixed(0)} ms off the picture; ${/([\d.]+)x real time/.exec(line)?.[1]}× real time (${/\(([\w-]+)\)/.exec(line)?.[1]}); longest page task ${long?.toFixed(0) ?? '—'} ms`)
    console.log(`      memory: ${mem}`)
    verdict(`vertical, ${what}: clock`, Math.max(...off) < 0.5 / fps && (!whole || (clock[0] < 1.1 / fps && Math.abs(clock.at(-1) - L.timeS) < 0.0011)), `at most ${(1000 * Math.max(...off)).toFixed(1)} ms from its frames' spacing${whole ? `; the last frame says the lap's own time: ${Math.abs(clock.at(-1) - L.timeS) < 0.0011}` : ''}`)
    const got = []
    if (ch(L.b) === ch(L.a)) for (const u of [0, 0.23, 0.5, 0.77, 0.98]) {
      const i = Math.round(u * (v.frames - 1)), at = L.a + clock[i] * k - S.starts[ch(L.a)]
      got.push(await sourceOffset(out, v.pts[i], 'crop=1080:456:0:342', Math.round(at * fps) / fps, src, fps, 'crop=ih*1080/1140:ih*0.4:0:ih*0.3'))
    }
    if (got.length) verdict(`vertical, ${what}: picture`, got.every((d) => Math.abs(d) <= 1), `the source frame at the time the clock says, frames off at 5 places: ${got.join(' ')}`)
    else console.log(`skip  vertical, ${what}: picture: not matched (the lap crosses a chapter join)`)
  }
  await page.click('.card-dialog >> text="Close"')
}

async function shareFeature(page, open, url) {
  if (!ffprobe) throw new Error('--features share needs --ffprobe')
  const S = await lapsOf(page), rows = await rowNs(page), ch = (t) => S.starts.filter((x) => x <= t + 1e-6).length - 1
  const clips = () => page.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('clips', { create: true }), k = []
    for await (const [n, h] of d.entries()) k.push([n, (await h.getFile()).size])
    return k
  })
  const hash = (h) => page.evaluate((x) => { location.hash = x }, h)
  const valid = S.laps.filter((l) => l.valid), first = valid.find((l) => l.n === S.fastest)
  // the fastest lap, then laps of other chapters
  const picks = [first, ...valid.filter((l) => l !== first).reverse()].slice(0, shares)
  for (const [k, L] of picks.entries()) {
    const at = `share ${k + 1}`
    await page.click('#nav >> text=Analyse').catch(() => {})
    await page.click(`section.laps tbody tr:nth-child(${rows.indexOf(L.n) + 1}) td:nth-child(2)`)
    await page.waitForTimeout(800)
    await pauseAll(page)
    await page.click('#nav >> text=Share lap')
    await page.waitForFunction(() => document.querySelector('.soc-fields select')?.options.length > 1)   // the tracks are in
    const checked = await page.isChecked('.soc-check input')
    const name = page.locator('.soc-sheet label', { hasText: 'Track name' }).locator('input')
    if (await name.count()) await name.fill('Test Loop')
    const before = new Set((await clips()).map(([n]) => n))
    const said = page.waitForEvent('console', { predicate: (m) => m.text().startsWith('[clip]'), timeout: 600000 }).catch(() => null)
    await page.evaluate(() => { if (window.__long) window.__long.length = 0 })
    const stop = await sampler(page)
    let t0 = Date.now()
    await page.click('.soc-sheet button.primary')
    await page.waitForSelector('text=Shared on this browser')
    const posted = Date.now() - t0
    await page.click('.soc-sheet >> text="See it"')
    await page.waitForSelector('.soc-lap h1')
    const waiting = !!(await page.$('.soc-lap [role=progressbar]'))
    const id = await page.evaluate(() => location.hash)
    await page.waitForSelector('.soc-lap video, .soc-wait button', { timeout: 600000 })
    const clipS = (Date.now() - t0) / 1000, mem = await stop()
    const why = await page.$eval('.soc-wait [role=status] span', (e) => e.textContent.replace(/\d+/g, '#')).catch(() => null)
    verdict(`${at} post`, checked && posted < 1000, `shared in ${posted} ms, its page ${waiting ? 'there while the clip was being made' : 'there with the clip already made'}`)
    if (why) { verdict(`${at} clip`, false, `the page says: ${why}`); continue }
    const line = (await said).text(), long = await page.evaluate(() => window.__long && Math.max(0, ...window.__long))
    const speed = Number(/([\d.]+)x real time/.exec(line)[1])
    verdict(`${at} clip`, speed > 1, `${speed}× real time (${/\(([\w-]+)\)/.exec(line)?.[1]}), Share → video on the page ${clipS.toFixed(1)} s; longest page task ${long?.toFixed(0) ?? '—'} ms`)
    console.log(`      memory: ${mem}`)
    const mine = decodeURIComponent(id.slice(6)), kept = (await clips()).filter(([n]) => !before.has(n))
    const post = await page.evaluate((i) => new Promise((ok) => {
      const o = indexedDB.open('pacer')
      o.onsuccess = () => {
        // its line has a record of its own (WEB-148)
        const st = o.result.transaction('social').objectStore('social'), g = st.get(`post:${i}`), l = st.get(`~trace:${i}`)
        l.onsuccess = () => { o.result.close(); const p = g.result?.post; ok({ t: (p?.trace ?? l.result?.trace)?.t, clipT: p?.media?.video?.t }) }
      }
    }), mine)
    if (!(post.t?.length > 1 && post.clipT?.length === post.t.length)) throw new Error(`the lap is kept with ${post.t?.length} times and ${post.clipT?.length} of its clip`)
    if (keepExport && ffprobe) {
      const out = await copyOut(page, 'clips', `${mine}.mp4`, `clip${k}.mp4`), v = await videoFacts(out), fps = await srcFpsOf(), every = Math.max(1, Math.round(fps / 30))
      // the source's frames inside the lap, chapter by chapter, and every `every`-th of them
      const c0 = ch(L.a), local0 = Math.ceil((L.a - S.starts[c0]) * fps - 1e-4 * fps) / fps
      const inLap = Math.ceil((L.b - S.starts[c0] - 1e-4) * fps) - Math.round(local0 * fps), want = Math.ceil(inLap / every)
      verdict(`${at} file`, v.codec === 'h264' && Math.max(v.w, v.h) <= 1280 && Math.abs(v.frames - want) <= (ch(L.b) === c0 ? 0 : 1) && Math.abs(v.fps - fps / every) < 0.02 && v.gap[1] - v.gap[0] < 0.002 && !v.others && Math.abs(v.dur - (L.b - L.a)) < 2 * every / fps,
        `${v.codec} ${v.w}×${v.h}, ${v.fps.toFixed(3)} fps from ${fps.toFixed(3)} (every ${every}), ${v.bytes} bytes; ${v.frames - want} frames off the lap's; steps ${(1000 * v.gap[0]).toFixed(2)}–${(1000 * v.gap[1]).toFixed(2)} ms; duration ${((v.dur - (L.b - L.a)) * 1000).toFixed(1)} ms off the lap; audio ${v.audio}, ${(v.audioOff * 1000).toFixed(0)} ms off the picture; ${v.others} other streams; ${kept.length} files in OPFS`)
      const off = []
      if (ch(L.b) === c0) for (const u of [0, 0.23, 0.5, 0.77, 1]) {
        const i = Math.round(u * (v.frames - 1))
        off.push(await sourceOffset(out, v.pts[i], 'crop=iw:ih*0.4:0:ih*0.3', local0 + v.pts[i], [...files].sort()[c0], fps))
      }
      if (off.length) verdict(`${at} picture`, off.every((d) => Math.abs(d) <= 1), `source frames off at 5 places: ${off.join(' ')}`)
      else console.log(`skip  ${at} picture: not matched (the lap crosses a chapter join)`)
    } else console.log(`skip  ${at} file and picture: they need --keep-export DIR`)

    // "Compare with my lap", the recording still open
    if (k === 0) {
      t0 = Date.now()
      await page.click('.soc-acts >> text=/^Compare with my (other )?lap$/')
      await page.waitForSelector('.soc-legend >> text=Your lap')
      const ms = Date.now() - t0
      await page.focus('.soc-chart')
      await page.keyboard.press('End')
      const c = await page.evaluate(() => {
        const num = (x) => Math.round(+x.replace('−', '-') * 1000), r = [...document.querySelectorAll('.soc-lap-sectors tbody tr')].map((x) => num(x.children[2].textContent))
        return { groups: [...document.querySelectorAll('.soc-acts optgroup')].map((g) => g.children.length), thirds: r[0] + r[1] + r[2] === r[3],
          line: num(document.querySelector('.soc-chart').getAttribute('aria-valuetext').split('Δ ')[1]) === num(document.querySelector('.soc-legend b').textContent), video: !!document.querySelector('.soc-lap video') }
      })
      verdict('compare with my lap', c.thirds && c.line && c.video && c.groups.reduce((a, b) => a + b, 0) === valid.length - 1, `shown in ${ms} ms; ${c.groups.reduce((a, b) => a + b, 0)} laps offered of ${valid.length - 1}; thirds sum to the lap: ${c.thirds}; Δ at the line equals the headline's: ${c.line}`)
    }

    // a reload: the recording closed, the clip off OPFS
    await page.goto(`${url}/?y=${Date.now()}#/`)
    await page.waitForSelector('.soc-card:first-child img')
    const opened = []
    for (let r = 0; r < 4; r++) {
      await page.waitForTimeout(400)
      opened.push(await page.evaluate((h) => new Promise((ok) => {
        const from = performance.now()
        location.hash = h
        const look = () => { const v = document.querySelector('.soc-lap video'); if (v?.readyState >= 2) ok(performance.now() - from); else requestAnimationFrame(look) }
        look()
      }), id))
      if (r < 3) { await hash('#/'); await page.waitForSelector('.soc-card:first-child img') }
    }
    verdict(`${at} after a reload`, Math.max(...opened) < 300, `Lap page → first frame ${opened[0].toFixed(0)} ms, then ${opened.slice(1).map((x) => x.toFixed(0)).join(', ')} ms`)

    // the cursor's own place in the clip against the picture's mediaTime, in clip frames
    const src = await srcFpsOf(), step = Math.max(1, Math.round(src / 30)) / src, t = post.clipT
    const clipT = (clock) => { // the lap time the page prints → its fraction of the lap → the clip's time there
      let i = post.t.findIndex((x) => x > clock)
      if (i < 0) i = post.t.length - 1
      if (i === 0) i = 1
      const u = Math.min(1, Math.max(0, (clock - post.t[i - 1]) / (post.t[i] - post.t[i - 1])))
      return t[i - 1] + u * (t[i] - t[i - 1])
    }
    await page.evaluate(() => {
      window.__clock = () => { const [m, s] = document.querySelector('.soc-controls .tnum').textContent.split(':'); return 60 * m + +s }
      const v = document.querySelector('.soc-lap video')
      window.__mt = null; window.__pairs = []
      const next = (_, m) => { window.__mt = m.mediaTime; if (!v.paused && !v.seeking) { const mt = m.mediaTime; setTimeout(() => { if (window.__mt === mt) window.__pairs.push([mt, window.__clock()]) }) } v.requestVideoFrameCallback(next) }
      v.requestVideoFrameCallback(next)
    })
    const box = await page.locator('.soc-chart').boundingBox(), hand = []
    for (const u of [0.13, 0.37, 0.5, 0.71, 0.93]) {
      await page.mouse.move(box.x + 38 + u * (box.width - 48), box.y + 60, { steps: 5 })
      await page.waitForTimeout(500)
      const [mt, clock] = await page.evaluate(() => [window.__mt, window.__clock()])
      hand.push((clipT(clock) - mt) / step)
    }
    await page.mouse.move(5, 5)
    const q = () => page.evaluate(() => { const x = document.querySelector('.soc-lap video').getVideoPlaybackQuality(); return [x.droppedVideoFrames, x.totalVideoFrames] })
    await page.evaluate(() => { window.__pairs.length = 0 })
    await page.focus('.soc-chart')
    await page.keyboard.press('Home')
    await page.waitForTimeout(400)
    const q0 = await q()
    await page.keyboard.press('Space')
    await page.waitForTimeout(10000)
    await page.keyboard.press('Space')
    const q1 = await q(), pairs = (await page.evaluate(() => window.__pairs)).slice(3).map(([mt, c]) => (clipT(c) - mt) / step)
    const five = [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => pairs[Math.floor(u * pairs.length)])
    const f2 = (a) => a.map((x) => x.toFixed(2)).join(' ')
    verdict(`${at} cursor ↔ picture`, hand.every((x) => x > -1 && x < 1.05) && pairs.length > 100 && pairs.every((x) => Math.abs(x) <= 1.05), `clip frames between them: by hand ${f2(hand)}; playing ${f2(five)} (worst of ${pairs.length}: ${Math.max(...pairs.map(Math.abs)).toFixed(2)}); 10 s of play: ${q1[1] - q0[1]} frames, ${q1[0] - q0[0]} dropped`)

    await page.click('.soc-fold')   // "More" (WEB-145)
    await page.click('.soc-acts >> text=Delete')
    await page.click('text=Delete for good?')
    await page.waitForFunction(() => location.hash === '#/me')
    let left = kept
    for (let i = 0; i < 40 && left.length; i++) { left = (await clips()).filter(([n]) => n.startsWith(mine)); if (left.length) await page.waitForTimeout(50) }
    verdict(`${at} deleted`, kept.length === 2 && !left.length, `${kept.length} files of the post in OPFS, ${left.length} after the delete`)
    if (k + 1 < picks.length) await open()
  }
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
const web = new URL('..', import.meta.url).pathname
// JOURNEY_DIST=DIR serves another build (WEB-81: an unminified one, for --late-profile's names)
const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, ...(dev ? [] : ['preview']), ...(process.env.JOURNEY_DIST ? ['--outDir', process.env.JOURNEY_DIST] : []), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: web,
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})

// --profile DIR (WEB-69): Chrome on a persistent user-data dir (yours to delete), so OPFS is on
// disk: an off-the-record context keeps it in memory, and --reopen copies the whole recording in.
const persistent = profileDir && browserName === 'chrome' && !measure
  ? await chromium.launchPersistentContext(profileDir, { channel: 'chrome', headless: true, viewport: { width: 1400, height: 900 } }) : null
const browser = persistent ? { newPage: () => persistent.pages()[0] ?? persistent.newPage(), close: () => persistent.close(), version: () => persistent.browser()?.version() ?? 'persistent' }
  : browserName === 'webkit' ? await webkit.launch({ headless: true })
  : browserName === 'firefox' ? await firefox.launch({ headless: true })
  : await chromium.launch({ channel: 'chrome', headless: true })
console.log(`browser:       ${browserName} ${browser.version()}${throttle > 1 ? `, page CPU throttled ${throttle}×` : ''}`)
let code = 0
if (measure || features) {
  try {
    await (features ? featuresAll : measureAll)(browser, `http://127.0.0.1:${port}`)
  } catch (e) {
    console.error(e)
    code = 1
  } finally {
    await browser.close()
    server.kill()
  }
  process.exit(code)
}
try {
  const page = guardWaits(await browser.newPage({ viewport: { width: 1400, height: 900 } }))
  page.on('pageerror', (e) => { code = 1; console.error('page error:', e.message) })
  if (throttle > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle })
  if (lateExport) {
    // Released 1 s after the click starts (the route handler awaits the click's promise).
    let release
    const clicked = new Promise((r) => (release = r))
    releaseExport = () => setTimeout(release, 0)
    await page.route(/ExportPanel-.*\.js$/, async (route) => {
      await clicked
      await new Promise((r) => setTimeout(r, 1000))
      await route.continue()
    })
  }
  page.on('console', (m) => m.text().startsWith('[export]') && console.log(`console:       ${m.text()}`))
  // The save picker, stubbed as the export package's dev checks did: an OPFS file stands in for
  // the file the user would pick (a headless browser shows no picker).
  await page.addInitScript(() => {
    window.showSaveFilePicker = async (o) => {
      const dir = await navigator.storage.getDirectory()
      window.__savedAs = o?.suggestedName ?? 'export.mp4'
      // The real picker throws without a transient user activation: record whether it had one.
      window.__pickerActivation = navigator.userActivation?.isActive ?? null
      return dir.getFileHandle(window.__savedAs, { create: true })
    }
  })
  page.on('response', (r) => r.status() >= 400 && console.error(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(`http://127.0.0.1:${port}/?perf`)
  // Let the idle prefetch run, as it would for a user reading the drop screen.
  await page.waitForTimeout(500)
  const opfsNames = reopen ? await openThroughOpfs(page) : null
  if (demo) await page.click('#demo')
  else if (!reopen) await page.setInputFiles('#file', files)
  const outcome = await Promise.race([
    page.waitForSelector('section.laps tbody tr', { timeout: 30000 }).then(() => 'laps'),
    page.waitForSelector('.error', { timeout: 30000 }).then(() => 'error'),
  ])
  // first-lap / scan-done are marked a frame after the paint.
  await page.waitForFunction(() => window.__pacerPerf()['scan-done'] !== undefined || !!document.querySelector('.error'), null, { timeout: 5000 })
  if (outcome === 'laps') {
    const r = await page.evaluate(() => ({
      laps: document.querySelectorAll('section.laps tbody tr').length,
      fastest: document.querySelector('.strip .stat .stat-value')?.textContent,
      fastestWhy: document.querySelector('.strip .stat .stat-why')?.textContent,
      track: document.querySelector('.track')?.textContent,
      canvases: [...document.querySelectorAll('canvas')].map((c) => `${c.getAttribute('aria-label')} ${c.width}x${c.height}`),
    }))
    console.log(`laps in table: ${r.laps}`)
    console.log(`fastest lap:   ${r.fastest} (${r.fastestWhy})`)
    console.log(`track:         ${r.track}`)
    console.log(`canvases:      ${r.canvases.join(', ')}`)
  } else {
    console.log(`error line:    ${await page.textContent('.error')}`)
    // Never a dead end: the button leads back to the drop screen.
    await page.click('.error .again')
    await page.waitForSelector('#drop', { state: 'visible', timeout: 10000 })
    console.log('way back:      "Choose another file" shows the drop screen again')
    if (full || demo || reopen || compareVideo) throw new Error('no laps: the steps asked for were not run')
  }
  if (outcome === 'laps' && full && !demo) await steps5and6(page)
  if (outcome === 'laps' && compareVideo && !demo) await compareVideoStep(page)
  const perf = await page.evaluate(() => window.__pacerPerf())
  console.log('perf (ms from drop):', JSON.stringify(Object.fromEntries(Object.entries(perf).map(([k, v]) => [k, Math.round(v)]))))
  if (shot && demo) {
    await page.screenshot({ path: shot })
    console.log(`screenshot:    ${shot}`)
  }
  if (outcome === 'laps' && demo) await demoSteps(page)
  if (outcome === 'laps' && reopen) {
    const before = await page.evaluate(() => ({
      laps: document.querySelectorAll('section.laps tbody tr').length,
      fastest: document.querySelector('.strip .stat .stat-value')?.textContent,
    }))
    // The Recent record and its cached Session are written a frame after the view shows.
    await page.waitForTimeout(500)
    for (let n = 1; n <= sectors; n++) {
      await page.click('.sector-ctl button:has-text("Add sector")')
      await page.waitForFunction((w) => document.querySelector('.slot-map canvas')?.dataset.sectorLines?.split(' ').length === w, n, { timeout: 10000 })
    }
    if (sectors) {
      // The lines and their tables are saved after the frame that shows the tables.
      await page.waitForFunction(() => !!document.querySelector('details.stats'), null, { timeout: 10000 })
      await page.waitForTimeout(800)
      console.log(`sectors:       ${sectors} line(s) added before the reload`)
    }
    await step7(page, opfsNames, before)
  }
  if (shot && !demo) {
    await page.screenshot({ path: shot.replace(/\.png$/, '') + (full ? '-after.png' : '.png') })
    console.log(`screenshot:    ${shot.replace(/\.png$/, '') + (full ? '-after.png' : '.png')}`)
  }
} catch (e) {
  console.error(e)
  code = 1
} finally {
  // WEB-130: on CI's Linux, WebKit and Firefox do not always close after a failure; the exit below ends them.
  await Promise.race([browser.close(), new Promise((ok) => setTimeout(ok, 10000))])
  server.kill()
}
process.exit(code)
