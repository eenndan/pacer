// Whether two laps of one's own are of one circuit, from the same line and the same way round (WEB-127): only then does a Δ
// between them say anything. By their shapes, as sameTrack.ts tells a lap file's track. Pure; check.mjs holds it.

import { apart, trackLike } from './sameTrack'

export interface Shape { lengthM: number; outline: [number, number][] }
/** 'turned': the other way round; 'line': the circuit is one, its timing line is not; 'other': two layouts, or two tracks. */
export type Layouts = 'same' | 'turned' | 'line' | 'other'

const POINTS = 64
/** A lap's own line as a closed outline, from its start. */
export function shapeOf(l: { lengthM: number; x: readonly number[]; y: readonly number[] }): Shape {
  const n = l.x.length - 1
  return { lengthM: l.lengthM, outline: Array.from({ length: POINTS }, (_, i) => { const k = Math.round((i * n) / POINTS); return [l.x[k]!, l.y[k]!] }) }
}

const named = (s: Shape) => ({ name: '', ...s })
const same = (a: Shape, b: Shape) => !!trackLike(named(a), [named(b)])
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

/** Whether a lap can have been driven on the track it is said to be of (WEB-235): wider than `trackLike`, as two GPS may draw one circuit
 *  differently, and narrower than another circuit. 'turned': the other way round. null: it can. */
export function astray(track: Shape, lap: { lengthM: number; x: readonly number[]; y: readonly number[] }): 'turned' | 'other' | null {
  const s = shapeOf(lap)
  if (layouts(track, s) === 'turned') return 'turned'
  return Math.abs(s.lengthM / track.lengthM - 1) > 0.1 || apart(named(track), named(s)) > 30 + 0.01 * track.lengthM ? 'other' : null
}

export function layouts(a: Shape, b: Shape): Layouts {
  if (same(a, b)) return 'same'
  if (Math.abs(a.lengthM / b.lengthM - 1) >= 0.03) return 'other'
  const back: Shape = { ...b, outline: [...b.outline].reverse() }
  return same(a, begun(a, back)) ? 'turned' : same(a, begun(a, b)) ? 'line' : 'other'
}
