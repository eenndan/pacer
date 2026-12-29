import type { Action } from '../actions'

/** Two laps as a clip (WEB-238). `laps`: the learner's first, so the other is the one it is held against. */
export default { id: 'duo-clip', label: 'Save a clip', icon: 'film-slate', order: 61, when: (w, laps) => (w.kind === 'compare' || w.kind === 'analysis' || w.kind === 'duel') && laps.length === 2,
  run: async (w, from) => {
    const [{ resolve }, m] = await Promise.all([import('../attach'), import('../../cards/DuoClip')]), got = await resolve(w), [lap, ref] = got.gone ? [] : got.laps
    if (lap && ref) m.duoOfIds(from, ref.id, lap.id, 0, w.kind === 'compare' ? w.at : undefined)
  } } satisfies Action
