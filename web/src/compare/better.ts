// Two laps of one's own that GPS cannot tell apart leave nothing to do (SRV-74). Among the other clean laps of that recording there may be one that was quicker than both
// of them in some corner, by more than GPS leaves open: that is a lap to look at, and the page then says what it did there (toTry.ts). It is looked for among many laps and
// many corners, so it is asked for twice what one pair is, as a one-off is (habit.ts): part_check.ts counts how often equal laps are said to differ. Pure, no DOM.
import { USUAL } from './habit'
import type { LapIn } from './mostly'
import { type Part, partLevel } from './types'

/** `key`: that lap; `n`: the corner; `by`: by how much it was quicker there than either of the two, ms; `ms`: than the nearer. */
export interface Better { key: string; n: number; by: number[]; ms: number }
export function better(parts: readonly Pick<Part, 'corner'>[], two: readonly LapIn[], others: readonly (LapIn & { key: string })[]): Better | null {
  let best: Better | null = null
  // By a steady clock alone: by the others the largest of so many is truly less than half of its figure about every other time.
  const known = (x: LapIn): boolean => !x.unsteady
  if (!two.every(known)) return null
  parts.forEach(({ corner: n }, k) => {
    if (n === undefined) return
    for (const x of others) if (known(x)) {
      const p = x.parts[k], after = x.parts[k + 1]
      if (!p) continue
      const by = two.map((y) => {
        const q = y.parts[k], out = y.parts[k + 1], asks = q ? USUAL.times * partLevel({ level: [p.level, q.level] }) : Infinity, ms = q ? q.ms - p.ms : 0
        // What was won in the corner and lost again on the way out of it was not won.
        return ms >= asks && (k + 1 >= parts.length || (after && out && ms + out.ms - after.ms >= asks)) ? ms : 0
      }), ms = Math.min(...by)
      if (ms > (best?.ms ?? 0)) best = { key: x.key, n, by, ms }
    }
  })
  return best
}
