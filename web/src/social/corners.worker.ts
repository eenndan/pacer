// One question, one answer (WEB-107): the corners of a lap and, with another lap, the time between the two.

import type { LapTelemetry } from './contracts'
import { compareLaps, cornersOf } from './cornerWork'
import type { Compared, Corner } from './learn'

export interface Ask { a: LapTelemetry; b: LapTelemetry | null }
export interface Answer { corners: Corner[]; compared: Compared | null }

onmessage = (e: MessageEvent<Ask>) => {
  const { a, b } = e.data
  postMessage((b ? compareLaps(a, b) : { corners: cornersOf(a), compared: null }) satisfies Answer)
}
