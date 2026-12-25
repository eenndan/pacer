// Many laps through one track's corners, but for those that lie on none of the others (WEB-320, WEB-322): matched by distance alone such a lap has its
// corners elsewhere, and while it is asked with the rest it moves theirs too. The first that most of the others lie on is the reference.
import type { LapTelemetry, Track } from '../social/contracts'
import { askCompare } from './ask'
import type { CompareAnswer } from './types'

const TRIES = 3
/** `on`: which of the laps are in the answer, its reference first. null: no two of them lie on one another. One lap alone is with itself. `held`: the first is
 *  known to be good. */
export async function together(laps: readonly LapTelemetry[], outline: Track['outline'], held = false): Promise<{ w: CompareAnswer; on: number[] } | null> {
  const ask = (on: readonly number[]) => askCompare({ laps: on.map((i) => laps[i]!), ref: 0, outline }), all = laps.map((_, i) => i)
  let best: number[] = []
  for (let k = 0; k < (held ? 1 : Math.min(TRIES, laps.length)); k++) {
    const of = [k, ...all.filter((i) => i !== k)], w = await ask(of), on = of.filter((_, i) => w.laps[i]!.real)
    if (on.length === laps.length) return { w, on }
    if (on.length > best.length) best = on
    if (2 * on.length > laps.length) break
  }
  return best.length > 1 || held ? { w: await ask(best), on: best } : null
}
