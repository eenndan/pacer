// SRV-55: the laps that are kept out of the bests for having left the line the others drive, and did not: with the receiver's drift taken out (steady.ts) they
// lie on the road of the best one. Their times stay in doubt, as the drift moved their start and finish too, so they stay out; what is said of them changes.
import type { Session } from '../contracts'
import { traceOfLap } from '../social/fromSession'
import { layouts, shapeOf } from '../social/layouts'

export function driftedOf(s: Session): number[] {
  const best = s.laps.find((l) => l.n === s.summary.fastestN), line = best && traceOfLap(s, best)
  if (!line || !s.steady) return []
  const road = shapeOf(line)
  return s.laps.filter((l) => {
    if (!l.valid || l.excludedBy !== 'off-line') return false
    const t = traceOfLap(s, l)
    return !!t?.drift && layouts(road, shapeOf(t)) === 'same'
  }).map((l) => l.n)
}
