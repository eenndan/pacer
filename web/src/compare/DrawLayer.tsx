// Drawing on the paused pictures (WEB-206): a sheet of glass over each of the two, and the tools. A chunk of its own, loaded with
// the first press on the pencil or the first drawing there is to show. Shapes and the painter: drawing.ts.
import { ofName } from './names'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Ico } from './ComparePlayerIcons'
import { type Ink, type Pt, type Shape, type Tool, full } from './drawing'
import { describe, paintShapes, shapeOf } from './ink'
import './DrawLayer.css'

export interface Pen { tool: Tool; ink: Ink }

/** One picture's glass. `box`: the picture inside its pane, fractions. With a `pen` it takes the pointer; without, it only shows. */
export function Glass(props: { shapes: readonly Shape[]; pen: Pen | null; box: { x: number; y: number; w: number; h: number }; name: string; /** The pen touches. */ onDown?: () => void; onShape?: (s: Shape) => void }) {
  const { shapes, pen, box } = props
  const el = useRef<HTMLCanvasElement>(null), live = useRef<Pt[] | null>(null), /** Where a shape begins, pressed and not dragged: the next press is its end (SRV-105). */ first = useRef<Pt | null>(null)
  const [at, write] = useState<Pt | null>(null)
  const paint = () => {
    const c = el.current
    if (!c) return
    const k = Math.min(3, (devicePixelRatio || 1) * (c.getBoundingClientRect().width / (c.offsetWidth || 1) || 1)), w = Math.round(c.offsetWidth * k), h = Math.round(c.offsetHeight * k)
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    const g = c.getContext('2d')!, css = getComputedStyle(c), ink = { a: css.getPropertyValue('--c-me'), b: css.getPropertyValue('--c-rival'), white: '#fff' }
    g.clearRect(0, 0, w, h)
    paintShapes(g, shapes, w, h, ink)
    if (first.current && pen) paintShapes(g, [{ k: 'circle', at: first.current, rx: 0.012, ry: 0.012 * w / h, c: pen.ink }], w, h, ink)
    if (!live.current || !pen || pen.tool === 'text') return
    const s = pen.tool === 'pen' ? { k: 'pen' as const, p: live.current, c: pen.ink, w: 0.009 } : shapeOf(pen.tool, live.current, pen.ink)
    if (s && (s.k !== 'pen' || s.p.length > 1)) paintShapes(g, [s], w, h, ink)
  }
  const draw = useRef(paint)
  draw.current = paint
  useEffect(() => { first.current = null }, [pen?.tool])
  useEffect(paint, [shapes, pen])
  useEffect(() => {
    const watch = new ResizeObserver(() => draw.current())
    watch.observe(el.current!)
    return () => watch.disconnect()
  }, [])
  const place = (e: PointerEvent): Pt => {
    const r = el.current!.getBoundingClientRect(), in1 = (v: number) => Math.min(1, Math.max(0, v))
    return [in1((e.clientX - r.left) / r.width), in1((e.clientY - r.top) / r.height)]
  }
  const down = (e: PointerEvent) => {
    if (!pen || e.button || full(shapes)) return
    e.stopPropagation()
    e.preventDefault()
    props.onDown?.()
    if (pen.tool === 'text') return write(place(e))
    el.current!.setPointerCapture(e.pointerId)
    live.current = [place(e)]
  }
  const move = (e: PointerEvent) => {
    if (!live.current) return
    const all = e.getCoalescedEvents?.() ?? []
    for (const x of all.length ? all : [e]) live.current.push(place(x))
    paint()
  }
  const up = () => {
    if (!live.current || !pen || pen.tool === 'text') return
    const to = live.current[0]!, end = live.current[live.current.length - 1]!, r = el.current!.getBoundingClientRect(), far = pen.tool === 'pen' || Math.hypot((end[0] - to[0]) * r.width, (end[1] - to[1]) * r.height) > 10 /* px: no thumb stands still */, dragged = far ? shapeOf(pen.tool, live.current, pen.ink) : null, s = dragged ?? (first.current && pen.tool !== 'pen' ? shapeOf(pen.tool, [first.current, to], pen.ink) : null)
    live.current = null
    first.current = s || pen.tool === 'pen' ? null : to
    if (s) props.onShape?.(s)
    else paint()
  }
  const say = (s: string) => {
    if (at && pen && s.trim()) props.onShape?.({ k: 'text', at: [Math.round(at[0] * 1e4) / 1e4, Math.round(at[1] * 1e4) / 1e4], s: s.trim().slice(0, 140), c: pen.ink })
    write(null)
  }
  const pc = (v: number) => `${v * 100}%`
  return (
    <div class="cmp-glass" data-on={pen ? '1' : ''} style={{ left: pc(box.x), top: pc(box.y), width: pc(box.w), height: pc(box.h) }}>
      <canvas ref={el} role="img" aria-label={`On ${ofName(props.name, 'picture').replace(/^Your\b/, 'your')}: ${describe(shapes)}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { live.current = null; paint() }} />
      {at ? <input class="cmp-glass-text" style={{ left: pc(at[0]), top: pc(at[1]) }} maxLength={140} aria-label="Text on the picture" placeholder="Text" ref={(e) => { if (e && document.activeElement !== e) requestAnimationFrame(() => e.focus()) }}
        onPointerDown={(e) => e.stopPropagation()} onBlur={(e) => say(e.currentTarget.value)}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = ''; e.currentTarget.blur() } }} /> : null}
    </div>
  )
}

const TOOLS = [['pen', 'Pen'], ['arrow', 'Arrow'], ['line', 'Line'], ['circle', 'Circle'], ['text', 'Text']] as const
/** `names`: whose colours the first two are; without, they are colours. `quiet`: what is said is typed elsewhere (a comment, WEB-238). */
export function DrawTools(props: { pen: Pen; onPen: (p: Pen) => void; names?: readonly [string, string]; quiet?: boolean; /** In a talk (WEB-334): the button that lets the lap go on, where Cancel is. What is drawn is in the talk already. */ play?: ComponentChildren; count: number; onUndo: () => void; onClear: () => void; onCancel: () => void; onSave: (text: string) => void }) {
  const { pen, count } = props, [text, say] = useState('')
  const back = (
    <>
      <button type="button" class="cmp-b" aria-label="Undo" title="Undo" disabled={!count} onClick={props.onUndo}><Ico is="undo" /></button>
      <button type="button" class="cmp-b" aria-label="Clear" title="Clear" disabled={!count} onClick={props.onClear}><Ico is="bin" /></button>
    </>
  )
  return (
    <form class="cmp-draw" onSubmit={(e) => { e.preventDefault(); if (count || text.trim() || props.play) props.onSave(text.trim()) }}>
      <div class="cmp-row">
        <div class="cmp-seg" role="group" aria-label="Tool">
          {TOOLS.map(([k, name]) => <button key={k} type="button" aria-pressed={pen.tool === k} aria-label={name} title={name} onClick={() => props.onPen({ ...pen, tool: k })}><Ico is={k} /></button>)}
        </div>
        <div class="cmp-inks" role="group" aria-label="Colour">
          {([['a', props.names ? `${props.names[0]}'s colour` : 'Orange'], ['b', props.names ? `${props.names[1]}'s colour` : 'Blue'], ['white', 'White']] as const).map(([c, name]) => <button key={c} type="button" data-ink={c} aria-pressed={pen.ink === c} aria-label={name} title={name} onClick={() => props.onPen({ ...pen, ink: c })}><i /></button>)}
        </div>
        {props.quiet ? null : back}
      </div>
      <div class="cmp-row">
        {props.quiet ? <>{back}<span class="cmp-gap" /></> : <input class="cmp-say" value={text} maxLength={500} placeholder="Say what you see" aria-label="Say what you see" onInput={(e) => say(e.currentTarget.value)} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation() }} />}
        {props.play ?? <button type="button" class="cmp-t" onClick={props.onCancel}>Cancel</button>}
        <button type="submit" class="cmp-t go" disabled={!count && !text.trim() && !props.play}>{props.quiet ? 'Done' : 'Save'}</button>
      </div>
    </form>
  )
}
