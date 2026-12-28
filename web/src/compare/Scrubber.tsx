// The comparison's time bar (WEB-206): the gap over the lap as a shape (as in the chart under it: above the line time is lost, below it won), the corners as
// ticks, and pins. The bar is a native range laid over a canvas, so fingers, keys and screen readers all have it. The playhead is
// one custom property, written by the player at each frame.
import type { RefObject } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { atFraction } from '../social/maths'
import type { Mark, Pin } from './ComparePlayer'
import { clamp } from './cssCompositor'
import { gapTold } from './gapTold'
import type { Peek } from './Thumbs'
import type { CompareClip, Span } from './types'

const FINE = 1000
interface Props {
  root: RefObject<HTMLDivElement>; input: RefObject<HTMLInputElement>
  span: Span; marks: readonly Mark[]; pins: readonly Pin[]
  /** Both laps' seconds at each sample of the reference; tb null: nothing to compare with. */
  ta: readonly number[]; tb: readonly number[] | null; level: number
  disabled: boolean; label: string; onAt: (f: number) => void; onPin: (p: Pin) => void
  /** A corner's name was pressed: the corner is meant, from before it until out of it, and not the place on the lap where the name stands (SRV-102). */
  onMark?: ((m: Mark) => void) | false
  /** Both laps' films, for the small pictures under the pointer (WEB-255); null: none are shown. `focus`: whose gap is told. */
  films?: readonly [CompareClip | null, CompareClip | null] | null
}
/** So near its middle a press is a pin's own, not the strip's under it. */
const PIN_PX = 9
/** So near a corner's name a press under the strip is the name's. */
const NAME_PX = 22
export function Scrubber(props: Props) {
  const { span: [from, to], ta, tb } = props, room = to - from || 1
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current!, paint = () => {
      const r = c.getBoundingClientRect(), k = devicePixelRatio || 1, w = Math.round(r.width * k), h = Math.round(r.height * k)
      if (!w || !h) return
      c.width = w
      c.height = h
      const g = c.getContext('2d')!, css = getComputedStyle(c), mid = h / 2, ink = (n: string) => css.getPropertyValue(n)
      if (!tb) { g.fillStyle = ink('--c-line'); return g.fillRect(0, mid - k, w, 2 * k) }
      // Of a stretch, what is won and lost since its start.
      const gapAt = (f: number) => atFraction(ta, f) - atFraction(tb, f), first = gapAt(from), d = Array.from({ length: w }, (_, i) => gapAt(from + (room * i) / Math.max(1, w - 1)) - first)
      // The line stands where nothing is gained or lost; the shape has the whole height, whichever side it is on.
      const least = Math.min(-0.05, ...d), most = Math.max(0.05, ...d), y0 = k + (most / (most - least)) * (h - 2 * k), colour = [ink('--c-gain'), ink('--c-line'), ink('--c-loss')]
      for (let i = 0; i < w; i++) {
        const v = d[i]!, y = (-v / (most - least)) * (h - 2 * k)
        g.fillStyle = colour[Math.abs(v) < props.level ? 1 : v < 0 ? 0 : 2]!
        g.globalAlpha = 0.42
        g.fillRect(i, Math.min(y0, y0 + y), 1, Math.abs(y))
        g.globalAlpha = 1
        g.fillRect(i, y0 + y - k, 1, 2 * k)   // its edge
      }
      g.fillStyle = ink('--c-line')
      g.fillRect(0, y0 - k / 2, w, k)
    }
    const watch = new ResizeObserver(paint)
    watch.observe(c)
    // The theme changed under it.
    const theme = new MutationObserver(paint)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
    return () => { watch.disconnect(); theme.disconnect() }
  }, [from, to, ta, tb, props.level])
  // The small pictures: there from the first time a mouse points at the bar, gone a while after it has left.
  const [Small, load] = useState<typeof import('./Thumbs') | null>(null), [near, setNear] = useState(false), peek = useRef<Peek | null>(null), away = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), { films } = props
  useEffect(() => () => clearTimeout(away.current), [])
  const hide = () => { const box = props.root.current?.querySelector<HTMLElement>('.cmp-thumbs'); if (box) box.dataset.on = '' }
  const hover = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || !films || !(films[0] || films[1])) return
    clearTimeout(away.current)
    // Pressed, the large pictures are where the pointer is, and need the decoder for themselves.
    if (e.buttons) return hide()
    if (!near) { setNear(true); if (!Small) import('./Thumbs').then(load, console.error) }
    const r = props.root.current!.getBoundingClientRect(), share = clamp((e.clientX - r.left) / r.width, 0, 1), f = from + share * room, on = props.marks.find((m) => f >= m.from && f <= m.to)
    // ta is whose gap it is, tb the other's.
    const g = tb && gapTold(ta, tb, f, 0, props.level)
    peek.current?.(f, share, [on?.name, g ? `${g.text} s` : null].filter(Boolean).join(' · '), g?.is ?? 'level')
  }
  const leave = () => {
    hide()
    clearTimeout(away.current)
    away.current = setTimeout(() => setNear(false), 8000)
  }
  /** Pressed among the names, and not dragged: the nearest. */
  const down = useRef(NaN), named = (e: MouseEvent) => {
    const r = props.root.current!.getBoundingClientRect(), strip = canvas.current!.getBoundingClientRect(), off = (m: Mark) => Math.abs(r.left + clamp((m.at - from) / room, 0, 1) * r.width - e.clientX)
    if (!props.onMark || e.clientY < strip.bottom || Math.abs(e.clientX - down.current) > NAME_PX / 4) return
    const m = props.marks.filter((q) => inside(q.at)).sort((p, q) => off(p) - off(q))[0]
    if (m && off(m) <= NAME_PX) props.onMark(m)
  }
  const x = (f: number) => `${clamp((f - from) / room, 0, 1) * 100}%`, inside = (f: number) => f >= from - 1e-6 && f <= to + 1e-6
  return (
    <div ref={props.root} class="cmp-scrub" onPointerMove={hover} onPointerLeave={leave}>
      {tb ? <span class="cmp-scrub-is" aria-hidden="true">{from <= 0 && to >= 1 ? 'Ahead or behind so far' : 'Won or lost from here on' /* it begins at nothing there: red under "You ahead on the lap so far" (SRV-104.33) */}</span> : null}{/* green over a corner that is lost, and nothing said why (SRV-104.30) */}
      {near && Small && films ? <Small.Thumbs key={`${films[0]?.url} ${films[1]?.url}`} a={films[0]} b={films[1]} api={peek} /> : null}
      <canvas ref={canvas} aria-hidden="true" />
      {props.marks.filter((m) => inside(m.at)).map((m) => <i key={m.name} class="cmp-tick" style={{ left: x(m.at) }} aria-hidden="true"><span>{m.name}</span></i>)}
      <i class="cmp-head-at" aria-hidden="true" />
      <input ref={props.input} type="range" class="soc-scrub" min={Math.round(from * FINE)} max={Math.round(to * FINE)} step="any" disabled={props.disabled} aria-label={props.label}
        onPointerDown={(e) => { down.current = e.clientX }} onClick={named} onInput={(e) => props.onAt(Number(e.currentTarget.value) / FINE)} />
      {props.pins.filter((p) => inside(p.at)).map((p) => (
        <button key={p.id} type="button" class="cmp-pin" data-kind={p.kind ?? 'comment'} style={{ left: x(p.at) }} aria-label={p.label} title={p.label} onClick={(e) => {
          // Pressed beside its point, or under it, it is the strip that was meant: a note a little before another could not be begun there (SRV-104).
          const own = e.currentTarget.getBoundingClientRect(), under = e.clientY - (own.top + own.height / 2) > PIN_PX, r = props.root.current!.getBoundingClientRect(), f = from + clamp((e.clientX - r.left) / r.width, 0, 1) * room
          if (e.detail && (under || Math.abs(f - p.at) / room * r.width > PIN_PX)) props.onAt(f); else props.onPin(p)
        }} />
      ))}
    </div>
  )
}
