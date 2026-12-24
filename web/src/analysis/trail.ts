// WEB-254: where the kart is at a moment, and the stretch it has just driven: studio/timeline.py's trace_point_at and trace_tail, the steps the
// tail is painted in (map_view._PlayheadTail) and when it starts again from nothing (MapView._place_tail). check.mjs holds it to their rules.
import { GAP_TIME_S } from './laps'

export const TRAIL_S = 2.4, STEPS = 6
type Nums = ArrayLike<number>

/** np.searchsorted(times, t, side="right"): times[i-1] <= t < times[i]. */
function after(times: Nums, t: number): number {
  let lo = 0, hi = times.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (times[m]! <= t) lo = m + 1; else hi = m }
  return lo
}

/** [x, y, stamp] at time `t`: between the two fixes about it; across a dropout the nearer one, and its own time. */
export function pointAt(times: Nums, xs: Nums, ys: Nums, t: number, gapS = GAP_TIME_S): [number, number, number] | null {
  const n = times.length, i = after(times, t)
  if (!n) return null
  if (i <= 0) return [xs[0]!, ys[0]!, times[0]!]
  if (i >= n) return [xs[n - 1]!, ys[n - 1]!, times[n - 1]!]
  const a = times[i - 1]!, b = times[i]!
  if (b - a > gapS) { const j = t - a < b - t ? i - 1 : i; return [xs[j]!, ys[j]!, times[j]!] }
  const f = (t - a) / (b - a)
  return [xs[i - 1]! + f * (xs[i]! - xs[i - 1]!), ys[i - 1]! + f * (ys[i]! - ys[i - 1]!), t]
}

/** The path over the last `span` seconds, oldest first, ending at pointAt(t); cut at the last dropout in it. */
export function trail(times: Nums, xs: Nums, ys: Nums, t: number, span = TRAIL_S, gapS = GAP_TIME_S): [number, number][] {
  const head = pointAt(times, xs, ys, t, gapS)
  if (!head) return []
  const all = [pointAt(times, xs, ys, t - span, gapS)!]
  for (let i = after(times, t - span), hi = after(times, t); i < hi; i++) all.push([xs[i]!, ys[i]!, times[i]!])
  all.push(head)
  let from = 0
  for (let i = 1; i < all.length; i++) if (all[i]![2] - all[i - 1]![2] > gapS) from = i
  return all.slice(from).map(([x, y]) => [x, y])
}

/** The path in STEPS pieces of equal length, oldest first; none where it goes nowhere. */
export function steps(path: readonly [number, number][]): [number, number][][] {
  const d = [0]
  for (let i = 1; i < path.length; i++) d.push(d[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]))
  const whole = d[d.length - 1]!
  if (path.length < 2 || !(whole > 0)) return []
  const at = (q: number): [number, number] => {
    const i = Math.min(d.length - 1, Math.max(1, after(d, q))), a = path[i - 1]!, b = path[i]!, f = d[i]! > d[i - 1]! ? Math.min(1, (q - d[i - 1]!) / (d[i]! - d[i - 1]!)) : 1
    return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]
  }
  return Array.from({ length: STEPS }, (_, k) => {
    const lo = (whole * k) / STEPS, hi = k + 1 < STEPS ? (whole * (k + 1)) / STEPS : whole   // not whole * 6 / 6, which may be a hair more: the head would be there twice
    return [at(lo), ...path.filter((_p, i) => d[i]! > lo && d[i]! < hi), at(hi)]
  })
}

/** How long a tail there is at each moment told: none after a jump (backwards, or on by more than the tail), growing from there. */
export function growing(): (t: number) => number {
  let from: number | null = null, last = 0
  return (t) => {
    if (from === null || t < last || t - last > TRAIL_S) from = t
    last = t
    return Math.min(TRAIL_S, t - from)
  }
}
