// One question, one answer (WEB-107): the corners of a lap and, with another lap, the time between the two; or a track's
// corners and the times of many laps through each part of it (WEB-112); or a lap to be walked through (WEB-120).

import type { LapTelemetry, Track } from './contracts'
import { compareLaps, cornersOf, partsOf } from './cornerWork'
import type { Compared, Corner } from './learn'
import { type Walk, walkOf } from './lessonWork'

export interface Ask { a: LapTelemetry; b: LapTelemetry | null; /** The track's, for its numbers. */ outline: Track['outline'] }
export interface Answer { corners: Corner[]; compared: Compared | null }
/** `clocks`: LapClock.t of each lap. */
export interface AskParts { outline: Track['outline']; clocks: number[][] }
export type Parts = ReturnType<typeof partsOf>

/** `mine`: the reader's lap. */
export interface AskWalk { lap: LapTelemetry; mine: LapTelemetry | null; outline: Track['outline'] }

onmessage = (e: MessageEvent<Ask | AskParts | AskWalk>) => {
  const q = e.data
  if ('lap' in q) return postMessage(walkOf(q.lap, q.mine, q.outline) satisfies Walk)
  if ('clocks' in q) postMessage(partsOf(q.outline, q.clocks) satisfies Parts)
  else postMessage((q.b ? compareLaps(q.a, q.b, q.outline) : { corners: cornersOf(q.a, q.outline), compared: null }) satisfies Answer)
}
