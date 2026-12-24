// What two seasons of a keen user cost (WEB-148): a store of 300 recordings, 5,000 laps of one's own and 3,000 of others',
// 20,000 comments and reactions and 2 GB of clips (scale-seed.mjs), and a recording of 12 chapters and 250 laps. Prints a
// table; judges no time: the edge case 'scale-seasons' holds the most telling of it at a size of its own.
// `logbook`: the user's own library by its search, filters and best-lap chart (WEB-185).
// Exits 1 where a run stopped or something was not there in its time (NaN in the table).
//
//   node scripts/scale.mjs --seed PROFILE [--dist DIR]            makes the store once, in a browser profile (kept);
//                                                                 --older: as builds before WEB-148 kept it
//   node scripts/scale.mjs --profile PROFILE [--dist DIR] [--throttle 4] [--runs 3] [--out FILE.json]
//                          [--long DIR] [--only cold,pages,…]     times a copy of it; --long: the long recording's files
//
// Each run has a copy-on-write copy of the profile (macOS `cp -c`), so the runs and the two builds compared start alike. The
// The profile's service worker is taken out: it would go on serving the build that the store was seeded with. The
// port is fixed: a store belongs to an origin. `first` is from the press to the frame with the page's first content.

import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { loadavg, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { lapId, seedCaches, seedClips, seedLogbook, seedSocial } from './scale-seed.mjs'
import { answers, guardWaits } from './wait-guard.mjs'

const args = process.argv.slice(2), opt = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d)
const web = new URL('..', import.meta.url).pathname, PORT = Number(opt('port', 47148)), base = `http://127.0.0.1:${PORT}/`
const rate = Number(opt('throttle', 1)), runs = Number(opt('runs', 3)), only = opt('only', '')?.split(',').filter(Boolean), want = (k) => !only.length || only.includes(k)
const long = opt('long', '')

const server = spawn(process.execPath, [`${web}node_modules/vite/bin/vite.js`, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1', '--outDir', opt('dist', 'dist')], { cwd: web, stdio: ['ignore', 'pipe', 'inherit'] })
await new Promise((ok, no) => { server.stdout.on('data', (d) => String(d).includes(String(PORT)) && ok()); server.on('exit', (c) => no(new Error(`vite preview exited ${c}`))) })
const open = (dir) => chromium.launchPersistentContext(dir, { channel: 'chrome', headless: true, serviceWorkers: 'block', viewport: { width: 1280, height: 900 }, locale: 'en-GB', args: ['--enable-precise-memory-info'] })

/** In the page: the tasks over 50 ms, the longest gap between frames while asked, and `until(selector)`: the frame that shows it. */
const watch = () => {
  window.__long = []
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
  window.__shown = (sel, t0) => new Promise((ok) => {
    const look = () => (document.querySelector(sel) ? requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => ok(performance.now() - t0); c.port2.postMessage(0) }) : requestAnimationFrame(look))
    look()
  })
}
const rows = {}
const add = (name, ms) => { (rows[name] ??= []).push(ms); if (args.includes('--verbose')) console.error(`  ${name}: ${Math.round(ms)}`) }
const longest = (page, t0) => page.evaluate((t) => Math.max(0, ...window.__long.filter(([s]) => s >= t).map(([, d]) => d)), t0)
/** No long task for half a second; or 20 s, where one comes after another. */
const quiet = async (page) => { for (let last = -1, end = Date.now() + 20_000; Date.now() < end;) { const n = await page.evaluate(() => new Promise((ok) => requestIdleCallback(() => ok(window.__long.length), { timeout: 5000 }))); if (n === last) return; last = n; await page.waitForTimeout(500) } }

const PAGES = [
  ['Library', '#/library', '.lib-list li'], ['Me', '#/me', '.soc-profile-head'], ['Me: its laps', '#/me', '.soc-grid .soc-tile:not(.soc-skel) canvas'],
  ['Progress', '#/me?progress', '.soc-climb canvas'], ['Goals', '#/me?goals', '.soc-goals li, .soc-goal-where'], ['Track: board', '#/track/quillmere?class=Senior', '.soc-board tbody tr'],
  ['Track: best of', '#/track/quillmere?class=Senior', '.soc-bestof table'], ['Records', '#/records', '.soc-record'], ['Explore', '#/explore', '.soc-explore .soc-tile'],
  ['Activity', '#/activity', '.soc-activity li'], ['Clubs', '#/clubs', '.soc-clubs a'], ['Club', '#/club/c-early-grid', '.soc-board tbody tr'], ['A lap', `#/lap/${lapId(0)}`, '.soc-lap .soc-chart canvas'],
]

async function once(dir) {
  let ctx = await open(dir)
  const start = async (hash) => {
    const page = guardWaits(await ctx.newPage()), cdp = await ctx.newCDPSession(page)
    await page.addInitScript(watch)
    page.on('pageerror', (e) => console.error(`  page error: ${e.message}`))
    if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await page.goto(base + hash)
    return { page, cdp }
  }
  try {
    let { page, cdp } = await start('')
    if (want('start')) {
      for (const kind of ['cold', 'warm']) {
        if (kind === 'warm') await page.reload()
        add(`Home, ${kind} start`, await page.evaluate(() => window.__shown('.soc-feed .soc-card canvas', 0)))
        await quiet(page)
        add(`Home, ${kind} start: longest task`, await longest(page, 0))
      }
    }
    await page.waitForSelector('.soc-feed .soc-card canvas', { timeout: 120_000 })
    await quiet(page)
    const go = async (name, hash, sel) => {
      const t0 = await page.evaluate(() => performance.now())
      const ms = await page.evaluate(([h, s]) => { const t = performance.now(); location.hash = h; return Promise.race([window.__shown(s, t), new Promise((ok) => setTimeout(ok, 60_000, null))]) }, [hash, sel])
      await quiet(page)
      add(name, ms ?? NaN)
      add(`${name}: longest task`, await longest(page, t0))
    }
    // The best of everyone of a very busy class, by its address: the first time after the profile was made, and from then on (WEB-195).
    if (want('bestof')) {
      const [, hash, sel] = PAGES.find(([name]) => name === 'Track: best of')
      await go('Best of, from Home', hash, sel)
      for (let i = 0; i < 6; i++) {
        await page.goto('about:blank')
        await page.goto(base + hash)
        add(i ? 'Best of, opened by its address' : 'Best of, the first reload', await page.evaluate((s) => window.__shown(s, 0), sel))
        await quiet(page)
      }
      await page.evaluate(() => { location.hash = '#/' })
      await page.waitForSelector('.soc-feed .soc-card canvas')
      await quiet(page)
    }
    if (want('pages')) for (const [name, hash, sel] of PAGES) {
      await go(name, hash, sel)
      if (name === 'Library') {
        const ms = await page.evaluate(() => { const i = document.querySelector('.lib-bar input'), t = performance.now(); i.value = 'GX011007'; i.dispatchEvent(new Event('input', { bubbles: true })); return new Promise((ok) => { const look = () => (document.querySelectorAll('.lib-list li').length === 1 ? window.__shown('body', t).then(ok) : requestAnimationFrame(look)); look() }) })
        add('Library: a letter typed', ms)
      }
      await page.evaluate(() => { location.hash = '#/' })
      await page.waitForSelector('.soc-feed .soc-card canvas')
      await quiet(page)
    }
    // The library as a logbook (WEB-185): the entries are written into this run's copy, so that a profile seeded before has them too.
    if (want('logbook')) {
      const n = await page.evaluate(seedLogbook)
      // Written past the app: a page that has listed the library already (`pages`) would go on showing it without them.
      await page.reload()
      await page.waitForSelector('.soc-feed .soc-card canvas')
      await quiet(page)
      await go('Logbook', '#/library', '.lib-list .lib-diary')
      // `set`: what the control is given; `there`: the page says what came of it, in the frame that is timed.
      const pick = async (name, sel, value, there) => {
        const t0 = await page.evaluate(() => performance.now())
        add(name, await page.evaluate(([sel, value, there]) => {
          const e = document.querySelector(sel), t = performance.now(), is = new Function(`return ${there}`)
          if (value === null) scrollTo(0, 1e6); else { e.value = value; e.dispatchEvent(new Event(e.matches('select') ? 'change' : 'input', { bubbles: true })) }
          return new Promise((ok) => { const look = () => (is() ? window.__shown('body', t).then(ok) : performance.now() - t > 20_000 ? ok(NaN) : requestAnimationFrame(look)); look() })
        }, [sel, value, there]))
        await quiet(page)
        add(`${name}: longest task`, await longest(page, t0))
      }
      const some = `/^\\d+ of ${n} /.test(document.querySelector('.lib-count').textContent)`, all = `document.querySelector('.lib-count').textContent.startsWith('${n} ')`
      const find = '.lib-bar input', by = (label) => `.lib-bar select[aria-label=${label}]`
      await pick('Logbook: a word of a note', find, 'hairpin', some)
      await pick('Logbook: the search emptied', find, '', all)
      await pick('Logbook: wet days', by('Conditions'), 'wet', some)
      await pick('Logbook: all days again', by('Conditions'), '', all)
      await pick('Logbook: the home track and its chart', by('Track'), 'Circuit 1', `${some} && document.querySelector('.pb-chart .dot')`)
      await pick('Logbook: searched with the chart there', find, 'carb', `document.querySelectorAll('.lib-list > li').length && [...document.querySelectorAll('.lib-list > li')].every((l) => /Carb/.test(l.textContent))`)
      await pick('Logbook: emptied with the chart there', find, '', `document.querySelectorAll('.lib-list > li').length === 40`)
      await pick('Logbook: 40 rows more', '.lib-list', null, `document.querySelectorAll('.lib-list > li').length > 40`)
      await page.evaluate(() => { location.hash = '#/' })
      await page.waitForSelector('.soc-feed .soc-card canvas')
      await quiet(page)
    }
    if (want('home')) {
      await page.evaluate(() => { window.__gaps = []; window.__long.length = 0; let last = 0; const f = (t) => { if (!window.__gaps) return; if (last) window.__gaps.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
      for (let i = 0; i < 4; i++) await cdp.send('Input.synthesizeScrollGesture', { x: 500, y: 600, yDistance: -12000, speed: 8000, gestureSourceType: 'mouse' })
      add('Home scrolled: longest task', await longest(page, 0))
      add('Home scrolled: longest gap', await page.evaluate(() => { const g = window.__gaps; window.__gaps = null; return Math.max(...g) }))
      await quiet(page)
      await page.evaluate(() => { document.querySelector('.soc-card:nth-child(4) .soc-thumb, .soc-card .soc-thumb').click() })
      await page.waitForSelector('.soc-lap canvas, .soc-session canvas')
      await quiet(page)
      const t0 = await page.evaluate(() => performance.now())
      add('Back to Home', await page.evaluate(() => { const t = performance.now(); history.back(); return window.__shown('.soc-feed .soc-card canvas', t) }))
      await quiet(page)
      add('Back to Home: longest task', await longest(page, t0))
    }
    if (want('search')) {
      await page.evaluate(() => { location.hash = '#/search' })
      await page.waitForSelector('.soc-search .soc-people li')
      await quiet(page)
      const t0 = await page.evaluate(() => performance.now())
      for (const [text, n] of [['o', 0], ['ow', 0], ['owl', 1]]) {
        const ms = await page.evaluate(([v, n]) => { const i = document.querySelector('.soc-search input'), t = performance.now(), was = document.querySelector('.soc-search [role=status]')?.textContent; i.value = v; i.dispatchEvent(new Event('input', { bubbles: true }))
          return new Promise((ok) => { const look = () => ((n ? document.querySelectorAll('.soc-search [aria-labelledby=soc-s-d] li').length === n : document.querySelector('.soc-search [role=status]')?.textContent !== was) || performance.now() - t > 20_000 ? window.__shown('body', t).then(ok) : requestAnimationFrame(look)); look() }) }, [text, n])
        add('Search: a letter typed', ms)
      }
      add('Search: longest task', await longest(page, t0))
    }
    if (want('like')) {
      await page.evaluate((id) => { location.hash = `#/lap/${id}` }, lapId(1))
      await page.waitForSelector('.soc-lap .soc-chart canvas')
      await quiet(page)
      const t0 = await page.evaluate(() => performance.now())
      // Kept: its record is another one than before, or gone, for the seed may have liked it already.
      const [shown, kept] = await page.evaluate(async (id) => {
        const db = await new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => ok(o.result) }), rec = () => new Promise((ok) => { const g = db.transaction('social').objectStore('social').get(`like:${id}`); g.onsuccess = () => ok(JSON.stringify(g.result ?? null)) })
        const had = await rec(), b = document.querySelector('.soc-lap .soc-like'), was = b.ariaPressed, t = performance.now()
        b.click()
        const seen = new Promise((ok) => { const look = () => (document.querySelector('.soc-lap .soc-like').ariaPressed !== was ? window.__shown('body', t).then(ok) : requestAnimationFrame(look)); look() })
        while ((await rec()) === had) if (performance.now() - t > 30_000) return [await seen, NaN]
        const kept = performance.now() - t
        db.close()
        return [await seen, kept]
      }, lapId(1))
      add('A like: shown', shown)
      add('A like: kept', kept)
      await quiet(page)
      add('A like: longest task', await longest(page, t0))
    }
    if (want('memory')) {
      const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('Performance.enable'); const { metrics } = await cdp.send('Performance.getMetrics'), m = Object.fromEntries(metrics.map((x) => [x.name, x.value])); return [m.JSHeapUsedSize / 1e6, m.Nodes] }
      const round = async () => { for (const h of ['#/', '#/library', '#/me', '#/me?progress', '#/track/quillmere', '#/records', '#/explore', '#/activity', '#/clubs', `#/lap/${lapId(2)}`]) { await page.evaluate((x) => { location.hash = x }, h); await page.waitForTimeout(150 * rate); await quiet(page) } }
      await round()
      const [a, n] = await heap()
      for (let i = 0; i < 10; i++) await round()
      const [b, m] = await heap()
      add('Memory after one round (MB)', a)
      add('Memory after ten more (MB)', b)
      add('Nodes after one round', n)
      add('Nodes after ten more', m)
    }
    if (want('long') && long) {
      await page.goto('about:blank')
      await page.goto(`${base}#/analyse`)
      await page.waitForSelector('#drop')
      const files = readdirSync(long).filter((f) => /\.MP4$/i.test(f)).sort().map((f) => join(long, f))
      const t0 = Date.now(), pick = page.waitForEvent('filechooser')
      await page.evaluate(() => { window.showOpenFilePicker = undefined; document.getElementById('choose').click() })
      await (await pick).setFiles(files)
      await page.waitForFunction(() => document.querySelectorAll('section.laps tbody tr').length > 200, null, { timeout: 300_000 })
      add('Long session: its lap table', Date.now() - t0)
      await page.waitForSelector('canvas.lruler', { timeout: 60_000 })
      await quiet(page)
      const l0 = await page.evaluate(() => performance.now())
      add('Long session: a lap picked', await page.evaluate(() => { const row = document.querySelectorAll('section.laps tbody tr')[120], t = performance.now(); row.click(); return window.__shown('section.laps tbody tr:nth-child(121).sel', t) }))
      const bar = await page.locator('canvas.lruler').boundingBox()
      for (let i = 0; i <= 60; i++) await page.mouse.move(bar.x + (bar.width * i) / 60, bar.y + 4)
      await quiet(page)
      add('Long session: pick and ruler, longest task', await longest(page, l0))
      const l1 = await page.evaluate(() => performance.now())
      await page.evaluate(() => { const b = document.querySelector('section.laps'); b.scrollTop = 0 })
      const box = await page.locator('section.laps').boundingBox()
      await cdp.send('Input.synthesizeScrollGesture', { x: box.x + 40, y: box.y + box.height / 2, yDistance: -4000, speed: 4000, gestureSourceType: 'mouse' })
      add('Long session: table scrolled, longest task', await longest(page, l1))
      await page.waitForSelector('#nav button:has-text("Share lap")')
      const s0 = await page.evaluate(() => performance.now())
      add('Share sheet: tracks known', await page.evaluate(() => { const t = performance.now(); [...document.querySelectorAll('#nav button')].find((b) => /Share lap/.test(b.textContent)).click(); return window.__shown('.soc-share select[aria-busy=false], .soc-share .soc-offer .tnum', t) }))
      await quiet(page)
      await page.uncheck('.soc-share input[type=checkbox]').catch(() => {})
      add('A share: done', await page.evaluate(() => { const t = performance.now(); document.querySelector('.soc-share button[type=submit]').click(); return window.__shown('.soc-sheet .soc-acts a.primary', t) }))
      await quiet(page)
      add('A share: longest task', await longest(page, s0))
    }
  } finally {
    await ctx.close()
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'pacer-scale-'))
try {
  const seed = opt('seed', '')
  if (seed) {
    const ctx = await open(seed), page = guardWaits(await ctx.newPage()), t0 = Date.now(), MINE = 5000
    await page.goto(base)
    await page.waitForSelector('.soc-card canvas')
    if (opt('mid', '')) {
      const pick = page.waitForEvent('filechooser')
      await page.evaluate(() => { window.showOpenFilePicker = undefined; document.getElementById('choose').click() })
      await (await pick).setFiles(readdirSync(opt('mid')).filter((f) => /\.MP4$/i.test(f)).sort().map((f) => join(opt('mid'), f)))
      await answers(page, () => new Promise((ok) => { const o = indexedDB.open('pacer'); o.onsuccess = () => { const g = o.result.transaction('cache').objectStore('cache').count(); g.onsuccess = () => { o.result.close(); ok(g.result > 0) } } }), null, { timeout: 60_000, what: 'the recording is kept' })
    }
    await page.goto(`${base}manifest.webmanifest`)
    console.log(await page.evaluate(seedSocial, { mine: MINE, others: 3000, comments: 10_000, reactions: 10_000, recordings: 300, telemetry: true, apart: !args.includes('--older') }))
    if (opt('mid', '')) console.log('kept Sessions:', await page.evaluate(seedCaches, { n: 59 }))
    await page.evaluate(seedClips, { ids: Array.from({ length: 64 }, (_, k) => lapId(MINE - 1 - 7 * k)), bytes: 32e6 })
    await ctx.close()
    console.log(`seeded in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  } else {
    const loads = [loadavg()]
    let stopped = 0
    for (let i = 0; i < runs; i++) {
      const dir = join(tmp, `run${i}`)
      execFileSync('cp', ['-cR', opt('profile'), dir])
      rmSync(join(dir, 'Default/Service Worker'), { recursive: true, force: true })
      await once(dir).catch((e) => { stopped++; console.error(`  run ${i + 1}: ${e.message.split('\n').slice(0, 3).join(' ')}`) })
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      loads.push(loadavg())
    }
    const med = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)], out = Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { median: Math.round(med(v)), max: Math.round(Math.max(...v)), n: v.length }]))
    console.log(`${rate}x, ${runs} run(s), load ${loads.map((l) => l[0].toFixed(1)).join(' → ')}`)
    for (const [k, v] of Object.entries(out)) console.log(`  ${k.padEnd(48)} ${String(v.median).padStart(7)}  (max ${v.max}, n ${v.n})`)
    if (opt('out', '')) writeFileSync(opt('out'), JSON.stringify({ rate, loads, rows: out }, null, 1))
    const never = Object.keys(rows).filter((k) => !rows[k].every(Number.isFinite))
    if (stopped || never.length || !Object.keys(rows).length) {
      console.error(`${stopped} of ${runs} run(s) stopped; not there in time: ${never.join(', ') || 'none'}; ${Object.keys(rows).length} rows`)
      process.exitCode = 1
    }
  }
} finally {
  server.kill()
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
