import type { Action } from '../actions'

export default { id: 'collect', label: 'Add to a collection', icon: 'bookmark-simple', order: 40, when: (w) => w.kind === 'lap',
  run: async (w) => { if (w.kind === 'lap') (await import('../../social/Collect')).openCollect(w.postId) } } satisfies Action
