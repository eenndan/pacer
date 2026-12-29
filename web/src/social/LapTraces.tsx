// A lap's telemetry on its page (WEB-215): speed, brake, g and, beside another lap, Δ over one axis; the line on the map; the g circle. All
// on the page's one cursor, drawn by the comparison's own painters, so a lap looks here as it does in the studio.

import { scrubs } from '../kit/scrub'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { type ChartLayout, type ChartModel, WHOLE, chartHands, chartHeight, drawCharts, drawCursor, snapped, spoken, xOf } from '../compare/chartDraw'
import { outsOn } from '../compare/spread'
import { type MapAt, type MapMode, across, drawDots, drawQuickMap, glide, partAt, viewOf } from '../compare/mapDraw'
import type { Channel, CompareAnswer, Span } from '../compare/types'
import { BOLD, FONT, type Ink, faint, figures, useCanvas } from '../compare/useCanvas'
import { Chip, Segmented } from '../kit/controls'
import { Heat } from '../kit/Heat'
import { type Cursor, onSeen } from './lapCursor'
import './lapTraces.css'
import { atFraction, fractionAt } from './maths'

export interface TracesProps {
  answer: CompareAnswer
  /** What the page's lap is called, and the one beside it. */
  names: readonly [string, string?]
  cursor: Cursor; onAt: (f: number) => void; playing: () => boolean; onToggle: () => void
  window: Span; onWindow: (w: Span) => void
  /** Comments, 0..1. */
  pins: readonly number[]; /** Everything open from the start. */ deep?: boolean
  /** In a computer's window (lapDesk.css) the curves alone, as tall as there is room, behind what the page has for that row: the map stands beside the film, the g circle further down. */ desk?: ComponentChildren
}
const NAMES: Partial<Record<Channel, string>> = { delta: 'Δ', pedals: 'Brake', across: 'Across g', along: 'Along g' }
/** Held across too: 500 px of chart in a window of 390 was never seen whole. */
const PHONE = matchMedia('(max-width: 767px), (max-height: 499px)')

export function LapTraces(props: TracesProps) {
  const { answer, names, cursor, pins } = props, a = answer.laps[0]!.lap, b = answer.laps[1]?.lap ?? null, two = !!b
  const [on, setOn] = useState<readonly Channel[]>(props.deep ? ['delta', 'pedals', 'across', 'along'] : ['delta', 'pedals'])
  const [phone, setPhone] = useState(PHONE.matches)
  useEffect(() => { const f = () => setPhone(PHONE.matches); PHONE.addEventListener('change', f); return () => PHONE.removeEventListener('change', f) }, [])
  const can: Channel[] = [...(two && !props.desk ? ['delta' as const] : []), 'pedals', ...(a.g ? ['across' as const, 'along' as const] : [])]
  const channels = (['delta', 'speed', 'across', 'along', 'pedals'] as const).filter((c) => c === 'speed' || (can.includes(c) && on.includes(c)))
  const model = useMemo((): ChartModel => ({
    laps: answer.laps.map((l, i) => ({ lap: l.lap, slot: i, name: names[i] ?? '', spans: answer.spans[i] })), focus: two && !props.desk ? 1 : 0 /* the gap is told of the other lap: beside a list of what this one loses it said the opposite, so there the two lines stand alone */, window: props.window, channels,
    corners: answer.corners, lit: null, ...(props.desk ? { quiet: true } : {}),
  }), [answer, names[0], names[1], props.window, channels.join()])

  const box = useRef<HTMLDivElement>(null), layout = useRef<ChartLayout | null>(null), hover = useRef<number | null>(null)
  const now = useRef({ ...props, model })
  now.current = { ...props, model }
  const chart = useCanvas((c, s, ink) => {
    layout.current = drawCharts(c, s, ink, model)
    const l = layout.current
    for (const p of pins) { const x = xOf(l, p); if (x >= l.x0 && x <= l.x1) pin(c, ink, x, l.top + 1) }
  }, (c, _s, ink) => { if (layout.current) drawCursor(c, ink, model, layout.current, cursor.at, hover.current) }, [model, pins])
  useEffect(() => {
    const said = () => box.current?.setAttribute('aria-valuetext', spoken(now.current.model, cursor.at))
    said()
    return onSeen(cursor, box.current!, () => { chart.over(); box.current?.setAttribute('aria-valuenow', String(Math.round(cursor.at * a.lengthM))); if (!now.current.playing()) said() }, box.current)
  }, [cursor, a])
  useEffect(() => chartHands(box.current!, {
    layout: () => layout.current, window: () => now.current.window,
    cursor: (f, how) => { if (how === 'hover' && now.current.playing()) { hover.current = f; chart.over() } else { hover.current = null; now.current.onAt(f) } },
    leave: () => { hover.current = null; chart.over() }, zoom: (w) => now.current.onWindow(w),
    snap: (f) => (layout.current ? snapped(now.current.model, layout.current, f) : f),
  }), [])
  const key = (e: KeyboardEvent) => {
    if (e.key === ' ') { e.preventDefault(); return props.onToggle() }
    const step = (e.shiftKey ? 10 : 1) / 200, f = { ArrowLeft: cursor.at - step, ArrowRight: cursor.at + step, Home: 0, End: 1 }[e.key]
    if (f === undefined) return
    e.preventDefault()
    props.onAt(Math.min(1, Math.max(0, f)))
  }
  const zoomed = props.window[1] - props.window[0] < 0.999
  return (
    <div class="lt">
      <div class="lt-chart">
        <div class="k-chips lt-chips">
          {props.desk}
          {can.map((c) => <Chip key={c} on={on.includes(c)} onClick={() => setOn(on.includes(c) ? on.filter((x) => x !== c) : [...on, c])}>{NAMES[c]}</Chip>)}
          {zoomed ? <Chip icon="arrows-out" onClick={() => props.onWindow(WHOLE)}>Whole lap</Chip> : null}
        </div>
        <div ref={box} class="lt-plot" role="slider" tabIndex={0} aria-label="Position on the lap" aria-valuemin={0} aria-valuemax={Math.round(a.lengthM)} aria-valuenow={0} onKeyDown={key}
          style={props.desk ? undefined : { height: `${Math.max(phone ? 0 : 500, chartHeight(channels, answer.laps.length, phone))}px` }}><canvas ref={chart.still} /><canvas ref={chart.moving} /></div>
      </div>
      {props.desk ? null : <><LapMap {...props} />{a.g ? <GCircle answer={answer} cursor={cursor} /> : null}</>}
    </div>
  )
}
/** A comment's place: a drop over the plot. */
function pin(c: CanvasRenderingContext2D, ink: Ink, x: number, y: number): void {
  c.beginPath(); c.arc(x, y, 5, 0, 2 * Math.PI)
  c.fillStyle = '#ff5a1f'; c.fill()
  c.lineWidth = 2; c.strokeStyle = ink.bg; c.stroke()
}

export function LapMap(props: TracesProps) {
  const { answer, cursor, pins } = props, a = answer.laps[0]!.lap, b = answer.laps[1]?.lap ?? null, two = b && !props.desk /* who is quicker says the other's gap, as the curve did (SRV-103) */, [mode, setMode] = useState<MapMode>('speed'), shown: MapMode = two ? mode : 'speed'
  const view = useRef<MapAt | null>(null), was = useRef('')
  const model = useMemo(() => ({ laps: answer.laps.map((l, slot) => ({ lap: l.lap, slot })), focus: shown === 'speed' ? 0 : 1, parts: answer.parts, outs: b && shown !== 'speed' ? outsOn(answer, 1) : [], mode: shown, window: props.window }), [answer, shown, props.window])
  const layers = useCanvas((c, s, ink) => {
    const key = `${s.w} ${s.h}`
    if (was.current !== key || !view.current) { was.current = key; view.current = viewOf(s, a, props.window) }
    drawQuickMap(c, s, ink, model, view.current)
    for (const f of pins) { const [x, y, nx, ny] = across(s, view.current, a, f); pin(c, ink, x + nx * 10, y + ny * 10) }
  }, (c, s, ink) => {
    if (!view.current) return
    const f = cursor.at, dots = [{ x: atFraction(a.x, f), y: atFraction(a.y, f), slot: 0 }]
    // The other lap where it was at the same moment, on this lap's line: two GPS lines lie metres apart.
    if (b) { const g = fractionAt(b.t, atFraction(a.t, f)); dots.unshift({ x: atFraction(a.x, g), y: atFraction(a.y, g), slot: 1 }) }
    drawDots(c, s, ink, view.current, dots, b ? 10 : 8)
  }, [model, pins])
  useEffect(() => onSeen(cursor, layers.moving.current!, layers.over), [cursor])
  useEffect(() => {
    const s = layers.size()
    if (!view.current || !s.w) return
    return glide(view.current, viewOf(s, a, props.window), (v) => { view.current = v; layers.redraw() })
  }, [props.window[0], props.window[1], a])
  const scrub = (e: PointerEvent, reach: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), hit = view.current && partAt(layers.size(), view.current, a, answer.parts, e.clientX - r.left, e.clientY - r.top, reach)
    if (hit) props.onAt(hit.at)
  }
  const hand = scrubs((e) => scrub(e, e.type === 'pointermove' ? 1e4 : 60))
  return (
    <div class="lt-map">
      {two ? <Segmented label="Colours of the map" options={[{ value: 'speed', label: 'Speed' }, { value: 'quicker', label: 'Who is quicker' }] as const} value={shown as 'speed' | 'quicker'} onChange={setMode} /> : null}
      <div class="lt-map-in" role="img" aria-label={shown === 'speed' ? 'The line, coloured by speed' : 'The line, coloured by who is quicker in each part'}
        {...hand} onPointerMove={(e) => { if (e.pointerType === 'mouse' && !e.currentTarget.hasPointerCapture(e.pointerId)) { if (!props.playing()) scrub(e, 26) } else hand.onPointerMove(e) }}>
        <canvas ref={layers.still} /><canvas ref={layers.moving} />
      </div>
      {shown === 'speed' ? <Heat /> : <p class="k-meta lt-key"><i /><span>{props.names[0]} quicker</span><i class="b" /><span>{props.names[1]} quicker</span><i class="n" /><span>too close for GPS to tell</span></p>}
    </div>
  )
}

const G_MAX = 2, TAIL = 24
/** Sideways and lengthways at once: braking up, as in the analysis. */
export function GCircle(props: { answer: CompareAnswer; cursor: Cursor }) {
  const { answer, cursor } = props, a = answer.laps[0]!.lap, b = answer.laps[1]?.lap ?? null
  const at = (s: { w: number; h: number }) => { const r = Math.min(s.w, s.h) / 2 - 18; return { cx: s.w / 2, cy: s.h / 2, k: r / top.current } }
  const top = useRef(G_MAX)
  top.current = useMemo(() => Math.max(1, Math.ceil(2 * Math.max(...a.g!.across.map(Math.abs), ...a.g!.along.map(Math.abs))) / 2), [a])
  const { still, moving, over } = useCanvas((c, s, ink) => {
    const { cx, cy, k } = at(s)
    c.lineWidth = 1
    for (let r = 0.5; r <= top.current + 1e-6; r += 0.5) { c.strokeStyle = r % 1 ? ink.hair : ink.hair2; c.beginPath(); c.arc(cx, cy, r * k, 0, 2 * Math.PI); c.stroke() }
    c.strokeStyle = ink.hair
    c.beginPath(); c.moveTo(cx - top.current * k, cy); c.lineTo(cx + top.current * k, cy); c.moveTo(cx, cy - top.current * k); c.lineTo(cx, cy + top.current * k); c.stroke()
    c.fillStyle = ink.speed[1]!
    faint(c, 0.4, () => { for (let i = 0; i < a.g!.across.length; i += 2) { c.beginPath(); c.arc(cx + a.g!.across[i]! * k, cy + a.g!.along[i]! * k, 1.3, 0, 2 * Math.PI); c.fill() } })
    c.font = FONT; c.fillStyle = ink.fg3; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText('Braking', cx, 8); c.fillText('Driving', cx, s.h - 7)
  }, (c, s, ink) => {
    const { cx, cy, k } = at(s), f = cursor.at
    for (const [l, slot] of [[b, 1], [a, 0]] as const) {
      const g = l?.g
      if (!g) continue
      const p = (q: number): [number, number] => [cx + atFraction(g.across, q) * k, cy + atFraction(g.along, q) * k]
      c.strokeStyle = c.fillStyle = ink.slots[slot]!
      c.lineWidth = 2.5
      for (let i = TAIL; i > 0; i--) { const q = f - i * 0.0016; if (q >= 0) faint(c, 0.7 * (1 - i / TAIL), () => { c.beginPath(); c.moveTo(...p(q)); c.lineTo(...p(q + 0.0016)); c.stroke() }) }
      c.beginPath(); c.arc(...p(f), 5.5, 0, 2 * Math.PI); c.fill()
      c.strokeStyle = ink.bg; c.lineWidth = 2; c.stroke()
    }
    const g = Math.hypot(atFraction(a.g!.across, f), atFraction(a.g!.along, f))
    c.font = BOLD.replace('11px', '20px'); c.fillStyle = ink.fg; c.textBaseline = 'middle'
    figures(c, `${g.toFixed(2)} g`, s.w - 4, 14, 'right')
  }, [a, b])
  useEffect(() => onSeen(cursor, moving.current!, over), [cursor])
  return <div class="lt-g" role="img" aria-label={`The g circle: sideways and lengthways, to ${top.current.toFixed(1)} g`}><canvas ref={still} /><canvas ref={moving} /></div>
}
