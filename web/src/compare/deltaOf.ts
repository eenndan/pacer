// Apart from the charts (chartDraw.ts): the list of losses draws a line of it too (WEB-348).
import { deltaTo } from '../social/maths'
import type { LapTelemetry } from '../social/contracts'

const memo = new WeakMap<LapTelemetry, WeakMap<LapTelemetry, number[]>>()
/** A lap's Δ to the reference, worked out once. */
export function deltaOf(lap: LapTelemetry, ref: LapTelemetry): number[] {
  let of = memo.get(ref)
  if (!of) memo.set(ref, (of = new WeakMap()))
  let d = of.get(lap)
  if (!d) of.set(lap, (d = deltaTo(lap, ref)))
  return d
}
