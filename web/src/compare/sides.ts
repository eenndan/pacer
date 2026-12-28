// Apart from PickCorner.tsx, which brings what there is to try with it: the page asks this from the start (SRV-101).
import type { Slot } from './store'

/** Which lap on the table is mine, the one looked at before any other, and whose it is held against. */
export function sides(slots: readonly Slot[], focus: number): { own: number; vs: number } | null {
  const own = slots[focus]?.post.mine ? focus : slots.findIndex((x) => x.post.mine)
  return own < 0 || slots.length < 2 ? null : { own, vs: own ? 0 : focus || 1 }
}
/** Whether one of the two can show the other what to try. Another class or another weather is another way to drive the corner; what a recording was driven in and with nobody said yet. */
export function tryable(slots: readonly Slot[], focus: number): boolean {
  const who = sides(slots, focus), own = who && slots[who.own]!, vs = who && slots[who.vs]!
  return !!own && !!vs && (!!own.local || !!vs.local || (own.post.vehicleClass === vs.post.vehicleClass && own.post.conditions === vs.post.conditions))
}
