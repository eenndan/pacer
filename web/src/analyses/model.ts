// A published comparison (WEB-222) in figures: where its notes are and what was measured there. Slot 0 is b, the lap to learn from, and
// every place is on it; slot 1 is a, the learner's. Nothing here is typed by anybody: the page works it out again each time it is opened.
import { U, apartM, kmh, lapTime, hundredths } from '../app/format'
import { barAt, differsAt, lapMs, longerM, lossAt, stretchLevel } from '../compare/say'
import { runName } from '../compare/spread'
import { type Item, rowsOf } from '../compare/walk'
import { type CompareAnswer, type CornerCard, type Span, partLevel } from '../compare/types'
import type { AnalysisNote, Place } from '../community/types'
import { atFraction, fractionAt } from '../social/maths'

export const REF = 0, LAP = 1
type Placed = Pick<AnalysisNote, 'atM' | 'toM'>
export const lengthOf = (cmp: CompareAnswer): number => cmp.laps[REF]!.lap.lengthM
const in1 = (f: number) => Math.min(1, Math.max(0, f))
/** The note's stretch, 0..1 of b; a point begins and ends at one place. */
export const spanOf = (cmp: CompareAnswer, n: Placed): Span => { const m = lengthOf(cmp), f = in1(n.atM / m); return [f, n.toM === undefined ? f : Math.max(f, in1(n.toM / m))] }
export const placeOf = (cmp: CompareAnswer, [from, to]: Span): Place => { const m = lengthOf(cmp), r = (f: number) => Math.round(f * m * 10) / 10; return to - from < 0.002 ? { atM: r(from) } : { atM: r(from), toM: r(to) } }

/** The corner a place belongs to: the one it lies in, else the one that is being braked for there (SRV-104: stopped at the brake point of C2, a note was about "C1 to C2"). */
export const cornerAt = (cmp: CompareAnswer, f: number): CornerCard | undefined => cmp.corners.find((c) => f >= c.enter && f <= c.exit) ?? cmp.corners.find((c) => f < c.enter && f >= c.apex - Math.max(...c.laps.map((l) => l.brakeM ?? 0)) / lengthOf(cmp) - 1e-4)
  ?? cmp.corners.find((c) => f > c.enter - FRAME_M / lengthOf(cmp) && f < c.exit + FRAME_M / lengthOf(cmp))
/** A corner that is chosen begins and ends with whole frames of the film, up to this many metres before it or after it: a note made there was of "C7 to C8", and level. */
const FRAME_M = 1.5
export const cornersIn = (cmp: CompareAnswer, [from, to]: Span): CornerCard[] => { if (to > from) return cmp.corners.filter((c) => c.apex >= from - 1e-6 && c.apex <= to + 1e-6); const c = cornerAt(cmp, from); return c ? [c] : [] }
/** "C4", "C4 to C6", "C4 to C5": what the track calls it. */
export function placeName(cmp: CompareAnswer, n: Placed): string {
  const span = spanOf(cmp, n), cs = cornersIn(cmp, span)
  if (cs.length) return cs.length > 1 ? `C${cs[0]!.n} to C${cs[cs.length - 1]!.n}` : `C${cs[0]!.n}`
  const mid = (span[0] + span[1]) / 2
  return cmp.parts.find((p) => mid >= p.from && mid <= p.to)?.name ?? `${Math.round(n.atM * U.m)} ${U.dist}`
}
/** A note written while the films stand at `f` is of that place (SRV-104: it became the whole corner, and films and story went to its beginning and its exit). What is measured beside it is the corner's all the same. */
export const noteAt = (cmp: CompareAnswer, f: number): Place => ({ atM: Math.round(f * lengthOf(cmp) * 1000) / 1000 })   // to the mm: by a tenth of a metre its clock was another than the films'
/** The clock at a note that is of one place: two of one corner are told apart by it. '': it is of a stretch. */
export const clockAt = (cmp: CompareAnswer, n: Placed & Pick<AnalysisNote, 'drawing'>): string => (n.toM === undefined ? lapTime(atFraction(cmp.laps[REF]!.lap.t, standOf(cmp, n))) : '')
/** Where the films stand for a note. */
export const standOf = (cmp: CompareAnswer, n: Placed & Pick<AnalysisNote, 'drawing'>): number => n.drawing?.at ?? spanOf(cmp, n)[0]

export type Tone = 'gain' | 'loss' | 'level'
/** One measured thing: the learner's figure, the other's, and the difference in words. */
export interface Fact { what: 'Time' | 'Slowest' | 'Brakes' | 'Exit' | 'Speed'; lap: string; ref: string; says: string; tone: Tone }
const tone = (d: number, level: boolean): Tone => (level ? 'level' : d > 0 ? 'loss' : 'gain')
const metres = (m: number) => Math.round(Math.abs(m) * U.m)
const speeds = (what: Fact['what'], lap: number, ref: number, told: number): Fact => {
  const d = Number(kmh(lap)) - Number(kmh(ref))
  return { what, lap: kmh(lap), ref: kmh(ref), says: told && d ? `${Math.abs(d)} ${U.speed} ${d < 0 ? 'slower' : 'quicker'}` : 'level', tone: tone(-told, !told || !d) }
}
/** Rounded as the comparison's sentences are (say.ts): 345 ms is 0.35 in both, which `toFixed` alone makes 0.34 (WEB-306). */
const seconds = (ms: number) => hundredths(ms)
const time = (lapMs: number, refMs: number, under: number): Fact => { const d = lapMs - refMs, level = Math.abs(d) < under; return { what: 'Time', lap: seconds(lapMs), ref: seconds(refMs), says: level ? 'level' : `${d > 0 ? '+' : '−'}${seconds(Math.abs(d))} s`, tone: tone(d, level) } }
export function cornerFacts(cmp: CompareAnswer, c: CornerCard): Fact[] {
  const d = differsAt(cmp, c, LAP, REF), a = c.laps[LAP]!, b = c.laps[REF]!, p = cmp.parts[c.part]!, out = [time(p.ms[LAP]!, p.ms[REF]!, partLevel(p, LAP, REF))]
  out.push(speeds('Slowest', a.min, b.min, d.min))
  const at = (i: 0 | 1): string => { const m = c.laps[i]!.brakeM; const bar = barAt(cmp, c, i); return m === null ? (bar === 'after' ? 'after it' : bar === null ? '–' : 'brief') : `~${metres(m)}` }, longer = longerM(cmp, c, LAP, REF)
  // One of the two alone brakes before the apex: its figure stands, and no difference is made of it.
  if ((a.brakeM === null || b.brakeM === null) && !(a.brakeM === null && b.brakeM === null && barAt(cmp, c, LAP) === null && barAt(cmp, c, REF) === null)) out.push({ what: 'Brakes', lap: at(LAP), ref: at(REF), says: '', tone: 'level' })
  if (a.brakeM !== null && b.brakeM !== null) out.push({ what: 'Brakes', lap: `~${metres(a.brakeM)}`, ref: `~${metres(b.brakeM)}`, says: d.brakeM ? `~${apartM(a.brakeM, b.brakeM)} ${U.dist} ${d.brakeM > 0 ? 'earlier' : 'later'}` : longer ? `~${metres(longer)} ${U.dist} ${longer > 0 ? 'longer' : 'shorter'}` : 'about the same place', tone: 'level' })
  return [...out, speeds('Exit', a.exit, b.exit, d.exit)]
}
/** What was measured where the note is. */
export function factsAt(cmp: CompareAnswer, n: Placed): Fact[] {
  const span = spanOf(cmp, n), cs = cornersIn(cmp, span)
  if (cs.length === 1) return cornerFacts(cmp, cs[0]!)
  const ta = cmp.laps[LAP]!.lap, tb = cmp.laps[REF]!.lap, part = cmp.parts.find((p) => span[0] >= p.from && span[0] <= p.to)
  const [from, to] = span[1] > span[0] ? span : [part?.from ?? 0, part?.to ?? 1], through = (t: readonly number[]) => 1000 * (atFraction(t, to) - atFraction(t, from)), at = (span[0] + span[1]) / 2
  const va = atFraction(ta.speed, at), vb = atFraction(tb.speed, at)
  return [time(through(ta.t), through(tb.t), stretchLevel(cmp, [from!, to!], LAP, REF)), speeds('Speed', va, vb, Math.abs(va - vb) >= 0.5 ? va - vb : 0)]
}

const s2 = (ms: number) => `${seconds(Math.abs(ms))} s`
/** What a comparison is called until its author says otherwise. */
export function titleOf(cmp: CompareAnswer, track: string): string {
  // Never more than the gap (SRV-104): "0.50 s in C2 and C8" stood over a gap of 0.379, as some of it was won back elsewhere.
  const gap = cmp.parts.reduce((s, _, k) => s + lossAt(cmp, k, LAP, REF), 0), lose = rowsOf(cmp, LAP).lose, way = (x: Item | undefined) => !!x && !x.run && !cmp.parts[x.from]!.corner
  // The way between two corners stands alone, and only where it is what the list has first.
  const [one, two] = way(lose[0]) ? [lose[0]!] : lose.filter((x) => !way(x)), name = (x: Item) => (way(x) ? `between ${x.name.replace('Line', 'the line').replace(/line$/, 'the line').replace('the the', 'the').replace(' to ', ' and ')}` : `in ${x.run || x.of ? runName(x) : x.name}`)
  if (Math.abs(gap) < lapMs(cmp, LAP, REF)) return one ? `${s2(one.ms)} lost ${name(one)}, and won back` : `Two laps at ${track}`   // how near they are stands over it (SRV-104.20)
  if (gap < 0) return `${s2(gap)} ahead${one ? `, ${s2(one.ms)} lost ${name(one)}` : ` at ${track}`}`
  if (!one) return `${s2(gap)} at ${track}`
  return two && one.ms + two.ms <= gap ? `${s2(one.ms + two.ms)} ${name(one)} and ${name(two).slice(3)}` : one.ms <= gap ? `${s2(one.ms)} ${name(one)}` : `Most lost ${name(one)}`
}

/** Where the story goes for one note: it comes in at `lead`, slows at `slow`, and holds at `at`. */
export interface Stop { lead: number; slow: number; end: number; at: number; holdS: number }
const LEAD_S = 2.4, SLOW_S = 1.1
export function stopOf(cmp: CompareAnswer, n: AnalysisNote): Stop {
  const { t } = cmp.laps[REF]!.lap, [begin, to] = spanOf(cmp, n), from = Math.min(begin, n.drawing?.at ?? 1), before = (s: number) => fractionAt(t, Math.max(0, atFraction(t, from) - s))
  // Drawn on, it comes to rest where that was drawn, and does not play on past it to come back (SRV-104).
  const stop = Math.min(0.996, n.drawing?.at ?? to), end = Math.max(0.002, stop) /* at the line itself nothing would play up to it */, words = n.text.split(/\s+/).filter(Boolean).length
  return { lead: before(LEAD_S), slow: before(to > from ? 0.3 : SLOW_S), end, at: stop, holdS: Math.min(9, 2.2 + 0.27 * words + (n.mark || n.drawing ? 0.8 : 0)) }
}
/** Both speeds where a note of one place stands, as the films show them there: "62 km/h here, against 74". Two notes of one corner had the same figures, the corner's (SRV-104). '': it is of a stretch. */
export function speedHere(cmp: CompareAnswer, n: Placed & Pick<AnalysisNote, 'drawing'>): string {
  if (n.toM !== undefined) return ''
  const at = standOf(cmp, n), v = (i: 0 | 1) => kmh(atFraction(cmp.laps[i]!.lap.speed, at))
  return `${v(LAP)} ${U.speed} here, against ${v(REF)}`
}
/** What a note is called: a letter, for the two drivers have numbers, and the white 1 on the map was taken for driver 1 by three of three (SRV-104.28). */
export const letterOf = (i: number): string => String.fromCharCode(65 + i)
/** In the lap's order. */
export const inOrder = <T extends Placed>(notes: readonly T[]): T[] => [...notes].sort((a, b) => a.atM - b.atM)

const MIN = 60, HOUR = 3600, DAY = 86400
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, (now - at) / 1000)
  return s < MIN ? 'now' : s < HOUR ? `${Math.floor(s / MIN)} min` : s < DAY ? `${Math.floor(s / HOUR)} h` : s < 7 * DAY ? `${Math.floor(s / DAY)} d` : s < 60 * DAY ? `${Math.floor(s / DAY / 7)} w` : `${Math.floor(s / DAY / 30)} mo`
}
