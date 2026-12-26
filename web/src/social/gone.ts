// Laps that a reader may see no more (WEB-138): their author was unfollowed, muted or blocked, or closed or deleted them,
// here or in another tab. What the pages keep, and show before the store is asked again, is told at once, in the same
// task as the change here and by a message from another tab. A backend would tell it as it pushes (docs/social/BACKEND.md).

/** Home's lists, which are without the muted, and the one of whom the reader follows; any other page has neither rule. */
export type Where = 'feed' | 'following'
/** Whether this lap is gone for the reader. */
export type Gone = (lap: { id: string }, from?: Where) => boolean
const heard = new Set<(gone: Gone, here: boolean) => void>()
let told = 0

/** `here`: it was done in this tab, whose page shows it already. */
export function onGone(f: (gone: Gone, here: boolean) => void): () => void {
  heard.add(f)
  return () => void heard.delete(f)
}
export const tellGone = (gone: Gone, here: boolean): void => { told++; for (const f of [...heard]) f(gone, here) }

/** Where an answer has null for a lap there is none of; a goal's own (it alone has `setAt`) may all be missing. */
const NONE = /^(record|best|cover|against|leader|found|other)$/
/** An answer without the laps that are gone (WEB-142): a row that is one, or is about one, goes from its list. The answer itself
 *  while it has none of them; undefined when it is about such a lap as a whole. */
export function spared<T>(v: T, gone: Gone, from?: Where): T | undefined {
  if (!v || typeof v !== 'object') return v
  if (Array.isArray(v)) {
    if (typeof v[0] === 'number') return v   // a trace: thousands of them, and no lap (WEB-148)
    const left = v.map((x) => spared(x, gone, from)).filter((x, i) => x !== undefined || v[i] === undefined)
    return left.length === v.length && left.every((x, i) => x === v[i]) ? v : left as T
  }
  // Not a file, a typed array or a module.
  if (Object.getPrototypeOf(v) !== Object.prototype) return v
  if ('lapTimeS' in v && gone(v as unknown as { id: string }, from)) return undefined
  let out = v
  for (const k in v) {
    const now = spared(v[k], gone, from)
    if (now === v[k]) continue
    if (now === undefined && !NONE.test(k) && !('setAt' in v)) return undefined
    if (out === v) out = { ...v }
    out[k] = now ?? null as never
  }
  return out
}

/** An answer that was on its way when a lap went may still hold it: it is asked for again. */
export async function standing<T>(ask: () => Promise<T>): Promise<T> {
  for (;;) {
    const was = told, answer = await ask()
    if (was === told) return answer
  }
}
