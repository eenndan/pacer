// Which track here a lap from a file was driven on (WEB-115): by the shape of its outline, never by its name alone. Part of
// lapFile.ts's chunk, on its own so that check.mjs can hold it to every sample track.

import type { LapTrace, Track } from './contracts'
import { type Walked, walk } from './oneRoad'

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
/** SRV-40: the lap where the kart was, less the drift that came with it (LapTrace.drift). */
export function driftless<T extends Pick<LapTrace, 'x' | 'y' | 'drift'>>(l: T): T {
  const { drift: d } = l
  if (!d) return l
  const last = l.x.length - 1, m = d.length / 2 - 1, less = (v: readonly number[], c: 0 | 1) => v.map((p, i) => { const u = (i * m) / last, k = Math.min(m - 1, Math.floor(u)), a = d[2 * k + c]!; return p - (a + (u - k) * (d[2 * k + 2 + c]! - a)) / 10 })
  return { ...l, x: less(l.x, 0), y: less(l.y, 1), drift: undefined }
}

/** SRV-55: how far the road of two laps may seem to part, m, and a metre more for each that the receiver roamed between them. Of made-up laps of one road
 *  none was past the first, by a drift of up to 16 m, and a chicane of 14 m to the side was. `said`: the lap is said to be of this track. `one`: both are of
 *  one recording, and there a wrong yes with a word is better than a wrong no: past it the kart was somewhere else. */
const APART = { shape: 6, said: 9, one: 18 } as const
export type Known = keyof typeof APART
/** No receiver roams further, m: of the real recording's 1326 pairs none by over 11, by 16 m of drift made up none by over 18; and of that so much counts for the road. */
const ROAM_M = 24, COUNTS_M = 17
/** And what is left between them over the whole lap, m (SRV-100): a corner may be driven otherwise, not every one of them. Of 64 620 pairs of made-up circuits, all begun alike,
 *  270 passed for one without it and 52 do with it; of 1784 pairs of one road 3 are lost, all by a drift of 12 to 16 m. Within one recording it is not asked. */
const LEFT_M = { shape: 6, said: 7, one: Infinity } as const
/** Where a lap begins is a place on the track within so many metres, and what the receiver roamed. */
const LINE_M = 26
/** No two laps of one road are further from each other than this in length, or at equal shares of it: 7 % and 27 m, of 1326 real pairs. */
const near = (a: Shape, b: Shape): boolean => Math.abs(a.lengthM / b.lengthM - 1) < 0.12 && apart(a, b) < 40 + 0.01 * a.lengthM
export const parts = (w: Walked, known: Known): boolean => w.roamM > ROAM_M || w.leftM > LEFT_M[known] || w.roadM > APART[known] + Math.min(COUNTS_M, w.roamM)
/** The two walked together, where they are of one road from one line; null: they are not. */
export function together(a: Shape, b: Shape, known: Known = 'shape'): Walked | null {
  if (!near(a, b)) return null
  const w = walk(a, b)
  return parts(w, known) || w.lagM > LINE_M + w.roamM ? null : w
}
/** The track here that is the same circuit from the same line, whatever it is called: two people's "My track" are two
 *  tracks, and one circuit is one, or a friend's lap could not be held against one's own. Of several, the one of that name, else the nearest. */
export function trackLike<T extends Shape>(t: Shape, all: readonly T[]): T | undefined {
  const same = all.flatMap((k) => { const w = together(k, t); return w ? [{ k, by: Math.hypot(w.leftM, w.roamM) }] : [] }).sort((p, q) => p.by - q.by)
  return (same.find(({ k }) => k.name.toLowerCase() === t.name.toLowerCase()) ?? same[0])?.k
}
/** The track that has this lap's line, from the same start and the same way round, whatever it is called. */
export const trackOfLine = (t: LapTrace, all: readonly Track[]): Track | undefined => {
  const { x, y } = driftless(t)
  return trackLike({ name: '', lengthM: t.lengthM, outline: x.slice(0, -1).map((v, i) => [v, y[i]!]) }, all)
}
