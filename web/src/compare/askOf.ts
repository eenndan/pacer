// "Ask for a review" out of a comparison (SRV-104.35): about the corners that play and of whom one compares with. The place and the driver were forgotten, and "Anyone" was asked (three of three at a desk).
import { openAsk } from '../reviews/AskSheet'
import { ASKED_MOST } from '../reviews/limits'
import { lossAt } from './say'
import type { Studio } from './store'

/** The corners of what is chosen, of too many those that cost most; none on the whole lap. */
export function cornersIn(st: Studio): number[] {
  const { answer: a, part, stretch: [from, to], focus } = st.s
  if (!a) return []
  // A straight belongs to the corner it comes out of.
  const all = part !== null ? a.corners.filter((c) => c.part === (a.parts[part]?.corner ? part : Math.max(1, part - 1))) : from <= 0 && to >= 1 ? [] : a.corners.filter((c) => c.apex >= from && c.apex <= to)
  return [...all].sort((p, q) => lossAt(a, q.part, focus) - lossAt(a, p.part, focus)).slice(0, ASKED_MOST).map((c) => c.n).sort((p, q) => p - q)
}
export function askOf(st: Studio): Promise<void> {
  const { slots, focus } = st.s, own = slots[focus]!.post, vs = slots[0]!.post
  if (st.engine?.playing) st.toggle()   // it would run on behind the sheet
  return openAsk({ lap: own.id, vs: vs.id, corners: cornersIn(st), ...(vs.mine ? {} : { to: vs.author.handle }) })
}
