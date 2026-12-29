// What happened to somebody, laid down when it happens (Activity). `key` names the thing: the same one again changes nothing, and what is taken back takes its
// row along (`unsay`). Both are pieces of the batch that does the thing. The words are made when read (domains/activity.ts).
import type { ActivityItem } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import type { FilmNotice } from './domains/laps/films'
import type { NoticeData } from './domains/people/reports'
import { TRUE, list, sql, type Sql } from './sql'

/** What stands in `data`, by kind: ids, and figures as they were. Names, times and texts are looked up when read, and what the reader may not see then is left out:
 *  a row here does not say that its lap is still theirs to see. `lap` and `by` are always ids of LAPS (deleting one takes its rows along, by an index on both). */
export interface NewsData {
  like: { lap: string }                                    // like:<lap>:<who>
  comment: { lap: string; comment: string }                // comment:<comment>
  reply: { lap: string; comment: string }                  // reply:<comment>
  mention: { lap: string; comment?: string }               // mention:<comment>, or mention:<lap> in its caption. Written of a private lap too: it shows once the lap may be seen
  /** `lap`: the reader's, which was the record; `by`: the lap that took it. Dated as that lap is. */
  beaten: { lap: string; by: string }                      // beaten:<lap>
  /** `lap`: the reader's best then; `by`: the rival's lap that got ahead of it. */
  rival: { lap: string; by: string }                       // rival:<by>
  goal: { lap: string; goal: string; targetS: number }     // goal:<goal>, who: the reader. Kept right by domains/laps/told.ts; dropping a goal: unsay(`goal:<id>`)
  /** Whoever rang the bell for the driver: one row for a day on which they share. By the first lap of it; those since then are counted when it is read. */
  posted: { again?: 1 }                                    // posted:<lap>. `again`: laid down for another lap once, the first having gone
  follow: Record<string, never>                            // follow:<who>
  reaction: { lap: string; atM: number; what: string }     // reaction:place:<lap>:<bin>:<who>
  analysis: { analysis: string }                           // analysis:<analysis>
  'review-asked': { ask: string }                          // review-asked:<ask>
  reviewed: { ask: string; review: string }                // reviewed:<review>
  duel: { duel: string; text?: 'accepted' }                // duel:<duel>, to the one asked; duel-on:<duel>, to the one who asked
  'duel-turn': { duel: string; by: string }                // duel-turn:<duel>
  'duel-ended': { duel: string; text: 'won' | 'lost' | 'level' | 'lapsed' }   // duel-ended:<duel>
  ending: { challenge: string }                            // ending:<challenge>, who: the reader
  ended: { challenge: string }                             // ended:<challenge>, who: the reader
  passed: { challenge: string; lap: string; by: string }   // passed:<challenge>:<by>
  day: { day: string; text?: 'in' | 'over' }                // day:<day>, to the one asked; day-in:<day>:<who>, to who asked them; day-over:<day>, who: the reader
  /** `asks`: about a day. By it what waits for an answer is found (0109). */
  club: { post: string; asks?: 1 }                              // club-post:<post>, to everybody in the club but who is quiet
    // club-changed:<post>, to who had said whether they come, one row however often it is changed: `changed`, and `words`, `laps` where these are others; date, time and place are held against what they had answered to when it is read. `knew`: as they knew it before what is new in it; `told`: when words or laps were new in it last
    | { post: string; asks?: 1; changed: 1; words?: 1; laps?: 1; told?: number; knew?: { on?: string; at?: string; track?: string; w?: string; l?: string; seen?: 1 } }
    | { club: string; off: string; had?: string }          // club-off:<post>, to who said they come. `had`: the date they had said it of
  'club-answer': { post: string }                          // club-answer:<post>, to who said it: one row, with the last who answered
  notice: NoticeData | FilmNotice                          // notice:<kind>:<id>, or film:<lap>, who: the reader. Staff hid something of theirs, or put it back; `noticeOf` (people/reports.ts) has the words
}
export interface Say { to: string; kind: ActivityItem['kind']; key: string; at?: number; who?: string; /** Ids alone: lap, by, comment, club, challenge, analysis ... */ data?: Record<string, unknown>; /** Only where this holds, in the same batch. */ on?: Sql }
/** Never to oneself, unless `who` is given; never where one of the two blocked or `to` muted the other. Their open pages are told by themselves, once the question
 *  is answered (index.ts, cron.ts); whoever writes such rows with SQL of their own tells them 'activity'. */
export const say = (c: Ctx, n: Say): Sql => { c.told.add(n.to); if (n.at !== undefined && n.at !== c.now) c.surely.add(n.to); return sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT ${n.to}, ${n.kind}, ${n.who ?? c.who}, ${n.at ?? c.now}, ${n.key}, ${JSON.stringify(n.data ?? {})}
  WHERE (${n.to} <> ${n.who ?? c.who} OR ${n.who !== undefined}) AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = ${n.who ?? c.who} AND to_id = ${n.to}) OR (kind IN ('block', 'mute') AND by_id = ${n.to} AND to_id = ${n.who ?? c.who})) AND ${n.on ?? TRUE}
  ON CONFLICT (user_id, key) DO NOTHING` }
export const unsay = (key: string, to?: string): Sql => (to ? sql`DELETE FROM news WHERE key = ${key} AND user_id = ${to}` : sql`DELETE FROM news WHERE key = ${key}`)
/** All that is told of these laps, by whomever, whichever lap of it they are. */
export const unsayLap = (ids: readonly string[]): Sql => sql`DELETE FROM news WHERE json_extract(data, '$.lap') IN ${list(ids)} OR json_extract(data, '$.by') IN ${list(ids)}`
