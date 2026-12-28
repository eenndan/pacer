// A word to all of one's drivers answers nobody (SRV-97.9): "Training at ten" went out, and Leo's question about the tyres was gone, for three of three coaches. So it is put by before such a word goes, and waits on
// until something else is said there. With this browser alone: that a word went to several is nothing the server, or whoever gets it, is told.
import { collection } from '../community/store'
import type { Thread } from '../community/types'
import { asked } from '../messages/asked'
import type { Still } from './waiting'

const kept = collection<Still>('~drivers-still')
export const STILL = ['~drivers-still']
export const stills = (): Promise<Still[]> => kept.list().catch(() => [])
/** What waited in this conversation before the word goes; `after` is told which word it was. */
export async function before(t: Thread): Promise<(word: string) => Promise<void>> {
  const was = asked(t) ? { text: t.last!.text, at: t.last!.at } : (await stills()).find((s) => s.id === t.id && s.word === t.last?.id)
  return async (word) => { if (was) await kept.put({ id: t.id, word, text: was.text, at: was.at }).catch(() => {}) }
}
/** Those that something else came after are done with. */
export const settle = async (all: readonly Still[], said: readonly Thread[]): Promise<void> => { const gone = all.filter((s) => said.some((t) => t.id === s.id && t.last?.id !== s.word)); if (gone.length) await kept.remove(...gone.map((s) => s.id)).catch(() => {}) }
