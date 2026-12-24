// Home's items (WEB-204): laps, analysis posts, duel results, newest first. Each kind is one file in feed/, `<kind>.feed.ts`, with its card beside
// it; nobody edits a shared list. `api.feed()` stays as it is.
import type { FunctionComponent } from 'preact'
import type { FeedQuery, Page } from '../social/contracts'
import type { FeedItem } from './types'

type Of<K extends FeedItem['kind']> = Extract<FeedItem, { kind: K }>
export interface CardProps<K extends FeedItem['kind'] = FeedItem['kind']> { item: Of<K>; i: number; n: number }
export interface FeedKind<K extends FeedItem['kind'] = FeedItem['kind']> {
  kind: K
  /** The kind's own pages, newest first: the reader's to see, the muted left out, within these filters. */
  load: (q: FeedQuery, cursor: string | null) => Promise<Page<Of<K>>>
  card: () => Promise<{ default: FunctionComponent<CardProps<K>> }>
}
const kinds = Object.values(import.meta.glob<FeedKind>('./feed/*.feed.ts', { eager: true, import: 'default' }))
export const cardOf = <K extends FeedItem['kind']>(kind: K): FeedKind<K>['card'] => kinds.find((k) => k.kind === kind)!.card as unknown as FeedKind<K>['card']

const PAGE = 8
/** Of each kind: the page it is at and how many of that page were shown; null: it has no more. */
type Place = Record<string, [cursor: string | null, shown: number] | null>
/** `only`: these kinds alone ("Comparisons"). Sorted by pace there are laps alone. */
export async function timeline(q: FeedQuery = {}, cursor?: string | null, only?: readonly FeedItem['kind'][]): Promise<Page<FeedItem>> {
  const at = (cursor ? JSON.parse(cursor) : {}) as Place, use = kinds.filter((k) => (q.sort === 'pace' ? k.kind === 'lap' : !only || only.includes(k.kind)))
  const rows = await Promise.all(use.map(async (k) => {
    const [from, shown] = at[k.kind] === undefined ? [null, 0] : at[k.kind] ?? [null, -1], none = shown < 0
    const page = none ? { items: [], next: null } : await k.load(q, from).catch((e) => { if (k.kind === 'lap') throw e; console.error(e); return { items: [], next: null } })
    return { kind: k.kind, load: k.load, from, i: none ? 0 : shown, items: page.items as FeedItem[], next: page.next }
  })), out: FeedItem[] = []
  while (out.length < PAGE) {
    // A kind whose page is used up has to say what comes next, or it could be newer than what the others have.
    for (const r of rows) while (r.i >= r.items.length && r.next !== null) { const p = await r.load(q, r.next); r.from = r.next; r.i = 0; r.items = p.items as FeedItem[]; r.next = p.next }
    const [first] = rows.filter((r) => r.i < r.items.length).sort((a, b) => b.items[b.i]!.at - a.items[a.i]!.at)
    if (!first) break
    out.push(first.items[first.i++]!)
  }
  const more = rows.some((r) => r.i < r.items.length || r.next !== null)
  return { items: out, next: more ? JSON.stringify(Object.fromEntries(rows.map((r) => [r.kind, r.i < r.items.length || r.next !== null ? [r.from, r.i] : null]))) : null }
}
