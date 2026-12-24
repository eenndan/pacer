// One question, one answer (WEB-107): a track's corners and the times of many laps through each part of it (WEB-112); or a lap to
// be walked through (WEB-120). Two laps through the corners are compare/ask.ts's.

import type { LapTelemetry, Track } from './contracts'
import { partsOf } from './cornerWork'
import { type Walk, walkOf } from './lessonWork'

/** `clocks`: LapClock.t of each lap. */
export interface AskParts { outline: Track['outline']; clocks: number[][] }
export type Parts = ReturnType<typeof partsOf>

/** `mine`: the reader's lap. */
export interface AskWalk { lap: LapTelemetry; mine: LapTelemetry | null; outline: Track['outline'] }

onmessage = (e: MessageEvent<AskParts | AskWalk>) => {
  const q = e.data
  if ('lap' in q) return postMessage(walkOf(q.lap, q.mine, q.outline) satisfies Walk)
  postMessage(partsOf(q.outline, q.clocks) satisfies Parts)
}
