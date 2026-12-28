// WEB-289: the one step a debrief offers: the nearest driver here who is truly quicker, in a comparison, or this lap sent to a friend. The social pages'
// modules are asked for when the page is there already.
import { filmAway } from '../analysis/beside'
import { postedOf } from '../social/posted'
import type { LapMedia } from '../social/contracts'
import { store } from './store'

export interface Next {
  film: NonNullable<LapMedia['video']> | null
  /** Who, by how much, and where the two are side by side: at the corner `at`, where they are quicker by its `byS` (SRV-43). null: nobody quicker has a lap that fits here. */
  rival: { name: string; byS: number; href: string; sample: boolean; at?: { n: number; byS: number } } | null
}
/** `corner`: the one that costs the most, as the recording calls it. */
export async function nextOf(n: number, corner: number | null): Promise<Next> {
  const [{ openSlots }, { aimOf }] = await Promise.all([import('../compare/storeLaps'), import('../compare/aim')])
  const mine = (await openSlots(n)).slots[0], s = store.get().session
  return { film: mine?.post.media?.video ?? (s && filmAway(s) ? (await postedOf(s, n))?.media?.video ?? null : null), rival: mine ? await aimOf(mine, corner) : null }
}

const KEY = 'pacer.land'
/** Whether a new recording opens on its debrief: until the driver says otherwise. */
export const landsHere = (): boolean => { try { return localStorage.getItem(KEY) !== 'analysis' } catch { return true } }
export const landHere = (on: boolean): void => { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'analysis') } catch { /* until this page closes */ } }
