// The laps as a race (WEB-205): all of them leave the line, or a place on the lap, at one moment. Where each is, the order and
// the gaps, at any time of it. Pure, no DOM; compare/check.ts holds it. analysis/race.ts does this for the laps of one
// recording; its tie is kept.

import { atFraction, fractionAt } from '../social/maths'
import { type Aligned, type CompareAnswer, partLevel } from './types'
import { slotLevel } from './level'

/** Two karts nearer than this on the road are together (analysis/race.ts RACE_TIE_S). */
export const TOGETHER_S = 0.1

export interface Runner {
  slot: number
  /** Where on the reference's lap, 0..1; past the line, 1. */
  at: number
  done: boolean
  /** From 1; those together with the one ahead have its place. */
  place: number
  /** Seconds behind the first, on the road: how long ago it was where this one is. At the end, the lap times' difference. */
  gapS: number
}
/** Race time is over here: the last one is home. `from`: where they all start, 0..1. */
export const raceLength = (laps: readonly Aligned[], from = 0): number => Math.max(...laps.map(({ lap: { t } }) => t[t.length - 1]! - atFraction(t, from)))

/** The runners `at` seconds after the start, the first first. `asks`: CompareAnswer's, for who is level at the line. */
export function raceAt(laps: readonly Aligned[], at: number, from = 0, asks: readonly number[] = []): Runner[] {
  const T = Math.max(0, at), run = laps.map(({ lap: { t } }, slot) => {
    const t0 = atFraction(t, from), end = t[t.length - 1]! - t0, done = T >= end
    return { slot, t, t0, end, done, at: done ? 1 : Math.max(from, fractionAt(t, t0 + T)) }
  })
  run.sort((p, q) => q.at - p.at || (p.done && q.done ? p.end - q.end : 0) || p.slot - q.slot)
  const first = run[0]!
  // Past the line it is the times that count; on the road, how long ago the first was here.
  const gaps = run.map((r) => (r === first ? 0 : Math.max(0, (r.done ? r.end : T) - (atFraction(first.t, r.at) - first.t0))))
  let place = 1
  return run.map((r, i) => {
    const tie = r.done && run[i - 1]?.done ? slotLevel({ asks }, r.slot, run[i - 1]!.slot) : TOGETHER_S
    if (i && gaps[i]! - gaps[i - 1]! >= tie - 1e-9) place = i + 1
    return { slot: r.slot, at: r.at, done: r.done, place, gapS: gaps[i]! }
  })
}

/** Where it was decided: the part in which the winner took the most out of the next one home; null: they finish level, or they are level in every part. */
export function decidedIn(a: Pick<CompareAnswer, 'laps' | 'parts' | 'asks'>): { part: number; winner: number; second: number; gainMs: number } | null {
  const total = a.laps.map((_, i) => a.parts.reduce((s, p) => s + p.ms[i]!, 0)), order = total.map((_, i) => i).sort((p, q) => total[p]! - total[q]! || p - q)
  const [winner, second] = order
  if (winner === undefined || second === undefined || total[second]! - total[winner]! < 1000 * slotLevel(a, winner, second)) return null
  const gain = (k: number) => a.parts[k]!.ms[second]! - a.parts[k]!.ms[winner]!
  const part = a.parts.map((_, k) => k).filter((k) => gain(k) >= partLevel(a.parts[k]!, winner, second)).sort((p, q) => gain(q) - gain(p) || p - q)[0]
  return part === undefined ? null : { part, winner, second, gainMs: gain(part) }
}
