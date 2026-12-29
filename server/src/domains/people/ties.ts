// What one person is to another: following, muted, blocked, a rival. Each a state one sets: said again it stays as it was, with its time.
import { recountAnalyses } from '../study/counted'
import { RIVALS_MAX, type User, type UserProfile } from '../../../../web/src/social/contracts'
import { type Ctx, lost, mayNot, need, no } from '../../ctx'
import { peopleOf, userFor, userOf, type UserRow } from '../../dress'
import { limit } from '../../limit'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { profilesOf } from '../../profile'
import { list, sql, Sql } from '../../sql'
import type { SocialPart, Table } from '../table'
import { recountComments, text } from './comments'

/** `bell`: they are told of each day on which that driver shares (laps/told.ts `rung`). Only of somebody they follow, and gone with that. The other is not told of it, as of being pinned. */
type Kind = 'follow' | 'mute' | 'block' | 'rival' | 'bell'
/** By handle. One the reader blocked is still found, to be unblocked; for whom somebody blocked, they are not there. */
export async function someone(c: Ctx, handle: unknown): Promise<User> {
  const r = await c.one<UserRow>(sql`SELECT ${userFor(c)} FROM users WHERE handle = ${text(handle).trim().replace(/^@/, '').toLowerCase()} AND banned_at IS NULL AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'block' AND by_id = users.id AND to_id = ${c.who})`)
  if (!r) throw lost('That driver')
  return userOf(r)
}
const profile = async (c: Ctx, u: User): Promise<UserProfile> => { const p = (await profilesOf(c, [u.id])).get(u.id); if (!p) throw lost('That driver'); return p }
const has = async (c: Ctx, kind: Kind, to: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = ${kind} AND by_id = ${c.who} AND to_id = ${to}`))
const free = (a: Sql, b: Sql): Sql => sql`(NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${a} AND x.to_id = ${b}) AND NOT EXISTS (SELECT 1 FROM ties x WHERE x.kind = 'block' AND x.by_id = ${b} AND x.to_id = ${a}))`
/** The last laps of theirs that others may have on the page. */
const lapsOfTheirs = async (c: Ctx, by: string, follows: boolean, only: Sql = follows ? sql`l.visibility <> 'private'` : sql`l.visibility = 'public'`): Promise<string[]> => (await c.all<{ id: string }>(sql`SELECT l.id FROM laps l WHERE l.author_id = ${by} AND l.kept_by IS NULL AND l.hidden_at IS NULL AND ${only} ORDER BY l.created_at DESC LIMIT 1000`)).map((l) => l.id)

/** What `a` and `b` did about each other's things goes, with what it told; their counts are counted anew. Pieces of a batch. */
function apart(a: string, b: string): Sql[] {
  const two = list([a, b]), other = (x: string) => sql`CASE ${new Sql(x, [])} WHEN ${a} THEN ${b} ELSE ${a} END`
  const of = (table: string, id: string, by: string) => sql`${new Sql(by, [])} IN ${two} AND EXISTS (SELECT 1 FROM ${new Sql(`${table} o WHERE o.id = ${id} AND o.author_id`, [])} = ${other(by)})`
  return [
    sql`DELETE FROM ties WHERE kind IN ('follow', 'rival', 'bell', 'mine') AND ((by_id = ${a} AND to_id = ${b}) OR (by_id = ${b} AND to_id = ${a}))`,
    sql`DELETE FROM comments WHERE ${of('laps', 'comments.lap_id', 'comments.author_id')}`,
    sql`DELETE FROM marks WHERE what = 'lap-like' AND ${of('laps', 'marks.of_id', 'marks.by_id')}`,
    sql`DELETE FROM marks WHERE what = 'comment-like' AND ${of('comments', 'marks.of_id', 'marks.by_id')}`,
    sql`DELETE FROM marks WHERE what = 'analysis-like' AND ${of('analyses', 'marks.of_id', 'marks.by_id')}`,
    sql`DELETE FROM analysis_comments WHERE ${of('analyses', 'analysis_comments.analysis_id', 'analysis_comments.author_id')}`,
    // 'comment:<id>' and 'place:<lap>:<bin>'
    sql`DELETE FROM reactions WHERE of_id LIKE 'comment:%' AND ${of('comments', 'substr(reactions.of_id, 9)', 'reactions.by_id')}`,
    sql`DELETE FROM reactions WHERE of_id LIKE 'place:%' AND ${of('laps', "rtrim(rtrim(substr(reactions.of_id, 7), '0123456789'), ':')", 'reactions.by_id')}`,
    sql`DELETE FROM news WHERE (user_id = ${a} AND who_id = ${b}) OR (user_id = ${b} AND who_id = ${a})`,
    recountComments(sql`author_id IN ${two}`),
    sql`UPDATE laps SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'lap-like' AND of_id = laps.id) WHERE author_id IN ${two} AND likes > 0`,
    sql`UPDATE comments SET likes = (SELECT COUNT(*) FROM marks WHERE what = 'comment-like' AND of_id = comments.id) WHERE author_id IN ${two} AND likes > 0`,
    recountAnalyses(sql`author_id IN ${two} AND (likes > 0 OR comments > 0)`),
  ]
}

async function set(c: Ctx, kind: Kind, handle: unknown, on: unknown, line: string): Promise<UserProfile> {
  const me = need(c).id, u = await someone(c, handle), yes = on === undefined || on === null ? true : on
  if (typeof yes !== 'boolean') throw no('That could not be read.')
  if (u.id === me) throw no(line)
  if ((kind === 'follow' || kind === 'rival' || kind === 'bell') && yes && (await has(c, 'block', u.id))) throw mayNot(`You blocked ${u.name}: unblock them first.`)
  const was = await has(c, kind, u.id)
  if (was === yes) return profile(c, u)
  await limit(c, 'tie', 300, 36e5)
  // Asked before a block takes the following away: of laps for followers only a follower hears that they are gone (hears.ts).
  const [i, they] = kind === 'block' || kind === 'mute' ? await Promise.all([has(c, 'follow', u.id), c.one(sql`SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${u.id} AND to_id = ${me}`).then(Boolean)]) : [true, true]
  const key = `follow:${me}`, mine = sql`${me}`, theirs = sql`${u.id}`, few = kind === 'rival' ? sql`(SELECT COUNT(*) FROM ties t JOIN users r ON r.id = t.to_id WHERE t.kind = 'rival' AND t.by_id = ${me} AND r.banned_at IS NULL) < ${RIVALS_MAX}` : kind === 'bell' ? sql`EXISTS (SELECT 1 FROM ties f WHERE f.kind = 'follow' AND f.by_id = ${me} AND f.to_id = ${u.id})` : sql`1`
  const put = sql`INSERT INTO ties (kind, by_id, to_id, at) SELECT ${kind}, ${me}, ${u.id}, ${c.now} WHERE ${kind === 'follow' || kind === 'rival' || kind === 'bell' ? free(mine, theirs) : sql`1`} AND ${few} ON CONFLICT DO NOTHING`
  const drop = sql`DELETE FROM ties WHERE kind = ${kind} AND by_id = ${me} AND to_id = ${u.id}`
  if (!yes) await c.batch([drop, ...(kind === 'follow' ? [sql`DELETE FROM ties WHERE kind = 'bell' AND by_id = ${me} AND to_id = ${u.id}`, unsay(key, u.id)] : [])])
  // A block in the same moment: nobody hears of a following that did not come about.
  else await c.batch([put, ...(kind === 'follow' ? [say(c, { to: u.id, kind: 'follow', key }), sql`DELETE FROM news WHERE key = ${key} AND user_id = ${u.id} AND NOT EXISTS (SELECT 1 FROM ties WHERE kind = 'follow' AND by_id = ${me} AND to_id = ${u.id})`] : kind === 'block' ? apart(me, u.id) : [])])
  if (kind === 'rival' && yes && !(await has(c, 'rival', u.id))) throw no(`You have ${RIVALS_MAX} rivals: unpin one first.`)
  if (kind === 'bell' && yes && !(await has(c, 'bell', u.id))) throw no(`Follow ${u.name} first.`)

  if (kind === 'follow') { tell(c, [u.id], { names: ['activity', 'people'] }); if (!yes) tell(c, [me], { gone: { all: await lapsOfTheirs(c, u.id, true, sql`l.visibility = 'followers'`), following: await lapsOfTheirs(c, u.id, true) } }) }
  if (kind === 'mute' && yes) tell(c, [me], { gone: { feed: await lapsOfTheirs(c, u.id, i) } })
  if (kind === 'block' && yes) {
    // Each hears which laps are gone, and neither whose doing it was.
    const names = ['activity', 'comments', 'messages', 'stories', 'duels', 'analyses', 'analysis-talk', 'review-asks', 'reviews', 'sets'], [his, my] = await Promise.all([lapsOfTheirs(c, u.id, i), lapsOfTheirs(c, me, they)])
    tell(c, [me], { names, gone: { all: his } })
    tell(c, [u.id], { names, gone: { all: my } })
  }
  return profile(c, u)
}

export const social = {
  user: async (c, handle) => profile(c, await someone(c, handle)),
  follow: (c, handle, on) => set(c, 'follow', handle, on, "You can't follow yourself."),
  mute: (c, handle, on) => set(c, 'mute', handle, on, "You can't mute yourself."),
  block: (c, handle, on) => set(c, 'block', handle, on, "You can't block yourself."),
  rival: (c, handle, on) => set(c, 'rival', handle, on, "You can't be your own rival."),
  hidden: async (c) => {
    const of = async (kind: Kind): Promise<User[]> => (c.me ? (await c.all<UserRow>(sql`SELECT ${userFor(c, 'u')} FROM ties t JOIN users u ON u.id = t.to_id WHERE t.kind = ${kind} AND t.by_id = ${c.who} AND u.banned_at IS NULL ORDER BY t.at DESC`)).map(userOf) : [])
    const [muted, blocked] = await Promise.all([of('mute'), of('block')]), still = await peopleOf(c, muted.map((u) => u.id)), mine = new Set(blocked.map((u) => u.id))
    // One who blocked the reader is not there; one the reader both muted and blocked is in both.
    return { muted: muted.filter((u) => still.has(u.id) || mine.has(u.id)), blocked }
  },
} satisfies SocialPart

export const ties = { bell: (c: Ctx, handle: unknown, on: unknown) => set(c, 'bell', handle, on, 'You know when you share.') } satisfies Table
