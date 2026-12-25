// Stands in for src/talk/keep.ts in the online build: the sound of what was posted, sent or answered is the server's, by the id of what it came with (it goes up
// in that very question, as its Blob: wire.ts). What is not sent yet, and what came in a friend's file, stays in the browser.
import { SocialError } from '../src/social/contracts'
import { soundOf as here } from '../src/talk/keep'

export * from '../src/talk/keep'
/** By how the server's ids begin: a comparison, an answer to a request, a message. */
const KIND: Record<string, string> = { an: 'analysis', rv: 'review', ms: 'message' }
export async function soundOf(id: string): Promise<Blob | null> {
  const kind = KIND[/^(\w\w)-/.exec(id)?.[1] ?? '']
  if (!kind) return here(id)
  const r = await fetch(`/media/talk/${kind}/${encodeURIComponent(id)}`).catch(() => null)
  if (r?.status === 404) return null
  if (!r?.ok) throw new SocialError('unavailable', "The sound didn't come. Try again in a moment.")
  return r.blob()
}
