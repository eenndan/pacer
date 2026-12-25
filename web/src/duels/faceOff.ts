// Two laps of a duel or a recap held together (WEB-221): their full telemetry and the comparison's own answer (compare/ask.ts), so a duel says the same of a
// corner as the comparison does.
import { askCompare } from '../compare/ask'
import { partLevel, type CompareAnswer } from '../compare/types'
import { api } from '../social/api'
import type { LapTelemetry, Track } from '../social/contracts'

export interface Face { laps: [LapTelemetry, LapTelemetry]; answer: CompareAnswer }
export async function faceOf(a: LapTelemetry, b: LapTelemetry, outline: Track['outline']): Promise<Face> {
  return { laps: [a, b], answer: await askCompare({ laps: [a, b], ref: 0, outline }) }
}
export async function faceOff(a: string, b: string, trackId: string): Promise<Face> {
  const [x, y, t] = await Promise.all([api.telemetry(a), api.telemetry(b), api.track(trackId)])
  return faceOf(x, y, t.track.outline)
}
/** One corner: what the second lap takes more (+) or less than the first, whole ms, and who is quicker; null: level. None where the two were not matched by place (WEB-320). */
export interface Cut { corner: number; ms: number; by: 0 | 1 | null; from: number; to: number; part: number }
export const cutsOf = (a: CompareAnswer): Cut[] => a.laps.some((l) => !l.real) ? [] : a.parts.flatMap((p, part) => {
  if (p.corner === undefined) return []
  const ms = p.ms[1]! - p.ms[0]!
  return [{ corner: p.corner, ms, by: !Number.isFinite(ms) || Math.abs(ms) < partLevel(p) ? null : ms > 0 ? 0 as const : 1 as const, from: p.from, to: p.to, part }]
})
/** The corner in which `who` gained most, if any was more than level. */
export const deciderOf = (cuts: readonly Cut[], who: 0 | 1): Cut | null => cuts.filter((c) => c.by === who).sort((a, b) => Math.abs(b.ms) - Math.abs(a.ms))[0] ?? null

export async function cornerScore(a: string, b: string, trackId: string): Promise<{ from: number; to: number; level: number }> {
  const cuts = cutsOf((await faceOff(a, b, trackId)).answer), n = (w: 0 | 1 | null) => cuts.filter((c) => c.by === w).length
  return { from: n(0), to: n(1), level: n(null) }
}
