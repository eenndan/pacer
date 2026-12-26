// Who of two drivers is ahead, on a track or over all they share: said by the page (Versus.tsx) and counted by the server for a page of them (server/src/few.ts). Pure.
import { lapLevel, type Timed } from '../compare/level'

type Lap = Timed & { lapTimeS: number }
export const apart = (t: { a: Lap; b: Lap }): number => Math.round((t.a.lapTimeS - t.b.lapTimeS) * 1000)
export const levelMs = (t: { a: Lap; b: Lap }): number => 1000 * lapLevel(t.a, t.b)
/** The first, neither, or the second. */
export const ahead = (ms: number, level: number): -1 | 0 | 1 => (Math.abs(ms) < level ? 0 : ms < 0 ? -1 : 1)
/** At how many tracks each is quicker. */
export function score(all: readonly { a: Lap; b: Lap }[]): [number, number] {
  const won = (k: -1 | 1) => all.filter((t) => ahead(apart(t), levelMs(t)) === k).length
  return [won(-1), won(1)]
}
