// Where a corner of a lap lies in the Session's samples, and the way to the Coaching tab, whose content is ./WhereBody.tsx.

import type { Session } from '../contracts'
import { showTab } from './panels'

/** The sample of lap `lapN` (Session arrays) at `d` metres along its own odometer (the corners'
 *  frame: the lap's first chord, then the track's cumulative distance; analysis/delta.ts). */
export function sampleAtLapDist(s: Session, lapN: number, d: number): number | null {
  const k = s.laps.findIndex((l) => l.n === lapN)
  if (k < 0) return null
  const lap = s.laps[k]
  const cap0 = s.lapEdges && s.lapEdges.length >= 4 * (k + 1) ? s.lapEdges[4 * k] : 0
  const a = lap.startIdx, b = Math.max(a + 1, lap.endIdx)
  for (let i = a; i < b; i++) if (cap0 + (s.dist[i] - s.dist[a]) >= d) return i
  return b - 1
}

/** WEB-210: the Coaching tab (WEB-209), from the debrief's first button. */
export const openWhere = (): void => showTab('coach', undefined, true)
