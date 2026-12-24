// Where a gap lies that no one corner holds (WEB-241): two laps can be apart by more than GPS can miss, and level in every part. Pure.
import { type CompareAnswer, type Span, sumLevel } from './types'

/** What is said, everywhere, of a gap that no one corner holds (WEB-266): a clip, a chat, a duel, a card. A full stop is the sentence's own. */
export const SPREAD = 'Spread over the lap'

const NTH = ['first', 'middle', 'last'] as const
/** The third of the lap where most of the gap between two laps came, by whole parts; null: in none, or by no more than GPS can tell. */
export function thirdOf(a: Pick<CompareAnswer, 'parts' | 'unsteady'>, focus: number, ref: number): (typeof NTH)[number] | null {
  const by = [0, 0, 0]
  for (const p of a.parts) by[Math.min(2, Math.floor(1.5 * (p.from + p.to)))]! += p.ms[focus]! - p.ms[ref]!
  const gap = by[0]! + by[1]! + by[2]!, all = Math.abs(gap), won = by.map((v) => v * Math.sign(gap)), most = Math.max(...won)
  return most >= sumLevel(a, 'third', focus, ref) && most > all / 2 && most <= all ? NTH[won.indexOf(most)]! : null
}

export interface Third { name: (typeof NTH)[number]; span: Span; /** + where the focus lap loses. */ ms: number; level: number }
/** The third where the gap between two laps grows the most, whichever way, by more than GPS can tell of a third (WEB-272): what there is to look at
 *  when every part is level. null: in none, or a lap has no GPS there. */
export function widestThird(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Third | null {
  const of = NTH.map((name, k): Third | null => {
    const ps = a.parts.filter((p) => Math.min(2, Math.floor(1.5 * (p.from + p.to))) === k), first = ps[0], last = ps[ps.length - 1]
    return first && last ? { name, span: [first.from, last.to], ms: ps.reduce((s, p) => s + p.ms[focus]! - p.ms[ref]!, 0), level: sumLevel(a, 'third', focus, ref) } : null
  })
  const most = of.reduce((x, y) => (y && (!x || Math.abs(y.ms) > Math.abs(x.ms)) ? y : x), null)
  return most && Math.abs(most.ms) >= most.level && ![focus, ref].some((i) => a.spans[i]!.holes.some(([p, q]) => p < most.span[1] && q > most.span[0])) ? most : null
}
