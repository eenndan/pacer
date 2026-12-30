// Films nobody looks at (SRV-44): off unless the host sets it (docs/DEPLOY.md, section 5). FILMS_SMALL_AFTER and FILMS_COVER_AFTER, in days: after so long without a view a lap keeps only the small
// version its driver's browser made, or only its cover. The driver is told two weeks before; a view, or their word, and it stays. The lap itself, its figures and its telemetry never change.
import { need, no, type Ctx, type Env } from '../../ctx'
import { say, unsay } from '../../news'
import { ranks } from '../../see'
import { sql, Sql } from '../../sql'
import { ownLap } from './own'

const DAY = 864e5
export const NOTICE_DAYS = 14
export type Less = 'small' | 'cover'
/** Days, or null: not set. A month at the least, for somebody has to be able to answer. */
const daysOf = (v: unknown): number | null => { const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : 0; return n >= 30 && n <= 3650 ? n : null }
export const filmRules = (env: Env): Record<Less, number | null> => ({ small: daysOf(env.FILMS_SMALL_AFTER), cover: daysOf(env.FILMS_COVER_AFTER) })

/** Never touched: what its driver keeps, the record of a class at a track, a lap in one of its driver's highlights; nor a copy out of a file, which no recording here could bring back. */
const spared = sql`(f.keep = 1 OR l.kept_by IS NOT NULL
  OR (${ranks('l')} AND NOT EXISTS (SELECT 1 FROM laps e WHERE e.track_id = l.track_id AND e.vehicle_class = l.vehicle_class AND ${ranks('e')} AND e.lap_time_s < l.lap_time_s))
  OR EXISTS (SELECT 1 FROM highlights h, json_each(h.stories) j JOIN stories s ON s.id = j.value WHERE h.by_id = l.author_id AND s.body ->> '$.attach.postId' = l.id))`
/** `FROM films f JOIN laps l`: there is something to be had by it. */
const can = (what: Less): Sql => (what === 'small' ? sql`f.less IS NULL AND f.small_key IS NOT NULL` : sql`1`)
const FROM = sql`films f JOIN laps l ON l.id = f.lap_id AND l.clip_key IS NOT NULL`

/** Looked at: whatever was to come is off. Once a day is enough. */
export function looked(c: Ctx, lap: string, seen: number | null): void {
  if (seen === null || seen > c.now - DAY) return
  c.later(c.batch([sql`UPDATE films SET seen_at = ${c.now}, told = NULL, told_at = NULL WHERE lap_id = ${lap}`, unsay(`film:${lap}`)]))
}
export async function quietFilms(c: Ctx): Promise<void> {
  // A rule that was taken back is forgotten by those it was said to.
  const rules = filmRules(c.env)
  for (const what of ['cover', 'small'] as const) {
    const days = rules[what]
    if (days === null) { await c.batch([sql`DELETE FROM news WHERE key IN (SELECT 'film:' || lap_id FROM films WHERE told = ${what})`, sql`UPDATE films SET told = NULL, told_at = NULL WHERE told = ${what}`]); continue }
    await putAway(c, what, days)
    const soon = await c.all<{ id: string; who: string }>(sql`SELECT l.id, l.author_id AS who FROM ${FROM} WHERE f.keep = 0 AND f.seen_at < ${c.now - (days - NOTICE_DAYS) * DAY} AND f.told IS NULL AND ${can(what)} AND NOT ${spared} ORDER BY f.seen_at LIMIT 200`)
    for (let i = 0; i < soon.length; i += 25) await c.batch(soon.slice(i, i + 25).flatMap(({ id, who }) => [
      sql`UPDATE films SET told = ${what}, told_at = ${c.now} WHERE lap_id = ${id} AND told IS NULL AND seen_at < ${c.now - (days - NOTICE_DAYS) * DAY}`, unsay(`film:${id}`),
      say(c, { to: who, who, kind: 'notice', key: `film:${id}`, data: { film: what, lap: id, days: days - NOTICE_DAYS, at: c.now + NOTICE_DAYS * DAY }, on: sql`EXISTS (SELECT 1 FROM films WHERE lap_id = ${id} AND told_at = ${c.now})` }),
    ]))
  }
}
/** Those told two weeks ago and not looked at since. Whether that still holds is asked in each statement: somebody may be looking at this moment. */
async function putAway(c: Ctx, what: Less, days: number): Promise<void> {
  const due = sql`f.told = ${what} AND f.told_at <= ${c.now - NOTICE_DAYS * DAY} AND f.seen_at < ${c.now - days * DAY} AND ${can(what)} AND NOT ${spared}`
  for (const { id } of await c.all<{ id: string }>(sql`SELECT l.id FROM ${FROM} WHERE ${due} LIMIT 200`)) {
    const is = sql`EXISTS (SELECT 1 FROM ${FROM} WHERE l.id = ${id} AND ${due})`, let_go = (key: Sql) => sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key = (${key}) AND ${is}`
    await c.batch([
      let_go(sql`SELECT clip_key FROM laps WHERE id = ${id}`),
      ...(what === 'small' ? [] : [let_go(sql`SELECT small_key FROM films WHERE lap_id = ${id}`), sql`UPDATE lap_data SET clip_t = NULL WHERE lap_id = ${id} AND ${is}`]),
      // The films' row first says that it is done, for the lap's own row is part of the question.
      what === 'small'
        ? sql`UPDATE films SET less = 'small', told = 'done' WHERE lap_id = ${id} AND ${is}`
        : sql`UPDATE films SET less = 'cover', told = 'done' WHERE lap_id = ${id} AND ${is}`,
      what === 'small'
        ? sql`UPDATE laps SET clip = json_patch(clip, (SELECT small FROM films WHERE lap_id = ${id})), clip_key = (SELECT small_key FROM films WHERE lap_id = ${id}) WHERE id = ${id} AND ${done(id)}`
        : sql`UPDATE laps SET clip = NULL, clip_key = NULL, media_state = CASE WHEN poster_key IS NULL THEN 'failed' ELSE 'still' END, media_line = CASE WHEN poster_key IS NULL THEN 'The video was put away: nobody had watched it for a long time.' END WHERE id = ${id} AND ${done(id)}`,
      sql`UPDATE films SET small_key = NULL, small = NULL, told = NULL, told_at = NULL WHERE lap_id = ${id} AND told = 'done'`,
    ])
  }
}
const done = (id: string): Sql => sql`EXISTS (SELECT 1 FROM films WHERE lap_id = ${id} AND told = 'done')`

/** Its driver's word that the film stays, or no more. */
export async function keepFilm(c: Ctx, id: unknown, on: unknown = true): Promise<void> {
  need(c)
  if (typeof on !== 'boolean') throw no('That cannot be asked.')
  const r = await ownLap(c, id, 'Only its driver can keep the video of a lap.')
  await c.batch([sql`UPDATE films SET keep = ${on}, told = NULL, told_at = NULL WHERE lap_id = ${r.id}`, unsay(`film:${r.id}`)])
}
/** Pieces of the batch that gives a lap another film, or none: `clip` with its small version, if one came. What was put away before is made good. */
export const filmed = (c: Ctx, id: string, clip: boolean, small?: { key: string; figures: string }): { before: Sql[]; after: Sql[] } => ({
  before: [sql`UPDATE blobs SET used_by = NULL, at = 0 WHERE key = (SELECT small_key FROM films WHERE lap_id = ${id})`],
  after: [
    clip ? sql`INSERT INTO films (lap_id, seen_at, small_key, small) SELECT id, ${c.now}, ${small?.key}, ${small?.figures} FROM laps WHERE id = ${id} ON CONFLICT (lap_id) DO UPDATE SET seen_at = excluded.seen_at, small_key = excluded.small_key, small = excluded.small, told = NULL, told_at = NULL, less = NULL`
      : sql`DELETE FROM films WHERE lap_id = ${id}`,
    unsay(`film:${id}`),
    ...(small ? [sql`UPDATE blobs SET used_by = ${`lap:${id}`} WHERE key = ${small.key} AND EXISTS (SELECT 1 FROM films WHERE lap_id = ${id} AND small_key = ${small.key})`] : []),
  ],
})
/** The data of a 'notice' about a film (news.ts), and how its driver reads it. */
export interface FilmNotice { film: Less; lap: string; /** So long nobody had looked. */ days: number; /** When it is put away. */ at: number }
/** By the reader's clock, as the lap's own page has it. */
export const filmNoticeOf = (d: FilmNotice, zone: number | null): string => `Nobody has watched the video of this lap for ${d.days} days. From ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d.at + (zone ?? 0) * 6e4)} only ${d.film === 'small' ? 'a small version' : 'its cover'} stays here. Watch it once or press Keep the video on its page, and it all stays.`
