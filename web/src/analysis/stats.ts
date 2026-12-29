// The session summary (studio/bests.py best_lap_id, studio/stats.py pace_stats/spread_shown,
// studio/consistency.py sigma): the fastest clean lap, the gap to the next, and the consistency
// of the clean laps. Spread is the desktop's: median − best ("what the typical lap gives away"),
// and both it and σ (ddof=1) print only from MIN_SPREAD_LAPS clean laps (a dash below).

import type { Lap, Summary } from '../contracts'
import { median, sigma } from './np'

export const MIN_SPREAD_LAPS = 3

/** Bests.best_candidate_ids: the clean laps, else (every valid lap flagged) the valid ones whose
 *  only flag is a dropout — never a lap that left the line (`lap_off_the_circuit`). */
export function bestCandidates(laps: readonly Lap[]): Lap[] {
  const clean = laps.filter((l) => l.clean)
  if (clean.length) return clean
  // SRV-100: under a roof every lap has a hole, and its time is right all the same where it begins and ends in the open; one that does not was the best, 0.4 s too quick.
  const left = laps.filter((l) => l.valid && !l.offLine && l.excludedBy !== 'missing-chapter'), sure = left.filter((l) => !l.unsure)
  return sure.length ? sure : left
}

export function summarize(laps: readonly Lap[]): Summary {
  // Python's min() keeps the FIRST of equal times; a stable sort does the same.
  const cands = [...bestCandidates(laps)].sort((a, b) => a.timeS - b.timeS)
  const best = cands[0] ?? null
  const second = cands[1] ?? null
  const clean = laps.filter((l) => l.clean).map((l) => l.timeS)
  const shown = clean.length >= MIN_SPREAD_LAPS
  return {
    fastestN: best ? best.n : null,
    fastestS: best ? best.timeS : null,
    gapToSecondS: best && second ? second.timeS - best.timeS : null,
    lapCount: laps.length,
    cleanCount: clean.length,
    spreadS: shown ? median(clean) - Math.min(...clean) : null,
    sigmaS: shown ? sigma(clean) : null,
  }
}
