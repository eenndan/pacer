// What a finger does on every page of a phone (SRV-45), in a chunk of its own that nav.ts asks for where there is a touch screen. Three things people know from
// their other apps: a swipe to the right goes back; a page pulled down at its top is asked for again (Home does that itself, FeedList.tsx); a
// picture on Home held shows what can be done with it. Each has a button too. Nothing here keeps a scroll waiting: every listener is passive.
import { iconEl } from '../kit/Icon'
import { busy } from '../kit/drag'
import { parseRoute } from './routes'
import { typed } from './typed'
import './touch.css'

/** The system's own swipe begins at the edge: that is left to it. */
const EDGE = 28, SLIP = 14, FAR = 84, QUICK = 0.55, PULL = 96, HOLD_MS = 450
/** Where the bar at the foot leads, and what stands beside it: nothing to go back from. */
const ROOTS = /^(home|watch|explore|clubs|challenges|tracks|records|me|analyse|lost)$/
/** What is asked for again by a pull: lists. Not a page with something in the making on it. */
const LISTS = /^(explore|clubs|club|challenges|challenge|tracks|track|records|activity|user|me)$/

const chip = document.createElement('i')
chip.className = 'fngr'
chip.setAttribute('aria-hidden', 'true')
const [arrow, round] = [iconEl('arrow-left', 22), iconEl('arrow-counter-clockwise', 22)]

type What = 'back' | 'pull'
let g: { id: number; x: number; y: number; at: number; last: number; v: number; by: number; what: What | null; can: Record<What, boolean> } | null = null
let asking = false

const show = (what: What, by: number, far: number): void => {
  if (!chip.isConnected) document.body.append(chip)
  if (chip.dataset.what !== what) { chip.dataset.what = what; chip.replaceChildren(what === 'back' ? arrow : round) }
  const f = Math.min(1, by / far)
  chip.style.setProperty('--f', f.toFixed(3))
  chip.classList.toggle('on', f > 0)
  chip.classList.toggle('far', f >= 1)
}
const hide = (): void => { chip.classList.remove('on', 'far', 'going') }

const page = (): string => parseRoute(location.hash).page
const deep = (): boolean => {
  const p = page()
  if (ROOTS.test(p)) return false
  const at = (window as { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ?? (history.state as { at?: number } | null)?.at
  return !!at   // the first page of a visit has nothing behind it
}
/** Something under the finger goes sideways by itself: a row of pictures, a chart, a bar to drag. */
const sideways = (from: Element): boolean => {
  for (let e: Element | null = from; e && e !== document.body; e = e.parentElement) {
    if (e.matches('input, textarea, select, [role=slider], [contenteditable]')) return true
    const s = getComputedStyle(e)
    if (!/auto|manipulation/.test(s.touchAction) || (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(s.overflowX))) return true
  }
  return false
}
/** Asked for again: SocialApp makes the page anew. The ring goes round until what came is there. */
function again(): void {
  asking = true
  chip.classList.add('going')
  dispatchEvent(new Event('pacer:again'))
  const from = performance.now(), look = (): void => {
    const on = performance.now() - from
    if (on < 500 || (on < 8000 && document.querySelector('main.soc [aria-busy=true]'))) return void setTimeout(look, 120)
    asking = false
    hide()
  }
  look()
}

// ---- pressed twice by a hand that trembles (SRV-105) ---------------------------------------------------------
// What is switched on was off again with the second touch of one press. Only what is on or off: "+" may be pressed as fast as one likes.
let touched: [on: Element | null, at: number] = [null, 0]
addEventListener('click', (e) => {
  if ((e.target as Element).closest?.('label') && !(e.target as Element).matches('input')) return   // the click on what it names comes right after
  const on = (e.target as Element).closest?.('[aria-pressed], [role=switch], [aria-expanded]') ?? null, at = e.timeStamp, twice = !!on && e.detail > 0 && on === touched[0] && at - touched[1] < 300
  touched = [on, at]
  if (twice && (e as PointerEvent).pointerType !== 'mouse') { e.preventDefault(); e.stopImmediatePropagation() }
}, true)

// ---- held ----------------------------------------------------------------------------------------------------
let timer = 0, eat = 0
const drop = (): void => { clearTimeout(timer); timer = 0 }
function hold(from: Element): void {
  drop()
  const card = from.closest('.fd-media') && !from.closest('a, button:not(.k-media-hit)') ? from.closest('.fd-card') : null, more = card?.querySelector<HTMLElement>('.fd-head > [aria-haspopup]')
  if (!more) return
  timer = window.setTimeout(() => { timer = 0; g = null; eat = Infinity; navigator.vibrate?.(8); more.click() }, HOLD_MS)
}
// The finger that held lets go: that is no tap on what is under it now, and no menu of the browser's.
addEventListener('click', (e) => { if (e.isTrusted && performance.now() < eat) { eat = 0; e.preventDefault(); e.stopImmediatePropagation() } }, true)
addEventListener('contextmenu', (e) => { if (timer || performance.now() < eat) e.preventDefault() }, true)

function down(e: TouchEvent): void {
  const t = e.touches[0]!, el = e.target as Element
  if (g?.what) hide()
  g = null
  eat = 0
  drop()
  if (e.touches.length !== 1 || asking || !el.closest || document.querySelector('dialog[open]')) return
  hold(el)
  if (!el.closest('main.soc')) return
  // What was written and not sent goes with the page: a finger that slips takes none of it along. The browser's own way back is there.
  const field = document.activeElement?.matches('input, textarea, [contenteditable]')
  const can = { back: t.clientX > EDGE && deep() && !sideways(el) && !typed(false), pull: scrollY <= 0 && !field && LISTS.test(page()) && !typed() && !busy(el, document.body) }
  if (can.back || can.pull) g = { id: t.identifier, x: t.clientX, y: t.clientY, at: e.timeStamp, last: 0, v: 0, by: 0, what: null, can }
}
function move(e: TouchEvent): void {
  const t = e.touches[0]!
  if (timer && (!g || Math.hypot(t.clientX - g.x, t.clientY - g.y) > 8)) drop()
  if (!g || t.identifier !== g.id || e.touches.length > 1) return
  const dx = t.clientX - g.x, dy = t.clientY - g.y
  if (!g.what) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SLIP) return
    g.what = g.can.back && dx > 2 * Math.abs(dy) ? 'back' : g.can.pull && dy > 1.5 * Math.abs(dx) ? 'pull' : null
    if (!g.what) return void (g = null)
    drop()
  }
  if (g.what === 'pull' && scrollY > 0) { g = null; return hide() }
  const by = Math.max(0, (g.what === 'back' ? dx : dy / 1.6) - SLIP)
  if (e.timeStamp > g.at) g.v = (by - g.last) / (e.timeStamp - g.at)
  g.at = e.timeStamp
  g.last = g.by = by
  show(g.what, by, g.what === 'back' ? FAR : PULL)
}
function up(e: TouchEvent): void {
  drop()
  if (eat === Infinity) eat = performance.now() + 400
  const was = g
  g = null
  if (!was?.what) return
  const far = e.type === 'touchend' && (was.what === 'back' ? was.by >= FAR || (was.by > 30 && was.v > QUICK && e.timeStamp - was.at < 90) : was.by >= PULL)
  if (!far) return hide()
  if (was.what === 'pull') return again()
  hide()
  history.back()
}
addEventListener('touchstart', down, { passive: true })
addEventListener('touchmove', move, { passive: true })
addEventListener('touchend', up, { passive: true })
addEventListener('touchcancel', up, { passive: true })
addEventListener('scroll', drop, { passive: true, capture: true })
