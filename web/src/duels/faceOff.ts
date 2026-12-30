// Two laps of a duel or a recap held together (WEB-221): their full telemetry and the comparison's own answer (compare/ask.ts), so a duel says the same of a
// corner as the comparison does.
import { hundredths } from '../app/format'
import { askAs, askCompare } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { rowsOf } from '../compare/walk'
import { api } from '../social/api'
import type { LapTelemetry, Track } from '../social/contracts'
import { cornersOf } from './cuts'

export interface Face { laps: [LapTelemetry, LapTelemetry]; answer: CompareAnswer }
export async function faceOf(a: LapTelemetry, b: LapTelemetry, outline: Track['outline']): Promise<Face> {
  return { laps: [a, b], answer: await askCompare({ laps: [a, b], ref: 0, outline }) }
}
/** `of`: the duel, whose drivers may have had the two laid by their films (SRV-62). */
export async function faceOff(a: string, b: string, trackId: string, of?: string): Promise<Face> {
  const [x, y, t] = await Promise.all([api.telemetry(a), api.telemetry(b), api.track(trackId)])
  return of ? { laps: [x, y], answer: await askAs(of, { laps: [x, y], ref: 0, outline: t.track.outline }, [a, b]) } : faceOf(x, y, t.track.outline)
}
/** Where most of it went if no corner has it by itself: what Compare puts first of these two (walk.ts), in its words and figure. "Spread over the lap" stood here, and "most in C1 to C2, 0.20 s" of 0.207
 *  there. Null where that is less than half of the lead, or more than it: "most of it" is not true then. */
export function wayOf(a: CompareAnswer, who: 0 | 1): string | null {
  const r = rowsOf(a, 1), x = (who ? r.gain : r.lose)[0], lead = Math.abs(a.parts.reduce((s, p) => s + p.ms[1]! - p.ms[0]!, 0)), by = Math.abs(x?.ms ?? 0)
  return x && by > lead / 2 && by <= lead + 5 ? `${hundredths(by)}\u00a0s ${/ to /.test(x.name) ? 'from' : 'in'} ${x.name.replace(/\bline\b/i, 'the line').replace(/^The /, 'the ')}` : null
}
export { cutsOf, deciderOf, endOf, type Cut } from './cuts'

export const cornerScore = async (a: string, b: string, trackId: string): Promise<{ from: number; to: number; level: number }> => cornersOf((await faceOff(a, b, trackId)).answer)
