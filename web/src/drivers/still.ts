// A word to all of one's drivers answers nobody (SRV-97.9): "Training at ten" went out, and Leo's question about the tyres was gone, for three of three coaches. So which one waited is put by before such a word goes,
// and it waits on until something else is said there. With this browser alone: that a word went to several is nothing the server, or whoever gets it, is told.
import { messages } from '../community/api/messages'
import { whoReads } from '../community/reader'
import { collection } from '../community/store'
import type { Thread } from '../community/types'
import { asked } from '../messages/asked'
import type { Still } from './waiting'

/** `word`: the one that went to all. `q`: the question before it, by its id alone: what is taken back is not shown from here. */
interface Kept { id: string; by: string; of: string; word: string; q: string }
const kept = collection<Kept>('~drivers-still')
export const STILL = ['~drivers-still']
/** What waited in this conversation before the word goes; the answer is told which word it was. */
export async function before(t: Thread): Promise<(word: string) => Promise<void>> {
  const by = (await whoReads()).id, id = `${by}|${t.id}`, was = await kept.get(id).catch(() => undefined), q = asked(t) ? t.last!.id : was && was.word === t.last?.id ? was.q : null
  return async (word) => { if (q) await kept.put({ id, by, of: t.id, word, q }).catch(() => {}) }
}
/** Those of these conversations that wait on, as they stand there now; what something else came after is done with. */
export async function stillOf(said: readonly Thread[]): Promise<Still[]> {
  try {
    const all = await kept.list()
    if (!all.length) return []
    const by = (await whoReads()).id
    return (await Promise.all(all.filter((s) => s.by === by).map(async (s): Promise<Still[]> => {
      const t = said.find((x) => x.id === s.of)
      if (!t) return []
      // Only the one that was read: another word to all may have been put by meanwhile.
      if (t.last?.id !== s.word) { await kept.change(s.id, (now) => (now?.word === s.word ? undefined : now)); return [] }
      const m = (await messages(s.of)).items.find((x) => x.id === s.q)
      return m && !m.deleted && !m.reacted?.mine ? [{ of: s.of, text: m.text, at: m.at }] : []
    }))).flat()
  } catch { return [] }
}
