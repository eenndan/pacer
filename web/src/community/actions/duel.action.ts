// A lap or a comparison becomes a duel with its driver (WEB-221).
import type { Action } from '../actions'
import { lapsOf, whoReads } from '../reader'

export default {
  id: 'duel', label: 'Challenge to a duel', icon: 'lightning', order: 40,
  when: (what, laps) => (what.kind === 'lap' || what.kind === 'compare') && !laps.some((p) => p.source),
  async run(what) {
    const r = await whoReads(), ids = what.kind === 'lap' ? [what.postId] : what.kind === 'compare' ? [what.b, what.a] : []
    const laps = [...(await lapsOf(ids)).values()], lap = laps.find((p) => p.author.id !== r.id && r.sample(p.author.id)) ?? laps[0]
    const { openDuelForm } = await import('../../duels/DuelForm')
    await openDuelForm({ ...(lap && lap.author.id !== r.id && r.sample(lap.author.id) ? { handle: lap.author.handle } : {}), ...(lap ? { trackId: lap.track.id, vehicleClass: lap.vehicleClass } : {}) })
  },
} satisfies Action
