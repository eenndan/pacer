import { toast } from '../../kit/toast'
import type { Action } from '../actions'
import { hrefOf } from '../attach'

/** The page's own address, and where it opens (WEB-308). */
export default {
  id: 'copy-link', label: 'Copy link', icon: 'link-simple', order: 90,
  when: (what) => what.kind !== 'story',
  run: async (what) => {
    try {
      await navigator.clipboard.writeText(new URL(hrefOf(what), location.href).href)
    } catch { return void toast("This browser didn't let the link be copied.", { bad: true }) }
    await (await import('../../social/linkWords')).copiedOf(what)
  },
} satisfies Action
