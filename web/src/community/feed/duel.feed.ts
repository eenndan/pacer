import { paged } from '../paged'
import type { FeedKind } from '../timeline'
import { fits } from './fits'

/** Results alone: a duel that is on is on its own page. */
export default { kind: 'duel', card: () => import('../../duels/FeedCard'),
  load: async (q, cursor) => {
    const [{ duels }, ok] = await Promise.all([import('../api/duels'), fits(q)]), all = (await duels()).filter((d) => d.state === 'finished' && d.winner && ok(d, d.decidedAt ?? d.endsAt, d.from.user.id, d.to.user.id))
    return paged(all.map((duel) => ({ kind: 'duel' as const, id: duel.id, at: duel.decidedAt ?? duel.endsAt, duel })).sort((a, b) => b.at - a.at), cursor, 8)
  } } satisfies FeedKind<'duel'>
