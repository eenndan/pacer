// Stands in for src/social/linkOf.ts: who can open the link to one thing.
import { analysis } from '../src/community/api/analyses'
import { collectionOf } from '../src/community/api/collections'
import type { Attach } from '../src/community/types'
import { api } from '../src/social/api'
import { copiedLaps, sayWho } from './linkWords'
export { asFile } from '../src/social/linkOf'

export async function copiedOf(w: Attach): Promise<void> {
  try {
    if (w.kind === 'lap' || w.kind === 'compare') return copiedLaps(await Promise.all((w.kind === 'lap' ? [w.postId] : [w.a, w.b]).map((id) => api.post(id))))
    const v = w.kind === 'analysis' ? (await analysis(w.id)).visibility : w.kind === 'collection' ? (await collectionOf(w.id)).visibility : 'public'
    return sayWho(v)
  } catch (e) { console.warn(e) }
  sayWho('public')
}
