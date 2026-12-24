// How far a lap's clock is from its own speed (WEB-241): what a shared lap still shows of the receiver that timed it, with nothing about it in the
// file. A camera without GPS9 dates its fixes by the video, a packet a second and up to a tenth of a second late, so the time over each stretch
// comes and goes against the speed the receiver measured there; a poor sky does it too, by moving the places. Pure, no DOM.

import type { LapTrace } from '../social/contracts'

const REACH_S = 1.5       // either side: longer than a packet, shorter than what a slow drift takes
/** On laps whose truth is known (partTruth.ts): GPS9 with a good sky 6 to 10, GPS5 13 to 27, GPS9 with a poor one 9 to 16. A real recording
 *  was at 16 to 73 (WEB-269): past 20, and past 30, what GPS can tell is less again. */
export const UNSTEADY_MS = [12, 20, 30] as const
/** The σ of a lap's clock against the clock its speeds make, over a few seconds, ms. 0: too short to tell. */
export function clockNoise({ t, speed, lengthM }: Pick<LapTrace, 't' | 'speed' | 'lengthM'>): number {
  const n = t.length, ds = lengthM / (n - 1), off = [0], sum = [0, 0], end = t[n - 1]! - REACH_S
  for (let i = 1; i < n; i++) {
    const v = speed[i]! + speed[i - 1]!
    off.push(off[i - 1]! + (v > 1 ? t[i]! - t[i - 1]! - (2 * ds) / v : 0))   // standing, a speed says nothing of time
    sum.push(sum[i]! + off[i]!)
  }
  let a = 0, b = 0, all = 0, many = 0
  for (let i = 0; i < n; i++) {
    while (t[i]! - t[a]! > REACH_S) a++
    while (b < n - 1 && t[b + 1]! - t[i]! <= REACH_S) b++
    if (t[i]! < REACH_S || t[i]! > end) continue
    all += (off[i]! - (sum[b + 1]! - sum[a]!) / (b + 1 - a)) ** 2
    many++
  }
  return many ? 1000 * Math.sqrt(all / many) : 0
}
/** 0: steady; 1 to 3: which of them it is past. Another logger's (WEB-285) is taken for the worst: these limits were measured on GoPro's GPS alone, and
 *  what a file's own clock hides cannot be told from the file. */
export const unsteady = (l: Pick<LapTrace, 't' | 'speed' | 'lengthM' | 'logger'>): number => { if (l.logger) return UNSTEADY_MS.length; const ms = clockNoise(l); return UNSTEADY_MS.filter((at) => ms >= at).length }
