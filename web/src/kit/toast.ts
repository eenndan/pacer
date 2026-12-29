// One line over the page, gone in 4 s, in 10 with something to press (WEB-203, SRV-86): toast('Saved', { action: { label: 'Undo', run } }). A new one takes the last one's place,
// but for one that comes of itself (`news`): it waits until the one that is up has gone. An opponent's lap in a duel took the Undo from under the thumb (SRV-86).
import './kit.css'

let box: HTMLElement | null = null, timer = 0, turn = 0, up = 0   // up: the turn of the one that is there, or is about to be
/** The news that is up looks no more at what a scroll brings under it. */
let leave = (): void => {}
let held: { say: () => void; once?: boolean } | null = null
const top = (): HTMLDialogElement | undefined => [...document.querySelectorAll<HTMLDialogElement>('dialog:modal')].at(-1)
/** Puts the toast's box in the sheet that is open, the uppermost: all outside a modal one is inert, and the toast's button with it. When that
 *  sheet closes, it goes to the one below, or to the page. */
function seat(): void {
  const over = top(), host = over ?? document.body
  box!.hidePopover?.()
  if (box!.parentElement !== host) host.append(box!)
  over?.addEventListener('close', () => { if (box!.parentElement === over && box!.childElementCount) seat() }, { once: true })
  box!.showPopover?.()
  if (box!.childElementCount) place()
}
/** Where it hides no time (WEB-332): the first of the foot, the right and the top with no figure under it. On a phone the foot, which begins above the navigation, and the
 *  top, with nothing to press or type in under it either; only where neither is free, over the navigation (SRV-64: there it lay over the way to post at every line). What comes of itself and leads elsewhere (`apart`) never does
 *  that, nor lies in a sheet, nor on words, nor on a link of the size of a button (a whole card may be pressed beside it): false, and it is said later or not at all, for its page and Activity have it (SRV-97). */
function place(apart = false): boolean {
  // An open conversation has its field where a phone's navigation was.
  const over = top(), phone = innerWidth < 768
  if (apart && over) return false
  const dock = dockHere(over)
  for (const at of dock || (apart && phone) ? ['', 'top', ...(apart ? [] : ['dock'])] : ['', 'right', 'top']) {
    box!.dataset.at = at
    if (free(over, dock, apart)) return true
  }
  return !apart
}
/** A finger is no smaller on a tablet: news lay over "Send review" there. */
const thumb = (): boolean => innerWidth < 768 || matchMedia('(pointer: coarse)').matches
const dockHere = (over?: Element): boolean => innerWidth < 768 && !over && !document.querySelector('.ms-say') && !!document.querySelector('.dock')?.clientHeight
/** Nothing it is to keep clear of lies under it where it is now. */
function free(over: Element | undefined, dock: boolean, apart: boolean): boolean {
  // Its height from the box, which stands still: the line comes up into it from 16 px below, over the navigation.
  const { left, right } = box!.lastElementChild!.getBoundingClientRect(), { top, bottom } = box!.getBoundingClientRect(), air = apart ? 6 : 0 /* no button at its very edge: with wide letters it came to rest against a row of them (SRV-103) */, b = { left, right, top: top - air, bottom: bottom + air }
  return ![...(over ?? document).querySelectorAll(`.k-time, .k-delta, .tnum, .ms-say${dock ? ', .k-btn, form, [class*="-bar"]' : ''}${apart ? ', input, textarea, .cs-fold :is(.cs-chart, .cmp-view), .desk > .lp-main > :is(.ls, .lp-map, .lp-curve)' : ''}${apart && thumb() ? ', a[href], button' : ''}`)].some((e) => { const r = e.getBoundingClientRect(); return r.width && !(e.matches('a') && r.height > 90) && r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left && !box!.contains(e) }) && !(apart && wordsUnder())
}
/** Whether words are to be read where the line would lie (SRV-99): "drove 39.260 s in your duel" stood on a paragraph somebody was in the middle of. Looked at on a few points, and there at the words themselves. */
function wordsUnder(): boolean {
  const { left, right } = box!.lastElementChild!.getBoundingClientRect(), { top, bottom } = box!.getBoundingClientRect(), seen = new Set<Element>(), span = document.createRange()
  for (let y = top + 2; y < bottom + 9; y += 9) for (let x = left + 4; x < right + 40; x += 40) for (const e of document.elementsFromPoint(Math.min(x, right - 4), Math.min(y, bottom - 2))) {
    if (seen.has(e) || box!.contains(e)) continue
    seen.add(e)
    for (const n of e.childNodes) {
      if (n.nodeType !== Node.TEXT_NODE || !n.textContent!.trim()) continue
      span.selectNodeContents(n)
      if ([...span.getClientRects()].some((r) => r.width > 1 && r.height > 1 && r.top < bottom && r.bottom > top && r.left < right && r.right > left)) return true
    }
  }
  return false
}
/** Away until then (social/shelves.ts): what comes of itself is not said. */
const isAway = (): boolean => { try { return Number(localStorage.getItem('pacer.away')) > Date.now() } catch { return false } }
/** Once the page has kept its size for a moment, 5 s at most: one that still comes in slid its buttons under the news (SRV-103). */
function settled(then: () => void): void {
  const main = document.querySelector('main'), go = () => { clearTimeout(still); clearTimeout(last); grows.disconnect(); then() }, last = setTimeout(go, 5000)
  let still = setTimeout(go, 700)
  const grows = new ResizeObserver(() => { clearTimeout(still); still = setTimeout(go, 700) })
  if (main) grows.observe(main)
}
/** So often a line of news looks for a free place, every so many ms, and how long it stays: nobody waits for it. */
const LOOKS = 10, AGAIN_MS = 3000, NEWS_MS = 6000, /** As long as it takes to read: gone before, it is said again. */ READ_MS = 2000
/** `news`: nobody asked for it by what they did. Said once no other line is up, if this still answers true then; of several that wait, the last. `looks`: how often it looked for a place before.
 *  `once`: it is said this one time and never again: even where no place is free, and no news that comes after it takes its turn. `shown`: it is there now. */
export function toast(text: string, o: { action?: { label: string; run: () => void }; bad?: boolean; ms?: number; news?: () => boolean; once?: boolean; shown?: () => void; looks?: number; second?: boolean } = {}): () => void {
  const apart = !!o.news && !!o.action && !o.once
  if (apart && isAway()) return () => {}
  if (o.news && up) {
    if (held && (o.looks || (held.once && !o.once))) return () => {}   // one that came later waits already, or one that would not come again
    const mine = held = { once: o.once, say: () => { if (o.news!()) toast(text, o) } }
    return () => { if (held === mine) held = null }
  }
  if (!box) {
    box = document.createElement('div')
    box.className = 'k-toasts'
    box.setAttribute('role', 'status')
    box.setAttribute('aria-live', 'polite')
    box.popover = 'manual'   // over an open sheet too: both are in the top layer
  }
  const mine = up = ++turn, t = document.createElement('div'), line = document.createElement('span')
  t.className = o.bad ? 'k-toast bad' : 'k-toast'
  line.textContent = text
  t.append(line)
  const end = () => {
    if (up === mine) leave()
    if (t.parentElement) { t.remove(); if (box!.isConnected) box!.hidePopover?.() }
    if (up !== mine) return
    up = 0
    // Not at once: a second tap on Undo would open it.
    if (held) setTimeout(() => { const next = held; held = null; next?.say() }, 600)
  }
  if (o.action) {
    const { label, run } = o.action, b = document.createElement('button')
    b.type = 'button'
    b.textContent = label
    b.onclick = () => { end(); run() }
    t.append(b)
  }
  t.onclick = (e) => { if (e.target !== t.lastChild || !o.action) end() }   // away at a touch
  const wait = () => { timer = window.setTimeout(() => (t.matches(':hover, :focus-within') ? wait() : end()), o.ms ?? (apart ? NEWS_MS : o.action ? 10_000 : 4000)) }
  /** For news, once there is no place for it. */
  const again = () => {
    end()
    const looks = (o.looks ?? 0) + 1
    if (looks < LOOKS) setTimeout(() => { if (o.news!()) toast(text, { ...o, looks }) }, AGAIN_MS)
  }
  // Scrolled, the page brings a button under it: then it goes. It does not jump elsewhere under a finger, and one that has the focus stays (SRV-105).
  let asked = 0, since = 0, down = false, gone = false
  /** It has to go. Gone before it could be read it comes once more, not each time somebody passes a gap. */
  const goes = () => { if (performance.now() - since < READ_MS && !o.second) { o = { ...o, second: true }; again() } else end() }
  function moved(): void {
    asked ||= requestAnimationFrame(() => {
      asked = 0
      if (up !== mine || !t.isConnected || t.matches(':focus-within') || free(top(), dockHere(top()), true)) return
      if (down) return   // the finger is on it: what it lets go of is this, not what lies below
      goes()
    })
  }
  const show = () => {
    if (mine !== turn) return
    leave()
    seat()                    // open before the line is in it: only so is it said
    box!.replaceChildren(t)
    if (!place(apart)) {
      again()
      return
    }
    o.shown?.()
    clearTimeout(timer)
    wait()
    since = performance.now()
    if (!apart) return
    const lift = () => void setTimeout(() => { down = false; moved() }, 350)   // its click comes after the finger has gone
    t.addEventListener('pointerdown', () => { down = true })
    addEventListener('hashchange', goes)   // it was of the page before: on the next it lay over what that one says first
    addEventListener('scroll', moved, { capture: true, passive: true })
    // And a page that still comes in slides its buttons under it without a scroll (SRV-103).
    const grew = new ResizeObserver(moved), main = document.querySelector('main')
    if (main) grew.observe(main)
    addEventListener('touchend', lift, true)
    addEventListener('touchcancel', lift, true)
    leave = () => { grew.disconnect(); removeEventListener('hashchange', goes); removeEventListener('scroll', moved, true); removeEventListener('touchend', lift, true); removeEventListener('touchcancel', lift, true); leave = () => {} }
  }
  // Said as a sheet goes: once it has gone (0.2 s). Moved from the sheet to the page under a finger, its button lost the press (WEB-292).
  const over = top()
  if (over?.classList.contains('going')) over.addEventListener('close', show, { once: true })
  // Meanwhile another line may have come, and then it waits for that one's end; or the page it leads to was opened, and it has nothing to say any more.
  else if (apart) settled(() => {
    if (mine === turn) return o.news!() ? show() : end()
    if (!gone && up && !held) held = { once: o.once, say: () => { if (!gone && o.news!()) toast(text, o) } }
    else if (!gone && !up && o.news!()) toast(text, o)
  })
  else show()
  return () => { gone = true; if (mine === turn) turn++; end() }
}
