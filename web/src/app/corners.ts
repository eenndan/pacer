// WEB-254: a corner by its name, on the map and on the chart (CentralView._on_corner_hovered; map_view._CornerLayer.hit). Under the pointer it is
// ringed on the map and lit on the chart, both at once; a click or a tap plays the selected lap's pass through it. The Corners tab has a button
// for each. Neither view is drawn anew for it. Also the marker between two fixes, and the tail behind it (MapView._place_tail).
import { growing, pointAt, steps, trail } from '../analysis/trail'
import type { Session } from '../contracts'
import type { Box } from './canvas'
import { interpAt } from '../analysis/lag'
import { faint, still } from './ink'
import { markerMedia } from './marker'
import type { SpeedChartView } from './speedChartView'
import { store } from './store'
import type { TrackMapView } from './trackMapView'

const APEX_PX = 7, PAD = 3, FINGER_PX = 16, SLOP_PX = 6   // CORNER_HOVER_PX; what a finger may miss by; what is still a click

/** `busy`: the marker is under the pointer, or the map is another's. */
export function attachCorners(s: Session, v: TrackMapView, canvas: HTMLCanvasElement, busy: (e: PointerEvent) => boolean): () => void {
  if (!s.corners?.list.length) return () => {}
  const chartBox = document.querySelector<HTMLElement>('.slot-chart'), plot = chartBox?.querySelector<HTMLCanvasElement & { __view?: SpeedChartView }>('canvas')
  const ring = document.createElement('i'), lit = document.createElement('i')
  ring.className = 'corner-ring over'
  lit.className = 'corner-lit'
  ring.hidden = lit.hidden = true
  canvas.parentElement!.append(ring)
  chartBox?.append(lit)
  let at: number | null = null
  const over = (n: number | null): void => {
    if (n === at) return
    at = n
    const c = s.corners!.list.find((q) => q.n === n), label = plot?.__view?.cornerLabels.find((b) => b.n === n)
    ring.hidden = !c
    lit.hidden = !label
    if (c) { const [x, y] = v.toPx(c.x, c.y); ring.style.translate = `${x + canvas.offsetLeft}px ${y + canvas.offsetTop}px`; ring.dataset.corner = `C${n}` }
    if (label && plot) {
      lit.textContent = `C${n}`
      lit.style.translate = `${(label.l + label.r) / 2 + plot.offsetLeft}px ${label.t + plot.offsetTop}px`
      lit.style.height = `${plot.clientHeight - label.t - 18}px`
    }
    for (const el of [canvas, plot]) { el?.classList.toggle('on-corner', n !== null); if (el) el.title = n === null ? '' : `Play C${n}` }
  }
  const px = (e: PointerEvent, el: HTMLElement): [number, number] => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  /** The nearest name or apex in reach. */
  const onMap = (e: PointerEvent): number | null => {
    if (busy(e)) return null
    const [x, y] = px(e, canvas), far = e.pointerType === 'touch' ? FINGER_PX : 0
    let best = Infinity, n: number | null = null
    for (const c of s.corners!.list) {
      const name = v.names.get(c.n), [ax, ay] = v.toPx(c.x, c.y)
      const d = Math.min(name && Math.abs(name[0] - x) <= 10 + PAD + far && Math.abs(name[1] - y) <= 6 + PAD + far ? Math.hypot(name[0] - x, name[1] - y) : Infinity,
        Math.max(Math.abs(ax - x), Math.abs(ay - y)) <= APEX_PX + far / 2 ? Math.hypot(ax - x, ay - y) : Infinity)
      if (d < best) { best = d; n = c.n }
    }
    return n
  }
  const onChart = (e: PointerEvent): number | null => {
    const [x, y] = px(e, plot!), far = e.pointerType === 'touch' ? 8 : 0
    return plot!.__view?.cornerLabels.find((b) => b.n !== undefined && x >= b.l - PAD - far && x <= b.r + PAD + far && y >= b.t - PAD - far && y <= b.b + PAD + far)?.n ?? null
  }
  let from: [number, number] = [0, 0]
  const hands = (el: HTMLElement, hit: (e: PointerEvent) => number | null, own: boolean): [string, (e: PointerEvent) => void][] => [
    ['pointermove', (e) => { if (e.pointerType !== 'touch' && e.target === el) over(e.buttons ? null : hit(e)) }],
    ['pointerleave', () => over(null)],
    ['pointerdown', (e) => {
      from = [e.clientX, e.clientY]
      if (own && e.target === el && e.pointerType !== 'touch' && !e.button && !e.shiftKey && hit(e) !== null) e.stopPropagation()   // the name's, not a scrub of the chart
    }],
    ['click', (e) => {
      const n = e.target === el && Math.hypot(e.clientX - from[0], e.clientY - from[1]) <= SLOP_PX ? hit(e) : null, lap = store.get().selectedLapN
      if (n === null || lap === null) return
      void import('./pass').then((m) => m.playLapPass(s, lap, n)).catch((x) => { console.error(x); store.set({ error: "A part of this page didn't load — reload it." }) })
    }],
  ]
  const all: [HTMLElement, [string, (e: PointerEvent) => void][]][] = [[canvas.parentElement!, hands(canvas, onMap, false)]]
  if (chartBox && plot) all.push([chartBox, hands(plot, onChart, true)])
  for (const [el, l] of all) for (const [k, f] of l) el.addEventListener(k, f as EventListener, true)
  const gone = (): void => over(null)
  canvas.addEventListener('fit', gone)
  return () => {
    over(null)
    for (const [el, l] of all) for (const [k, f] of l) el.removeEventListener(k, f as EventListener, true)
    canvas.removeEventListener('fit', gone)
    ring.remove()
    lit.remove()
  }
}

const between = (a: number, b: number, k: number, n: number): number => a + ((b - a) * k) / (n - 1)

/** TrackMapView.comet: draws the tail, and says where the marker is, local metres. */
export function comet(s: Session, v: TrackMapView): (g: CanvasRenderingContext2D, i: number) => [number, number, Box | null] {
  const far = growing(), calm = still(), near = { j: 0 }
  return (g, i) => {
    const media = markerMedia(), told = media === null ? NaN : interpAt(media, s.mediaT, s.t, near)
    const t = Math.abs(told - s.t[i]!) < 0.5 ? told : s.t[i]!   // the picture's own moment, while it is the marker's
    const [x, y] = pointAt(s.t, s.x, s.y, t)!, span = far(t)
    let tail: Box | null = null
    if (span > 0 && !calm) {
      const parts = steps(trail(s.t, s.x, s.y, t, span)), n = parts.length, ink = v.ink
      g.lineCap = 'butt'
      g.lineJoin = 'round'
      for (const halo of [true, false]) parts.forEach((p, k) => {
        g.strokeStyle = halo ? ink.bg : ink.fg
        g.lineWidth = between(3, 7.5, k, n) + (halo ? 3 : 0)   // wider than the lap's line, whose pale end is near its ink
        faint(g, between(...(halo ? [60, 220] : [90, 255]) as [number, number], k, n) / 255, () => { g.beginPath(); for (const [a, b] of p) { const [px, py] = v.toPx(a, b); g.lineTo(px, py); tail = tail ? [Math.min(tail[0], px - 6), Math.min(tail[1], py - 6), Math.max(tail[2], px + 6), Math.max(tail[3], py + 6)] : [px - 6, py - 6, px + 6, py + 6] } g.stroke() })
      })
    }
    return [x, y, tail]
  }
}
