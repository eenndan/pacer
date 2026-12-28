// What waits for the reader from each of their drivers (SRV-97.9): a review asked for, a duel, a question in words that was read and not answered. Out of their own conversations, and nowhere else.
import { threads } from '../community/api/messages'
import type { Thread } from '../community/types'
import { between } from '../messages/between'
import { settle, stills } from './still'
import { waiting, type Open } from './waiting'

/** So many pages of conversations are gone through. */
const PAGES = 5
/** `missed`: a part of it could not be read, or was too far back. "Nothing waits" is not said by silence then. */
export async function openOf(): Promise<{ all: Open[]; missed?: 'part' | 'old' }> {
  const said: Thread[] = [], read = async () => { let at: string | null = null; for (let n = 0; n < PAGES && (!n || at); n++) { const p: Awaited<ReturnType<typeof threads>> = await threads(at); said.push(...p.items); at = p.next } return !!at }
  const [two, old, still] = await Promise.all([between().catch(() => null), read().catch(() => null), stills()])
  void settle(still, said)
  return { all: waiting(two ?? [], said, still), ...(!two || old === null ? { missed: 'part' as const } : old ? { missed: 'old' as const } : {}) }
}
