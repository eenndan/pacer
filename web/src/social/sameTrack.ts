// Which track here a lap from a file was driven on (WEB-115): by the shape of its outline, never by its name alone. Part of
// lapFile.ts's chunk, on its own so that check.mjs can hold it to every sample track.

import type { LapTrace, Track } from './contracts'

const POINTS = 64
type Shape = Pick<Track, 'name' | 'lengthM' | 'outline'>
/** How far apart two outlines run, from the line on, each about its own middle: the root of the mean square, metres. */
export function apart(a: Shape, b: Shape): number {
  const line = ({ outline: o }: Shape) => {
    const p = Array.from({ length: POINTS }, (_, i) => {
      const s = (i / POINTS) * o.length, j = Math.floor(s), [q, r] = [o[j]!, o[(j + 1) % o.length]!]
      return [q[0] + (r[0] - q[0]) * (s - j), q[1] + (r[1] - q[1]) * (s - j)] as const
    })
    const mid = (c: 0 | 1) => p.reduce((t, v) => t + v[c], 0) / POINTS, x = mid(0), y = mid(1)
    return p.map((v) => [v[0] - x, v[1] - y] as const)
  }
  const p = line(a), q = line(b)
  return Math.sqrt(p.reduce((t, v, i) => t + (v[0] - q[i]![0]) ** 2 + (v[1] - q[i]![1]) ** 2, 0) / POINTS)
}
/** The track here that is the same circuit from the same line, whatever it is called: two people's "My track" are two
 *  tracks, and one circuit is one, or a friend's lap could not be held against one's own. */
export function trackLike<T extends Shape>(t: Shape, all: readonly T[]): T | undefined {
  const same = all.filter((k) => Math.abs(k.lengthM / t.lengthM - 1) < 0.03 && apart(k, t) < 10 + 0.003 * t.lengthM)
  return same.find((k) => k.name.toLowerCase() === t.name.toLowerCase()) ?? same[0]
}
/** The track that has this lap's line, from the same start and the same way round, whatever it is called. */
export const trackOfLine = (t: LapTrace, all: readonly Track[]): Track | undefined =>
  trackLike({ name: '', lengthM: t.lengthM, outline: t.x.slice(0, -1).map((x, i) => [x, t.y[i]!]) }, all)
