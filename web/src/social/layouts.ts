// Whether two laps of one's own are of one circuit, from the same line and the same way round (WEB-127): only then does a Δ
// between them say anything. By their shapes, as sameTrack.ts tells a lap file's track. Pure; check.mjs holds it.

import type { LapTrace } from './contracts'
import type { Walked } from './oneRoad'
import { type Known, apart, driftless, parts, together } from './sameTrack'

export interface Shape { lengthM: number; outline: [number, number][] }
/** 'turned': the other way round; 'line': the circuit is one, its timing line is not; 'other': two layouts, or two tracks. */
export type Layouts = 'same' | 'turned' | 'line' | 'other'

const POINTS = 64
type Line = Pick<LapTrace, 'lengthM' | 'x' | 'y' | 'drift'>
/** A lap's own line as a closed outline, from its start; without the drift of GPS where that is known (SRV-55). */
export function shapeOf(lap: Line): Shape {
  const l = driftless(lap), n = l.x.length - 1
  return { lengthM: l.lengthM, outline: Array.from({ length: POINTS }, (_, i) => { const k = Math.round((i * n) / POINTS); return [l.x[k]!, l.y[k]!] }) }
}

const named = (s: Shape) => ({ name: '', ...s })
const from = (s: Shape, k: number): Shape => ({ ...s, outline: [...s.outline.slice(k), ...s.outline.slice(0, k)] })
/** `s` begun where it lies best on `a`. */
function begun(a: Shape, s: Shape): Shape {
  let best = s, least = Infinity
  for (let k = 0; k < s.outline.length; k++) {
    const b = from(s, k), d = apart(named(a), named(b))
    if (d < least) { least = d; best = b }
  }
  return best
}

/** Whether a lap can have been driven on the track it is said to be of (WEB-235): wider than by its shape alone, as two GPS may draw one circuit
 *  differently, and narrower than another circuit. 'turned': the other way round. null: it can. */
export function astray(track: Shape, lap: Line): 'turned' | 'other' | null {
  const s = shapeOf(lap), how = layouts(track, s, 'said')
  return how === 'same' || (how === 'line' && apart(named(track), named(s)) <= 30 + 0.01 * track.lengthM) ? null : how === 'line' ? 'other' : how
}

const CALM_M = 10
const BEND_M = 4   // where the receiver roamed further, a narrow track might be taken for itself the other way round
export function layouts(a: Shape, b: Shape, known: Known = 'shape'): Layouts {
  const [p, q] = [named(a), named(b)], is = together(p, q, known), back = () => named(begun(a, { ...b, outline: [...b.outline].reverse() }))
  if (is) { const turned = is.roamM > BEND_M && together(p, back(), known); return turned && 2 * Math.hypot(turned.leftM, turned.roamM) < Math.hypot(is.leftM, is.roamM) ? 'turned' : 'same' }
  if (Math.abs(a.lengthM / b.lengthM - 1) >= 0.12) return 'other'
  // Begun wherever it lies best, one round track is not far from another: by so much drift nobody can say that it is this one.
  const calm = (w: Walked | null) => !!w && w.roamM < CALM_M
  return calm(together(p, back(), known)) ? 'turned' : calm(together(p, named(begun(a, b)), known)) ? 'line' : 'other'
}
/** How well a drive fits the track it may be of, to choose by where several do (SRV-100): the metres that are left, and far behind them one whose line lies elsewhere, and one that goes the other way
 *  round. Infinity: it is not of it. */
export function offBy(track: Shape, s: Shape): number {
  const how = layouts(track, s, 'said'), w = how === 'same' && together(named(track), named(s), 'said')
  return w ? Math.hypot(w.leftM, w.roamM) : how === 'line' ? 1e3 : how === 'turned' ? 1e4 : Infinity
}
/** Two laps of one recording, and yet their roads part by more than two recordings' may: the receiver, most likely, and it is said beside them. */
export const roadUnsure = (a: Shape, b: Shape): boolean => { const w = together(named(a), named(b), 'one'); return !!w && parts(w, 'shape') }
