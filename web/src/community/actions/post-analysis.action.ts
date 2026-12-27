import { composeHref } from '../../analyses/compose'
import type { Action } from '../actions'

/** Two laps compared, published with one's own words. */
export default {
  id: 'post-analysis', label: 'Post comparison', icon: 'chart-line', order: 30,
  when: (what) => what.kind === 'compare',
  run: (what) => { if (what.kind === 'compare') location.hash = composeHref({ a: what.a, b: what.b, ...what.at, more: what.more, standsM: what.standsM, seat: what.seat, look: what.look }) },
} satisfies Action
