// Which corner is meant while the laps stand beside each other: by what to try (TryIt.tsx), by a computer's figures beside the films (Desk.tsx), and by "next corner" (SRV-103). Each had an answer of its own: the films played C8, what to try
// named it, and the figures under it were those of C2.
import { sides } from './names'
import type { Studio } from './store'
import { beginAt, startAt } from './toTry'
import type { CompareAnswer, CornerCard } from './types'
import { cornerOn, first } from './walk'

type State = Pick<Studio['s'], 'slots' | 'focus' | 'part' | 'stretch' | 'by' | 'usual'>
/** `most`: the one that costs the most, and why it is put first; `there`: the one in what plays. */
/** `row`: the corner whose row plays, with its way out (walk.ts `rowOn`): the run up to it may begin in the one before, and that one was named (SRV-104.37). */
export function litIn(answer: CompareAnswer, s: State, row: number | null = null): { most: ReturnType<typeof beginAt>; there: CornerCard | null } | null {
  const { slots, focus, part, stretch } = s, who = sides(slots, focus)
  if (!who) return null
  const usual = s.by === 'usual' ? s.usual : null, most = beginAt(answer, who.own, who.vs, usual && who.own === focus ? first(answer, focus, usual) : null)
  // A corner that plays with the way out of it, or several parts together, is one row of the list and no part by itself: "Try in C2" stood there while C8 played, and would have been kept (SRV-104).
  const inRow = part !== null || (stretch[0] <= 0 && stretch[1] >= 1) ? [] : answer.corners.filter((k) => k.apex >= stretch[0] && k.apex <= stretch[1])
  const its = row === null ? null : answer.corners.find((k) => k.part === row) ?? null
  return { most, there: its ?? (inRow.length ? startAt({ ...answer, corners: inRow }, who.own, who.vs)?.c ?? (inRow.length === 1 ? inRow[0]! : null) : null) }
}
/** That corner: the one that was chosen, or the last before a way that was; else the one that plays; else the dearest; else the first there is. */
export function litCorner(answer: CompareAnswer, s: State, row: number | null = null): CornerCard | null {
  const { part } = s, chosen = part === null ? null : answer.corners.filter((k) => k.part <= part).at(-1) ?? null
  if (chosen) return chosen
  const lit = litIn(answer, s, row)
  return lit?.there ?? lit?.most?.c ?? answer.corners[0] ?? null
}
export const nextCorner = (st: Studio, by: 1 | -1): void => st.corner(by, st.s.answer ? litCorner(st.s.answer, st.s, cornerOn(st))?.part ?? null : null)
