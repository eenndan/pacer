import type { Action } from '../actions'
import { lapsOf } from './saves'

export default { id: 'clip', label: 'Vertical clip', icon: 'film-slate', order: 62, when: (w, [p]) => w.kind === 'lap' && !!p?.mine && !p.session,
  run: async (w, from) => { const [[p], m] = await Promise.all([lapsOf(w), import('../../cards/Clip')]); m.clipOf(from, p) } } satisfies Action
