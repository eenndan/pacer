import type { Action } from '../actions'
import { asMe } from '../asMe'

/** To whoever is not among the faces, and to several at once (WEB-220). */
export default { id: 'send-to', label: 'Send to somebody else', icon: 'magnifying-glass', order: 0, when: () => true,
  run: (what, from, words) => asMe(from, () => import('../../messages/SendTo').then((m) => m.openSendTo(what, undefined, undefined, words))) } satisfies Action
