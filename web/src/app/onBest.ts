// SRV-100: what one did otherwise at a corner on one's best lap than usually, measured, as something to do. "Work on the way out" stood where a corner was driven right once: four of
// four new people asked what that meant. It is one's own drive, not a model of the kart (refused: studio/docs/refused-2026-09.md §16), and no gain is promised.
import type { Session } from '../contracts'
import { U } from './format'
import { list, passes } from './runs'

/** Under these it is the same drive: runs.ts, whose figures are of two usual passes; one pass is known half as well. */
const ONSET_M = 5, KMH = 3
export interface Did { /** m later on the brakes; below 0: earlier. */ later: number; /** km/h more at the slowest point, and out of it. */ apex: number; out: number }
export function didAt(s: Session, n: number): Did | null {
  const c = s.corners, k = c?.list.find((x) => x.n === n), best = c?.refLapN
  if (!c || !k || !(c.refDistM > 0)) return null
  const at = [{ enter: k.startDist / c.refDistM, exit: k.endDist / c.refDistM }], [it] = passes(s, { ...s, laps: s.laps.map((l) => (l.n === best ? l : { ...l, clean: false })) }, at, 1), [usual] = passes(s, { ...s, laps: s.laps.filter((l) => l.n !== best) }, at)
  return it && usual ? { later: usual.onset - it.onset, apex: it.apex - usual.apex, out: it.out - usual.out } : null
}
const kmh = (v: number): string => `${Math.round(v * (U.mph ? 0.621371 : 1))} ${U.speed}`, metres = (v: number): string => `~${Math.round(v * U.m)} ${U.dist}`
/** [what was otherwise on the best lap; the same as something to do, for the card]; null: nothing that can be told. */
export const onBest = (s: Session, n: number): [said: string, todo: string] | null => { const d = didAt(s, n); return d && didSays(d, s.corners!.refLapN) }
export function didSays(d: Did, lap: number): [said: string, todo: string] | null {
  const later = d.later >= ONSET_M ? metres(d.later) : '', apex = d.apex >= KMH ? kmh(d.apex) : '', out = d.out >= KMH ? kmh(d.out) : ''
  // Faster out of it by more than at the slowest point, from the same brakes: what is between the two is the throttle. Of 15 made-up drivers with a slow way out those late on the
  // throttle were 6 to 12 km/h better out than there, and those who turned in late were better there.
  if (d.out - d.apex >= KMH && Math.abs(d.later) < ONSET_M) return [`On lap ${lap} you left it ${out} quicker, with ${d.apex < KMH / 2 ? 'no' : 'little'} more speed at the slowest point: be on the throttle sooner, as you were there.`, `Be on the throttle sooner: ${out} more on the way out, as on your best lap`]
  if (!later && !apex) return null
  return [`On lap ${lap} you ${list([later && `braked ${later} later`, apex ? `were ${apex} quicker at the slowest point` : out && `left it ${out} quicker`].filter(Boolean))}. Do that every lap.`,
    `${list([later && `Brake ${later} later`, apex ? `${later ? 'carry' : 'Carry'} ${apex} more at the slowest point` : out && `leave it ${out} quicker`].filter(Boolean))}, as on your best lap`]
}
