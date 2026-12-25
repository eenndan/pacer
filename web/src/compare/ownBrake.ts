// Where each lap begins to brake for a corner, at its OWN place, and the places a few metres either side (WEB-281). Pure: check.ts holds it.
import { BRAKE_M } from './say'
import type { Slot, Studio } from './store'
import type { CompareAnswer, CornerCard } from './types'

/** Metres between the small pictures: what GPS leaves open at the least. */
export const STEP_M = BRAKE_M
export interface OwnBrake { /** Metres before the apex. */ m: number; /** Metres after the brake point (before it: under 0), and that place, 0..1 of the reference. */ frames: { off: number; f: number }[] }
/** null: no braking was found for it. A dip in the speed at the apex itself is none (say.ts). */
export function ownBrake(a: Pick<CompareAnswer, 'laps'>, c: CornerCard, i: number): OwnBrake | null {
  const m = c.laps[i]?.brakeM ?? null, long = a.laps[0]!.lap.lengthM
  if (m === null || m < BRAKE_M) return null
  return { m, frames: [-2, -1, 0, 1, 2].map((k) => ({ off: k * STEP_M, f: c.apex + (k * STEP_M - m) / long })).filter((x) => x.off === 0 || (x.f >= 0 && x.f <= 1)) }
}
/** There is something to see: a lap with a film, or with one on its way, that brakes there. */
export const hasOwn = (a: CompareAnswer, c: CornerCard, slots: readonly Slot[]): boolean => slots.some((x, i) => !!x.post.media && x.post.media.state !== 'failed' && i < a.laps.length && !!ownBrake(a, c, i))
export const showOwn = (st: Studio, c: CornerCard): void => void import('./OwnBrakes').then((m) => m.openOwnBrakes(st, c), console.error)
