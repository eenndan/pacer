// SRV-100: what a receiver under a roof makes of a lap, found by the path itself. The gate (signal.ts) believes what a fix says of itself; these are of fixes that say they are good. On made-up drives with a
// roof over a third of each lap (asFilmed.ts) the page had 5:16 for a best lap of seven rounds, "you stopped" in ten laps that nobody stopped in, and no lap at all by a saved line that lay in the dark.
import type { Columns } from '../core/index'
import type { Fixes } from './signal'

/** The same place to the last digit for so many fixes and so long, and driven at least so fast into it: no kart stands from 5 m/s between two fixes, and where one stands the place trembles. For minutes on end it is a kart that stands, whatever was before. */
const HELD = 5, HELD_S = 0.5, INTO = 5, RHYTHM = 0.6, NO_ROOF_S = 60
/** The place told on while the kart drives on: no fix. In a copy of `fix`; null: there is none such, or that is how this recording is written: a new place once a second, and rows between. */
export function held(f: Fixes): Uint8Array | null {
  let out: Uint8Array | null = null, drives = 0, same = 0
  for (let i = 1; i < f.lat.length; i++) if (f.speed3d[i]! >= INTO) { drives++; if (f.lat[i] === f.lat[i - 1] && f.lon[i] === f.lon[i - 1]) same++ }
  if (same > RHYTHM * drives) return null
  for (let i = 1; i < f.lat.length; i++) {
    let j = i
    while (j < f.lat.length && f.lat[j] === f.lat[i - 1] && f.lon[j] === f.lon[i - 1]) j++
    if (j - i >= HELD && f.naive[j - 1]! - f.naive[i - 1]! >= HELD_S && f.naive[j - 1]! - f.naive[i - 1]! <= NO_ROOF_S && f.speed3d[i - 1]! >= INTO && f.fix[i - 1]! >= 3) (out ??= Uint8Array.from(f.fix)).fill(0, i, j)
    if (j > i) i = j - 1
  }
  return out
}

/** How far a fix may lie from the one before, m: what it says it drives, and more, and this. */
const MORE_MS = 15, BY_M = 15, TREMBLES = 5
/** So long before a leap the place was made up already, s; and a leap that has another so soon before it is the way back of a place that was off for a moment: made up is what lies between, and nothing before. Nor is
 *  one by itself that is no longer than this: what it was out by before is little, and a lone fix that is off looks like it. */
const MADE_UP_S = 20, FAR_M = 30
/** Where the place leaps, by the lap's clock: the receiver went on by itself, and was wrong. As the stretches that are not to be believed. `joins`: where one file goes on
 *  from another by the film's clock, and between them one may be missing. */
export function leaps(f: Fixes, t: ArrayLike<number>, joins: readonly number[] = []): [number, number][] {
  const at: number[] = [], far: number[] = [], k = Math.cos((f.lat[0]! * Math.PI) / 180), more = new Float64Array(f.lat.length)
  // By how much each fix lies further from the one before than its speed takes it, m; a hole of a second or more is one by itself.
  for (let i = 1; i < more.length; i++) {
    const dt = t[i]! - t[i - 1]!, m = 111_200 * Math.hypot(f.lat[i]! - f.lat[i - 1]!, (f.lon[i]! - f.lon[i - 1]!) * k)
    more[i] = dt < 1 && !joins.some((j) => j > f.naive[i - 1]! - 1 && j < f.naive[i]! + 1) ? m - (Math.max(f.speed3d[i]!, f.speed3d[i - 1]!) + MORE_MS) * Math.max(dt, 0.1) : -Infinity
  }
  // The poorest receivers tremble by as much at every other fix: a leap is far beyond what this one does.
  const all = more.filter(Number.isFinite).map((v) => v + MORE_MS / 10).sort(), by = Math.max(BY_M, TREMBLES * (all[Math.floor(0.9 * all.length)] ?? 0))
  more.forEach((m, i) => { if (m > by) { at.push(t[i]!); far.push(m) } })
  const near = (a: number | undefined, b: number | undefined): boolean => a !== undefined && b !== undefined && b - a < MADE_UP_S
  return at.flatMap((x, i): [number, number][] => (near(at[i - 1], x) ? [[at[i - 1]! - 0.2, x]] : near(x, at[i + 1]) || far[i]! < Math.max(FAR_M, by) ? [] : [[x - MADE_UP_S, x]]))
}

/** Places on a lap, the share of them it has to pass again, how near and how far on, m. */
const PLACES = 40, SAME = 0.5, ITSELF_M = 12, ON_M = 200, STEP = 3
/** How many rounds a lap is: one that passes half of its places again, going the same way, is of more than one. No circuit does that; an eight crosses itself, and two straights beside each other are of a part. By the
 *  places and not by the metres between them: under a roof those are made up (a third of each round). 1: one, or nobody can say. */
export function rounds(c: Pick<Columns, 'x' | 'y' | 'dist'>): number {
  const n = c.x.length, whole = c.dist[n - 1]!, times: number[] = []
  if (!(whole > 2 * ON_M)) return 1
  // Every fifth place first: an ordinary lap passes none again, and is done with.
  const order = Array.from({ length: PLACES }, (_, k) => (k * 5 + Math.floor(k / 8)) % PLACES)
  for (const [k, place] of order.entries()) {
    if (k === PLACES / 5 && times.filter((v) => v > 0).length < 2) return 1
    const d = ((place + 0.5) / PLACES) * whole
    let lo = 0, i = n - 1
    while (i - lo > 1) { const m = (lo + i) >> 1; if (c.dist[m]! < d) lo = m; else i = m }
    const ux = c.x[i]! - c.x[i - 1]!, uy = c.y[i]! - c.y[i - 1]!
    let passes = 0, last = -Infinity
    for (let j = 1; j < n; j += STEP) {
      if (Math.abs(c.dist[j]! - c.dist[i]!) < ON_M || Math.hypot(c.x[j]! - c.x[i]!, c.y[j]! - c.y[i]!) > ITSELF_M) continue
      const vx = c.x[j]! - c.x[j - 1]!, vy = c.y[j]! - c.y[j - 1]!
      if (ux * vx + uy * vy <= 0.5 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) continue
      if (c.dist[j]! - last > ON_M) passes++
      last = c.dist[j]!
    }
    times.push(passes)
  }
  const again = times.filter((v) => v > 0).sort((p, q) => p - q)
  return again.length < SAME * PLACES ? 1 : 1 + again[again.length >> 1]!
}

/** A saved line is given up where GPS caught no more than one lap in three by it of those that another counts, and that one two at the least: one lap may lack for many reasons. */
const LAPS = 2, OF = 3
export const better = (own: number, saved: number): boolean => own >= LAPS && own >= OF * saved

/** Beside a hole in the sky no start line is put where there is another place for it, and of laps that all have one, one that begins there is not the best, s: before it longer, for the receiver goes on by itself for a while. So long is a hole, and so
 *  many of them there are where a roof makes them, and not chance. */
const BEFORE_S = 5, AFTER_S = 1.5, HOLE_S = 1, OFTEN = 3
/** The stretches of a roof, by the lap's clock: those that were made up (`leaps`), and the holes with their edges. None where they are few. */
export function dark(t: ArrayLike<number>, made: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = made.map(([a, b]) => [a, b + AFTER_S])
  for (let i = 1; i < t.length; i++) if (t[i]! - t[i - 1]! >= HOLE_S) out.push([t[i - 1]! - BEFORE_S, t[i]! + AFTER_S])
  return out.length < OFTEN ? [] : out.sort((a, b) => a[0] - b[0])
}
/** The speeds that a start line is chosen by, with none in the dark: a line at its edge was crossed by what the filter makes of it, 0.4 s out. */
export function open(speed: Float64Array, t: ArrayLike<number>, off: readonly [number, number][]): Float64Array {
  if (!off.length) return speed
  const out = Float64Array.from(speed)
  for (const [a, b] of off) for (let i = 0; i < out.length; i++) if (t[i]! > a && t[i]! < b) out[i] = 0
  return out.some((v) => v > 0) ? out : speed
}
