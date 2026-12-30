// The keyboard keeps its place (WEB-149). What has the focus may go at its own press ("4 more", "Edit profile", a comment
// deleted, a sheet whose "⋯" went with its lap): the browser then puts the focus on the page itself, and a screen reader starts
// again at the top. One rule for all of it, here: the focus goes to what took that place, which is the first thing to stop at
// after the last one before it, in the nearest box that is still there. Who sees to it themselves (a page's heading, "Undo") was there first, and nothing is done.
// Only for a focus put there by the keyboard; under a mouse or a finger nothing is watched, and only where it was is known (`pressed`).

import './keepPlace.css'
import { radioKeys } from './radioKeys'

const STOPS = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'
/** Nothing in these is there to stop at; the first is the open recording, hidden under a page and full of stops. */
const OUT = '.social > #app, [hidden], [inert]'
/** How many before it are kept: a comment has five stops of its own, all gone with it. */
const BEFORE = 12
/** What is off for a moment (a form being sent) gets the focus back; for longer, it is as good as gone, ms. */
const OFF_MS = 600
/** Another address of the same kind, and no page turned within it, ms: it is the same page. Compare's address is its laps, and one of them was taken out. */
const TURN_MS = 100
/** How long what comes in its place may take to load, ms. */
const LOAD_MS = 2000

interface Spot { el: HTMLElement; before: HTMLElement[]; boxes: HTMLElement[]; root: HTMLElement; page: string; turns: number; /** Where it was before the sheet opened. */ under: Spot | null; since: number; /** Come to by a press. */ quiet?: true }

const page = (): string => location.hash.split('?')[0]!
const able = (e: HTMLElement): boolean => e.isConnected && !e.matches(':disabled') && !e.closest('[inert]') && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible'

/** How many pages were turned (SocialApp.tsx `land`): each gives its own heading the focus. */
let turns = 0
addEventListener('pacer:turned', () => turns++)
let spot: Spot | null = null, asked = false
/** Where a mouse or a finger was last. Nothing is watched for it; but a sheet it opened may be gone on with by the keys, and what opened it be gone at the end: then this is
 *  where they go back to. The focus was on nothing (SRV-105). */
let pressed: Spot | null = null
/** A mouse or a finger was used last, and no key that moves or presses since: their focus is never moved. A phone's own "Go" in a field is no such key. */
let hand = false
/** The focus is moving by a key that moves it, or by settle(): only then is what gets it scrolled to. Who puts it somewhere without
 *  moving the page (`preventScroll`: a list come back to, a heading, the full screen given back) means that (WEB-171). */
let going = false
const goTo = (el: HTMLElement | undefined): void => { going = true; el?.focus(); going = false }
// Letters, digits and signs as keys, for whom they are not (SRV-93, WCAG 2.1.4): somebody who speaks to the machine, or whose hand slips. What is typed in a field stays.
addEventListener('keydown', (e) => {
  if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !(e.target as Element).matches?.('input, textarea, select, canvas, [contenteditable]') && localStorage.getItem('pacer.keys') === '0') e.stopImmediatePropagation()
}, true)
addEventListener('keydown', (e) => {
  going = /^(Tab|Arrow|Home|End|Page)/.test(e.key)
  const field = (e.target as Element).matches?.('input:not([type=checkbox], [type=radio], [type=range]), textarea')
  if (!/^(Tab|Escape)$/.test(e.key) && !(field ? e.key === 'Enter' && !matchMedia('(pointer: coarse)').matches : going || e.key === 'Enter' || e.key === ' ')) return
  hand = false
  // The focus may be there already, and no key moves it before this one presses.
  const el = document.activeElement as HTMLElement | null
  if (!spot && pressed && el && el !== document.body) take(place(el))
}, true)
addEventListener('keyup', () => { going = false }, true)

function walk(root: HTMLElement, from: HTMLElement): TreeWalker {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, (e) =>
    (e as HTMLElement).matches(OUT) ? NodeFilter.FILTER_REJECT : (e as HTMLElement).matches(STOPS) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP)
  w.currentNode = from
  return w
}

/** After a change of the page: whether the focus was lost by it, once the browser has seen it too. */
const look = (): void => {
  if (asked || !spot) return
  asked = true
  requestAnimationFrame(() => setTimeout(settle))
}
const later = (): void => { asked = true; setTimeout(settle, 100) }

function settle(): void {
  asked = false
  if (!spot) return
  if (document.activeElement !== document.body) return void (spot.since = 0)
  let closed = false
  while (spot && (!spot.root.isConnected || (spot.root !== document.body && !(spot.root as HTMLDialogElement).open))) { spot = spot.under; closed = true }   // its sheet is closed
  if (!spot || (spot.quiet && hand)) return void (spot = null)
  const now = performance.now(), { el, root } = spot, back = able(el)
  if (spot.page !== page()) {
    spot.since ||= now
    if (now - spot.since < TURN_MS) return later()
    if (turns > spot.turns || spot.page.split('/')[1] !== page().split('/')[1]) return void (spot = null)   // another page sees to its own, however long it takes to come
  }
  if (back && !spot.since && !closed) return   // let go of on purpose; not so where a browser gives nothing back after a sheet (Safari: a press puts no focus on a button; any: what opened it was in another sheet, which made room for it)
  spot.since ||= now
  if (back) return goTo(el)
  const waited = now - spot.since
  if (el.isConnected && el.matches(':disabled') && waited < OFF_MS) return later()
  if (waited < LOAD_MS && root.querySelector('[aria-busy=true]')) return later()
  // What is about the same thing, drawn anew: a driver whose time was put right in the sheet over the list stood in another row, and Enter opened whoever had come into theirs (SRV-105).
  const same = el.dataset.spot && [...root.querySelectorAll<HTMLElement>('[data-spot]')].find((e) => e.dataset.spot === el.dataset.spot && able(e))
  if (same) return goTo(same)
  const last = spot.before.find(able), box = spot.boxes.find((b) => b.isConnected), from = last && (!box || box.contains(last)) ? last : box ?? last, w = from && walk(root, from)
  let next: HTMLElement | null = null
  while (w && (next = w.nextNode() as HTMLElement | null) && !able(next));
  goTo(next ?? last ?? root.querySelector<HTMLElement>('h1[tabindex]') ?? undefined)
}

/** Things of which one is chosen are one stop of Tab, and the arrows go among them: in every such group, for a screen reader promises it of each (SRV-105). Those that see to it
 *  themselves (kit/controls.tsx) have a tabindex of their own, and are left alone. True: the focus went on to the chosen one. */
const RADIO = '[role=radio]', groups = new WeakSet<Element>()
function choice(el: HTMLElement, from: EventTarget | null): boolean {
  const box = el.matches(RADIO) ? el.closest<HTMLElement>('[role=radiogroup]') : null, all = [...box?.querySelectorAll<HTMLElement>(RADIO) ?? []]
  if (!box || all.some((r) => r.hasAttribute('tabindex') && !r.dataset.stop)) return false
  if (!groups.has(box)) {
    groups.add(box)
    box.addEventListener('keydown', radioKeys)
    box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget as Node | null)) for (const r of box.querySelectorAll<HTMLElement>('[data-stop]')) { r.removeAttribute('tabindex'); delete r.dataset.stop } })
  }
  const on = all.find((r) => r.getAttribute('aria-checked') === 'true' && able(r)), to = going && on && !box.contains(from as Node | null) ? on : el
  for (const r of all) if (r === to) { r.removeAttribute('tabindex'); delete r.dataset.stop } else { r.tabIndex = -1; r.dataset.stop = '1' }
  if (to === el) return false
  goTo(to)
  return true
}

/** What is out of the page has lost the focus already: at once, behind those who see to it themselves in the same step, and before the browser draws (SRV-105: a key pressed
 *  in the frame between was nobody's). What is only off or hidden loses it when the browser looks at it: `look`. */
const watch = new MutationObserver((all) => {
  // Put elsewhere in its list by its own press, it is there still, and the browser has let go of it ("Chart rows").
  if (spot?.el.isConnected && !(spot.quiet && hand) && document.activeElement === document.body && able(spot.el) && all.some((m) => [...m.removedNodes].some((n) => n.contains(spot!.el)))) return goTo(spot.el)
  if (spot && !spot.since && !spot.el.isConnected && spot.root.isConnected && document.activeElement === document.body) settle()
  // Off for less than a picture and on again ("Copy"), it was let go of all the same, and by nobody.
  if (spot && all.some((m) => m.type === 'attributes' && m.attributeName !== 'open' && m.target.contains(spot!.el))) spot.since ||= performance.now()
  look()
})
addEventListener('focusin', (e) => {
  const el = e.target as HTMLElement
  if (choice(el, e.relatedTarget)) return
  const at = place(el)
  if (!el.matches(':focus-visible')) { drop(); pressed = { ...at, quiet: true }; return }
  // Firefox leaves what is partly in view where it is, under the navigation too (WEB-147); elsewhere this moves nothing.
  if (going) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); clear(el); requestAnimationFrame(() => setTimeout(() => { if (document.activeElement === el) clear(el) })) /* WebKit goes to it by itself once more, after this, and knows of no bar */ }
  going = false
  take(hand ? { ...at, quiet: true } : at)   // a field shows its focus to a finger too
}, true)
/** Out from under what stands still over the page: a note was taken out of a review whose words and button both lay under the panel at its foot (WCAG 2.4.11). */
function clear(el: HTMLElement): void {
  const r = el.getBoundingClientRect(), hit = r.height && r.height < innerHeight / 2 ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null
  if (!hit || hit.contains(el) || el.contains(hit)) return
  let over: Element | null = hit
  while (over && !/sticky|fixed/.test(getComputedStyle(over).position)) over = over.parentElement
  if (!over || over.contains(el) || over.matches('dialog')) return
  const o = over.getBoundingClientRect(), by = o.top + o.height / 2 > r.top + r.height / 2 || o.bottom >= innerHeight - 1 ? r.bottom - o.top + 12 : r.top - o.bottom - 12
  let box = el.parentElement
  while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement
  ;(box ?? document.scrollingElement!).scrollBy({ top: by, behavior: 'instant' })
}
function take(at: Spot): void {
  if (!spot) watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden', 'open'] })
  spot = at
  pressed = null
}
/** What lies under a sheet, seen from where one was: back in a sheet that another lay over, it is what was under this one. */
function below(was: Spot | null, root: HTMLElement): Spot | null {
  for (let s = was; s; s = s.under) if (s.root === root) return s.under
  return was
}
/** Where `el` is now; in a sheet with what was under it, of whoever was there last, by a key or not. */
function place(el: HTMLElement): Spot {
  const root = el.closest('dialog') ?? document.body, w = walk(root, el), before: HTMLElement[] = [], boxes: HTMLElement[] = []
  for (let b = el.parentElement; b && b !== root; b = b.parentElement) boxes.push(b)
  while (before.length < BEFORE && w.previousNode()) before.push(w.currentNode as HTMLElement)
  return { el, before, boxes, root, page: page(), turns, since: 0, under: root === document.body ? null : below(spot ?? pressed, root) }
}
function drop(): void {
  spot = null
  watch.disconnect()
}
addEventListener('pointerdown', (e) => {
  const on = e.target as Element, el = on.closest?.<HTMLElement>(STOPS), was = spot ?? pressed
  // On nothing to stop at in a sheet, one is still where one was; on the page, nowhere.
  const at = el ? place(el) : on.closest?.('dialog') ? was : null
  drop()
  hand = true
  pressed = at && { ...at, quiet: true }
}, true)
