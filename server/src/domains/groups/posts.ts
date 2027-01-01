// What the maker of a club says to everybody in it, and what each of them answers (SRV-99, migrations/0090_told.sql). Who may see a club is another matter (`clubRow`): this is for those who are in it, from the moment
// they are to the moment they leave, and to anybody else it was never there.
import { meanwhile } from '../../../../web/src/social/meanwhile'
import type { User } from '../../../../web/src/social/contracts'
import type { Attach, ClubAnswer, ClubPost, ClubPosts } from '../../../../web/src/community/types'
import { CLUB_ANSWER_MAX, CLUB_POST_MAX } from '../../../../web/src/community/types'
import { isDay } from '../../../../web/src/clubs/rules'
import { KEY_RE, SocialError } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { cursorIn, cursorOf, lost, mayNot, need, newId, no, wordIn, type Ctx } from '../../ctx'
import { stillOn, stillOnIn } from '../../clock'
import { peopleOf } from '../../dress'
import { giveBack, limit } from '../../limit'
import { tell } from '../../live'
import { unsay } from '../../news'
import { unblocked } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import { knowsTrack, seesTrack } from '../../tracks'
import { clubRow, isIn, membersOf } from '../groups'
import { oldNews } from './races'
import type { Table } from '../table'
import { attached, attachedOne } from '../talk/attach'
import { attachIn } from '../talk/given'

const of = (s: string): Sql => new Sql(s, [])
/** So many are a page. Beside one stand the last few that come and the last few words; who answered is asked for by itself (`who`), so many at most. */
const PAGE = 5, FACES = 5, LINES = 3, NAMED = 3000, AHEAD = 3, HOUR = 36e5, DAY = 24 * HOUR, AGAIN = 20 * HOUR
/** What may go with it: what stands by itself to whoever is in the club. */
const WITH: ReadonlySet<Attach['kind']> = new Set(['lap', 'compare', 'analysis'])
/** Theirs to read, of `club_posts p`: in the club now, which staff did not hide, said by nobody who is shut out or with whom there is a block. */
export const readsPost = (c: Ctx): Sql => and(isIn(of('p.club_id'), sql`${c.who}`), sql`(p.hidden_at IS NULL OR p.by_id = ${c.who})`, sql`${unblocked(c, of('p.by_id'))}`, sql`EXISTS (SELECT 1 FROM clubs WHERE id = p.club_id AND (hidden_at IS NULL OR made_by = ${c.who}))`)
/** An answer `a` to it the reader may know of: of somebody who is in it still. */
export const readsAnswer = (c: Ctx): Sql => and(sql`EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = p.club_id AND m.user_id = a.user_id AND m.left_at IS NULL)`, sql`(a.hidden_at IS NULL OR a.user_id = ${c.who})`, sql`(a.yes IS NOT NULL OR a.text <> '')`, sql`${unblocked(c, of('a.user_id'))}`)

/** Whether they come to the day it asks for now: what somebody said of another date is no answer to this one (SRV-99.20). One without a date was written by a Worker that knew of none, and no day was moved since: `change` writes it down first. */
const COMES = of('CASE WHEN a.on_date IS p.on_date OR a.on_date IS NULL THEN a.yes END')
interface Row { id: string; club_id: string; by_id: string; at: number; changed_at: number | null; track_id: string | null; text: string; on_date: string | null; at_time: string | null; attach: string | null; t_id: string | null; t_name: string | null }
const rowsOf = (c: Ctx, where: Sql, most: number): Promise<Row[]> => c.all<Row>(sql`SELECT p.id, p.club_id, p.by_id, p.at, p.changed_at, p.track_id, p.text, p.on_date, p.at_time, p.attach, t.id AS t_id, t.name AS t_name FROM club_posts p LEFT JOIN tracks t ON t.id = p.track_id AND (${seesTrack(c)} OR t.id = (SELECT home_track_id FROM clubs WHERE id = p.club_id))
  WHERE ${and(where, readsPost(c))} ORDER BY p.at DESC, p.id DESC LIMIT ${most}`)
/** The days at that track that the reader's clubs told them of, that are not over for them; one that names no track is where the club is at home. */
export const daysAt = (c: Ctx, track: string): Promise<{ club_id: string; on_date: string; at_time: string | null }[]> => c.all(sql`SELECT p.club_id, p.on_date, p.at_time FROM club_members i CROSS JOIN club_posts p ON p.club_id = i.club_id JOIN clubs k ON k.id = p.club_id
  WHERE i.user_id = ${c.who} AND i.left_at IS NULL AND ${stillOnIn(c, of('p.on_date'), of('p.at_time'))} AND COALESCE(p.track_id, k.home_track_id) = ${track} AND ${readsPost(c)} ORDER BY p.on_date, p.at_time LIMIT 30`)
/** The words of somebody the reader muted are left out; that they come is not. */
const wordsOf = (c: Ctx): Sql => sql`CASE WHEN a.user_id IN (SELECT to_id FROM ties WHERE kind = 'mute' AND by_id = ${c.who}) THEN '' ELSE a.text END`
/** `said`: whether they come, as they put it, to `on_date` at `at_time`. */
interface Said { id: string; post_id: string; user_id: string; yes: number | null; text: string; at: number; said: number | null; old: number | null; on_date: string | null; at_time: string | null; t_id: string | null; t_name: string | null }
const saidBy = (c: Ctx): Sql => sql`${COMES} AS yes, a.yes AS said, (a.at < p.moved_at AND ${COMES} IS NULL) AS old, a.on_date, a.at_time, (SELECT id FROM tracks WHERE id = a.track_id) AS t_id, (SELECT t.name FROM tracks t WHERE t.id = a.track_id AND (${seesTrack(c)} OR t.id = (SELECT home_track_id FROM clubs WHERE id = p.club_id))) AS t_name`
/** All of these the reader may know of, the last first. */
const saidIn = (c: Ctx, posts: readonly string[], most: number): Promise<Said[]> => c.all<Said>(sql`SELECT a.id, a.post_id, a.user_id, ${saidBy(c)}, ${wordsOf(c)} AS text, a.at FROM club_posts p CROSS JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(posts)} AND ${readsAnswer(c)} ORDER BY a.at DESC, a.id LIMIT ${most}`)
/** `before`: said that they come, and not yet to the date it is on now. */
interface Few { of: number; yes: number; no: number; before: number; some: Said[] }
/** Of each how many answered, and the few that stand beside it: the reader's own, the last that come and the last with words. Read once, without the words, which are asked for of those few: in a club of a thousand
 *  hundreds answer, and the database read them nine times over to number and to count them. */
async function fewIn(c: Ctx, posts: readonly string[]): Promise<Map<string, Few>> {
  const out = new Map<string, Few & { faces: number; lines: number }>(posts.map((id) => [id, { of: 0, yes: 0, no: 0, before: 0, some: [], faces: 0, lines: 0 }])), ids: string[] = []
  const all = await c.all<Pick<Said, 'id' | 'post_id' | 'user_id' | 'yes' | 'said'> & { w: number }>(sql`SELECT a.id, a.post_id, a.user_id, ${COMES} AS yes, a.yes AS said, ${wordsOf(c)} <> '' AS w FROM club_posts p CROSS JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(posts)} AND ${readsAnswer(c)} ORDER BY a.at DESC, a.id`)
  for (const a of all) {
    const k = out.get(a.post_id)!, face = a.yes === 1 && k.faces < FACES, line = !!a.w && k.lines < LINES
    k.of++; if (a.yes !== null) k[a.yes ? 'yes' : 'no']++; else if (a.said) k.before++
    if (face) k.faces++
    if (line) k.lines++
    if (face || line || a.user_id === c.who) ids.push(a.id)
  }
  if (ids.length) for (const a of await c.all<Said>(sql`SELECT a.id, a.post_id, a.user_id, ${saidBy(c)}, ${wordsOf(c)} AS text, a.at FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.id IN ${list(ids)} ORDER BY a.at DESC, a.id`)) out.get(a.post_id)?.some.push(a)
  return out
}
const answersOf = (all: readonly Said[], people: ReadonlyMap<string, User>): ClubAnswer[] => all.flatMap((a) => { const user = people.get(a.user_id); return user ? [{ id: a.id, user, at: a.at, ...(a.yes === null ? {} : { yes: !!a.yes }), ...(a.yes === null && a.said !== null && a.on_date ? { before: { yes: !!a.said, on: a.on_date } } : {}), ...(a.old && a.text ? { old: true as const } : {}), text: a.text }] : [] })
/** What is another now than when they said whether they come. */
const since = (r: Pick<Row, 'on_date' | 'at_time' | 'track_id'>, a: Said): NonNullable<ClubPost['me']>['was'] => (a.said === null || !r.on_date || !a.on_date || (a.on_date === r.on_date && a.at_time === r.at_time && a.t_id === r.track_id) ? undefined : { yes: !!a.said, on: a.on_date, ...(a.at_time ? { at: a.at_time } : {}), ...(a.t_id !== r.track_id ? { track: a.t_id ? a.t_name ?? '' : null } : {}) })
async function dressed(c: Ctx, rows: readonly Row[]): Promise<ClubPost[]> {
  if (!rows.length) return []
  const stale = await oldNews(c, rows), few = await fewIn(c, rows.map((r) => r.id)), with_ = rows.filter((r) => r.attach), [people, seen] = await Promise.all([peopleOf(c, [...rows.map((r) => r.by_id), ...[...few.values()].flatMap((k) => k.some.map((a) => a.user_id))]), with_.length ? attached(c, with_.map((r) => JSON.parse(r.attach!) as Attach)) : []]), its = new Map(with_.map((r, i) => [r.id, seen[i]!]))
  return rows.flatMap((r): ClubPost[] => {
    const who = people.get(r.by_id), n = few.get(r.id)!, own = n.some.find((a) => a.user_id === c.who), was = own && since(r, own)
    return who ? [{ id: r.id, by: who, at: r.at, ...(r.changed_at ? { changed: r.changed_at } : {}), text: r.text, ...(stale.has(r.id) ? { old: true as const } : {}), ...(its.has(r.id) ? { attach: its.get(r.id)! } : {}), ...(r.on_date ? { day: { on: r.on_date, ...(r.at_time ? { at: r.at_time } : {}), ...(r.t_id ? { track: { id: r.t_id, name: r.t_name! } } : {}), yes: n.yes, no: n.no, ...(n.before ? { before: n.before } : {}) } } : {}), of: n.of, ...(r.by_id === c.who ? { mine: true as const } : {}), ...(own ? { me: { ...(own.yes === null ? {} : { yes: !!own.yes }), ...(was ? { was } : {}), text: own.text } } : {}),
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
const newsOf = (id: string) => ({ post: `club-post:${id}`, answer: `club-answer:${id}`, off: `club-off:${id}`, changed: `club-changed:${id}` })
const heard = async (c: Ctx, club: string, ...names: string[]): Promise<void> => tell(c, await membersOf(c, club), { names: ['club-posts', ...names] })
/** Who put the club out of their lists hears nothing of it in Activity. */
const kept = (club: Sql, who: Sql): Sql => sql`NOT EXISTS (SELECT 1 FROM hidden_groups WHERE user_id = ${who} AND kind = 'club' AND id = ${club})`
/** Of who said `p`, `who` wants to hear in Activity: in the club, not quiet, with no block between them, and who said it not muted. */
const hears = (who: Sql): Sql => and(sql`${who} <> p.by_id`, sql`EXISTS (SELECT 1 FROM club_members WHERE club_id = p.club_id AND user_id = ${who} AND left_at IS NULL AND quiet_at IS NULL)`, kept(of('p.club_id'), who),
  sql`NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = p.by_id AND to_id = ${who}) OR (kind IN ('block', 'mute') AND by_id = ${who} AND to_id = p.by_id))`)

interface Saying { text: string; on: string | null; at: string | null; track: string | null; attach: string | null }
/** What is to be said, read from outside. `was`: what stands there; what is not named stays, null takes it out, and what stays is not asked about again: a track may be gone by now, or a lap closed. */
async function saying(c: Ctx, home: string | null, what: unknown, was?: Saying): Promise<Saying> {
  const w = keys<{ text: 1; on: 1; at: 1; trackId: 1; attach: 1 }>(what, 'text', 'on', 'at', 'trackId', 'attach'), or = <T,>(v: unknown, had: T | undefined): unknown => (v === undefined ? had ?? null : v)
  const ref = w.attach === undefined || w.attach === null ? null : attachIn(w.attach), attach = w.attach === undefined ? was?.attach ?? null : ref && JSON.stringify(ref), text = w.text === undefined && was ? was.text : lined(w.text), on = or(w.on, was?.on), at = or(w.at, was?.at), track = or(w.trackId, was?.track)
  if (!text && !on) throw no('Write what everybody should know.')
  if (on !== null && (typeof on !== 'string' || !isDay(on) || (on !== was?.on && (Date.parse(on) < c.now - 2 * 864e5 || Date.parse(on) > c.now + 800 * 864e5)))) throw no('Pick a day that is still to come.')
  if (at !== null && (on === null || typeof at !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at))) throw no('That is no time of day.')
  if (track !== null && (on === null || typeof track !== 'string' || !(track === was?.track || track === home || await knowsTrack(c, track)))) throw no("That track isn't here.")
  if (ref && attach !== was?.attach) { if (!WITH.has(ref.kind)) throw no('A club can be shown laps and comparisons.'); if ((await attachedOne(c, ref)).gone) throw lost('What you attached') }
  return { text, on, at, track, attach }
}

/** Words, in few letters: to tell whether they are others than those somebody was told of, without a second copy of them. */
const mark = (s: string | null): string => { let a = 5381, b = 52711; for (const x of s ?? '') { const n = x.codePointAt(0)!; a = (Math.imul(a, 33) ^ n) >>> 0; b = (Math.imul(b, 31) + n) >>> 0 } return `${a.toString(36)}${b.toString(36)}` }
/** A post as somebody knows it (`knew` in their news of its being changed). */
const known = (p: { on: string | null; at: string | null; track: string | null; text: string; attach: string | null }) => ({ on: p.on, at: p.at, track: p.track, w: mark(p.text), l: mark(p.attach) })
const sayingOf = (p: Row): Saying => ({ text: p.text, on: p.on_date, at: p.at_time, track: p.track_id, attach: p.attach })

/** Whoever comes in is told of the club's next day as everybody was who was in it when it was asked about: they came for the date, and found the bell empty, or strangers in it (SRV-99.36). A piece of the batch that lets them in, after
 *  it. That day alone, not all that was ever said, and of what they find there; who comes back is asked once more, unless they had answered.
 *  By their clock: in Los Angeles it was tomorrow's day that somebody was told of who joined in the afternoon, and not the one of that evening. Where it is not known, yesterday's may still be on, and comes last. */
export const nextFor = (c: Ctx, club: string): Sql => sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT ${c.who}, 'club', p.by_id, ${c.now}, 'club-post:' || p.id, json_object('post', p.id, 'asks', 1)
  FROM club_posts p WHERE p.club_id = ${club} AND ${stillOnIn(c, of('p.on_date'), of('p.at_time'))} AND p.hidden_at IS NULL AND ${hears(sql`${c.who}`)} ORDER BY ${c.zone === null ? sql`p.on_date < ${new Date(c.now).toISOString().slice(0, 10)}, ` : sql``}p.on_date, p.at_time, p.at, p.id LIMIT 1
  ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at WHERE NOT EXISTS (SELECT 1 FROM club_answers a WHERE a.post_id = substr(news.key, 11) AND a.user_id = news.user_id AND a.yes IS NOT NULL)`

/** `turn`: so often another device was quicker by a moment. */
async function changeDay(c: Ctx, id: unknown, what: unknown, over: unknown, turn: number): Promise<{ post: ClubPost; told: boolean }> {
  const p = await postAt(c, id)
  if (p.by_id !== c.who) throw mayNot('Only who said it can change it.')
  const was = sayingOf(p), { was: began, ...said } = keys<{ text: 1; on: 1; at: 1; trackId: 1; attach: 1; was: 1 }>(what, 'text', 'on', 'at', 'trackId', 'attach', 'was')
  const mine = meanwhile({ ...said, was: began }, { text: was.text, on: was.on, at: was.at, trackId: was.track, attach: was.attach === null ? null : JSON.parse(was.attach) as unknown }, { text: 'the words', on: 'the day', at: 'the time', trackId: 'the track', attach: 'what goes with it' }), now = await saying(c, (await c.one<{ h: string | null }>(sql`SELECT home_track_id AS h FROM clubs WHERE id = ${p.club_id}`))?.h ?? null, mine, was)
  if (!was.on !== !now.on) throw no(was.on ? 'To call the day off, take it back.' : 'To ask who comes on a day, tell everybody anew.')
  const dated = was.on !== now.on, moved = dated || was.at !== now.at || was.track !== now.track, words_ = was.text !== now.text, laps = was.attach !== now.attach, past = (on: string | null, days: number) => !on || Date.parse(on) < c.now - days * DAY
  // Two days on, as an answer has it: west of here that evening is still to come.
  if (moved && past(was.on, 2)) throw no('That day is over.')
  /** The day as this has it: where another device changed it since it was read, nothing of this is written, and nobody hears of it. */
  const stands = (p: Sql, x: Saying): Sql => sql`(${p}text, ${p}on_date, ${p}at_time, ${p}track_id, ${p}attach) IS (${x.text}, ${x.on}, ${x.at}, ${x.track}, ${x.attach})`
  const any = moved || words_ || laps, quiet = over === true || past(now.on, 2)
  if (any) {
    await limit(c, 'club-change', 10, HOUR)
    const key = newsOf(p.id).changed, a = known(was), b = known(now), post = sql`UPDATE club_posts SET text = ${now.text}, on_date = ${now.on}, at_time = ${now.at}, track_id = ${now.track}, attach = ${now.attach}, changed_at = ${c.now}, moved_at = ${dated ? c.now : sql`moved_at`} WHERE id = ${p.id} AND by_id = ${c.who} AND ${stands(sql``, was)}`
    // Of each who answered and hears of it: their row, if they have one, and what they know.
    const each = sql`(SELECT a.user_id, a.yes, n.at AS had, n.data, u.seen_at AS seen, CASE WHEN n.at <= u.seen_at THEN ${JSON.stringify(a)} ELSE COALESCE(n.data -> '$.knew', json_object('on', a.on_date, 'at', a.at_time, 'track', a.track_id, 'w', ${a.w}, 'l', ${a.l})) END AS knew
      FROM club_posts p JOIN club_answers a ON a.post_id = p.id JOIN users u ON u.id = a.user_id LEFT JOIN news n ON n.user_id = a.user_id AND n.key = ${key} WHERE p.id = ${p.id} AND ${stands(sql`p.`, now)} AND a.yes IS NOT NULL AND ${hears(of('a.user_id'))})`
    const its = sql`(SELECT *, CASE WHEN yes = 1 THEN (knew ->> '$.on', knew ->> '$.at', knew ->> '$.track') IS NOT (${b.on}, ${b.at}, ${b.track}) ELSE knew ->> '$.on' IS NOT ${b.on} END AS day, yes = 1 AND knew ->> '$.w' IS NOT ${b.w} AS words, yes = 1 AND knew ->> '$.l' IS NOT ${b.l} AS laps, data ->> '$.told' AS told FROM ${each})`
    const lately = sql`(told IS NULL OR told <= ${c.now - DAY})`, rings = sql`((day AND (had IS NULL OR (yes = 1 AND ${+moved}) OR ${+dated})) OR ((${words_ ? of('words') : of('0')} OR ${laps ? of('laps') : of('0')}) AND ${lately}))`
    const done = await c.batch([
      // An answer from before the dates of answers were kept is one to the day as it stood.
      ...(was.on ? [sql`UPDATE club_answers SET on_date = ${was.on}, at_time = ${was.at}, track_id = ${was.track} WHERE post_id = ${p.id} AND yes IS NOT NULL AND on_date IS NULL AND EXISTS (SELECT 1 FROM club_posts p WHERE p.id = ${p.id} AND ${stands(sql`p.`, was)})`] : []),
      post,
      ...(quiet ? [] : [
        sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT user_id, 'club', ${c.who}, CASE WHEN NOT (day OR words OR laps) THEN MIN(had, seen) WHEN ${rings} THEN ${c.now} ELSE had END, ${key},
            json_patch('{}', json_object('post', ${p.id}, 'asks', ${now.on ? 1 : null}, 'changed', 1, 'words', CASE WHEN words THEN 1 END, 'laps', CASE WHEN laps THEN 1 END, 'told', CASE WHEN (words OR laps) AND ${rings} THEN ${c.now} WHEN NOT (words OR laps) AND had > seen AND (data ->> '$.words' OR data ->> '$.laps') THEN NULL ELSE told END, 'knew', json_patch(knew, json_object('seen', CASE WHEN had <= seen THEN 1 ELSE knew ->> '$.seen' END))))
          FROM ${its} WHERE day OR words OR laps OR had <= seen OR (knew ->> '$.seen' AND seen >= ${p.at}) ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at, data = excluded.data`,
        // Put back: gone, if they never saw it, or never looked at Activity since the day was asked about. Seen before that: it is as they know it, and stands there as something they read.
        sql`DELETE FROM news WHERE key = ${key} AND user_id IN (SELECT user_id FROM ${its} WHERE had > seen AND (data -> '$.knew' ->> '$.seen' IS NULL OR seen < ${p.at}) AND NOT (day OR words OR laps))`,
        // One line of it in their Activity, and not a second that asks who comes as if it had always been that day.
        sql`DELETE FROM news WHERE key = ${newsOf(p.id).post} AND user_id IN (SELECT user_id FROM news WHERE key = ${key})`]),
    ])
    // Decided anew, from what stands now: both are there, or this one is told.
    if (!done[was.on ? 1 : 0]) {
      await giveBack(c, 'club-change', HOUR)
      if (turn > 3) throw new SocialError('unavailable', 'Another device is changing the same day. Try again.')
      return changeDay(c, id, what, over, turn + 1)
    }
    await heard(c, p.club_id, 'activity')
  }
  // Asked again because its answer was lost, it says what it said.
  const told = !quiet && (any || c.now - (p.changed_at ?? 0) < HOUR / 6) && !!(await c.one(sql`SELECT 1 FROM club_posts p JOIN club_answers a ON a.post_id = p.id JOIN club_members m ON m.club_id = p.club_id AND m.user_id = a.user_id AND m.left_at IS NULL WHERE p.id = ${p.id} AND p.hidden_at IS NULL AND (a.yes = 1 OR (${+(dated || !any)} AND a.yes = 0 AND a.on_date IS NOT p.on_date)) AND a.user_id <> ${c.who} LIMIT 1`))
  return { post: (await dressed(c, [await postAt(c, p.id)]))[0]!, told }
}

export const posts = {
  /** Newest first. `asked`: this one too, however far down (Activity leads to it). `quiet`: the reader wants none of it in Activity. */
  posts: async (c, id: unknown, cursor?: unknown, asked?: unknown): Promise<ClubPosts> => {
    const k = await member(c, id), at = cursorIn(cursor as string, 2), rows = await rowsOf(c, and(sql`p.club_id = ${k.id}`, at && sql`(p.at, p.id) < (${at[0]}, ${at[1]})`), PAGE + 1), on = rows.slice(0, PAGE), last = on.at(-1)
    const quiet = await c.one(sql`SELECT 1 FROM club_members WHERE club_id = ${k.id} AND user_id = ${c.who} AND quiet_at IS NOT NULL`)
    // A day to come may have been asked about long before what was said last: it goes along, or nobody comes upon it. The reader's clock says whether it is over.
    const far = at || rows.length <= PAGE ? [] : (await rowsOf(c, and(sql`p.club_id = ${k.id}`, stillOnIn(c, of('p.on_date'), of('p.at_time'))), 50)).filter((r) => !on.some((x) => x.id === r.id)).sort((a, b) => a.on_date! < b.on_date! ? -1 : a.on_date! > b.on_date! ? 1 : a.at - b.at).slice(0, AHEAD), one = !at && typeof asked === 'string' && ![...on, ...far].some((r) => r.id === asked) ? await rowsOf(c, and(sql`p.id = ${wordIn(asked)}`, sql`p.club_id = ${k.id}`), 1) : []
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
    const { text, on, at, track, attach } = await saying(c, k.home_track_id, what)
    await limit(c, 'club-tell', 5, HOUR)
    const [n] = await c.batch([
      sql`INSERT INTO club_posts (id, club_id, by_id, at, text, on_date, at_time, track_id, attach) SELECT ${pid}, id, ${me.id}, ${c.now}, ${text}, ${on}, ${at}, ${track}, ${attach} FROM clubs WHERE id = ${k.id} AND made_by = ${me.id} ON CONFLICT DO NOTHING`,
      sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, p.at, ${newsOf(pid).post}, ${JSON.stringify({ post: pid, ...(on ? { asks: 1 } : {}) })} FROM club_posts p JOIN club_members m ON m.club_id = p.club_id WHERE p.id = ${pid} AND ${hears(of('m.user_id'))} ON CONFLICT (user_id, key) DO NOTHING`,
    ])
    // Pressed twice at once it was said once.
    if (!n) await giveBack(c, 'club-tell', HOUR)
    else await heard(c, k.id, 'activity')
    const now = await rowsOf(c, sql`p.id = ${pid}`, 1)
    if (!now.length) throw lost('That club')
    return (await dressed(c, now))[0]!
  },
  /** Changed where it stands, by who said it: what is not named stays. Who had said that they come is told what is another than they know, and who could not come, where the date is another; in one row each (SRV-99.21). What they
   *  know is what it was when they looked last, or else when they said whether they come: put back to that, there is nothing to tell. Other words or laps are told once a day at most, and nothing is of a day that is over. That it
   *  asks about a day stays as it was: a day is called off by taking it back, and who was only told something is not asked by a change that nobody hears of. `told`: whether anybody but them had answered so; who of these muted
   *  the club is not said. `over`: by the clock of who changes it the day is behind them, though it may not be everywhere: nobody is told. */
  change: (c, id: unknown, what: unknown, over?: unknown): Promise<{ post: ClubPost; told: boolean }> => changeDay(c, id, what, over, 0),
  /** Everybody who answered, for who asks. */
  who: async (c, id: unknown): Promise<ClubAnswer[]> => { const p = await postAt(c, id), all = await saidIn(c, [p.id], NAMED); return answersOf(all, await peopleOf(c, all.map((a) => a.user_id))) },
  /** One answer a person: what is not named stays as it is, whatever else is on its way; with neither left it is taken back. Who asked is told in one line, however many answer. */
  answer: async (c, id: unknown, what: unknown): Promise<ClubPost> => {
    const p = await postAt(c, id), w = keys<{ yes: 1; text: 1; on: 1; at: 1 }>(what, 'yes', 'text', 'on', 'at'), was = await c.one<{ yes: number | null; text: string; on_date: string | null; at_time: string | null; track_id: string | null }>(sql`SELECT yes, text, on_date, at_time, track_id FROM club_answers WHERE post_id = ${p.id} AND user_id = ${c.who}`)
    if (w.yes !== undefined && w.yes !== null && typeof w.yes !== 'boolean') throw no('That could not be read.')
    if (w.yes !== undefined && w.yes !== null && !p.on_date) throw no('It asks about no day.')
    if (w.yes !== undefined && p.on_date && Date.parse(p.on_date) < c.now - 2 * 864e5) throw no('That day is over.')
    // `on`, `at`: when it was as they saw it. What they said of a day that was changed meanwhile is no answer to this.
    if (typeof w.yes === 'boolean' && ((w.on !== undefined && w.on !== p.on_date) || (w.at !== undefined && w.at !== p.at_time))) throw no('The day was changed meanwhile. Look at when it is now.')
    const again = !!was && was.yes !== null && (was.on_date !== p.on_date || was.at_time !== p.at_time || was.track_id !== p.track_id), yes = w.yes === undefined ? undefined : w.yes === null ? null : +w.yes, text = w.text === undefined ? undefined : words(w.text, CLUB_ANSWER_MAX)
    if ((yes !== undefined && (yes !== (was?.yes ?? null) || again)) || (text !== undefined && text !== (was?.text ?? ''))) {
      await limit(c, 'club-answer', 60, HOUR)
      const there = sql`EXISTS (SELECT 1 FROM club_posts p WHERE p.id = ${p.id} AND ${isIn(of('p.club_id'), sql`${c.who}`)})`, theirs = sql`post_id = ${p.id} AND user_id = ${c.who}`
      await c.batch([
        // What staff hid stays out of sight, whatever its words become; so it is kept, empty, where it is taken back.
        sql`INSERT INTO club_answers (id, post_id, user_id, yes, text, at, on_date, at_time, track_id) SELECT ${newId('ca')}, ${p.id}, ${c.who}, ${yes ?? null}, ${text ?? ''}, ${c.now}, ${yes == null ? null : p.on_date}, ${yes == null ? null : p.at_time}, ${yes == null ? null : p.track_id} WHERE ${there}
          ON CONFLICT (post_id, user_id) DO UPDATE SET yes = ${yes === undefined ? sql`yes` : sql`excluded.yes`}, text = ${text === undefined ? sql`text` : sql`excluded.text`}, at = excluded.at${yes === undefined ? sql`` : sql`, on_date = excluded.on_date, at_time = excluded.at_time, track_id = excluded.track_id`}`,
        sql`DELETE FROM club_answers WHERE ${theirs} AND yes IS NULL AND text = '' AND hidden_at IS NULL`,
        // What they answered to is what they know from now on, though they never opened Activity; and who takes their answer back is somebody who has not answered.
        ...(yes === undefined ? [] : [yes === null ? sql`DELETE FROM news WHERE user_id = ${c.who} AND key = ${newsOf(p.id).changed}` : sql`UPDATE news SET data = json_set(data, '$.knew', json(${JSON.stringify({ ...known(sayingOf(p)), seen: 1 })})) WHERE user_id = ${c.who} AND key = ${newsOf(p.id).changed}`]),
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
    // By the clock of who asked: it was over in the middle of the afternoon for a club in Los Angeles that met that evening (SRV-99.39).
    if (!p.on_date || !stillOn(c, p.on_date, p.at_time)) throw no('There is no answer to wait for.')
    await limit(c, 'club-remind', 5, HOUR)
    // Who had said it of another date has the row that says so, and not a second one that asks the same.
    const mine = sql`id = ${p.id} AND asked_again_at = ${c.now}`, had = sql`EXISTS (SELECT 1 FROM club_answers a WHERE a.post_id = p.id AND a.user_id = m.user_id AND a.yes IS NOT NULL)`
    const [n] = await c.batch([sql`UPDATE club_posts SET asked_again_at = ${c.now} WHERE id = ${p.id} AND ${c.now} - MAX(at, COALESCE(asked_again_at, 0)) >= ${AGAIN}`,
      sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT m.user_id, 'club', p.by_id, ${c.now}, CASE WHEN ${had} THEN ${newsOf(p.id).changed} ELSE ${newsOf(p.id).post} END, CASE WHEN ${had} THEN ${JSON.stringify({ post: p.id, asks: 1, changed: 1 })} ELSE ${JSON.stringify({ post: p.id, asks: 1 })} END FROM club_posts p JOIN club_members m ON m.club_id = p.club_id WHERE p.id IN (SELECT id FROM club_posts WHERE ${mine}) AND ${hears(of('m.user_id'))}
        AND NOT EXISTS (SELECT 1 FROM club_answers a WHERE a.post_id = p.id AND a.user_id = m.user_id AND ${COMES} IS NOT NULL) ON CONFLICT (user_id, key) DO UPDATE SET at = excluded.at,
          data = CASE WHEN news.key = ${newsOf(p.id).changed} AND news.at <= (SELECT seen_at FROM users WHERE id = news.user_id) THEN json_set(news.data, '$.knew', json(${JSON.stringify({ ...known(sayingOf(p)), seen: 1 })})) ELSE news.data END`])
    // Sent again because its answer was lost: it is done.
    if (!n && await c.one(sql`SELECT 1 FROM club_posts WHERE id = ${p.id} AND asked_again_at > ${c.now - HOUR}`)) return void (await giveBack(c, 'club-remind', HOUR))
    if (!n) await giveBack(c, 'club-remind', HOUR)
    if (!n) throw no('They were asked less than a day ago. Try again tomorrow.')
    await heard(c, p.club_id, 'activity')
  },
  /** Taken back by who said it, with every answer; who said they come to a day not over yet is told that it is off. One that is not there is no error. */
  /** `over`: as in `change`. Whether anybody else had said they come to a day that is still open: who muted the club is not told, and that is not said here. */
  dropPost: async (c, id: unknown, over?: unknown): Promise<{ told: boolean }> => {
    need(c)
    const p = await c.one<{ id: string; club_id: string; on_date: string | null }>(sql`SELECT id, club_id, on_date FROM club_posts WHERE id = ${wordIn(id)} AND by_id = ${c.who}`)
    if (!p) return { told: false }
    const told = over !== true && !!p.on_date && Date.parse(p.on_date) >= c.now - 2 * DAY && !!(await c.one(sql`SELECT 1 FROM club_answers WHERE post_id = ${p.id} AND yes = 1 AND user_id <> ${c.who} LIMIT 1`))
    const off = over !== true && p.on_date && Date.parse(p.on_date) >= c.now - 2 * DAY ? [sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT a.user_id, 'club', p.by_id, ${c.now}, ${newsOf(p.id).off}, json_patch(${JSON.stringify({ club: p.club_id, off: p.on_date })}, CASE WHEN a.on_date IS NOT p.on_date THEN json_object('had', a.on_date) ELSE '{}' END) FROM club_posts p JOIN club_answers a ON a.post_id = p.id AND a.yes = 1 WHERE p.id = ${p.id} AND ${hears(of('a.user_id'))} ON CONFLICT (user_id, key) DO NOTHING`] : []
    await c.batch([...off, sql`DELETE FROM club_posts WHERE id = ${p.id} AND by_id = ${c.who}`, unsay(newsOf(p.id).post), unsay(newsOf(p.id).answer), unsay(newsOf(p.id).changed)])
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

export interface Told { text: string; club: { id: string; name: string }; on: string | null; at: string | null; track?: string; /** Results that were changed since. */ old?: true; mine: boolean; /** They have not said yet whether they come to the date it is on now, though they did to another. */ anew: boolean; was?: NonNullable<ClubPost['me']>['was']; /** Of who asked: how many others answered, the last of them, and how many come. */ of: number; yes: number; last?: User }
/** For Activity: those of these the reader may read still, but for a club they put out of their lists. `answered`: those of which the reader hears who answered; `changed`: that they were changed. */
export async function postsIn(c: Ctx, ids: readonly string[], answered: readonly string[], changed: readonly string[] = []): Promise<Map<string, Told>> {
  if (!ids.length) return new Map()
  const [posts, said, own] = await Promise.all([
    c.all<{ id: string; text: string; club: string; name: string; on: string | null; at: string | null; mine: number; track_id: string | null; track: string | null; said_at: number; changed_at: number | null }>(sql`SELECT p.id, p.text, p.at AS said_at, p.changed_at, k.id AS club, k.name, p.on_date AS "on", p.at_time AS "at", p.track_id, (SELECT t.name FROM tracks t WHERE t.id = p.track_id AND (${seesTrack(c)} OR t.id = k.home_track_id)) AS track, EXISTS (SELECT 1 FROM club_answers WHERE post_id = p.id AND user_id = ${c.who} AND (yes IS NOT NULL OR (p.on_date IS NULL AND text <> ''))) AS mine
      FROM club_posts p JOIN clubs k ON k.id = p.club_id WHERE p.id IN ${list(new Set(ids))} AND ${readsPost(c)} AND ${kept(of('p.club_id'), sql`${c.who}`)}`),
    answered.length ? c.all<{ id: string; of: number; yes: number; last: string | null }>(sql`SELECT id, SUM(user_id <> ${c.who}) AS "of", SUM(yes = 1) AS yes, MAX(CASE WHEN n = 1 THEN user_id END) AS last FROM (SELECT p.id, a.user_id, COALESCE(${COMES}, 0) AS yes, ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY a.user_id = ${c.who}, a.at DESC, a.id) AS n
      FROM club_posts p JOIN club_answers a ON a.post_id = p.id WHERE p.id IN ${list(new Set(answered))} AND ${readsAnswer(c)}) GROUP BY id`) : [],
    changed.length ? c.all<Said>(sql`SELECT a.id, a.post_id, a.user_id, ${saidBy(c)}, '' AS text, a.at FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.user_id = ${c.who} AND p.id IN ${list(new Set(changed))}`) : []])
  const stale = await oldNews(c, posts.map((r) => ({ id: r.id, text: r.text, at: r.said_at, changed_at: r.changed_at }))), people = await peopleOf(c, said.flatMap((s) => (s.of ? s.last ?? [] : []))), by = new Map(said.map((s) => [s.id, s])), their = new Map(own.map((a) => [a.post_id, a]))
  return new Map(posts.map((r) => { const s = by.get(r.id), last = people.get(s?.last ?? ''), it = their.get(r.id), was = it && since({ ...r, on_date: r.on, at_time: r.at }, it); return [r.id, { text: r.text, anew: !!it && it.said !== null && it.yes === null, ...(was ? { was } : {}), club: { id: r.club, name: r.name }, on: r.on, at: r.at, ...(stale.has(r.id) ? { old: true as const } : {}), ...(r.track ? { track: r.track } : {}), mine: !!r.mine, of: s?.of ?? 0, yes: s?.yes ?? 0, ...(last ? { last } : {}) }] }))
}
/** Of these the clubs the reader is in, by id: for what was called off. */
export const clubsIn = async (c: Ctx, ids: readonly string[]): Promise<Map<string, { id: string; name: string }>> => new Map((ids.length ? await c.all<{ id: string; name: string }>(sql`SELECT k.id, k.name FROM clubs k WHERE k.id IN ${list(ids)} AND (k.hidden_at IS NULL OR k.made_by = ${c.who}) AND ${isIn(of('k.id'), sql`${c.who}`)} AND ${kept(of('k.id'), sql`${c.who}`)}`) : []).map((k) => [k.id, k]))
/** For a report: the words, and whose they are. */
export const saidAt = (c: Ctx, kind: 'club-post' | 'club-answer', id: string): Promise<{ id: string; by: string; text: string; with?: Attach['kind'] | null } | null> => (kind === 'club-post'
  ? c.one(sql`SELECT p.id, p.by_id AS "by", p.text, p.attach ->> '$.kind' AS "with" FROM club_posts p WHERE p.id = ${id} AND ${readsPost(c)}`)
  : c.one(sql`SELECT a.id, a.user_id AS "by", a.text FROM club_answers a JOIN club_posts p ON p.id = a.post_id WHERE a.id = ${id} AND ${readsPost(c)} AND ${readsAnswer(c)}`))
