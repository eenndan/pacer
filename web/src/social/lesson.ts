// One step of "Learn this lap" (WEB-120): the stretch of the lap around a corner, both laps cut to it, and what was measured
// there in plain words. Pure, no DOM; check.mjs holds it. The figures are cornerWork.ts's. Nothing here says what to do about
// them: a braking distance as advice was measured and refused (studio/docs/refused-2026-09.md §16), as were guesses at a cause.

import { U, apartM, hundredths, kmh, metres } from '../app/format'
import type { Stretch } from './clipSync'
import type { LapTrace } from './contracts'
import { byLoss, differsIn, type CornerRow, type Learner, type Pass } from './learn'
import type { Walk } from './lessonWork'
import { atFraction } from './maths'

const AROUND_M = 12
/** From before either lap brakes for the corner to a little past its exit, as a part of the lap. */
export function stretchOf(r: CornerRow, aM: number): Stretch {
  const brake = Math.max(r.a.brakeM ?? 0, r.b.brakeM ?? 0) / aM, pad = AROUND_M / aM
  return [Math.max(0, Math.min(r.enter, r.apex - brake) - pad), Math.min(1, r.exit + pad)]
}

/** The stretch as a lap of its own: its distance and its clock start at 0. */
export function sliceOf(l: LapTrace, [from, to]: Stretch): LapTrace {
  const n = Math.max(2, Math.ceil((to - from) * (l.t.length - 1)) + 1)
  const cut = (v: number[]) => Array.from({ length: n }, (_, i) => atFraction(v, from + ((to - from) * i) / (n - 1)))
  const t = cut(l.t), speed = cut(l.speed)
  return { lengthM: (to - from) * l.lengthM, t: t.map((v) => v - t[0]!), speed, x: cut(l.x), y: cut(l.y), minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed), ...(l.logger ? { logger: l.logger } : {}), ...(l.openMs ? { openMs: l.openMs } : {}) }
}

/** The corners one of the two laps has no GPS in, its braking included. */
export const blindIn = (r: Stretch, holes: readonly Stretch[]): boolean => holes.some(([a, b]) => a < r[1] && b > r[0])

export const LEARNER: Learner = { is: 'b', name: 'your lap', other: 'this lap' }   // the lap that learns is the reader's
export interface Step extends CornerRow { part: Stretch; blind: readonly [boolean, boolean] }
/** The corners of a walk in the track's order, or the reader's biggest loss first: where a lap has no GPS its loss is not known,
 *  so those come last. */
export function stepsOf(w: Pick<Walk, 'compared' | 'holes'>, aM: number, byTrack: boolean): Step[] {
  const all = w.compared.rows.map((r): Step => {
    const part = stretchOf(r, aM)
    return { ...r, part, blind: [blindIn(part, w.holes.a), blindIn(part, w.holes.b)] }
  })
  if (byTrack) return all
  const sorted = byLoss(all, LEARNER) as Step[], seen = (r: Step) => !r.blind[0] && !r.blind[1]
  return [...sorted.filter(seen), ...sorted.filter((r) => !seen(r))]
}

/** What the reader loses there, first of all. `me`: what their lap is called, or whose lap stands in for it; null: there is none to compare with. */
export function leadOf(r: CornerRow, timeS: number, me: string | null): string {
  if (!me) return `${timeS.toFixed(2)} s from entry to exit.`
  const s = `${hundredths(r.dMs)} s`, you = me === 'you'
  if (Math.abs(r.dMs) < r.levelMs) return `The two laps are level here${Math.abs(r.dMs) < 5 ? '' : `, ${s} apart`}.`
  const who = me[0]!.toUpperCase() + me.slice(1)
  return r.dMs < 0 ? `${who} ${you ? 'lose' : 'loses'} ${s} here.` : `${who} ${you ? 'are' : 'is'} ${s} quicker here.`
}

export interface Fact { what: string; text: string }
/** `timeS`: this lap's, entry to exit. */
export function factsOf(r: CornerRow, timeS: number, me: string | null): Fact[] {
  const is = differsIn(r, 'b')
  const speed = (k: 'entry' | 'min' | 'exit'): string => {
    const a = kmh(r.a[k]), b = kmh(r.b[k]), d = +b - +a
    return `${a} ${U.speed}${me ? `; ${me} ${b}, ${is[k] ? `${Math.abs(d)} ${d > 0 ? 'quicker' : 'slower'}` : 'level'}` : ''}`
  }
  const where = (p: Pass) => (p.brakeM === null ? null : metres(p.brakeM))
  const brakes = (): string => {
    const a = where(r.a), b = where(r.b), its = a ? `from ~${a} before the apex` : 'none found'
    if (!me) return its
    if (!a || !b) return `${its}; ${me}: ${b ? `from ~${b} before it` : 'none found'}`
    const d = is.brakeM
    return `${its}; ${me} from ~${b}, ${!d ? 'about the same place' : `~${apartM(r.b.brakeM, r.a.brakeM)} ${U.dist} ${d > 0 ? 'earlier' : 'later'}`}`
  }
  const time = `${timeS.toFixed(3)} s`
  return [{ what: 'Brakes', text: brakes() }, { what: 'Entry', text: speed('entry') }, { what: 'Slowest', text: speed('min') }, { what: 'Exit', text: speed('exit') },
    { what: 'Time', text: me ? `${time}; ${me} ${(timeS - r.dMs / 1000).toFixed(3)} s` : time }]
}
/** A speed the quicker lap was measured at, where the two are apart. Never a braking point, never a cause (refused, section 16). */
export function aim(row: CornerRow, name: string): string | null {
  if (row.dMs > -row.levelMs) return null
  const is = differsIn(row), by = (['min', 'exit', 'entry'] as const).map((k) => ({ k, d: is[k] })).filter((x) => x.d > 0).sort((p, q) => q.d - p.d)[0]
  if (!by) return null
  const v = `${kmh(row.a[by.k])} ${U.speed}`
  return by.k === 'min' ? `${name} never drops under ${v} here. See how near you get.` : by.k === 'exit' ? `${name} leaves at ${v}. See how near you get.` : `${name} arrives at ${v}. See how near you get.`
}
