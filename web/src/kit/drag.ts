// A sheet at the foot of a phone goes where the finger takes it (WEB-258): by its top always, by what is in it while that is at its own
// top and the finger goes down. One way for every sheet: kit/Sheet.tsx, and those that are not its own (the player's View, the open
// recording's menus). Its x, Esc and the ground behind it close it too.

import { reducedMotion } from './theme'

const SLIP = 6, FAR = 0.3, QUICK = 0.45, STALE_MS = 90
/** What keeps the finger for itself. */
const OWN = 'input, textarea, select, [role=slider], [contenteditable]'

export interface Dragged {
  /** Only then: a phone. */
  when: () => boolean
  /** Always takes it, whatever is scrolled. */
  top?: string
  /** Let go of low enough, or thrown: it is on its way down already. */
  close: () => void
}

/** Whether something between `from` and the sheet scrolls and is not at its top, or takes the finger itself. */
export function busy(from: Element, sheet: HTMLElement): boolean {
  for (let e: Element | null = from; e; e = e.parentElement) {
    if (e.matches(OWN) || getComputedStyle(e).touchAction === 'none') return true
    if (e.scrollTop > 0 && e.scrollHeight > e.clientHeight) return true
    if (e === sheet) return false
  }
  return false
}

/** On down from where the finger left it, then `done`. */
export function thrown(sheet: HTMLElement, done: () => void): void {
  const end = (): void => { done(); sheet.style.transform = '' }
  if (reducedMotion()) return end()
  sheet.animate({ transform: 'translateY(105%)' }, { duration: 170, fill: 'forwards' }).finished.then((a) => { end(); a.cancel() }, end)
}

export function dragDown(sheet: HTMLElement, o: Dragged): () => void {
  let g: { id: number; x: number; y: number; at: number; v: number; dy: number; on: boolean; top: boolean } | null = null
  const lift = (): void => { sheet.style.transition = ''; sheet.style.transform = '' }
  const start = (e: TouchEvent): void => {
    if (g?.on) lift()
    g = null
    const t = e.touches[0]!, el = e.target as Element
    if (e.touches.length !== 1 || !o.when() || el === sheet || el.closest('dialog') !== sheet.closest('dialog')) return
    const top = !!o.top && !!el.closest(o.top)
    if (!top && busy(el, sheet)) return
    g = { id: t.identifier, x: t.clientX, y: t.clientY, at: e.timeStamp, v: 0, dy: 0, on: false, top }
  }
  const move = (e: TouchEvent): void => {
    const t = [...e.touches].find((t) => t.identifier === g?.id)
    if (!g || !t) return
    const dy = t.clientY - g.y, dx = Math.abs(t.clientX - g.x)
    if (!g.on) {
      if (Math.max(dx, Math.abs(dy)) < SLIP) return
      // The page's own scroll, a row's, or a sheet that is being read: not ours, until the next touch.
      if (dx > Math.abs(dy) || !e.cancelable || (!g.top && (dy < 0 || busy(e.target as Element, sheet)))) { g = null; return }
      g.on = true
      sheet.style.transition = 'none'
    }
    e.preventDefault()
    if (e.timeStamp > g.at) g.v = (dy - g.dy) / (e.timeStamp - g.at)
    g.at = e.timeStamp
    g.dy = dy
    sheet.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`
  }
  const end = (e: TouchEvent): void => {
    const was = g
    g = null
    if (!was?.on) return
    sheet.style.transition = ''
    const v = e.timeStamp - was.at > STALE_MS ? 0 : was.v   // held still and let go of is not thrown
    if (e.type === 'touchend' && was.dy > 0 && (was.dy > sheet.offsetHeight * FAR || v > QUICK) && v > -QUICK) o.close()
    else sheet.style.transform = ''
  }
  sheet.addEventListener('touchstart', start, { passive: true })
  sheet.addEventListener('touchmove', move, { passive: false })
  sheet.addEventListener('touchend', end)
  sheet.addEventListener('touchcancel', end)
  return () => {
    sheet.removeEventListener('touchstart', start)
    sheet.removeEventListener('touchmove', move)
    sheet.removeEventListener('touchend', end)
    sheet.removeEventListener('touchcancel', end)
  }
}
