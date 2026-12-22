// What a shared session says about its laps (WEB-109): made from the open recording, and counted for its page.
// Pure, no DOM; check.mjs holds the figures to the analysis app's own (analysis/stats.ts, np.ts), which are not
// imported here: a module the scan shares would be built into the page's first chunks.

import type { Lap, Session } from '../contracts'
import type { SessionLap, SessionLaps } from './contracts'
import { traceOfLap } from './fromSession'
import { sectorsOf } from './maths'

const ms = (s: number) => Math.round(s * 1000) / 1000

/** The valid laps as they were driven, with their thirds; null when there are not two. */
export function lapsOfSession(s: Session, best: Lap): SessionLaps | null {
  const laps = s.laps.filter((l) => l.valid).map((l): SessionLap => {
    const trace = traceOfLap(s, l)
    return { n: l.n, timeS: ms(l.timeS), ...(trace ? { sectorsS: sectorsOf(trace) } : {}), ...(l.clean ? {} : { off: true }) }
  })
  return laps.length > 1 ? { bestN: best.n, laps } : null
}

export interface Counted {
  bestS: number
  medianS: number
  /** The app's "spread of clean laps", median − best, and its σ (n − 1); null under three laps, as there. */
  spreadS: number | null
  sigmaS: number | null
  /** How many laps these are of. */
  of: number
}
export function countLaps({ bestN, laps }: SessionLaps): Counted {
  const clean = laps.filter((l) => !l.off), t = (clean.length ? clean : laps).map((l) => l.timeS).sort((a, b) => a - b)
  const n = t.length, mid = n >> 1, medianS = n % 2 ? t[mid]! : (t[mid - 1]! + t[mid]!) / 2
  const mean = t.reduce((a, b) => a + b, 0) / n, bestS = laps.find((l) => l.n === bestN)!.timeS, shown = n >= 3
  return { bestS, medianS, spreadS: shown ? medianS - bestS : null, sigmaS: shown ? Math.sqrt(t.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null, of: n }
}

/** The chart's range in seconds: the best lap to a little over the typical one, so that one slow lap does not flatten
 *  the rest. A lap past it is drawn at its edge. */
export function rangeOf(s: SessionLaps): [number, number] {
  const { bestS, medianS } = countLaps(s), t = s.laps.map((l) => l.timeS), lo = Math.min(...t)
  return [lo, Math.max(lo + 0.1, Math.min(Math.max(...t), medianS + Math.max(3 * (medianS - bestS), 0.01 * bestS)))]
}
