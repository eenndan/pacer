// What the maker of a club says to everybody in it, and what each of them answers (SRV-99, migrations/0090_told.sql). Who may see a club is another matter (`clubRow`): this is for those who are in it, from the moment
// they are to the moment they leave, and to anybody else it was never there.
import type { ClubAnswer, ClubPost, ClubPosts } from '../../../../web/src/community/types'
import { CLUB_ANSWER_MAX, CLUB_POST_MAX } from '../../../../web/src/community/types'
import { isDay } from '../../../../web/src/clubs/rules'
import { KEY_RE } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { cursorIn, cursorOf, lost, mayNot, need, newId, no, wordIn, type Ctx } from '../../ctx'
import { peopleOf } from '../../dress'
import { giveBack, limit } from '../../limit'
import { tell } from '../../live'
import { unsay } from '../../news'
import { cut } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import { knowsTrack, seesTrack } from '../../tracks'
import { clubRow, isIn, membersOf } from '../groups'
import type { Table } from '../table'

const of = (s: string): Sql => new Sql(s, [])
/** So many are a page; of one so many answers are named. */
const PAGE = 10, NAMED = 300, ANSWERS = 3000, HOUR = 36e5
/** Theirs to read, of `club_posts p`: in the club now, which staff did not hide, said by nobody who is shut out or with whom there is a block. */
export const readsPost = (c: Ctx): Sql => and(isIn(of('p.club_id'), sql`${c.who}`), sql`(p.hidden_at IS NULL OR p.by_id = ${c.who})`, sql`p.by_id NOT IN ${cut(c)}`, sql`EXISTS (SELECT 1 FROM clubs WHERE id = p.club_id AND (hidden_at IS NULL OR made_by = ${c.who}))`)
/** An answer `a` to it the reader may know of: of somebody who is in it still. */
export const readsAnswer = (c: Ctx): Sql => and(sql`EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = p.club_id AND m.user_id = a.user_id AND m.left_at IS NULL)`, sql`(a.hidden_at IS NULL OR a.user_id = ${c.who})`, sql`a.user_id NOT IN ${cut(c)}`)

interface Row { id: string; club_id: string; by_id: string; at: number; text: string; on_date: string | null; at_time: string | null; t_id: string | null; t_name: string | null }
const rowsOf = (c: Ctx, where: Sql, most: number): Promise<Row[]> => c.all<Row>(sql`SELECT p.id, p.club_id, p.by_id, p.at, p.text, p.on_date, p.at_time, t.id AS t_id, t.name AS t_name FROM club_posts p LEFT JOIN tracks t ON t.id = p.track_id AND (${seesTrack(c)} OR t.id = (SELECT home_track_id FROM clubs WHERE id = p.club_id))
  WHERE ${and(where, readsPost(c))} ORDER BY p.at DESC, p.id DESC LIMIT ${most}`)
async function dressed(c: Ctx, rows: readonly Row[]): Promise<ClubPost[]> {
  if (!rows.length) return []
  // Words of somebody the reader muted are left out; that they come is not.
  const said = await c.all<{ id: string; post_id: string; user_id: string; yes: number | null; text: string; at: number }>(sql`SELECT a.id, a.post_id, a.user_id, a.yes, CASE WHEN a.user_id IN (SELECT to_id FROM ties WHERE kind = 'mute' AND by_id = ${c.who}) THEN '' ELSE a.text END AS text, a.at
    FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.post_id IN ${list(rows.map((r) => r.id))} AND ${readsAnswer(c)} ORDER BY a.at DESC, a.id LIMIT ${ANSWERS}`)
  const by = new Map(rows.map((r) => [r.id, said.filter((a) => a.post_id === r.id)])), people = await peopleOf(c, [...rows.map((r) => r.by_id), ...[...by.values()].flatMap((all) => all.slice(0, NAMED).map((a) => a.user_id))])
  return rows.flatMap((r): ClubPost[] => {
    const who = people.get(r.by_id), all = by.get(r.id)!, own = all.find((a) => a.user_id === c.who), yes = (n: number) => all.filter((a) => a.yes === n).length
    return who ? [{ id: r.id, by: who, at: r.at, text: r.text, ...(r.on_date ? { day: { on: r.on_date, ...(r.at_time ? { at: r.at_time } : {}), ...(r.t_id ? { track: { id: r.t_id, name: r.t_name! } } : {}), yes: yes(1), no: yes(0) } } : {}), of: all.length, ...(r.by_id === c.who ? { mine: true as const } : {}), ...(own ? { me: { ...(own.yes === null ? {} : { yes: !!own.yes }), text: own.text } } : {}),
      answers: all.slice(0, NAMED).flatMap((a): ClubAnswer[] => { const user = people.get(a.user_id); return user ? [{ id: a.id, user, at: a.at, ...(a.yes === null ? {} : { yes: !!a.yes }), text: a.text }] : [] }) }] : []
  })
}
/** In it, or the club has nothing of the kind to show. */
async function member(c: Ctx, id: unknown) { need(c); const k = await clubRow(c, id); if (!k.member) throw mayNot('Join the club first.'); return k }
const postAt = async (c: Ctx, id: unknown): Promise<Row> => { need(c); const [r] = await rowsOf(c, sql`p.id = ${wordIn(id)}`, 1); if (!r) throw lost(); return r }
const words = (v: unknown, most: number): string => { const t = typeof v === 'string' && v.length < 4 * most ? plainText(v).trim() : null; if (t === null || t.length > most) throw no(`Say it in ${most} letters at most.`); return t }
const keys = <T extends object>(v: unknown, ...of_: (keyof T & string)[]): Partial<Record<keyof T, unknown>> => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !(of_ as string[]).includes(k))) throw no('That could not be read.'); return v }
const newsOf = (id: string) => ({ post: `club-post:${id}`, answer: `club-answer:${id}` })
const heard = async (c: Ctx, club: string): Promise<void> => tell(c, await membersOf(c, club), { names: ['club-posts', 'activity'] })

export const posts = {
  /** Newest first. `quiet`: the reader wants none of it in Activity. */
  posts: async (c, id: unknown, cursor?: unknown): Promise<ClubPosts> => {
    const k = await member(c, id), at = cursorIn(cursor as string, 2), rows = await rowsOf(c, and(sql`p.club_id = ${k.id}`, at && sql`(p.at, p.id) < (${at[0]}, ${at[1]})`), PAGE + 1), on = rows.slice(0, PAGE), last = on.at(-1)
    const quiet = await c.one(sql`SELECT 1 FROM club_members WHERE club_id = ${k.id} AND user_id = ${c.who} AND quiet_at IS NOT NULL`)
    return { items: await dressed(c, on), next: rows.length > PAGE && last ? cursorOf(last.at, last.id) : null, ...(quiet ? { quiet: true } : {}) }
  },
  /** To everybody who is in, by who made the club: in their Activity, but for those who are quiet, or blocked or muted who says it. The same `key` again says nothing twice. */
  tell: async (c, id: unknown, what: unknown, key?: unknown): Promise<ClubPost> => {
    const k = await member(c, id), me = need(c)
    if (k.made_by !== me.id) throw mayNot('Only who made the club can tell everybody.')
    if (key !== undefined && key !== null && (typeof key !== 'string' || !KEY_RE.test(key))) throw no('That could not be read.')
    const pid = newId('cp', c, (key as string | null) ?? undefined), had = await rowsOf(c, sql`p.id = ${pid}`, 1)
    if (had.length) return (await dressed(c, had))[0]!
    const w = keys<{ text: 1; on: 1; at: 1; trackId: 1 }>(what, 'text', 'on', 'at', 'trackId'), text = words(w.text, CLUB_POST_MAX), on = w.on ?? null, at = w.at ?? null, track = w.trackId ?? null
    if (!text && !on) throw no('Write what everybody should know.')
    if (on !== null && (typeof on !== 'string' || !isDay(on) || Date.parse(on) < c.now - 2 * 864e5 || Date.parse(on) > c.now + 800 * 864e5)) throw no('Pick a day that is still to come.')
    if (at !== null && (on === null || typeof at !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at))) throw no('That is no time of day.')
    if (track !== null && (on === null || typeof track !== 'string' || !(track === k.home_track_id || await knowsTrack(c, track)))) throw no("That track isn't here.")
    await limit(c, 'club-tell', 5, HOUR)
    const [n] = await c.batch([
      sql`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time, track_id) SELECT ${pid}, id, ${me.id}, ${c.now}, ${text}, ${on}, ${at}, ${track} FROM clubs WHERE id = ${k.id} AND made_by = ${me.id} ON CONFLICT DO NOTHING`,
      sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, p.at, ${newsOf(pid).post}, ${JSON.stringify({ post: pid })} FROM club_posts p JOIN club_members m ON m.club_id = p.club_id WHERE p.id = ${pid} AND m.left_at IS NULL AND m.quiet_at IS NULL AND m.user_id <> p.by_id
        AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = p.by_id AND to_id = m.user_id) OR (kind IN ('block', 'mute') AND by_id = m.user_id AND to_id = p.by_id)) ON CONFLICT (user_id, key) DO NOTHING`,
    ])
    // Pressed twice at once it was said once.
    if (!n) await giveBack(c, 'club-tell', HOUR)
    else await heard(c, k.id)
    const now = await rowsOf(c, sql`p.id = ${pid}`, 1)
    if (!now.length) throw lost('That club')
    return (await dressed(c, now))[0]!
  },
  /** One answer a person: what is not named stays as it was; with neither left it is taken back. Who asked is told in one line, however many answer. */
  answer: async (c, id: unknown, what: unknown): Promise<ClubPost> => {
    const p = await postAt(c, id), w = keys<{ yes: 1; text: 1 }>(what, 'yes', 'text'), was = await c.one<{ yes: number | null; text: string }>(sql`SELECT yes, text FROM club_answers WHERE post_id = ${p.id} AND user_id = ${c.who}`)
    if (w.yes !== undefined && w.yes !== null && typeof w.yes !== 'boolean') throw no('That could not be read.')
    if (w.yes !== undefined && w.yes !== null && !p.on_date) throw no('It asks about no day.')
    if (w.yes !== undefined && p.on_date && Date.parse(p.on_date) < c.now - 2 * 864e5) throw no('That day is over.')
    const yes = w.yes === undefined ? was?.yes ?? null : w.yes === null ? null : +w.yes, text = w.text === undefined ? was?.text ?? '' : words(w.text, CLUB_ANSWER_MAX)
    if (yes !== (was?.yes ?? null) || text !== (was?.text ?? '')) {
      await limit(c, 'club-answer', 60, HOUR)
      const there = sql`EXISTS (SELECT 1 FROM club_posts p WHERE p.id = ${p.id} AND ${isIn(of('p.club_id'), sql`${c.who}`)})`
      await c.batch(yes === null && !text ? [sql`DELETE FROM club_answers WHERE post_id = ${p.id} AND user_id = ${c.who}`] : [
        // What staff hid stays out of sight while its words are the same.
        sql`INSERT INTO club_answers (id, post_id, user_id, yes, text, at) SELECT ${newId('ca')}, ${p.id}, ${c.who}, ${yes}, ${text}, ${c.now} WHERE ${there} ON CONFLICT (post_id, user_id) DO UPDATE SET yes = excluded.yes, hidden_at = CASE WHEN text = excluded.text THEN hidden_at END, text = excluded.text, at = excluded.at`,
        sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT p.by_id, 'club-answer', ${c.who}, ${c.now}, ${newsOf(p.id).answer}, ${JSON.stringify({ post: p.id })} FROM club_posts p WHERE p.id = ${p.id} AND p.by_id <> ${c.who} AND ${there}
          AND EXISTS (SELECT 1 FROM club_members WHERE club_id = p.club_id AND user_id = p.by_id AND left_at IS NULL AND quiet_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = ${c.who} AND to_id = p.by_id) OR (kind IN ('block', 'mute') AND by_id = p.by_id AND to_id = ${c.who})) ON CONFLICT (user_id, key) DO UPDATE SET who_id = excluded.who_id, at = excluded.at`,
      ])
      await heard(c, p.club_id)
    }
    return (await dressed(c, [await postAt(c, p.id)]))[0]!
  },
  /** Taken back by who said it, with every answer. One that is not there is no error. */
  dropPost: async (c, id: unknown): Promise<void> => {
    need(c)
    const p = await c.one<{ id: string; club_id: string }>(sql`SELECT id, club_id FROM club_posts WHERE id = ${wordIn(id)} AND by_id = ${c.who}`)
    if (!p) return
    await c.batch([sql`DELETE FROM club_posts WHERE id = ${p.id} AND by_id = ${c.who}`, unsay(newsOf(p.id).post), unsay(newsOf(p.id).answer)])
    await heard(c, p.club_id)
  },
  setQuiet: async (c, id: unknown, on: unknown): Promise<void> => {
    const k = await member(c, id)
    if (typeof on !== 'boolean') throw no('That could not be read.')
    await c.run(sql`UPDATE club_members SET quiet_at = ${on ? c.now : null} WHERE club_id = ${k.id} AND user_id = ${c.who} AND left_at IS NULL`)
    tell(c, [c.who], { names: ['club-posts'] })
  },
} satisfies Table

/** For Activity: those of these the reader may read still, with how many come. */
export async function postsIn(c: Ctx, ids: readonly string[]): Promise<Map<string, { text: string; club: { id: string; name: string }; on: string | null; yes: number; of: number; mine: number }>> {
  if (!ids.length) return new Map()
  const n = (more: Sql) => sql`(SELECT COUNT(*) FROM club_answers a WHERE a.post_id = p.id AND ${readsAnswer(c)} AND ${more})`
  return new Map((await c.all<{ id: string; text: string; club: string; name: string; on: string | null; yes: number; of: number; mine: number }>(sql`SELECT p.id, p.text, k.id AS club, k.name, p.on_date AS "on", ${n(sql`a.yes = 1`)} AS yes, ${n(sql`1`)} AS "of", ${n(sql`a.user_id = ${c.who}`)} AS mine
    FROM club_posts p JOIN clubs k ON k.id = p.club_id WHERE p.id IN ${list(new Set(ids))} AND ${readsPost(c)}`)).map((r) => [r.id, { ...r, club: { id: r.club, name: r.name } }]))
}
/** For a report: the words, and whose they are. */
export const saidAt = (c: Ctx, kind: 'club-post' | 'club-answer', id: string): Promise<{ id: string; by: string; text: string } | null> => (kind === 'club-post'
  ? c.one(sql`SELECT p.id, p.by_id AS "by", p.text FROM club_posts p WHERE p.id = ${id} AND ${readsPost(c)}`)
  : c.one(sql`SELECT a.id, a.user_id AS "by", a.text FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.id = ${id} AND ${readsPost(c)} AND ${readsAnswer(c)}`))
