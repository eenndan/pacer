// The proxy in the installed Chrome (WEB-23): starts `vite preview`, opens `?proxy=1&perf`, drops
// the given recording, and measures drop → the lap-span proxy playable, the whole-chapter proxy's
// × real time, that the picture moves onto the proxy without moving the clock, and that a reload
// reuses the OPFS files. With --probe FILE (any MP4) it also runs the capability probe alone on
// that file, through the dev server, and prints what Chrome says.
//
//   npm run build && node scripts/proxy-check.mjs [--probe OTHER.mp4] FILE.MP4 [FILE2.MP4 ...]
//
// A recording with real video: scripts/make_journey_gopro.py. Not a gate; a probe.
// --one-chapter (WEB-40, real footage: an hour of 4K is long to transcode) stops after the first
// whole-chapter proxy: its × real time and the OPFS it took, then clears OPFS; no reload check.
// --persistent runs in a real (temporary, deleted after) profile instead of Playwright's default
// off-the-record context, whose OPFS is held in memory under a far smaller quota than a user's:
// a 4K chapter's proxy hit "exceed its storage quota" there at ~0.7 GB written.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
let probeFile = null
let oneChapter = false
let persistent = false
const files = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--probe') probeFile = args[++i]
  else if (args[i] === '--one-chapter') oneChapter = true
  else if (args[i] === '--persistent') persistent = true
  else files.push(args[i])
}
if (!files.length && !probeFile) {
  console.error('usage: node scripts/proxy-check.mjs [--probe OTHER.mp4] FILE.MP4 [...]')
  process.exit(2)
}

const freePort = () =>
  new Promise((res, rej) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => res(port))
    })
    s.on('error', rej)
  })

async function serve(dev) {
  const port = await freePort()
  const web = fileURLToPath(new URL('..', import.meta.url))
  const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, ...(dev ? [] : ['preview']), '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: web,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  await new Promise((res, rej) => {
    server.stdout.on('data', (d) => String(d).includes(String(port)) && res())
    server.on('exit', (c) => rej(new Error(`vite exited ${c}`)))
  })
  return { url: `http://127.0.0.1:${port}`, stop: () => server.kill() }
}

const events = (page) => page.evaluate(() => window.__pacerProxy?.events ?? [])
const dropAt = (page) => page.evaluate(() => performance.getEntriesByName('pacer:drop', 'mark').at(-1)?.startTime ?? NaN)
const state = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('video')
    return {
      t: window.__pacerProxy?.t?.(),
      kind: window.__pacerProxy?.kind?.(),
      paused: v?.paused,
      currentTime: v?.currentTime,
      marker: window.__pacerMarkerIdx?.(),
      status: document.querySelector('[data-proxy-status]')?.textContent ?? null,
      lapClock: document.querySelector('[aria-label="lap time"]')?.textContent,
    }
  })

async function drop(page, url) {
  await page.goto(`${url}/?proxy=1&perf`)
  await page.waitForTimeout(300)
  await page.setInputFiles('#file', files)
  await page.waitForSelector('section.laps tbody tr', { timeout: 60000 })
}

const fmt = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : String(x))
let code = 0
const { mkdtempSync, rmSync } = await import('node:fs')
const { tmpdir } = await import('node:os')
const { join } = await import('node:path')
const profile = persistent ? mkdtempSync(join(tmpdir(), 'pacer-proxy-profile-')) : null
const pctx = persistent
  ? await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 1400, height: 900 } })
  : null
const browser = pctx
  ? { newContext: async () => pctx, newPage: () => pctx.newPage(), close: () => pctx.close().finally(() => rmSync(profile, { recursive: true, force: true })) }
  : await chromium.launch({ channel: 'chrome', headless: true })
try {
  if (files.length) {
    const srv = await serve(false)
    try {
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => console.error('page error:', e.message))
      // A fresh OPFS: no proxy from an earlier run.
      await page.goto(srv.url)
      await page.evaluate(async () => {
        const root = await navigator.storage.getDirectory()
        await root.removeEntry('proxy', { recursive: true }).catch(() => {})
      })

      await drop(page, srv.url)
      // Probe answer, then the first status line, then the lap file.
      await page.waitForFunction(() => (window.__pacerProxy?.events ?? []).some((e) => e.what.startsWith('probe ')), null, { timeout: 20000 })
      // The original's own first frame of the lap, before the proxy lands (if it is not there yet).
      await page.waitForFunction(() => window.__pacerPerf()['first-frame'] !== undefined || window.__pacerProxy?.kind?.() !== 'original', null, { timeout: 20000 })
      const before = await state(page)
      // The status line while the lap file is made: every distinct text, polled.
      const seen = []
      for (let i = 0; i < 600; i++) {
        const s = await page.evaluate(() => ({
          text: document.querySelector('[data-proxy-status]')?.textContent ?? null,
          ready: (window.__pacerProxy?.events ?? []).some((e) => e.what.startsWith('ready lap') || e.what.startsWith('ready chapter')),
        }))
        if (s.text && seen.at(-1) !== s.text) seen.push(s.text)
        if (s.ready) break
        await page.waitForTimeout(200)
      }
      console.log(`status line:   ${seen.length ? seen.slice(0, 2).concat(seen.length > 3 ? ['…'] : [], seen.slice(-1)).map((x) => JSON.stringify(x)).join(' → ') : '(never shown)'}`)
      const d0 = await dropAt(page)
      let ev = await events(page)
      const probe = await page.evaluate(() => window.__pacerProxy?.probe)
      console.log(`probe:         ${JSON.stringify(probe)}`)
      const lapEv = ev.find((e) => e.what.startsWith('ready lap') || e.what.startsWith('ready chapter'))
      console.log(`status before: ${JSON.stringify(before.status)}  (kind=${before.kind}, t=${fmt(before.t, 3)})`)
      console.log(`lap proxy:     ${lapEv.what} at ${fmt(lapEv.at - d0)} ms after drop; ${fmt(lapEv.mediaS, 2)} s of video in ${fmt(lapEv.wallS, 2)} s = ${fmt(lapEv.mediaS / lapEv.wallS, 2)}× real time`)
      // The switch: same chained time, now on the lap file.
      await page.waitForFunction(() => window.__pacerProxy?.kind?.() !== 'original', null, { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(400)
      const after = await state(page)
      console.log(`switch:        kind ${before.kind} → ${after.kind}; chainedT ${fmt(before.t, 3)} → ${fmt(after.t, 3)} (Δ ${fmt((after.t - before.t) * 1000, 1)} ms); lap clock ${after.lapClock}; status ${JSON.stringify(after.status)}`)
      if (after.kind === 'original') { console.error('the picture did not move onto the proxy'); code = 1 }
      if (Math.abs(after.t - before.t) > 0.05) { console.error('the clock moved on the switch'); code = 1 }
      // Play 2 s on the proxy: the clock and the marker follow.
      await page.keyboard.press('Space')
      await page.waitForTimeout(2000)
      const playing = await state(page)
      await page.keyboard.press('Space')
      console.log(`playing:       kind=${playing.kind} t ${fmt(after.t, 3)} → ${fmt(playing.t, 3)}; marker ${after.marker} → ${playing.marker}; video.currentTime ${fmt(playing.currentTime, 3)}`)
      if (!(playing.t > after.t + 1) || !(playing.marker > after.marker)) { console.error('playback on the proxy does not advance the clock'); code = 1 }

      // The whole chapters, in the background.
      if (oneChapter) {
        const t0 = Date.now()
        await page.waitForFunction(() => (window.__pacerProxy?.events ?? []).some((e) => /^(ready chapter|Proxy failed|Not enough)/.test(e.what)), null, { timeout: 3600000, polling: 1000 })
        ev = await events(page)
        const st = await state(page)
        console.log(`after:         kind=${st.kind}; status line ${JSON.stringify(st.status)}; fail line ${JSON.stringify(await page.evaluate(() => document.querySelector('.video-fail, [role=alert]')?.textContent ?? null))}`)
        for (const e of ev) console.log(`  ${e.what.padEnd(22)} +${fmt(e.at - d0)} ms${e.wallS ? `  ${fmt(e.mediaS, 1)} s in ${fmt(e.wallS, 1)} s = ${fmt(e.mediaS / e.wallS, 2)}× real time` : ''}`)
        const opfs = await page.evaluate(async () => {
          const out = []
          let total = 0
          const root = await navigator.storage.getDirectory()
          const p = await root.getDirectoryHandle('proxy')
          for await (const [k, d] of p.entries()) for await (const [n, h] of d.entries()) if (h.kind === 'file') { const z = (await h.getFile()).size; total += z; out.push(`${k.length}-char key/${n} ${(z / 1e6).toFixed(1)} MB`) }
          return { out, total, est: await navigator.storage.estimate() }
        })
        console.log(`OPFS:          ${opfs.out.join(', ')}; total ${(opfs.total / 1e6).toFixed(1)} MB; storage.estimate usage ${(opfs.est.usage / 1e6).toFixed(1)} MB of quota ${(opfs.est.quota / 1e9).toFixed(1)} GB`)
        console.log(`one chapter:   stopped after ${((Date.now() - t0) / 1000).toFixed(0)} s of waiting`)
        await page.evaluate(async () => (await navigator.storage.getDirectory()).removeEntry('proxy', { recursive: true }).catch(() => {}))
        await ctx.close()
        throw Object.assign(new Error('one-chapter stop'), { oneChapter: true })
      }
      await page.waitForFunction(() => (window.__pacerProxy?.events ?? []).some((e) => e.what.startsWith('done') || e.what.startsWith('Proxy failed')), null, { timeout: 600000 })
      ev = await events(page)
      for (const e of ev.filter((e) => e.what.startsWith('ready chapter') || e.what.startsWith('done') || e.what.startsWith('Proxy'))) {
        console.log(`  ${e.what.padEnd(22)} +${fmt(e.at - d0)} ms${e.wallS ? `  ${fmt(e.mediaS, 1)} s in ${fmt(e.wallS, 1)} s = ${fmt(e.mediaS / e.wallS, 2)}× real time` : ''}`)
      }
      const opfs = await page.evaluate(async () => {
        const out = []
        const root = await navigator.storage.getDirectory()
        const p = await root.getDirectoryHandle('proxy')
        for await (const [k, d] of p.entries()) for await (const [n, h] of d.entries()) out.push(`${k}/${n} ${h.kind === 'file' ? ((await h.getFile()).size / 1e6).toFixed(1) + ' MB' : ''}`)
        return out
      })
      console.log(`OPFS:          ${opfs.join(', ')}`)
      // The same seek on the original and on the proxy must report the same chained time: frame
      // centres (half a frame past each frame's start, so no rounding can tip them) across the run.
      const same = await page.evaluate(async () => {
        const P = window.__pacerProxy
        const sync = P.sync()
        const alts = P.alternates
        // Frame centres at the recording's own rate (a real GoPro is 59.94: centres on a 29.97
        // grid would be frame BOUNDARIES there, where any rounding tips the frame).
        const fps = sync.session?.raw?.video?.[0]?.fps || 30000 / 1001
        const T = (k) => (k + 0.5) / fps
        const span = sync.video.duration || 60
        const ks = [30, 997, 2001, 3333, 4999].map((k) => k % Math.floor(span * fps))
        const settle = async (t) => {
          sync.seek(t)
          for (let i = 0; i < 100; i++) {
            await new Promise((r) => setTimeout(r, 30))
            if (!sync.video.seeking && Math.abs(sync.currentT - t) < 0.05 && sync.video.readyState >= 2) break
          }
          await new Promise((r) => setTimeout(r, 120))
          return sync.currentT
        }
        const out = []
        for (const k of ks) {
          sync.setAlternates([])
          const a = await settle(T(k))
          const ka = sync.sourceKind
          sync.setAlternates(alts)
          await new Promise((r) => setTimeout(r, 300))
          const b = await settle(T(k))
          out.push({ t: T(k), original: a, ka, proxy: b, kb: sync.sourceKind })
        }
        return out
      })
      for (const r of same) console.log(`same seek:     t=${r.t.toFixed(4)} ${r.ka} ${r.original.toFixed(4)} vs ${r.kb} ${r.proxy.toFixed(4)} (Δ ${((r.proxy - r.original) * 1000).toFixed(2)} ms)`)
      if (same.some((r) => Math.abs(r.proxy - r.original) > 1e-3 || r.kb === 'original')) { console.error('the proxy maps a frame to a different time'); code = 1 }
      const atEnd = await state(page)
      console.log(`after all:     kind=${atEnd.kind} (the next seek picks the chapter file)`)
      await page.click('section.laps tbody tr:nth-child(2)')
      await page.waitForTimeout(800)
      const clicked = await state(page)
      console.log(`lap click:     kind=${clicked.kind} t=${fmt(clicked.t, 3)} clock ${clicked.lapClock}`)

      // A reload reuses the OPFS proxy.
      await drop(page, srv.url)
      await page.waitForFunction(() => (window.__pacerProxy?.events ?? []).some((e) => e.what.startsWith('done')), null, { timeout: 60000 })
      const d1 = await dropAt(page)
      ev = await events(page)
      for (const e of ev.filter((e) => e.what.startsWith('ready') || e.what.startsWith('done'))) console.log(`reload:        ${e.what} +${fmt(e.at - d1)} ms after drop`)
      await page.waitForTimeout(500)
      const re = await state(page)
      console.log(`reload:        kind=${re.kind} status=${JSON.stringify(re.status)}`)
      if (!ev.some((e) => e.what.includes('(reused)'))) { console.error('the reload did not reuse the proxy'); code = 1 }
      await page.evaluate(async () => {
        const root = await navigator.storage.getDirectory()
        await root.removeEntry('proxy', { recursive: true }).catch(() => {})
      })
      await ctx.close()
    } finally {
      srv.stop()
    }
  }

  if (probeFile) {
    const srv = await serve(true)
    try {
      const page = await browser.newPage()
      await page.goto(`${srv.url}/`)
      await page.evaluate(() => {
        const i = document.createElement('input')
        i.type = 'file'
        i.id = 'probe-file'
        document.body.append(i)
      })
      await page.setInputFiles('#probe-file', probeFile)
      const r = await page.evaluate(async () => {
        const f = document.getElementById('probe-file').files[0]
        const v = document.createElement('video')
        v.src = URL.createObjectURL(f)
        const meta = await new Promise((res) => {
          v.onloadedmetadata = () => res({ w: v.videoWidth, h: v.videoHeight })
          v.onerror = () => res({ w: 0, h: 0, error: v.error?.code })
        })
        const { probeVideo } = await import('/src/video/probe.ts')
        const c = f.name.toLowerCase().includes('hevc') ? 'hvc1' : 'avc1'
        return { meta, probe: await probeVideo(f, { codec: c, width: meta.w || 3840, height: meta.h || 2160, fps: 60, hasAudio: false, hasGpmf: false }) }
      })
      console.log(`probe ${probeFile.split('/').at(-1)}: ${JSON.stringify(r)}`)
    } finally {
      srv.stop()
    }
  }
} catch (e) {
  if (!e?.oneChapter) {
    console.error(e)
    code = 1
  }
} finally {
  await browser.close()
}
process.exit(code)
