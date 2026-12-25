// Two laps of a duel or a recap held together (WEB-221): their full telemetry and the comparison's own answer (compare/ask.ts), so a duel says the same of a
// corner as the comparison does.
import { askCompare } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { api } from '../social/api'
import type { LapTelemetry, Track } from '../social/contracts'
import { cornersOf } from './cuts'

export interface Face { laps: [LapTelemetry, LapTelemetry]; answer: CompareAnswer }
export async function faceOf(a: LapTelemetry, b: LapTelemetry, outline: Track['outline']): Promise<Face> {
  return { laps: [a, b], answer: await askCompare({ laps: [a, b], ref: 0, outline }) }
}
export async function faceOff(a: string, b: string, trackId: string): Promise<Face> {
  const [x, y, t] = await Promise.all([api.telemetry(a), api.telemetry(b), api.track(trackId)])
  return faceOf(x, y, t.track.outline)
}
export { cutsOf, deciderOf, type Cut } from './cuts'

export const cornerScore = async (a: string, b: string, trackId: string): Promise<{ from: number; to: number; level: number }> => cornersOf((await faceOff(a, b, trackId)).answer)
