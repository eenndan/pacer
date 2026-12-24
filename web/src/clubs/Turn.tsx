// One corner of a track, close up, in its place on the lap (WEB-256): the lap's line, the corner in the heat of its speed.
import { toPx, viewOf } from '../compare/mapDraw'
import { useCanvas } from '../compare/useCanvas'
import { heat } from '../kit/theme'
import type { LapTrace } from '../social/contracts'

export function Turn(props: { line: LapTrace; from: number; to: number; label: string }) {
  const { line: l, from, to } = props
  const c = useCanvas((ctx, size) => {
    const n = l.x.length - 1, pad = 0.03, v = viewOf(size, l, [Math.max(0, from - pad), Math.min(1, to + pad)], 46), i0 = Math.floor(from * n), i1 = Math.ceil(to * n)
    const path = (a: number, b: number) => { ctx.beginPath(); for (let i = a; i <= b; i++) ctx.lineTo(...toPx(size, v, l.x[i]!, l.y[i]!)); ctx.stroke() }
    ctx.strokeStyle = '#2a2a31'
    ctx.lineWidth = 16
    path(0, n)
    const s = l.speed.slice(i0, i1 + 1), lo = Math.min(...l.speed), hi = Math.max(...l.speed)
    ctx.lineWidth = 7
    s.forEach((x, i) => { if (!i) return; ctx.strokeStyle = heat((x - lo) / (hi - lo || 1)); path(i0 + i - 1, i0 + i) })
  }, null, [l, from, to])
  return <canvas ref={c.still} role="img" aria-label={props.label} />
}
