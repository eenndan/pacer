import type { Action } from '../actions'
import { api } from '../../social/api'
import { to } from '../../social/routes'

/** The form is on the duels' page: `?with=<handle>&track=<id>&class=<class>`. */
export default { id: 'duel', label: 'Duel', icon: 'lightning', order: 30, when: (w) => w.kind === 'lap' || w.kind === 'compare',
  run: async (w) => {
    const ids = w.kind === 'lap' ? [w.postId] : w.kind === 'compare' ? [w.b, w.a] : [], laps = await Promise.all(ids.map((id) => api.post(id))), p = laps.find((x) => !x.mine) ?? laps[0]
    if (p) location.hash = `${to.duels()}?${new URLSearchParams({ ...(p.mine ? {} : { with: p.author.handle }), track: p.track.id, class: p.vehicleClass })}`
  } } satisfies Action
