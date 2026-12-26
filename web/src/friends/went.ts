// Whether a file reached them (WEB-308). There is no server: a file was saved, or handed to another app, and only the reader knows whether it was sent.
// So they are asked, and their yes is kept, on what was said and beside the friend's lap alike: asked in one place, it is answered in both.
import { withOwn } from '../community/reader'
import { collection } from '../community/store'
import { beside } from './letters'
import { about, type KeptTalk, type Out } from './talks'

const kept = collection<KeptTalk>('friend-talks')
/** Over a lap that went into a file, or what was said in one. */
export const wentWords = (name: string, out?: Out): string => (out === 'sent' ? `You sent ${name} your lap` : `${out ? `${out === 'saved' ? 'Saved' : 'Shared'} for ${name}. Did you send it?` : `Did you send it to ${name}?`}`)
/** Yes, of all that was said so far in these talks, and of my lap beside these friends' laps. */
export async function saySent(talks: readonly KeptTalk[], posts: readonly string[] = []): Promise<void> {
  const r = await withOwn(), laps = new Set([...posts, ...talks.flatMap((k) => k.turns.flatMap(about))].filter((id) => { const p = r.lap(id); return p?.source && !p.mine }))
  for (const k of talks) await kept.change(k.id, (was) => was && { ...was, turns: was.turns.map((t) => (t.mine ? { ...t, out: 'sent' as const } : t)) })
  for (const id of laps) await beside(id, (m) => (m.sentMs === undefined ? m : { ...m, out: 'sent' }))
}
