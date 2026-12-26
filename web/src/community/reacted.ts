// Reactions on a whole thing: a message, a story, a comment (WEB-204). Those at a place of a lap are api/places.ts's. Collection: `reactions`.
import { type Reader, signedIn, whoReads } from './reader'
import { collection } from './store'
import { REACTIONS, type Reacted, type Reaction } from './types'

/** `of`: `message:<id>`, `story:<id>`, `comment:<id>`. */
export interface KeptReaction { id: string; by: string; of: string; what: Reaction; at: number }
export const reactions = collection<KeptReaction>('reactions')

/** `sample`: what the sample drivers' scene says of each, by the same `of`. */
export async function reactedTo(r: Reader, sample: ReadonlyMap<string, readonly Reaction[]> = new Map()): Promise<(of: string) => Reacted | undefined> {
  const kept = new Map<string, KeptReaction[]>()
  for (const k of await reactions.list()) if (!r.blocked(k.by)) kept.set(k.of, [...(kept.get(k.of) ?? []), k])
  return (of) => {
    const counts: Reacted['counts'] = {}, mine = kept.get(of)?.find((k) => k.by === r.id)?.what
    for (const what of [...(sample.get(of) ?? []), ...(kept.get(of) ?? []).map((k) => k.what)]) counts[what] = (counts[what] ?? 0) + 1
    return Object.keys(counts).length ? { counts, ...(mine ? { mine } : {}) } : undefined
  }
}
/** null takes it back. */
export async function react(of: string, what: Reaction | null): Promise<void> {
  const r = await whoReads(), id = `${r.id}|${of}`
  signedIn(r)
  if (what === null || !REACTIONS.includes(what)) await reactions.remove(id)
  else await reactions.put({ id, by: r.id, of, what, at: Date.now() })
}
