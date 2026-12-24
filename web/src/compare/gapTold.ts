// The gap between two laps at one place, as it is told (WEB-238): one rule for the player's pill and for a clip that is saved, so that
// both say the same. Pure, no DOM; compare/check.ts holds it.
import { gap } from '../app/format'
import { atFraction } from '../social/maths'
import { LEVEL_S } from './types'

export interface Told { /** Seconds. */ d: number; is: 'level' | 'ahead' | 'behind'; text: string; /** Who is in front: 0 the first lap, 1 the second; null: level. */ first: 0 | 1 | null }
/** `ta`, `tb`: both laps' seconds at the shared samples. `focus`: whose gap it is; above zero it is behind the other. */
export function gapTold(ta: readonly number[], tb: readonly number[], f: number, focus: 0 | 1, level = LEVEL_S): Told {
  const d = (atFraction(ta, f) - atFraction(tb, f)) * (focus ? -1 : 1), ms = Math.round(d * 1000), is = Math.abs(d) < level || !ms ? 'level' : d < 0 ? 'ahead' : 'behind'
  return { d, is, text: ms ? gap(d) : '0.000', first: is === 'level' ? null : is === 'ahead' ? focus : focus ? 0 : 1 }
}
