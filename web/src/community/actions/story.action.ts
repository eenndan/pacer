import type { Action } from '../actions'
import { asMe } from '../asMe'

/** Looked at first, with a line of words (SRV-101): it was up at once. */
export default { id: 'story', label: 'Add to story', icon: 'plus-circle', order: 10, when: (w) => w.kind !== 'story' && w.kind !== 'collection',
  run: (w, from) => asMe(from, () => import('../../stories/AddStory').then((m) => m.openAddStory(w))) } satisfies Action
