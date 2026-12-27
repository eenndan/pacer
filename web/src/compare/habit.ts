// Several passes of one corner against one lap (WEB-284): how many are faster at its slowest point, and quicker through it, by more than GPS can tell.
// They are counted, and nothing more is made of them: no cause, no chance of the next one (refused-2026-09.md §3, §8). Pure, no DOM.
import { hundredths } from '../app/format'
import { type CompareAnswer, type CornerCard, partLevel, type Part, speedLevel } from './types'

/** One lap through one corner. `min`: m/s at its slowest; `ms`: through it, `level`: what it asks for there (types.ts levelOf). */
export interface Went { min: number; ms: number; level: number; /** How unsteady its clock is (steady.ts); none: steady. */ clock?: number; /** paceOf, beside the driver's lap that is asked about; none: as quick as that. */ pace?: number }
/** So many of a driver's laps are asked, and of more an even sample: all the clean laps of nearly any session, a lap being 1.5 ms of the worker's time. The
 *  19 quickest alone made a usual lap unlike the driver's best ones (WEB-319). */
export const LAPS_MOST = 60
/** The fewest drivers of whom it is said what they agree on. */
export const AGREE = 3

/** Under this the slowest speeds of two passes are level, m/s. */
export const minLevel = (p: Pick<Went, 'clock'>, base: Pick<Went, 'clock'>): number => speedLevel({ unsteady: [p.clock ?? 0, base.clock ?? 0] })
export const byMin = (p: Pick<Went, 'min' | 'clock'>, base: Pick<Went, 'min' | 'clock'>): number => { const d = p.min - base.min; return Math.abs(d) < minLevel(p, base) ? 0 : d }
export interface Tally { of: number; faster: number; quicker: number }
export function tally(passes: readonly Went[], base: Went): Tally {
  return {
    of: passes.length, faster: passes.filter((p) => byMin(p, base) > 0).length,
    quicker: passes.filter((p) => base.ms - p.ms >= partLevel({ level: [p.level, base.level] })).length,
  }
}
export const spreadOf = (passes: readonly Pick<Went, 'min' | 'clock'>[]): { lo: number; hi: number; level: boolean } => {
  const v = passes.map((p) => p.min), lo = Math.min(...v), hi = Math.max(...v)
  return { lo, hi, level: hi - lo < speedLevel({ unsteady: passes.map((p) => p.clock ?? 0) }, 0, passes.reduce((w, p, i) => ((p.clock ?? 0) > (passes[w]!.clock ?? 0) ? i : w), 0)) }
}

/** `most` of them, the middle one of each of so many equal shares: of laps sorted by their time, the good and the bad as often as they were driven. (With
 *  the first and the last of all, the worst lap of a session was one of any three, and a pass gone wrong was found less often than one gone well.) */
export const evenly = <T>(v: readonly T[], most: number): T[] => (v.length <= most ? [...v] : Array.from({ length: most }, (_, i) => v[Math.floor(((i + 0.5) * v.length) / most)]!))
const middle = (v: readonly number[]): number => { const s = [...v].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k]! : (s[k - 1]! + s[k]!) / 2 }
/** How long lap `i` takes for what lap `own` does in 1, but for the part asked about: the middle of its other corners, each by how long it is, so that one of
 *  them gone wrong moves nothing. By the corners, as on cold tyres a lap is slow in them and not on the straights; with fewer than three more, by every part. */
export function paceOf(parts: readonly Pick<Part, 'ms' | 'corner'>[], own: number, i: number, but: number): number {
  const rest = parts.filter(({ ms }, k) => k !== but && ms[own]! > 0), corners = rest.filter((p) => p.corner !== undefined), v = (corners.length < 3 ? rest : corners).map(({ ms }) => [ms[i]! / ms[own]!, ms[own]!] as const).sort((x, y) => x[0] - y[0])
  let left = v.reduce((x, y) => x + y[1], 0) / 2
  return v.find((x) => (left -= x[1]) <= 0)?.[0] ?? 1
}

/** The fewest further laps of a driver against which one of theirs is called unusual (WEB-306), and by how many times what GPS can tell. */
export const USUAL = { laps: 3, share: 0.75, times: 2 } as const
/** What a driver's other laps do in a corner beside this one: `byMs` is the middle of them less this one (above 0: usually slower), `n` of `of` are off
 *  that way by more than GPS can tell; `once`: all of them. */
export interface Unusual { byMs: number; n: number; of: number; once: boolean }
/** null: too few laps, or this one is as they mostly are. It counts what was driven, and says neither why nor what comes next. A lap that is slower as a
 *  whole (traffic, tyres, a first lap) is no news in each of its corners: what is left when each other lap is taken at this one's pace has to pass too (WEB-319). */
export function unusual(own: Pick<Went, 'ms' | 'level'>, others: readonly Pick<Went, 'ms' | 'level' | 'pace'>[], ask: { laps: number; share: number; times: number } = USUAL): Unusual | null {
  const of = others.length
  if (of < ask.laps) return null
  const asks = ask.times * partLevel({ level: [middle(others.map((p) => p.level)), own.level] }), by = others.map((p) => p.ms - own.ms), byMs = Math.round(middle(by)), way = Math.sign(byMs)
  const off = (v: readonly number[]): number => (way * middle(v) >= asks ? v.filter((x, i) => way * x >= partLevel({ level: [others[i]!.level, own.level] })).length : 0)
  const n = off(by), least = ask.share * of
  return n && n >= least && off(others.map((p) => p.ms - own.ms * (p.pace ?? 1))) >= least ? { byMs, n, of, once: n === of } : null
}
/** "Your pass is a one-off: usually 0.62 s slower, on 7 of 7 other laps". `name`: as the table calls the lap; `there`: its driver's laps, this one too. */
export function unusualSays(name: string, u: Unusual, there: number): string {
  const whose = name === 'You' ? 'Your' : `${name}'s`
  return `${whose} pass is ${u.once ? 'a one-off' : 'unusual'}: usually ${hundredths(u.byMs)} s ${u.byMs > 0 ? 'slower' : 'quicker'}, on ${u.n} of ${u.of} other laps${there > LAPS_MOST ? `, taken evenly from ${there - 1}` : ''}`
}

export const SAME_MS = 5
/** Whether the answer has corner `c` cut where the table has it, by the laps that are in both (`head`: their slots, in the answer's first places). */
const cutAlike = (a: CompareAnswer, c: CornerCard, part: Part, head: readonly number[]): boolean => {
  const k = a.corners.find((x) => x.n === c.n), p = k && a.parts[k.part]
  return !!p && head.every((slot, j) => Math.abs(p.ms[j]! - part.ms[slot]!) <= SAME_MS)
}
export const sameCorners = (a: CompareAnswer, on: CompareAnswer, head: readonly number[]): boolean => on.corners.every((c) => cutAlike(a, c, on.parts[c.part]!, head))
/** Lap `i` of an answer through corner `c` of the table. null: it is not cut as on the table, or the lap has no GPS in it or lies on no line of the track.
 *  `own`: the lap of the answer whose driver's it is. */
export function passIn(a: CompareAnswer, i: number, c: CornerCard, part: Part, head: readonly number[], own = i): Went | null {
  if (!cutAlike(a, c, part, head)) return null
  const k = a.corners.find((x) => x.n === c.n)!, p = a.parts[k.part]!
  if (!a.laps[i]!.real || a.spans[i]!.holes.some(([f, t]) => f < p.to && t > p.from)) return null
  return { min: k.laps[i]!.min, ms: p.ms[i]!, level: p.level[i]!, ...(a.unsteady[i] ? { clock: a.unsteady[i] } : {}), ...(own === i ? {} : { pace: paceOf(a.parts, own, i, k.part) }) }
}
