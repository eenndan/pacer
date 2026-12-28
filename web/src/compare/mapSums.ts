// What the maps say of the laps, before anything is painted: no page is needed for it.
import type { LapTelemetry } from '../social/contracts'
import { atFraction, deltaTo } from '../social/maths'
import { type Part, partLevel } from './types'

/** Who has each part: an index into `ms`, or null where the quickest two are level. */
export const winners = (parts: readonly Part[], /** Of two laps: parts that are level each, and together not (SRV-104.22). */ runs: readonly { from: number; to: number; ms: number }[] = []): (number | null)[] => parts.map((p, k) => {
  const { ms } = p
  let best = 0
  ms.forEach((v, i) => { if (v < ms[best]!) best = i })
  let next = -1
  ms.forEach((v, i) => { if (i !== best && (next < 0 || v < ms[next]!)) next = i })
  return next >= 0 && Number.isFinite(ms[best]!) && ms[next]! - ms[best]! >= partLevel(p, best, next) ? best : ((r) => (r ? (r.ms > 0 ? 0 : 1) : null))(runs.find((r) => k >= r.from && k <= r.to))
})
/** Seconds the focus lap loses (+) or wins (−) in a part; null while it is the reference or the part is level. */
export const lossIn = (p: Part, focus: number): number | null => { const d = focus ? p.ms[focus]! - p.ms[0]! : 0; return Number.isFinite(d) && Math.abs(d) >= partLevel(p, 0, focus) ? d / 1000 : null }
/** A colour on `ramp` at u, 0..1: one of 24 steps. */
export const mix = (ramp: readonly string[], u: number): string => {
  const p = Math.min(ramp.length - 1.0001, Math.max(0, (Math.round(u * 23) / 23) * (ramp.length - 1))), i = Math.floor(p)
  return `color-mix(in srgb, ${ramp[i]!}, ${ramp[i + 1] ?? ramp[i]!} ${Math.round((p - i) * 100)}%)`
}
/** dΔ/ds, s a metre, over 30 m: where time is being lost or won. */
export function gainRate(lap: LapTelemetry, ref: LapTelemetry): number[] {
  const d = deltaTo(lap, ref), n = d.length - 1, half = Math.max(1, Math.round((15 / ref.lengthM) * n))
  return d.map((_, i) => { const a = Math.max(0, i - half), b = Math.min(n, i + half); return (d[b]! - d[a]!) / (((b - a) / n) * ref.lengthM) })
}
/** One shift for the whole lap, never one a corner: that would hide the difference looked for. */
export function offsetTo(lap: LapTelemetry, ref: LapTelemetry): [number, number] {
  const n = 200
  let dx = 0, dy = 0
  for (let i = 0; i < n; i++) { dx += atFraction(ref.x, i / n) - atFraction(lap.x, i / n); dy += atFraction(ref.y, i / n) - atFraction(lap.y, i / n) }
  return [dx / n, dy / n]
}
