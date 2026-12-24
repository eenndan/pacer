// WEB-220. To a driver, in a message.
import { asMe, type Action } from '../actions'
export default { id: 'send-to', label: 'Send to a driver', icon: 'paper-plane-tilt', order: 10, when: () => true,
  run: (what, from) => asMe(from, () => import('../../messages/SendTo').then((m) => m.openSendTo(what))) } satisfies Action
