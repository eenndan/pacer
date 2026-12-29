// "Ask for a review" out of a comparison (SRV-104.35, SRV-97.19): about the corners that play and of whom one compares with. The place and the driver were forgotten, and "Anyone" was asked (three of three at a desk).
import { openAsk } from '../reviews/AskSheet'
import { ASKED_MOST } from '../reviews/limits'
import { lossAt } from './say'
import type { Studio } from './store'

/** One's own lap that can be asked about, the one looked at before the reference, and whose it is held against. */
function two(st: Studio): [own: number, vs: number] | null {
  const { slots, focus } = st.s, may = (i: number) => { const x = slots[i]; return !!x?.post.mine && !x.local && !x.post.source }
  if (may(focus)) return [focus, 0]
  if (may(0)) return [0, focus]
  const k = slots.findIndex((_, i) => may(i))
  return k < 0 ? null : [k, 0]
}
/** The corners of what is chosen, of too many those that cost most; none on the whole lap. */
function cornersIn(st: Studio, own: number, vs: number): number[] {
  const { answer: a, part, stretch: [from, to] } = st.s
  if (!a) return []
  // A straight belongs to the corner it comes out of.
  const all = part !== null ? a.corners.filter((c) => c.part === (a.parts[part]?.corner ? part : Math.max(1, part - 1))) : from <= 0 && to >= 1 ? [] : a.corners.filter((c) => c.apex >= from && c.apex <= to)
  return [...all].sort((p, q) => lossAt(a, q.part, own, vs) - lossAt(a, p.part, own, vs)).slice(0, ASKED_MOST).map((c) => c.n).sort((p, q) => p - q)
}
export async function askOf(st: Studio): Promise<void> {
  const at = two(st)
  if (!at) return
  const own = st.s.slots[at[0]]!.post, vs = st.s.slots[at[1]]!, other = vs.local ? null : vs.post
  if (st.engine?.playing) st.toggle()   // it would run on behind the sheet
  return openAsk({ lap: own.id, corners: cornersIn(st, ...at), ...(other ? { vs: other.id } : {}), ...(other && !other.mine && !other.demo ? { to: other.author.handle } : {}) })
}
