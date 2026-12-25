// One pass of a corner, played beside the reference (WEB-333): its lap takes a place on the table, so that the films, the map, the charts and every figure
// are of the two by the comparison itself, and the address says it. The next pass takes its place.
import { store as app } from '../app/store'
import { toast } from '../kit/toast'
import { reducedMotion } from '../kit/theme'
import { tokenOf } from '../social/mine'
import { awaits } from './CompareStage'
import type { Pass } from './passes'
import { type Slot, type Studio } from './store'
import { slotOf } from './storeLaps'
import { type CornerCard, MAX_LAPS } from './types'

/** Its film is here. Of a recording's own lap: while that recording is open, with its files. */
export function filmed(p: Pass): boolean {
  const { session, files } = app.get()
  return p.key.startsWith('open-') ? files.length > 0 : p.key.startsWith('rec:') ? files.length > 0 && !!session && p.key.startsWith(`rec:${tokenOf(session)}.`) : awaits(p.post)
}
/** The slots with this lap among them, and its place; the reference and the lap whose losses are listed stay. */
export function seated(slots: readonly Slot[], focus: number, x: Slot): { slots: Slot[]; focus: number; at: number } {
  const own = slots[focus], had = slots.findIndex((y) => y.key === x.key)
  if (had >= 0) return { slots: [...slots], focus, at: had || focus }   // the reference plays in every pair
  const all = slots.filter((y, i) => !y.pass || i === 0 || i === focus)
  while (all.length >= MAX_LAPS) all.splice(all[all.length - 1] === own ? all.length - 2 : all.length - 1, 1)
  all.push({ ...x, pass: true })
  return { slots: all, focus: Math.max(1, all.indexOf(own!)), at: all.length - 1 }
}
export async function playPass(st: Studio, c: CornerCard, key: string): Promise<void> {
  const was = st.s.slots.map((x) => x.key).join(' '), x = st.s.slots.find((y) => y.key === key) ?? await slotOf(key)
  if (st.s.slots.map((y) => y.key).join(' ') !== was) return   // other laps meanwhile
  if (!x) return void toast('That lap is not here any more', { bad: true })
  const to = seated(st.s.slots, st.s.focus, x)
  if (to.slots.length !== st.s.slots.length || to.slots.some((y, i) => y.key !== st.s.slots[i]!.key)) {
    st.setSlots(to.slots, to.focus)
    if (st.s.slots[to.at]?.key !== key) return   // it does not fit beside the reference: that was said
    st.set({ pair: [0, to.at], loop: true, rate: 0.5 })
    // Played when the laps are laid on one another: the corner is that one's then.
    st.want(`c${c.n}`)
    st.start = !reducedMotion()
  } else {
    st.set({ pair: [0, to.at] })
    st.select(c.part)
  }
  document.querySelector('.cs-stage')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
}
