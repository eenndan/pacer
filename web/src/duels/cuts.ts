// A comparison's answer cut into corners won and lost. Pure: the page (faceOff.ts) and the server count the same.
import { partLevel, type CompareAnswer } from '../compare/types'

/** One corner: what the second lap takes more (+) or less than the first, whole ms, and who is quicker; null: level. None where the two were not matched by place (WEB-320). */
export interface Cut { corner: number; ms: number; by: 0 | 1 | null; from: number; to: number; part: number }
export const cutsOf = (a: CompareAnswer): Cut[] => a.laps.some((l) => !l.real) ? [] : a.parts.flatMap((p, part) => {
  if (p.corner === undefined) return []
  const ms = p.ms[1]! - p.ms[0]!
  return [{ corner: p.corner, ms, by: !Number.isFinite(ms) || Math.abs(ms) < partLevel(p) ? null : ms > 0 ? 0 as const : 1 as const, from: p.from, to: p.to, part }]
})
/** What a corner comes to, for the map that plays it (RaceMap): the same figure as in the row over it. */
export const endOf = (c: Cut): { s: number; level: number; at: string } => ({ s: -c.ms / 1000, level: c.by === null ? Infinity : 0.0005, at: `in C${c.corner}` })
/** The corner in which `who` gained most, if any was more than level. */
export const deciderOf = (cuts: readonly Cut[], who: 0 | 1): Cut | null => cuts.filter((c) => c.by === who).sort((a, b) => Math.abs(b.ms) - Math.abs(a.ms))[0] ?? null
export function cornersOf(a: CompareAnswer): { from: number; to: number; level: number } {
  const cuts = cutsOf(a), n = (w: 0 | 1 | null) => cuts.filter((c) => c.by === w).length
  return { from: n(0), to: n(1), level: n(null) }
}
