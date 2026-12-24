// The comparisons this browser opened last (WEB-220), for "Attach" in a message. Its own note: in no backup, and nobody else is told.
import { collection } from '../community/store'
import type { Attach } from '../community/types'
interface Kept { id: string; a: string; b: string; at: number }
const kept = collection<Kept>('~compared'), MOST = 12
/** To be called by whatever sets two laps side by side; a: the one that learns. */
export async function noteCompared(a: string, b: string): Promise<void> {
  await kept.put({ id: `${a} ${b}`, a, b, at: Date.now() })
  const old = (await kept.list()).sort((p, q) => q.at - p.at).slice(MOST)
  if (old.length) await kept.remove(...old.map((k) => k.id))
}
export const compared = async (): Promise<Attach[]> => (await kept.list()).sort((p, q) => q.at - p.at).map(({ a, b }) => ({ kind: 'compare', a, b }))
