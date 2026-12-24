// A corner's brake point, apex and exit: for the player, and for a clip of two laps, which does not load the page (cards/DuoClip.tsx).
import { U, kmh } from '../app/format'
import type { Stop } from './ComparePlayer'
import type { CornerCard } from './types'

/** Where a corner is worth a still of both, and what its card says of each lap there. Both are shown at one place: where the first of the two brakes. */
export function stopsOf(c: CornerCard, [a, b]: readonly [number, number], lengthM: number): Stop[] {
  const [x, y] = [c.laps[a], c.laps[b]], brakes = [x, y].flatMap((l) => (l && l.brakeM !== null ? [l.brakeM] : [])), both = (say: (l: NonNullable<typeof x>) => string): [string, string] => [x ? say(x) : '', y ? say(y) : '']
  return [
    ...(brakes.length ? [{ name: 'Brake', at: Math.max(0, c.apex - Math.max(...brakes) / lengthM), says: both((l) => (l.brakeM === null ? 'Does not brake here' : `Brakes ~${Math.round(l.brakeM * U.m)} ${U.dist} before apex`)) }] : []),
    { name: 'Apex', at: c.apex, says: both((l) => `Slowest: ${kmh(l.min)} ${U.speed}`) },
    { name: 'Exit', at: c.exit, says: both((l) => `Exit at ${kmh(l.exit)} ${U.speed}`) },
  ]
}
