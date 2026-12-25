// A link that opens exactly this view (WEB-253), on the clipboard; and where it opens (WEB-308).
import { canLink, hrefOf } from './address'
import type { Studio } from './store'

export async function copyLink(st: Studio): Promise<void> {
  // On the clipboard first: a browser may refuse it once something else was waited for.
  const done = canLink(st) ? await navigator.clipboard.writeText(location.href.split('#')[0] + hrefOf(st)).then(() => true, () => false) : undefined
  ;(await import('../social/linkWords')).copiedView(st.s.slots.map((x) => x.post), done)
}
