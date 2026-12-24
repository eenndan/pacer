// What of the community is about the user, for Activity (WEB-204): each feature's in one file in news/, `<name>.news.ts`. `api.activity()` has the
// rest; a page merges the two by `at`, and `open` says where an item leads (attach.ts `hrefOf`).
import type { ActivityItem } from '../social/contracts'
import { reader, visible, type Reader } from './reader'

/** `by` of an item is its `who`; blocks and mutes are seen to here. */
export type News = (r: Reader) => Promise<ActivityItem[]>
const all = Object.entries(import.meta.glob<News>('./news/*.news.ts', { import: 'default' }))
/** Newest first. Signed out, only what came as a file (WEB-288): it needs no name to be opened. */
export async function news(): Promise<ActivityItem[]> {
  const r = await reader()
  const got = await Promise.all(all.filter(([name]) => r.me || name.endsWith('/friends.news.ts')).map(([, load]) => load().then((f) => f(r)).catch((e) => { console.error(e); return [] })))
  return got.flat().filter((i) => i.who.id === r.id || i.kind === 'friend' || visible(r, { by: i.who.id })).sort((a, b) => b.at - a.at)
}
