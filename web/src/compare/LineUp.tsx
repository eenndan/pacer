// "Line up pictures" (WEB-255): the panel that takes the place of the player's controls while B's picture is laid on A's. A chunk of its own.
// The hand on the picture (drag, pinch, wheel, the two points) is ComparePlayer.tsx's; every one of them has a button here and a key there.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { Ico, type Sign } from './ComparePlayerIcons'
import type { Pt } from './drawing'
import { isPlain } from './pictureAlign'
import type { Align } from './types'
import './LineUp.css'

/** One press: a part of the picture's width or height, of its size, and degrees. */
export const NUDGE = { move: 0.002, size: 0.005, turn: 0.2 } as const
export type Nudge = { x?: number; y?: number; size?: number; turn?: number }
export interface Points { a: Pt[]; b: Pt[]; /** Why the last two were of no use. */ no?: boolean }

/** Pressed once it moves by one; held, it goes on. */
function Step(props: { is: Sign; label: string; on: (fast: boolean) => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), ran = useRef(false), act = useRef(props.on)
  act.current = props.on
  const stop = () => clearTimeout(timer.current)
  useEffect(() => stop, [])
  const again = (ms: number) => { timer.current = setTimeout(() => { ran.current = true; act.current(false); again(45) }, ms) }
  return (
    <button type="button" class="cmp-b" aria-label={props.label} title={props.label} onPointerDown={(e) => { if (e.button) return; ran.current = false; again(320) }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()} onClick={(e) => { stop(); if (!ran.current) props.on(e.shiftKey); ran.current = false }}><Ico is={props.is} /></button>
  )
}

export function LineUp(props: {
  names: readonly [string, string]; align: Align; how: 'ghost' | 'diff'; points: Points | null
  onHow: (h: 'ghost' | 'diff') => void; onNudge: (n: Nudge) => void; onPoints: (p: Points | null) => void; onReset: () => void; onCancel: () => void; onDone: () => void
}) {
  const { names, align: l, how, points: p } = props
  const pad = (label: string, all: ComponentChildren) => <div class="cmp-pad" role="group" aria-label={label}><span>{label}</span>{all}</div>
  if (p) {
    const n = p.a.length + p.b.length, who = names[p.a.length < 2 ? 0 : 1]
    return (
      <div class="cmp-line-up">
        <p role="status"><b>{n + 1} of 4</b> {p.no ? 'Those points do not fit. ' : ''}{n === 0 ? `Tap a fixed point on ${who}'s kart` : n === 1 ? 'Tap a second one, far from the first' : n === 2 ? `The first point again, on ${who}'s kart` : 'The second point again'}</p>
        <div class="cmp-row"><button type="button" class="cmp-t" disabled={!n} onClick={() => props.onPoints(p.b.length ? { a: p.a, b: p.b.slice(0, -1) } : { a: p.a.slice(0, -1), b: [] })}><Ico is="undo" />Back</button><span class="cmp-gap" />
          <button type="button" class="cmp-t" onClick={() => props.onPoints(null)}>By hand</button></div>
      </div>
    )
  }
  return (
    <div class="cmp-line-up">
      <div class="cmp-row wrap">
        <div class="cmp-seg" role="group" aria-label="Shown as">{([['diff', 'Difference'], ['ghost', 'Ghost']] as const).map(([v, name]) => <button key={v} type="button" aria-pressed={v === how} onClick={() => props.onHow(v)}>{name}</button>)}</div>
        <button type="button" class="cmp-t" title="Key P" onClick={() => props.onPoints({ a: [], b: [] })}><Ico is="points" />Two points</button>
        <div class="cmp-row cmp-end">
        <button type="button" class="cmp-t" disabled={isPlain(l)} onClick={props.onReset}>Reset</button>
        <button type="button" class="cmp-t" onClick={props.onCancel}>Cancel</button>
        <button type="button" class="cmp-t go" onClick={props.onDone}>Done</button>
        </div>
      </div>
      <div class="cmp-row wrap">
        {pad('Move', <><Step is="left" label="Move left" on={(f) => props.onNudge({ x: f ? -5 : -1 })} /><Step is="up" label="Move up" on={(f) => props.onNudge({ y: f ? -5 : -1 })} /><Step is="down" label="Move down" on={(f) => props.onNudge({ y: f ? 5 : 1 })} /><Step is="right" label="Move right" on={(f) => props.onNudge({ x: f ? 5 : 1 })} /></>)}
        {pad('Size', <><Step is="minus" label="Smaller" on={(f) => props.onNudge({ size: f ? -5 : -1 })} /><b>{(l.scale * 100).toFixed(1)}%</b><Step is="plus" label="Larger" on={(f) => props.onNudge({ size: f ? 5 : 1 })} /></>)}
        {pad('Turn', <><Step is="ccw" label="Turn left" on={(f) => props.onNudge({ turn: f ? -5 : -1 })} /><b>{l.rot.toFixed(1).replace('-', '−').replace(/^−0\.0$/, '0.0')}°</b><Step is="cw" label="Turn right" on={(f) => props.onNudge({ turn: f ? 5 : 1 })} /></>)}
      </div>
    </div>
  )
}

/** The points put on a picture so far, in it: they go with its zoom and keep their size. */
export const Dots = (props: { at: readonly Pt[] }) => <>{props.at.map(([x, y], i) => <i key={i} class="cmp-dot" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} aria-hidden="true"><b>{i + 1}</b></i>)}</>
