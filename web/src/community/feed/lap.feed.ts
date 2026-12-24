import { api } from '../../social/api'
import type { FeedKind } from '../timeline'

export default { kind: 'lap', card: () => import('./LapItem'),
  load: async (q, cursor) => { const p = await api.feed(cursor, q); return { items: p.items.map((post) => ({ kind: 'lap', id: post.id, at: post.createdAt, post })), next: p.next } } } satisfies FeedKind<'lap'>
