// Who leads a duel, from the laps there are. Pure: the page's own store and the server decide by the same rules.
import { gainLevel, isLevel, placeLevel, type Timed } from '../compare/level'
import type { Duel, DuelFormat } from '../community/types'

/** An ask nobody answers is over after this. */
export const ASK_MS = 7 * 864e5
export type Two = [number | null, number | null]
type Lap = (Timed & { lapTimeS: number }) | null | undefined
const ms = (s: number): number => Math.round(s * 1000)

export const isEven = (f: DuelFormat, x: number, y: number, levelS = 0): boolean => ms(x) === ms(y) || (f !== 'corners' && isLevel(x - y, levelS))
/** Seconds, or seconds gained since it began; corners are counted elsewhere (cuts.ts). `starts`: each side's best before. */
export const scoresOf = (f: DuelFormat, laps: readonly [Lap, Lap], starts: Two, began: boolean): Two =>
  laps.map((p, i) => (!p || f === 'corners' ? null : f === 'best' ? p.lapTimeS : began && starts[i] !== null ? Math.max(0, (ms(starts[i]!) - ms(p.lapTimeS)) / 1000) : null)) as Two
/** Too near for GPS is a draw (WEB-275). A gain is the difference of two laps, so of two gains both count. */
export function levelIn(f: DuelFormat, [a, b]: readonly [Lap, Lap], [p, q]: readonly [Lap, Lap]): number {
  if (f === 'best') return a && b ? placeLevel(a, b) : 0
  const gain = (now: Lap, was: Lap): number => (now && was ? was.lapTimeS - now.lapTimeS : 0)
  return gain(b, q) > gain(a, p) ? gainLevel([b, q], [a, p]) : gainLevel([a, p], [b, q])
}
export const aheadOf = (f: DuelFormat, [x, y]: Two, levelS?: number): Duel['winner'] => (x === null || y === null ? undefined : isEven(f, x, y, levelS) ? 'level' : (f === 'best' ? x < y : x > y) ? 'from' : 'to')
