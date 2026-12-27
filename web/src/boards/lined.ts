// What the lines of two laps say of their two receivers (compare/apart.ts), wherever laps have places (SRV-83.5): leaderboards, records and duels then call level what Compare does. The lines are asked
// for only where they can change what is said. Pure: the page's own store (between.ts) and the server (server/src/between.ts) decide by the same rules, each with its own way to the lines.
import { FAR_S, twoOf } from '../compare/apart'
import { isLevel, placeLevel, type Timed } from '../compare/level'

export type Lap = Timed & { id: string; lapTimeS: number }
/** s: under it the two are level by their lines; 0: these say nothing. */
export type Between = (a: Lap, b: Lap) => number
export type Two = readonly [Lap, Lap]
export const NONE: Between = () => 0
export { twoOf }

/** `work` once without the lines, to see which pairs it asks for, and again with them. `farS`: none further apart; what a driver gained on a lap of their own is as open however much it is, so there: Infinity. */
export async function lined<T>(work: (by: Between) => T, ask: (two: readonly Two[]) => Promise<Between>, farS = FAR_S): Promise<T> {
  const two = new Map<string, Two>(), is = work((a, b) => { const by = a.lapTimeS - b.lapTimeS; if (a.id !== b.id && Math.abs(by) < farS && !isLevel(by, placeLevel(a, b, 0))) two.set(twoOf(a.id, b.id), [a, b]); return 0 })
  return two.size ? work(await ask([...two.values()])) : is
}
/** Rows of a leaderboard, one after another, each with what its line says beside the first's and beside that of the place above. `above`: whose place is before the first of these. */
export const rowsBy = <T extends { post: Lap; lined?: readonly [number, number] }>(rows: readonly T[], by: Between, first: Lap | undefined = rows[0]?.post, above?: Lap): T[] => rows.map((r, i) => {
  const next = i ? rows[i - 1]!.post : above, s = [first ? by(first, r.post) : 0, next ? by(next, r.post) : 0] as const
  return s[0] || s[1] ? { ...r, lined: s } : r
})
