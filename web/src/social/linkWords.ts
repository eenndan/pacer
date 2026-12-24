// What a copied link is good for (WEB-308). There is no server: whatever the reader made, and whatever came in a file, is in this browser and nowhere
// else, and its address says "isn't here any more" in every other. The sample's own is made anew in each. Its own chunk: asked for once the link is copied.
import { analysis } from '../community/api/analyses'
import { collectionOf } from '../community/api/collections'
import { duel } from '../community/api/duels'
import { reviewRequest } from '../community/api/reviews'
import { action } from '../community/actions'
import { lapsOf } from '../community/reader'
import type { Attach } from '../community/types'
import { byFile, invented, mayGo } from '../friends/names'
import { atHome } from '../friends/shareWords'
import { toast } from '../kit/toast'
import { api } from './api'
import type { LapPost, User } from './contracts'
import { lineOf } from './ui'

/** `alone`: it is in this browser only. */
export const linkWords = (alone: boolean, host = location.hostname): string => (alone ? 'Link copied. It opens in this browser only.' : /^(localhost|.*\.localhost|127\.[\d.]+|0\.0\.0\.0|\[::1\])$/i.test(host) ? 'Link copied. It opens on this computer only.' : atHome(host) ? 'Link copied. It opens in this network only.' : 'Link copied')
/** `what`: may go to a friend as a file instead. */
export function copied(alone: boolean, what?: Attach): void {
  toast(linkWords(alone), alone && what ? { ms: 8000, action: { label: 'Send a file', run: () => void Promise.resolve(action('file')!.run(what, document.body)).catch((e) => toast(lineOf(e), { bad: true })) } } : {})
}
export const copiedLaps = (laps: readonly LapPost[], what: Attach = laps[1] ? { kind: 'compare', a: laps[1].id, b: laps[0]!.id } : { kind: 'lap', postId: laps[0]!.id }, alone = laps.some((p) => !invented(p))): void => copied(alone, laps.some(mayGo) ? what : undefined)
export const copiedUser = (u: User): void => copied(byFile(u))
export async function copiedOf(w: Attach): Promise<void> {
  // What cannot be read is not said to open anywhere else.
  try {
    if (w.kind === 'lap' || w.kind === 'compare') return copiedLaps([...(await lapsOf(w.kind === 'lap' ? [w.postId] : [w.a, w.b])).values()], w)
    if (w.kind === 'analysis') { const x = await analysis(w.id); return copiedLaps([x.a, x.b], w, !x.sample || !invented(x.a) || !invented(x.b)) }
    if (w.kind === 'duel') return copied(!!(await duel(w.id)).me)
    if (w.kind === 'review') { const q = await reviewRequest(w.id); return copied(!q.sample || !!q.to.users || !invented(q.lap)) }
    if (w.kind === 'collection') return copied(!(await collectionOf(w.id)).sample)
    if (w.kind === 'challenge') return copied(!(await api.challenge(w.id)).sample)
  } catch (e) { console.warn(e) }
  copied(true)
}
