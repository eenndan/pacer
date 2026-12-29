// Where a gap lies that no one corner holds (WEB-241): two laps can be apart by more than GPS can miss, and level in every part. Pure.
import { U, apartM, hundredths, kmh } from '../app/format'
import { atFraction } from '../social/maths'
import { slotLevel } from './level'
import { BRAKE_M, type CompareAnswer, type CornerCard, LEVEL_S, type Span, type Through, brakeLevel, partLevel, speedLevel, sumLevel } from './types'

/** What is said, everywhere, of a gap that no one corner holds (WEB-266): a clip, a chat, a duel, a card. A full stop is the sentence's own. */
export const SPREAD = 'Spread over the lap'

/** What a stretch that begins or ends at the line is off by at least: two recordings may have been timed at lines some metres apart (SRV-59). */
const atLine = (a: Pick<CompareAnswer, 'parts'>, from: number, to: number, focus: number, ref: number): number => Math.max(from ? 0 : partLevel(a.parts[0]!, focus, ref), to < a.parts.length - 1 ? 0 : partLevel(a.parts.at(-1)!, focus, ref))
const NTH = ['first', 'middle', 'last'] as const
/** The third of the lap where most of the gap between two laps came, by whole parts; null: in none, or by no more than GPS can tell. */
export function thirdOf(a: Pick<CompareAnswer, 'parts' | 'unsteady'>, focus: number, ref: number): (typeof NTH)[number] | null {
  const by = [0, 0, 0]
  for (const p of a.parts) by[Math.min(2, Math.floor(1.5 * (p.from + p.to)))]! += p.ms[focus]! - p.ms[ref]!
  const gap = by[0]! + by[1]! + by[2]!, all = Math.abs(gap), won = by.map((v) => v * Math.sign(gap)), most = Math.max(...won), k = won.indexOf(most)
  return most >= Math.max(sumLevel(a, 'third', focus, ref), k === 1 ? 0 : atLine(a, k, k ? a.parts.length - 1 : 0, focus, ref)) && most > all / 2 && most <= all ? NTH[k]! : null
}

/** "C3 to C6": which corners are in it; '': none. "The middle third" by itself was looked for by three of three (SRV-104.34). */
const cornersIn = (ps: CompareAnswer['parts']): string => { const c = ps.filter((p) => p.corner), [x, y] = [c[0]?.name, c.at(-1)?.name]; return !x ? '' : x === y ? x : `${x} to ${y}` }
const inThird = (p: { from: number; to: number }, k: number): boolean => Math.min(2, Math.floor(1.5 * (p.from + p.to))) === k
/** The corners of one of them. */
export const cornersOf = (a: Pick<CompareAnswer, 'parts'>, name: (typeof NTH)[number]): string => cornersIn(a.parts.filter((p) => inThird(p, NTH.indexOf(name))))
export interface Third { name: (typeof NTH)[number]; /** Its corners. */ at: string; span: Span; /** + where the focus lap loses. */ ms: number; level: number }
/** The third where the gap between two laps grows the most, whichever way, by more than GPS can tell of a third (WEB-272): what there is to look at
 *  when every part is level. null: in none, or a lap has no GPS there. */
export function widestThird(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Third | null {
  const of = NTH.map((name, k): Third | null => {
    const ps = a.parts.filter((p) => inThird(p, k)), first = ps[0], last = ps[ps.length - 1]
    return first && last ? { name, at: cornersIn(ps), span: [first.from, last.to], ms: ps.reduce((s, p) => s + p.ms[focus]! - p.ms[ref]!, 0), level: Math.max(sumLevel(a, 'third', focus, ref), k === 1 ? 0 : atLine(a, k, k ? a.parts.length - 1 : 0, focus, ref)) } : null
  })
  const most = of.reduce((x, y) => (y && (!x || Math.abs(y.ms) > Math.abs(x.ms)) ? y : x), null)
  return most && Math.abs(most.ms) >= most.level && ![focus, ref].some((i) => a.spans[i]!.holes.some(([p, q]) => p < most.span[1] && q > most.span[0])) ? most : null
}

/** What the focus lap lost in each third with its corners, where it lost in all of them and in none much more than in another; null: not so. One third of three alike is no place where "most" is lost: 0.28, 0.32 and 0.27 s
 *  (SRV-101's 28f77e5d). */
export function alikeIn(a: Pick<CompareAnswer, 'parts' | 'spans'>, focus: number, ref = 0): { ms: number; at: string }[] | null {
  const by = NTH.map((_, k) => { const ps = a.parts.filter((p) => inThird(p, k)); return { ms: ps.reduce((s, p) => s + p.ms[focus]! - p.ms[ref]!, 0), at: cornersIn(ps) } }), ms = by.map((x) => x.ms)
  return [focus, ref].some((i) => a.spans[i]!.holes.length) || Math.min(...ms) <= 0 || Math.max(...ms) > 1.6 * Math.min(...ms) || by.some((x) => !x.at) ? null : by
}

/** What neighbouring parts must come to together to be told, ms, by the worse lap's clock; none by the poorest (WEB-290). Their edges cancel, so a
 *  run is off by its two ends however long it is; but the best of many runs is taken. In 19 of 20 pairs of equal laps the largest run of one sign is
 *  under 0.18, 0.27 and 0.45 s (docs/next/compare.md §9.3). */
export const RUN_MS = [200, 300, 500] as const
const RUN_MOST = 7, RUN_HOLDS = 0.8, RUN_ALONE = 0.6
/** Neighbouring parts, `from` to `to` of a.parts, both in it. `ms`: + where the focus lap loses. */
export interface Run { from: number; to: number; name: string; span: Span; ms: number }
/** Where the time went through several parts together though none of them holds most of it: the shortest run in each stretch of one sign. */
export function runsOf(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Run[] {
  const limit = RUN_MS[Math.max(a.unsteady[focus] ?? 0, a.unsteady[ref] ?? 0)], out: Run[] = []
  if (!limit || focus === ref) return out
  const blind = a.parts.map((p) => [focus, ref].some((i) => a.spans[i]!.holes.some(([x, y]) => x < p.to && y > p.from))), d = a.parts.map((p, k) => (blind[k] ? 0 : p.ms[focus]! - p.ms[ref]!)), sum = (i: number, j: number) => d.slice(i, j + 1).reduce((x, y) => x + y, 0)
  for (let i = 0, end = 0; i < d.length; i = end + 1) {
    const sign = Math.sign(d[i]!)
    end = i
    if (!sign) continue
    while (end + 1 < d.length && d[end + 1]! * sign > 0) end++
    const need = Math.max(limit, RUN_HOLDS * Math.abs(sum(i, end)))
    let best: [number, number] | null = null
    for (let x = i; x < end; x++) for (let y = x + 1; y <= Math.min(end, x + RUN_MOST - 1); y++) {
      const all = Math.abs(sum(x, y)), ps = a.parts.slice(x, y + 1), corners = ps.filter((p) => p.corner).length
      // From a corner to a corner, or one corner with the way to it or from it: what a driver has a name for.
      if (all < Math.max(need, atLine(a, x, y, focus, ref)) || !(corners === 1 || (corners && ps[0]!.corner && ps[ps.length - 1]!.corner))) continue
      if (ps.reduce((s, p, k) => s + (Math.abs(d[x + k]!) >= partLevel(p, focus, ref) ? Math.abs(d[x + k]!) : 0), 0) >= RUN_ALONE * all) continue
      if (!best || y - x < best[1] - best[0] || (y - x === best[1] - best[0] && all > Math.abs(sum(...best)))) best = [x, y]
    }
    if (best) out.push({ from: best[0], to: best[1], name: nameOf(a.parts.slice(best[0], best[1] + 1)), span: [a.parts[best[0]]!.from, a.parts[best[1]]!.to], ms: sum(...best) })
  }
  return out
}
/** What a corner and the way out of it must come to in one row, ms, by the worse lap's clock, and no less than the corner by itself (WEB-333): twice the σ of
 *  that sum. The edge between the two takes from one what it gives the other (docs/next/compare.md §9.8). */
export const OUT_MS = [110, 150, 210, 400] as const
/** A corner told by itself, and the way out of it told by itself: one row, "C2 with the way out". Not why the time went. */
export function outsOf(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Run[] { return pairsOf(a, focus, ref).filter((r) => !r.even) }
/** Lost in a corner and won back on the way out of it, or the other way round, so that GPS cannot tell what is left (SRV-104): a trade, and no loss. By itself C8 was second in the ranking, and all but 0.04 s of it
 *  was back at the line. */
export const tradesOf = (a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Run[] => pairsOf(a, focus, ref).filter((r) => r.even)
/** Not one that is half in parts told together: the list has the two apart then. */
export const wholeIn = (runs: readonly Run[], o: Pick<Run, 'from' | 'to'>): boolean => !runs.some((r) => inRun(r, o.from) !== inRun(r, o.to))
function pairsOf(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref: number): (Run & { even: boolean })[] {
  const limit = OUT_MS[Math.max(a.unsteady[focus] ?? 0, a.unsteady[ref] ?? 0)]!, d = (p: CompareAnswer['parts'][number]) => ([focus, ref].some((i) => a.spans[i]!.holes.some(([x, y]) => x < p.to && y > p.from)) ? 0 : p.ms[focus]! - p.ms[ref]!)
  return focus === ref ? [] : a.parts.flatMap((p, k) => {
    const q = a.parts[k + 1], x = d(p), y = q ? d(q) : 0
    // Told both, and the same way: what they come to is over the limit but where the clock is poor, and then they stay two.
    const even = Math.abs(x + y) < Math.max(limit, partLevel(p, focus, ref))
    return p.corner && q && !q.corner && Math.abs(x) >= partLevel(p, focus, ref) && Math.abs(y) >= partLevel(q, focus, ref) && !(even && x * y > 0)
      ? [{ from: k, to: k + 1, name: outName(p.name), span: [p.from, q.to] as const, ms: x + y, even }] : []
  })
}
/** The same for a map: the figure beside a corner is that of its row in the list. By itself it was another one, a few centimetres from "0.48 s". Not where the one is won and the other lost: a green "C1 and out −0.29" by an orange way out was read three times by three of three (SRV-104.29). */
export const outsOn = (a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): Run[] => { const runs = runsOf(a, focus, ref); return outsOf(a, focus, ref).filter((o) => { const { ms } = a.parts[o.from]!, c = ms[focus]! - ms[ref]!; return c * (o.ms - c) > 0 && wholeIn(runs, o) }) }
export const outName = (corner: string): string => `${corner} with the way out`
export function nameOf(ps: CompareAnswer['parts']): string {
  const cs = ps.filter((p) => p.corner), at = ps.indexOf(cs[0]!)
  return cs.length > 1 ? `${cs[0]!.name} to ${cs[cs.length - 1]!.name}` : at ? `${cs[0]!.name} with the way ${at < ps.length - 1 ? 'in and out' : 'to it'}` : outName(cs[0]!.name)
}
/** In a sentence. */
export const runName = (r: Pick<Run, 'name'>): string => (/ with /.test(r.name) ? r.name : `${r.name} together`)
/** How a corner with its way out adds up, as the corner alone stands beside it with a figure of its own: "0.345 + 0.081 s". In thousandths everywhere: rounded in one place and not in the other, "0.31 + 0.23" stood over "0.306 + 0.236" (SRV-104.37). */
export const addsUp = (allMs: number, cornerMs: number): string => { const c = (ms: number) => Math.round(Math.abs(ms)) * (ms * cornerMs < 0 ? -1 : 1), n = c(cornerMs), y = c(allMs) - n, s = (v: number) => (v / 1000).toFixed(3); return `${s(n)} ${y < 0 ? '−' : '+'} ${s(Math.abs(y))} s` }
/** Whether a name is of a way or of several corners, "C3 to C4", and not of a corner "with the way to it"; and as it stands in a sentence. */
export const isWay = (name: string): boolean => / to /.test(name) && !/ with /.test(name)
export const inWords = (name: string): string => name.replace(/\bline\b/i, 'the line')
export const inRun = (r: Pick<Run, 'from' | 'to'>, part: number): boolean => part >= r.from && part <= r.to
/** The stretch before the line or after it, level by itself and yet a good share of the gap (SRV-63): where GPS places the line has it, so it is neither spread over the lap nor told as
 *  lost there. null: there is none. `ms`: + where the focus lap loses. */
export function lineOf(a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): { ms: number; name: string } | null {
  const gap = a.parts.reduce((s, p) => s + p.ms[focus]! - p.ms[ref]!, 0), last = a.parts.length - 1, runs = runsOf(a, focus, ref)
  const of = [0, last].flatMap((k) => { const p = a.parts[k]!, ms = p.ms[focus]! - p.ms[ref]!, near = a.parts[k ? k - 1 : 1]?.name
    return last && near && !p.corner && Math.abs(ms) < partLevel(p, focus, ref) && ms * gap > 0 && Math.abs(ms) >= LINE_SHARE * Math.abs(gap) && Math.abs(ms) >= LINE_MS && !runs.some((r) => inRun(r, k)) ? [{ ms, name: k ? `between ${near} and the line` : `between the line and ${near}` }] : [] })
  return of.sort((x, y) => Math.abs(y.ms) - Math.abs(x.ms))[0] ?? null
}
const LINE_SHARE = 0.3, LINE_MS = 100
/** What the parts that are level by themselves come to, those told in a run left out, ms: the time that is spread over the lap. */
export const restOf = (a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0, runs = runsOf(a, focus, ref)): number =>
  a.parts.reduce((s, p, k) => { const d = p.ms[focus]! - p.ms[ref]!; return s + (Math.abs(d) >= partLevel(p, focus, ref) || runs.some((r) => inRun(r, k)) ? 0 : d) }, 0)
/** Of a gap that no part of the lap, nor several together, tells of: spread over it, or for the most part in one place that GPS cannot be sure of. "Spread over the lap" stood over a list in which C6 had 0.077 of 0.084 (SRV-104.26). */
export function thinIn(a: Pick<CompareAnswer, 'parts' | 'spans'>, focus: number, ref = 0): [where: string, ms: number, /** From what GPS is sure there, ms. */ from: number] | null {
  const d = a.parts.map((p) => p.ms[focus]! - p.ms[ref]!), gap = d.reduce((s, v) => s + v, 0), k = d.reduce((x, v, i) => (v * gap > 0 && (x < 0 || Math.abs(v) > Math.abs(d[x]!)) ? i : x), -1)
  return k < 0 || Math.abs(d[k]!) <= Math.abs(gap) / 2 || Math.abs(d[k]!) >= partLevel(a.parts[k]!, focus, ref) /* told as it is */ || [focus, ref].some((i) => a.spans[i]!.holes.some(([x, y]) => x < a.parts[k]!.to && y > a.parts[k]!.from)) ? null : [/ to /.test(a.parts[k]!.name) ? `on the way from ${a.parts[k]!.name.replace(/\bline\b/i, 'the line')}` : `in ${a.parts[k]!.name}`, Math.abs(d[k]!), partLevel(a.parts[k]!, focus, ref)]
}
export const thinSays = ([where, ms]: readonly [string, number, number]): string => `${hundredths(ms)} s shows ${where}, too little for GPS to be sure there`
/** In one line of a card, of a gap that no corner and no parts together tell: where it is all the same, by a third of the lap, or that it is spread. */
export const restOn = (a: Pick<CompareAnswer, 'parts' | 'unsteady' | 'spans'>, focus: number, ref = 0): string => { const thin = thinIn(a, focus, ref), third = thin ? null : thirdOf(a, focus, ref); return thin ? thinSays(thin) : third ? `Most of it in the ${third} third` : SPREAD }
/** Within a sentence. */
export const within = (s: string): string => s[0]!.toLowerCase() + s.slice(1)

// From what difference on two laps are told apart, in a corner and on a stretch: here for what shows it without a sentence, for the words of it (say.ts) are ten times as large.
export const LEVEL = Math.round(1000 * LEVEL_S)   // ms: no two laps are told apart under it
/** Under this many ms the two lap times are level. */
export const lapMs = (a: Pick<CompareAnswer, 'asks'>, i = 0, j = 1): number => Math.round(1000 * slotLevel(a, i, j))
/** How the focus lap differs from the reference in a corner, m and m/s; 0 where the difference is too small to be told. `brakeM` above 0: it brakes earlier; the speeds above 0: it is quicker. */
export interface Differs { brakeM: number; entry: number; min: number; exit: number }
/** Two brake points nearer than this, in metres, are about the same place; the speed is the reference's where the earlier of them begins. */
export function brakeLimit(a: Pick<CompareAnswer, 'laps' | 'unsteady'>, c: CornerCard, brakeM: number, focus: number, ref = 0): number {
  const { lap } = a.laps[ref]!
  // Read on the lap that brakes there: laid on the other, one pair had the difference in one order and not in the other (SRV-104.40).
  const own = [focus, ref].map((i) => c.laps[i]!).find((l) => l.brakeM === brakeM)?.onset
  return brakeLevel(a, own ?? atFraction(lap.speed, c.apex - brakeM / a.laps[0]!.lap.lengthM), focus, ref)
}
/** Whether lap `i` brakes at `at` too, and is done with it before the braking (`own`) that is told as the corner's: then it brakes no later than whoever brakes there alone (SRV-104.38). */
const brakesAt = (a: CompareAnswer, i: number, at: number, limitM: number, own: number): boolean => a.spans[i]!.brake.some(([f, t]) => Math.abs(f - at) * a.laps[0]!.lap.lengthM < limitM && t < own)
export function differsAt(a: CompareAnswer, c: CornerCard, focus: number, ref = 0): Differs {
  const f = c.laps[focus]!, r = c.laps[ref]!, level = speedLevel(a, focus, ref), told = (d: number) => (Math.abs(d) >= level ? d : 0)
  let brakeM = 0
  // A dip in the speed at the apex itself is no braking for the corner: set against a real brake point it read "35 m earlier" (WEB-272).
  if (f.brakeM !== null && r.brakeM !== null && Math.min(f.brakeM, r.brakeM) >= BRAKE_M) {
    const d = f.brakeM - r.brakeM, first = Math.max(f.brakeM, r.brakeM), at = c.apex - first / a.laps[0]!.lap.lengthM, [early, late] = d > 0 ? [focus, ref] : [ref, focus]
    // Later by a kart that has slowed already is no later braking (SRV-63): it lifted, or braked for the corner twice, and "earlier" was said of the one that stayed on it.
    if (Math.abs(d) >= brakeLimit(a, c, first, focus, ref) && (c.laps[late]!.first ?? atFraction(a.laps[late]!.lap.speed, at)) > (c.laps[early]!.onset ?? atFraction(a.laps[early]!.lap.speed, at)) - level && !brakesAt(a, late, at, brakeLimit(a, c, first, focus, ref), c.apex - Math.min(f.brakeM, r.brakeM) / a.laps[0]!.lap.lengthM)) brakeM = d
  }
  return { brakeM, entry: told(f.entry - r.entry), min: told(f.min - r.min), exit: told(f.exit - r.exit) }
}
export const over = (holes: readonly Span[], from: number, to: number): boolean => holes.some(([a, b]) => a < to && b > from)
/** Nearer than this, metres, two ends of braking are one place; and the clocks it was measured for (insideTruth.ts, `check -- inside`). */
export const LONGER_M = 10
const LONGER_CLOCKS = 3
/** Metres that the focus lap brakes on for after the reference has stopped (under 0: the other way round), where both begin at about one place; 0: not told. */
export function longerM(a: Pick<CompareAnswer, 'laps' | 'unsteady' | 'spans'>, c: CornerCard, focus: number, ref = 0): number {
  const f = c.laps[focus]!, r = c.laps[ref]!, from = c.apex - Math.max(f.brakeM ?? 0, r.brakeM ?? 0) / a.laps[0]!.lap.lengthM
  if (f.brakeM === null || r.brakeM === null || f.offM === null || r.offM === null || Math.max(a.unsteady[focus] ?? 0, a.unsteady[ref] ?? 0) >= LONGER_CLOCKS) return 0
  // `differsAt` tells no difference of two brake points that are far apart either, where the later kart had slowed already: those are not one place (SRV-104: "15 m longer", of a braking that was 4 m longer).
  if (Math.abs(f.brakeM - r.brakeM) >= brakeLimit(a, c, Math.max(f.brakeM, r.brakeM), focus, ref)) return 0
  if ([focus, ref].some((i) => over(a.spans[i]!.holes, from, c.apex))) return 0
  // As far apart as the two are shown: 17 and 6 are 11, though 11.6 were measured.
  return Math.abs(r.offM - f.offM) >= LONGER_M ? (Math.round(r.offM * U.m) - Math.round(f.offM * U.m)) / U.m : 0
}
/** How far apart two speeds are, of the figures as they are shown (SRV-55): one difference is one number wherever it stands on the page. */
export const slower = (f: number, r: number): number => Math.abs(Number(kmh(f)) - Number(kmh(r)))
/** The first difference that goes with a loss, of the lap that is slower there (`f`) against the other, a few words: "brakes ~9 m earlier"; '': none can be told. One place for it: Compare, a card, a message and the lap's page give the same one (SRV-97.37). */
/* Of `longer` only whether and which way: a page keeps it, and the unit may be another by then. */
export function reasonOf(d: Differs, longer: number, f: Pick<Through, 'entry' | 'min' | 'exit' | 'brakeM' | 'offM'>, r: typeof f): string {
  if (d.brakeM > 0) return `brakes ~${apartM(f.brakeM, r.brakeM)} ${U.dist} earlier`
  // What was done comes before what came of it (SRV-104): "12 km/h slower" stood first, and the 12 m longer on the brake far below.
  if (longer > 0) return `on the brakes ~${apartM(f.offM, r.offM)} ${U.dist} longer`
  for (const [k, where] of [['min', 'at the slowest point'], ['exit', 'on the way out'], ['entry', 'on the way in']] as const) if (d[k] < 0) return `${slower(f[k], r[k])} ${U.speed} slower ${where}`
  return ''
}
export const isYou = (name: string) => name.toLowerCase() === 'you'
export const is = (name: string) => (isYou(name) ? 'are' : 'is')
export const does = (name: string, verb: string) => (isYou(name) ? verb : `${verb}s`)
/** One corner of two laps, the quicker one first: how that differs from the other, and how long the slower one is on the brakes after it (`longerM`). */
interface Two { d: Differs; longer: number; q: Pick<Through, 'entry' | 'min' | 'exit' | 'brakeM' | 'offM'>; s: Two['q'] }
/** What is true of the quicker lap in every one of the corners, at most two things: of Compare's sentences and of the one line under the pages' table. */
export function sharedOf(cs: readonly Two[], name: string): string[] {
  const span = (v: number[]) => { const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? `${lo}` : `${lo}–${hi}` }, by = (k: 'entry' | 'min' | 'exit') => span(cs.map(({ q, s }) => slower(q[k], s[k]))), all = (k: keyof Differs) => cs.every(({ d }) => d[k] > 0), said: string[] = []
  if (!cs.length) return said
  for (const [sign, word] of [[-1, 'later'], [1, 'earlier']] as const) if (cs.every(({ d }) => sign * d.brakeM > 0)) said.push(`${does(name, 'brake')} ~${span(cs.map(({ q, s }) => apartM(q.brakeM, s.brakeM)))} ${U.dist} ${word}`)
  if (!said.length && cs.every((c) => c.longer > 0)) said.push(`${is(name)} done with the brakes ~${span(cs.map(({ q, s }) => apartM(q.offM, s.offM)))} ${U.dist} sooner`)
  const min = all('min')
  if (min) said.push(`${is(name)} ${by('min')} ${U.speed} quicker at the slowest point`)
  if (said.length < 2 && all('exit')) said.push(min ? `${by('exit')} on the way out` : `${is(name)} ${by('exit')} ${U.speed} quicker on the way out`)
  if (!said.length && all('entry')) said.push(`${is(name)} ${by('entry')} ${U.speed} quicker on the way in`)
  return said
}
/** Under this many ms two laps are level on a stretch: as in the part it touches that is known the least. */
export const stretchLevel = (a: Pick<CompareAnswer, 'parts' | 'asks'>, [from, to]: Span, i: number, j: number): number =>
  Math.max(from <= 0 && to >= 1 ? lapMs(a, i, j) : LEVEL, ...a.parts.filter((p) => (p.from + p.to) / 2 >= from && (p.from + p.to) / 2 <= to).map((p) => partLevel(p, i, j)))
