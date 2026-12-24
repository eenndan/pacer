import { duels } from '../api/duels'
import type { FeedKind } from '../timeline'

export default {
  kind: 'duel',
  async load(q) {
    const all = (await duels()).filter((d) => (d.state === 'running' || d.state === 'finished') && (!q.trackId || d.track.id === q.trackId) && (!q.vehicleClass || d.vehicleClass === q.vehicleClass) && !q.conditions)
    const items = all.map((duel) => ({ kind: 'duel' as const, id: duel.id, at: duel.decidedAt ?? duel.startsAt ?? duel.askedAt, duel })).filter((x) => !q.since || x.at >= q.since)
    return { items, next: null }
  },
  card: () => import('../cards/DuelCard'),
} satisfies FeedKind<'duel'>
