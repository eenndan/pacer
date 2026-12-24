import { partLevel } from '../compare/types'

/** `by`: whose corner it is, as a place among the laps; more than one: level, so nobody's alone. `ms`: ahead of the next, or of the first who is not level. */
export interface King { n: number; by: number[]; ms: number }
export function kingsOf(corners: readonly { n: number; ms: readonly number[]; /** What each lap asks for (compare/types.ts partLevel). */ level: readonly number[] }[]): King[] {
  return corners.map(({ n, ms, level }) => {
    const order = ms.map((_, i) => i).sort((a, b) => ms[a]! - ms[b]!), best = ms[order[0]!]!, by = order.filter((i) => ms[i]! - best < partLevel({ level: [...level] }, order[0], i)), next = order[by.length]
    return { n, by, ms: next === undefined ? 0 : ms[next]! - best }
  })
}
