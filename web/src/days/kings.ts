// Whose each corner is, of laps laid beside each other: for the page (Corners.tsx) and for the picture (recap.ts), without a page to draw on.
import type { CornerTimes } from '../community/api/corners'
import { kingsOf } from '../friends/kings'

/** What lap `i` took through corner `k`, ms. */
export const at = (t: CornerTimes, i: number, k: number): number => t.ms[i]![2 * k + 1]!
export const kingsIn = (t: CornerTimes) => kingsOf(t.corners.map((c, k) => ({ n: c.n, ms: t.laps.map((_, i) => at(t, i, k)), level: t.level.map((l) => l[2 * k + 1]!) })))
