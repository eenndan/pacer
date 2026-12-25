// What happened to somebody, laid down when it happens (Activity). `key` names the thing: the same one again changes nothing, and what is taken back takes its
// row along (`unsay`). Both are pieces of the batch that does the thing. The words are made when read (domains/activity.ts).
import type { ActivityItem } from '../../web/src/social/contracts'
import type { Ctx } from './ctx'
import { sql, type Sql } from './sql'

export interface Say { to: string; kind: ActivityItem['kind']; key: string; at?: number; who?: string; /** Ids alone: lap, by, comment, club, challenge, analysis ... */ data?: Record<string, unknown> }
/** Never to oneself, unless `who` is given; never where one of the two blocked or `to` muted the other. */
export const say = (c: Ctx, n: Say): Sql => sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT ${n.to}, ${n.kind}, ${n.who ?? c.who}, ${n.at ?? c.now}, ${n.key}, ${JSON.stringify(n.data ?? {})}
  WHERE (${n.to} <> ${n.who ?? c.who} OR ${n.who !== undefined}) AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = ${n.who ?? c.who} AND to_id = ${n.to}) OR (kind IN ('block', 'mute') AND by_id = ${n.to} AND to_id = ${n.who ?? c.who}))
  ON CONFLICT (user_id, key) DO NOTHING`
export const unsay = (key: string, to?: string): Sql => (to ? sql`DELETE FROM news WHERE key = ${key} AND user_id = ${to}` : sql`DELETE FROM news WHERE key = ${key}`)
