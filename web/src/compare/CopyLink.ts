// A link that opens exactly this view (WEB-253), on the clipboard; and where it opens (WEB-308).
import { toast } from '../kit/toast'
import { canLink, hrefOf } from './address'
import type { Studio } from './store'

export async function copyLink(st: Studio): Promise<void> {
  if (!canLink(st)) return void toast('These laps are in this browser only, so they have no link. Send them as a file', { bad: true })
  try { await navigator.clipboard.writeText(location.href.split('#')[0] + hrefOf(st)) } catch { return void toast('Could not copy: the browser refused', { bad: true }) }
  ;(await import('../social/linkWords')).copiedLaps(st.s.slots.map((x) => x.post))
}
