// WEB-186: the track map by hand, as the desktop's (pyqtgraph's own pan and zoom, MapView._on_manual_range, Fit), and the laps laid over
// the selected one (chartHands.ts) on it too. A lazy chunk, fetched with the chart's hands when the page is idle.
//   * Ctrl or ⌘ with the wheel (a trackpad's pinch), or two fingers, zoom about where they are; while zoomed, a drag, a sideways wheel or
//     two fingers move it. A plain wheel and one finger are the page's. With the map focused: + and −, the arrows, 0 or Esc;
//   * the marker, dragged with the mouse, takes the video along the drive (WEB-193, analysis/dragMarker.ts); a press beside it moves the map;
//   * the whole track again: a double-click, or the one button there is, which is there only while the map is zoomed.
// The view is TrackMapView.hand, which a played pass or the race puts aside and gives back; one drawing a frame, however many events.
import { dragger } from '../analysis/dragMarker'
import type { Session } from '../contracts'
import './mapHands.css'
import { attachCorners, comet } from './corners'
import { markerIdx, scrubTo } from './marker'
import { pickedRef, store } from './store'
import type { SpeedChartView } from './speedChartView'
import type { TrackMapView } from './trackMapView'

/** How near the marker (8 px) a press takes it. */
const GRIP_PX = 11
const STEP = 1.5, MIN_SPAN_M = 20, MOVE = 0.15
/** The ground metres the view spans in its smaller side, and its middle. */
interface At { x: number; y: number; m: number }

/** `dash`: the chart's dashes by a lap's place on it (from chartHands.ts, whose chunk an import would split). */
export function attach(s: Session, dash: readonly (readonly number[])[]): (() => void) | null {
  const canvas = document.querySelector<HTMLCanvasElement & { __map?: TrackMapView }>('.slot-map > canvas'), v = canvas?.__map, slot = canvas?.parentElement
  if (!canvas || !v || !slot || !s.x.length) return null
  const proto = Object.getPrototypeOf(v) as TrackMapView
  let at: At | null = null, frame = 0
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < s.x.length; i++) { x0 = Math.min(x0, s.x[i]!); x1 = Math.max(x1, s.x[i]!); y0 = Math.min(y0, s.y[i]!); y1 = Math.max(y1, s.y[i]!) }

  const all = document.createElement('button')
  Object.assign(all, { type: 'button', className: 'map-all', textContent: 'Whole track', title: 'Fit the whole track back into view (or double-click the map; with the map focused, 0 or Esc)', hidden: true })
  all.onclick = () => { set(null); canvas.focus({ preventScroll: true }) }
  // Nearer and wider by single presses: two fingers in gloves, or one thumb, cannot pinch (SRV-105).
  const near = document.createElement('div')
  near.className = 'map-zoom'
  for (const [sign, name, f] of [['+', 'Zoom in', STEP], ['−', 'Zoom out', 1 / STEP]] as const) near.append(Object.assign(document.createElement('button'), { type: 'button', textContent: sign, ariaLabel: `${name} on the map`, onclick: () => about(f) }))
  slot.append(near, all)

  const side = (): number => Math.max(1, Math.min(v.size.w, v.size.h))
  const hand = (): void => {
    if (!at) return proto.fit.call(v, s)
    v.k = side() / at.m
    v.ox = v.size.w / 2 - v.k * at.x
    v.oy = v.size.h / 2 + v.k * at.y
  }
  /** The scale the whole track has. */
  const least = (): number => { const { k, ox, oy } = v; proto.fit.call(v, s); const fit = v.k; Object.assign(v, { k, ox, oy }); return fit }
  const racing = (): boolean => slot.classList.contains('racing') && !!slot.querySelector('.race-card [aria-pressed=true]')
  function set(to: At | null): void {
    if (racing()) return // the race's Follow has the map
    const was = !!at
    at = to
    all.hidden = !to
    slot!.classList.toggle('held', !!to)
    if (to) v!.hand = v!.fit = hand
    else { delete v!.hand; if (was) delete (v as Partial<TrackMapView>).fit }
    // a pass that has framed the map lets go of it, and its chart goes back to the lap (CentralView, passZoomTaken)
    if (document.querySelector('.map-scale')) void import('./pass').then((m) => m.mapTaken())
    hand() // at once: the next event may come before the drawing
    frame ||= requestAnimationFrame(() => { frame = 0; v!.rebuild(); canvas!.dispatchEvent(new Event('fit')) })
  }
  /** The view as it is now, in the hands' own terms: also a pass's, from which a hand goes on. */
  const now = (): At => at && v.fit === hand ? at : (([x, y]) => ({ x: x!, y: y!, m: side() / v.k }))(v.toLocal(v.size.w / 2, v.size.h / 2))
  /** Zoomed `f` times, the ground at (px, py) moved to (qx, qy): no closer than 20 m, never past the whole track, which is then whole again. */
  const zoom = (f: number, px: number, py: number, qx = px, qy = py, from = now()): void => {
    const k0 = side() / from.m, k = Math.min(k0 * f, side() / Math.min(MIN_SPAN_M, from.m)), { w, h } = v.size
    if (k <= least() * 1.0001) return set(null)
    const gx = from.x + (px - w / 2) / k0, gy = from.y - (py - h / 2) / k0, hold = (c: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, c))
    set({ x: hold(gx - (qx - w / 2) / k, x0, x1), y: hold(gy + (qy - h / 2) / k, y0, y1), m: side() / k })
  }
  const move = (dx: number, dy: number, from = now()): void => { if (at) zoom(1, 0, 0, dx, dy, from) }

  // ---- the hands ----
  const place = (e: { clientX: number; clientY: number }): [number, number] => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const wheel = (e: WheelEvent): void => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, side = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.min(40, Math.max(-40, e.deltaY * unit)) * 0.0125), ...place(e))
    else if (at && Math.abs(side) > (e.shiftKey ? 0 : Math.abs(e.deltaY))) move(-side * unit, 0)
    else return // the page's
    e.preventDefault()
  }
  let drag: { id: number; x: number; y: number; from: At } | null = null
  /** The marker being dragged: the instant it is at, and where the pointer is, once a frame. */
  let kart: { id: number; t: number; to: [number, number] | null } | null = null, step = 0
  let lands: { of: unknown; ask: ReturnType<typeof dragger> } | null = null
  const onMarker = (e: PointerEvent): boolean => {
    const i = slot.classList.contains('racing') ? null : markerIdx(), p = i === null ? null : v.dot, [x, y] = place(e)
    return !!p && Math.hypot(p[0] - x, p[1] - y) <= GRIP_PX
  }
  const drive = (): void => {
    step = 0
    if (!kart?.to) return
    if (lands?.of !== s.laps) lands = { of: s.laps, ask: dragger(s) }
    const st = store.get(), l = pickedRef(st) === null && !st.cross ? undefined : s.laps.find((x) => x.n === st.selectedLapN)
    let t = lands.ask(...v.toLocal(...kart.to) as [number, number], kart.t)
    kart.to = null
    if (t === null) return
    if (l) t = Math.min(Math.max(t, l.startT), l.endT) // two laps compared: it stays in the first (MapView.take_marker_seek)
    kart.t = t
    let lo = l ? l.startIdx : 0, hi = l ? l.endIdx : s.t.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (s.t[m]! < t) lo = m + 1; else hi = m }
    // the nearer fix, and in a lap none past its line
    if (lo > (l ? l.startIdx : 0) && (t - s.t[lo - 1]! < s.t[lo]! - t || (l && s.t[lo]! > l.endT))) lo--
    if (lo !== markerIdx()) scrubTo(lo)
  }
  const down = (e: PointerEvent): void => {
    if (e.button || e.pointerType === 'touch') return // a finger is the page's
    if (onMarker(e)) {
      kart = { id: e.pointerId, t: s.t[markerIdx()!]!, to: null }
      canvas.setPointerCapture(e.pointerId)
      e.preventDefault()
      return
    }
    if (!at) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: now() }
    canvas.setPointerCapture(e.pointerId)
  }
  const moved = (e: PointerEvent): void => {
    if (kart?.id === e.pointerId) { kart.to = place(e); step ||= requestAnimationFrame(drive); return }
    if (!e.buttons && e.pointerType !== 'touch') canvas.classList.toggle('on-marker', onMarker(e))
    if (drag?.id === e.pointerId) move(e.clientX - drag.x, e.clientY - drag.y, drag.from)
  }
  const up = (): void => { if (step) { cancelAnimationFrame(step); drive() } drag = kart = null }
  let two: { from: At; x: number; y: number; d: number } | null = null
  const pair = (e: TouchEvent): [number, number, number] => {
    const [a, b] = [place(e.touches[0]!), place(e.touches[1]!)]
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(12, Math.hypot(a[0] - b[0], a[1] - b[1]))]
  }
  const touch = (e: TouchEvent): void => {
    if (e.touches.length !== 2) { two = null; return }
    e.preventDefault()
    const [x, y, d] = pair(e)
    if (e.type === 'touchstart' || !two) two = { from: now(), x, y, d }
    else zoom(d / two.d, two.x, two.y, x, y, two.from)
  }
  // Safari's trackpad pinch, and what a phone's Safari sends with two fingers as well
  let grown = 1
  const pinch = (e: Event): void => {
    const g = e as Event & { scale: number; clientX: number; clientY: number }
    e.preventDefault()
    if (e.type === 'gesturechange' && !two) zoom(g.scale / grown, ...place(g))
    grown = e.type === 'gesturestart' ? 1 : g.scale
  }
  /** About the video's place where it is in sight, else about the middle, as the chart's keys are about its cursor. */
  const about = (f: number): void => {
    const { w, h } = v.size, i = markerIdx(), p = i === null ? null : v.toPx(s.x[i]!, s.y[i]!), seen = p && p[0] >= 0 && p[0] <= w && p[1] >= 0 && p[1] <= h
    zoom(f, ...(seen ? p : [w / 2, h / 2]) as [number, number])
  }
  const key = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const { w, h } = v.size, k = e.key, far = e.shiftKey ? 3 * MOVE : MOVE
    const dx = k === 'ArrowLeft' ? 1 : k === 'ArrowRight' ? -1 : 0, dy = k === 'ArrowUp' ? 1 : k === 'ArrowDown' ? -1 : 0
    if (k === '+' || k === '=' || at && (k === '-' || k === '_')) about(k === '+' || k === '=' ? STEP : 1 / STEP)
    else if (at && (k === '0' || k === 'Escape')) set(null)
    else if (at && (dx || dy)) move(dx * far * w, dy * far * h)
    else return // the page's own
    e.preventDefault()
    e.stopPropagation()
  }
  const whole = (): void => { if (at || Object.hasOwn(v, 'fit')) set(null) }

  // ---- the laps laid over the selected one, under it ----
  let laid = ''
  const chart = (): SpeedChartView | undefined => document.querySelector<HTMLCanvasElement & { __view?: SpeedChartView }>('.slot-chart canvas')?.__view
  const drawn = (): string => { const c = chart(); return c ? c.more.map((l, i) => `${l.n}:${c.inks?.[i]}`).join() : '' }
  v.marks = (g) => {
    const c = chart(), { k, ox, oy } = v
    laid = drawn()
    canvas.dataset.laid = laid
    if (c?.more.length) {
      g.save()
      g.globalCompositeOperation = 'destination-over'
      g.lineWidth = 1.5
      c.more.forEach((l, i) => {
        g.strokeStyle = c.inks?.[i] ?? '#fff'
        g.setLineDash((dash[i + 1] ?? []).map((d) => d * 1.5))
        g.beginPath()
        for (let j = l.startIdx; j <= l.endIdx; j++) g.lineTo(ox + k * s.x[j]!, oy - k * s.y[j]!)
        g.stroke()
      })
      g.restore()
    }
    proto.marks.call(v, g)
  }
  const again = (): void => { if (drawn() !== laid) v.rebuild() }
  document.addEventListener('pacer:laid', again)
  again()

  const on: [string, (e: never) => void, AddEventListenerOptions?][] = [['wheel', wheel, { passive: false }], ['pointerdown', down], ['pointermove', moved], ['pointerup', up], ['pointercancel', up],
    ['touchstart', touch, { passive: false }], ['touchmove', touch, { passive: false }], ['touchend', touch], ['touchcancel', touch],
    ['gesturestart', pinch], ['gesturechange', pinch], ['keydown', key], ['dblclick', whole]]
  for (const [n, f, o] of on) canvas.addEventListener(n, f as EventListener, o)
  v.comet = comet(s, v)
  v.setMarker(markerIdx())
  const corners = attachCorners(s, v, canvas, (e) => slot.classList.contains('racing') || slot.classList.contains('editing') || onMarker(e))
  canvas.tabIndex = 0
  canvas.setAttribute('aria-keyshortcuts', '+ - 0')
  const stop = store.subscribe((n) => { if (n.session && n.session.x !== s.x && at) set(null) })
  return () => {
    stop()
    corners()
    delete v.comet
    cancelAnimationFrame(frame)
    cancelAnimationFrame(step)
    canvas.classList.remove('on-marker')
    document.removeEventListener('pacer:laid', again)
    for (const [n, f] of on) canvas.removeEventListener(n, f as EventListener)
    canvas.removeAttribute('tabindex')
    canvas.removeAttribute('aria-keyshortcuts')
    delete canvas.dataset.laid
    slot.classList.remove('held')
    near.remove()
    all.remove()
    delete v.hand
    for (const k of ['fit', 'marks'] as const) delete (v as Partial<TrackMapView>)[k]
  }
}
