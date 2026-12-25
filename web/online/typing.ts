// "Is writing" (SRV-9): said while somebody types in a conversation, and forgotten a moment after they stop. Nothing of it is kept anywhere.
import { onTold } from './live'
import { ask } from './wire'

const SAYS_MS = 3500, LASTS_MS = 6000
const last = new Map<string, number>()
/** The reader types there: told at most every few seconds. */
export function typing(thread: string): void {
  if (Date.now() - (last.get(thread) ?? 0) < SAYS_MS) return
  last.set(thread, Date.now())
  void ask('community/messages/typing', [thread]).catch(() => {})
}
/** `f` gets the id of whoever writes there, and null once they have stopped. */
export function hearWriting(thread: string, f: (who: string | null) => void): () => void {
  let timer = 0
  const off = onTold(({ writing }) => { if (writing?.thread !== thread) return; f(writing.who); clearTimeout(timer); timer = window.setTimeout(() => f(null), LASTS_MS) })
  return () => { off(); clearTimeout(timer) }
}
