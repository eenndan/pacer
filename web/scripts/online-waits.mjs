// Before each online walk (scripts/online.mjs): a wait that waits for nothing is an error there too (wait-guard.mjs). `another` waited so for who was signed in, and ran into the page's own fresh start (#1695).
// And a Chrome that draws nothing more is woken (not one with a folder of its own, as `homescreen` has), as beside the walks of the app alone (awake.mjs).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { AWAKE, awake } from './awake.mjs'
import { guardWaits, tellsWhy } from './wait-guard.mjs'

const launch = chromium.launch.bind(chromium)
let times = 0
/** Once in a walk is Chrome's; more is what its pages ask of it, and it is red however it ends. online.mjs shows both lines. */
const woke = (page) => {
  times++
  console.log(`woken: Chrome drew nothing more at ${page.url().replace(/^https?:\/\/[^/]+/, '')}, and its drawing was begun anew (awake.mjs)`)
  if (times > 1) console.log(`FAIL Chrome stopped drawing ${times} times in this walk alone: once is Chrome's, more is what the pages ask of it`)
}
process.on('exit', () => { if (times > 1) process.exitCode ||= 1 })
/** A picture that goes into a file is for people to look at, and no walk judges by it. On a slow machine one ran out of its eight seconds and a walk that had been well was red (`club`, #1723):
 *  it is told of, and the walk goes on; so is one that was under way as another page was woken. One without a file is read by the walk, and is a fault as before. */
const keepsake = (page) => {
  const take = page.screenshot.bind(page)
  page.screenshot = (o = {}) => take(o).catch((e) => { if (!o.path || !(e.name === 'TimeoutError' || /Unable to capture screenshot/.test(e.message))) throw e; console.log(`told: no picture ${o.path.split('/').slice(-2).join('/')}: ${e.message.split('\n')[0]}`) })
}
/** What was open about when the walk said FAIL, for whoever looks at a red run on GitHub: $ONLINE_RED. Every walk had taken all its pictures there, a tenth of its time, and they were kept only where one was red. */
const red = process.env.ONLINE_RED, open = new Set(), taken = []
let reds = 0
/** And in words, for whoever reads the log and cannot fetch the picture: a press that came to nothing was red three times in a day, and nobody could say what it had met. */
/** The last presses that came to a page or a frame, and on what: whether one was lost on its way, or came and did nothing. */
const presses = () => {
  const all = window.__presses = []
  for (const k of ['pointerdown', 'pointerup', 'pointercancel', 'click']) addEventListener(k, (e) => { const on = e.target.closest?.('a, button, iframe, [role]') ?? e.target; all.push([k, `${on.localName ?? '?'} "${(on.getAttribute?.('aria-label') ?? on.textContent ?? '').trim().slice(0, 30)}"`, performance.now()]); if (all.length > 12) all.shift() }, true)
}
/** What each page asked for that has not come. */
const waits = new WeakMap(), asks = (p) => {
  const now = new Map()
  waits.set(p, now)
  p.on('request', (r) => now.set(r, Date.now()))
  for (const k of ['requestfinished', 'requestfailed']) p.on(k, (r) => now.delete(r))
}
/** A page in words, and the frames in it by their presses. */
/** Whether what is kept in this browser can be read, and how much there is: Home stood there without the recordings for 20 s, and nobody knew whether they were gone or the store did not answer (`nextdrive`). */
const store = async () => {
  const from = performance.now(), in_ = (f) => Promise.race([f, new Promise((ok) => setTimeout(ok, 1500, 'NO ANSWER'))]).catch((e) => String(e)), took = () => `after ${Math.round(performance.now() - from)} ms`
  const all = await in_(indexedDB.databases())
  if (!Array.isArray(all)) return `store: ${all}`
  const said = await Promise.all(all.slice(0, 5).map(async ({ name }) => {
    const db = await in_(new Promise((ok, no) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => ok('BLOCKED') }))
    if (!(db instanceof IDBDatabase)) return `${name} ${db}`
    const n = await in_(Promise.all([...db.objectStoreNames].filter((x) => /^(sessions|cache)$/.test(x)).map((x) => new Promise((ok, no) => { const r = db.transaction(x).objectStore(x).count(); r.onsuccess = () => ok(`${x} ${r.result}`); r.onerror = () => no(r.error) }))))
    db.close()
    return `${name} ${n}`
  }))
  const l = await in_(navigator.locks.query())
  return `store: ${said.join('; ') || 'none'} ${took()}, locks ${l.held?.map((x) => x.name).join(' ') || 'none'}`
}
const words = async (p) => {
  const late = (f) => Promise.race([f, new Promise((ok) => setTimeout(ok, 3000, 'it does not answer'))]).catch(() => 'it cannot be asked'), open = [...(waits.get(p) ?? [])].slice(0, 6).map(([r, at]) => `${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 60)} for ${((Date.now() - at) / 1000).toFixed(1)} s`)
  const frames = await Promise.all(p.frames().slice(1, 4).map((f) => late(f.evaluate(() => (window.__presses ?? []).slice(-4).map(([k, what, at]) => `${k} ${what} ${((performance.now() - at) / 1000).toFixed(1)} s ago`).join(', ') || 'nothing'))))
  return `${await late(p.evaluate(inWords))}${frames.map((f) => ` · pressed in a frame: ${f}`).join('')} · ${await late(p.evaluate(store))} · not come yet: ${open.join(', ') || 'nothing'}`
}
const inWords = () => {
  const said = (e, n) => (e?.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, n), on = document.activeElement
  return [`at ${location.hash || '/'}`, ...[...document.querySelectorAll('dialog[open], [role=menu]')].map((d) => `open: "${said(d, 160)}"`), ...(on && on !== document.body ? [`the keys on ${on.localName} "${(on.getAttribute('aria-label') ?? said(on, 40)).slice(0, 40)}"`] : []), `scrolled ${Math.round(scrollY)}`, `pressed: ${(window.__presses ?? []).slice(-6).map(([k, what, at]) => `${k} ${what} ${((performance.now() - at) / 1000).toFixed(1)} s ago`).join(', ') || 'nothing'}`, `still loading ${document.querySelectorAll('main [aria-busy=true]').length}`, `"${said([...document.querySelectorAll('main')].find((m) => m.getClientRects().length), 240)}"`].join(' · ')
}
const picture = () => {
  if (!red || ++reds > 6) return
  mkdirSync(red, { recursive: true })
  for (const [i, p] of [...open].slice(0, 6).entries()) taken.push(words(p).then((is) => console.log(`told: red ${reds}, page ${i + 1} ${is}`), () => {}),
    p.screenshot({ path: join(red, `red-${reds}-${i + 1}.png`), timeout: 5000 }).catch(() => {}))
}
/** Most walks end by an error and not by a FAIL: what was open as the browser was closed is said once it is known that the walk was red (`person`, #1893). */
const ends = []
const atEnd = async () => { ends.push(...(await Promise.all([...open].slice(0, 6).map((p) => words(p).catch(() => null)))).filter(Boolean)) }
if (red) process.on('exit', (code) => { if (code) for (const is of ends) console.log(`told: at its end ${is}`) })
if (red) { const say = console.log; console.log = (...a) => { say(...a); if (/^\s*FAIL/.test(String(a[0]))) picture() } }
/** `npm run online -- --throttle 8`: each page has an eighth of a processor, as beside the walks of the app alone. */
const slow = Number(process.env.PACER_THROTTLE ?? 1), slowed = async (p) => { if (slow > 1) await p.context().newCDPSession(p).then((c) => c.send('Emulation.setCPUThrottlingRate', { rate: slow })).catch(() => {}) }
chromium.launch = async (o = {}) => {
  const b = await launch({ ...o, args: [...(o.args ?? []), ...AWAKE] }), look = awake(b, woke, 3, 2000), make = b.newContext.bind(b), close = b.close.bind(b)
  b.close = async (...a) => { await Promise.all(taken); if (red) await atEnd(); return close(...a) }
  b.newContext = async (...a) => { const c = await make(...a); if (red) await c.addInitScript(presses); c.on('page', (p) => { open.add(p); if (red) asks(p); p.once('close', () => open.delete(p)); keepsake(p); void look(p); void slowed(p) }); return c }
  const p = await b.newPage()
  tellsWhy(guardWaits(p))
  await p.close()
  return b
}
