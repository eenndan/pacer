// What is told of the comparison on the table: to whom it is sent, posted, asked of. Apart from the tray, for the talk bar and a friend's head
// want this and no tray (WEB-348).
import { composeHref } from '../analyses/compose'
import type { Attach } from '../community/types'
import type { Studio } from './store'

/** The comparison as it is sent, posted or asked about; null while one of the two was never shared. */
export function attachOf(st: Studio): Attach | null {
  const { slots, focus, part, answer } = st.s, a = slots[focus], b = slots[0], p = part === null ? null : answer?.parts[part]
  if (!a || !b || !focus || a.local || b.local) return null
  const m = b.post.trace.lengthM, more = slots.flatMap((x) => (x === a || x === b || x.local || x.post.source ? [] : x.key)), at = Math.round(st.at * m * 1000) / 1000   // to the mm: a note's clock is then the films' own
  // Films that play are nowhere, nor those that never left the beginning.
  const stands = !st.s.playing && !st.held && at > 1 && !(p && Math.abs(st.at - st.stretchOf(part!)[0]) * m < 0.5)
  return { kind: 'compare', a: a.key, b: b.key, ...(p ? { at: { atM: Math.round(p.from * m), toM: Math.round(p.to * m) } } : {}), ...(more.length ? { more } : {}), ...(stands ? { standsM: at } : {}) }
}
/** To the composer (WEB-222), with the corner that is chosen here. */
export function post(st: Studio, instead = false): void {
  const w = attachOf(st)
  if (w?.kind !== 'compare') return
  const href = composeHref({ a: w.a, b: w.b, ...w.at, more: w.more, standsM: w.standsM })
  if (instead) location.replace(href)
  else location.hash = href
}
