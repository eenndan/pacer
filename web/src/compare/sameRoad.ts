// Whether a corner of an earlier session is on the same road today (WEB-326). The whole laps' lengths used to say so, within 2 %: by poor GPS they refused
// every corner of one track, and yet a chicane or a shorter hairpin of less road than that was told as a gain or a loss. Asked here is the way itself: where
// each session's middle lap runs, which way it heads and how fast it goes, every few metres of the corner and of the road up to it, as another layout
// there changes the speed that a corner is entered with. Pure, no DOM; roadCheck.ts holds it to laps whose truth is known.
import type { Alignment, Trace } from '../analysis/corners'
import { interp } from '../analysis/lag'

const STEP_M = 5, RUN_M = 120, AFTER_M = 30
/** Of the middle laps: metres to the side, degrees over 10 m of road, and the speed, times what it is anywhere within 15 m. Drivers of one track stay under
 *  them, by a good sky, in a corner that one of them takes 8 % quicker; past them nothing is told, be it another road or GPS that can't say. */
const ASIDE_M = 5, TURNED = (12 * Math.PI) / 180, SPEED = 1.28, REACH = 3
const middle = (v: number[]): number => { const s = v.filter(Number.isFinite).sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2 }
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** One lap laid on the line: its own trace and speeds, and where on it the line's places are. */
export interface Laid { lap: Trace; speed: Float64Array; on: NonNullable<Alignment> }
/** The middle lap at places of the line, as it stands to the line there. */
function wayOf(line: Trace, laps: readonly Laid[], at: Float64Array): { aside: number[]; head: number[]; speed: number[] } {
  const of = (t: Trace, d: Float64Array) => [interp(d, t.d, t.x), interp(d, t.d, t.y)] as const, n = at.length, [x, y] = of(line, at), before = (i: number) => Math.max(0, i - 1), after = (i: number) => Math.min(n - 1, i + 1)
  const way = (px: Float64Array, py: Float64Array, i: number) => Math.atan2(py[after(i)]! - py[before(i)]!, px[after(i)]! - px[before(i)]!)
  const each = laps.map(({ lap, speed, on }) => {
    const d = interp(at, on[0], on[1]), [px, py] = of(lap, d)
    // Two recordings are set apart as a whole by GPS: each lap is moved by what it is off all the way round.
    let sx = 0, sy = 0
    for (let i = 0; i < n; i++) { sx += (px[i]! - x[i]!) / n; sy += (py[i]! - y[i]!) / n }
    return { px, py, sx, sy, v: interp(d, lap.d, speed) }
  })
  const by = (f: (l: (typeof each)[number], i: number, h: number) => number) => Array.from({ length: n }, (_, i) => { const h = way(x, y, i); return middle(each.map((l) => f(l, i, h))) })
  return { aside: by((l, i, h) => (l.py[i]! - y[i]! - l.sy) * Math.cos(h) - (l.px[i]! - x[i]! - l.sx) * Math.sin(h)), head: by((l, i, h) => turn(way(l.px, l.py, i) - h)), speed: by((l, i) => l.v[i]!) }
}
/** Of stretches of the line, a pair of its metres each: whether both sessions' laps take the same road there and up to there. */
export function sameRoad(line: Trace, then: readonly Laid[], now: readonly Laid[]): (enterM: number, exitM: number) => boolean {
  const total = line.d[line.d.length - 1]!, at = Float64Array.from({ length: Math.floor(total / STEP_M) + 1 }, (_, i) => i * STEP_M), n = at.length, [a, b] = [wayOf(line, then, at), wayOf(line, now, at)], w = (i: number) => ((i % n) + n) % n
  const turned = a.head.map((h, i) => turn(b.head[i]! - h))
  // Within what the other goes near there: who brakes ten metres later is on the same road.
  const near = (p: number[], q: number[], i: number) => { const v = Array.from({ length: 2 * REACH + 1 }, (_, k) => q[w(i - REACH + k)]!); return p[i]! * SPEED >= Math.min(...v) && p[i]! <= SPEED * Math.max(...v) }
  const same = at.map((_, i) => Number(Math.abs(b.aside[i]! - a.aside[i]!) <= ASIDE_M && Math.abs(turned[w(i - 1)]! + turned[i]! + turned[w(i + 1)]!) / 3 <= TURNED && near(a.speed, b.speed, i) && near(b.speed, a.speed, i)))
  // The road up to the first corner is the end of the lap before.
  return (enterM, exitM) => { for (let i = Math.floor((enterM - RUN_M) / STEP_M); i <= Math.ceil((exitM + AFTER_M) / STEP_M); i++) if (!same[w(i)]) return false; return true }
}
