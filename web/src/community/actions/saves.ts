// What a lap or a pair is made into to be taken elsewhere (WEB-218): the makers are chunks of their own, fetched at the press.
import type { LapPost } from '../../social/contracts'
import type { Attach } from '../types'

const ids = (w: Attach): string[] => (w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.a, w.b] : [])
/** The laps asked about, one's own first. */
export async function lapsOf(w: Attach): Promise<[LapPost, LapPost?]> {
  const { api } = await import('../../social/api'), l = await Promise.all(ids(w).map((id) => api.post(id)))
  return (l[1]?.mine && !l[0]!.mine ? [l[1], l[0]!] : l) as [LapPost, LapPost?]
}
/** One's own laps, and another's when everyone may see it already (OwnPost.tsx `mayShow`): its driver is then on the picture. A club's head could save none of its quickest lap (SRV-101). */
export const mayPicture = (laps: readonly LapPost[]): boolean => laps.length > 0 && laps.every((p) => p.mine || (p.visibility === 'public' && !p.source))
