import type { Action } from '../actions'
import { toast } from '../../kit/toast'
import { requestKey } from '../../social/kept'
import { to } from '../../social/routes'

const key = requestKey()

/** At once, without words; the owner of stories may open a composer instead. */
export default { id: 'story', label: 'Add to story', icon: 'plus-circle', order: 10, when: (w) => w.kind !== 'story' && w.kind !== 'collection',
  run: async (w) => {
    const s = await (await import('../api/stories')).addStory({ key: key.of(w), attach: w })
    key.forget()
    toast('Added to your story', { action: { label: 'View', run: () => { location.hash = to.stories(s.author.handle) } } })
  } } satisfies Action
