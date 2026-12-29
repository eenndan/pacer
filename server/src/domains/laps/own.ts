// What the questions about one's own laps have in common.
import type { LapPost, User } from '../../../../web/src/social/contracts'
import { handlesIn } from '../../../../web/src/social/mention'
import { plainText } from '../../../../web/src/social/outside'
import { lost, mayNot, need, type Ctx } from '../../ctx'
import { lapsBy } from '../../dress'
import { seesLap, unblocked } from '../../see'
import { list, sql, Sql } from '../../sql'
import { say } from '../../news'
import type { LapAt } from './told'

export interface OwnRow {
  id: string; author_id: string; track_id: string; lap_time_s: number; created_at: number; vehicle_class: string; conditions: string; visibility: string; caption: string; mentions: string | null; setup: string | null; weight_kg: number | null; weight_for: string
  media_state: string | null; poster_key: string | null; clip_key: string | null; tele_key: string | null; kept_by: string | null; demo: number; tags: string | null; open_at: number | null; hidden_at: number | null
}
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** What was typed, as it is kept. */
export const typed = (s: string, most: number): string => plainText(s.trim().slice(0, most))
export const atOf = (r: OwnRow): LapAt => ({ id: r.id, author: r.author_id, track: r.track_id, vehicleClass: r.vehicle_class, at: r.created_at })

/** One of the reader's own laps; `file`: or one they keep out of a file. Another's is refused in `line`, one they may not see is not there. */
export async function ownLap(c: Ctx, id: unknown, line: string, file = false): Promise<OwnRow> {
  need(c)
  const r = typeof id === 'string' ? await c.one<OwnRow>(sql`SELECT l.* FROM laps l WHERE l.id = ${id} AND ${seesLap(c)}`) : null
  if (!r) throw lost('That lap')
  if (r.author_id !== c.who || (r.kept_by && !file)) throw mayNot(line)
  return r
}
/** A lap as its own page has it. */
export async function whole(c: Ctx, id: string): Promise<LapPost> { const p = (await lapsBy(c, [id], true)).get(id); if (!p) throw lost('That lap'); return p }

/** Whom a caption names, as `laps.mentions` has it: only `user.id` is read again, the rest is looked up (dress.ts). */
export interface Named { handle: string; user: Pick<User, 'id'>; at: number }
/** Those named before stay who they were, whatever their handle is now; anybody else counts from now on. */
export async function names(c: Ctx, text: string, was: readonly Named[] = []): Promise<Named[]> {
  const all = handlesIn(text), anew = all.filter((h) => !was.some((n) => n.handle === h))
  const found = anew.length ? await c.all<{ id: string; handle: string }>(sql`SELECT id, handle FROM users WHERE handle IN ${list(anew)} AND banned_at IS NULL AND ${unblocked(c, new Sql('users.id', []))}`) : []
  return all.flatMap((handle) => {
    const kept = was.find((n) => n.handle === handle), u = found.find((x) => x.handle === handle)
    return kept ?? (u ? { handle, user: { id: u.id }, at: was.find((n) => n.user.id === u.id)?.at ?? c.now } : [])
  })
}
/** Pieces of the batch that keeps the caption: those named are told, those named no more are not. */
export const mentioned = (c: Ctx, lap: string, now: readonly Named[]): Sql[] => [
  sql`DELETE FROM news WHERE key = ${`mention:${lap}`} AND user_id NOT IN ${list(now.map((n) => n.user.id))}`,
  // Of whose account is closed for good only the place is left (leave.ts).
  ...now.filter((n) => n.user.id !== 'gone').map((n) => say(c, { to: n.user.id, kind: 'mention', key: `mention:${lap}`, at: n.at, data: { lap }, on: sql`EXISTS (SELECT 1 FROM laps WHERE id = ${lap})` })),
]
