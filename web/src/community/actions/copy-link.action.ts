import { toast } from '../../kit/toast'
import type { Action } from '../actions'
import { hrefOf } from '../attach'

/** The page's own address: it opens for whoever may see what is there, in this browser. */
export default {
  id: 'copy-link', label: 'Copy link', icon: 'link-simple', order: 90,
  when: (what) => what.kind !== 'story',
  run: async (what) => {
    try {
      await navigator.clipboard.writeText(new URL(hrefOf(what), location.href).href)
      toast('Link copied')
    } catch { toast("This browser didn't let the link be copied.", { bad: true }) }
  },
} satisfies Action
