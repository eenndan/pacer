// What an old phone on a slow line is spared (SRV-99), counted and not timed: PACER_SERVER=http://localhost:8787 node scripts/online/spared.mjs
// The app is put by for later only on a line that carries it; the parts of a lap's page ask a thing once; and what stood still for a quarter of a second comes in pieces. The figures: docs/next/old-phone.md.
import { chromium } from 'playwright'

const BASE = process.env.PACER_SERVER ?? 'http://localhost:8787', wait = (ms) => new Promise((f) => setTimeout(f, ms))
let bad = 0
const ok = (what, is) => { if (!is) bad++; console.log(`${is ? 'ok  ' : 'FAIL'} ${what}`) }
const until = async (f, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await f()) return true; return false }
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(BASE).hostname}`, '--autoplay-policy=no-user-gesture-required'] }), errors = [], PHONE = { width: 390, height: 844 }, phone = { viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
/** A slow machine: here it stands still for 0.15 s as the page begins, whatever machine this is; a quick one: the browser says nothing of long tasks. */
const SLOW = () => { const end = performance.now() + 150; setTimeout(() => { const e = performance.now() + 150; while (performance.now() < e); }, 300); while (performance.now() < end); }, QUICK = () => { const P = PerformanceObserver, was = P.prototype.observe; P.prototype.observe = function (o) { if (o?.type !== 'longtask') return was.call(this, o) } }
async function visitor(more, init, arg) {
  const ctx = await browser.newContext({ ...phone, serviceWorkers: 'block', ...more }), page = await ctx.newPage(), asked = []
  page.setDefaultTimeout(30_000)
  page.on('pageerror', (e) => errors.push(String(e.message)))
  page.on('request', (r) => { const { pathname } = new URL(r.url()); asked.push(pathname.startsWith('/api/') ? `${pathname.slice(5)} ${r.postData() ?? ''}` : pathname) })
  if (init) await page.addInitScript(init, arg)
  const ask = async (path, ...a) => (await (await ctx.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data: Object.fromEntries(a.map((v, i) => [i, v])) })).json()).value
  const me = await ask('more/account/local', `spared_${Math.random().toString(36).slice(2, 9)}`)
  return { ctx, page, ask, asked, me, go: (hash) => page.evaluate((h) => { location.hash = h }, hash), n: (re) => asked.filter((q) => re.test(q)).length }
}
try {
  // ---- What is put by for later. The browser's word for its line is made up; whether the worker was asked for is noted and it is not begun.
  const LATER = /\/(assets\/(scan\.worker|demo)[\w.-]*|core[\w.-]*\.wasm)$/, line = ({ is, app }) => {
    const c = Object.assign(new EventTarget(), is)
    Object.defineProperty(navigator, 'connection', { configurable: true, value: c })
    window.__line = (now) => { Object.assign(c, now); c.dispatchEvent(new Event('change')) }
    window.__put = 0
    navigator.serviceWorker.register = () => { window.__put++; return new Promise(() => {}) }
    if (app) { const was = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: standalone/.test(q) ? Object.defineProperty(was('all'), 'matches', { value: true }) : was(q)) }
  }
  const good = { saveData: false, effectiveType: '4g', downlink: 10 }, put = (v) => v.page.evaluate(() => window.__put)
  const of = async (is, app) => { const v = await visitor({ serviceWorkers: 'allow' }, line, { is: { ...good, ...is }, app }); await v.page.goto(`${BASE}/#/tracks`); return v }
  const slow = [['somebody who saves data', { saveData: true }], ['1.6 Mbit/s', { downlink: 1.6 }], ['3g', { effectiveType: '3g' }]], held = []
  for (const [name, is] of slow) held.push([name, await of(is)])
  // Opened after them: once these have it, the others would have had it long ago.
  const wide = await of({}), home = await of({ saveData: true }, true)
  ok('on a good line the app is put by for later', await until(() => put(wide)) && await until(() => wide.n(/demo/) && wide.n(LATER) > 1))
  ok('and for an app on the home screen on any', await until(() => put(home)))
  await wait(1500)
  for (const [name, v] of held) ok(`not for ${name}`, await put(v) === 0 && v.n(LATER) === 0)
  await held[1][1].page.evaluate(() => window.__line({ downlink: 1.8 })); await wait(300)
  ok('a line that is a little better changes nothing', await put(held[1][1]) === 0)
  await held[1][1].page.evaluate(() => { window.__line({ downlink: 9 }); window.__line({ downlink: 9.5 }) })
  ok('on a good one it comes, once', await until(() => put(held[1][1])) && (await wait(1500), await put(held[1][1])) === 1)
  const own = await visitor({ serviceWorkers: 'allow' }, line, { is: { ...good, saveData: true } })
  await own.page.goto(`${BASE}/#/analyse`)
  ok('where a recording is opened its reader comes on any line, and nothing else', await until(() => own.n(/scan\.worker/)) && (await wait(1500), await put(own)) === 0 && !own.n(/\/demo[\w.-]*\.bin/))
  await held[0][1].go('#/analyse')
  ok('from another page of the app too', await until(() => held[0][1].n(/scan\.worker/)) && await put(held[0][1]) === 0)
  for (const v of [wide, home, own, ...held.map(([, x]) => x)]) await v.ctx.close()

  // ---- What a lap asks.
  const v = await visitor(), other = await visitor(), feed = (await v.ask('social/feed')).items.filter((p) => p.author.id !== v.me?.id), [a, b] = feed.map((p) => p.id)
  await v.page.goto(`${BASE}/#/tracks`)
  await until(() => v.n(/^social\/activity /) && v.n(/^more\/requests\/fresh/)); await wait(500)
  const quiet = async () => { let n = -1; await until(async () => { const was = n; n = v.asked.length; await wait(900); return was === n || v.asked.length === n }) }, open = async (id) => { v.asked.length = 0; await v.go(`#/lap/${id}`); await v.page.getByRole('main').getByRole('button', { name: /^Like, / }).waitFor(); await until(() => v.n(/^community\/analyses\/analyses /)); await quiet() }
  await open(a)
  const ONCE = ['social/me', 'community/places/gistAt', 'community/places/placeReactions', 'social/telemetry', 'social/post'], twice = () => ONCE.flatMap((p) => { const all = v.asked.filter((q) => q.startsWith(`${p} `)); return all.length > new Set(all).size ? [p] : [] })
  ok(`the parts of a lap's page ask a thing once${twice().length ? `: not ${twice().join(', ')}` : ` (${v.n(/^(social|community|more)\//)} questions)`}`, v.n(/gistAt/) > 0 && !twice().length)
  const BELL = /^(social\/(unread|activity)|community\/messages\/unreadThreads|more\/requests\/fresh) /
  await open(b)
  ok(`and from lap to lap the bell is not asked for anew (${v.n(/^(social|community|more)\//)} questions)`, !v.n(BELL))
  // Within the moment an answer is good for: there and back, with a press on Like between. (On a machine too slow for that it is asked again anyway.)
  const gist = new RegExp(`gistAt .*${a}`), like = v.page.getByRole('main').getByRole('button', { name: /^Like, / })
  v.asked.length = 0; await Promise.all([v.page.waitForResponse((r) => r.url().endsWith('gistAt') && r.request().postData().includes(a)), v.go(`#/lap/${a}`)]); await like.waitFor()
  await Promise.all([v.page.waitForResponse((r) => r.url().endsWith('social/like')), like.click()])
  await v.go('#/tracks'); v.asked.length = 0; await v.go(`#/lap/${a}`)
  ok('what was written meanwhile is asked for, not remembered', await until(() => v.n(gist), 10_000))
  await quiet(); v.asked.length = 0
  await other.ask('social/follow', v.me?.handle ?? (await v.ask('social/me')).handle, true)
  ok('somebody follows them: the bell is asked at once, by the server\'s word', await until(() => v.n(/^social\/unread /)) && await until(() => v.page.evaluate(() => !!document.querySelector('#nav .activity.new, #topbar .activity.new'))))
  await v.go('#/activity'); await until(() => v.n(/^social\/seen /)); await quiet(); v.asked.length = 0
  await v.go('#/tracks')
  ok('and after Activity it is asked again', await until(() => v.n(/^social\/unread /)))
  await v.ctx.close()

  // ---- What came in one piece. Each page is noted as it was when its first piece was put in: what is under it is not there yet, and comes by itself.
  const noted = ({ first, then }) => { window.__first = null; new MutationObserver(() => { if (window.__first === null && document.querySelector(first)) window.__first = document.querySelectorAll(then).length }).observe(document, { childList: true, subtree: true }) }
  const pair = feed.flatMap((p) => { const q = feed.find((o) => o.id !== p.id && o.track.id === p.track.id); return q ? [`#/compare/${p.id}/${q.id}`] : [] })[0], much = await visitor()
  const { handle } = await much.ask('social/me')
  for (let i = 0; i < 12; i++) { const x = await browser.newContext(), says = (path, data) => x.request.post(`${BASE}/api/${path}`, { headers: { Origin: BASE }, data }); await says('more/account/local', { 0: `spared_${i}_${Math.random().toString(36).slice(2, 8)}` }); await says('social/follow', { 0: handle, 1: true }); await x.close() }
  for (const [name, make] of [['slow', SLOW], ['quick', QUICK]]) {
    const whole = name === 'quick', c = await visitor({}, noted, { first: '.cs-pin > *', then: 'main [aria-label=Show]' })
    await c.page.addInitScript(make); await c.page.goto(`${BASE}/#/tracks`); await wait(1500); await c.go(pair)
    await until(() => c.page.evaluate(() => window.__first !== null && !!document.querySelector('main [aria-label=Show]')))
    const under = await c.page.evaluate(() => [window.__first, document.querySelectorAll('main [aria-label=Show]').length])
    ok(`Compare on a ${name} phone: ${whole ? 'all of it at once' : 'the laps first, what is under them after'} (${under.join(', ')})`, under[0] === (whole ? 1 : 0) && under[1] === 1)
    await c.ctx.close()
    const page = await much.ctx.newPage(); await page.addInitScript(noted, { first: '.ac ol > li', then: '.ac ol > li' }); await page.addInitScript(make)
    await page.goto(`${BASE}/#/tracks`); await wait(1500); await page.evaluate(() => { location.hash = '#/activity' })
    await until(() => page.evaluate(() => document.querySelectorAll('.ac ol > li').length >= 12))
    const [one, all] = await page.evaluate(() => [window.__first, document.querySelectorAll('.ac ol > li').length])
    ok(`Activity on a ${name} phone: ${whole ? 'all rows at once' : 'eight rows, then the rest'} (${one}, ${all})`, all >= 12 && (whole ? one === all : one === 8))
    await page.close()
  }
  await much.ctx.close()
  // The first track in sight is the worker's there.
  const art = await visitor({}, () => {
    window.__own = window.__got = 0
    const was = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (i, ...r) { if (this.canvas.closest?.('.k-art')) i instanceof ImageBitmap ? window.__got++ : window.__own++; return was.call(this, i, ...r) }
  })
  await art.page.addInitScript(SLOW); await art.page.goto(`${BASE}/#/activity`); await wait(1500); await art.page.evaluate(() => { window.__own = window.__got = 0; location.hash = '#/' })
  await until(() => art.page.evaluate(() => window.__got + window.__own > 0)); const [drew, got] = await art.page.evaluate(() => [window.__own, window.__got])
  ok(`Home on a slow machine: its first track is drawn beside the page, not by it (${got} from there, ${drew} here)`, got > 0 && !drew)
  await art.ctx.close()
} catch (e) { bad++; console.log(`FAIL ${e.message.split('\n').slice(0, 6).join(' | ')}`) }
if (errors.length) { bad++; console.log('FAIL page errors:', [...new Set(errors)].join(' | ')) }
await browser.close()
console.log(bad ? `${bad} failed` : 'all is well')
process.exit(bad ? 1 : 0)
