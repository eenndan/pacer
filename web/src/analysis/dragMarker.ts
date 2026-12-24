// WEB-193: where the video goes when the marker on the map is dragged: the port of studio/timeline.py's Timeline.drag_time over its
// pieces of driving. The nearest point of the piece the playhead is in (a lap, the out-lap, a gap between laps, the tail); of the pieces
// beside it only what is within 10 s, and that wins where it is nearer by more than 5 m, or the same place nearer in time. So a drag
// passes the line into the next lap, and never jumps to a far lap that ran over the same ground. No DOM; check.mjs holds it to
// dump_race.py's fixture.
import type { Session } from '../contracts'

const SPAN_S = 10, TOL_M = 5
interface Piece { t: number[]; x: number[]; y: number[] }

function pieces(s: Session): Piece[] {
  const out: Piece[] = [], n = s.t.length
  let i = 0
  const add = (p: Piece, k: number): void => { p.t.push(s.t[k]!); p.x.push(s.x[k]!); p.y.push(s.y[k]!) }
  /** The line crossed at `t`, between two fixes. */
  const cross = (p: Piece, t: number, k: number): void => {
    const a = Math.max(0, k - 1), b = Math.min(k, n - 1), f = s.t[b]! > s.t[a]! ? (t - s.t[a]!) / (s.t[b]! - s.t[a]!) : 0
    p.t.push(t); p.x.push(s.x[a]! + f * (s.x[b]! - s.x[a]!)); p.y.push(s.y[a]! + f * (s.y[b]! - s.y[a]!))
  }
  const until = (more: (t: number) => boolean): Piece => { const p: Piece = { t: [], x: [], y: [] }; while (i < n && more(s.t[i]!)) add(p, i++); return p }
  for (const l of [...s.laps].filter((l) => l.valid).sort((a, b) => a.startT - b.startT)) {
    const gap = until((t) => t < l.startT)
    if (gap.t.length) out.push(gap)
    const p: Piece = { t: [], x: [], y: [] }
    cross(p, l.startT, i)
    while (i < n && s.t[i]! <= l.startT) i++
    while (i < n && s.t[i]! < l.endT) add(p, i++)
    cross(p, l.endT, i)
    while (i < n && s.t[i]! <= l.endT) i++
    out.push(p)
  }
  const tail = until(() => true)
  if (tail.t.length) out.push(tail)
  return out
}

/** Asks where a drag to (x, y) from the instant `from` lands, telemetry seconds. */
export function dragger(s: Session): (x: number, y: number, from: number) => number | null {
  const all = pieces(s)
  const nearest = (p: Piece | undefined, x: number, y: number, lo: number, hi: number): [number, number] | null => {
    if (!p) return null
    let best = Infinity, at = -1, first = -1, last = -1
    for (let i = 0; i < p.t.length; i++) {
      if (p.t[i]! < lo || p.t[i]! > hi) continue
      if (first < 0) first = i
      last = i
      const d = Math.hypot(p.x[i]! - x, p.y[i]! - y)
      if (d < best) { best = d; at = i }
    }
    // the point where the span cuts the piece is no pass of the pointer's place
    if (at < 0 || (at === first && first > 0) || (at === last && last < p.t.length - 1)) return null
    return [best, p.t[at]!]
  }
  return (x, y, from) => {
    if (!all.length) return null
    let k = 0
    while (k + 1 < all.length && all[k + 1]!.t[0]! <= from) k++
    let best = nearest(all[k], x, y, -Infinity, Infinity)!
    for (const got of [nearest(all[k - 1], x, y, from - SPAN_S, Infinity), nearest(all[k + 1], x, y, -Infinity, from + SPAN_S)]) {
      if (got && (got[0] < best[0] - TOL_M || (Math.abs(got[0] - best[0]) <= TOL_M && Math.abs(got[1] - from) < Math.abs(best[1] - from)))) best = got
    }
    return best[1]
  }
}
