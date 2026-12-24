import type { Action } from '../actions'
import { lapsOf, mayPicture } from './saves'

export default { id: 'picture', label: 'Picture', icon: 'images', order: 60, when: (w, laps) => (w.kind === 'lap' || w.kind === 'compare') && mayPicture(laps),
  run: async (w, from) => { const [[p, vs], m] = await Promise.all([lapsOf(w), import('../../cards/Picture')]); m.pictureOf(from, p, vs, vs ? 'pair' : p.session ? 'session' : 'lap') } } satisfies Action
