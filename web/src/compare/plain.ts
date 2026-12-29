// A lap beside a video that has no telemetry (WEB-286): somebody marks by hand where the kart crosses the line and passes a corner, and between two
// marks the other video is taken to go as my own lap does. What that gives is the place the two are shown at, and the time from one mark to the
// next; no speed, no line, no gap and no rank comes of it. Pure, no DOM; compare/plain_check.ts measures it on laps whose truth is known.
import { atFraction } from '../social/maths'

/** A place to mark, on my lap: `at` 0..1 of it. The line is there twice. */
export interface Spot { id: string; name: string; at: number }
/** `t`: when the picture picked begins, s into the video; `frame`: how long it stands. */
export interface PlainMark { id: string; at: number; t: number; frame: number }

/** What a hand is allowed to miss by, s: an allowance and not a measurement, and the page says so. The line is painted on the road and crossed in
 *  one frame or the next: 1 m at 72 km/h. A corner has no such line, and is matched by eye with my own picture: 2.5 m at 45 km/h. */
export const HAND = { line: 0.05, corner: 0.2 } as const
const handOf = (id: string): number => (id === 'start' || id === 'finish' ? HAND.line : HAND.corner)

export const sorted = (m: readonly PlainMark[]): PlainMark[] => [...m].sort((a, b) => a.at - b.at)
/** Why this place cannot be at `t`; null: it can. */
export function refuse(marks: readonly PlainMark[], spot: Spot, t: number, nameOf: (id: string) => string): string | null {
  for (const m of marks) {
    if (m.id === spot.id) continue
    if (m.at < spot.at && t <= m.t) return `${spot.name} comes after ${nameOf(m.id)}: go further on in the video.`
    if (m.at > spot.at && t >= m.t) return `${spot.name} comes before ${nameOf(m.id)}: go back in the video.`
  }
  return null
}

/** When the video is at the place `f`, by the marks there are: between two of them as my lap goes, beyond them at its own pace (or by the pace
 *  between the outermost two). null: nothing is marked. `lap`: my lap's seconds at equal steps of it. */
export function timeAt(lap: readonly number[], marks: readonly PlainMark[], f: number): number | null {
  const m = sorted(marks), x = atFraction(lap, f)
  if (!m.length) return null
  if (m.length === 1) return m[0]!.t + x - atFraction(lap, m[0]!.at)
  let k = 0
  while (k < m.length - 2 && f > m[k + 1]!.at) k++
  const out = f < m[0]!.at || f > m[m.length - 1]!.at, a = out ? m[0]! : m[k]!, b = out ? m[m.length - 1]! : m[k + 1]!, xa = atFraction(lap, a.at), xb = atFraction(lap, b.at), per = (b.t - a.t) / (xb - xa)
  return f > b.at ? b.t + (x - xb) * per : a.t + (x - xa) * per
}

/** Both videos' seconds at the same `STEPS` places, for the player (social/pairSync.ts), and the part of the lap that lies between marks. */
export interface Paired { ta: number[]; tb: number[]; from: number; to: number }
const STEPS = 2001
/** `film`: my own video's seconds at equal steps of the lap; without one, the lap's own. */
export function paired(lap: readonly number[], film: readonly number[], marks: readonly PlainMark[]): Paired | null {
  const m = sorted(marks)
  if (m.length < 2) return null
  const at = Array.from({ length: STEPS }, (_, i) => i / (STEPS - 1)), from = m[0]!.at, to = m[m.length - 1]!.at
  // Outside the marks nothing is known, and nothing is played: the times stand still there.
  return { ta: at.map((f) => atFraction(film, f)), tb: at.map((f) => timeAt(lap, m, Math.min(to, Math.max(from, f)))!), from, to }
}

/** From one mark to another: the video's seconds, what they may be off by (a frame, and the hand at either end), and mine between the same places. */
export interface Between { from: string; to: string; s: number; off: number; mine: number }
const between = (lap: readonly number[], a: PlainMark, b: PlainMark): Between =>
  ({ from: a.id, to: b.id, s: b.t - a.t, off: Math.max(a.frame, b.frame) + handOf(a.id) + handOf(b.id), mine: atFraction(lap, b.at) - atFraction(lap, a.at) })
/** Mark by mark, and from the first to the last where there are more than two. */
export function times(lap: readonly number[], marks: readonly PlainMark[]): { parts: Between[]; all: Between | null } {
  const m = sorted(marks)
  return { parts: m.slice(1).map((b, i) => between(lap, m[i]!, b)), all: m.length > 2 ? between(lap, m[0]!, m[m.length - 1]!) : null }
}
/** The whole lap by hand, from Start to Finish, beside the other's; `d`: how much slower, s. null: one of the two is not marked. */
export interface Took { s: number; off: number; mine: number; d: number }
export function tookOf(lap: readonly number[], marks: readonly PlainMark[]): Took | null {
  const a = marks.find((m) => m.id === 'start'), b = marks.find((m) => m.id === 'finish')
  if (!a || !b) return null
  const x = between(lap, a, b)
  return { s: x.s, off: Math.ceil(x.off * 100 - 1e-6) / 100, mine: x.mine, d: x.s - x.mine }
}
/** Of the stretches between marks the one where most was lost, and whether that is more than the hand may be off by; null: none is slower. */
export function worst(parts: readonly Between[]): { at: Between; sure: boolean } | null {
  const [at] = [...parts].sort((p, q) => q.s - q.mine - (p.s - p.mine))
  return parts.length > 1 && at && at.s > at.mine ? { at, sure: at.s - at.mine > at.off } : null
}
/** Rounded up: a figure that may be off is never said to be better than it is. */
export const offSays = (s: number): string => `± ${(Math.ceil(s * 100 - 1e-6) / 100).toFixed(2)}`
/** Two marks as far apart as no two laps of one track are: a lap too many, or another place. */
export const strange = (b: Between): boolean => b.s > 1.8 * b.mine || b.s < 0.55 * b.mine

/** So far apart that no <video> can be slowed down or hurried to go with the other (a quarter of the speed, and no slower than a sixteenth). */
export const apart = (b: Between): boolean => b.s > 4 * b.mine || b.s < 0.3 * b.mine

/** The frame on the screen at `t`: the last of `frames` (each one's beginning, s) that has begun. */
export function frameOf(frames: ArrayLike<number>, t: number): number {
  let lo = 0, hi = frames.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (frames[m]! <= t + 1e-6) lo = m; else hi = m - 1 }
  return lo
}
