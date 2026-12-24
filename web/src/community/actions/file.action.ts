import type { Action } from '../actions'

/** WEB-229: one file with the lap, or the comparison and its notes; the person sends it. */
export default { id: 'file', label: 'Send to a friend as a file', icon: 'file-arrow-up', order: 6, when: (w, laps) => (w.kind === 'lap' || w.kind === 'compare' || w.kind === 'analysis') && laps.some((p) => p.mine),
  run: async (w, from) => (await import('../../friends/SendFriend')).sendWhat(from, w) } satisfies Action
