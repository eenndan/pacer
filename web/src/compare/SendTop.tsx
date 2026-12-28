// To send the comparison, in sight from the start on a phone (SRV-101): the button under the tabs is passed over by one scroll, as the films hold half the screen, and all five who came to send looked
// for it at the top, behind the player's options and at the foot.
import { openSend } from '../community/send'
import { Icon } from '../kit/Icon'
import { attachOf } from './attachOf'
import { type Studio, useStudio } from './store'

export default function SendTop({ st }: { st: Studio }) {
  useStudio(st, (s) => s.slots)
  useStudio(st, (s) => s.focus)
  const what = attachOf(st)
  return what ? <button type="button" class="k-icon-btn cs-send" aria-label="Send this comparison" title="Send" onClick={(e) => { const w = attachOf(st); if (w) void openSend(w, e.currentTarget) }}><Icon name="paper-plane-tilt" size={24} /></button> : null
}
