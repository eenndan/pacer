// Where no lap has a film: both karts driven on the track, large, with a camera that goes along (WEB-290). It paints at every frame and renders for
// nothing that moves; the painter is driveDraw.ts, and a clip is painted by it too.
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useMemo, useRef } from 'preact/hooks'
import { TEXT } from '../kit/textSize'
import type { LapTrace } from '../social/contracts'
import type { Corner } from '../social/learn'
import type { Ticker } from '../social/watchHud'
import { type Drive, type Seen, paintDrive, seenAt } from './driveDraw'
import { type DriveAsk, type DriveShows, driveOf } from './drive'
import { partAt } from './mapDraw'
import type { CornerCard, Part, Span } from './types'
import { still, useCanvas } from './useCanvas'
import './DriveMap.css'

const COME_MS = 750
export type Join = (move: (f: number, at?: readonly number[] | null) => void) => () => void
export function DriveMap(props: {
  laps: readonly LapTrace[]; slots?: readonly number[]; parts?: readonly Part[]; runs?: DriveAsk['runs']; outs?: DriveAsk['outs']; corners?: readonly CornerCard[]; focus?: number; shows?: DriveShows
  /** Gets the way to move the karts, and answers with how to leave. */ join: Join
  /** The camera goes along; else the whole lap stays. */ follow?: boolean
  /** The camera is with the karts, wherever they stand: something is drawn on what it shows. */ hold?: { current: (on: boolean) => void }
  /** Of the height, kept free of the whole lap: what lies over it. */ head?: number; foot?: number
  lit?: Span | null; mark?: number | null
  /** So many times nearer (driveDraw.ts). */ near?: number
  /** Not turned to lie well in a wide picture: beside a map that is not. */ north?: boolean
  /** false: no small map of all of it, where one stands elsewhere. */ inset?: boolean
  /** A press on a part of the road, while the whole lap is shown. */ onPart?: (part: number) => void
  label: string; children?: ComponentChildren
}) {
  const { laps, parts, corners, join, follow = true, hold, head = 0, foot = 0.04 } = props, s = useRef({ f: 0, w: 0, lin: 0, goal: 0, raf: 0, last: 0, at: null as readonly number[] | null, held: false, drive: null as Drive | null, for: null as unknown, seen: null as Seen | null }).current
  const make = useMemo(() => ({}), [laps, parts, corners, props.focus, props.shows, props.slots?.join()])
  const box = useRef<HTMLDivElement>(null)
  /** Full screen, the player's controls lie over the foot of the picture. */
  const under = () => (box.current?.closest('.cmp[data-full]') ? 130 : 0)
  const look = (h: number, w: number) => ({ follow: s.w, u: (w < 520 ? 0.85 : 1) * TEXT, head: Math.max(head, 84 / h), foot: Math.max(foot, under() / h), lit: props.lit, mark: props.mark, at: s.at, held: s.held, near: props.near, inset: props.inset === false || w < 260 || h < 200 ? null : { x: w - (w < 520 ? 88 : 132) - 10, y: h - (w < 520 ? 60 : 86) - 14 - under(), w: w < 520 ? 88 : 132, h: w < 520 ? 60 : 86 } })
  const c = useCanvas(() => {}, (ctx, { w, h }, ink) => {
    if (s.for !== make) { s.for = make; s.drive = driveOf({ laps, slots: props.slots, ink, parts, runs: props.runs, outs: props.outs, corners, focus: props.focus, shows: props.shows, north: props.north }) }
    s.seen = paintDrive(ctx, { x: 0, y: 0, w, h }, s.drive!, s.f, look(h, w))
  }, [make, head, foot, props.lit, props.mark])
  // The way in and out of the drive takes a moment; while it is on, it paints by itself.
  const aim = () => {
    const to = s.held || (follow && s.f > 5e-4 && s.f < 0.9995) ? 1 : 0
    if (to === s.goal) return
    s.goal = to
    if (s.held || still()) { s.w = s.lin = to; return c.over() }
    if (s.raf) return
    s.last = performance.now()
    const step = (t: number) => {
      const by = Math.max(0, t - s.last) / COME_MS
      s.last = t
      s.lin = Math.min(1, Math.max(0, s.lin + (s.goal ? by : -by)))
      s.w = s.lin * s.lin * (3 - 2 * s.lin)
      c.over()
      s.raf = s.lin === s.goal ? 0 : requestAnimationFrame(step)
    }
    s.raf = requestAnimationFrame(step)
  }
  const now = useRef(aim)
  now.current = aim
  useEffect(() => { now.current() }, [follow])
  if (hold) hold.current = (on) => { if (s.held === on) return; s.held = on; cancelAnimationFrame(s.raf); s.raf = 0; if (on) s.goal = 0; now.current(); c.over() }
  useEffect(() => join((f, at = null) => { s.f = f; s.at = at; now.current(); c.over() }), [join])
  useEffect(() => () => cancelAnimationFrame(s.raf), [])
  const hit = (e: PointerEvent) => {
    const { w, h } = c.size(), d = s.drive
    if (!props.onPart || !d || !parts?.length || s.w > 0.3) return null
    const r = box.current!.getBoundingClientRect(), v = seenAt({ x: 0, y: 0, w, h }, d, s.f, look(h, w)), l = d.laps[0]!
    return partAt({ w, h }, v, { x: l.x, y: l.y, lengthM: d.lengthM }, parts, e.clientX - r.left, e.clientY - r.top)
  }
  const down = useRef<number | null>(null)
  return (
    <div ref={box} class="dm" data-theme="dark" onPointerDown={(e) => { const h = hit(e); down.current = h && h.part; if (h) e.stopPropagation() }} onPointerMove={(e) => { if (e.pointerType === 'mouse') box.current!.classList.toggle('hot', !!hit(e)) }}
      onPointerUp={(e) => { const was = down.current; down.current = null; if (was === null) return; e.stopPropagation(); if (hit(e)?.part === was) props.onPart!(was) }}>
      <canvas ref={c.still} role="img" aria-label={props.label} /><canvas ref={c.moving} aria-hidden="true" />
      {props.children}
    </div>
  )
}

/** A lap without a film, in Watch: driven on its track with a camera that goes along, and beside it the lap it is held against (SRV-101, docs/walks/2026-12-29-without-films.md).
 *  The whole line with a dot on it was one picture for every lap of a track. Here, not in a file of its own, as it is only ever loaded with the painter. */
export default function Ride(props: { lap: LapTrace; other: LapTrace | null; corners: readonly Corner[]; tick: Ticker; tall: boolean }) {
  const { lap, other, corners, tick } = props, laps = useMemo(() => (other ? [lap, other] : [lap]), [lap, other])
  const cards = useMemo(() => corners.map(({ n, enter, apex, exit }) => ({ n, enter, apex, exit, part: -1, laps: [] }) as unknown as CornerCard), [corners])
  const join = useCallback<Join>((move) => tick.on((_, seen) => move(seen)), [tick])
  return <DriveMap laps={laps} corners={cards} join={join} near={props.tall ? 1.5 : 1} north inset={false} label="The lap driven again on its track" />
}
