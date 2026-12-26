// SRV-90: what the camera felt (motion.ts) beside what the films show, for two laps of one recording. Pure and small: every page's comparison goes through it.
import { interp } from '../analysis/lag'
import type { OnRoad } from './motion'
import type { CompareAsk } from './types'

/** Thousandths (motion.ts told): where there is less to go by, what two laps felt was as good as chance. */
const TOLD = 20
/** What a corner that was felt all through asks for, ms: no less than the first, and so many sigma of its two ends. Today's limits stand wherever they ask for less. */
export const FELT_MS = 150
const FELT_SIGMAS = 4.5

/** Sigma that the two may be apart at a corner's ends: further, and one of them is wrong. */
const AGREE = 3

export interface Placing { film: number[]; unsure: number[]; /** At which of the reference's samples there is a corner that was felt all through. */ sure: boolean[] }
/** Lap `b` beside `a`, both on one road. `warp`: where GPS has b at each of a's samples; `film`: what the films add to that and how well it is known, cm; `corners`: from, to, of a.
 *  Only corners felt all through, and where the films say the same: a corner half in one place and half in another is in neither. From one corner to the next the one gives way to
 *  the other. Null: there is no such corner, and the films stand. Without films it is not asked: then it had more told that was not so (docs/research/motion.md). */
export function felt(a: OnRoad, b: OnRoad, aM: number, bM: number, warp: readonly number[], film: { cm: readonly number[]; sd: readonly number[] }, corners: readonly { enter: number; exit: number }[]): Placing | null {
  let most = -Infinity
  const n = warp.length, up = Float64Array.from(a.cm, (cm) => (most = Math.max(most + 0.01, cm))), at = interp(Float64Array.from(warp, (_, k) => (k / (n - 1)) * aM * 100), up, Float64Array.from(up, (_, i) => i))
  const of = (v: ArrayLike<number>, k: number): number => { const i = Math.min(v.length - 2, Math.floor(at[k]!)), u = at[k]! - i; return v[i]! * (1 - u) + v[i + 1]! * u }
  const sd = warp.map((_, k) => Math.max(5, Math.hypot(of(a.sd, k), of(b.sd, k)))), by = film.sd.map((x) => Math.max(5, x)), off = warp.map((w, k) => of(b.cm, k) - w * bM * 100)
  const agree = (k: number): boolean => Math.abs(off[k]! - film.cm[k]!) <= AGREE * Math.hypot(sd[k]!, by[k]!), told = warp.map((_, k) => Math.min(of(a.told, k), of(b.told, k)) >= TOLD)
  const ends = corners.map((c) => [Math.round(c.enter * (n - 1)), Math.round(c.exit * (n - 1))] as const), all = ends.map(([x, y]) => agree(x) && agree(y) && told.slice(x, y + 1).every(Boolean))
  if (!all.some(Boolean)) return null
  const share = interp(warp.map((_, k) => k), [-1, ...ends.flatMap(([x, y]) => [x, y + 0.01]), n], [0, ...all.flatMap((x) => [+x, +x]), 0]), sure = warp.map(() => false), w = sd.map((x, k) => share[k]! / x ** 2), f = by.map((x) => 1 / x ** 2)
  ends.forEach(([x, y], c) => { if (all[c]) sure.fill(true, x, y + 1) })
  return { film: off.map((o, k) => Math.round((w[k]! * o + f[k]! * film.cm[k]!) / (w[k]! + f[k]!))), unsure: w.map((x, k) => Math.round(1 / Math.sqrt(x + f[k]!))), sure }
}
/** What the corner from `from` to `to` asks for by that; none: it was not felt all through. `v`: m/s at each sample. */
export function feltMs(q: CompareAsk, i: number, from: number, to: number, v: readonly number[]): number | undefined {
  const sure = q.sure?.[i], n = v.length, a = Math.round(from * (n - 1)), b = Math.round(to * (n - 1)), end = (k: number): number => q.unsure![i]![k]! / 100 / Math.max(4, v[k]!)
  return sure?.length === n && sure[a] && sure[b] ? Math.round(Math.max(FELT_MS, 1000 * FELT_SIGMAS * Math.hypot(end(a), end(b)))) : undefined
}
