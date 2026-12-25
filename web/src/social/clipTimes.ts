// Where a clip is at each sample of its lap; apart from the making of one (clips.ts), which a page that only plays it has no use for (WEB-348).
import { lapColumnsOf } from '../analysis/delta'
import type { Lap, Session } from '../contracts'
import { alongLap } from './maths'

/** Seconds into the clip at each sample of the trace the post carries (fromSession.ts takes the same
 *  points): the lap's own two crossings and the fixes between them, on the media clock. */
export function clipTimes(s: Session, lap: Lap, t0: number): number[] {
  const c = lapColumnsOf(s, lap)
  const at = c ? Float64Array.of(lap.startMediaT, ...s.mediaT.subarray(lap.startIdx, lap.endIdx), lap.endMediaT) : s.mediaT.subarray(lap.startIdx, lap.endIdx + 1)
  const dist = c?.dist ?? s.dist.subarray(lap.startIdx, lap.endIdx + 1)
  return Array.from(alongLap(dist, at), (t) => Math.round(Math.max(0, t - t0) * 1e4) / 1e4)
}
