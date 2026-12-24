// A row of the film's pictures to pick a moment on, or to trim between two (WEB-218). Without a film: the lap's speed along it.
// The handles are ranges, so that a keyboard and a screen reader have them too.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { LapTrace } from '../social/contracts'
import type { Film } from './reel'
import { strip } from './screen'
import './strip.css'

const N = 8
export interface StripProps {
  film: Film | null
  /** The film's clock at both ends. */
  from: number; to: number
  trace: LapTrace
  /** Where the picture stands, 0..1. */
  at: number; onAt: (v: number) => void
  /** The part that is kept, 0..1 both. */
  cut?: [number, number]; onCut?: (c: [number, number]) => void
  say: (v: number) => string
  off?: boolean
}
export function Strip(props: StripProps) {
  const { film, trace, at, cut } = props, box = useRef<HTMLDivElement>(null), [, draw] = useState(0)
  useEffect(() => {
    const cells = box.current!.children
    if (!film) return
    return strip(film, props.from, props.to, N, (i, c) => { cells[i]?.replaceChildren(c); draw(i) })
  }, [film, props.from, props.to])
  const lo = trace.minSpeed, hi = trace.maxSpeed, last = trace.speed.length - 1
  const line = trace.speed.map((v, i) => `${((i / last) * 100).toFixed(2)},${(36 - ((v - lo) / (hi - lo || 1)) * 30).toFixed(2)}`).join(' ')
  const range = (cls: string, label: string, value: number, on: (v: number) => void) => (
    <input type="range" class={cls} aria-label={label} aria-valuetext={props.say(value)} min={0} max={1} step={0.002} value={value} disabled={props.off} onInput={(e) => on(Number(e.currentTarget.value))} />
  )
  const least = 1 / Math.max(1, props.to - props.from)   // a second
  return (
    <div class={`strip ${cut ? 'cut' : ''}`} data-theme="dark" style={{ '--at': at, '--a': cut?.[0] ?? 0, '--b': cut?.[1] ?? 1 }}>
      <div class="strip-film" ref={box} aria-hidden="true">{Array.from({ length: N }, (_, i) => <span key={i} />)}</div>
      {film ? null : <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points={line} /></svg>}
      {cut ? <><i class="strip-dim a" /><i class="strip-dim b" /><i class="strip-frame" /></> : null}
      <i class="strip-head" />
      {range('strip-at', cut ? 'Preview' : 'Picture', at, props.onAt)}
      {cut ? range('strip-end', 'Starts', cut[0], (v) => props.onCut!([Math.max(0, Math.min(v, cut[1] - least)), cut[1]])) : null}
      {cut ? range('strip-end', 'Ends', cut[1], (v) => props.onCut!([cut[0], Math.min(1, Math.max(v, cut[0] + least))])) : null}
    </div>
  )
}
