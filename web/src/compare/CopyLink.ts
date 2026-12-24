// A link that opens exactly this view (WEB-253), on the clipboard.
import { toast } from '../kit/toast'
import { canLink, hrefOf } from './address'
import type { Studio } from './store'

export async function copyLink(st: Studio): Promise<void> {
  if (!canLink(st)) return void toast('A lap that was never shared has no link', { bad: true })
  try { await navigator.clipboard.writeText(location.href.split('#')[0] + hrefOf(st)); toast('Link to this view copied') } catch { toast('Could not copy: the browser refused', { bad: true }) }
}
