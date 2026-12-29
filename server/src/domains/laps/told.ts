// What a lap does to others' Activity: a record or a best that was beaten, a goal reached (strive.ts, items.ts have the rules). Laid down when the lap comes, and
// set right when it goes, is opened, closed, hidden or put into another class.
import { whoSee } from '../../hears'
import type { Ctx } from '../../ctx'
import { rework } from '../../held'
import { counts, ranks } from '../../see'
import { LEVEL_S } from '../../../../web/src/compare/types'
import { sql, Sql } from '../../sql'
import { moved } from '../moved'

/** Where a lap stands, or stood. `track`: its id, also as SQL. */
export interface LapAt { id: string; author: string; track: string | Sql; vehicleClass: string; at: number; /** It is shared, or opened, in this very batch: whoever rang the bell for its driver hears of it, and of nothing that is only put right. */ opens?: boolean }

const R = (l: string): Sql => ranks(l)
/** So many are told that one lap went past them (SRV-99): whoever pinned its driver first, then whom the driver follows as well, then those it came past by the least; whoever switched racing off, or is shut out, after all of them. Each costs eight rows written, and of a driver whom 20,000
 *  follow who all drive there one lap wrote 156,000: $0.16, and two seconds in which nobody else was answered. To somebody far behind a well-known driver it is no news that they are faster. Who is left out stays so: for the next lap the driver is ahead of them already. */
export const PASSED_MOST = 1000
const free = (a: string, b: string): Sql => new Sql(`(NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${a} AND x.to_id = ${b}) AND NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${b} AND x.to_id = ${a}))`, [])

/** Pieces for a batch, after the one that changes the lap: its row says how it is now, or is gone. Of a lap put into another class: for both. */
const shared = (l: string): Sql => new Sql(`(${l}.visibility IN ('public', 'followers') AND ${l}.gone_at IS NULL AND ${l}.hidden_at IS NULL AND ${l}.kept_by IS NULL AND ${l}.demo = 0)`, [])
/** A day of a driver's laps is one line: from the first that is told, so long. Not by the date: a day at a track in the east of Australia has midnight in it, by the store's clock. */
export const POSTED_MS = 20 * 36e5
/** Of whoever rang the bell for a driver (`bell` in ties.ts; SRV-99): a line for a day on which that driver shares, not one for each lap. The line stays when its lap goes out of sight, and is then in no list and no count (activity.ts):
 *  laid down anew, a lap that is hidden and shown again rang each time; and no lap rings twice, for the line has its id. What is told is the lap itself, or, where one went or was put right, the last there is of that day, dated as it is: whoever looked since has seen the page without it. */
function rung(c: Ctx, p: LapAt): Sql[] {
  if (!p.opens && p.at < c.now - POSTED_MS) return []   // a lap from before is no news, however it comes back into sight: a driver who is let in again has years of them
  // Shared by mistake, taken back, and shared anew: who looked in between saw nothing. The line is theirs for the new lap, and calls once more; once, or it could be done all day.
  const again = p.opens ? [sql`UPDATE news SET at = ${c.now}, key = ${`posted:${p.id}`}, data = '{"again":1}' WHERE user_id IN (SELECT by_id FROM ties WHERE kind = 'bell' AND to_id = ${p.author}) AND at > ${c.now - POSTED_MS} AND who_id = ${p.author} AND kind = 'posted' AND data = '{}' AND key <> ${`posted:${p.id}`}
      AND EXISTS (SELECT 1 FROM laps e WHERE e.id = ${p.id} AND ${shared('e')}) AND NOT EXISTS (SELECT 1 FROM laps e WHERE e.id = substr(news.key, 8) AND ${shared('e')}) AND NOT EXISTS (SELECT 1 FROM laps e WHERE e.author_id = ${p.author} AND e.created_at >= news.at AND e.id <> ${p.id} AND ${shared('e')})`] : []
  return [...again, sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT t.by_id, 'posted', p.author_id, ${p.opens ? c.now : sql`p.created_at`}, 'posted:' || p.id, '{}'
      FROM laps p JOIN ties t ON t.kind = 'bell' AND t.to_id = p.author_id AND ${p.opens ? sql`1` : sql`t.at <= p.created_at`}
      WHERE p.id = (SELECT e.id FROM laps e WHERE e.author_id = ${p.author} AND ${p.opens ? sql`e.id = ${p.id}` : sql`e.created_at > ${c.now - POSTED_MS}`} AND ${shared('e')} ORDER BY e.created_at DESC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM news n WHERE n.user_id = t.by_id AND n.at > ${c.now - POSTED_MS} AND n.who_id = p.author_id AND (n.kind = 'posted'
        -- One of that day went past them, or took their record: that is told already, and says that the driver drove; but to whoever switched racing off it is not.
        OR (n.kind IN ('rival', 'beaten') AND NOT EXISTS (SELECT 1 FROM kept q WHERE q.user_id = t.by_id AND q.c = 'my-look' AND q.id = 'quiet' AND instr(json_extract(q.v, '$.v'), 'race')))))
      AND NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'mute' AND x.by_id = t.by_id AND x.to_id = p.author_id) AND ${free('t.by_id', 'p.author_id')}
      -- Where more than so many rang it, others each time, and with the next lap those who are left.
      ORDER BY (t.at + ${c.now % 1000003}) * 7919 % 1000003, t.by_id LIMIT ${PASSED_MOST} ON CONFLICT (user_id, key) DO NOTHING`]
}

export function told(c: Ctx, p: LapAt): Sql[] {
  const there = (l: string): Sql => sql`${new Sql(`${l}.track_id`, [])} = ${p.track} AND ${new Sql(`${l}.vehicle_class`, [])} = ${p.vehicleClass} AND ${R(l)}`
  const its = sql`user_id = ${p.author} AND track_id = ${p.track} AND vehicle_class = ${p.vehicleClass}`
  return [
    // Who went past it is news as long as it is a best of its author's, whoever sees it now (SRV-102.9).
    sql`DELETE FROM news WHERE kind IN ('beaten', 'rival') AND (json_extract(data, '$.lap') = ${p.id} OR json_extract(data, '$.by') = ${p.id})
      AND NOT (kind = 'rival' AND json_extract(data, '$.lap') = ${p.id} AND EXISTS (SELECT 1 FROM laps e WHERE e.id = ${p.id} AND e.track_id = ${p.track} AND e.vehicle_class = ${p.vehicleClass} AND ${counts('e')}))`,
    // The record's history from this lap on: the lap that stood before it, and those since. The plus takes the column's type off, or the index on what JSON says is not used and all that
    // was ever told is read.
    sql`DELETE FROM news WHERE kind = 'beaten' AND json_extract(data, '$.lap') IN (SELECT +l.id FROM laps l WHERE ${there('l')} AND l.created_at >= ${p.at} AND l.id <> ${p.id})`,
    sql`WITH here AS (
        SELECT l.id, l.author_id, l.lap_time_s, l.created_at FROM laps l WHERE ${there('l')} AND l.created_at >= ${p.at} AND NOT (l.created_at = ${p.at} AND l.id < ${p.id})
        UNION ALL SELECT * FROM (SELECT l.id, l.author_id, l.lap_time_s, l.created_at FROM laps l WHERE ${there('l')} AND (l.created_at < ${p.at} OR (l.created_at = ${p.at} AND l.id < ${p.id})) ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1)),
      run AS (SELECT *, MIN(lap_time_s) OVER (ORDER BY created_at, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS was FROM here),
      steps AS (SELECT *, LAG(id) OVER w AS prev, LAG(author_id) OVER w AS whose FROM run WHERE was IS NULL OR lap_time_s < was WINDOW w AS (ORDER BY created_at, id))
      INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT whose, 'beaten', author_id, created_at, 'beaten:' || prev, json_object('lap', prev, 'by', id) FROM steps
      WHERE prev IS NOT NULL AND whose <> author_id AND ${free('whose', 'author_id')} ON CONFLICT (user_id, key) DO UPDATE SET who_id = excluded.who_id, at = excluded.at, data = excluded.data`,
    // (Their best: all they drove there, whoever sees it, for only they are told; SRV-102.9.)
    // Whoever pinned its author, or follows them (SRV-101: somebody back after three weeks was told of likes, and not who had gone past them), once this one is the first ahead of their best; not where it took their record, which is told already. A lap that was level with it was not ahead: the next that is, is told.
    sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT t.by_id, 'rival', p.author_id, p.created_at, 'rival:' || p.id, CASE t.kind WHEN 'rival' THEN json_object('lap', m.id, 'by', p.id) ELSE json_object('lap', m.id, 'by', p.id, 'followed', 1) END
      FROM laps p JOIN ties t ON t.kind IN ('rival', 'follow') AND t.to_id = p.author_id AND t.at <= p.created_at
      JOIN laps m ON m.id = (SELECT e.id FROM laps e WHERE e.author_id = t.by_id AND e.track_id = ${p.track} AND e.vehicle_class = ${p.vehicleClass} AND ${counts('e')} AND (e.created_at < p.created_at OR (e.created_at = p.created_at AND e.id < p.id)) ORDER BY e.lap_time_s, e.created_at, e.id LIMIT 1)
      WHERE p.id = ${p.id} AND ${there('p')} AND p.lap_time_s < m.lap_time_s
      AND (t.kind = 'rival' OR NOT EXISTS (SELECT 1 FROM ties r WHERE r.kind = 'rival' AND r.by_id = t.by_id AND r.to_id = t.to_id AND r.at <= p.created_at))
      AND NOT EXISTS (SELECT 1 FROM laps e WHERE e.author_id = p.author_id AND ${there('e')} AND (e.created_at < p.created_at OR (e.created_at = p.created_at AND e.id < p.id)) AND e.lap_time_s < m.lap_time_s - CASE WHEN p.lap_time_s < m.lap_time_s - ${LEVEL_S} THEN ${LEVEL_S} ELSE 0 END)
      AND NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'mute' AND x.by_id = t.by_id AND x.to_id = p.author_id) AND ${free('t.by_id', 'p.author_id')}
      -- By the index on what JSON says, for which the plus takes the column's type off: without it all that was ever told was read once for each who follows (SRV-99).
      AND NOT EXISTS (SELECT 1 FROM news n WHERE +n.user_id = t.by_id AND n.kind = 'beaten' AND json_extract(n.data, '$.by') = +p.id)
      ORDER BY EXISTS (SELECT 1 FROM kept q WHERE q.user_id = t.by_id AND q.c = 'my-look' AND q.id = 'quiet' AND instr(json_extract(q.v, '$.v'), 'race')) OR EXISTS (SELECT 1 FROM users u WHERE u.id = t.by_id AND u.banned_at IS NOT NULL), t.kind = 'rival' DESC, EXISTS (SELECT 1 FROM ties b WHERE b.kind = 'follow' AND b.by_id = p.author_id AND b.to_id = t.by_id) DESC, m.lap_time_s, t.by_id LIMIT ${PASSED_MOST} ON CONFLICT (user_id, key) DO NOTHING`,
    // The author's goals there, each with the first lap that reached it; whoever may see that lap.
    sql`DELETE FROM news WHERE user_id = ${p.author} AND key IN (SELECT 'goal:' || id FROM goals WHERE ${its})`,
    sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT g.user_id, 'goal', g.user_id, p.created_at, 'goal:' || g.id, json_object('lap', p.id, 'goal', g.id, 'targetS', g.target_s)
      FROM (SELECT * FROM goals WHERE ${its}) g JOIN laps p ON p.id = (SELECT e.id FROM laps e WHERE e.author_id = g.user_id AND e.track_id = g.track_id AND e.vehicle_class = g.vehicle_class
        AND e.kept_by IS NULL AND e.demo = 0 AND e.gone_at IS NULL AND e.created_at >= g.set_at AND ROUND(e.lap_time_s * 1000) < ROUND(g.target_s * 1000) ORDER BY e.created_at, e.id LIMIT 1) WHERE 1 ON CONFLICT (user_id, key) DO NOTHING`,
    ...rung(c, p),
    ...rework(sql`track_id = ${p.track} AND vehicle_class = ${p.vehicleClass}`),
    ...moved.flatMap((f) => f(c, p)),
  ]
}
/** Of each class at each track where this person has a lap their first one: when all of them come or go at once, the records' histories are told anew from there on. */
export const firsts = async (c: Ctx, author: string): Promise<LapAt[]> => (await c.all<{ id: string; track_id: string; vehicle_class: string; at: number }>(sql`SELECT id, track_id, vehicle_class, MIN(created_at) AS at FROM laps WHERE author_id = ${author} AND kept_by IS NULL GROUP BY track_id, vehicle_class`))
  .map((r) => ({ id: r.id, author, track: r.track_id, vehicleClass: r.vehicle_class, at: r.at }))
/** Who has something about this lap in their Activity; whom it is about before those who only follow its driver. And who was told in this very question that the driver shared. */
export const hears = async (c: Ctx, id: string): Promise<string[]> => whoSee(c, id, (await c.all<{ user_id: string }>(sql`SELECT user_id FROM (SELECT * FROM (SELECT user_id, MIN(json_extract(data, '$.followed') IS NOT NULL) AS late FROM news WHERE json_extract(data, '$.lap') = ${id} OR json_extract(data, '$.by') = ${id} GROUP BY user_id)
  UNION ALL SELECT n.user_id, 1 FROM laps l JOIN news n ON n.key = 'posted:' || l.id AND n.at = ${c.now} WHERE l.id = ${id}) GROUP BY user_id ORDER BY MIN(late) LIMIT 200`)).map((r) => r.user_id))
