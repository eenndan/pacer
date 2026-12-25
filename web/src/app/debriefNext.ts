// WEB-289: the one step a debrief offers: the nearest driver here who is truly quicker, in a comparison, or this lap sent to a friend. The social pages'
// modules are asked for when the page is there already.
import type { LapMedia } from '../social/contracts'

export interface Next {
  film: NonNullable<LapMedia['video']> | null
  /** Who, by how much, and where the two are side by side; null: nobody quicker has a lap that fits here. */
  rival: { name: string; byS: number; href: string; sample: boolean } | null
}
export async function nextOf(n: number): Promise<Next> {
  const [{ aheadOf, openSlots }, { isSample }, { to }] = await Promise.all([import('../compare/storeLaps'), import('../world/poster'), import('../social/routes')])
  const mine = (await openSlots(n)).slots[0], one = mine && (await aheadOf(mine))
  return { film: mine?.post.media?.video ?? null, rival: one ? { name: one.post.author.name, byS: one.byS, href: to.compare(one.post.id, mine.key), sample: isSample(one.post) } : null }
}

const KEY = 'pacer.land'
/** Whether a new recording opens on its debrief: until the driver says otherwise. */
export const landsHere = (): boolean => { try { return localStorage.getItem(KEY) !== 'analysis' } catch { return true } }
export const landHere = (on: boolean): void => { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'analysis') } catch { /* until this page closes */ } }
