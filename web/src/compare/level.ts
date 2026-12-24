// Under what difference two people's LAP TIMES are level (WEB-275). The time itself is shown as it was measured and orders every list; only what is
// claimed of two of them (who won, who is ahead, a record beaten) asks here. A part of the lap asks types.ts partLevel. Pure, no DOM, light.
import type { LapTrace } from '../social/contracts'
import { unsteady } from './steady'
import { LEVEL_S } from './types'

/** Seconds, by how unsteady the lap's clock is (steady.ts), 0 to 3: twice the σ of the difference of two lap times, measured on laps whose truth is
 *  known (partTruth.ts; web/docs/next/compare.md §9.2). The first is docs/ACCURACY.md's, of a real recording that was timed. */
export const LAP_LEVELS = [LEVEL_S, 0.17, 0.25, 0.5] as const
type Line = Pick<LapTrace, 't' | 'speed' | 'lengthM' | 'logger'>
const STEPS = 200          // of a post's trace: a lap has one answer, whether its trace is asked or its telemetry, which has four times as many samples
const known = new WeakMap<Line, number>()
/** How unsteady the clock of a lap is, by the samples its post has. */
export function clockOf(l: Line): number {
  const had = known.get(l)
  if (had !== undefined) return had
  const step = (l.t.length - 1) / STEPS, few = (v: readonly number[]) => (step > 1 && Number.isInteger(step) ? v.filter((_, i) => i % step === 0) : [...v])
  const is = unsteady({ t: few(l.t), speed: few(l.speed), lengthM: l.lengthM, ...(l.logger ? { logger: l.logger } : {}) })
  known.set(l, is)
  return is
}
export const asksOf = (l: Line): number => LAP_LEVELS[clockOf(l)]!
/** What is kept with a lap that is told of without its trace: nothing where it asks for no more than any lap does. */
export const asked = (l: Line): { levelS?: number } => over(asksOf(l))
const over = (s: number): { levelS?: number } => (s > LEVEL_S ? { levelS: s } : {})

/** A lap, or what is told of one. */
export interface Timed { levelS?: number; trace?: Line }
/** Under this many seconds the laps are level: the worst of them decides, so that both sides read the same. */
export const lapLevel = (...laps: readonly (Timed | null | undefined)[]): number => Math.max(LEVEL_S, ...laps.map((l) => l?.levelS ?? (l?.trace ? asksOf(l.trace) : 0)))
/** Of two gains, each a lap against the driver's own one before: four times are in it, two pairs of them. */
export const gainLevel = (a: readonly [Timed | null | undefined, Timed | null | undefined], b: readonly [Timed | null | undefined, Timed | null | undefined]): number => Math.hypot(lapLevel(...a), lapLevel(...b))
/** The same as a field, absent where it is LEVEL_S. */
export const levelFor = (...laps: readonly (Timed | null | undefined)[]): { levelS?: number } => over(lapLevel(...laps))
/** The figures are whole milliseconds, and are held against the limit as such. */
export const isLevel = (byS: number, levelS: number = LEVEL_S): boolean => Math.round(1000 * Math.abs(byS)) < Math.round(1000 * levelS)
/** Of two laps of an answer, by their slots. */
export const slotLevel = (a: { asks: readonly number[] }, i = 0, j = 1): number => Math.max(LEVEL_S, a.asks[i] ?? 0, a.asks[j] ?? 0)
