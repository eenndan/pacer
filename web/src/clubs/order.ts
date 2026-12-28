// The places of a day, and which of them are too near each other to be sure of (SRV-101).
import { linesOf } from '../compare/apart'
import { isLevel, placeLevel } from '../compare/level'
import type { LapPost } from '../social/contracts'

/** One place for one time, as in a leaderboard: of two at 32.500 the lap's id had made one the first. The quickest first. */
export function placesOf(laps: readonly Pick<LapPost, 'lapTimeS'>[]): number[] {
  const ms = laps.map((p) => Math.round(p.lapTimeS * 1000)), out: number[] = []
  ms.forEach((x, i) => out.push(i && x === ms[i - 1] ? out[i - 1]! : i + 1))
  return out
}
/** Neighbours in this order whom GPS cannot tell apart; by how much, of the laps with their lines. */
export const nearPairs = (laps: readonly LapPost[]): [LapPost, LapPost][] => laps.flatMap((p, i) => { const q = laps[i - 1]; return q && isLevel(p.lapTimeS - q.lapTimeS, placeLevel(p, q, linesOf(p, q))) ? [[q, p] as [LapPost, LapPost]] : [] })
