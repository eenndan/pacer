// WEB-289: the one step a debrief offers: the nearest driver here who is truly quicker, in a comparison, or this lap sent to a friend. The social pages'
// modules are asked for when the page is there already.
import type { Slot } from '../compare/store'
import type { LapMedia, LapPost } from '../social/contracts'

export interface Next {
  film: NonNullable<LapMedia['video']> | null
  /** Who, by how much, and where the two are side by side; null: nobody quicker has a lap that fits here. */
  rival: { name: string; byS: number; href: string; sample: boolean } | null
}
/** The nearest driver truly ahead of this lap of mine whose own fits beside it. */
export async function aheadOf(mine: Slot): Promise<{ post: LapPost; byS: number } | null> {
  const [{ fits, fromPost }, { api }, { isLevel, lapLevel }, { friendLaps }] = await Promise.all([import('../compare/storeLaps'), import('../social/api'), import('../compare/level'), import('../friends/letters')]), { post } = mine
  if (!post.track.id) return null
  const [board, friends] = await Promise.all([api.leaderboard(post.track.id).catch(() => []), friendLaps(post.track.id).catch(() => [])]), by = (l: LapPost): number => post.lapTimeS - l.lapTimeS
  // A friend who sent a lap is no line of the board, and comes before anybody on it.
  const sent = new Set(friends.map((p) => p.id)), ahead = [...friends, ...board.map((e) => e.post).filter((p) => !sent.has(p.id))].filter((p) => !p.mine && by(p) > 0 && !isLevel(by(p), lapLevel(p, post)) && fits(mine, fromPost(p)) === null)
  // Of my class where there is one; the nearest, whom there is most to learn from.
  const one = ahead.sort((a, b) => Number(sent.has(b.id)) - Number(sent.has(a.id)) || Number(b.vehicleClass === post.vehicleClass) - Number(a.vehicleClass === post.vehicleClass) || by(a) - by(b))[0]
  return one ? { post: one, byS: by(one) } : null
}
export async function nextOf(n: number): Promise<Next> {
  const [{ openSlots }, { isSample }, { to }] = await Promise.all([import('../compare/storeLaps'), import('../world/poster'), import('../social/routes')])
  const mine = (await openSlots(n)).slots[0], one = mine && (await aheadOf(mine))
  return { film: mine?.post.media?.video ?? null, rival: one ? { name: one.post.author.name, byS: one.byS, href: to.compare(one.post.id, mine.key), sample: isSample(one.post) } : null }
}

const KEY = 'pacer.land'
/** Whether a new recording opens on its debrief: until the driver says otherwise. */
export const landsHere = (): boolean => { try { return localStorage.getItem(KEY) !== 'analysis' } catch { return true } }
export const landHere = (on: boolean): void => { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'analysis') } catch { /* until this page closes */ } }
