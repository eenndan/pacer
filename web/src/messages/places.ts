// A place of an attached lap or comparison, by its corner (WEB-220).
import { factsOf } from '../community/facts'
import type { Attach, Attached, LapPost, Place, Stood } from '../community/types'
import { lapTime } from '../app/format'
import { atFraction } from '../social/maths'

export interface Spot { n: number; atM: number; toM: number; fromM: number; /** In a comparison: what the first lap loses there, ms. */ dMs: number | null; /** Under it: level. */ levelMs: number; clock: string }
/** The corners of what is attached, in the first lap's metres. None: nothing to name a place by. */
export async function spotsOf(laps: readonly LapPost[]): Promise<Spot[]> {
  const [a, b] = laps
  if (!a) return []
  const f = await factsOf(a, b ?? a), m = a.trace.lengthM
  return f.compared.rows.map((r) => ({ n: r.n, atM: Math.round(r.apex * m), fromM: Math.round(r.enter * m), toM: Math.round(r.exit * m), dMs: b ? r.dMs : null, levelMs: r.levelMs, clock: lapTime(atFraction(a.trace.t, r.apex)) }))
}
export const spotAt = (all: readonly Spot[], at: Place | undefined): Spot | undefined => at && all.find((s) => at.atM >= s.fromM - 5 && at.atM <= s.toM + 5)
export const placeOf = (a: Attached | undefined): Place | undefined => (a && 'at' in a.ref ? a.ref.at : undefined)
export const withPlace = (ref: Attach, at: Place | undefined): Attach => { if (ref.kind !== 'lap' && ref.kind !== 'compare') return ref; const { at: was, ...all } = ref as Attach & { at?: Place } & Stood, { standsM: _, look, ...others } = all, left = new URLSearchParams(look), rest = (left.delete('w'), left.size ? { ...others, look: left.toString() } : others); if (at && was && at.atM === was.atM) return ref; return (at ? { ...rest, at } : rest) as Attach }
