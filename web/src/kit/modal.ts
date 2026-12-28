// What a phone does to a sheet that a computer does not (SRV-76): the page under it goes along with a finger, and the keyboard lies over its foot.
import './kit.css'

/** What keeps the finger for itself. */
export const OWN = 'input, textarea, select, [role=slider], [contenteditable]'

/** Something from `from` up to the sheet goes along with a finger that went `dx`, `dy`; or a field that has the keyboard, or one that is dragged. */
function goes(from: Element, sheet: HTMLElement, dx: number, dy: number): boolean {
  const wide = Math.abs(dx) > Math.abs(dy)
  for (let e: Element | null = from; e; e = e === sheet ? null : e.parentElement) {
    if (e === document.activeElement && e.matches(OWN) || e.matches('select, [type=range]')) return true
    const css = getComputedStyle(e), room = wide ? e.scrollWidth - e.clientWidth : dy > 0 ? e.scrollTop : e.scrollHeight - e.clientHeight - e.scrollTop
    if (room >= 1 && /auto|scroll/.test(wide ? css.overflowX : css.overflowY)) return true
  }
  return false
}
/** The page under an open sheet stays where it is. Its `overflow: hidden` is not enough in Safari on a phone, where a finger on what does not scroll, or is
 *  at its end, takes the page along; the one thing that holds is to refuse that touch from its first move (SRV-76). Two fingers still zoom. */
export function keepPage(sheet: HTMLElement): () => void {
  let x = 0, y = 0, free: boolean | null = null
  const start = (e: TouchEvent): void => { x = e.touches[0]!.clientX; y = e.touches[0]!.clientY; free = null }
  const move = (e: TouchEvent): void => {
    const t = e.touches[0]!
    if (e.touches.length > 1 || (visualViewport?.scale ?? 1) > 1.05) free = true
    free ??= goes(e.target as Element, sheet, t.clientX - x, t.clientY - y)
    if (!free && e.cancelable) e.preventDefault()
  }
  sheet.addEventListener('touchstart', start, { passive: true })
  sheet.addEventListener('touchmove', move, { passive: false })
  return () => { sheet.removeEventListener('touchstart', start); sheet.removeEventListener('touchmove', move) }
}

/** While a keyboard lies over the page's foot (it moves nothing by itself, WEB-234), `el` has [data-kb], --vh and --vt, the height that is left and
 *  where that begins, and --kb, how far its end is from the window's. */
export function keyboard(el: HTMLElement): () => void {
  const v = visualViewport, set = (k: string, px: number | null) => (px === null ? el.style.removeProperty(k) : el.style.setProperty(k, `${px}px`))
  const fit = () => {
    const on = v!.scale < 1.05 && innerHeight - v!.height > 120
    el.toggleAttribute('data-kb', on)
    set('--vh', on ? v!.height : null)
    set('--vt', on ? v!.offsetTop : null)
    set('--kb', on ? Math.max(0, innerHeight - v!.height - v!.offsetTop) : null)
  }
  v?.addEventListener('resize', fit)
  v?.addEventListener('scroll', fit)
  if (v) fit()
  return () => { v?.removeEventListener('resize', fit); v?.removeEventListener('scroll', fit) }
}

/** `d.showModal()`, for a dialog that is no <Sheet>. */
export function modal(d: HTMLDialogElement): void {
  d.showModal()
  const off = [keepPage(d), keyboard(d)]
  d.addEventListener('close', (e) => { if (e.target === d) for (const f of off.splice(0)) f() })
}

/** Ends a dialog of the page before: taken away and not closed, for closing gives the focus back to what opened it, which is about to go; it went on from there to a neighbour, and not to the
 *  new page's heading (SRV-104 saw it in WebKit). Who listens for its `close` hears it all the same. */
export function leave(d: HTMLDialogElement): void { d.remove(); d.dispatchEvent(new Event('close')) }
/** `f`, once another page has been gone to, by Back or a link, and before that page is drawn: one that is drawn under a modal dialog can give nothing the focus. `popstate` comes before
 *  `hashchange`, which the pages go by (social/SocialApp.tsx), in every browser; what a page writes of itself into the address calls neither. Answers how to leave off. */
export function turned(f: () => void): () => void {
  const at = location.hash, on = (): void => { if (location.hash !== at) f() }, all = ['popstate', 'hashchange']
  for (const e of all) addEventListener(e, on, true)
  return () => { for (const e of all) removeEventListener(e, on, true) }
}
