// How far a lap's clock is from its own speed (WEB-241): what a shared lap still shows of the receiver that timed it, with nothing about it in the
// file. A camera without GPS9 dates its fixes by the video, a packet a second and up to a tenth of a second late, so the time over each stretch
// comes and goes against the speed the receiver measured there; a poor sky does it too, by moving the places. Pure, no DOM.

import type { LapTelemetry, LapTrace } from '../social/contracts'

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
/** WEB-354: a receiver may file the speed of a fix later than its place, by 0.2 to 0.6 s on a real recording: no time of a lap changes by that, but held against one another the two
 *  read as a poor clock wherever the speed changes. The delay is the one that leaves the least noise. Past TOLD_S it is one, and not chance. */
const LATE_S = [-0.2, 0.9] as const, STEP_S = 0.05, TOLD_S = 0.1, CALM_MS = 6   // so near one another they are of one instant, or no further apart than TOLD_S
type Timed = Pick<LapTrace, 't' | 'speed' | 'lengthM'>
/** The speed that is filed `by` seconds later than each sample; past the lap's end, that at its end. */
function later(t: readonly number[], v: readonly number[], by: number): number[] {
  const last = t.length - 1
  let j = 0
  return t.map((at) => {
    const x = at + by
    if (x <= t[0]!) return v[0]!
    if (x >= t[last]!) return v[last]!
    while (t[j + 1]! < x) j++
    return v[j]! + ((v[j + 1]! - v[j]!) * (x - t[j]!)) / (t[j + 1]! - t[j]! || 1)
  })
}
interface Delay { delayS: number; noiseMs: number }
const known = new WeakMap<Timed, Delay>()
export function delayOf(l: Timed): Delay {
  const had = known.get(l)
  if (had) return had
  let delayS = 0, noiseMs = clockNoise(l)
  const ask = (by: number) => { const ms = clockNoise({ ...l, speed: later(l.t, l.speed, by) }); if (ms < noiseMs) { noiseMs = ms; delayS = by } }
  if (noiseMs > CALM_MS) {
    for (let by = LATE_S[0]; by < LATE_S[1] + STEP_S / 2; by += 2 * STEP_S) ask(by)
    for (const by of [delayS - STEP_S, delayS + STEP_S]) ask(by)
  }
  const is = { delayS, noiseMs }
  known.set(l, is)
  return is
}
const late = (l: Timed): boolean => delayOf(l).delayS > TOLD_S + STEP_S / 2
/** SRV-63: and such a receiver's speed is not only late, it falls too far in a slow corner: on a real recording to 11 km/h where the kart did 40, which no radius it could turn
 *  allows. Its places do not: how far it came from HALF_S before each sample to HALF_S after it is nearer the accelerometer on every lap, and in the slowest of a corner by half. */
const HALF_S = 0.4
function byPlaces({ t, lengthM }: Timed): number[] {
  const last = t.length - 1, end = t[last]!, ds = lengthM / last
  /** Metres into the lap at a time; `j` only goes forward. */
  const place = () => { let j = 0; return (x: number) => { while (j < last - 1 && t[j + 1]! < x) j++; return ds * (j + (x - t[j]!) / (t[j + 1]! - t[j]! || 1)) } }
  const a = place(), b = place()
  return t.map((at) => { const from = Math.max(t[0]!, at - HALF_S), to = Math.min(end, at + HALF_S); return (b(to) - a(from)) / (to - from || 1) })
}
/** The lap with its speed, and what is made of it, where the kart had it (WEB-354): 0.45 s late, a brake point reads some 9 m too near the corner. No time and no place of it changes. */
export function speedInPlace<T extends LapTelemetry>(l: T): T {
  if (l.logger || !late(l)) return l
  return { ...l, speed: byPlaces(l), ...(l.g ? { g: { ...l.g, along: later(l.t, l.g.along, delayOf(l).delayS) } } : {}) }
}
/** 0: steady; 1 to 3: which of them it is past, the delay of the speed left out; with a delay 1 at the least, as a real recording's gyro did not bear out more
 *  (docs/next/compare.md §9.9). Another logger's (WEB-285) is taken for the worst: these limits were measured on GoPro's GPS alone, and
 *  what a file's own clock hides cannot be told from the file. */
export const unsteady = (l: Timed & Pick<LapTrace, 'logger'>): number => {
  if (l.logger) return UNSTEADY_MS.length
  return Math.max(late(l) ? 1 : 0, UNSTEADY_MS.filter((at) => delayOf(l).noiseMs >= at).length)
}
