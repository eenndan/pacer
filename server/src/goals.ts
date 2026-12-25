// A person's goals (WEB-119): a row says what was meant, everything else is counted from the laps there are now, as web/src/social/strive.ts `goalsOf` does.
import type { Goal, VehicleClass } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { refs } from './dress'
import { ranksFor, unmuted } from './see'
import { and, list, sql, type Sql } from './sql'
import { trackRows } from './tracks'

/** Driven by the reader and shared here, whoever may see it: what a best of theirs is made of. */
export const ownLaps = (c: Ctx): Sql => sql`l.author_id = ${c.who} AND l.gone_at IS NULL AND l.kept_by IS NULL AND l.demo = 0`
interface Row { id: string; track_id: string; vehicle_class: VehicleClass; target_s: number; set_at: number; lap_id: string | null; best: string | null; did: string | null; quicker: string | null }

/** Open ones first, the last set first; then the reached, the last reached first. */
export async function goalsOf(c: Ctx, id?: string): Promise<Goal[]> {
  if (!c.who) return []
  const here = sql`l.track_id = g.track_id AND l.vehicle_class = g.vehicle_class`
  // The plus keeps SQLite from going through everybody's laps by their date: one's own there are few.
  const rows = await c.all<Row>(sql`SELECT g.id, g.track_id, g.vehicle_class, g.target_s, g.set_at, (SELECT l.id FROM laps l WHERE l.id = g.lap_id AND ${here}) AS lap_id,
    (SELECT l.id FROM laps l WHERE ${here} AND ${ownLaps(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS best,
    (SELECT l.id FROM laps l WHERE ${here} AND ${ownLaps(c)} AND +l.created_at >= g.set_at AND l.lap_time_s < g.target_s ORDER BY +l.created_at, l.id LIMIT 1) AS did,
    (SELECT l.id FROM laps l WHERE ${here} AND ${ranksFor(c)} AND l.author_id <> ${c.who} AND ${unmuted(c, sql`l.author_id`)} AND l.lap_time_s < g.target_s ORDER BY l.lap_time_s DESC, l.created_at, l.id LIMIT 1) AS quicker
    FROM goals g WHERE ${and(sql`g.user_id = ${c.who}`, id !== undefined && sql`g.id = ${id}`)}`)
  if (!rows.length) return []
  const [laps, tracks] = await Promise.all([refs(c, rows.flatMap((r) => [r.lap_id, r.best, r.did, r.quicker].filter((x) => x !== null))), trackRows(c, sql`t.id IN ${list(new Set(rows.map((r) => r.track_id)))}`)])
  const of = (x: string | null) => (x ? laps.get(x) : undefined), at = new Map(tracks.map((t) => [t.id, t]))
  const all = rows.flatMap((r): Goal[] => {
    const t = at.get(r.track_id), lap = of(r.lap_id), reached = of(r.did)
    return t ? [{ id: r.id, track: { id: t.id, name: t.name, country: t.country, lengthM: t.length_m }, vehicleClass: r.vehicle_class, targetS: r.target_s, setAt: r.set_at, ...(lap ? { lap } : {}),
      best: of(r.best) ?? null, against: reached ? null : lap && lap.author.id !== c.who ? lap : of(r.quicker) ?? null, ...(reached ? { reached } : {}) }] : []
  })
  const when = (g: Goal): number => g.reached?.createdAt ?? g.setAt
  return all.sort((a, b) => +!!a.reached - +!!b.reached || when(b) - when(a) || (a.id < b.id ? 1 : -1))
}
