// From a picture to its lap (WEB-213): the picture tapped grows into the lap page's own, where the browser can (view transitions). Everywhere
// else, and with reduced motion, it is a link like any other.
import { reducedMotion } from '../kit/theme'

/** The lap page marks its picture with data-lap-media; until it does, its first picture is taken. */
const HERO = '[data-lap-media], .soc main .k-media, main.soc .k-media, main.soc video, main.soc .soc-thumb, main.soc .soc-map'
const WAIT = 320

export function openWith(el: HTMLElement | null, href: string): void {
  const doc = document as Document & { startViewTransition?: (f: () => Promise<void>) => { finished: Promise<void> } }
  if (!el || !doc.startViewTransition || reducedMotion() || document.hidden) return void (location.hash = href)
  el.style.setProperty('view-transition-name', 'lap-media')
  document.documentElement.classList.add('to-lap')
  let hero: HTMLElement | null = null
  const t = doc.startViewTransition(async () => {
    el.style.removeProperty('view-transition-name')
    location.hash = href
    // No frame is made in here, so the page is asked for by the clock.
    for (const end = performance.now() + WAIT; performance.now() < end;) {
      await new Promise((ok) => setTimeout(ok, 16))
      hero = el.isConnected ? null : document.querySelector<HTMLElement>(HERO)
      if (hero) break
    }
    hero?.style.setProperty('view-transition-name', 'lap-media')
  })
  void t.finished.catch(() => {}).then(() => {
    hero?.style.removeProperty('view-transition-name')
    document.documentElement.classList.remove('to-lap')
  })
}
