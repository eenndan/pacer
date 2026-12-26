// The lines of two laps out of the database (web/src/boards/lined.ts). A lap's line never changes, so a pair is worked out once and kept (migrations/0077_apart.sql), some 2 ms each.
import type { LapTrace } from '../../web/src/social/contracts'
import { linesS } from '../../web/src/compare/apart'
import { type Between, type Two, lined, twoOf } from '../../web/src/boards/lined'
import type { Ctx } from './ctx'
import { list, sql } from './sql'

/** So many new ones a question, however often it asks: of a long leaderboard that nobody opened before the next look has the rest. */
const MOST = 60, spent = new WeakMap<Ctx, number>()
/** `most`: for what is decided for good, all of them. */
export const between = (c: Ctx, most = MOST) => async (all: readonly Two[]): Promise<Between> => {
  const ids = all.map(([{ id: a }, { id: b }]) => (a < b ? [a, b] : [b, a]) as [string, string]), key = JSON.stringify(ids)
  const known = new Map((await c.all<{ a_id: string; b_id: string; ms: number }>(sql`SELECT s.* FROM json_each(${key}) j CROSS JOIN laps_between s ON s.a_id = j.value ->> 0 AND s.b_id = j.value ->> 1`)).map((r) => [twoOf(r.a_id, r.b_id), r.ms / 1000]))
  const todo = ids.filter(([a, b]) => !known.has(twoOf(a, b))).slice(0, Math.max(0, most - (spent.get(c) ?? 0)))
  spent.set(c, (spent.get(c) ?? 0) + todo.length)
  if (todo.length) {
    const lines = new Map((await c.all<{ id: string; trace: string }>(sql`SELECT lap_id AS id, trace FROM lap_data WHERE lap_id IN ${list(new Set(todo.flat()))}`)).map((r) => [r.id, JSON.parse(r.trace) as LapTrace])), made: [string, string, number][] = []
    for (const [a, b] of todo) { const [p, q] = [lines.get(a), lines.get(b)]; if (p && q) { const s = linesS(p, q); known.set(twoOf(a, b), s); made.push([a, b, Math.round(1000 * s)]) } }
    await c.run(sql`INSERT INTO laps_between (a_id, b_id, ms) SELECT a.id, b.id, j.value ->> 2 FROM json_each(${JSON.stringify(made)}) j CROSS JOIN laps a ON a.id = j.value ->> 0 CROSS JOIN laps b ON b.id = j.value ->> 1 WHERE true ON CONFLICT DO NOTHING`)
  }
  return (a, b) => known.get(twoOf(a.id, b.id)) ?? 0
}
/** Laps that an answer has beside each other without their lines: each first one is told with what the two lines say (compare/apart.ts `Besides`), so that the page says of them what Compare does. */
export async function besides<A extends Two[0] & { beside?: Record<string, number> }>(c: Ctx, all: readonly (readonly [A, Two[1]])[]): Promise<void> {
  const s = await lined((by) => all.map(([a, b]) => by(a, b)), between(c))
  all.forEach(([a, b], i) => { if (s[i]) (a.beside ??= {})[b.id] = s[i] })
}
