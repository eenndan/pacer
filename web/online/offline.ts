// One quiet line while the server cannot be reached (SRV-11), and the look whether it can again.
import { useEffect, useRef } from 'preact/hooks'
import './offline.css'

let out = false, bar: HTMLElement | null = null, timer = 0, wait = 0
const heard = new Set<() => void>()
/** What stands on the page not loaded: asked at every return until it is, for the line may be gone again before it answers (SRV-42). */
const missing = new Set<() => void>()
/** Runs `f` once the server answers again. */
export function whenBack(f: () => void): void { if (out) heard.add(f); else setTimeout(f, 0) }
/** What did not load for want of a line is asked for again by itself (instead.mjs: Failed, Empty), also where the line was back before that was given up. A refusal by the server is not. */
export function useBack(f: (() => void) | undefined): void {
  const now = useRef(f)
  now.current = f
  useEffect(() => { if (!(out || gave) || !f) return; const again = () => now.current?.(); missing.add(again); return () => void missing.delete(again) }, [!f])
}
export const isOut = (): boolean => out
/** A read waits so long for the line, and the page with it; then the page says so, and has it once the line is back. Not where the app was opened
 *  without one and has the page in this browser: a lap was here at once, and stood empty for 7 s for the sake of its reactions (SRV-105). A line that only goes for a moment is waited for. */
export const readMs = (): number => (out && old && !met ? 900 : 6000)
/** The server has answered this opening of the app. */
let met = false

/** Something on the page came out of this browser. */
let old = false, slow = 0, going = 0, sending = 0
export const fromHere = (): void => { if (old) return; old = true; if (bar?.isConnected) bar.textContent = words() }
const words = (): string => (going ? (navigator.onLine ? 'Not sent yet. Still trying' : "You're offline. Not sent yet") : !out ? 'The server is slow. Still waiting' : `${navigator.onLine ? "The server doesn't answer" : "You're offline"}${old ? '. What you see may be old' : ''}`)
/** From a question's start to the answer's: how long is too long to say nothing. */
export function waiting(): () => void {
  let on = false
  const t = setTimeout(() => { on = true; if (++slow === 1) draw() }, 7000)
  // Ended twice, by the file that came and by the page that was left, it is over once: below nothing, the next wait was not said.
  return () => { clearTimeout(t); if (on && !--slow) draw(); on = false }
}
window.pacerWaits = waiting
/** Something the driver sent has no answer yet (due.ts): said before one has put the phone away. */
export function unsent(): () => void {
  let on = false
  sending++
  const t = setTimeout(() => { on = true; if (++going === 1) draw() }, 3000)
  return () => { sending--; clearTimeout(t); if (on && !--going) draw(); on = false }
}
/** `most` ms, or until the line is back, and then no less than `least`. */
export const rest = (most: number, least = 0): Promise<void> => new Promise((ok) => {
  const from = Date.now(), t = setTimeout(ok, most)
  if (out) whenBack(() => { const more = from + least - Date.now(); if (more < most) setTimeout(() => { clearTimeout(t); ok() }, Math.max(0, more)) })
})
/** The page waits with what it sent for so long; then it has it back. */
export const MOST_MS = 45_000
/** Again for as long as nobody answers. The next after 1, 2, 4, 8, 15 s; sooner if the line is back, though not at once each time: one that comes and goes would have used up every try in a moment. */
export async function tries<T>(f: (n: number) => Promise<T>, missed: (e: unknown) => boolean, most: number | (() => number) = MOST_MS): Promise<T> {
  const from = Date.now()
  for (let n = 0; ; n++) {
    try { return await f(n) } catch (e) {
      if (!missed(e) || Date.now() - from >= (typeof most === 'number' ? most : most())) throw e
      await rest(Math.min(1000 * 2 ** n, 15_000), n ? Math.min(250 * 2 ** n, 4000) : 0)
    }
  }
}
declare global { interface Window { pacerFile?: File_ & { due?: [Parameters<File_>[0], (v: unknown) => void, (e: unknown) => void][] } } }
type File_ = (go: () => Promise<unknown>) => Promise<unknown>
const before = window.pacerFile?.due ?? []
/** A file of the app that did not come (scripts/chunk-plugin.mjs): "This page didn't load" stood there though the line was back (SRV-94). One that the server has no more is not waited for. */
window.pacerFile = (go) => {
  let gone = 0
  return tries(() => go().catch(async (e: unknown) => { reached(false); await probe(); if (!out) gone++; throw e }), () => gone < 3, Infinity)
}

for (const [go, ok, no] of before) window.pacerFile(go).then(ok, no)
document.getElementById('fell')?.remove()   // said before this file was here (instead.mjs)

/** Something this page asked for did not come, and the page went on without it. Asked for again as the line comes back; and if that was before it was given up, now, once the other parts have given up too (SRV-94). */
let gave = false
export const gaveUp = (): void => { gave = true; if (!out) setTimeout(() => { if (gave && !out) fetchAgain() }, 300) }
addEventListener('hashchange', () => { gave = false })
/** Whether the page may be made anew: not under somebody's words, a sheet or a film that runs. Nor while something is on its way: it has left its field, and comes back there if nobody answers. One late answer
 *  of before was enough: the conversation was made anew without a line, and stood there without a field and without the words.
 *  Nor under two laps in Watch, which have no address to come back to, and ask again by themselves (watch/askUntil.ts). */
const free = (): boolean => !sending && !document.querySelector('dialog[open], main.soc [data-going], .w-item.two:not([inert])') && ![...document.querySelectorAll<HTMLInputElement>('main.soc :is(textarea, input:not([type=range], [type=checkbox], [type=radio], [type=file]))')].some((e) => e.value !== e.defaultValue) && !plays()
const plays = (): boolean => [...document.querySelectorAll('video')].some((v) => !v.paused && v.isConnected && !!v.closest('main.soc'))
/** As if it were pulled down (src/social/touch.ts), and stays where it is. */
function anew(): void {
  const y = scrollY, end = Date.now() + 4000
  dispatchEvent(new Event('pacer:again'))
  if (y < 80) return
  let off = false
  const stop = () => { off = true }, back = () => { if (off || Date.now() > end) return; if (document.documentElement.scrollHeight - innerHeight >= y) return scrollTo(0, y); requestAnimationFrame(back) }
  for (const e of ['wheel', 'touchstart', 'keydown', 'hashchange']) addEventListener(e, stop, { once: true, passive: true })
  requestAnimationFrame(back)
}
/** The page is made anew when a question asked now is answered. What was on its way as the line went may still come, and was taken for its return: a conversation was made anew, did not load, and stood there without
 *  its words and the field for the next ones (SRV-102). */
async function sure(): Promise<void> {
  const at = location.hash, is = await there()
  if (location.hash !== at) return is ? undefined : reached(false)   // gone on meanwhile: that page has what it lacks to itself
  if (!is) { gave = true; return reached(false) }
  if (!out && free()) anew()
  else later()   // it still is to be: crossed off here, nobody asked any more, and the page stood there without what it was opened for (SRV-94)
}
/** Made anew as soon as it may be: the line back, and nobody in the middle of something. Not after a film: whoever stops one to look at a frame would lose it. */
let waits = 0
function later(): void {
  gave = !plays()
  if (gave) waits ||= window.setInterval(() => { if (plays()) gave = false; if (gave && (out || !free())) return; clearInterval(waits); waits = 0; if (gave) fetchAgain() }, 2000)
}
const there = (): Promise<boolean> => fetch('/api/more/account/state', { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20_000) }).then((r) => r.headers.get('content-type')?.startsWith('application/json') ?? false, () => false)
function draw(): void {
  if (!out && !slow && !going) return void bar?.remove()
  bar ??= Object.assign(document.createElement('button'), { type: 'button', className: 'off-line', title: 'Hide this line' })
  bar.setAttribute('role', 'status')
  bar.textContent = words()
  bar.onclick = () => bar?.remove()
  document.body.append(bar)
}
let next = 0, ran = -Infinity, pause = 0
/** What did not come is asked for again, or the page made anew: at once, and if that brings the line down again, after 2, 4, 8 s and so on. A server that answered the look and nothing else had the
 *  page made anew eight times a second, with every question of it each time. */
function fetchAgain(): void {
  if (next) return
  const go = () => {
    next = 0
    if (out) return
    const all = gave && free(), run = all ? [] : [...missing]
    // Where a part says itself that it did not load, that part is asked for, and the page left as it is.
    if (gave && !all && !run.length) later(); else gave = false
    if (!all && !run.length) return
    ran = Date.now()
    pause = Math.min(pause * 2 || 2000, 6e4)
    for (const f of run) f()
    if (all) void sure()
  }
  if (Date.now() - ran > pause * 2 + 5e4) pause = 0   // a question may take 40 s to fail
  if (pause) next = window.setTimeout(go, pause); else go()
}
/** Told by every question (wire.ts): it was answered, or not. */
export function reached(yes: boolean): void {
  if (yes) met = true
  if (yes === !out) return
  out = !yes
  // SRV-59: a list that came out of this browser is not kept for the way back to Home: a lap posted just before the line went was not in it until the page was loaded anew.
  if (yes) { if (old) void import('../src/social/kept').then((m) => m.refreshFeed()); old = false; pictures() }
  // Asked at once whether it is so, and said only if it is: a connection that broke while the line was gone says so as it is back, and the page called the server away then (SRV-92).
  if (yes || !navigator.onLine) draw()
  else setTimeout(() => { if (out) draw() }, 1000)
  if (yes) { dispatchEvent(new Event('pacer:back')); clearTimeout(timer); timer = 0; const run = [...heard]; heard.clear(); for (const f of run) f(); fetchAgain() } else { wait = 3200; look(); void probe() }
}
function look(): void {
  // Who else looks meanwhile (a file, a film) neither puts this off nor makes the next one later: six files that did not come made it a minute.
  timer ||= window.setTimeout(() => { timer = 0; wait = Math.min(wait * 1.25, 6e4); void probe() }, wait)
}
let looking: Promise<void> | null = null
const probe = (): Promise<void> => (looking ??= looks().finally(() => { looking = null }))
async function looks(): Promise<void> {
  if (!out) return
  const is = navigator.onLine && await there()
  if (is) reached(true)
  else if (out) { if (bar?.isConnected) bar.textContent = words(); look() }
}
addEventListener('online', () => { if (out) { clearTimeout(timer); timer = 0; wait = 1000; looking = null; void probe() } })   // one that hangs from before does not stand in its way
addEventListener('offline', () => reached(false))

// A film that stands for want of the line says so as a question does: on a lap's page nothing else may be asked meanwhile (SRV-92).
const dry = new Map<HTMLVideoElement, () => void>()
let tick = 0
addEventListener('waiting', ({ target: v }) => {
  if (!(v instanceof HTMLVideoElement) || !v.currentSrc.startsWith('http') || dry.has(v)) return
  dry.set(v, waiting())
  tick ||= window.setInterval(() => {
    for (const [f, end] of dry) if (!f.isConnected || f.paused || f.error || f.readyState > 2) { end(); dry.delete(f) }
    if (!dry.size) { clearInterval(tick); tick = 0 }
  }, 500)
}, true)
// It comes again, so the line is there: the next look is not waited for, which may be 10 s off.
let last = 0
addEventListener('progress', ({ target: v }) => { if (out && v instanceof HTMLVideoElement && v.currentSrc.startsWith('http') && performance.now() - last > 2000) { last = performance.now(); void probe() } }, true)

// A picture that did not come leaves no torn sign, and comes with the line.
const torn = new Set<HTMLImageElement>()
addEventListener('error', (e) => { const i = e.target; if (i instanceof HTMLImageElement && i.src.startsWith(`${location.origin}/media/`)) { i.style.visibility = 'hidden'; torn.add(i) } }, true)
function pictures(): void {
  for (const i of torn) if (i.isConnected) { i.onload = () => { i.style.visibility = '' }; i.src = i.src }
  torn.clear()
}
