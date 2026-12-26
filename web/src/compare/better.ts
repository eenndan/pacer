// Two laps of one's own that GPS cannot tell apart leave nothing to do (SRV-74). Among the other clean laps of that recording there may be one that was quicker than both
// of them in some corner, by more than GPS leaves open: that is a lap to look at, and the page then says what it did there (toTry.ts). It is looked for among many laps and
// many corners, so it is asked for twice what one pair is, as a one-off is (habit.ts): part_check.ts counts how often equal laps are said to differ. Pure, no DOM.
//
// Where GPS wandered (SRV-78) one lap alone says too little: the quickest of many is the one GPS is furthest off on. There it takes three laps that were quicker than both, and the
// one named is the middle one of them, not the best. Its film, where there is one, is then laid on the driver's own, and has the last word (Usual.tsx). drift_check.ts
// counts how often that is wrong; docs/research/many-laps.md tells it, and what else many laps were asked and could not tell.
import { USUAL } from './habit'
import type { LapIn } from './mostly'
import { type CompareAnswer, type Part, partLevel } from './types'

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

/** So many laps have to have been quicker there than both; by how many times what GPS can tell: with no film to ask, and before one is asked, as the film then judges by itself; and how many
 *  corners it is asked about, a lap being some 25 s of work. */
export const STRAYED = { laps: 3, alone: 1.5, first: 0.75, tries: 2 } as const
/** Of laps of ONE recording whose GPS wandered: for each corner where that many were quicker than both, the middle one of them; the most first. */
export function often(parts: readonly Pick<Part, 'corner'>[], two: readonly LapIn[], others: readonly (LapIn & { key: string })[], times: number): Better[] {
  return parts.flatMap(({ corner: n }, k): Better[] => {
    if (n === undefined) return []
    const all = others.flatMap((x): Better[] => {
      const p = x.parts[k], after = x.parts[k + 1], by = two.map((y) => {
        const q = y.parts[k], out = y.parts[k + 1], asks = times * Math.max(p?.less ?? Infinity, q?.less ?? Infinity), ms = p && q ? q.ms - p.ms : 0
        return ms >= asks && after && out && ms + out.ms - after.ms >= asks ? ms : 0
      }), ms = Math.min(...by)
      return ms ? [{ key: x.key, n, by, ms }] : []
    }).sort((x, y) => y.ms - x.ms)
    return all.length < STRAYED.laps ? [] : [all[all.length >> 1]!]
  }).sort((x, y) => y.ms - x.ms)
}
/** What the films of that lap (0) and the driver's own (1) say of the corner: ms the own one is slower; null: they do not bear it out, or cannot tell. As the page says it of the two. */
export function borne(a: CompareAnswer, n: number): number | null {
  const k = a.parts.findIndex((p) => p.corner === n), p = a.parts[k], ms = p ? p.ms[1]! - p.ms[0]! : 0
  return p && a.laps[1]!.filmed && ms >= partLevel(p) ? ms : null
}
