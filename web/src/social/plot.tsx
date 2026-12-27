// The canvases of the social pages (WEB-98, WEB-135), out of ui.tsx (SRV-96): Home's first load brought them, and what draws on them, and drew nothing.
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks'
import type { CanvasSize } from '../app/canvas'
import { U, kmh } from '../app/format'
import { onTheme } from '../kit/theme'
import type { LapTrace } from './contracts'
import { type Marks, begin, drawMap } from './draw'

/** The size of every canvas of these pages comes from one observer (WEB-135): with the frame's own layout, all of them at once.
 *  Asked for one by one, each made the page be laid out again, for the one before it had just been given its pixels. */
const sizes = new Map<Element, { w: number; h: number; on: (s: CanvasSize) => void }>()
const sized = new ResizeObserver((all) => {
  for (const e of all) {
    const c = sizes.get(e.target), b = e.borderBoxSize[0]!
    if (c) c.on({ w: (c.w = Math.round(b.inlineSize)), h: (c.h = Math.round(b.blockSize)), dpr: devicePixelRatio || 1 })
  }
})
/** The window on another screen: the observer says nothing of that. */
const otherScreen = () => {
  const dpr = devicePixelRatio || 1
  matchMedia(`(resolution: ${dpr}dppx)`).addEventListener('change', () => { otherScreen(); for (const c of sizes.values()) c.on({ w: c.w, h: c.h, dpr: devicePixelRatio || 1 }) }, { once: true })
}
otherScreen()

/** Drawings of canvases that left the page, the latest last (WEB-135): a lap that comes back, by Back or by a scroll, is not
 *  drawn again. Up to so many pixels of them, 4 bytes each. */
const drawings: { of: object; as: string; from: HTMLCanvasElement }[] = []
const PIXELS = 8e6
function putBy(of: object, as: string, from: HTMLCanvasElement): void {
  from.remove()   // in its page, which has gone, it would hold all of that (WEB-148)
  drawings.push({ of, as, from })
  let n = 0
  for (let i = drawings.length; i--;) if ((n += drawings[i]!.from.width * drawings[i]!.from.height) > PIXELS) return void drawings.splice(0, i + 1)
}

/** While the page is scrolled on, a new lap's drawing waits (WEB-135): two canvases a frame, and none after a frame that came
 *  late, so a slow machine keeps up with the finger and draws what is there once it can. The canvas has its place meanwhile. */
const waiting = new Set<() => void>()
let scrolled = 0, on = 0, last = 0
addEventListener('scroll', () => { const t = performance.now(); on = t - scrolled < 120 ? on + 1 : 1; scrolled = t }, { passive: true, capture: true })
/** More than the one or two of a page put back at its place. */
const rolling = () => on > 2 && performance.now() - scrolled < 120
function serve(t: number): void {
  const late = !last || t - last > 25
  last = t
  if (!late || !rolling()) for (const paint of [...waiting].slice(0, 2)) { waiting.delete(paint); paint() }
  if (waiting.size) requestAnimationFrame(serve)
  else last = 0
}
/** The size of the last canvas of each class: most often the next one's too, so that giving it its pixels lays out nothing. */
const usual = new Map<string, CanvasSize>()

/** `of`: what alone the drawing shows, in this size and drawn `as` this (its class, if not said). */
export function Canvas(props: { draw: (ctx: CanvasRenderingContext2D, size: CanvasSize) => void; deps: unknown[]; class: string; label: string; of?: object; as?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const size = useRef<CanvasSize | null>(null)
  const now = useRef(props), drawn = useRef<unknown[] | null>(null)
  now.current = props
  const kept = () => { const c = ref.current!, { of, as = now.current.class } = now.current; return drawings.findIndex((d) => d.of === of && d.as === as && d.from.width === c.width && d.from.height === c.height) }
  const paint = () => {
    const c = ref.current, s = size.current, { deps, draw } = now.current
    if (!c || !s?.w || !s.h) return
    const i = kept()
    if (i < 0) draw(begin(c, s), s)
    else c.getContext('2d')!.drawImage(drawings.splice(i, 1)[0]!.from, 0, 0)
    drawn.current = deps
  }
  useEffect(() => onTheme(() => { if (!now.current.of) paint() }), [])
  useLayoutEffect(() => {
    const c = ref.current!
    const give = (s: CanvasSize) => {
      size.current = s
      drawn.current = null   // its size given, it is empty: until it is drawn again there is nothing of it to keep (WEB-144)
      c.width = Math.max(1, Math.round(s.w * s.dpr))
      c.height = Math.max(1, Math.round(s.h * s.dpr))
    }
    const { of, as = props.class } = props
    if (of && usual.has(as)) give(usual.get(as)!)
    sizes.set(c, { w: 0, h: 0, on: (s) => {
      const was = size.current, same = was && s.w === was.w && s.h === was.h && s.dpr === was.dpr
      if (same && (drawn.current || waiting.has(paint))) return
      if (!same) give(s)
      if (!of) return paint()
      usual.set(as, s)
      if (!rolling() || kept() >= 0) return paint()
      if (!waiting.size) requestAnimationFrame(serve)
      waiting.add(paint)
    } })
    sized.observe(c)
    return () => {
      sized.unobserve(c)
      sizes.delete(c)
      waiting.delete(paint)
      const { of, deps } = now.current
      if (of && drawn.current?.every((d, i) => d === deps[i])) putBy(of, as, c)
    }
  }, [])
  // The first drawing is the observer's, before the canvas is ever shown.
  useEffect(() => { if (drawn.current && drawn.current !== props.deps) paint() }, props.deps)
  return <canvas ref={ref} class={props.class} role="img" aria-label={props.label} />
}

export const LapMap = (props: { trace: LapTrace; class: string; at?: number | null; width?: number; marks?: Marks }) => (
  <Canvas class={props.class} as={`${props.class}${props.width}`} deps={[props.trace, props.at, props.marks]} of={props.marks || props.at != null ? undefined : props.trace} draw={(c, s) => drawMap(c, s, props.trace, props.width, props.at, props.marks)}
    label={`The lap's line, coloured by speed from ${kmh(props.trace.minSpeed)} to ${kmh(props.trace.maxSpeed)} ${U.speed}`} />
)
