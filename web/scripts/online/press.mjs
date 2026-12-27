// How the pages answer a press on a slow phone (SRV-96): from the finger's coming up to the first change one can see, and to what was asked for being there. Chrome of this machine with its
// page's thread `--cpu` times slower, 390x844, NOT a phone; the line is not slowed, so what is read is the page's own work.
//   --rtt 150: each question to the server takes so much longer, ms
//   --check: instead, counted and not timed: letters in search ask nothing until they rest, and all of them are in the address when a result is pressed at once; a picture tapped and then swiped keeps no mark; and a film on Watch that was not at rest as it began is shown (fails where not)
//   PACER_SERVER=before=http://127.0.0.1:8801,after=http://127.0.0.1:8800 npx tsx scripts/online/press.mjs [--only like,search] [--times 5] [--cpu 6] [--trace <folder>]
// The server is one that quick.mjs has filled. `cold`: the first time in a browser that has the app kept; `warm`: the same press again. A letter typed is told of the slowest of all.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const args = process.argv.slice(2), has = (k) => args.includes(k), of = (k, d) => (has(k) ? args[args.indexOf(k) + 1] : d), wait = (ms) => new Promise((ok) => setTimeout(ok, ms))
const times = Number(of('--times', 5)), cpu = Number(of('--cpu', 6)), folder = of('--trace', '')
const servers = (process.env.PACER_SERVER ?? 'http://127.0.0.1:8787').split(',').map((s) => { const [, name = 'now', url] = /^(?:(\w+)=)?(.+)$/.exec(s); return { name, url: url.replace(/\/$/, '').replace('127.0.0.1', 'localhost') } })
const middle = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1]
/** `at`: the page it is pressed on, `on`: there; `press`: what; `done`: what was asked for. `type`: letters instead. */
const DOES = {
  'open a lap from Home': { at: '#/', press: 'article .k-media-hit', done: '.ls-foot' },
  'open a lap from Explore': { at: '#/explore', press: 'a.pt[href^="#/lap/"]', done: '.ls-foot' },
  'open Compare from Home': { at: '#/', press: 'article .fd-compare', done: '.cmp .now' },
  'open Compare from a lap': { at: 'lap', press: 'main a[href^="#/compare/"]', done: '.cmp .now' },
  'tab: Explore': { at: '#/', press: '#nav a[href="#/explore"]', done: '.pt-grid:not([aria-busy]) .pt' },
  'tab: Watch': { at: '#/', press: '#nav a[href="#/watch"]', done: '.w-item:not([inert]) .w-time' },
  'tab: Me': { at: '#/', press: '#nav a[href="#/me"]', done: 'main .pf' },
  'tab: Home': { at: '#/explore', press: '#nav a[href="#/"]:not(.nav-brand)', done: 'article .fd-facts' },
  'to Messages': { at: '#/', press: '#topbar a[href="#/messages"]', done: 'main a[href^="#/messages/"]' },
  'Explore: Tracks': { at: '#/explore', press: '.soc-tabs a[href="#/tracks"]', done: 'main a[href^="#/t"]:not([href="#/tracks"])' },
  'Explore: Drivers': { at: '#/explore', press: '.soc-tabs a[href="#/explore?drivers"]', done: '.dcs .dc' },
  'like on Home': { at: '#/', press: 'article .fd-like', done: 'article .fd-like', pressed: true },
  'like on a lap': { at: 'lap', press: 'main .lp-acts button[aria-pressed]', done: 'main .lp-acts button[aria-pressed]', pressed: true },
  'type in search': { at: '#/search', press: 'input[type=search], input[role=combobox]', type: 'marrow', done: 'main a[href^="#/track/"], main a[href^="#/lap/"], main a[href^="#/u/"]' },
  'type a message': { at: 'talk', press: 'main textarea, main [contenteditable]', type: 'later on the brakes' },
}
const only = of('--only', ''), names = Object.keys(DOES).filter((n) => !only || only.split(',').some((o) => n.toLowerCase().includes(o.toLowerCase())))

/** In the page: what changes by itself before the press (a film's clock) is not counted as an answer. */
function ready({ done, pressed }) {
  const own = new Set(), p = (window.__p = { up: 0, first: 0, done: 0, what: '' }), seen = (e) => { const r = e.getBoundingClientRect?.(); return !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }
  const el = (n) => (n.nodeType === 1 ? n : n.parentElement), was = pressed && [...document.querySelectorAll(done)].map((e) => e.getAttribute('aria-pressed')).join()
  const paint = (k) => { if (!p[k]) { p[k] = -1; requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => { p[k] = performance.now() - p.up }; c.port2.postMessage(0) }) } }
  const isDone = () => (pressed ? [...document.querySelectorAll(done)].map((e) => e.getAttribute('aria-pressed')).join() !== was : done && location.hash !== p.hash && [...document.querySelectorAll(done)].some((e) => e.checkVisibility() && seen(e)))
  new MutationObserver((all) => {
    if (!p.up) { for (const m of all) own.add(el(m.target)); return }
    if (!p.first) for (const m of all) { const e = el(m.target); if (e && !own.has(e) && e !== document.body && e !== document.documentElement && !e.closest('.soc-sr, .fd-pull') && !(m.type === 'attributes' && /^(data-coming|data-id|href)$/.test(m.attributeName)) && (seen(e) || e.matches('main'))) { p.what = `${m.type} ${m.attributeName ?? ''} ${e.tagName}.${e.className?.baseVal ?? e.className}`.slice(0, 80); paint('first'); break } }
    if (!p.done && isDone()) paint('done')
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
  addEventListener('pointerup', (e) => { if (!p.up && p.armed) { p.up = e.timeStamp; p.hash = location.hash } }, true)
}
async function press(page, touch, d, cdp) {
  await page.locator(d.press).filter({ visible: true }).first().scrollIntoViewIfNeeded()
  await page.evaluate(ready, d); await wait(700)
  const spot = await page.evaluate((sel) => { for (const e of document.querySelectorAll(sel)) { const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; if (e.checkVisibility() && r.width && e.contains(document.elementFromPoint(x, y))) return [x, y] } return null }, d.press)
  if (!spot) throw new Error('what is to be pressed is covered')
  await page.evaluate(() => { __p.armed = true })
  await touch('touchStart', spot); await wait(60); await touch('touchEnd')
  await page.waitForFunction((want) => __p.first > 0 && (!want || __p.done > 0), !!d.done, { timeout: 20_000, polling: 50 })
  return page.evaluate(() => ({ first: __p.first, done: __p.done, what: __p.what }))
}
/** Each letter from its key to the next picture, as the browser itself tells it (event timing). */
async function letters(page, touch, d) {
  await page.locator(d.press).filter({ visible: true }).first().click()
  await page.evaluate(() => { window.__k = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (/^(keydown|input|beforeinput)$/.test(e.name)) __k.push(e.duration) }).observe({ type: 'event', durationThreshold: 16 }) })
  await wait(800)
  for (const c of d.type) { await page.keyboard.press(c === ' ' ? 'Space' : c); await wait(170) }
  await wait(1200)
  const k = await page.evaluate(() => __k)
  return { first: Math.max(16, ...k), done: 0, what: `${k.length} told` }
}
async function one(server, name, k) {
  const d = DOES[name], browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost', '--autoplay-policy=no-user-gesture-required'] })
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'en-GB' }), post = async (at, v) => (await (await ctx.request.post(`${server.url}/api/${at}`, { data: { 0: v }, headers: { Origin: server.url } })).json()).value
    await post('more/account/local', 'quick_me')
    const at = d.at === 'lap' ? `#/lap/${(await post('social/userLaps', 'quick_1')).items[0].id}` : d.at === 'talk' ? `#/messages/${(await post('community/messages/threads')).items[0].id}` : d.at
    if (of('--rtt', 0)) await ctx.route('**/api/**', async (r) => { await wait(Number(of('--rtt', 0))); await r.continue().catch(() => {}) })
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] })
    page.on('pageerror', (e) => console.log(`     thrown in the page: ${e.message.split('\n')[0]}`))
    const out = []
    for (const again of [false, true]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      if (again) await page.evaluate((h) => { location.hash = h }, at); else await page.goto(`${server.url}/${at}`)
      await page.locator(d.press).filter({ visible: true }).first().waitFor({ timeout: 20_000 }); await wait(again ? 1500 : 3000)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu }); await wait(500)
      const events = [], traced = folder && k === 0
      if (traced) { cdp.on('Tracing.dataCollected', (e) => events.push(...e.value)); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'toplevel', 'blink', 'disabled-by-default-v8.cpu_profiler', '__metadata'], excludedCategories: ['*'] } }) }
      out.push(await (d.type ? letters(page, touch, d) : press(page, touch, d)))
      if (traced) { const end = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok)); await cdp.send('Tracing.end'); await end; cdp.removeAllListeners('Tracing.dataCollected'); mkdirSync(folder, { recursive: true }); writeFileSync(join(folder, `${name.replace(/\W+/g, '-')}-${server.name}-${again ? 'warm' : 'cold'}.json`), JSON.stringify({ traceEvents: events })) }
      await page.goto('about:blank').catch(() => {}); if (!again) await page.goto(`${server.url}/${at}`)
    }
    return out
  } finally { await browser.close() }
}
async function check(server) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }), said = []
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'en-GB' }), post = async (at, v) => (await (await ctx.request.post(`${server.url}/api/${at}`, { data: { 0: v }, headers: { Origin: server.url } })).json()).value
    await post('more/account/local', 'quick_me')
    const s = await ctx.newPage(), field = s.locator('input[type=search]')
    await s.goto(`${server.url}/#/search?q=ma`); await s.locator('.sch-found a').first().waitFor(); await wait(1500)
    const asks = []; s.on('request', (r) => { const u = /\/api\/(.+)$/.exec(r.url())?.[1]; if (u) asks.push(`${u} ${(r.postData() ?? '').slice(0, 60)}`) })
    await field.focus(); await s.keyboard.press('End')
    for (const c of 'rrow') { await s.keyboard.press(c); await wait(90) }
    const mine = () => asks.filter((a) => /"(text":")?ma/.test(a)).length, during = mine(); await wait(1800); if (has('--detail')) console.log(asks.join('\n'))
    const end = await s.evaluate(() => [document.querySelector('input[type=search]').value, decodeURIComponent(location.hash)])
    said.push([during <= 0 && mine() > during, `four letters in search: ${during} questions asked while they came, ${mine() - during} after`], [end[0] === 'marrow' && end[1] === '#/search?q=marrow', `and it stands at "${end[0]}", ${end[1]}`])
    await s.keyboard.press('s'); await s.locator('.sch-found a').first().evaluate((e) => e.click()); await wait(700)
    await s.goBack(); await s.locator('input[type=search]').waitFor(); await wait(500)
    said.push([await s.locator('input[type=search]').inputValue() === 'marrows', `a letter, a result pressed at once, and Back: "${await s.locator('input[type=search]').inputValue()}"`])
    const h = await ctx.newPage(), cdp = await ctx.newCDPSession(h), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] })
    await h.goto(`${server.url}/#/`); await h.locator('article .k-media-hit').first().waitFor(); await wait(2500)
    const r = await h.locator('article .k-media-hit').first().boundingBox(), x = r.x + r.width / 2, y = r.y + 200
    await touch('touchStart', x, y); await wait(30); await touch('touchEnd'); await wait(60)
    const felt = await h.locator('.k-media[data-felt]').count()
    await touch('touchStart', x, y); for (let i = 1; i <= 8; i++) { await touch('touchMove', x, y - 25 * i); await wait(10) } await touch('touchEnd'); await wait(900)
    said.push([felt === 1 && !(await h.locator('.k-media[data-felt]').count()), `a picture tapped is ${felt ? '' : 'NOT '}felt; swiped straight after, ${await h.locator('.k-media[data-felt]').count()} keep the mark`])
    const w = await ctx.newPage(), id = (await post('social/userLaps', 'quick_3')).items[0].id
    // For 300 ms after each of the three the page listened to, the film says it is on its way to another place.
    await w.addInitScript(() => { const until = new WeakMap(), P = HTMLMediaElement.prototype, d = Object.getOwnPropertyDescriptor(P, 'seeking'); for (const e of ['loadeddata', 'seeked', 'playing']) addEventListener(e, (x) => until.set(x.target, performance.now() + 300), true); Object.defineProperty(P, 'seeking', { configurable: true, get() { return performance.now() < (until.get(this) ?? 0) || d.get.call(this) } }) })
    await w.goto(`${server.url}/#/watch/${id}`)
    const shown = await w.waitForFunction(() => document.querySelector('.w-item:not([inert]) video.seen'), null, { timeout: 12_000 }).then(() => true, () => false), runs = await w.evaluate(() => { const v = document.querySelector('.w-item:not([inert]) video'); return v ? `${v.currentTime.toFixed(1)} s, ${v.paused ? 'stands' : 'runs'}` : 'none' })
    said.push([shown, `a film that is not at rest as it begins is ${shown ? 'shown' : 'NOT shown'} (${runs})`])
  } finally { await browser.close() }
  for (const [ok, line] of said) console.log(`${ok ? 'ok   ' : 'FAIL '} ${server.name}: ${line}`)
  return said.every(([ok]) => ok)
}
if (has('--check')) { let ok = true; for (const s of servers) ok = (await check(s)) && ok; process.exit(ok ? 0 : 1) }
const rows = []
for (const name of names) for (const s of servers) {
  const all = []
  for (let k = 0; k < times; k++) try { all.push(await one(s, name, k)) } catch (e) { console.log(`FAIL ${name} on ${s.name}: ${e.message.split('\n')[0]}`) }
  if (!all.length) continue
  const cell = (i, k) => { const xs = all.map((r) => r[i][k]).filter((x) => x > 0); return xs.length ? `${Math.round(middle(xs))} (${Math.round(Math.max(...xs))})` : '' }
  rows.push(`| ${name}${servers.length > 1 ? `, ${s.name}` : ''} | ${[cell(0, 'first'), cell(0, 'done'), cell(1, 'first'), cell(1, 'done')].join(' | ')} |`)
  console.error(rows.at(-1), all[0][0].what)
}
console.log(`\n| ${cpu}x, ms: the middle of ${times} (the worst) | cold: first change | cold: there | warm: first change | warm: there |\n|---|---:|---:|---:|---:|\n${rows.join('\n')}`)
