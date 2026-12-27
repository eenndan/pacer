// SRV-90: what road.ts does on the page, for Node: the laps of one recording on the road their camera felt, and two of them compared with and without it. Used by motion_check.ts on
// made-up recordings (motionTruth.ts) and by scripts/motion-real.mts on a real one. Test code.
import { interp } from '../analysis/lag'
import type { LapTelemetry } from '../social/contracts'
import { type Moved, type OnRoad, onRoad, roadSteps } from './motion'
import { posted } from './onRoad'
import { type CompareAnswer, partLevel } from './types'
import { compareMany } from './work'

export interface RoadLap { tele: LapTelemetry; /** When it was at each sample, on the sensor's clock. */ at: ArrayLike<number> }
const metres = (l: LapTelemetry): number[] => l.t.map((_, k) => (k / (l.t.length - 1)) * l.lengthM)
export function roadsFor(mv: Moved, laps: readonly RoadLap[], only?: number): (OnRoad | null)[] {
  const mid = laps.length >> 1, ref = laps[mid]!.tele, refM = metres(ref), steps = roadSteps(refM)
  const on = laps.map(({ tele }, i) => { const l = i === mid ? null : compareMany({ laps: [ref, tele], ref: 0, outline: [], one: true }).laps[1]!; return i === mid ? steps : l!.real ? interp(steps, refM, l!.warp.map((w) => w * tele.lengthM)) : null })
  return onRoad(mv, laps.map(({ tele, at }) => ({ m: metres(tele), at })), mid, on, only)
}
export interface Film { cm: number[]; sd: number[] }
/** `by`: the films alone, as today; `both`: with the road, null where it was felt in no corner. */
export function withRoad(plain: CompareAnswer, x: LapTelemetry, y: LapTelemetry, a: OnRoad, b: OnRoad, film: Film, outline: [number, number][] = []): { by: CompareAnswer; both: CompareAnswer | null; /** As it goes with a post. */ small?: string } {
  const ask = { laps: [x, y], ref: 0, outline, one: true as const }, f = posted(a, b, x, y, plain.laps[1]!.warp, film, plain.corners)
  return { by: compareMany({ ...ask, film: [null, film.cm], unsure: [null, film.sd] }), both: f && compareMany({ ...ask, film: [null, f.cm], unsure: [null, f.sd], sure: [null, f.sure!] }), small: f?.small }
}
/** Of corners [what is shown is off by, the limit it is told under, what is true], ms: true losses of so many ms that are told, and what is told that was not so by half. */
export type Seen = readonly [off: number, level: number, truth: number]
export const toldOf = (all: readonly Seen[], ms: number): number => all.reduce((s, [off, level]) => s + +(ms + off >= level) + +(ms - off >= level), 0) / (2 * Math.max(1, all.length))
export const notSo = (all: readonly Seen[]): number => all.filter(([off, level, truth]) => { const shown = truth + off; return Math.abs(shown) >= level && truth * Math.sign(shown) < Math.abs(shown) / 2 }).length
export const limitOf = (a: CompareAnswer, k: number): number => partLevel(a.parts[k]!)
