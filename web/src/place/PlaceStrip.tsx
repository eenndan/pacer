// Where along the lap something was said or dropped (WEB-219): a hill of how much, and a mark at each comment. Lies on or under any time bar of the
// same width. Marks nearer than a finger is wide are one, with their number.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Comment, LapPost } from '../social/contracts'
import { groundOf, initialsOf } from '../kit/Avatar'
import type { Corner } from '../social/learn'
import './place.css'
import { useReactions, useThread } from './use'
import { momentOf } from './words'

const BINS = 72, TOGETHER_PX = matchMedia('(pointer: coarse)').matches ? 44 : 20
export interface PlaceStripProps {
  post: LapPost
  corners?: readonly Corner[]
  /** A mark was pressed: go there and show its comment. `all`: the others it stands for too. */
  onPick: (f: number, c: Comment, all: Comment[]) => void
  /** The part of the lap the bar shows. */
  window?: readonly [number, number]
  /** Where a place stands along the bar, 0..1: a bar by the clock, not by distance, says so. */
  x?: (f: number) => number
  /** Where the lap stands, drawn as a line; a bar with a playhead of its own leaves it out. */
  at?: number | null
  class?: string
}
export function PlaceStrip(props: PlaceStripProps) {
  const { post, window: [a, b] = [0, 1], x = (f: number) => f } = props, L = post.trace.lengthM
  const thread = useThread(post.id), reactions = useReactions(post.id), box = useRef<HTMLDivElement>(null), [w, setW] = useState(0)
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(e!.contentRect.width)); o.observe(box.current!); return () => o.disconnect() }, [])
  const xa = x(a), room = x(b) - xa || 1, put = (f: number) => (x(f) - xa) / room, inside = (f: number) => f >= a - 1e-6 && f <= b + 1e-6
  const hill = useMemo(() => {
    const n = new Float64Array(BINS + 1), add = (f: number, much: number) => { if (inside(f)) for (let i = 0; i <= BINS; i++) n[i]! += much * Math.exp(-(((i / BINS - put(f)) * BINS) ** 2) / 4.5) }
    for (const r of reactions.data ?? []) add(r.atM / L, 1)
    for (const c of thread.data ?? []) if (c.atM !== undefined) add(c.atM / L, 1.5)
    const top = Math.max(...n)
    if (!top) return ''
    const p = Array.from(n, (v, i) => [(100 * i) / BINS, 100 - (92 * v) / top] as const)
    return `M0 100 ${p.map(([px, py], i) => { const q = p[i - 1]; return q ? `C${((q[0] + px) / 2).toFixed(2)} ${q[1].toFixed(1)} ${((q[0] + px) / 2).toFixed(2)} ${py.toFixed(1)} ${px.toFixed(2)} ${py.toFixed(1)}` : `L${px} ${py.toFixed(1)}` }).join(' ')} L100 100Z`
  }, [reactions.data, thread.data, a, b, props.x, L])
  const marks = useMemo(() => {
    const out: { at: number; all: Comment[] }[] = []
    for (const c of (thread.data ?? []).filter((c) => c.atM !== undefined && !c.replyTo && inside(c.atM / L)).sort((p, q) => p.atM! - q.atM!)) {
      const at = put(c.atM! / L), last = out[out.length - 1]
      if (last && (at - last.at) * w < TOGETHER_PX) last.all.push(c)
      else out.push({ at, all: [c] })
    }
    return out
  }, [thread.data, w, a, b, props.x, L])
  return (
    <div class={`pl-strip ${props.class ?? ''}`} ref={box}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{hill ? <path d={hill} /> : null}</svg>
      {props.at === null || props.at === undefined || !inside(props.at) ? null : <i style={{ left: `${100 * put(props.at)}%` }} aria-hidden="true" />}
      {marks.map(({ at, all }) => {
        const c = all[0]!, where = momentOf(post, props.corners ?? [], c.atM!).text
        return <button key={c.id} type="button" style={{ left: `clamp(11px, ${100 * at}%, calc(100% - 11px))` }} aria-label={all.length > 1 ? `${all.length} comments at ${where}` : `${c.author.name} at ${where}: ${c.text}`} title={all.length > 1 ? `${all.length} comments` : c.text} onClick={() => props.onPick(c.atM! / L, c, all)}>
          <span style={all.length > 1 ? undefined : { background: groundOf(c.author.avatarSeed) }} class={all.length > 1 ? 'many' : undefined}>{all.length > 1 ? all.length : initialsOf(c.author.name)}</span></button>
      })}
    </div>
  )
}
