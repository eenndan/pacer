// Where the link to one thing opens, by asking what it is (WEB-308); its own chunk, for the Compare page knows its laps (linkWords.ts copiedLaps).
import { action } from '../community/actions'
import { analysis } from '../community/api/analyses'
import { collectionOf } from '../community/api/collections'
import { duel } from '../community/api/duels'
import { reviewRequest } from '../community/api/reviews'
import { lapsOf } from '../community/reader'
import type { Attach } from '../community/types'
import { invented } from '../friends/names'
import { toast } from '../kit/toast'
import { api } from './api'
import { copied, copiedLaps } from './linkWords'
import { lineOf } from './ui'

export async function asFile(what: Attach): Promise<void> {
  try { await action('file')!.run(what, document.body) } catch (e) { toast(lineOf(e), { bad: true }) }
}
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
