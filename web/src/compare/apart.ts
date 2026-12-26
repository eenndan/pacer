// SRV-83: what the lines of two laps of two recordings show of their two receivers (SRV-83), one way for Compare and for wherever laps have places. Asked of the samples a post has, so that it is one
// answer whether a lap is there in full or as it was posted. Pure, no DOM; the server asks it too. A walk is some 1.6 ms.
import type { LapTrace } from '../social/contracts'
import { shapeOf } from '../social/layouts'
import { type Walked, walk } from '../social/oneRoad'
import { parts } from '../social/sameTrack'
import { few, offBy } from './level'
import { speedInPlace } from './steady'

type Lap = LapTrace
const posted = (l: Lap): Lap => ({ ...l, t: few(l.t), speed: few(l.speed), x: few(l.x), y: few(l.y) })
export interface Apart { walked: Walked; /** Between two places on the lap; and a whole lap later, at the line: m, 1 sigma. */ placeM: number; lineM: number; /** s: under it the two lap times are level by their lines. */ lapS: number }
export function apartBy(one: Lap, two: Lap): Apart {
  const [a, b] = [posted(one), posted(two)], walked = walk(shapeOf(a), shapeOf(b)), off = offBy(walked, !!(a.drift ?? b.drift)), v = speedInPlace(a).speed[0]! + speedInPlace(b).speed[0]!
  return { walked, ...off, lapS: Math.round((4000 * off.lineM) / Math.max(8, v)) / 1000 }
}
/** s, of two laps that were posted; 0: their lines say nothing, or are of two roads. */
export const linesS = (one: Lap, two: Lap): number => { const { walked, lapS } = apartBy(one, two); return parts(walked, 'one') ? 0 : lapS }
