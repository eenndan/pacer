// One question, one answer (WEB-107): the corners of a lap and, with another lap, the time between the two; or a track's
// corners and the times of many laps through each part of it (WEB-112).

import type { LapTelemetry, Track } from './contracts'
import { compareLaps, cornersOf, partsOf } from './cornerWork'
import type { Compared, Corner } from './learn'

export interface Ask { a: LapTelemetry; b: LapTelemetry | null; /** The track's, for its numbers. */ outline: Track['outline'] }
export interface Answer { corners: Corner[]; compared: Compared | null }
/** `clocks`: LapClock.t of each lap. */
export interface AskParts { outline: Track['outline']; clocks: number[][] }
export type Parts = ReturnType<typeof partsOf>

onmessage = (e: MessageEvent<Ask | AskParts>) => {
  const q = e.data
  if ('clocks' in q) postMessage(partsOf(q.outline, q.clocks) satisfies Parts)
  else postMessage((q.b ? compareLaps(q.a, q.b, q.outline) : { corners: cornersOf(q.a, q.outline), compared: null }) satisfies Answer)
}
