import type { Action } from '../actions'

/** Looked at first, with a line of words (SRV-101): it was up at once. */
export default { id: 'story', label: 'Add to story', icon: 'plus-circle', order: 10, when: (w) => w.kind !== 'story' && w.kind !== 'collection',
  run: async (w) => (await import('../../stories/AddStory')).openAddStory(w) } satisfies Action
