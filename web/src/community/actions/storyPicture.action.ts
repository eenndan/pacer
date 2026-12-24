import type { Action } from '../actions'
import { lapsOf, mayPicture } from './saves'

/** For another app's story: 9:16. */
export default { id: 'story-picture', label: 'Story picture', icon: 'crop', order: 61, when: (w, laps) => (w.kind === 'lap' || w.kind === 'compare') && mayPicture(laps),
  run: async (w, from) => { const [[p, vs], m] = await Promise.all([lapsOf(w), import('../../cards/Picture')]); m.pictureOf(from, p, vs, vs ? 'pair' : 'lap', '9:16') } } satisfies Action
