// One question, one answer (WEB-107): the corners of a lap and, with another lap, the time between the two.

import type { LapTelemetry, Track } from './contracts'
import { compareLaps, cornersOf } from './cornerWork'
import type { Compared, Corner } from './learn'

export interface Ask { a: LapTelemetry; b: LapTelemetry | null; /** The track's, for its numbers. */ outline: Track['outline'] }
export interface Answer { corners: Corner[]; compared: Compared | null }

onmessage = (e: MessageEvent<Ask>) => {
  const { a, b, outline } = e.data
  postMessage((b ? compareLaps(a, b, outline) : { corners: cornersOf(a, outline), compared: null }) satisfies Answer)
}
