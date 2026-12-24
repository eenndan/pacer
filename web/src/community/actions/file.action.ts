import type { Action } from '../actions'
import { lapsOf } from './saves'

export default { id: 'file', label: 'Lap file', icon: 'file-arrow-up', order: 63, when: (w, [p]) => w.kind === 'lap' && !!p?.mine,
  run: async (w, from) => { const [[p], m] = await Promise.all([lapsOf(w), import('../../social/SaveFile')]); m.openSave(from, p) } } satisfies Action
