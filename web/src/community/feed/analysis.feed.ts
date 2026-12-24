import { analyses } from '../api/analyses'
import type { FeedKind } from '../timeline'

export default {
  kind: 'analysis',
  async load(q, cursor) {
    const p = await analyses(q.trackId ? { trackId: q.trackId } : {}, cursor)
    const fits = p.items.filter((x) => (!q.vehicleClass || x.a.vehicleClass === q.vehicleClass) && (!q.conditions || x.a.conditions === q.conditions) && (!q.since || x.createdAt >= q.since))
    return { items: fits.map((analysis) => ({ kind: 'analysis' as const, id: analysis.id, at: analysis.createdAt, analysis })), next: p.next }
  },
  card: () => import('../cards/AnalysisCard'),
} satisfies FeedKind<'analysis'>
