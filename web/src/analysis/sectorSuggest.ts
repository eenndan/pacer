// WEB-54: Session.suggest_sectors on the MAIN thread, from the Session alone, so an Add sector
// click draws its lines in the same frame (the tables follow from the worker). The desktop places
// line k at k/(count+1) of the best lap's SAMPLE count, on the core's lap columns (the start
// crossing, the raw fixes [startIdx, endIdx), the finish crossing: delta.ts' lapColumnsOf). The
// two crossings' x/y are not in the Session, so this answers only when every index it reads is a
// raw fix — on any lap of more than a few dozen fixes — and returns null otherwise; the caller
// then asks the worker (analysis/sectors.ts' suggestSectors, the oracle-proven port), which also
// covers a session whose best lap is not among its clean laps.
//
// Kept apart from sectors.ts so the lazy sector chunk on the main thread does not carry the timing.

import type { Session } from '../contracts'

export type Line4 = [number, number, number, number]

/** Bests.best_lap_id when the session has clean laps: the quickest clean lap, the first on a tie
 *  (corners.ts' sessionCorners). Null without one: the worker decides. */
function bestClean(s: Session): Session['laps'][number] | null {
  let best: Session['laps'][number] | null = null
  for (const l of s.laps) if (l.clean && (best === null || l.timeS < best.timeS)) best = l
  return best
}

export function suggestFromSession(s: Session, count: number): Line4[] | null {
  if (count < 1) return []
  const lap = bestClean(s)
  if (!lap) return null
  const inner = lap.endIdx - lap.startIdx
  const n = inner + 2
  if (n < 4) return null
  const out: Line4[] = []
  for (let k = 1; k <= count; k++) {
    const i = Math.min(Math.trunc(n * (k / (count + 1))), n - 2)
    const j = Math.min(i + 5, n - 1)
    // Column c of the lap is raw fix startIdx + c − 1 for 1 ≤ c ≤ n − 2.
    if (i < 1 || j > n - 2) return null
    const a = lap.startIdx + i - 1, b = lap.startIdx + j - 1
    const dx = s.x[b] - s.x[a], dy = s.y[b] - s.y[a]
    const length = Math.hypot(dx, dy) || 1.0
    const nx = -dy / length, ny = dx / length
    const cx = s.x[a], cy = s.y[a]
    out.push([cx - nx * 15, cy - ny * 15, cx + nx * 15, cy + ny * 15])
  }
  return out
}
