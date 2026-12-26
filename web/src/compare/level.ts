// Under what difference two people's LAP TIMES are level (WEB-275). The time itself is shown as it was measured and orders every list; only what is
// claimed of two of them (who won, who is ahead, a record beaten) asks here. A part of the lap asks types.ts partLevel. Pure, no DOM, light.
// Two things leave a time open: how unsteady the lap's clock is, which its trace shows to anybody (WEB-275), and how far the GPS wandered over the start line, which only
// the whole recording shows and its page says (openMs, SRV-34). The larger counts, of both laps.
import type { LapTrace } from '../social/contracts'
import { unsteady } from './steady'
import { type CompareAnswer, LEVEL_S, levelOf } from './types'

/** Seconds, by how unsteady the lap's clock is (steady.ts), 0 to 3: twice the σ of the difference of two lap times, measured on laps whose truth is
 *  known (partTruth.ts; web/docs/next/compare.md §9.2). The first is docs/ACCURACY.md's, of a real recording that was timed. */
export const LAP_LEVELS = [LEVEL_S, 0.17, 0.25, 0.5] as const
type Line = Pick<LapTrace, 't' | 'speed' | 'lengthM' | 'logger' | 'openMs'>
const STEPS = 200          // of a post's trace: a lap has one answer, whether its trace is asked or its telemetry, which has four times as many samples
const known = new WeakMap<Line, number>()
/** Of a lap's samples those that its post has. */
export const few = (v: readonly number[]): number[] => { const step = (v.length - 1) / STEPS; return step > 1 && Number.isInteger(step) ? v.filter((_, i) => i % step === 0) : [...v] }
/** How unsteady the clock of a lap is, by the samples its post has. */
export function clockOf(l: Line): number {
  const had = known.get(l)
  if (had !== undefined) return had
  const is = unsteady({ t: few(l.t), speed: few(l.speed), lengthM: l.lengthM, ...(l.logger ? { logger: l.logger } : {}) })
  known.set(l, is)
  return is
}
const graded = (l: Line): number => LAP_LEVELS[clockOf(l)]!
export const asksOf = (l: Line): number => Math.max(graded(l), (l.openMs ?? 0) / 1000)
/** The wander is told to a quarter: so much over a clock's figure is that clock's. */
const NEAR = 1.25
/** For what is said of its parts (SRV-34): its clock, or as poor a one as leaves its time as open as its page says. Where the GPS wandered so do the edges of its corners: part_check.ts. */
export const roughOf = (l: Line): number => { const at = LAP_LEVELS.findIndex((s) => 1000 * NEAR * s >= (l.openMs ?? 0)); return Math.max(clockOf(l), at < 0 ? LAP_LEVELS.length - 1 : at) }
/** SRV-40: and of the parts between two places of the track, neither of them the line, for laps of ONE recording laid without the drift of GPS. Measured on laps whose truth is known, with 2 to
 *  4 m of wander: a corner is known to 55 to 170 ms (2σ), a slow one to 135 to 225, the way between to 40 to 60. The line itself stays where it was timed. Two recordings each have a middle line of
 *  their own, which is off by metres too: theirs gain by half as much, and keep the limits they had. */
const DRIFTLESS = 2
export const roughLess = (l: Line): number => Math.max(clockOf(l), DRIFTLESS)
/** SRV-78: a corner that begins or ends so near the line that no place between them could be matched has what the line was off by in it: it is no corner between two places. On a made-up track with
 *  such a first corner its passes were off by 200 ms (1 sigma), four times as much as elsewhere. m */
const BESIDE_M = 30
export const besideLine = (from: number, to: number, lengthM: number): boolean => Math.min(from, 1 - to) * lengthM < BESIDE_M
/** SRV-78: what one lap of a recording asks for in part `k` against others of it laid without the drift; none: not in this part, or not laid so. `l`: the lap as it was read. */
export function lessAt(a: Pick<CompareAnswer, 'laps' | 'parts' | 'corners'>, i: number, k: number, l: Line & Pick<LapTrace, 'drift'>): number | undefined {
  const p = a.parts[k]!, c = p.corner === undefined ? undefined : a.corners.find((x) => x.part === k), on = a.laps[i]!
  return !c || !l.drift || !on.driftless || besideLine(p.from, p.to, on.lap.lengthM) ? undefined : Math.max(on.filmed ? p.level[i]! : 0, levelOf(c.laps[i]!.min, roughLess(l)))
}
/** SRV-83: two recordings have each a receiver of its own, and what the two lines show of it once laid on each other says how far a place of the one is off on the other: how the distance
 *  between them comes and goes (roamM), and what is left of it (leftM). Set on made-up pairs of drivers (docs/research/two-drivers.md). `placeM`: between two places on the lap; `lineM`: a whole
 *  lap later, at the line; m, 1 sigma. Nothing where they lie as two by steady receivers do, whose limits are LEVELS'. `known`: one of the two recordings says that its own wandered. */
export function offBy({ roamM, leftM }: { roamM: number; leftM: number }, known: boolean): { placeM: number; lineM: number } {
  const share = known ? 1 : Math.min(1, Math.max(0, (roamM - 1) / 0.5)), more = Math.max(0, roamM ** 2 - 1), left = leftM ** 2
  return { placeM: share * Math.sqrt(0.4 * more + 1.4 * left), lineM: share * Math.sqrt(6 * more + 4 * left) }
}
/** What a part between two such places asks for, ms; `v`, `w`: how fast the slower of the two went at its ends, m/s. Twice sigma up to 0.2 s. By 0.4 s it is four times: drivers differ by some
 *  0.15 s in a corner, so by such a receiver most of what is past two is the receiver, and what is told should be there. */
export function apartMs(placeM: number, v: number, w: number): number {
  const two = 2000 * placeM * Math.hypot(1 / Math.max(4, v), 1 / Math.max(4, w))
  return Math.round(two * Math.min(2, Math.max(1, two / 200)))
}
/** And past the poorest clock there are figures for, how many times as much. */
export const beyond = (l: Line): number => Math.max(1, (l.openMs ?? 0) / (1000 * LAP_LEVELS.at(-1)!))
/** What is kept with a lap that is told of without its trace: nothing where it asks for no more than any lap does. */
export const asked = (l: Line): Kept => ({ ...over(graded(l)), ...(l.openMs ? { openMs: l.openMs } : {}) })
export interface Kept { levelS?: number; openMs?: number }
const over = (s: number): { levelS?: number } => (s > LEVEL_S ? { levelS: s } : {})

/** A lap, or what is told of one. */
export interface Timed extends Kept { trace?: Line }
type Some = Timed | null | undefined
const clock = (l: Some): number => l?.levelS ?? (l?.trace ? graded(l.trace) : 0), open = (l: Some): number => (l?.openMs ?? l?.trace?.openMs ?? 0) / 1000
/** Under this many seconds the laps are level: the worst of them decides, so that both sides read the same. */
export const lapLevel = (...laps: readonly Some[]): number => Math.max(LEVEL_S, ...laps.map(clock), ...laps.map(open))
/** Where laps have places: a board, a record, a challenge, a duel, what Activity tells of them. What a lap's own page says of it (openMs) may take from its lead, never lift it
 *  to a quicker one: so of two only the quicker lap's counts, and to say it brings nobody anything. `linesS`: what their two lines show (apart.ts), which anybody can see, counts of both. */
export const placeLevel = (a: Some & { lapTimeS: number }, b: Some & { lapTimeS: number }, linesS = 0): number => Math.max(LEVEL_S, linesS, clock(a), clock(b), open(b.lapTimeS < a.lapTimeS ? b : a))
/** Of two gains, each a lap against the driver's own one before: four times are in it, two pairs of them. The first pair is that of the larger gain: as `placeLevel`, only it is held to what its page says. */
export const gainLevel = (a: readonly [Some, Some], b: readonly [Some, Some], linesA = 0, linesB = 0): number => Math.hypot(Math.max(linesA, lapLevel(...a)), Math.max(LEVEL_S, linesB, ...b.map(clock)))
/** The same as a field, absent where it is LEVEL_S. */
export const levelFor = (...laps: readonly Some[]): { levelS?: number } => over(lapLevel(...laps))
/** Of two laps of one driver's one recording: the clock is the same for both and the times are read as they are, but where the line was crossed is as open as ever. */
export const ownLevel = (...laps: readonly Some[]): number => Math.max(0, ...laps.map(open))
export const placeFor = (...two: Parameters<typeof placeLevel>): { levelS?: number } => over(placeLevel(...two))
/** Of a lap that is told of: what is kept with it, whether that stands beside its trace or not. */
export const keptOf = (l: Timed): Kept => ({ ...over(clock(l)), ...(open(l) ? { openMs: Math.round(1000 * open(l)) } : {}) })
/** The figures are whole milliseconds, and are held against the limit as such. */
export const isLevel = (byS: number, levelS: number = LEVEL_S): boolean => Math.round(1000 * Math.abs(byS)) < Math.round(1000 * levelS)
/** Of two laps of an answer, by their slots. */
export const slotLevel = (a: { asks: readonly number[] }, i = 0, j = 1): number => Math.max(LEVEL_S, a.asks[i] ?? 0, a.asks[j] ?? 0)
