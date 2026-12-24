import { duels } from '../api/duels'
import type { News } from '../news'

export default (async () => (await duels()).flatMap((d) => {
  if (!d.me) return []
  const other = d.me === 'from' ? d.to : d.from, base = { who: other.user, open: { kind: 'duel' as const, id: d.id }, ...(d.sample ? { sample: true } : {}) }
  return [...(d.me === 'to' ? [{ ...base, id: `duel:${d.id}`, kind: 'duel' as const, at: d.askedAt, ...(d.state === 'asked' ? {} : { text: 'answered' }) }] : d.startsAt ? [{ ...base, id: `duel-on:${d.id}`, kind: 'duel' as const, at: d.startsAt, text: 'accepted' }] : []),
    // Only a lap driven for it: one from before it began counts in a duel, but is no news of it.
    ...(d.startsAt && other.lap && other.lap.createdAt >= d.startsAt ? [{ ...base, id: `duel-turn:${d.id}`, kind: 'duel-turn' as const, at: other.lap.createdAt, by: { id: other.lap.id, lapTimeS: other.lap.lapTimeS } }] : []),
    ...(d.decidedAt && d.startsAt ? [{ ...base, id: `duel-ended:${d.id}`, kind: 'duel-ended' as const, at: d.decidedAt, text: !d.winner ? 'lapsed' : d.winner === 'level' ? 'level' : d.winner === d.me ? 'won' : 'lost' }] : [])]
})) satisfies News
