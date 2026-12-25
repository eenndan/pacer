// What is told of the comparison on the table: to whom it is sent, posted, asked of. Apart from the tray, for the talk bar and a friend's head
// want this and no tray (WEB-348).
import { composeHref } from '../analyses/compose'
import type { Attach } from '../community/types'
import type { Studio } from './store'

/** The comparison as it is sent, posted or asked about; null while one of the two was never shared. */
export function attachOf(st: Studio): Attach | null {
  const { slots, focus, part, answer } = st.s, a = slots[focus], b = slots[0], p = part === null ? null : answer?.parts[part]
  if (!a || !b || !focus || a.local || b.local) return null
  const m = b.post.trace.lengthM
  return { kind: 'compare', a: a.key, b: b.key, ...(p ? { at: { atM: Math.round(p.from * m), toM: Math.round(p.to * m) } } : {}) }
}
/** To the composer (WEB-222), with the corner that is chosen here. */
export function post(st: Studio, instead = false): void {
  const w = attachOf(st)
  if (w?.kind !== 'compare') return
  const href = composeHref({ a: w.a, b: w.b, ...w.at })
  if (instead) location.replace(href)
  else location.hash = href
}
