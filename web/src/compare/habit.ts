// Several passes of one corner against one lap (WEB-284): how many are faster at its slowest point, and quicker through it, by more than GPS can tell.
// They are counted, and nothing more is made of them: no cause, no chance of the next one (refused-2026-09.md §3, §8). Pure, no DOM.
import { type CompareAnswer, type CornerCard, LEVEL_MS, partLevel, type Part } from './types'

/** One lap through one corner. `min`: m/s at its slowest; `ms`: through it, `level`: what it asks for there (types.ts levelOf). */
export interface Went { min: number; ms: number; level: number }
/** The fewest drivers of whom it is said what they agree on. */
export const AGREE = 3

export const byMin = (p: Pick<Went, 'min'>, base: Pick<Went, 'min'>): number => { const d = p.min - base.min; return Math.abs(d) < LEVEL_MS ? 0 : d }
export interface Tally { of: number; faster: number; quicker: number }
export function tally(passes: readonly Went[], base: Went): Tally {
  return {
    of: passes.length, faster: passes.filter((p) => byMin(p, base) > 0).length,
    quicker: passes.filter((p) => base.ms - p.ms >= partLevel({ level: [p.level, base.level] })).length,
  }
}
export const spreadOf = (passes: readonly Pick<Went, 'min'>[]): { lo: number; hi: number; level: boolean } => {
  const v = passes.map((p) => p.min), lo = Math.min(...v), hi = Math.max(...v)
  return { lo, hi, level: hi - lo < LEVEL_MS }
}

/** The fewest further laps of a driver against which one of theirs is called unusual (WEB-306), and by how many times what GPS can tell. */
export const USUAL = { laps: 3, share: 0.75, times: 2 } as const
/** What a driver's other laps do in a corner beside this one: `byMs` is the middle of them less this one (above 0: usually slower), `n` of `of` are off
 *  that way by more than GPS can tell; `once`: all of them. */
export interface Unusual { byMs: number; n: number; of: number; once: boolean }
/** null: too few laps, or this one is as they mostly are. It counts what was driven, and says neither why nor what comes next. */
export function unusual(own: Pick<Went, 'ms' | 'level'>, others: readonly Pick<Went, 'ms' | 'level'>[], ask: { laps: number; share: number; times: number } = USUAL): Unusual | null {
  const of = others.length, mid = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2 }
  if (of < ask.laps) return null
  const byMs = Math.round(mid(others.map((p) => p.ms - own.ms))), way = Math.sign(byMs), n = others.filter((p) => way * (p.ms - own.ms) >= partLevel({ level: [p.level, own.level] })).length
  return n >= ask.share * of && Math.abs(byMs) >= ask.times * partLevel({ level: [mid(others.map((p) => p.level)), own.level] }) ? { byMs, n, of, once: n === of } : null
}
/** "Your pass is a one-off: usually 0.62 s slower, on 7 of 7 other laps". `name`: as the table calls the lap. */
export function unusualSays(name: string, u: Unusual): string {
  const whose = name === 'You' ? 'Your' : `${name}'s`
  return `${whose} pass is ${u.once ? 'a one-off' : 'unusual'}: usually ${(Math.abs(u.byMs) / 1000).toFixed(2)} s ${u.byMs > 0 ? 'slower' : 'quicker'}, on ${u.n} of ${u.of} other laps`
}

const SAME_MS = 5
/** Whether the answer has corner `c` cut where the table has it, by the laps that are in both (`head`: their slots, in the answer's first places). */
const cutAlike = (a: CompareAnswer, c: CornerCard, part: Part, head: readonly number[]): boolean => {
  const k = a.corners.find((x) => x.n === c.n), p = k && a.parts[k.part]
  return !!p && head.every((slot, j) => Math.abs(p.ms[j]! - part.ms[slot]!) <= SAME_MS)
}
export const sameCorners = (a: CompareAnswer, on: CompareAnswer, head: readonly number[]): boolean => on.corners.every((c) => cutAlike(a, c, on.parts[c.part]!, head))
/** Lap `i` of an answer through corner `c` of the table. null: it is not cut as on the table, or the lap has no GPS in it or lies on no line of the track. */
export function passIn(a: CompareAnswer, i: number, c: CornerCard, part: Part, head: readonly number[]): Went | null {
  if (!cutAlike(a, c, part, head)) return null
  const k = a.corners.find((x) => x.n === c.n)!, p = a.parts[k.part]!
  if (!a.laps[i]!.real || a.spans[i]!.holes.some(([f, t]) => f < p.to && t > p.from)) return null
  return { min: k.laps[i]!.min, ms: p.ms[i]!, level: p.level[i]! }
}
