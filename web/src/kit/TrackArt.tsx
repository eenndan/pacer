// Track art (WEB-203): the racing line under floodlights, ember where it is slow to white-hot where it is fast. What stands for a lap that
// has no video, and for a track. Drawn once to a bitmap that every canvas of that lap and size shares; only the dot moves.
import { useLayoutEffect, useRef } from 'preact/hooks'
import { HEAT, reducedMotion } from './theme'
import './TrackArt.css'
import { type ArtAsk, type ArtDone, type ArtLine, type ArtShape, type Place, drawArt, placeOf } from './trackDraw'

export type { ArtLine, Place } from './trackDraw'
export { placeOf } from './trackDraw'

export interface TrackArtProps {
  /** North up, always: a track is known by its shape, and turned to fit it is another (SRV-101). */
  line: ArtLine
  /** The dot runs the lap, four times as fast as it was driven, while the art is in view. */
  run?: boolean
  /** Or stands at this fraction of the lap's samples (0 … 1). */
  at?: number | null
  /** The line's width, px; by itself it follows the size. */
  width?: number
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

interface Shot<C = HTMLCanvasElement | ImageBitmap> { from: C; place: Place }
const shots = new WeakMap<object, Map<string, Shot>>()
/** Every shot there is, the one longest unused first, with what forgets it: the laps live as long as the page, and each new one seen left its
 *  pictures behind, some 20 canvases to a round of the pages (WEB-242). What is on screen keeps its own. */
const all = new Map<Shot, () => void>(), MOST = 48

const keyOf = (p: TrackArtProps, w: number, h: number, dpr: number): string => [w, h, dpr, p.width, p.zoom, p.foot, p.head, p.side, p.bare, p.piece].join()
const made = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const drawn = (p: TrackArtProps, w: number, h: number, dpr: number): Shot<HTMLCanvasElement> => { const place = placeOf(p, w, h); return { from: drawArt(made, HEAT, p, place, w, h, dpr), place } }
function keep(line: ArtLine, key: string, s: Shot): Shot {
  let of = shots.get(line)
  if (!of) shots.set(line, (of = new Map()))
  const old = of.get(key)
  if (old) all.delete(old)
  of.set(key, s)
  all.set(s, () => { if (of.get(key) === s) of.delete(key) })
  if (all.size > MOST) { const [first, forget] = all.entries().next().value!; forget(); all.delete(first) }
  return s
}
const hadOf = (p: TrackArtProps, w: number, h: number, dpr: number): Shot | undefined => shots.get(p.line)?.get(keyOf(p, w, h, dpr))
const shotOf = (p: TrackArtProps, w: number, h: number, dpr: number): Shot => keep(p.line, keyOf(p, w, h, dpr), hadOf(p, w, h, dpr) ?? drawn(p, w, h, dpr))

/** Drawn away from the page (SRV-96): on a slow phone one is some 30 ms of its thread, and a wall of them came in the frames of a scroll. What is wanted waits here, not with the worker,
 *  so that what is in sight goes first and what has gone meanwhile is not drawn at all. */
interface Job { ask: ArtAsk; away: boolean; then: (from: ImageBitmap | null) => void }
const jobs = new Map<number, Job>(), sent = new Map<number, Job>()
/** The worker has at most so many. */
const AHEAD = 2
let painter: Worker | null | undefined, ids = 0, heard = 0, /** It was waited for in vain: until it has said something nothing more is asked of it. */ silent = false
function giveUp(): void {
  painter?.terminate()
  painter = null
  const all = [...sent.values(), ...jobs.values()]
  sent.clear(); jobs.clear()
  for (const j of all) j.then(null)
}
function hire(): Worker | null {
  if (painter !== undefined) return painter
  if (typeof OffscreenCanvas === 'undefined' || !('transferToImageBitmap' in OffscreenCanvas.prototype)) return (painter = null)
  try {
    painter = new Worker(new URL('./art.worker.ts', import.meta.url), { type: 'module' })
    painter.onmessage = ({ data }: MessageEvent<ArtDone>) => { heard = performance.now(); silent = false; const j = sent.get(data.id); sent.delete(data.id); hand(); j?.then(data.from) }
    painter.onerror = giveUp
  } catch { painter = null }
  return painter
}
function hand(): void {
  while (painter && sent.size < AHEAD && jobs.size) {
    const [id, j] = [...jobs].find(([, x]) => !x.away) ?? jobs.entries().next().value!
    jobs.delete(id)
    if (!sent.size) heard = performance.now()
    sent.set(id, j)
    painter.postMessage(j.ask)
  }
}
/** Its number, to take it back by; 0: this browser cannot, it is drawn here. */
function drawAway(p: TrackArtProps, w: number, h: number, dpr: number, away: boolean, then: (s: Shot | null) => void): number {
  if (!hire() || silent) return 0
  const { line, width, zoom, foot, head, side, bare, piece } = p, place = placeOf(p, w, h), id = ++ids
  const shape: ArtShape = { line: { x: [], y: [], speed: line.speed }, width, zoom, foot, head, side, bare, piece }
  jobs.set(id, { ask: { id, heat: HEAT, p: shape, place, w, h, dpr }, away, then: (from) => then(from && (hadOf(p, w, h, dpr) ?? keep(line, keyOf(p, w, h, dpr), { from, place }))) })
  hand()
  return id
}

/** The art alone, at a size, for a picture that is saved (cards/paint.ts). */
export function artCanvas(p: TrackArtProps, w: number, h: number): HTMLCanvasElement {
  const had = hadOf(p, w, h, 1)
  if (had?.from instanceof HTMLCanvasElement) return had.from
  const s = drawn(p, w, h, 1)
  keep(p.line, keyOf(p, w, h, 1), s)
  return s.from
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
/** The worker may be long in coming: after so long without a word from it the page draws what is waited for, ms. */
const LATE_MS = 150, LATE_AWAY_MS = 400
/** Of what is in sight at once so much is drawn with its page, in its first frame, ms: all of it on a quick machine. `one`: what the last took. */
const AT_ONCE_MS = 8
let burst = 0, spent = 0, one = 0
/** What the first will take nobody knows, and at six times slower it was 90 ms of the page's own time (SRV-99). While the machine is at something this long,
 *  that one is the worker's too, and that is given its time: it has to start first. */
const STOOD_MS = 60
let stood = -Infinity
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > STOOD_MS) stood = e.startTime + e.duration }).observe({ type: 'longtask' }) } catch { /* it does not say: the first one tells */ }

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
  /** Asked of the worker for: what it is of. Another size or line meanwhile, and the answer is of no use. */
  const due = useRef(0)
  const paint = (s?: Shot) => {
    const c = art.current, { w, h } = size.current
    if (!c || !w || !h) return
    jobs.delete(due.current)   // drawn here: not there too
    due.current = 0
    s ??= shotOf(now.current, w, h, Math.min(3, devicePixelRatio || 1))
    c.width = s.from.width
    c.height = s.from.height
    c.getContext('2d')!.drawImage(s.from, 0, 0)
    place.current = s.place
    box.current!.style.setProperty('--dot', `${Math.max(7, s.place.w * 2.1)}px`)
    if (now.current.at != null) still()
  }
  /** At once where it is drawn already, where a place on it is shown, or where there is time; else from the worker, some frames later. `away`: out of sight. */
  const first = (away: boolean) => {
    const p = now.current, { w, h } = size.current, dpr = Math.min(3, devicePixelRatio || 1), t = performance.now()
    if (p.at != null || hadOf(p, w, h, dpr)) return paint()
    if (t - burst > 100) { burst = t; spent = 0 }
    if (!away && spent + one < AT_ONCE_MS && t - stood > 500) { paint(); one = performance.now() - t; spent += one; return }
    const { line } = p, was = keyOf(p, w, h, dpr), mine = () => !!id && due.current === id && !!art.current
    const id = (due.current = drawAway(p, w, h, dpr, away, (s) => { if (!mine()) return; if (!s) later(draw); else if (now.current.line === line && keyOf(now.current, size.current.w, size.current.h, dpr) === was) paint(s); else paint() }))
    if (!id) { if (away) later(draw); else paint(); return }
    const wait = away || t - stood < 500 ? LATE_AWAY_MS : LATE_MS, look = () => {
      if (!mine()) return
      const quiet = performance.now() - heard
      if (quiet < wait - 30) return void setTimeout(look, wait)   // it is at work: this one's turn comes
      silent = true
      later(draw)
    }
    setTimeout(look, wait)
  }
  const draw = useRef(() => { if (due.current || !place.current) paint() }).current
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([e]) => {
      const { width: w, height: h } = e!.contentRect
      if (w === size.current.w && h === size.current.h) return
      const isNew = !size.current.w, r = e!.target.getBoundingClientRect()
      size.current = { w, h }
      if (isNew) first(r.top >= innerHeight || r.bottom <= 0 || r.left >= innerWidth || r.right <= 0)
      else paint()
    })
    ro.observe(box.current!)
    // A page never shown yet is told of no sizes (a background tab): asked for once.
    if (document.hidden) { const b = box.current!; size.current = { w: b.clientWidth, h: b.clientHeight }; paint() }
    return () => { waiting.delete(draw); jobs.delete(due.current); due.current = 0; ro.disconnect() }
  }, [])
  useLayoutEffect(() => paint(), [props.line, props.width, props.zoom, props.foot, props.head, props.side, props.bare])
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
