// Duels that ended, in Home (WEB-221).
import { duels } from '../api/duels'
import { reader } from '../reader'
import type { FeedKind } from '../timeline'

const PAGE = 6
export default {
  kind: 'duel',
  async load(q, cursor) {
    if (q.video || q.clubId || q.sort === 'pace') return { items: [], next: null }
    const r = await reader(), before = cursor ? Number(cursor) : Infinity
    const all = (await duels()).filter((d) => d.state === 'finished' && d.winner && (d.decidedAt ?? d.endsAt) < before && (!q.trackId || d.track.id === q.trackId) && (!q.vehicleClass || d.vehicleClass === q.vehicleClass)
      && (!q.conditions || d.conditions === q.conditions) && (!q.since || d.endsAt >= q.since) && (q.scope !== 'following' || d.me || r.follows(r.id, d.from.user.id) || r.follows(r.id, d.to.user.id)))
      .map((duel) => ({ kind: 'duel' as const, id: duel.id, at: duel.decidedAt ?? duel.endsAt, duel })).sort((a, b) => b.at - a.at)
    const items = all.slice(0, PAGE)
    return { items, next: all.length > PAGE ? String(items[PAGE - 1]!.at) : null }
  },
  card: () => import('../../duels/FeedCard'),
} satisfies FeedKind<'duel'>
