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
// Not a gate yet (WEB-24 adds budgets); a probe to drive the real page by hand.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
let shot = null
let dev = false
let full = false
let lateExport = false
let reopen = false
let ffprobe = null
let demo = false
const files = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--shot') shot = args[++i]
  else if (args[i] === '--dev') dev = true // the dev server instead of the built site
  else if (args[i] === '--full') full = true
  // Hold the export chunk back until the button is clicked: the stand-in's load-then-start path.
  else if (args[i] === '--late-export') lateExport = true
  else if (args[i] === '--ffprobe') ffprobe = args[++i]
  else if (args[i] === '--reopen') reopen = true
  else if (args[i] === '--demo') demo = true
  else files.push(args[i])
}
if (!files.length && !demo) {
  console.error('usage: node scripts/journey.mjs [--dev] [--shot out.png] FILE.MP4 [...]')
  process.exit(2)
}

let releaseExport = null
const perfOf = (page) => page.evaluate(() => window.__pacerPerf())

async function steps5and6(page) {
  // Scan end selects the fastest lap and shows its first frame, paused (not played).
  await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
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
    const tmp = mkdtempSync(join(tmpdir(), 'pacer-journey-'))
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
      rmSync(tmp, { recursive: true, force: true })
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
  await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined, null, { timeout: 15000 })
  console.log(`video:         first frame ${((await perfOf(page))['first-frame']).toFixed(0)} ms after the click (the files re-attached)`)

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
const server = spawn('npx', ['vite', ...(dev ? [] : ['preview']), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: web,
  stdio: ['ignore', 'pipe', 'inherit'],
})
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
  server.on('exit', (c) => rej(new Error(`vite preview exited ${c}`)))
})

const browser = await chromium.launch({ channel: 'chrome', headless: true })
let code = 0
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
  page.on('pageerror', (e) => console.error('page error:', e.message))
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
  }
  if (outcome === 'laps' && full && !demo) await steps5and6(page)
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
  await browser.close()
  server.kill()
}
process.exit(code)
