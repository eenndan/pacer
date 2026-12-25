// People to choose from (messages, duels, reviews): the page knows whom one knows (reader.ts); whoever else is meant is found by the server, by name.
import type { User } from '../src/social/contracts'
import { api } from './api'

/** `f` gets who fits `q` a moment after it was typed; the answer stops that. */
export function finding(q: string, f: (all: User[]) => void): () => void {
  let on = q.trim().length > 1
  const t = on ? setTimeout(() => void api.search(q.trim()).then((r) => { if (on) f(r.drivers.filter((d) => !d.isMe && !d.blocked).map((d) => d.user)) }, () => {}), 250) : 0
  return () => { on = false; clearTimeout(t) }
}
