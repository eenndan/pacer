// Where a lap's film begins in a feed (WEB-329): 2 s before the corner where it is furthest from the record of its class there, or from the reader's own best;
// where all of them are level by GPS (compare/types.ts partLevel), before its slowest corner. Pure: begin.ts asks it of a lap, begin_check.ts of the sample.
import { type CompareAnswer, partLevel } from '../compare/types'
import { atFraction, fractionAt } from '../social/maths'

const LEAD_S = 2
/** `f`, `s`: the place on the lap and its clock there · `n`: the corner · `ms`: what the lap loses in it (+); 0: level there, it is the slowest one. */
export interface Begin { f: number; s: number; n: number; ms: number }
/** A corner of the lap: where it is entered, what is lost there, under what that is level, and the lap's slowest speed in it. */
export interface Turn { n: number; enter: number; ms: number; levelMs: number; min: number }

export function pickOf(t: readonly number[], turns: readonly Turn[]): Begin | null {
  const far = turns.filter((c) => Math.abs(c.ms) >= c.levelMs).sort((a, b) => Math.abs(b.ms) - Math.abs(a.ms))[0], at = far ?? [...turns].sort((a, b) => a.min - b.min)[0]
  if (!at) return null
  const s = Math.max(0, atFraction(t, at.enter) - LEAD_S)
  return { f: fractionAt(t, s), s, n: at.n, ms: far ? Math.round(far.ms) : 0 }
}
/** `a`: the lap first, and what it is held against, if anything. */
export function actionOf(a: CompareAnswer): Begin | null {
  const { lap } = a.laps[0]!, two = !!a.laps[1]?.real, blind = (from: number, to: number) => a.spans.some((s) => s.holes.some(([p, q]) => p < to && q > from))
  return pickOf(lap.t, a.corners.map((c) => {
    const p = a.parts[c.part]!, sure = two && !blind(p.from, p.to)
    return { n: c.n, enter: c.enter, min: c.laps[0]!.min, ms: sure ? p.ms[0]! - p.ms[1]! : 0, levelMs: sure ? partLevel(p) : Infinity }
  }))
}
