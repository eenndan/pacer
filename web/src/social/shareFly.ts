// The post on its way (WEB-218): what was in the sheet flies to its place in the feed.
import { reducedMotion } from '../kit/theme'

export interface Ghost { el: HTMLElement; box: DOMRect }
/** What the sheet shows, as it is now, before the sheet goes. */
export function ghostOf(view: HTMLElement | null): Ghost | null {
  const from = view && [...view.querySelectorAll('canvas')].find((c) => c.getClientRects().length)
  if (!view || !from || reducedMotion()) return null
  const c = document.createElement('canvas'), el = document.createElement('div'), box = view.getBoundingClientRect()
  c.width = from.width
  c.height = from.height
  c.getContext('2d')!.drawImage(from, 0, 0)
  el.className = 'mk-ghost'
  el.append(c, view.querySelector('.mk-over')?.cloneNode(true) ?? '')
  el.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`
  el.popover = 'manual'
  document.body.append(el)
  el.showPopover?.()   // over the sheet that is closing
  return { el, box }
}

/** The post on Home, once it is there with its picture. */
export async function cardOf(id: string, ms: number): Promise<HTMLElement | null> {
  for (const end = performance.now() + ms; performance.now() < end; await new Promise((ok) => setTimeout(ok, 30))) {
    const a = document.querySelector<HTMLElement>(`#social [data-lap="${CSS.escape(id)}"]`)
    if (a?.getClientRects().length && a.querySelector('.k-media .k-time')) return a
  }
  return null
}

export const FLIGHT = 420
export async function fly({ el, box }: Ghost, aim: DOMRect): Promise<void> {
  const there = `translate(${aim.left - box.left}px, ${aim.top - box.top}px) scale(${aim.width / box.width})`
  await el.animate([{ transform: 'none', opacity: 1 }, { transform: there, opacity: 1, offset: 0.8 }, { transform: there, opacity: 0 }], { duration: FLIGHT, easing: 'cubic-bezier(.2,.9,.2,1)', fill: 'forwards' }).finished.catch(() => {})
  el.remove()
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
      { duration: 450 + Math.random() * 200, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' }).finished
  })
  void Promise.allSettled(all).then(() => box.remove())
}
