// SRV-30, SRV-34: how far a recording's GPS wanders, and so under what difference its laps' order is not known. Nothing in a recording says so where every
// fix is "good", but its laps do. A receiver that is off moves the whole road one way for a while; a driver who takes another line is out in one corner and in
// at the next. So around each crossing of the start line, REACH of a lap either way, the one shift is sought that puts the lap on the middle line of them all:
// across the road is all that can be seen of it, and as the road turns that shows both its ways. What it is along the start line's road, over the speed
// there, is what the crossing is early or late by. The limit is what 95 % of the pairs of laps are under, less what the driver's own line makes of it (OWN
// times what is left of the offsets once shifted), and SHORT times that, as a shift that
// changes within the reach is not seen whole. Pure, no DOM. The one source: app/asGood.ts and what goes with a posted lap (LapTrace.openMs) ask here.
// Measured (wander_check.ts, on laps whose truth is known): GPS that is good stays under LEAST_S with a driver who is 2 m (σ) off his line, where the
// width of the crossings alone, which this was before, had said 0.15 to 0.4 s; GPS that wanders by 4 m is told, by as much as it makes the times wrong, give or take a third. On the one
// real recording with a timer of its own in the picture it says 0.6 s, as before. One recording: no proof for others.
// SRV-35: once the page has the crossings without the drift (Session.steady), the size is theirs: nearer the truth where GPS wanders (off by 5 to 12 % at the
// median, this by 8 to 17 %). Whether it wanders is not: they too take a driver 2 m off his line for a poor receiver, in 9 recordings of 12.
import type { Session } from '../contracts'
import { lapLine, type LapLine } from './mapLine'
import { median } from './np'
import type { Steady } from './steady'

const LEAST = 8, PLACES = 160, REACH = 0.3, OWN = 1.2, FAR_M = 25, LEAST_S = 0.17, SHORT = 1.2, STEP_S = 0.1, LOW_S = 0.25, SAME_S = 3, AROUND = 4
type Offset = readonly [nx: number, ny: number, off: number]
const spread = (v: readonly number[]): number => 1.4826 * median(v.map(Math.abs))

/** The lap's place at a part of its length. */
function at({ dist: d, x, y }: LapLine, f: number): [number, number] {
  const to = d[0]! + f * (d[d.length - 1]! - d[0]!)
  let lo = 0, hi = d.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m]! <= to) lo = m; else hi = m }
  const u = (to - d[lo]!) / (d[hi]! - d[lo]! || 1)
  return [x[lo]! + u * (x[hi]! - x[lo]!), y[lo]! + u * (y[hi]! - y[lo]!)]
}
/** How far to the left of a place of the middle line the lap passes it; NaN: nowhere near. */
function beside({ x, y }: LapLine, [mx, my]: readonly [number, number], [nx, ny]: readonly [number, number]): number {
  let best = NaN, near = FAR_M
  for (let j = 1, was = (x[0]! - mx) * ny - (y[0]! - my) * nx; j < x.length; j++) {
    const is = (x[j]! - mx) * ny - (y[j]! - my) * nx
    if (was <= 0 !== is <= 0) {
      const u = was / (was - is), off = (x[j - 1]! + u * (x[j]! - x[j - 1]!) - mx) * nx + (y[j - 1]! + u * (y[j]! - y[j - 1]!) - my) * ny
      if (Math.abs(off) < near) { near = Math.abs(off); best = off }
    }
    was = is
  }
  return best
}
/** The shift that explains the offsets best, by least squares, the odd ones left out; `left`: what it does not explain, m. */
function shiftOf(all: readonly Offset[]): { x: number; y: number; left: number } | null {
  let use = all, is = null
  for (let k = 0; k < 3; k++) {
    let a = 0, b = 0, c = 0, p = 0, q = 0
    for (const [nx, ny, o] of use) { a += nx * nx; b += nx * ny; c += ny * ny; p += nx * o; q += ny * o }
    const d = a * c - b * b
    if (!(d > 0.01 * (a + c) ** 2)) return null   // one straight road shows nothing along itself
    const x = (c * p - b * q) / d, y = (a * q - b * p) / d, off = ([nx, ny, o]: Offset) => o - nx * x - ny * y, left = spread(all.map(off))
    is = { x, y, left }
    use = all.filter((o) => Math.abs(off(o)) <= 3 * left)
  }
  return is
}

/** Which of the steadied passes of the line is the one the positions had at `t`; -1: none is near. */
export function passAt({ times }: Pick<Steady, 'times'>, t: number): number {
  let is = -1, by = SAME_S
  for (let i = 0; i < times.length; i++) if (Math.abs(times[i]! - t) < by) { by = Math.abs(times[i]! - t); is = i }
  return is
}
/** SRV-35: how much of each clean lap's time the drift is, s, by lap number. */
const moves = (s: Session, st: Steady): [number, number][] => s.laps.flatMap((l): [number, number][] => {
  const a = l.clean ? passAt(st, l.startT) : -1, b = a < 0 ? -1 : passAt(st, l.endT)
  return b === a + 1 && a >= 0 && st.stint[a] === st.stint[b] ? [[l.n, l.timeS - (st.times[b]! - st.times[a]!)]] : []
})
const tenth = (v: number): number => (v < LOW_S ? Math.round(100 * v) / 100 : Math.round(v / STEP_S) / (1 / STEP_S))

const known = new WeakMap<Session['laps'], number>()
/** Under this many seconds two laps' order is not known, by the wander; 0 where it is no more than any clock leaves open, or cannot be told. A line that is only guessed is
 *  crossed as any other: the times over it are as well known. `n`: for that lap, by the laps around it, as a receiver is poor for a part of a session. */
export function wanderLevel(s: Session, n?: number): number {
  let is = known.get(s.laps)
  if (is === undefined) known.set(s.laps, (is = measured(s)))
  const by = is && s.steady ? moves(s, s.steady) : []
  if (by.length < LEAST) return is
  // SRV-35: that it wanders is told as before; by how much, by how far the laps move once the drift is taken out.
  const at = n === undefined ? -1 : by.findIndex(([k]) => k === n)
  if (at < 0) { const v = by.map(([, m]) => m), p = v.flatMap((a, i) => v.slice(i + 1).map((b) => Math.abs(a - b))).sort((a, b) => a - b); return Math.max(LEAST_S, tenth(p[Math.floor(0.95 * p.length)]!)) }
  const near = by.slice(Math.max(0, at - AROUND), at + AROUND + 1)
  const own = 2 * Math.SQRT2 * Math.sqrt(near.reduce((a, [, m]) => a + m * m, 0) / near.length)
  return own < LEAST_S ? 0 : tenth(own)
}
function measured(s: Session): number {
  const laps = s.laps.filter((l) => l.clean), of = laps.flatMap((l) => { const line = lapLine(s, l); return line && line.dist.length > 2 ? [{ n: l.n, line }] : [] })
  if (of.length < LEAST) return 0
  const mid = Array.from({ length: PLACES + 1 }, (_, i) => { const p = of.map((l) => at(l.line, i / PLACES)); return [median(p.map((v) => v[0])), median(p.map((v) => v[1]))] as const })
  const left = mid.map((_, i) => { const a = mid[Math.max(0, i - 1)]!, b = mid[Math.min(PLACES, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as const })
  const offs = new Map(of.map(({ n, line }) => [n, mid.map((m, i): Offset => [...left[i]!, beside(line, m, left[i]!)])])), reach = Math.round(REACH * PLACES)
  const crossing = (n: number) => shiftOf([...(offs.get(n - 1)?.slice(-1 - reach, -1) ?? []), ...(offs.get(n)?.slice(0, reach + 1) ?? [])].filter((o) => !Number.isNaN(o[2])))
  const [nx, ny] = left[0]!, v = median(laps.map((l) => s.speed[l.startIdx]!)), fits: number[] = []
  // What each lap's time is off by, as far as the shifts at its two ends say.
  const byS = of.flatMap(({ n }) => { const a = crossing(n), b = crossing(n + 1); if (!a || !b) return []; fits.push(a.left); return [((b.x - a.x) * ny - (b.y - a.y) * nx) / v] })
  if (byS.length < LEAST || !(v > 1)) return 0
  const pairs = byS.flatMap((a, i) => byS.slice(i + 1).map((b) => Math.abs(a - b))).sort((a, b) => a - b), told = pairs[Math.floor(0.95 * pairs.length)]!, own = (2 * Math.SQRT2 * OWN * median(fits)) / v
  const net = Math.sqrt(Math.max(0, told ** 2 - own ** 2)), by = SHORT * net
  return net < LEAST_S ? 0 : tenth(by)
}
