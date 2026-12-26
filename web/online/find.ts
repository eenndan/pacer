// People to choose from (messages, duels, reviews): the page knows whom one knows (reader.ts); whoever else is meant is found by the server, by name.
import type { User } from '../src/social/contracts'
import { people } from './boardFew'
import { who } from './seen'

/** `f` gets who fits `q` a moment after it was typed; the answer stops that. */
export function finding(q: string, f: (all: User[]) => void): () => void {
  let on = q.trim().length > 1
  const t = on ? setTimeout(() => void people(q.trim()).then((all) => { if (on) f(all.filter((u) => u.id !== who())) }, () => {}), 250) : 0
  return () => { on = false; clearTimeout(t) }
}
