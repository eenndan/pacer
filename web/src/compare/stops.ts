// A corner's brake point, apex and exit: for the player, and for a clip of two laps, which does not load the page (cards/DuoClip.tsx).
import { U, kmh } from '../app/format'
import type { Stop } from './ComparePlayer'
import type { CornerCard } from './types'

/** Where in the corner a lap is slowest: its apex on the track is another place, and by ten metres (SRV-104: readers looked for it by hand). */
function slowest(v: readonly number[], c: CornerCard): number {
  const n = v.length - 1, from = Math.ceil(c.enter * n), to = Math.floor(c.exit * n)
  let k = Math.round(c.apex * n)
  for (let i = from; i <= to; i++) if (v[i]! < v[k]!) k = i
  return k / n
}
/** Where a corner is worth a still of both, and what its card says of each lap there. Both are shown at one place: where the first of the two brakes. */
export function stopsOf(c: CornerCard, [a, b]: readonly [number, number], lengthM: number, /** Of each lap, along the first one: with them there is a stop where the slower of the two is slowest. */ speeds?: readonly (readonly number[])[], /** Of a lap with no brake point there (say.ts noBrakeSays). */ none: (lap: number) => string = () => 'No braking found'): Stop[] {
  const [x, y] = [c.laps[a], c.laps[b]], brakes = [x, y].flatMap((l) => (l && l.brakeM !== null ? [l.brakeM] : [])), both = (say: (l: NonNullable<typeof x>, lap: number) => string): [string, string] => [x ? say(x, a) : '', y ? say(y, b) : '']
  return [
    ...(brakes.length ? [{ name: 'Brake', at: Math.max(0, c.apex - Math.max(...brakes) / lengthM), says: both((l, i) => (l.brakeM === null ? none(i) : `Brakes ~${Math.round(l.brakeM * U.m)} ${U.dist} before apex`)) }] : []),
    ...(speeds ? [{ name: 'Slowest', at: slowest(speeds[(x?.min ?? Infinity) < (y?.min ?? Infinity) ? a : b] ?? speeds[a]!, c), says: both((l) => `Slowest: ${kmh(l.min)} ${U.speed}`) }] : []),
    { name: 'Apex', at: c.apex, says: both((l) => `Slowest: ${kmh(l.min)} ${U.speed}`) },
    { name: 'Exit', at: c.exit, says: both((l) => `Exit at ${kmh(l.exit)} ${U.speed}`) },
  ]
}
