// The post on its way (WEB-218): what was in the sheet flies to its place in the feed, and a lap that was a best or a record throws sparks, once.
import { reducedMotion } from '../kit/theme'

export interface Ghost { el: HTMLElement; box: DOMRect }
/** What the sheet shows, as it is now, before the sheet goes. */
export function ghostOf(view: HTMLElement | null): Ghost | null {
  const from = view && [...view.querySelectorAll('canvas')].find((c) => c.getClientRects().length)
  if (!view || !from) return null
  const c = document.createElement('canvas'), el = document.createElement('div'), box = view.getBoundingClientRect()
  c.width = from.width
  c.height = from.height
  c.getContext('2d')!.drawImage(from, 0, 0)
  el.className = 'mk-ghost'
  el.append(c, view.querySelector('.mk-over')?.cloneNode(true) ?? '')
  return { el, box }
}

/** The post's media on the page, once it is there. */
async function placeOf(id: string, ms: number): Promise<Element | null> {
  const end = performance.now() + ms, named = encodeURIComponent(id)
  for (;;) {
    const a = [...document.querySelectorAll(`#social [data-post="${CSS.escape(id)}"], #social a[href$="/${CSS.escape(named)}"]`)].find((x) => x.getClientRects().length)
    if (a) { const card = a.closest('article, li') ?? a; return card.querySelector('.k-media, .soc-thumb, canvas, img') ?? card }
    if (performance.now() > end) return null
    await new Promise((ok) => setTimeout(ok, 50))
  }
}

export async function land(g: Ghost | null, id: string, party: boolean): Promise<void> {
  const calm = reducedMotion()
  if (g && !calm) {
    g.el.style.cssText = `left:${g.box.left}px;top:${g.box.top}px;width:${g.box.width}px;height:${g.box.height}px`
    g.el.popover = 'manual'
    document.body.append(g.el)
    g.el.showPopover?.()   // over the sheet that is closing
  }
  if (location.hash !== '#/') location.hash = '#/'
  scrollTo(0, 0)
  const to = await placeOf(id, 1800), r = to?.getBoundingClientRect(), seen = r && r.top < innerHeight && r.width > 0
  const w = Math.min(560, innerWidth), aim = seen ? r : new DOMRect((innerWidth - w) / 2, 80, w, w * 1.25)
  if (g && !calm) {
    const k = aim.width / g.box.width
    await g.el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${aim.left - g.box.left}px, ${aim.top - g.box.top}px) scale(${k})`, opacity: 1, offset: 0.85 },
      { transform: `translate(${aim.left - g.box.left}px, ${aim.top - g.box.top}px) scale(${k})`, opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'forwards' }).finished.catch(() => {})
    g.el.remove()
  }
  if (party) {
    navigator.vibrate?.(12)
    if (!calm) sparks(aim.left + aim.width / 2, Math.min(innerHeight * 0.6, aim.top + aim.height / 2))
  }
}

const INKS = ['#fff3d6', '#ffb21e', '#ff7a45', '#ff5a1f', '#f0341a']
export function sparks(x: number, y: number): void {
  const box = document.createElement('div')
  box.className = 'mk-sparks'
  box.style.left = `${x}px`
  box.style.top = `${y}px`
  box.popover = 'manual'
  document.body.append(box)
  box.showPopover?.()
  const all = Array.from({ length: 24 }, (_, i) => {
    const s = document.createElement('i'), a = (i / 24) * 2 * Math.PI + Math.random() * 0.2, d = 110 + Math.random() * 150
    s.style.background = INKS[i % INKS.length]!
    box.append(s)
    return s.animate([{ transform: `rotate(${a}rad) translateX(20px) scaleX(.4)`, opacity: 1 }, { transform: `rotate(${a}rad) translateX(${d}px) scaleX(1.6)`, opacity: 1, offset: 0.5 }, { transform: `rotate(${a}rad) translateX(${d * 1.15}px) scaleX(.2)`, opacity: 0 }],
      { duration: 700 + Math.random() * 350, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }).finished
  })
  void Promise.allSettled(all).then(() => box.remove())
}
