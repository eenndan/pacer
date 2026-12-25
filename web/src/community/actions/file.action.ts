import type { Action } from '../actions'

import { mayGo, sendWord } from '../../friends/names'

/** WEB-229: one file with the lap, or the comparison and its notes; the person sends it. WEB-287: also of friends' laps alone, back to them. */
export default { id: 'file', label: 'Send to a friend as a file', icon: 'file-arrow-up', order: 6, name: sendWord, when: (w, laps) => (w.kind === 'lap' || w.kind === 'compare' || w.kind === 'analysis') && laps.some(mayGo),
  run: async (w, from) => void await (await import('../../friends/SendFriend')).sendWhat(from, w) } satisfies Action
