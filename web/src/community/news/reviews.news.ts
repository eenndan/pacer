import { reviews } from '../api/reviews'
import type { News } from '../news'

export default (async () => {
  const [mine, asked] = await Promise.all([reviews('mine'), reviews('asked')])
  return [...mine.items.flatMap((q) => q.reviews.map((v) => ({ id: `reviewed:${v.id}`, kind: 'reviewed' as const, at: v.at, who: v.by, text: v.summary || v.notes.map((n) => n.text).join('\n'), open: { kind: 'review' as const, id: q.id }, ...(v.sample ? { sample: true } : {}) }))),
    ...asked.items.map((q) => ({ id: `review-asked:${q.id}`, kind: 'review-asked' as const, at: q.at, who: q.lap.author, text: q.ask, open: { kind: 'review' as const, id: q.id }, ...(q.sample ? { sample: true } : {}) }))]
}) satisfies News
