// From a picture to its lap and back (WEB-213, WEB-228): the picture tapped grows into the lap page's own, and Back puts it where it was, where
// the browser can (view transitions). Everywhere else, and with reduced motion, it is a link like any other.
import { reducedMotion } from '../kit/theme'

type Doc = Document & { startViewTransition?: (f: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void>; skipTransition(): void } }
/** The lap page marks its picture with data-lap-media; until it does, its first picture is taken. */
const HERO = '[data-lap-media]', NAME = 'view-transition-name'
const WAIT = 320, BACK = 140
let moving = false
/** Ends the one under way: another page was asked for. */
let skip = (): void => {}
/** Its page is there: what is turned to from now on is another. */
let landed = false
let over: Promise<unknown> = Promise.resolve()
/** The picture has arrived and a frame has been shown: time for what is not in sight yet (WEB-242). */
export const arrived = (): Promise<void> => over.then(() => new Promise((ok) => {
  const t = setTimeout(ok, 300)   // a tab in the background has no frames
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok() }))
}))
// The page is fetched at the press, not in the frame that is held for its picture: the first lap of a visit had all of that in one (WEB-242). A finger that comes down to scroll is no
// press: it had the whole page read in the scroll's first frames (SRV-96). The browser takes such a finger away (pointercancel) within some hundredths of a second.
let pressed: ReturnType<typeof setTimeout> | undefined
const fetchLap = (): void => { clearTimeout(pressed); pressed = undefined; void import('./LapPage').catch(() => {}) }
addEventListener('pointerdown', (e) => { if ((e.target as Element).closest?.('.k-media, a[href^="#/lap/"]')) { if (e.pointerType === 'mouse') fetchLap(); else { clearTimeout(pressed); pressed = setTimeout(fetchLap, 90) } } }, { passive: true, capture: true })
addEventListener('pointerup', () => { if (pressed) fetchLap() }, { passive: true, capture: true })
addEventListener('pointercancel', () => { clearTimeout(pressed); pressed = undefined }, { passive: true, capture: true })
const can = (): boolean => !moving && !!(document as Doc).startViewTransition && !reducedMotion() && !document.hidden
const inView = (e: Element): boolean => { const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom > 40 && r.top < innerHeight - 40 }

/** `from` becomes what `find` gives once `go` has changed the page; for at most `wait` ms the old one stays. */
function morph(from: HTMLElement, go: () => void, find: () => HTMLElement | null, wait: number): void {
  moving = true
  from.style.setProperty(NAME, 'lap-media')
  document.documentElement.classList.add('to-lap')
  let to: HTMLElement | null = null
  landed = false
  const t = (document as Doc).startViewTransition!(async () => {
    from.style.removeProperty(NAME)
    go()
    // No frame is made in here, so the page is asked for by the clock.
    for (const end = performance.now() + wait; !to && performance.now() < end;) {
      await new Promise((ok) => setTimeout(ok, 16))
      if (!from.isConnected) to = find()
    }
    to?.style.setProperty(NAME, 'lap-media')
    landed = true
  })
  t.ready.catch(() => {})   // the phone is turned meanwhile, or the page is hidden: it is there without the movement, and nothing is wrong (SRV-104)
  skip = () => t.skipTransition()
  over = t.finished.catch(() => {}).then(() => {
    skip = () => {}
    to?.style.removeProperty(NAME)
    document.documentElement.classList.remove('to-lap')
    moving = false
  })
}

export function openWith(el: HTMLElement | null, href: string): void {
  if (!el || !can() || !inView(el)) return void (location.hash = href)
  morph(el, () => (location.hash = href), () => document.querySelector<HTMLElement>(HERO), WAIT)
}

/** A link to a lap with its picture inside, wherever it stands. */
export function onLapLink(e: MouseEvent): void {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#/lap/"]'), href = a?.getAttribute('href')
  if (!a || !href || a.target || href.split('/').length !== 3 || !can()) return
  const pic = a.matches('.pt') ? a : a.querySelector<HTMLElement>('.k-media, .k-art, img')
  if (!pic || pic.offsetWidth < 90) return
  e.preventDefault()
  openWith(pic, href)
}

let was = -1
/** Which entry of this tab's history this is. Where the browser does not say (Safari before 26.2), a number is put on each as it is first seen. */
const place = (): number => {
  const said = (window as { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index
  if (said !== undefined) return said
  const at = (history.state as { at?: number } | null)?.at
  if (at !== undefined) return at
  history.replaceState({ ...history.state, at: was + 1 }, '')
  return was + 1
}
/** ...and its name. A tab keeps fifty: from then on each new page moves the numbers of those before it by one, and the place of another page was gone back to (SRV-59). */
const entry = (): string | number => (window as { navigation?: { currentEntry?: { key: string } } }).navigation?.currentEntry?.key ?? was
was = place()
let on = entry()
// Where each page of this visit was left. Back to one waits until it is long enough again, or until a hand moves it. Home does its own (FeedList.tsx).
const left = new Map<string | number, number>()
let seeking = 0
/** The page being drawn is come back to, and was left further down: all of it is wanted at once. */
let down = false
export const cameBackDown = (): boolean => down
const keep = (): void => { if (!seeking) left.set(on, scrollY) }
addEventListener('scroll', keep, { passive: true })
/** As a page is left, before its address has changed. A scroll is told of with the next frame, and on a busy page a lap was opened before that: Back led to the top (SRV-94). Where the
 *  browser does not say that a page is left, at each press. */
export function onLeave(f: () => void): () => void {
  const nav = (window as { navigation?: EventTarget }).navigation, on = nav ?? window, what = nav ? 'navigate' : 'click'
  on.addEventListener(what, f, true)
  return () => on.removeEventListener(what, f, true)
}
onLeave(keep)
for (const ev of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(ev, () => { clearInterval(seeking); seeking = 0 }, { passive: true, capture: true })
function seek(y: number): void {
  const from = performance.now(), last = from + 20_000
  let end = from + 2500, put = -1
  // There for a while, not once: at first it is the page left that is long enough, then the one come back to grows (WEB-258).
  let there = 0
  const at = () => {
    // Its answers are still to come, on a slow line for longer than any wait from the start (SRV-94).
    if (document.querySelector('.soc [aria-busy=true]')) { end = Math.min(last, performance.now() + 2500); there = 0 }
    // Somebody scrolled in a way no event tells of (a screen reader, "Find in page"): they stay there. Not the page itself, which became shorter; and not at first, where all of it moves.
    const moved = performance.now() > from + 2500 && put >= 0 && Math.abs(scrollY - put) > 2 && scrollY < document.documentElement.scrollHeight - innerHeight - 2
    if (Math.abs(scrollY - y) > 2 && !moved) { scrollTo(0, y); there = 0 } else there++
    put = scrollY
    if (!moved && there < 12 && performance.now() < end) return
    clearInterval(seeking)
    seeking = 0
  }
  seeking = window.setInterval(at, 32)
  at()
}

/** The same page under another address, a step of its own (a lap laid over a lap): where it is left, and whether one comes back to it, goes by that step. */
export function stayed(): void { was = place(); on = entry() }

/** The address has changed: `show` draws its page, from its top or, back at it, from where it was left. Back from a lap, its picture goes to where it came from. */
export function turnPage(leftLap: string | null, home: boolean, show: () => void): void {
  if (landed) skip()
  const now = place(), back = now >= 0 && now < was, to = (was = now, entry()), y = back && !home ? left.get(to) ?? 0 : 0
  const hero = leftLap && back && can() ? document.querySelector<HTMLElement>(HERO) : null
  on = to
  clearInterval(seeking)
  seeking = 0
  down = y > 0
  const draw = () => { scrollTo(0, 0); show(); if (y) seek(y) }
  if (!hero || !inView(hero)) return draw()
  const id = CSS.escape(leftLap!), href = CSS.escape(`#/lap/${encodeURIComponent(leftLap!)}`)
  morph(hero, draw, () => [...document.querySelectorAll<HTMLElement>(`[data-lap="${id}"] .k-media, a.pt[href="${href}"], a[href="${href}"] :is(.k-media, .k-art, img)`)].find((e) => e.offsetWidth >= 90 && inView(e)) ?? null, BACK)
}
