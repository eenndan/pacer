// Track art (WEB-203): the racing line under floodlights, ember where it is slow to white-hot where it is fast. What stands for a lap that
// has no video, and for a track. Drawn once to a bitmap that every canvas of that lap and size shares; only the dot moves.
import { useLayoutEffect, useRef } from 'preact/hooks'
import { HEAT, HEAT_N, reducedMotion } from './theme'
import './TrackArt.css'

/** A LapTrace is one; so is a line without speeds, drawn in one flame. */
export interface ArtLine { x: readonly number[]; y: readonly number[]; speed?: readonly number[]; t?: readonly number[] }

export interface TrackArtProps {
  line: ArtLine
  /** The dot runs the lap, four times as fast as it was driven, while the art is in view. */
  run?: boolean
  /** Or stands at this fraction of the lap's samples (0 … 1). */
  at?: number | null
  /** The line's width, px; by itself it follows the size. */
  width?: number
  /** The line turned, degrees: the same track need not look the same in every tile. */
  turn?: number
  /** 1 fits the whole line in; 1.6 crops into it. */
  zoom?: number
  /** Room kept free at the bottom for what is written there, as a part of the height. */
  foot?: number
  /** And at the top. */
  head?: number
  /** And at the right, as a part of the width. */
  side?: number
  /** No ground and no floodlight: the line alone, for a small one over media. */
  bare?: boolean
  /** A piece of a lap: it does not begin at the line, so none is drawn. */
  piece?: boolean
  class?: string
  /** What a screen reader says; without it the art is decoration. */
  label?: string
}

export interface Place { px: Float32Array; py: Float32Array; w: number }
interface Shot { from: HTMLCanvasElement; place: Place }
const shots = new WeakMap<object, Map<string, Shot>>()
/** Every shot there is, the one longest unused first, with what forgets it: the laps live as long as the page, and each new one seen left its
 *  pictures behind, some 20 canvases to a round of the pages (WEB-242). What is on screen keeps its own. */
const all = new Map<Shot, () => void>(), MOST = 48

/** Where each sample of the line lies in a box of this size: for what a page puts on the art. */
export function placeOf(p: TrackArtProps, w: number, h: number): Place {
  const { x, y } = p.line, n = x.length, a = ((p.turn ?? 0) * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a)
  const px = new Float32Array(n), py = new Float32Array(n)
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) {
    const X = (px[i] = x[i]! * ca - y[i]! * sa), Y = (py[i] = -(x[i]! * sa + y[i]! * ca))
    x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y)
  }
  const line = p.width ?? Math.max(1.75, Math.min(7, Math.min(w, h) / 58)), top = h * (p.head ?? 0), H = h * (1 - (p.foot ?? 0)) - top, W = w * (1 - (p.side ?? 0)), pad = p.bare ? line + 2 : line * 2 + Math.min(W, H) * 0.09
  const k = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0)) * (p.zoom ?? 1)
  for (let i = 0; i < n; i++) { px[i] = W / 2 + k * (px[i]! - (x0 + x1) / 2); py[i] = top + H / 2 + k * (py[i]! - (y0 + y1) / 2) }
  return { px, py, w: line }
}

function drawArt(p: TrackArtProps, w: number, h: number, dpr: number): Shot {
  const from = document.createElement('canvas'), place = placeOf(p, w, h), { px, py } = place, n = px.length, v = p.line.speed
  from.width = Math.max(1, Math.round(w * dpr))
  from.height = Math.max(1, Math.round(h * dpr))
  const c = from.getContext('2d')!
  c.scale(dpr, dpr)
  c.lineJoin = c.lineCap = 'round'
  if (!p.bare) {
    c.fillStyle = '#0b0b0d'
    c.fillRect(0, 0, w, h)
    // Two masts of floodlight, the warm one behind the line.
    for (const [x, y, r, ink] of [[w * 0.52, h * 0.4, Math.max(w, h) * 0.72, '#331709'], [w * 0.08, h * 0.02, Math.max(w, h) * 0.6, '#20161499']] as const) {
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, ink)
      g.addColorStop(1, '#0b0b0d00')
      c.fillStyle = g
      c.fillRect(0, 0, w, h)
    }
  }
  const path = new Path2D()
  for (let i = 0; i < n; i++) i ? path.lineTo(px[i]!, py[i]!) : path.moveTo(px[i]!, py[i]!)
  // The asphalt, then the line's pieces, one path to a heat.
  if (!p.bare) { c.strokeStyle = '#ffffff0b'; c.lineWidth = place.w * 4.2; c.stroke(path) }
  const parts: { ink: string; path: Path2D }[] = []
  if (v?.length) {
    let lo = Infinity, hi = -Infinity
    for (const s of v) { lo = Math.min(lo, s); hi = Math.max(hi, s) }
    const by: (Path2D | undefined)[] = []
    let was = -1
    for (let i = 0; i + 1 < n; i++) {
      const b = Math.round((((v[i]! + v[i + 1]!) / 2 - lo) / (hi - lo || 1)) * (HEAT_N - 1)), q = (by[b] ??= new Path2D())
      if (b !== was) q.moveTo(px[i]!, py[i]!)
      q.lineTo(px[i + 1]!, py[i + 1]!)
      was = b
    }
    by.forEach((q, b) => { if (q) parts.push({ ink: HEAT[b]!, path: q }) })
  } else parts.push({ ink: '#ff5a1f', path })
  if (p.bare) { c.strokeStyle = '#0009'; c.lineWidth = place.w + 3; c.stroke(path) }
  else {
    // The glow: the line drawn small and laid back large, which blurs it in every browser (WebKit has no ctx.filter).
    const s = 1 / Math.max(4, place.w * 1.4), soft = document.createElement('canvas')
    soft.width = Math.max(2, Math.ceil(w * s))
    soft.height = Math.max(2, Math.ceil(h * s))
    const g = soft.getContext('2d')!
    g.scale(soft.width / w, soft.height / h)
    g.lineCap = g.lineJoin = 'round'
    g.lineWidth = Math.max(place.w * 2.2, 1.2 / s)
    for (const q of parts) { g.strokeStyle = q.ink; g.stroke(q.path) }
    // Through a size between, or the pixels of the small one show.
    const mid = document.createElement('canvas'), m = mid.getContext('2d')!
    mid.width = soft.width * 3
    mid.height = soft.height * 3
    m.globalAlpha = 0.25
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) { m.globalCompositeOperation = 'lighter'; m.drawImage(soft, dx, dy, mid.width, mid.height) }
    c.imageSmoothingQuality = 'high'
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = 0.5
    c.drawImage(mid, 0, 0, w, h)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
  }
  c.lineWidth = place.w
  for (const q of parts) { c.strokeStyle = q.ink; c.stroke(q.path) }
  // The start line, square to the first step.
  if (n > 1 && !p.piece) {
    const dx = px[1]! - px[0]!, dy = py[1]! - py[0]!, l = Math.hypot(dx, dy) || 1, r = place.w * 1.7
    c.lineCap = 'butt'
    c.strokeStyle = '#fff'
    c.lineWidth = Math.max(1.5, place.w * 0.55)
    c.beginPath()
    c.moveTo(px[0]! - (dy / l) * r, py[0]! + (dx / l) * r)
    c.lineTo(px[0]! + (dy / l) * r, py[0]! - (dx / l) * r)
    c.stroke()
  }
  return { from, place }
}

function shotOf(p: TrackArtProps, w: number, h: number, dpr: number): Shot {
  let of = shots.get(p.line)
  if (!of) shots.set(p.line, (of = new Map()))
  const key = [w, h, dpr, p.width, p.turn, p.zoom, p.foot, p.head, p.side, p.bare, p.piece].join()
  let s = of.get(key)
  if (!s) of.set(key, (s = drawArt(p, w, h, dpr)))
  all.delete(s)
  all.set(s, () => of.delete(key))
  if (all.size > MOST) { const [old, forget] = all.entries().next().value!; forget(); all.delete(old) }
  return s
}

/** The art alone, at a size, for a picture that is saved (cards/paint.ts). */
export const artCanvas = (p: TrackArtProps, w: number, h: number): HTMLCanvasElement => shotOf(p, w, h, 1).from

/** The track turned so that it fills an upright picture. */
export function turnOf(l: { x: readonly number[]; y: readonly number[] }): number {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity
  for (let i = 0; i < l.x.length; i++) { a = Math.min(a, l.x[i]!); b = Math.max(b, l.x[i]!); c = Math.min(c, l.y[i]!); d = Math.max(d, l.y[i]!) }
  return b - a > 1.1 * (d - c) ? 90 : 0
}

const LAPS = 3
/** One observer for all: what is in view runs. */
const seen = new Map<Element, (on: boolean) => void>()
const io = new IntersectionObserver((all) => { for (const e of all) seen.get(e.target)?.(e.intersectionRatio >= 0.6) }, { threshold: [0, 0.6] })

/** Art out of sight waits for a free moment (WEB-257): a page of sixty tiles drew all of them before its first frame. In the order they came, some
 *  milliseconds at a time. */
const waiting = new Set<() => void>()
let drawing = false
const free: (f: () => void) => unknown = 'requestIdleCallback' in globalThis ? (f) => requestIdleCallback(f, { timeout: 120 }) : (f) => setTimeout(f, 16)
function drawSome(): void {
  const end = performance.now() + 6
  try { for (const f of waiting) { waiting.delete(f); f(); if (performance.now() >= end) break } } finally {
    drawing = waiting.size > 0
    if (drawing) free(drawSome)
  }
}
const later = (f: () => void): void => { waiting.add(f); if (!drawing) { drawing = true; free(drawSome) } }

export function TrackArt(props: TrackArtProps) {
  const box = useRef<HTMLSpanElement>(null), art = useRef<HTMLCanvasElement>(null), dot = useRef<HTMLSpanElement>(null)
  const now = useRef(props)
  now.current = props
  const size = useRef({ w: 0, h: 0 })
  const place = useRef<Place | null>(null)
  const put = (i: number) => {
    const p = place.current, d = dot.current
    if (!p || !d) return
    const k = Math.max(0, Math.min(p.px.length - 1, i)), a = Math.min(p.px.length - 2, Math.floor(k)), f = k - a
    d.style.transform = `translate(${p.px[a]! + (p.px[a + 1]! - p.px[a]!) * f}px, ${p.py[a]! + (p.py[a + 1]! - p.py[a]!) * f}px)`
  }
  const still = () => put((now.current.at ?? 0) * (now.current.line.x.length - 1))
  const paint = () => {
    const c = art.current, { w, h } = size.current
    if (!c || !w || !h) return
    const s = shotOf(now.current, w, h, Math.min(3, devicePixelRatio || 1))
    c.width = s.from.width
    c.height = s.from.height
    c.getContext('2d')!.drawImage(s.from, 0, 0)
    place.current = s.place
    box.current!.style.setProperty('--dot', `${Math.max(7, s.place.w * 2.1)}px`)
    if (now.current.at != null) still()
  }
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e!.contentRect
      if (w === size.current.w && h === size.current.h) return
      const first = !size.current.w, r = e!.target.getBoundingClientRect()
      size.current = { w, h }
      if (first && (r.top >= innerHeight || r.bottom <= 0 || r.left >= innerWidth || r.right <= 0)) later(draw)
      else paint()
    }), draw = () => paint()
    ro.observe(box.current!)
    // A page never shown yet is told of no sizes (a background tab): asked for once.
    if (document.hidden) { const b = box.current!; size.current = { w: b.clientWidth, h: b.clientHeight }; paint() }
    return () => { waiting.delete(draw); ro.disconnect() }
  }, [])
  useLayoutEffect(paint, [props.line, props.width, props.turn, props.zoom, props.foot, props.head, props.side, props.bare])
  useLayoutEffect(() => { if (props.at != null) still() }, [props.at])
  const runs = !!props.run && !reducedMotion()
  useLayoutEffect(() => {
    if (!runs) return
    const b = box.current!
    let raf = 0, t0 = 0, held = 0
    const tick = (ms: number) => {
      const { t, x } = now.current.line, end = t?.length ? t[t.length - 1]! : 40
      t0 ||= ms - held
      held = ms - t0
      const run = (held / 1000) * 4
      // Three laps, then it stands at the line until it is seen or pointed at again: a page nobody touches is at rest.
      if (run >= LAPS * end) { put(0); held = 0; raf = 0; return }
      const at = run % end
      if (t?.length) {
        let a = 0, z = t.length - 1
        while (z - a > 1) { const m = (a + z) >> 1; if (t[m]! <= at) a = m; else z = m }
        put(a + (at - t[a]!) / (t[z]! - t[a]! || 1))
      } else put((at / end) * (x.length - 1))
      raf = requestAnimationFrame(tick)
    }
    seen.set(b, (on) => {
      cancelAnimationFrame(raf)
      t0 = 0
      b.classList.toggle('on', on)
      if (on) raf = requestAnimationFrame(tick)
    })
    io.observe(b)
    const again = () => { if (!raf && b.classList.contains('on')) { t0 = 0; raf = requestAnimationFrame(tick) } }
    b.addEventListener('pointerenter', again)
    return () => { cancelAnimationFrame(raf); io.unobserve(b); seen.delete(b); b.removeEventListener('pointerenter', again) }
  }, [runs])
  return (
    <span ref={box} class={`k-art ${props.bare ? 'bare' : ''} ${props.at != null ? 'on' : ''} ${props.class ?? ''}`} role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : 'true'}>
      <canvas ref={art} />
      {runs || props.at != null ? <span ref={dot} class="k-art-dot" /> : null}
    </span>
  )
}
