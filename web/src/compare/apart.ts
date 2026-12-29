// SRV-83: what the lines of two laps of two recordings show of their two receivers (SRV-83), one way for Compare and for wherever laps have places. Asked of the samples a post has, so that it is one
// answer whether a lap is there in full or as it was posted. Pure, no DOM; the server asks it too. A walk is some 1.6 ms.
import type { LapTrace } from '../social/contracts'
import { shapeOf } from '../social/layouts'
import { type Walked, walk } from '../social/oneRoad'
import { parts } from '../social/sameTrack'
import { speedInPlace } from './steady'

const STEPS = 200          // of a post's trace: a lap has one answer, whether its trace is asked or its telemetry, which has four times as many samples
/** Of a lap's samples those that its post has. */
export const few = (v: readonly number[]): number[] => { const step = (v.length - 1) / STEPS; return step > 1 && Number.isInteger(step) ? v.filter((_, i) => i % step === 0) : [...v] }
/** SRV-83: two recordings have each a receiver of its own, and what the two lines show of it once laid on each other says how far a place of the one is off on the other: how the distance
 *  between them comes and goes (roamM), and what is left of it (leftM). Set on made-up pairs of drivers (docs/research/two-drivers.md). `placeM`: between two places on the lap; `lineM`: a whole
 *  lap later, at the line; m, 1 sigma. Nothing where they lie as two by steady receivers do, whose limits are LEVELS'. `known`: one of the two recordings says that its own wandered. */
export function offBy({ roamM, leftM }: { roamM: number; leftM: number }, known: boolean): { placeM: number; lineM: number } {
  const share = known ? 1 : Math.min(1, Math.max(0, (roamM - 1) / 0.5)), more = Math.max(0, roamM ** 2 - 1), left = leftM ** 2
  return { placeM: share * Math.sqrt(0.4 * more + 1.4 * left), lineM: share * Math.sqrt(6 * more + 4 * left) }
}

/** s: no two lines leave more open than this, and laps further apart are not asked. Of 316 made-up pairs with both receivers under a poor sky (4 and 8 m of wander) one was truly off by more, 2.05; a
 *  line that somebody made to wander by 15 m, which passes for the track, would leave 3 s and more open (SRV-97.3). */
export const FAR_S = 2

type Lap = LapTrace
const posted = (l: Lap): Lap => ({ ...l, t: few(l.t), speed: few(l.speed), x: few(l.x), y: few(l.y) })
export interface Apart { walked: Walked; /** Between two places on the lap; and a whole lap later, at the line: m, 1 sigma. */ placeM: number; lineM: number; /** s: under it the two lap times are level by their lines. */ lapS: number }
/** What a lap is asked for each time it is held against another: a board holds one against dozens, and to lay out its line was half of it (SRV-100). */
const asOne = new WeakMap<Lap, { shape: ReturnType<typeof shapeOf>; v: number }>()
function ready(l: Lap) {
  let is = asOne.get(l)
  if (!is) { const p = posted(l); asOne.set(l, is = { shape: shapeOf(p), v: speedInPlace(p).speed[0]! }) }
  return is
}
export function apartBy(one: Lap, two: Lap): Apart {
  const [a, b] = [ready(one), ready(two)], walked = walk(a.shape, b.shape), off = offBy(walked, !!(one.drift ?? two.drift)), v = a.v + b.v
  return { walked, ...off, lapS: Math.min(FAR_S, Math.round((4000 * off.lineM) / Math.max(8, v)) / 1000) }
}
/** s, of two laps that were posted; 0: their lines say nothing, or are of two roads. */
export const linesS = (one: Lap, two: Lap): number => { const { walked, lapS } = apartBy(one, two); return parts(walked, 'one') ? 0 : lapS }

/** What a lap is told with of others beside it, by their ids, s: where one or both come without their line (server/src/between.ts). */
export interface Besides { beside?: Record<string, number> }
type One = Besides & { id?: string; lapTimeS?: number; trace?: object }
const MOST = 2000, byIds = new Map<string, number>(), byLines = new WeakMap<object, WeakMap<object, number>>()
export const twoOf = (a: string, b: string): string => (a < b ? `${a} ${b}` : `${b} ${a}`)
/** A lap's line never changes, so what was found of two holds while the page is open. */
export function keepLines(a: string, b: string, s: number): number {
  byIds.set(twoOf(a, b), s)
  if (byIds.size > MOST) byIds.delete(byIds.keys().next().value!)
  return s
}
const shown = new Map<string, object>()
/** The line of a lap that is told of without it from here on. In the page alone: a server has no store of its own to keep them in. */
export function showLine(id: string, trace: object | undefined): void {
  if (!trace || shown.get(id) === trace) return
  shown.delete(id)
  shown.set(id, trace)
  if (shown.size > MOST) shown.delete(shown.keys().next().value!)
}
const drawn = (l: One): Lap | undefined => { const t = (l.trace ?? (l.id === undefined ? undefined : shown.get(l.id))) as Partial<Lap> | undefined; return t?.x?.length && t.y?.length && t.t && t.speed ? t as Lap : undefined }
/** Whether what their lines say of two laps can be said at once. */
export const knownLines = (a: One, b: One): boolean => told(a, b) !== undefined || !!(drawn(a) && drawn(b))
/** A lap that nobody posted is called by its recording and number (storeLaps.ts), and the next recording that is opened has the same names: its line is what it is known by. */
const own = (id: string | undefined): boolean => id === undefined || /^(open-|~|rec:)/.test(id)
/** Of one recording, so of one receiver: what two lines show of two says nothing of them, and Compare has another rule. */
const ofOne = (a: One, b: One): boolean => { const of = (id = ''): string => (id.startsWith('open-') ? 'open' : id.startsWith('rec:') ? id.split('.')[0]! : ''); return !!of(a.id) && of(a.id) === of(b.id) }
const told = (a: One, b: One): number | undefined => (!own(a.id) && !own(b.id) ? a.beside?.[b.id!] ?? b.beside?.[a.id!] ?? byIds.get(twoOf(a.id!, b.id!)) : undefined)
/** s: under it two laps are level by their lines, wherever they stand beside each other (SRV-97.1); 0: these say nothing, or are not at hand. Worked out once a pair, some 2 ms. `farS`: as `lined` has it. */
export function linesOf(a: One, b: One, farS = FAR_S): number {
  const was = told(a, b)
  if (was !== undefined) return was
  const [p, q] = [drawn(a), drawn(b)]
  if (!p || !q || p === q || (a.id !== undefined && a.id === b.id) || ofOne(a, b) || Math.abs((a.lapTimeS ?? p.t.at(-1)!) - (b.lapTimeS ?? q.t.at(-1)!)) >= farS) return 0
  // In one order, as the server has them, so that both say one thing.
  if (!own(a.id) && !own(b.id)) return keepLines(a.id!, b.id!, a.id! < b.id! ? linesS(p, q) : linesS(q, p))
  const had = byLines.get(p)?.get(q) ?? byLines.get(q)?.get(p)
  if (had !== undefined) return had
  const s = linesS(p, q)
  if (!byLines.has(p)) byLines.set(p, new WeakMap())
  byLines.get(p)!.set(q, s)
  return s
}
