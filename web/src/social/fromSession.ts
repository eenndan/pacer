// A lap of the open session as the trace a post carries (WEB-98): built in memory from the columns the
// map draws. Local metres re-centred on the lap — no latitude, longitude, clock time or file name.

import { lapLine } from '../analysis/mapLine'
import type { Lap, Session } from '../contracts'
import type { LapTrace } from './contracts'
import { makeTrace } from './maths'

export function traceOfLap(s: Session, lap: Lap): LapTrace | null {
  const l = lapLine(s, lap)
  if (l) return makeTrace(l, lap.timeS)
  // An older cached Session has no crossings: the lap's own samples.
  const cut = (a: Float64Array) => a.subarray(lap.startIdx, lap.endIdx + 1)
  return makeTrace({ dist: cut(s.dist), t: cut(s.t), speed: cut(s.speed), x: cut(s.x), y: cut(s.y) }, lap.timeS)
}
