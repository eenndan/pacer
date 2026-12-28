// What a coach does, out of what stands between the reader and others (looks.ts). Pure.
import type { BesideRow, User } from '../community/types'

const ASKED = 2, PAIRS = 3
/** Those one had to do with as a coach has, the last first: they stand first where the list is made. */
export function withWhom(rows: readonly BesideRow[]): User[] {
  const real = rows.filter((x) => !x.sample).sort((a, b) => b.at - a.at), gave = real.filter((x) => x.kind === 'review' && x.mine), asked = real.filter((x) => x.kind === 'ask' && !x.mine)
  return [...new Map([...gave, ...asked].map((x) => [x.who.id, x.who])).values()]
}
/** Whether that is what a coach does. `pairs`: of other people's laps, held against each other. */
export const does = (rows: readonly BesideRow[], pairs: number): boolean => rows.some((x) => !x.sample && x.kind === 'review' && x.mine) || new Set(rows.flatMap((x) => (!x.sample && x.kind === 'ask' && !x.mine ? [x.who.id] : []))).size >= ASKED || pairs >= PAIRS
