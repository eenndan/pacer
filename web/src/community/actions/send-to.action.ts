import type { Action } from '../actions'
import { asMe } from '../asMe'

/** With words, and to several at once (WEB-220). To one driver, without words, is a tap on their face in the sheet itself. */
export default { id: 'send-to', label: 'Write a message with it', icon: 'paper-plane-tilt', order: 5, when: () => true,
  run: (what, from) => asMe(from, () => import('../../messages/SendTo').then((m) => m.openSendTo(what))) } satisfies Action
