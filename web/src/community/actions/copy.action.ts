import type { Action } from '../actions'
import { hrefOf } from '../attach'
import { toast } from '../../kit/toast'

export default { id: 'copy', label: 'Copy link', icon: 'link-simple', order: 90, when: () => true,
  run: async (w) => {
    await navigator.clipboard.writeText(new URL(hrefOf(w), location.href).href)
    toast('Link copied')
  } } satisfies Action
