// Apart from card.ts, whose store keeps a channel open to the other tabs: a check that loads it never ends.
import { MAX_ITEMS } from '../analysis/focusMax'
import type { Corner } from './card'

/** The card with what the focus list has of it now, `now` (its corners keep their ids), and what it had. Own words outlast a corner's place in that list, which knows nothing of
 *  them (SRV-101); and none of it pushes out what is there without a figure. */
export function focused(was: readonly Corner[], now: readonly Corner[]): Corner[] {
  const left = was.filter((c) => !now.some((x) => x.id === c.id) && (!c.base || (c.words && (c.pair || c.spot !== undefined)))).map((c): Corner => { const { base: _, auto: __, ...rest } = c; return c.base ? rest : c })
  return [...now.slice(0, Math.max(0, Math.max(MAX_ITEMS, was.length) - left.length)), ...left]
}
