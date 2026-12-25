// What a shared session's laps come to (WEB-109): Home's cards ask for it, and need nothing of the analysis app for it (SRV-38). How such a session
// is made of a recording is sessionLaps.ts. Pure, no DOM; check.mjs holds the figures to the analysis app's own (analysis/stats.ts, np.ts).
import type { SessionLaps } from './contracts'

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
