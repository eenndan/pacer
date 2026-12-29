// The track of a comparison with its notes (WEB-222): who is quicker where, both karts, and what the author drew on it.
import { useContext, useEffect, useMemo, useRef } from 'preact/hooks'
import type { MutableRef } from 'preact/hooks'
import { TEXT } from '../kit/textSize'
import type { AnalysisNote, NoteMark } from '../community/types'
import { across, drawDots, drawQuickMap, glide, toPx, viewOf, type MapAt } from '../compare/mapDraw'
import { outsOn } from '../compare/spread'
import type { CompareAnswer, Span } from '../compare/types'
import { BOLD, useCanvas, type Ink } from '../compare/useCanvas'
import type { CanvasSize } from '../app/canvas'
import { atFraction } from '../social/maths'
import { LAP, REF, spanOf, letterOf } from './model'
import { Seat } from './seat'

const RING_M = 8, AROUND_M = 45
export type MarkTool = NoteMark['shape']

function paintMark(ctx: CanvasRenderingContext2D, size: CanvasSize, ink: Ink, v: MapAt, m: NoteMark, strong: boolean): void {
  const [x, y] = toPx(size, v, m.x, m.y), to = m.x2 !== undefined && m.y2 !== undefined ? toPx(size, v, m.x2, m.y2) : null, path = new Path2D()
  if (m.shape === 'ring') path.arc(x, y, Math.max(8, to ? Math.hypot(to[0] - x, to[1] - y) : RING_M * v.k), 0, 2 * Math.PI)
  else if (to) {
    const dir = Math.atan2(to[1] - y, to[0] - x), s = 13
    path.moveTo(x, y); path.lineTo(...to)
    for (const by of [0.5, -0.5]) { path.moveTo(...to); path.lineTo(to[0] - s * Math.cos(dir + by), to[1] - s * Math.sin(dir + by)) }
  }
  ctx.globalAlpha = strong ? 1 : 0.45
  for (const [c, w] of [[ink.bg, 8], [ink.fg, 3.5]] as const) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(path) }
  ctx.globalAlpha = 1
}

export function StoryMap(props: {
  cmp: CompareAnswer; notes: readonly AnalysisNote[]
  /** The note shown now, an index; the map goes to it. */
  on?: number | null
  /** Zooms to the note. */
  close?: boolean
  /** Gets the way to move both karts: paints, renders nothing. */
  move?: MutableRef<((f: number) => void) | null>
  onPick?: (i: number) => void
  /** With a tool the pointer draws, and `onMark` gets it. */
  tool?: MarkTool | null; onMark?: (m: NoteMark) => void
  label: string
}) {
  const { cmp, notes, tool } = props, seat = useContext(Seat), on = props.on ?? null, ref = cmp.laps[REF]!.lap, lap = cmp.laps[LAP]!.lap
  const s = useRef({ view: null as MapAt | null, w: 0, h: 0, at: 0, live: null as NoteMark | null, first: null as NoteMark | null, stop: () => {} }).current
  const note = on === null ? undefined : notes[on]
  const window: Span = useMemo(() => {
    if (!note || props.close === false) return [0, 1]
    const [a, b] = spanOf(cmp, note), pad = AROUND_M / ref.lengthM
    return [Math.max(0, a - pad), Math.min(1, b + pad)]
  }, [cmp, note?.atM, note?.toM, props.close])
  const outs = useMemo(() => outsOn(cmp, LAP, REF), [cmp])
  const layers = useCanvas((ctx, size, ink) => {
    if (!s.view || s.w !== size.w || s.h !== size.h) { s.stop(); s.view = viewOf(size, ref, window); s.w = size.w; s.h = size.h }
    const v = s.view
    drawQuickMap(ctx, size, ink, { laps: [{ lap: ref, slot: 0 }, { lap, slot: seat }], focus: LAP, parts: cmp.parts, outs, mode: 'quicker' }, v)
    notes.forEach((n, i) => {
      if (n.mark) paintMark(ctx, size, ink, v, n.mark, on === null || i === on)
      const [a, b] = spanOf(cmp, n), [x, y] = across(size, v, ref, (a + b) / 2), r = (i === on ? 13 : 10) * TEXT
      ctx.fillStyle = ink.bg; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 7); ctx.fill()
      ctx.fillStyle = i === on ? ink.fg : ink.sf3; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill()
      ctx.fillStyle = i === on ? ink.bg : ink.fg; ctx.font = BOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(letterOf(i), x, y + 0.5)
    })
  }, (ctx, size, ink) => {
    if (!s.view) return
    if (s.live) paintMark(ctx, size, ink, s.view, s.live, true)
    else if (s.first && tool) paintMark(ctx, size, ink, s.view, { ...s.first, shape: 'ring' }, true)
    drawDots(ctx, size, ink, s.view, [ref, lap].map((l, slot) => ({ x: atFraction(l.x, s.at), y: atFraction(l.y, s.at), slot: slot && seat })), 9)
  }, [cmp, notes, on])
  useEffect(() => {
    if (props.move) props.move.current = (f) => { s.at = f; layers.over() }
    return () => { if (props.move) props.move.current = null }
  }, [layers])
  useEffect(() => {
    const size = layers.size()
    if (!s.view || !size.w) return
    s.stop()
    s.stop = glide(s.view, viewOf(size, ref, window), (v) => { s.view = v; layers.redraw() })
    return () => s.stop()
  }, [window])

  useEffect(() => { s.first = null; layers.over() }, [tool, notes, on])
  const spot = (e: PointerEvent): [px: number, py: number] => { const r = layers.moving.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const metres = ([px, py]: [number, number]): [number, number] => { const { w, h } = layers.size(), v = s.view!, r = (n: number) => Math.round(n * 10) / 10; return [r((px - w / 2) / v.k + v.cx), r(v.cy - (py - h / 2) / v.k)] }
  const down = (e: PointerEvent) => {
    if (e.button || !s.view) return
    if (tool) {
      const [x, y] = metres(spot(e))
      s.live = { shape: tool, x, y }
      layers.moving.current!.setPointerCapture(e.pointerId)
      return layers.over()
    }
    const [px, py] = spot(e), size = layers.size()
    let best = 24, hit = -1
    notes.forEach((n, i) => { const [a, b] = spanOf(cmp, n), [x, y] = across(size, s.view!, ref, (a + b) / 2), d = Math.hypot(x - px, y - py); if (d < best) { best = d; hit = i } })
    if (hit >= 0) props.onPick?.(hit)
  }
  const drag = (e: PointerEvent) => { if (s.live) { const [x2, y2] = metres(spot(e)); s.live = { ...s.live, x2, y2 }; layers.over() } }
  const up = () => {
    const m = s.live
    s.live = null
    if (!m) return
    layers.over()
    // A tap is a ring of its usual size; of an arrow it is where it begins, and the next where it points (SRV-105).
    const far = m.x2 === undefined ? 0 : Math.hypot(m.x2 - m.x, m.y2! - m.y) * s.view!.k
    const was = s.first
    s.first = null
    if (far > 10) props.onMark?.(m)
    else if (m.shape === 'ring') props.onMark?.({ shape: 'ring', x: m.x, y: m.y })
    else if (was) props.onMark?.({ ...was, x2: m.x, y2: m.y })
    else { s.first = m; layers.over() }
  }
  return (
    <div class={`an-map ${tool ? 'drawing' : ''}`}>
      <canvas ref={layers.still} role="img" aria-label={props.label} />
      <canvas ref={layers.moving} aria-hidden="true" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { s.live = null; layers.over() }} />
    </div>
  )
}
