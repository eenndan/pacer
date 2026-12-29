// What is told of the comparison on the table: to whom it is sent, posted, asked of. Apart from the tray, for the talk bar and a friend's head
// want this and no tray (WEB-348).
import { composeHref } from '../analyses/compose'
import type { Attach } from '../community/types'
import { lookOf } from './address'
import { heldCorner } from './walk'
import type { Studio } from './store'

/** The comparison as it is sent, posted or asked about; null while one of the two was never shared. `lit`: also the corner the films go round by themselves, which is lit as a chosen one is: who asks a question means
 *  it, and three of four had to choose it again (SRV-97.19). To send or to post it nobody chose a place. */
export function attachOf(st: Studio, lit = false): Attach | null {
  const { slots, focus, part, answer } = st.s, a = slots[focus], b = slots[0], at_ = part ?? (lit && answer && st.s.holds ? heldCorner(answer, st.s.holds) : null), p = at_ === null ? null : answer?.parts[at_]
  if (!a || !b || !focus || a.local || b.local) return null
  const m = b.post.trace.lengthM, others = slots.filter((x) => x !== b && (x === a || !(x.local || x.post.source))), more = others.flatMap((x) => (x === a ? [] : x.key)), seat = others.indexOf(a) + 1, look = lookOf(st), at = Math.round(st.onFirst(st.at) * m * 1000) / 1000   // to the mm: a note's clock is then the films' own
  // Films that play are nowhere, nor those that never left the beginning.
  const stands = !st.s.playing && !st.held && at > 1 && !(p && Math.abs(st.at - st.stretchOf(at_!)[0]) * m < 0.5)
  return { kind: 'compare', a: a.key, b: b.key, ...(p ? { at: { atM: Math.round(st.onFirst(p.from) * m), toM: Math.round(st.onFirst(p.to) * m) } } : {}), ...(more.length ? { more } : {}), ...(stands ? { standsM: at } : {}), ...(seat > 1 ? { seat } : {}), ...(look ? { look } : {}) }
}
/** To the composer (WEB-222), with the corner that is chosen here. */
export function post(st: Studio, instead = false): void {
  const w = attachOf(st)
  if (w?.kind !== 'compare') return
  // On the whole lap also of films that run: what is written begins where they were, and not at the line (SRV-104). In a corner they go round, and the note is of the corner.
  const at = Math.round(st.onFirst(st.at) * st.s.slots[0]!.post.trace.lengthM * 1000) / 1000, standsM = w.standsM ?? (w.at || at <= 1 ? undefined : at)
  const href = composeHref({ a: w.a, b: w.b, ...w.at, more: w.more, standsM, seat: w.seat, look: w.look })
  if (instead) location.replace(href)
  else location.hash = href
}
