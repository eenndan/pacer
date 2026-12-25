// What a phone meets (SRV-45), measured: `node scripts/phone/measure.mjs http://127.0.0.1:8945/ [--cpu 4] [--as handle] [--only first,tap,scroll,lap,compare]`.
// Chrome as a phone, its processor slowed, a slow line for the first picture. Figures to read, not a check: they follow the machine's load.
//   first    a cold visit on slow 4G: first words, largest picture, the first lap's picture, long tasks until then
//   tap      each page: from a tap to the frame that answers it (Event Timing), and the longest task that followed
//   scroll   Home, Watch, a talk, thrown by a finger: frames that came late, long tasks
//   lap      a lap opened from Home and gone back from · compare    its bar dragged
//   watch    Watch alone, twice, and which films played (not among those run by themselves)
//   --minutes 20     goes round the pages for so long; memory at each fifth of it
import { chromium } from 'playwright'

const args = process.argv.slice(2), after = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args.splice(i, 2)[1] }
const cpu = Number(after('--cpu', 4)), as = after('--as', ''), minutes = Number(after('--minutes', 0)), only = after('--only', 'first,tap,scroll,lap,compare').split(','), url = args[0] ?? 'http://127.0.0.1:4173/'
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] })
const out = {}, row = (k, v) => { out[k] = v; console.log(k.padEnd(34), v) }

async function open({ line = false, slow = true } = {}) {
  const ctx = await browser.newContext(PHONE), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page)
  page.setDefaultTimeout(30_000)
  await page.addInitScript(() => {
    const m = (window.__m = { long: [], ev: [], lcp: 0, gaps: [], on: false })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) m.long.push([e.startTime, e.duration]) }).observe({ type: 'longtask', buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) m.ev.push([e.startTime, e.duration, e.name]) }).observe({ type: 'event', durationThreshold: 16, buffered: true })
    new PerformanceObserver((l) => { for (const e of l.getEntries()) m.lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
    let last = 0
    const f = (t) => { if (m.on && last) m.gaps.push(t - last); last = t; requestAnimationFrame(f) }
    requestAnimationFrame(f)
  })
  if (as) await page.request.post(`${url}api/more/account/local`, { data: { 0: as }, headers: { Origin: new URL(url).origin } })
  if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  if (line) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 }) }
  return { ctx, page, cdp }
}
const long = (l) => `${l.length} long, ${Math.round(Math.max(0, ...l.map((x) => x[1])))} ms at most`
const lapSeen = () => [...document.querySelectorAll('article canvas, article img')].some((e) => (e.naturalWidth ?? e.width) && e.checkVisibility() && e.getBoundingClientRect().top < innerHeight) && performance.now()

if (only.includes('first')) for (let i = 0; i < 3; i++) {
  const { ctx, page } = await open({ line: true })
  await page.goto(`${url}#/`, { waitUntil: 'commit' })
  const t = await page.waitForFunction(lapSeen, null, { polling: 50, timeout: 60_000 }).then((h) => h.jsonValue(), () => NaN)
  await page.waitForTimeout(3000)
  const r = await page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, lcp: __m.lcp, long: __m.long, kb: performance.getEntriesByType('resource').reduce((s, e) => s + e.transferSize, 0) / 1024 }))
  row(`first ${i + 1}`, `words ${Math.round(r.fcp)}, largest ${Math.round(r.lcp)}, a lap's picture ${Math.round(t)} ms · ${long(r.long)} · ${Math.round(r.kb)} KB`)
  await ctx.close()
}

const settle = async (page) => { await page.waitForFunction(() => !document.querySelector('main [aria-busy=true]'), null, { timeout: 15_000 }).catch(() => {}); await page.waitForTimeout(1200) }
/** The tap: what is touched, and how long until the frame that shows it. */
async function tap(page, name, loc) {
  const el = loc.first()
  if (!(await el.isVisible().catch(() => false))) return row(name, 'nothing to tap')
  await page.evaluate(() => { __m.ev.length = 0; __m.long.length = 0 })
  await el.tap({ timeout: 5000 }).catch((e) => row(`${name} !`, e.message.split('\n')[0]))
  await page.waitForTimeout(1500)
  const r = await page.evaluate(() => ({ ev: Math.max(0, ...__m.ev.map((e) => e[1])), long: __m.long }))
  row(name, `answered in ${r.ev || '<16'} ms · ${long(r.long)}`)
}
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h }, hash); await settle(page) }
const first = (page, sel) => page.locator(sel).filter({ visible: true })
const lapOf = (page) => page.evaluate(() => /#\/lap\/([^/?"]+)/.exec([...document.querySelectorAll('a[href^="#/lap/"]')].map((a) => a.getAttribute('href')).join(' '))?.[1])

if (only.includes('tap')) {
  const { ctx, page } = await open()
  await page.goto(`${url}#/`)
  await settle(page); await page.waitForTimeout(4000)
  const id = await lapOf(page) ?? 's1'
  await tap(page, 'tap Home: like', first(page, 'article button[aria-pressed]'))
  await tap(page, 'tap Home: comments', first(page, 'article button[aria-label*=omment], article a[href*=comments]'))
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  await tap(page, 'tap Home: + (Create)', first(page, '#topbar .create'))
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  for (const [name, href] of [['Watch', '#/watch'], ['Compare', '#/compare'], ['Explore', '#/explore'], ['Me', '#/me'], ['Home', '#/']]) { await tap(page, `tap bar: ${name}`, page.locator(`#nav a[href="${href}"]`)); await settle(page) }
  for (const [name, hash, sel] of [['Lap: like', `#/lap/${id}`, 'main button[aria-pressed]'], ['Explore: a tab', '#/explore', 'main .soc-tabs a:not([aria-current])'], ['Tracks: a tab', '#/tracks', 'main .soc-tabs a[href="#/records"]'], ['Records: a filter', '#/records', 'main button'], ['Me: a tab', '#/me', 'main a[href="#/me?progress"]'], ['Activity: a row', '#/activity', 'main a, main button'], ['Messages: a talk', '#/messages', 'main a[href^="#/messages/"]'], ['Clubs: a club', '#/clubs', 'main a[href^="#/club/"]'], ['Search: the field', '#/search', 'main input'], ['Settings', '#/me?settings', 'main button'], ['Watch: pause', '#/watch', '.w-pic'], ['Compare: a pair', '#/compare', 'main a[href^="#/compare/"]']]) { await go(page, hash); await tap(page, `tap ${name}`, first(page, sel)) }
  await ctx.close()
}

/** A finger thrown `times` over the page at x, y; late: a frame that came after more than one and a half of its time. */
async function fling(page, cdp, name, { x = 195, y = 600, by = -420, times = 8 } = {}) {
  await page.evaluate(() => { __m.gaps.length = 0; __m.long.length = 0; __m.on = true })
  for (let i = 0; i < times; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let k = 1; k <= 10; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (by * k) / 10 }] }); await page.waitForTimeout(8) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(650)
  }
  const r = await page.evaluate(() => { __m.on = false; return { gaps: __m.gaps, long: __m.long } }), late = r.gaps.filter((g) => g > 25), lost = r.gaps.reduce((s, g) => s + Math.max(0, Math.round(g / 16.67) - 1), 0)
  row(name, `${r.gaps.length} frames, ${late.length} late, ${lost} lost (${(100 * lost / (r.gaps.length + lost)).toFixed(1)} %), worst ${Math.round(Math.max(...r.gaps))} ms · ${long(r.long)}`)
}
if (only.includes('scroll')) {
  const { ctx, page, cdp } = await open()
  await page.goto(`${url}#/`); await settle(page); await page.waitForTimeout(6000)
  await fling(page, cdp, 'scroll Home, first time', { times: 12 })
  await fling(page, cdp, 'scroll Home, back up', { by: 420, y: 250, times: 12 })
  await page.waitForTimeout(1500)
  await fling(page, cdp, 'scroll Home, again', { times: 12 })
  await go(page, '#/watch'); await page.waitForTimeout(2500)
  await fling(page, cdp, 'scroll Watch', { times: 8 })
  await go(page, '#/messages')
  const talk = await page.evaluate(() => document.querySelector('main a[href^="#/messages/"]')?.getAttribute('href'))
  if (talk) { await go(page, talk); await fling(page, cdp, 'scroll a talk', { by: 380, y: 250, times: 6 }) }
  for (const [n, h] of [['Explore', '#/explore'], ['Me', '#/me'], ['Records', '#/records']]) { await go(page, h); await fling(page, cdp, `scroll ${n}`, { times: 5 }) }
  await ctx.close()
}
// Watch alone, from a new browser context each time: two builds are told apart only by several of these in turn (SRV-56).
if (only.includes('watch')) for (let i = 0; i < 2; i++) {
  const { ctx, page, cdp } = await open()
  await page.addInitScript(() => { const f = (window.__films = {}); document.addEventListener('playing', (e) => { const w = e.target.videoWidth; f[w] = (f[w] ?? 0) + 1 }, true) })
  await page.goto(`${url}#/watch`); await settle(page); await page.waitForTimeout(4000)
  await fling(page, cdp, `watch ${i + 1}, first time`, { times: 12 })
  await fling(page, cdp, `watch ${i + 1}, back up`, { by: 420, y: 250, times: 12 })
  row(`watch ${i + 1}, films begun`, await page.evaluate(() => Object.entries(__films).map(([w, n]) => `${n} of ${w} px`).join(', ')) || 'none')
  await ctx.close()
}
if (only.includes('lap')) {
  const { ctx, page } = await open()
  await page.goto(`${url}#/`); await settle(page); await page.waitForTimeout(5000)
  for (let i = 0; i < 4; i++) {
    const hit = first(page, 'article .k-media-hit').first()
    await page.evaluate(() => { __m.gaps.length = 0; __m.long.length = 0; __m.ev.length = 0; __m.on = true; window.__t = 0; addEventListener('pointerup', (e) => { __t = e.timeStamp }, { once: true, capture: true }) })
    await hit.tap()
    const there = await page.waitForFunction(() => document.querySelector('[data-lap-media]') && performance.now() - __t, null, { polling: 'raf' }).then((h) => h.jsonValue())
    await page.waitForTimeout(1500)
    const a = await page.evaluate(() => ({ gap: Math.max(...__m.gaps), long: [...__m.long] }))
    await page.evaluate(() => { __m.gaps.length = 0; __m.long.length = 0; window.__t = performance.now(); history.back() })
    const back = await page.waitForFunction(() => document.querySelector('.soc-list article') && performance.now() - __t, null, { polling: 'raf' }).then((h) => h.jsonValue())
    await page.waitForTimeout(1500)
    const b = await page.evaluate(() => ({ gap: Math.max(...__m.gaps), long: [...__m.long] }))
    row(`lap ${i + 1}`, `open ${Math.round(there)} ms (${long(a.long)}, gap ${Math.round(a.gap)}) · back ${Math.round(back)} ms (${long(b.long)}, gap ${Math.round(b.gap)})`)
  }
  await ctx.close()
}
if (only.includes('compare')) {
  const { ctx, page, cdp } = await open()
  await page.goto(`${url}#/compare`); await settle(page)
  const pairOf = () => page.evaluate(() => [...document.querySelectorAll('main a[href^="#/compare/"]')].find((a) => a.getAttribute('href').split('/').length > 3)?.getAttribute('href'))
  let pair = await pairOf()
  // Nobody is compared yet: two laps of one track.
  if (!pair) {
    await go(page, '#/tracks'); await settle(page)
    for (const t of (await page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="#/track/"]')].map((a) => a.getAttribute('href').split('?')[0]))])).slice(0, 6)) {
      await go(page, t); await settle(page)
      const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('main a[href^="#/lap/"]')].map((a) => a.getAttribute('href').split('/')[2].split('?')[0]))])
      if (ids.length > 1) { pair = `#/compare/${ids[0]}/${ids[1]}`; break }
    }
  }
  await go(page, pair); await page.waitForTimeout(6000)
  await tap(page, 'tap Compare: play or stop', first(page, '.cmp-play, .cmp button[aria-label=Play], .cmp button[aria-label=Pause], .cmp button[aria-label=Stop]'))
  const bar = await page.locator('.cmp-scrub, input.soc-scrub').first().boundingBox().catch(() => null)
  if (!bar) row('compare', 'no bar')
  else {
    await page.evaluate(() => { __m.gaps.length = 0; __m.long.length = 0; __m.on = true })
    const y = bar.y + bar.height / 2, at = (f) => [{ x: bar.x + 20 + (bar.width - 40) * f, y }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0.1) })
    for (let i = 0; i < 240; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(0.5 + 0.4 * Math.sin(i / 20)) }); await page.waitForTimeout(12) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const r = await page.evaluate(() => ({ gaps: __m.gaps, long: __m.long })), lost = r.gaps.reduce((s, g) => s + Math.max(0, Math.round(g / 16.67) - 1), 0)
    row('compare dragged', `${r.gaps.length} frames, ${lost} lost, worst ${Math.round(Math.max(...r.gaps))} ms · ${long(r.long)}`)
    await page.evaluate(() => scrollTo(0, 0)); await fling(page, cdp, 'scroll Compare', { times: 6, y: 760, by: -400 })
  }
  await ctx.close()
}
if (minutes) {
  const { ctx, page, cdp } = await open({ slow: false }), end = Date.now() + minutes * 60_000
  await cdp.send('Performance.enable')
  await page.goto(`${url}#/`); await settle(page)
  const mem = async (n) => { await go(page, '#/about'); await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); row(`memory ${n}`, `${(m.JSHeapUsedSize / 1e6).toFixed(1)} MB, ${m.Nodes} nodes, ${m.JSEventListeners} listeners`) }
  let round = 0, next = Date.now()
  while (Date.now() < end) {
    if (Date.now() >= next) { await mem(`after ${Math.round((minutes * 60_000 - (end - Date.now())) / 60_000)} min, round ${round}`); next += minutes * 12_000 }
    for (const h of ['#/', '#/watch', '#/explore', '#/compare', '#/me', '#/messages', '#/records', '#/activity']) {
      await go(page, h)
      for (let i = 0; i < 3; i++) { await cdp.send('Input.synthesizeScrollGesture', { x: 195, y: 500, yDistance: -900, speed: 3000 }).catch(() => {}) }
      if (h === '#/') { await first(page, 'article .k-media-hit').first().tap({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(1200); await page.goBack().catch(() => {}); await page.waitForTimeout(500) }
    }
    round++
  }
  await mem(`at the end, round ${round}`)
  await ctx.close()
}
await browser.close()
