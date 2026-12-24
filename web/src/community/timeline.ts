// Home's items (WEB-204): laps, analysis posts, duel results. Each kind is one file in feed/, `<kind>.feed.ts`; nobody edits a shared list.
import type { FunctionComponent } from 'preact'
import type { FeedItem } from './types'
import type { FeedQuery } from '../social/contracts'

export interface CardProps<K extends FeedItem['kind'] = FeedItem['kind']> { item: Extract<FeedItem, { kind: K }>; i: number; n: number }
export interface FeedKind<K extends FeedItem['kind'] = FeedItem['kind']> {
  kind: K
  /** The kind's own newest-first pages: the reader's to see, muted left out, for these filters. `from`: only those before this moment. */
  load: (q: FeedQuery, cursor: string | null) => Promise<{ items: Extract<FeedItem, { kind: K }>[]; next: string | null }>
  card: () => Promise<{ default: FunctionComponent<CardProps<K>> }>
}
