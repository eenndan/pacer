// What the maker of a club says to everybody in it, and what each of them answers (SRV-99, migrations/0090_told.sql). Who may see a club is another matter (`clubRow`): this is for those who are in it, from the moment
// they are to the moment they leave, and to anybody else it was never there.
import type { User } from '../../../../web/src/social/contracts'
import type { Attach, ClubAnswer, ClubPost, ClubPosts } from '../../../../web/src/community/types'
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
import { attached, attachedOne } from '../talk/attach'
import { attachIn } from '../talk/given'

const of = (s: string): Sql => new Sql(s, [])
/** So many are a page. Beside one stand the last few that come and the last few words; who answered is asked for by itself (`who`), so many at most. */
const PAGE = 5, FACES = 5, LINES = 3, NAMED = 3000, AHEAD = 3, HOUR = 36e5, DAY = 24 * HOUR, AGAIN = 20 * HOUR
/** What may go with it: what stands by itself to whoever is in the club. */
const WITH: ReadonlySet<Attach['kind']> = new Set(['lap', 'compare', 'analysis'])
/** Theirs to read, of `club_posts p`: in the club now, which staff did not hide, said by nobody who is shut out or with whom there is a block. */
export const readsPost = (c: Ctx): Sql => and(isIn(of('p.club_id'), sql`${c.who}`), sql`(p.hidden_at IS NULL OR p.by_id = ${c.who})`, sql`p.by_id NOT IN ${cut(c)}`, sql`EXISTS (SELECT 1 FROM clubs WHERE id = p.club_id AND (hidden_at IS NULL OR made_by = ${c.who}))`)
/** An answer `a` to it the reader may know of: of somebody who is in it still. */
export const readsAnswer = (c: Ctx): Sql => and(sql`EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = p.club_id AND m.user_id = a.user_id AND m.left_at IS NULL)`, sql`(a.hidden_at IS NULL OR a.user_id = ${c.who})`, sql`(a.yes IS NOT NULL OR a.text <> '')`, sql`a.user_id NOT IN ${cut(c)}`)

interface Row { id: string; club_id: string; by_id: string; at: number; text: string; on_date: string | null; at_time: string | null; attach: string | null; t_id: string | null; t_name: string | null }
const rowsOf = (c: Ctx, where: Sql, most: number): Promise<Row[]> => c.all<Row>(sql`SELECT p.id, p.club_id, p.by_id, p.at, p.text, p.on_date, p.at_time, p.attach, t.id AS t_id, t.name AS t_name FROM club_posts p LEFT JOIN tracks t ON t.id = p.track_id AND (${seesTrack(c)} OR t.id = (SELECT home_track_id FROM clubs WHERE id = p.club_id))
  WHERE ${and(where, readsPost(c))} ORDER BY p.at DESC, p.id DESC LIMIT ${most}`)
/** The words of somebody the reader muted are left out; that they come is not. */
const wordsOf = (c: Ctx): Sql => sql`CASE WHEN a.user_id IN (SELECT to_id FROM ties WHERE kind = 'mute' AND by_id = ${c.who}) THEN '' ELSE a.text END`
interface Said { id: string; post_id: string; user_id: string; yes: number | null; text: string; at: number }
/** All of these the reader may know of, the last first. */
const saidIn = (c: Ctx, posts: readonly string[], most: number): Promise<Said[]> => c.all<Said>(sql`SELECT a.id, a.post_id, a.user_id, a.yes, ${wordsOf(c)} AS text, a.at FROM club_posts p CROSS JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(posts)} AND ${readsAnswer(c)} ORDER BY a.at DESC, a.id LIMIT ${most}`)
interface Few { of: number; yes: number; no: number; some: Said[] }
/** Of each how many answered, and the few that stand beside it: the reader's own, the last that come and the last with words. Read once, without the words, which are asked for of those few: in a club of a thousand
 *  hundreds answer, and the database read them nine times over to number and to count them. */
async function fewIn(c: Ctx, posts: readonly string[]): Promise<Map<string, Few>> {
  const out = new Map<string, Few & { faces: number; lines: number }>(posts.map((id) => [id, { of: 0, yes: 0, no: 0, some: [], faces: 0, lines: 0 }])), ids: string[] = []
  const all = await c.all<Omit<Said, 'text' | 'at'> & { w: number }>(sql`SELECT a.id, a.post_id, a.user_id, a.yes, ${wordsOf(c)} <> '' AS w FROM club_posts p CROSS JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(posts)} AND ${readsAnswer(c)} ORDER BY a.at DESC, a.id`)
  for (const a of all) {
    const k = out.get(a.post_id)!, face = a.yes === 1 && k.faces < FACES, line = !!a.w && k.lines < LINES
    k.of++; if (a.yes !== null) k[a.yes ? 'yes' : 'no']++
    if (face) k.faces++
    if (line) k.lines++
    if (face || line || a.user_id === c.who) ids.push(a.id)
  }
  if (ids.length) for (const a of await c.all<Said>(sql`SELECT a.id, a.post_id, a.user_id, a.yes, ${wordsOf(c)} AS text, a.at FROM club_answers a WHERE a.id IN ${list(ids)} ORDER BY a.at DESC, a.id`)) out.get(a.post_id)?.some.push(a)
  return out
}
const answersOf = (all: readonly Said[], people: ReadonlyMap<string, User>): ClubAnswer[] => all.flatMap((a) => { const user = people.get(a.user_id); return user ? [{ id: a.id, user, at: a.at, ...(a.yes === null ? {} : { yes: !!a.yes }), text: a.text }] : [] })
async function dressed(c: Ctx, rows: readonly Row[]): Promise<ClubPost[]> {
  if (!rows.length) return []
  const few = await fewIn(c, rows.map((r) => r.id)), with_ = rows.filter((r) => r.attach), [people, seen] = await Promise.all([peopleOf(c, [...rows.map((r) => r.by_id), ...[...few.values()].flatMap((k) => k.some.map((a) => a.user_id))]), with_.length ? attached(c, with_.map((r) => JSON.parse(r.attach!) as Attach)) : []]), its = new Map(with_.map((r, i) => [r.id, seen[i]!]))
  return rows.flatMap((r): ClubPost[] => {
    const who = people.get(r.by_id), n = few.get(r.id)!, own = n.some.find((a) => a.user_id === c.who)
    return who ? [{ id: r.id, by: who, at: r.at, text: r.text, ...(its.has(r.id) ? { attach: its.get(r.id)! } : {}), ...(r.on_date ? { day: { on: r.on_date, ...(r.at_time ? { at: r.at_time } : {}), ...(r.t_id ? { track: { id: r.t_id, name: r.t_name! } } : {}), yes: n.yes, no: n.no } } : {}), of: n.of, ...(r.by_id === c.who ? { mine: true as const } : {}), ...(own ? { me: { ...(own.yes === null ? {} : { yes: !!own.yes }), text: own.text } } : {}),
      answers: answersOf(n.some, people) }] : []
  })
}
/** In it, or the club has nothing of the kind to show. */
async function member(c: Ctx, id: unknown) { need(c); const k = await clubRow(c, id); if (!k.member) throw mayNot('Join the club first.'); return k }
const postAt = async (c: Ctx, id: unknown): Promise<Row> => { need(c); const [r] = await rowsOf(c, sql`p.id = ${wordIn(id)}`, 1); if (!r) throw lost(); return r }
const words = (v: unknown, most: number): string => { const t = typeof v === 'string' && v.length < 4 * most ? plainText(v).trim() : null; if (t === null || t.length > most) throw no(`Say it in ${most} letters at most.`); return t }
/** What a club is told has lines, as a result has (SRV-101): each is plain text, and no more than so many. */
const lined = (v: unknown): string => { const t = typeof v === 'string' && v.length < 4 * CLUB_POST_MAX ? v.split(/\r\n?|\n/).map(plainText).join('\n').replace(/\n{3,}/g, '\n\n').trim() : null; if (t !== null && t.split('\n').length > 30) throw no('Say it in 30 lines at most.'); if (t === null || t.length > CLUB_POST_MAX) throw no(`Say it in ${CLUB_POST_MAX} letters at most.`); return t }
const keys = <T extends object>(v: unknown, ...of_: (keyof T & string)[]): Partial<Record<keyof T, unknown>> => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !(of_ as string[]).includes(k))) throw no('That could not be read.'); return v }
const newsOf = (id: string) => ({ post: `club-post:${id}`, answer: `club-answer:${id}`, off: `club-off:${id}` })
const heard = async (c: Ctx, club: string, ...names: string[]): Promise<void> => tell(c, await membersOf(c, club), { names: ['club-posts', ...names] })
/** Who put the club out of their lists hears nothing of it in Activity. */
const kept = (club: Sql, who: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM hidden_groups WHERE user_id = ${who} AND kind = 'club' AND id = ${club})`
/** Of who said `p`, `who` wants to hear in Activity: in the club, not quiet, with no block between them, and who said it not muted. */
const hears = (who: Sql): Sql => and(sql`${who} <> p.by_id`, sql`EXISTS (SELECT 1 FROM club_members WHERE club_id = p.club_id AND user_id = ${who} AND left_at IS NULL AND quiet_at IS NULL)`, kept(of('p.club_id'), who),
  sql`NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = p.by_id AND to_id = ${who}) OR (kind IN ('block', 'mute') AND by_id = ${who} AND to_id = p.by_id))`)

export const posts = {
  /** Newest first. `asked`: this one too, however far down (Activity leads to it). `quiet`: the reader wants none of it in Activity. */
  posts: async (c, id: unknown, cursor?: unknown, asked?: unknown): Promise<ClubPosts> => {
    const k = await member(c, id), at = cursorIn(cursor as string, 2), rows = await rowsOf(c, and(sql`p.club_id = ${k.id}`, at && sql`(p.at, p.id) < (${at[0]}, ${at[1]})`), PAGE + 1), on = rows.slice(0, PAGE), last = on.at(-1)
    const quiet = await c.one(sql`SELECT 1 FROM club_members WHERE club_id = ${k.id} AND user_id = ${c.who} AND quiet_at IS NOT NULL`)
    // A day to come may have been asked about long before what was said last: it goes along, or nobody comes upon it. The reader's clock says whether it is over; here it is enough that it may not be.
    const far = at || rows.length <= PAGE ? [] : (await rowsOf(c, and(sql`p.club_id = ${k.id}`, sql`p.on_date >= ${new Date(c.now - DAY).toISOString().slice(0, 10)}`), 50)).filter((r) => !on.some((x) => x.id === r.id)).sort((a, b) => a.on_date! < b.on_date! ? -1 : a.on_date! > b.on_date! ? 1 : a.at - b.at).slice(0, AHEAD), one = !at && typeof asked === 'string' && ![...on, ...far].some((r) => r.id === asked) ? await rowsOf(c, and(sql`p.id = ${wordIn(asked)}`, sql`p.club_id = ${k.id}`), 1) : []
    far.push(...one)
    const all = await dressed(c, [...on, ...far]), late = new Set(far.map((r) => r.id))
    return { items: all.filter((p) => !late.has(p.id)), ...(far.length ? { ahead: all.filter((p) => late.has(p.id)) } : {}), next: rows.length > PAGE && last ? cursorOf(last.at, last.id) : null, ...(quiet ? { quiet: true } : {}) }
  },
  /** To everybody who is in, by who made the club: in their Activity, but for those who are quiet, or blocked or muted who says it. The same `key` again says nothing twice. */
  tell: async (c, id: unknown, what: unknown, key?: unknown): Promise<ClubPost> => {
    const k = await member(c, id), me = need(c)
    if (k.made_by !== me.id) throw mayNot('Only who made the club can tell everybody.')
    if (key !== undefined && key !== null && (typeof key !== 'string' || !KEY_RE.test(key))) throw no('That could not be read.')
    const pid = newId('cp', c, (key as string | null) ?? undefined), had = await rowsOf(c, sql`p.id = ${pid}`, 1)
    if (had.length && had[0]!.club_id !== k.id) throw no('That was said in another club.')
    if (had.length) return (await dressed(c, had))[0]!
    const w = keys<{ text: 1; on: 1; at: 1; trackId: 1; attach: 1 }>(what, 'text', 'on', 'at', 'trackId', 'attach'), ref = w.attach === undefined || w.attach === null ? null : attachIn(w.attach), text = lined(w.text), on = w.on ?? null, at = w.at ?? null, track = w.trackId ?? null
    if (!text && !on) throw no('Write what everybody should know.')
    if (on !== null && (typeof on !== 'string' || !isDay(on) || Date.parse(on) < c.now - 2 * 864e5 || Date.parse(on) > c.now + 800 * 864e5)) throw no('Pick a day that is still to come.')
    if (at !== null && (on === null || typeof at !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at))) throw no('That is no time of day.')
    if (track !== null && (on === null || typeof track !== 'string' || !(track === k.home_track_id || await knowsTrack(c, track)))) throw no("That track isn't here.")
    if (ref && !WITH.has(ref.kind)) throw no('A club can be shown laps and comparisons.')
    if (ref && (await attachedOne(c, ref)).gone) throw lost('What you attached')
    await limit(c, 'club-tell', 5, HOUR)
    const [n] = await c.batch([
      sql`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time, track_id, attach) SELECT ${pid}, id, ${me.id}, ${c.now}, ${text}, ${on}, ${at}, ${track}, ${ref && JSON.stringify(ref)} FROM clubs WHERE id = ${k.id} AND made_by = ${me.id} ON CONFLICT DO NOTHING`,
      sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, p.at, ${newsOf(pid).post}, ${JSON.stringify({ post: pid })} FROM club_posts p JOIN club_members m ON m.club_id = p.club_id WHERE p.id = ${pid} AND ${hears(of('m.user_id'))} ON CONFLICT (user_id, key) DO NOTHING`,
    ])
    // Pressed twice at once it was said once.
    if (!n) await giveBack(c, 'club-tell', HOUR)
    else await heard(c, k.id, 'activity')
    const now = await rowsOf(c, sql`p.id = ${pid}`, 1)
    if (!now.length) throw lost('That club')
    return (await dressed(c, now))[0]!
  },
  /** Everybody who answered, for who asks. */
  who: async (c, id: unknown): Promise<ClubAnswer[]> => { const p = await postAt(c, id), all = await saidIn(c, [p.id], NAMED); return answersOf(all, await peopleOf(c, all.map((a) => a.user_id))) },
  /** One answer a person: what is not named stays as it is, whatever else is on its way; with neither left it is taken back. Who asked is told in one line, however many answer. */
  answer: async (c, id: unknown, what: unknown): Promise<ClubPost> => {
    const p = await postAt(c, id), w = keys<{ yes: 1; text: 1 }>(what, 'yes', 'text'), was = await c.one<{ yes: number | null; text: string }>(sql`SELECT yes, text FROM club_answers WHERE post_id = ${p.id} AND user_id = ${c.who}`)
    if (w.yes !== undefined && w.yes !== null && typeof w.yes !== 'boolean') throw no('That could not be read.')
    if (w.yes !== undefined && w.yes !== null && !p.on_date) throw no('It asks about no day.')
    if (w.yes !== undefined && p.on_date && Date.parse(p.on_date) < c.now - 2 * 864e5) throw no('That day is over.')
    const yes = w.yes === undefined ? undefined : w.yes === null ? null : +w.yes, text = w.text === undefined ? undefined : words(w.text, CLUB_ANSWER_MAX)
    if ((yes !== undefined && yes !== (was?.yes ?? null)) || (text !== undefined && text !== (was?.text ?? ''))) {
      await limit(c, 'club-answer', 60, HOUR)
      const there = sql`EXISTS (SELECT 1 FROM club_posts p WHERE p.id = ${p.id} AND ${isIn(of('p.club_id'), sql`${c.who}`)})`, theirs = sql`post_id = ${p.id} AND user_id = ${c.who}`
      await c.batch([
        // What staff hid stays out of sight, whatever its words become; so it is kept, empty, where it is taken back.
        sql`INSERT INTO club_answers (id, post_id, user_id, yes, text, at) SELECT ${newId('ca')}, ${p.id}, ${c.who}, ${yes ?? null}, ${text ?? ''}, ${c.now} WHERE ${there}
          ON CONFLICT (post_id, user_id) DO UPDATE SET yes = ${yes === undefined ? sql`yes` : sql`excluded.yes`}, text = ${text === undefined ? sql`text` : sql`excluded.text`}, at = excluded.at`,
        sql`DELETE FROM club_answers WHERE ${theirs} AND yes IS NULL AND text = '' AND hidden_at IS NULL`,
        // The row is the asker's own: which of those who answered it names is seen when it is read (`postsIn`).
        sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT p.by_id, 'club-answer', p.by_id, ${c.now}, ${newsOf(p.id).answer}, ${JSON.stringify({ post: p.id })} FROM club_posts p WHERE p.id = ${p.id} AND p.by_id <> ${c.who} AND ${there} AND EXISTS (SELECT 1 FROM club_answers WHERE ${theirs} AND hidden_at IS NULL)
          AND EXISTS (SELECT 1 FROM club_members WHERE club_id = p.club_id AND user_id = p.by_id AND left_at IS NULL AND quiet_at IS NULL) AND ${kept(of('p.club_id'), of('p.by_id'))}
          AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = ${c.who} AND to_id = p.by_id) OR (kind IN ('block', 'mute') AND by_id = p.by_id AND to_id = ${c.who})) ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at`,
      ])
      // Whoever asked and whoever answered, not all who have the page open: of a club of a thousand two hundred answer within minutes, and each page read all answers again for each of them, 72 % of what the
      // database had to do that evening (scripts/evening.mjs). The others see how many come when they look again.
      tell(c, [c.who, p.by_id], { names: ['club-posts', 'activity'] })
    }
    return (await dressed(c, [await postAt(c, p.id)]))[0]!
  },
  /** Those who have not said whether they come have it in Activity as new again: once a day, by who asked. */
  remind: async (c, id: unknown): Promise<void> => {
    const p = await postAt(c, id)
    if (p.by_id !== c.who) throw mayNot('Only who asked can remind them.')
    if (!p.on_date || Date.parse(p.on_date) < c.now - 864e5) throw no('There is no answer to wait for.')
    await limit(c, 'club-remind', 5, HOUR)
    const mine = sql`id = ${p.id} AND asked_again_at = ${c.now}`
    const [n] = await c.batch([sql`UPDATE club_posts SET asked_again_at = ${c.now} WHERE id = ${p.id} AND ${c.now} - MAX(at, COALESCE(asked_again_at, 0)) >= ${AGAIN}`,
      sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, ${c.now}, ${newsOf(p.id).post}, ${JSON.stringify({ post: p.id })} FROM club_posts p JOIN club_members m ON m.club_id = p.club_id WHERE p.id IN (SELECT id FROM club_posts WHERE ${mine}) AND ${hears(of('m.user_id'))}
        AND NOT EXISTS (SELECT 1 FROM club_answers WHERE post_id = p.id AND user_id = m.user_id AND yes IS NOT NULL) ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at`])
    // Sent again because its answer was lost: it is done.
    if (!n && await c.one(sql`SELECT 1 FROM club_posts WHERE id = ${p.id} AND asked_again_at > ${c.now - HOUR}`)) return void (await giveBack(c, 'club-remind', HOUR))
    if (!n) await giveBack(c, 'club-remind', HOUR)
    if (!n) throw no('They were asked less than a day ago. Try again tomorrow.')
    await heard(c, p.club_id, 'activity')
  },
  /** Taken back by who said it, with every answer; who said they come to a day not over yet is told that it is off. One that is not there is no error. */
  /** Whether anybody else had said they come to a day that is still open: who muted the club is not told, and that is not said here. */
  dropPost: async (c, id: unknown): Promise<{ told: boolean }> => {
    need(c)
    const p = await c.one<{ id: string; club_id: string; on_date: string | null }>(sql`SELECT id, club_id, on_date FROM club_posts WHERE id = ${wordIn(id)} AND by_id = ${c.who}`)
    if (!p) return { told: false }
    const told = !!p.on_date && Date.parse(p.on_date) > c.now - 864e5 && !!(await c.one(sql`SELECT 1 FROM club_answers WHERE post_id = ${p.id} AND yes = 1 AND user_id <> ${c.who} LIMIT 1`))
    const off = p.on_date && Date.parse(p.on_date) > c.now - 864e5 ? [sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT a.user_id, 'club', p.by_id, ${c.now}, ${newsOf(p.id).off}, ${JSON.stringify({ club: p.club_id, off: p.on_date })} FROM club_posts p JOIN club_answers a ON a.post_id = p.id AND a.yes = 1 WHERE p.id = ${p.id} AND ${hears(of('a.user_id'))} ON CONFLICT (user_id, key) DO NOTHING`] : []
    await c.batch([...off, sql`DELETE FROM club_posts WHERE id = ${p.id} AND by_id = ${c.who}`, unsay(newsOf(p.id).post), unsay(newsOf(p.id).answer)])
    await heard(c, p.club_id, 'activity')
    return { told }
  },
  setQuiet: async (c, id: unknown, on: unknown): Promise<void> => {
    const k = await member(c, id)
    if (typeof on !== 'boolean') throw no('That could not be read.')
    await c.run(sql`UPDATE club_members SET quiet_at = ${on ? c.now : null} WHERE club_id = ${k.id} AND user_id = ${c.who} AND left_at IS NULL`)
    tell(c, [c.who], { names: ['club-posts'] })
  },
} satisfies Table

export interface Told { text: string; club: { id: string; name: string }; on: string | null; at: string | null; mine: boolean; /** Of who asked: how many others answered, the last of them, and how many come. */ of: number; yes: number; last?: User }
/** For Activity: those of these the reader may read still, but for a club they put out of their lists. `answered`: those of which the reader hears who answered. */
export async function postsIn(c: Ctx, ids: readonly string[], answered: readonly string[]): Promise<Map<string, Told>> {
  if (!ids.length) return new Map()
  const [posts, said] = await Promise.all([
    c.all<{ id: string; text: string; club: string; name: string; on: string | null; at: string | null; mine: number }>(sql`SELECT p.id, p.text, k.id AS club, k.name, p.on_date AS "on", p.at_time AS "at", EXISTS (SELECT 1 FROM club_answers WHERE post_id = p.id AND user_id = ${c.who} AND (yes IS NOT NULL OR (p.on_date IS NULL AND text <> ''))) AS mine
      FROM club_posts p JOIN clubs k ON k.id = p.club_id WHERE p.id IN ${list(new Set(ids))} AND ${readsPost(c)} AND ${kept(of('p.club_id'), sql`${c.who}`)}`),
    answered.length ? c.all<{ id: string; of: number; yes: number; last: string | null }>(sql`SELECT id, SUM(user_id <> ${c.who}) AS "of", SUM(yes = 1) AS yes, MAX(CASE WHEN n = 1 THEN user_id END) AS last FROM (SELECT p.id, a.user_id, COALESCE(a.yes, 0) AS yes, ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY a.user_id = ${c.who}, a.at DESC, a.id) AS n
      FROM club_posts p JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(new Set(answered))} AND ${readsAnswer(c)}) GROUP BY id`) : []])
  const people = await peopleOf(c, said.flatMap((s) => (s.of ? s.last ?? [] : []))), by = new Map(said.map((s) => [s.id, s]))
  return new Map(posts.map((r) => { const s = by.get(r.id), last = people.get(s?.last ?? ''); return [r.id, { text: r.text, club: { id: r.club, name: r.name }, on: r.on, at: r.at, mine: !!r.mine, of: s?.of ?? 0, yes: s?.yes ?? 0, ...(last ? { last } : {}) }] }))
}
/** Of these the clubs the reader is in, by id: for what was called off. */
export const clubsIn = async (c: Ctx, ids: readonly string[]): Promise<Map<string, { id: string; name: string }>> => new Map((ids.length ? await c.all<{ id: string; name: string }>(sql`SELECT k.id, k.name FROM clubs k WHERE k.id IN ${list(ids)} AND (k.hidden_at IS NULL OR k.made_by = ${c.who}) AND ${isIn(of('k.id'), sql`${c.who}`)} AND ${kept(of('k.id'), sql`${c.who}`)}`) : []).map((k) => [k.id, k]))
/** For a report: the words, and whose they are. */
export const saidAt = (c: Ctx, kind: 'club-post' | 'club-answer', id: string): Promise<{ id: string; by: string; text: string; with?: Attach['kind'] | null } | null> => (kind === 'club-post'
  ? c.one(sql`SELECT p.id, p.by_id AS "by", p.text, p.attach ->> '$.kind' AS "with" FROM club_posts p WHERE p.id = ${id} AND ${readsPost(c)}`)
  : c.one(sql`SELECT a.id, a.user_id AS "by", a.text FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.id = ${id} AND ${readsPost(c)} AND ${readsAnswer(c)}`))
