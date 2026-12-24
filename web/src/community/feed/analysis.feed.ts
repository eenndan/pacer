import type { FeedKind } from '../timeline'
import { fits } from './fits'

export default { kind: 'analysis', card: () => import('../cards/AnalysisCard'),
  load: async (q, cursor) => {
    const [{ analyses }, ok] = await Promise.all([import('../api/analyses'), fits(q)]), p = await analyses({}, cursor)
    return { items: p.items.filter((x) => ok(x.a, x.createdAt, x.author.id)).map((analysis) => ({ kind: 'analysis', id: analysis.id, at: analysis.createdAt, analysis })), next: p.next }
  } } satisfies FeedKind<'analysis'>
