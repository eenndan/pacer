// Clubs and challenges (SRV-7), as web/src/social/groups.ts has them: who is in, which laps count, who stands where. All of it is worked out from the laps
// when it is asked; nothing of a result is kept. That a club nobody is in is gone, the store sees to itself (migration 0007).
import { lined, rowsBy } from '../../../web/src/boards/lined'
import { FAR_S } from '../../../web/src/compare/apart'
import { isLevel, placeLevel } from '../../../web/src/compare/level'
import { LEVEL_S } from '../../../web/src/compare/types'
import {
  type ActivityItem,
  ABOUT_MAX, CHALLENGE_MAX_MS, CHALLENGE_MIN_MS, CLUB_NAME_MAX, CONDITIONS, ENDING_MS, KEY_RE, SocialError, TITLE_MAX, VEHICLE_CLASSES,
  type Challenge, type ChallengeDraft, type ChallengeEdit, type ChallengePage, type ChallengesPage, type ChallengeState, type Club, type ClubDraft, type ClubPage, type ClubsPage, type ClubTop, type Conditions, type Page, type User, type VehicleClass, type LeaderboardEntry,
} from '../../../web/src/social/contracts'
import { ahead, isHour, meetOf, weekOf } from '../../../web/src/clubs/rules'
import { CLUB_NOTE_MAX, CLUB_WORD_MAX, type ClubComing } from '../../../web/src/community/types'
import { matches } from '../../../web/src/social/maths'
import { plainText } from '../../../web/src/social/outside'
import { between } from '../between'
import { boardsIn, idsIn, peopleIn } from '../clubbed'
import { cursorIn, cursorOf, lost, mayNot, need, newId, no, type Ctx } from '../ctx'
import { laps, peopleOf, refs } from '../dress'
import { limit } from '../limit'
import { tell } from '../live'
import { unsay } from '../news'
import { away, ranks, seesLap, unblocked, unmuted } from '../see'
import { and, list, NONE, sql, Sql } from '../sql'
import { knowsTrack } from '../tracks'
import type { SocialPart, Table } from './table'

const of = (name: string): Sql => new Sql(name, [])
const DAY = 864e5

// ---- who is in, and what counts --------------------------------------------------------------------------

const there = (user: Sql): Sql => sql`EXISTS (SELECT 1 FROM users WHERE id = ${user} AND banned_at IS NULL)`
/** In the club now. */
export const isIn = (club: Sql, user: Sql): Sql => sql`EXISTS (SELECT 1 FROM club_members WHERE club_id = ${club} AND user_id = ${user} AND left_at IS NULL)`
const wasIn = (club: Sql, user: Sql, at: Sql): Sql => { const stay = (t: string) => sql`EXISTS (SELECT 1 FROM ${of(t)} WHERE club_id = ${club} AND user_id = ${user} AND joined_at <= ${at} AND (left_at IS NULL OR left_at > ${at}))`; return sql`(${stay('club_members')} OR ${stay('club_was')})` }
/** The members the reader may know of, of the club `k`; whom they do not see is read once, not at each club (SRV-97): `FROM club_members m WHERE ...`. */
const known = (c: Ctx, club: Sql): Sql => sql`m.club_id = ${club} AND m.left_at IS NULL AND m.user_id NOT IN ${away(c)}`
const unhidden = (c: Ctx, x: string): Sql => sql`(${of(x)}.hidden_at IS NULL OR ${of(x)}.made_by = ${c.who})`
/** Clubs the reader may see: `FROM clubs k WHERE ${seesClub(c)}`. One with nobody in it they may know of is not there. */
export const seesClub = (c: Ctx, k = 'k'): Sql => and(unhidden(c, k), sql`EXISTS (SELECT 1 FROM club_members m WHERE ${known(c, of(`${k}.id`))})`)
/** `FROM challenges x LEFT JOIN clubs k ON k.id = x.club_id`. One for everyone goes where its maker goes; a club's is the club's. */
const seesChallenge = (c: Ctx): Sql => and(unhidden(c, 'x'), sql`CASE WHEN x.club_id IS NULL THEN ${unblocked(c, of('x.made_by'))} ELSE ${seesClub(c)} END`)
const hid = (c: Ctx, kind: 'club' | 'challenge', id: Sql): Sql => sql`EXISTS (SELECT 1 FROM hidden_groups WHERE user_id = ${c.who} AND kind = ${kind} AND id = ${id})`

/** Whether the lap `l` counts in the challenge `x`, the same for every reader. After the end it had to be public and so called by then; who is in was in then. */
const counts = (l: string, now: number): Sql => {
  const at = (n: string) => of(`${l}.${n}`), fits = (cls: string, cond: string) => of(`(${cls} = x.vehicle_class AND (x.conditions IS NULL OR ${cond} = x.conditions))`)
  return and(sql`${at('track_id')} = x.track_id AND ${at('vehicle_class')} = x.vehicle_class AND ${at('created_at')} >= x.starts_at AND ${at('created_at')} < x.ends_at`, of(`${l}.gone_at IS NULL`), ranks(l), fits(`${l}.vehicle_class`, `${l}.conditions`), sql`${at('author_id')} NOT IN (SELECT id FROM users WHERE banned_at IS NOT NULL)`,
    sql`x.club_id IS NULL OR CASE WHEN ${now} < x.ends_at THEN ${isIn(of('x.club_id'), at('author_id'))} ELSE ${wasIn(of('x.club_id'), at('author_id'), of('x.ends_at - 1'))} END`,
    sql`${now} < x.ends_at OR (COALESCE(${at('open_at')}, ${at('created_at')}) < x.ends_at AND COALESCE((SELECT ${fits("g.value ->> '$[1]'", "g.value ->> '$[2]'")} FROM json_each(${at('tags')}) g WHERE g.value ->> '$[0]' >= x.ends_at ORDER BY g.key LIMIT 1), 1))`)
}

interface Place { cid: string; id: string; author_id: string; lap_time_s: number; rank: number; n: number; of: number; best: number; /** Those that are level with the first by what is said of their clocks. */ level: number; even: number }
/** Each driver's best in these challenges, as the reader sees them; `which` of the rows. As maths.ts `rankLaps`; level by level.ts `placeLevel`: what a page says of its lap counts of the first alone. */
const places = (c: Ctx, ids: readonly string[], which: Sql, now: number): Promise<Place[]> => (ids.length ? c.all<Place>(sql`
  WITH r AS (SELECT x.id AS cid, l.id, l.author_id, l.lap_time_s, l.created_at, COALESCE(l.level_s, 0) AS lv, COALESCE(l.open_ms, 0) / 1000.0 AS open_s, ROW_NUMBER() OVER (PARTITION BY x.id, l.author_id ORDER BY l.lap_time_s, l.created_at, l.id) AS nth
      FROM challenges x CROSS JOIN laps l INDEXED BY laps_told WHERE x.id IN ${list(ids)} AND ${counts('l', now)} AND l.author_id NOT IN ${away(c)}),
    p AS (SELECT *, RANK() OVER (PARTITION BY cid ORDER BY lap_time_s) AS rank, ROW_NUMBER() OVER o AS n, COUNT(*) OVER (PARTITION BY cid) AS of, FIRST_VALUE(lap_time_s) OVER o AS best, MAX(FIRST_VALUE(lv) OVER o, FIRST_VALUE(open_s) OVER o) AS first_lv
      FROM r WHERE nth = 1 WINDOW o AS (PARTITION BY cid ORDER BY lap_time_s, created_at, id)),
    q AS (SELECT *, SUM(even) OVER (PARTITION BY cid) AS level FROM (SELECT *, n > 1 AND ROUND(1000 * (lap_time_s - best)) < ROUND(1000 * MAX(${LEVEL_S}, first_lv, lv)) AS even FROM p))
  SELECT cid, id, author_id, lap_time_s, rank, n, of, best, level, even FROM q WHERE ${which} ORDER BY cid, n`) : Promise.resolve([]))
const gap = (p: Place): number => Math.round((p.lap_time_s - p.best) * 1000) / 1000

// ---- clubs --------------------------------------------------------------------------------------------------

interface ClubRow { id: string; name: string; about: string; home_track_id: string | null; made_by: string | null; t_name: string | null; members: number; member: number; hid: number }
/** Its members but for those the reader does not see. Of `one` club each of these is looked up in it; of a list their clubs are read once, not each of them in every club (SRV-97). */
const clubRows = (c: Ctx, where: Sql, one = false): Promise<ClubRow[]> => c.all<ClubRow>(sql`SELECT k.id, k.name, k.about, k.home_track_id, k.made_by, t.name AS t_name, k.members - ${one ? sql`(SELECT COUNT(*) FROM club_members m WHERE m.club_id = k.id AND m.left_at IS NULL AND m.user_id IN ${away(c)})` : of('COALESCE(g.n, 0)')} AS members,
  ${isIn(of('k.id'), sql`${c.who}`)} AS member, ${hid(c, 'club', of('k.id'))} AS hid FROM clubs k LEFT JOIN tracks t ON t.id = k.home_track_id
  ${one ? NONE : sql`LEFT JOIN (SELECT m.club_id AS id, COUNT(*) AS n FROM club_members m WHERE m.user_id IN ${away(c)} AND m.left_at IS NULL GROUP BY m.club_id) g ON g.id = k.id`} WHERE ${and(where, seesClub(c))}`)
const clubOf = (c: Ctx, r: ClubRow): Club => ({ id: r.id, name: r.name, about: r.about, homeTrack: r.home_track_id && r.t_name !== null ? { id: r.home_track_id, name: r.t_name } : null, members: r.members, member: !!r.member, ...(c.me && r.made_by === c.who ? { mine: true } : {}), ...(r.hid ? { hidden: true } : {}) })
/** The club as the reader may see it, or 'not-found'. */
export const clubRow = async (c: Ctx, id: unknown): Promise<ClubRow> => (typeof id === 'string' && (await clubRows(c, sql`k.id = ${id}`, true))[0]) || (() => { throw lost('That club') })()
const orNull = async (c: Ctx, id: string): Promise<Club | null> => { const [r] = await clubRows(c, sql`k.id = ${id}`, true); return r ? clubOf(c, r) : null }
/** Who is in it, for `tell`. */
export const membersOf = async (c: Ctx, id: string): Promise<string[]> => (await c.all<{ user_id: string }>(sql`SELECT user_id FROM club_members WHERE club_id = ${id} AND left_at IS NULL LIMIT 200`)).map((r) => r.user_id)

const words = (v: unknown, max: number, line: string, empty = false): string => {
  const t = typeof v === 'string' && v.length < 4000 ? plainText(v) : null
  if (t === null || t.length > max || (!empty && !t)) throw no(line)
  return t
}
const nameOf = (v: unknown): string => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, CLUB_NAME_MAX, `Give the club a name, ${CLUB_NAME_MAX} letters at most.`).replace(/\s+/g, ' ')
const aboutOf = (v: unknown): string => words(v, ABOUT_MAX, `Say it in ${ABOUT_MAX} letters at most.`, true)
const trackThere = async (c: Ctx, id: unknown): Promise<string> => { if (typeof id !== 'string' || !(await knowsTrack(c, id))) throw new SocialError('not-found', "That track isn't here."); return id }
const keyOf = (name: string): string => name.normalize('NFC').toLowerCase()
const taken = (name: string): SocialError => new SocialError('taken', `There is a club called ${name} already.`)
const fields = <T extends object>(d: unknown): Partial<Record<keyof T, unknown>> => { if (!d || typeof d !== 'object' || Array.isArray(d)) throw no('That could not be read.'); return d }
const keyed = (key: unknown): string | undefined => { if (key !== undefined && (typeof key !== 'string' || !KEY_RE.test(key))) throw no('That could not be read.'); return key }
const onOf = (on: unknown): boolean => { if (on === undefined) return true; if (typeof on !== 'boolean') throw no('That could not be read.'); return on }

/** So many of a club are named, and on its page. */
const PEOPLE = 1000, FEW = 12
async function clubAt(c: Ctx, r: ClubRow, most: number): Promise<ClubPage> {
  const [people, boards] = await Promise.all([peopleIn(c, r.id, most), boardsIn(c, r.id)])
  return { ...clubOf(c, r), people, boards }
}
const theirs = (c: Ctx): Sql => sql`k.id IN (SELECT club_id FROM club_members WHERE user_id = ${c.who} AND left_at IS NULL)`
/** All of the reader's, and (but for `own`) the largest of the others. */
const clubsOf = async (c: Ctx, own = false): Promise<Club[]> => (await clubRows(c, own ? theirs(c) : sql`(${theirs(c)} OR k.id IN (SELECT id FROM clubs ORDER BY members DESC, name_key LIMIT 200))`))
  .filter((r) => !r.hid).map((r) => clubOf(c, r)).sort((a, b) => +b.member - +a.member || b.members - a.members || a.name.localeCompare(b.name))

async function mineToRun(c: Ctx, id: unknown): Promise<ClubRow> {
  need(c)
  const r = await clubRow(c, id)
  if (r.made_by !== c.who) throw mayNot('Only who made a club can change or close it.')
  return r
}

// ---- challenges ------------------------------------------------------------------------------------------------

interface Row { id: string; title: string; track_id: string; t_name: string; country: string; length_m: number; vehicle_class: string; conditions: string | null; club_id: string | null; club_name: string | null; member: number; made_by: string | null; starts_at: number; ends_at: number; closed: number; hid: number }
const rowsOf = (c: Ctx, where: Sql, more = NONE): Promise<Row[]> => c.all<Row>(sql`SELECT x.id, x.title, x.track_id, t.name AS t_name, t.country, t.length_m, x.vehicle_class, x.conditions, x.club_id, k.name AS club_name, ${isIn(of('x.club_id'), sql`${c.who}`)} AS member, x.made_by, x.starts_at, x.ends_at, x.closed,
  ${hid(c, 'challenge', of('x.id'))} AS hid FROM challenges x JOIN tracks t ON t.id = x.track_id LEFT JOIN clubs k ON k.id = x.club_id WHERE ${and(where, seesChallenge(c))} ${more}`)
/** Not one the reader hid, nor of a club they hid. */
const keptIn = (c: Ctx): Sql => sql`NOT ${hid(c, 'challenge', of('x.id'))} AND (x.club_id IS NULL OR NOT ${hid(c, 'club', of('x.club_id'))})`
const rowOf = async (c: Ctx, id: unknown): Promise<Row> => (typeof id === 'string' && (await rowsOf(c, sql`x.id = ${id}`))[0]) || (() => { throw lost('That challenge') })()

const stateOf = (r: Row, now: number): ChallengeState => (now < r.starts_at ? 'upcoming' : now < r.ends_at ? 'running' : 'finished')
const ORDER = { running: 0, upcoming: 1, finished: 2 }
const inOrder = (now: number) => (a: Row, b: Row): number => {
  const k = stateOf(a, now)
  return ORDER[k] - ORDER[stateOf(b, now)] || (k === 'running' ? a.ends_at - b.ends_at : k === 'upcoming' ? a.starts_at - b.starts_at : b.ends_at - a.ends_at) || (a.id < b.id ? -1 : 1)
}
/** Of each challenge in a list so many of the front are held against the first by their lines: whoever has won alone is said there too. */
const FRONT = 20
async function told(c: Ctx, rows: readonly Row[], now = c.now): Promise<Challenge[]> {
  const at = await places(c, rows.map((r) => r.id), sql`n = 1 OR author_id = ${c.who} OR (n <= ${FRONT} AND NOT even AND lap_time_s - best < ${FAR_S})`, now), level = new Map<string, number>(), firsts = new Map(at.flatMap((p) => (p.n === 1 ? [[p.cid, p] as const] : [])))
  const timed = (p: Place) => ({ id: p.id, lapTimeS: p.lap_time_s }), by = await lined((lines) => { for (const p of at) if (p.n > 1 && !p.even) lines(timed(firsts.get(p.cid)!), timed(p)); return lines }, between(c))
  for (const p of at) { const first = firsts.get(p.cid)!; level.set(p.cid, (level.get(p.cid) ?? first.level) + +(p.n > 1 && p.n <= FRONT && !p.even && isLevel(gap(p), by(timed(first), timed(p))))) }
  const leads = await refs(c, at.filter((p) => p.n === 1).map((p) => p.id))
  return rows.map((r) => {
    const first = at.find((p) => p.cid === r.id && p.n === 1), mine = c.me && at.find((p) => p.cid === r.id && p.author_id === c.who)
    return { id: r.id, title: r.title, track: { id: r.track_id, name: r.t_name, country: r.country, lengthM: r.length_m }, vehicleClass: r.vehicle_class as VehicleClass, ...(r.conditions ? { conditions: r.conditions as Conditions } : {}),
      ...(r.club_id ? { club: { id: r.club_id, name: r.club_name!, member: !!r.member } } : {}), startsAt: r.starts_at, endsAt: r.ends_at, state: stateOf(r, now), drivers: first?.of ?? 0, leader: (first && leads.get(first.id)) ?? null, ...(level.get(r.id) ? { level: level.get(r.id)! } : {}),
      ...(mine ? { me: { rank: mine.rank, gapS: gap(mine), postId: mine.id, ...((mine.n === 1 ? level.get(r.id) : mine.even || isLevel(gap(mine), by(timed(first!), timed(mine)))) ? { level: true as const } : {}) } } : {}), ...(c.me && r.made_by === c.who ? { mine: true } : {}), ...(r.hid ? { hidden: true } : {}) }
  })
}
/** What runs or is to come, and the last that ended: of everyone's or of a club's, those the reader did not hide. */
async function listed(c: Ctx, club: string | null, which: 'on' | 'over' | 'all' = 'all'): Promise<Row[]> {
  const where = club === null ? keptIn(c) : sql`x.club_id = ${club} AND NOT ${hid(c, 'challenge', of('x.id'))}`
  const [on, over] = await Promise.all([which === 'over' ? [] : rowsOf(c, and(where, sql`x.ends_at > ${c.now}`), sql`ORDER BY x.ends_at LIMIT 200`), which === 'on' ? [] : rowsOf(c, and(where, sql`x.ends_at <= ${c.now}`), sql`ORDER BY x.ends_at DESC LIMIT 60`)])
  return [...on, ...over].sort(inOrder(c.now))
}
/** So many rows of a table are handed out, and the reader's own wherever it is; `drivers` says how many there are. */
const ROWS = 200
async function pageOf(c: Ctx, id: unknown, now = c.now): Promise<ChallengePage> {
  const r = await rowOf(c, id), [[is], rows] = await Promise.all([told(c, [r], now), places(c, [r.id], sql`n <= ${ROWS} OR author_id = ${c.who}`, now)]), posts = new Map((await laps(c, rows.map((p) => p.id))).map((p) => [p.id, p]))
  const all = rows.flatMap((p) => { const post = posts.get(p.id); return post ? [{ rank: p.rank, gapS: gap(p), post } as LeaderboardEntry] : [] }), standings = await lined((by) => rowsBy(all, by), between(c)), level = standings.filter((e, i) => i && isLevel(e.gapS, placeLevel(standings[0]!.post, e.post, e.lined?.[0] ?? 0))).length
  return { ...is!, ...(level > (is!.level ?? 0) ? { level } : {}), standings }
}

/** What a clock may be behind another by. */
const SKEW_MS = 60_000
const titleOf = (v: unknown): string => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, TITLE_MAX, `Give the challenge a name, ${TITLE_MAX} letters at most.`).replace(/\s+/g, ' ')
async function whatOf(c: Ctx, d: { trackId: unknown; vehicleClass: unknown; conditions: unknown }): Promise<{ trackId: string; vehicleClass: string; conditions: string | null }> {
  const trackId = await trackThere(c, d.trackId), { vehicleClass, conditions } = d
  if (!VEHICLE_CLASSES.includes(vehicleClass as VehicleClass) || (conditions !== null && !CONDITIONS.includes(conditions as Conditions))) throw no('Pick a class and conditions from the lists.')
  return { trackId, vehicleClass: vehicleClass as string, conditions: conditions as string | null }
}
/** `was`: the start it has already, which may be long past. */
function times(now: number, asked: unknown, end: unknown, was?: number): { startsAt: number; endsAt: number } {
  if (typeof asked !== 'number' || !Number.isFinite(asked) || (asked !== was && asked < now - SKEW_MS)) throw no('A challenge starts now or later: a start in the past would count laps that are there already.')
  if (asked > now + CHALLENGE_MAX_MS) throw no('A challenge starts within a year.')
  const startsAt = asked === was ? was : Math.round(Math.max(asked, now)), endsAt = typeof end === 'number' ? Math.round(end) : NaN
  if (!(endsAt - startsAt >= CHALLENGE_MIN_MS && endsAt - startsAt <= CHALLENGE_MAX_MS)) throw no('A challenge runs for an hour at least, and a year at most.')
  return { startsAt, endsAt }
}
/** Somebody else has a lap in `challenges` row `x`, of those the reader may know of. */
const others = (c: Ctx): Sql => sql`EXISTS (SELECT 1 FROM laps l WHERE ${counts('l', c.now)} AND l.author_id <> ${c.who} AND ${unblocked(c, of('l.author_id'))})`
async function mineToChange(c: Ctx, id: unknown, line: string): Promise<Row> {
  need(c)
  const r = await rowOf(c, id)
  if (r.made_by !== c.who) throw mayNot(line)
  return r
}
const OVER = 'It has ended: its result stays.'
const heard = async (c: Ctx, r: Row): Promise<void> => { if (r.club_id) tell(c, await membersOf(c, r.club_id), { names: ['challenges'] }) }

// ---- the answers --------------------------------------------------------------------------------------------------

export const social = {
  /** All of the reader's, and the largest of the others. */
  clubs: (c) => clubsOf(c),
  club: async (c, id) => clubAt(c, await clubRow(c, id), PEOPLE),
  async makeClub(c, draft) {
    const d = fields<ClubDraft>(draft), me = need(c), id = newId('c', c, keyed(d.key)), was = await orNull(c, id)
    if (was) return was
    const name = nameOf(d.name), about = aboutOf(d.about ?? ''), home = d.homeTrackId == null ? null : await trackThere(c, d.homeTrackId)
    await limit(c, 'club', 20, DAY)
    // The name is the store's to give: of two at once one has it.
    await c.batch([sql`INSERT INTO clubs (id, name, name_key, about, home_track_id, made_by, made_at) VALUES (${id}, ${name}, ${keyOf(name)}, ${about}, ${home}, ${me.id}, ${c.now}) ON CONFLICT DO NOTHING`,
      sql`INSERT INTO club_members (club_id, user_id, joined_at) SELECT id, made_by, made_at FROM clubs WHERE id = ${id} AND made_by = ${me.id} ON CONFLICT DO NOTHING`])
    const made = await orNull(c, id)
    if (!made?.mine) throw taken(name)
    return made
  },
  async joinClub(c, id, turn) {
    const me = need(c), on = onOf(turn), r = await clubRow(c, id)
    if (on !== !!r.member) {
      await limit(c, 'join', 200, 36e5)
      await c.batch(on ? [
        sql`INSERT OR IGNORE INTO club_was (club_id, user_id, joined_at, left_at) SELECT club_id, user_id, joined_at, left_at FROM club_members WHERE club_id = ${r.id} AND user_id = ${me.id} AND left_at IS NOT NULL`,
        // Out of `clubs`: the last one may have left meanwhile, and the club with them.
        sql`INSERT INTO club_members (club_id, user_id, joined_at) SELECT id, ${me.id}, ${c.now} FROM clubs WHERE id = ${r.id} ON CONFLICT (club_id, user_id) DO UPDATE SET joined_at = excluded.joined_at, left_at = NULL WHERE left_at IS NOT NULL`,
      ] : [sql`UPDATE club_members SET left_at = ${c.now} WHERE club_id = ${r.id} AND user_id = ${me.id} AND left_at IS NULL`])
      tell(c, await membersOf(c, r.id), { names: ['clubs'] })
    }
    const now = await orNull(c, r.id)
    if (on && !now) throw lost('That club')
    return now
  },
  async editClub(c, id, edit) {
    const r = await mineToRun(c, id), d = fields<ClubDraft>(edit), name = d.name === undefined ? r.name : nameOf(d.name), about = d.about === undefined ? r.about : aboutOf(d.about)
    // A home track that is not there any more is no reason to refuse the rest.
    const home = d.homeTrackId === undefined ? (r.t_name === null ? null : r.home_track_id) : d.homeTrackId === null ? null : await trackThere(c, d.homeTrackId)
    if (!(await c.run(sql`UPDATE clubs SET name = ${name}, name_key = ${keyOf(name)}, about = ${about}, home_track_id = ${home} WHERE id = ${r.id} AND made_by = ${c.who} AND NOT EXISTS (SELECT 1 FROM clubs o WHERE o.name_key = ${keyOf(name)} AND o.id <> ${r.id})`))) {
      await clubRow(c, r.id)
      throw taken(name)
    }
    tell(c, await membersOf(c, r.id), { names: ['clubs'] })
    return clubOf(c, await clubRow(c, r.id))
  },
  async closeClub(c, id) {
    const r = await mineToRun(c, id), who = await membersOf(c, r.id)
    await c.run(sql`DELETE FROM clubs WHERE id = ${r.id} AND made_by = ${c.who}`)
    tell(c, who, { names: ['clubs', 'activity'] })
  },

  /** What runs or is to come, and the last that ended. */
  challenges: async (c, clubId) => told(c, await listed(c, clubId == null ? null : (await clubRow(c, clubId)).id)),
  challenge: (c, id) => pageOf(c, id),
  async challengesOf(c, postId) {
    if (typeof postId !== 'string' || !(await c.one(sql`SELECT 1 FROM laps l WHERE l.id = ${postId} AND ${seesLap(c)}`))) throw lost('That lap')
    const rows = (await rowsOf(c, and(sql`(x.track_id, x.vehicle_class) = (SELECT track_id, vehicle_class FROM laps WHERE id = ${postId}) AND EXISTS (SELECT 1 FROM laps l WHERE l.id = ${postId} AND ${counts('l', c.now)})`, keptIn(c)), of('LIMIT 100'))).sort(inOrder(c.now))
    const at = await places(c, rows.map((r) => r.id), sql`n = 1 OR id = ${postId}`, c.now)
    return rows.map((r) => ({ challenge: { id: r.id, title: r.title, state: stateOf(r, c.now), endsAt: r.ends_at }, rank: at.find((p) => p.cid === r.id && p.id === postId)?.rank ?? null, of: at.find((p) => p.cid === r.id)?.of ?? 0 }))
  },
  async makeChallenge(c, draft) {
    const d = fields<ChallengeDraft>(draft), me = need(c), id = newId('x', c, keyed(d.key))
    if ((await rowsOf(c, sql`x.id = ${id}`))[0]) return pageOf(c, id)
    const title = titleOf(d.title), w = await whatOf(c, { trackId: d.trackId, vehicleClass: d.vehicleClass, conditions: d.conditions ?? null }), club = d.clubId == null ? null : await clubRow(c, d.clubId)
    const outside = () => mayNot(`Only members of ${club!.name} can make a challenge for it.`)
    if (club && !club.member) throw outside()
    const { startsAt, endsAt } = times(c.now, d.startsAt ?? c.now, d.endsAt)
    await limit(c, 'challenge', 40, DAY)
    const n = await c.run(sql`INSERT INTO challenges (id, title, track_id, vehicle_class, conditions, club_id, made_by, made_at, starts_at, ends_at) SELECT ${id}, ${title}, ${w.trackId}, ${w.vehicleClass}, ${w.conditions}, ${club?.id ?? null}, ${me.id}, ${c.now}, ${startsAt}, ${endsAt}
      WHERE ${club ? isIn(sql`${club.id}`, sql`${me.id}`) : of('1')} ON CONFLICT DO NOTHING`)
    if (!n && club && !(await clubRow(c, club.id)).member) throw outside()
    if (club) tell(c, await membersOf(c, club.id), { names: ['challenges'] })
    return pageOf(c, id)
  },
  async editChallenge(c, id, edit) {
    const r = await mineToChange(c, id, 'Only who made a challenge can change it.'), d = fields<ChallengeEdit>(edit)
    if (c.now >= r.ends_at) throw mayNot(OVER)
    const is = { trackId: d.trackId ?? r.track_id, vehicleClass: d.vehicleClass ?? r.vehicle_class, conditions: d.conditions === undefined ? r.conditions : d.conditions }, title = d.title === undefined ? r.title : titleOf(d.title), start = d.startsAt ?? r.starts_at, end = d.endsAt ?? r.ends_at
    if (is.trackId === r.track_id && is.vehicleClass === r.vehicle_class && is.conditions === r.conditions && start === r.starts_at && end === r.ends_at) {
      if (!(await c.run(sql`UPDATE challenges SET title = ${title} WHERE id = ${r.id} AND ends_at > ${c.now}`))) throw mayNot(OVER)
    } else {
      const inIt = () => mayNot('Somebody else has a lap in it: only its name can be changed now.')
      if (await c.one(sql`SELECT 1 FROM challenges x WHERE x.id = ${r.id} AND ${others(c)}`)) throw inIt()
      const w = await whatOf(c, is), t = times(c.now, start, end, r.starts_at)
      if (t.endsAt <= c.now) throw no('That end has passed. To end it now, close it.')
      // Told of its last day by the end it had: that is told again when it comes.
      const [n] = await c.batch([sql`UPDATE challenges AS x SET title = ${title}, track_id = ${w.trackId}, vehicle_class = ${w.vehicleClass}, conditions = ${w.conditions}, starts_at = ${t.startsAt}, ends_at = ${t.endsAt}, told = 0 WHERE x.id = ${r.id} AND x.ends_at > ${c.now} AND NOT ${others(c)}`,
        sql`DELETE FROM news WHERE user_id = ${c.who} AND key = ${`ending:${r.id}`} AND ${t.endsAt} > ${c.now + ENDING_MS}`])
      if (!n) throw (await rowOf(c, r.id)).ends_at <= c.now ? mayNot(OVER) : inIt()
    }
    await heard(c, r)
    return pageOf(c, r.id)
  },
  async closeChallenge(c, id) {
    const r = await mineToChange(c, id, 'Only who made a challenge can close it.')
    if (c.now < r.starts_at) throw mayNot('It has not started: delete it instead.')
    if (c.now < r.ends_at) {
      // Every lap that is in it now stays in it: the end is not in it, so it is after the last of them.
      await c.run(sql`UPDATE challenges AS x SET closed = 1, ends_at = MAX(${c.now}, x.starts_at + 1, COALESCE((SELECT MAX(l.created_at) + 1 FROM laps l WHERE ${counts('l', c.now)}), 0)) WHERE x.id = ${r.id} AND x.ends_at > ${c.now}`)
      await ends(c, sql`x.id = ${r.id}`, c.now + 1000)
      await heard(c, r)
    }
    return pageOf(c, r.id, Math.max(c.now, (await rowOf(c, r.id)).ends_at))
  },
  async dropChallenge(c, id) {
    const r = await mineToChange(c, id, 'Only who made a challenge can delete it.'), inIt = () => mayNot('Somebody else has a lap in it: it stays until it ends.')
    if (c.now >= r.ends_at) throw mayNot(OVER)
    if (!(await c.run(sql`DELETE FROM challenges AS x WHERE x.id = ${r.id} AND x.ends_at > ${c.now} AND NOT ${others(c)}`))) throw inIt()
    await heard(c, r)
  },

  async hideGroup(c, kind, id, turn) {
    const me = need(c), on = onOf(turn)
    if ((kind !== 'club' && kind !== 'challenge') || typeof id !== 'string' || id.length > 200) throw no('That could not be read.')
    if (!on) return void (await c.run(sql`DELETE FROM hidden_groups WHERE user_id = ${me.id} AND kind = ${kind} AND id = ${id}`))
    if ((await groupAt(c, kind, id)).by === me.id) throw no(`This ${kind} is yours: close it instead.`)
    await limit(c, 'hide', 200, DAY)
    await c.run(sql`INSERT INTO hidden_groups (user_id, kind, id, at) VALUES (${me.id}, ${kind}, ${id}, ${c.now}) ON CONFLICT DO NOTHING`)
  },
  async hiddenGroups(c) {
    const [ks, xs] = await Promise.all([
      c.all<{ id: string; name: string }>(sql`SELECT k.id, k.name FROM hidden_groups h JOIN clubs k ON k.id = h.id WHERE h.user_id = ${c.who} AND h.kind = 'club' AND ${seesClub(c)} ORDER BY h.at DESC, h.id LIMIT 500`),
      c.all<{ id: string; title: string }>(sql`SELECT x.id, x.title FROM hidden_groups h JOIN challenges x ON x.id = h.id LEFT JOIN clubs k ON k.id = x.club_id WHERE h.user_id = ${c.who} AND h.kind = 'challenge' AND ${seesChallenge(c)} ORDER BY h.at DESC, h.id LIMIT 500`),
    ])
    return { clubs: ks, challenges: xs }
  },
} satisfies SocialPart

// ---- what a club's people keep for each other ----------------------------------------------------------------------------
// The records of web/src/clubs/data.ts, whose page works everything out of them and of the club's laps: planned days, notes at corners, the week's corner, the
// cover. Whoever may see the club may read them; its members write days and notes, its maker chooses corner and cover.

type Kind = 'day' | 'note' | 'corner' | 'cover' | 'word'
const LISTS: Record<Kind, string> = { day: 'club-days', note: 'club-notes', corner: 'club-corners', cover: 'club-covers', word: 'club-words' }
interface Thing { id: string; club_id: string; by_id: string; at: number; v: string }
const thingsOf = async (c: Ctx, id: unknown, kind: Kind, where: Sql, max: number): Promise<Record<string, unknown>[]> => {
  const k = await clubRow(c, id)
  const rows = await c.all<Thing>(sql`SELECT id, club_id, by_id, at, v FROM club_things WHERE club_id = ${k.id} AND kind = ${kind} AND ${where} ORDER BY at DESC, id LIMIT ${max}`), who = kind === 'corner' || kind === 'cover' ? null : await peopleOf(c, rows.map((r) => r.by_id))
  return rows.map((r) => ({ ...JSON.parse(r.v) as object, id: r.id, club: r.club_id, by: r.by_id, at: r.at, ...(who?.has(r.by_id) ? { who: who.get(r.by_id) } : {}) }))
}
/** Said by somebody the reader knows of and did not mute. By its whole name: `by_id` alone was the tie's own within the question about ties, so that one who was blocked by anybody read nothing in any club,
 *  and read whom they blocked themselves (SRV-97). */
const byKnown = (c: Ctx): Sql => { const by = of('club_things.by_id'); return and(there(by), unblocked(c, by), unmuted(c, by)) }
async function mayWrite(c: Ctx, id: unknown, runs = false): Promise<ClubRow> {
  need(c)
  const k = await clubRow(c, id)
  if (runs ? k.made_by !== c.who : !k.member) throw mayNot(runs ? 'Only who made the club can do that.' : 'Join the club first.')
  await limit(c, 'club-thing', 100, 36e5)
  return k
}
/** So many of a kind a club holds. */
const HOLDS = 1000
/** Who is told of what a club's head says: all that are in it and may see the head, but for whoever muted them or hid the club. The last to come first, so many at most. */
const TOLD = 1000, WORDS = 100
const hears = (c: Ctx, club: string): Sql => sql`FROM club_members m WHERE m.club_id = ${club} AND m.left_at IS NULL AND m.user_id <> ${c.who} AND m.user_id NOT IN ${away(c)}
  AND m.user_id NOT IN (SELECT by_id FROM ties WHERE kind = 'mute' AND to_id = ${c.who}) AND m.user_id NOT IN (SELECT user_id FROM hidden_groups WHERE kind = 'club' AND id = ${club})`
/** So often a club hears from its head in a day, by words and by days that are planned together, whatever club-tell leaves the head over all their clubs (limit.ts). */
const TELLS = 3
const mayTell = async (c: Ctx, club: string): Promise<void> => {
  await limit(c, 'club-told', TELLS, DAY, club, { line: `This club was told something ${TELLS} times today. More can come tomorrow.` })
  await limit(c, 'club-tell', 10, 36e5)
}
/** `asked`: the request's own key; the same asked again keeps nothing twice. `all`: everybody in the club is told of it, and with it is kept how many others were in it by what its head knows: who muted them is not among
 *  those that hear, and is not given away. */
async function keep(c: Ctx, k: ClubRow, kind: Kind, key: string | null, v: object, asked?: unknown, all: boolean | 'if it may' = false): Promise<void> {
  const its = keyed(asked ?? undefined), id = newId('ct', c, its), there = async () => !!its && !!(await c.one(sql`SELECT 1 FROM club_things WHERE id = ${id}`))
  if (await there()) return
  const on = all === true ? await mayTell(c, k.id).then(() => true) : !!all && await mayTell(c, k.id).then(() => true, (e) => { if (e instanceof SocialError) return false; throw e })
  const to = on ? (await c.all<{ user_id: string }>(sql`SELECT m.user_id ${hears(c, k.id)} ORDER BY m.joined_at DESC LIMIT ${TOLD}`)).map((r) => r.user_id) : []
  if (on) v = { ...v, told: Math.max(0, k.members - k.member) }
  const [n] = await c.batch([sql`INSERT INTO club_things (id, club_id, kind, key, by_id, at, v) SELECT ${id}, ${k.id}, ${kind}, ${key}, ${c.who}, ${c.now}, ${JSON.stringify(v)}
    WHERE EXISTS (SELECT 1 FROM clubs WHERE id = ${k.id} AND (${kind === 'day' || kind === 'note'} OR made_by = ${c.who})) AND (${key !== null} OR ${isIn(sql`${k.id}`, sql`${c.who}`)}) AND (SELECT COUNT(*) FROM club_things WHERE club_id = ${k.id} AND kind = ${kind}) < ${HOLDS}
    ON CONFLICT (id) DO NOTHING ON CONFLICT (club_id, kind, key) DO UPDATE SET by_id = excluded.by_id, at = excluded.at, v = excluded.v`,
    ...(to.length ? [sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT value, 'club', ${c.who}, ${c.now}, ${`club:${id}`}, ${JSON.stringify({ thing: id })} FROM json_each(${JSON.stringify(to)}) WHERE EXISTS (SELECT 1 FROM club_things WHERE id = ${id}) ON CONFLICT (user_id, key) DO NOTHING`] : []),
    ...(kind === 'word' ? [sql`DELETE FROM club_things WHERE club_id = ${k.id} AND kind = 'word' AND id NOT IN (SELECT id FROM club_things WHERE club_id = ${k.id} AND kind = 'word' ORDER BY at DESC, id LIMIT ${WORDS})`] : [])])
  if (!n) { if (await there()) return; await clubRow(c, k.id); throw no('This club has no room for more of these.') }
  tell(c, await membersOf(c, k.id), { names: [LISTS[kind]] })
  if (to.length) tell(c, to, { names: ['activity'] })
}
async function whereAt(c: Ctx, x: Record<string, unknown>): Promise<{ track: string; vehicleClass: string; corner: number }> {
  const { trackId, vehicleClass } = await whatOf(c, { trackId: x.track, vehicleClass: x.vehicleClass, conditions: null }), corner = x.corner
  if (typeof corner !== 'number' || !Number.isInteger(corner) || corner < 1 || corner > 99) throw no('Pick a corner.')
  return { track: trackId, vehicleClass, corner }
}

/** So many cards are a page. */
const CARDS = 24
const from = (cursor: unknown): number => { const at = Number(cursorIn(cursor as string, 1)?.[0] ?? 0); if (!Number.isInteger(at) || at < 0) throw no('That could not be read.'); return at }
const cut = <T>(all: readonly T[], at: number): Page<T> => ({ items: all.slice(at, at + CARDS), next: at + CARDS < all.length ? cursorOf(at + CARDS) : null })
export const more = {
  challenges: {
    /** Of a state, else of the first there is any of: those somebody the reader may know of has a lap in first (web/src/social/lists.ts). Who stands where is worked out for the page alone. */
    page: async (c, state: unknown, cursor: unknown): Promise<ChallengesPage> => {
      if (state !== null && state !== undefined && (typeof state !== 'string' || !Object.hasOwn(ORDER, state))) throw no('There is no such state.')
      const at = from(cursor), on = state === 'finished' ? [] : await listed(c, null, 'on'), over = state === 'finished' || (!state && !on.length) ? await listed(c, null, 'over') : []
      const is = (state as ChallengeState | null | undefined) ?? ((r) => (r ? stateOf(r, c.now) : 'running'))(on[0] ?? over[0]), rows = [...on, ...over].filter((r) => stateOf(r, c.now) === is)
      const driven = new Set(is === 'upcoming' ? [] : (await c.all<{ id: string }>(sql`SELECT x.id FROM challenges x WHERE x.id IN ${list(rows.map((r) => r.id))} AND EXISTS (SELECT 1 FROM laps l INDEXED BY laps_told WHERE ${counts('l', c.now)} AND l.author_id NOT IN ${away(c)})`)).map((r) => r.id))
      const { items, next } = cut([...rows.filter((r) => driven.has(r.id)), ...rows.filter((r) => !driven.has(r.id))], at)
      return { items: await told(c, items), next, state: is }
    },
    /** Two that are running, one to come and the last that ended. */
    few: async (c) => { const all = await listed(c, null); return told(c, ([['running', 2], ['upcoming', 1], ['finished', 1]] as const).flatMap(([s, n]) => all.filter((r) => stateOf(r, c.now) === s).slice(0, n))) },
    /** The last one like it, of those that are listed, that had a lap in it. */
    like: async (c, id: unknown) => {
      const r = await rowOf(c, id), all = (await listed(c, r.club_id, 'over')).filter((x) => x.track_id === r.track_id && x.vehicle_class === r.vehicle_class && x.conditions === r.conditions)
      return (await told(c, all)).find((x) => x.leader) ?? null
    },
  },
  clubs: {
    /** `social/clubs`, a page at a time. `q`: those with it in their name. */
    page: async (c, q: unknown, cursor: unknown): Promise<ClubsPage> => {
      if (typeof q !== 'string' || q.length > 200) throw no('Look for something shorter.')
      const at = from(cursor), all = (await clubsOf(c)).filter((k) => matches(k.name, q) > 0)
      return { ...cut(all, at), total: all.length }
    },
    mine: async (c) => (c.me ? clubsOf(c, true) : []),
    /** `social/club` with the first few of its people, and of its tracks what they are called. */
    top: async (c, id: unknown): Promise<ClubTop> => { const k = await clubAt(c, await clubRow(c, id), FEW); return { ...k, boards: k.boards.map(({ track, classes }) => ({ track: { id: track.id, name: track.name }, classes })) } },
    people: async (c, id: unknown) => peopleIn(c, (await clubRow(c, id)).id, PEOPLE),
    /** Whose laps are the club's. */
    ids: async (c, id: unknown) => { const r = await clubRow(c, id); return { club: clubOf(c, r), ids: await idsIn(c, r.id, PEOPLE) } },
    /** The first few of each of these clubs, by its id: what a list of clubs shows of them. */
    faces: async (c, ids: unknown) => {
      if (!Array.isArray(ids) || ids.length > 300 || !ids.every((x) => typeof x === 'string' && x.length <= 120)) throw no('That could not be read.')
      const rows = await c.all<{ id: string; them: string }>(sql`SELECT k.id, (SELECT json_group_array(user_id) FROM (SELECT m.user_id FROM club_members m WHERE ${known(c, of('k.id'))} ORDER BY m.joined_at, m.user_id LIMIT 5)) AS them FROM clubs k WHERE k.id IN ${list(ids as string[])} AND ${seesClub(c)}`)
      const all = rows.map((r) => ({ id: r.id, them: JSON.parse(r.them) as string[] })), people = await peopleOf(c, all.flatMap((r) => r.them))
      return Object.fromEntries(all.map((r) => [r.id, r.them.flatMap((id) => people.get(id) ?? [])]))
    },
    days: (c, id: unknown) => thingsOf(c, id, 'day', byKnown(c), 200),
    planDay: async (c, id: unknown, x: unknown, key?: unknown) => {
      const k = await mayWrite(c, id), d = fields<{ day: 1; title: 1; time: 1 }>(x), m = typeof d.day === 'string' && d.day.length < 300 ? meetOf(d.day) : null, title = plainText(typeof d.title === 'string' ? d.title.slice(0, 400) : '').slice(0, 80).trim()
      if (!m) throw no('The last day comes before the first.')
      if (d.time !== undefined && !isHour(d.time)) throw no('That is no time of a day.')
      await whatOf(c, { trackId: m.track, vehicleClass: m.vehicleClass, conditions: m.conditions })
      await keep(c, k, 'day', null, { day: d.day, ...(title ? { title } : {}), ...(d.time ? { time: d.time } : {}) }, key, k.made_by === c.who && ahead(m.to, c.now) && 'if it may')
    },
    /** Of the days that are to come, by the day's id: who comes, and how many said no. Its members alone read it: it says where somebody will be. Who said no is told to who made the day and to the club's head. */
    coming: async (c, id: unknown): Promise<Record<string, ClubComing>> => {
      const k = await clubRow(c, id)
      if (!k.member) return {}
      const days = (await thingsOf(c, id, 'day', byKnown(c), 200)).filter((d) => ahead(meetOf(String(d.day))?.to ?? '', c.now))
      if (!days.length) return {}
      const rows = await c.all<{ thing_id: string; user_id: string; yes: number }>(sql`SELECT g.thing_id, g.user_id, g.yes FROM club_coming g JOIN club_members m ON m.club_id = ${k.id} AND m.user_id = g.user_id AND m.left_at IS NULL WHERE g.thing_id IN ${list(days.map((d) => String(d.id)))} AND g.user_id NOT IN ${away(c)} ORDER BY g.at LIMIT 5000`)
      const people = await peopleOf(c, rows.map((r) => r.user_id))
      return Object.fromEntries(days.map((d) => {
        const its = rows.filter((r) => r.thing_id === d.id), who = (yes: number) => its.filter((r) => r.yes === yes).flatMap((r) => people.get(r.user_id) ?? []), no = who(0), own = its.find((r) => r.user_id === c.who)
        return [d.id as string, { yes: who(1), nos: no.length, ...(d.by === c.who || k.made_by === c.who ? { no } : {}), ...(own ? { me: !!own.yes } : {}) }]
      }))
    },
    /** One's own answer to a day that is to come; null takes it back. */
    come: async (c, thing: unknown, yes: unknown) => {
      need(c)
      if (yes !== null && typeof yes !== 'boolean') throw no('That could not be read.')
      const d = typeof thing === 'string' ? await c.one<{ club_id: string; by_id: string; v: string }>(sql`SELECT club_id, by_id, v FROM club_things WHERE id = ${thing} AND kind = 'day' AND ${byKnown(c)}`) : null
      if (!d) throw lost('That day')
      const k = await mayWrite(c, d.club_id)
      if (!ahead(meetOf((JSON.parse(d.v) as { day: string }).day)?.to ?? '', c.now)) throw no('That day is over.')
      await c.run(yes === null ? sql`DELETE FROM club_coming WHERE thing_id = ${thing as string} AND user_id = ${c.who}`
        : sql`INSERT INTO club_coming (thing_id, user_id, yes, at) SELECT id, ${c.who}, ${+yes}, ${c.now} FROM club_things WHERE id = ${thing as string} AND ${isIn(sql`${k.id}`, sql`${c.who}`)} ON CONFLICT (thing_id, user_id) DO UPDATE SET yes = excluded.yes, at = excluded.at`)
      tell(c, [c.who, d.by_id, ...(k.made_by ? [k.made_by] : []), ...await membersOf(c, k.id)], { names: [LISTS.day] })
    },
    /** What its head said to everybody in it, the newest first; for its members alone. */
    words: async (c, id: unknown) => ((await clubRow(c, id)).member ? thingsOf(c, id, 'word', byKnown(c), 20) : []),
    /** Its head says something to everybody in it: on the club's page, and in the Activity of each. */
    tellAll: async (c, id: unknown, text: unknown, key?: unknown) => {
      const k = await mayWrite(c, id, true)
      if (!k.member) throw mayNot('Join the club first.')
      await keep(c, k, 'word', null, { text: words(text, CLUB_WORD_MAX, `Say it in ${CLUB_WORD_MAX} letters at most.`) }, key, true)
    },
    notes: (c, id: unknown) => thingsOf(c, id, 'note', byKnown(c), 500),
    pinNote: async (c, id: unknown, x: unknown, key?: unknown) => {
      const k = await mayWrite(c, id), d = fields<{ track: 1; vehicleClass: 1; corner: 1; text: 1 }>(x), text = words(d.text, CLUB_NOTE_MAX, `A note has up to ${CLUB_NOTE_MAX} letters.`)
      await keep(c, k, 'note', null, { ...(await whereAt(c, d)), text }, key)
    },
    /** A day, a note or a word of one's own. One that is not there is no error. Whoever said they come to a day that is yet to be hears that it is off. */
    drop: async (c, thing: unknown) => {
      need(c)
      const r = typeof thing === 'string' ? await c.one<{ id: string; club_id: string; kind: Kind; v: string }>(sql`SELECT id, club_id, kind, v FROM club_things WHERE id = ${thing} AND by_id = ${c.who} AND kind IN ('day', 'note', 'word')`) : null
      if (!r) return
      const m = r.kind === 'day' ? meetOf((JSON.parse(r.v) as { day: string }).day) : null, v = JSON.parse(r.v) as { title?: string }
      const off = m && ahead(m.to, c.now) ? (await c.all<{ user_id: string }>(sql`SELECT m.user_id ${hears(c, r.club_id)} AND m.user_id IN (SELECT user_id FROM club_coming WHERE thing_id = ${r.id} AND yes = 1)`)).map((x) => x.user_id) : []
      const name = off.length ? v.title ?? (await c.one<{ name: string }>(sql`SELECT name FROM tracks WHERE id = ${m!.track}`))?.name ?? 'A day' : ''
      await c.batch([sql`DELETE FROM club_things WHERE id = ${r.id} AND by_id = ${c.who}`, unsay(`club:${r.id}`),
        ...(off.length ? [sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT value, 'club', ${c.who}, ${c.now}, ${`club-off:${r.id}`}, ${JSON.stringify({ club: r.club_id, off: name })} FROM json_each(${JSON.stringify(off)}) WHERE true ON CONFLICT (user_id, key) DO NOTHING`] : [])])
      tell(c, [c.who, ...off, ...await membersOf(c, r.club_id)], { names: [LISTS[r.kind], ...(r.kind === 'note' ? [] : ['activity'])] })
    },
    /** What its maker chose for that week, if they did. */
    corner: async (c, id: unknown, week: unknown) => { if (typeof week !== 'number' || !Number.isInteger(week)) throw no('That could not be read.'); return (await thingsOf(c, id, 'corner', sql`key = ${String(week)}`, 1))[0] ?? null },
    /** For the week it is; null: as it follows from the laps. */
    chooseCorner: async (c, id: unknown, x: unknown) => {
      const k = await mayWrite(c, id, true), week = weekOf(c.now)
      if (x != null) return keep(c, k, 'corner', String(week), { week, ...(await whereAt(c, fields<{ track: 1; vehicleClass: 1; corner: 1 }>(x))) })
      await c.run(sql`DELETE FROM club_things WHERE club_id = ${k.id} AND kind = 'corner' AND key = ${String(week)}`)
      tell(c, await membersOf(c, k.id), { names: [LISTS.corner] })
    },
    cover: async (c, id: unknown) => (await thingsOf(c, id, 'cover', of('1'), 1))[0]?.track ?? null,
    setCover: async (c, id: unknown, track: unknown) => { const k = await mayWrite(c, id, true); await keep(c, k, 'cover', '', { track: await trackThere(c, track) }) },
  },
} satisfies Record<string, Table>

// ---- for the other domains ---------------------------------------------------------------------------------------------

/** The club or the challenge with what it is called and who made it; 'not-found' where the reader may not see it. For a report. */
export async function groupAt(c: Ctx, kind: 'club' | 'challenge', id: unknown): Promise<{ id: string; name: string; by: string | null; text?: string }> {
  if (kind === 'club') { const k = await clubRow(c, id); return { id: k.id, name: k.name, by: k.made_by, ...(k.about ? { text: k.about } : {}) } }
  const x = await rowOf(c, id)
  return { id: x.id, name: x.title, by: x.made_by }
}
/** For Activity: of what a club was told ('club': data.thing) that which is there, of clubs the reader is in and sees; and what those clubs are called. Whoever left hears nothing more of it. */
export async function toldIn(c: Ctx, things: readonly string[], clubs: readonly string[]): Promise<{ things: Map<string, { club: { id: string; name: string }; kind: 'day' | 'word'; text?: string; day?: string; title?: string; time?: string; track?: string; me?: boolean }>; clubs: Map<string, { id: string; name: string }> }> {
  const inside = sql`${isIn(of('k.id'), sql`${c.who}`)} AND ${seesClub(c)}`
  const [all, named] = await Promise.all([
    things.length ? c.all<{ id: string; kind: 'day' | 'word'; v: string; club: string; name: string; yes: number | null }>(sql`SELECT x.id, x.kind, x.v, k.id AS club, k.name, g.yes FROM club_things x JOIN clubs k ON k.id = x.club_id LEFT JOIN club_coming g ON g.thing_id = x.id AND g.user_id = ${c.who} WHERE x.id IN ${list(things)} AND ${inside}`) : [],
    clubs.length ? c.all<{ id: string; name: string }>(sql`SELECT k.id, k.name FROM clubs k WHERE k.id IN ${list(clubs)} AND ${inside}`) : [],
  ])
  const at = [...new Set(all.flatMap((r) => meetOf((JSON.parse(r.v) as { day?: string }).day ?? '')?.track ?? []))], tracks = new Map(at.length ? (await c.all<{ id: string; name: string }>(sql`SELECT id, name FROM tracks WHERE id IN ${list(at)}`)).map((t) => [t.id, t.name]) : [])
  return { clubs: new Map(named.map((k) => [k.id, k])), things: new Map(all.map((r) => { const v = JSON.parse(r.v) as { text?: string; day?: string; title?: string; time?: string }, track = tracks.get(meetOf(v.day ?? '')?.track ?? ''); return [r.id, { ...v, club: { id: r.club, name: r.name }, kind: r.kind, ...(track ? { track } : {}), ...(r.yes === null ? {} : { me: !!r.yes }) }] })) }
}
/** For Activity: of the challenges in the reader's news ('ending', 'ended', 'passed': data.challenge) those that are theirs to hear of, with where they stand now.
 *  One that is not in the answer says nothing: it is gone or hidden, or the reader has no lap in it any more. */
export async function standingsIn(c: Ctx, ids: Iterable<string>): Promise<Map<string, { title: string; rank: number; of: number; lap: NonNullable<ActivityItem['lap']> }>> {
  const rows = await rowsOf(c, and(sql`x.id IN ${list(new Set(ids))}`, keptIn(c))), at = await places(c, rows.map((r) => r.id), sql`author_id = ${c.who}`, c.now)
  return new Map(at.map((p) => { const r = rows.find((x) => x.id === p.cid)!; return [p.cid, { title: r.title, rank: p.rank, of: p.of, lap: { id: p.id, trackName: r.t_name, vehicleClass: r.vehicle_class as VehicleClass, lapTimeS: p.lap_time_s } }] }))
}

/** Of these pairs of a challenge and a lap, those where the lap counts now, as `<challenge> <lap>`: whoever left the club has passed nobody in its challenge. */
export async function countedIn(c: Ctx, pairs: readonly (readonly [string, string])[]): Promise<Set<string>> {
  if (!pairs.length) return new Set()
  return new Set((await c.all<{ k: string }>(sql`SELECT x.id || ' ' || l.id AS k FROM json_each(${JSON.stringify(pairs)}) j CROSS JOIN challenges x ON x.id = j.value ->> 0 CROSS JOIN laps l ON l.id = j.value ->> 1 WHERE ${counts('l', c.now)}`)).map((r) => r.k))
}

/** After a lap came, went, was opened or changed (moved.ts), in that batch: tells each driver whose best in a running challenge it gets ahead of, by the laps there
 *  were before it, once a driver (whoever was ahead already passes nobody). `data`: challenge, lap (theirs), by. What it did where it counts no more is taken back. */
export function onLap(c: Ctx, lapId: string): Sql[] {
  const before = (a: string) => of(`(${a}.created_at < l.created_at OR (${a}.created_at = l.created_at AND ${a}.id < l.id))`)
  return [
    sql`DELETE FROM news WHERE kind = 'passed' AND json_extract(data, '$.by') = ${lapId} AND NOT EXISTS (SELECT 1 FROM challenges x JOIN laps l ON l.id = ${lapId} WHERE x.id = json_extract(news.data, '$.challenge') AND ${counts('l', c.now)})`,
    sql`INSERT INTO news (user_id, kind, who_id, at, key, data)
    SELECT w.author_id, 'passed', l.author_id, l.created_at, 'passed:' || w.cid || ':' || l.id, json_object('challenge', w.cid, 'lap', w.id, 'by', l.id)
    FROM (SELECT x.id AS cid, m.id, m.author_id, m.lap_time_s, ROW_NUMBER() OVER (PARTITION BY x.id, m.author_id ORDER BY m.lap_time_s, m.created_at, m.id) AS nth
        FROM laps l CROSS JOIN challenges x CROSS JOIN laps m INDEXED BY laps_told WHERE l.id = ${lapId} AND x.ends_at > ${c.now} AND ${counts('l', c.now)} AND ${counts('m', c.now)} AND m.author_id <> l.author_id AND ${before('m')}) w
      JOIN laps l ON l.id = ${lapId} JOIN challenges x ON x.id = w.cid
    WHERE w.nth = 1 AND l.lap_time_s < w.lap_time_s AND NOT EXISTS (SELECT 1 FROM laps o INDEXED BY laps_ranked WHERE o.author_id = l.author_id AND o.id <> l.id AND ${counts('o', c.now)} AND ${before('o')} AND o.lap_time_s < w.lap_time_s)
      AND NOT EXISTS (SELECT 1 FROM ties WHERE (kind = 'block' AND by_id = l.author_id AND to_id = w.author_id) OR (kind IN ('block', 'mute') AND by_id = w.author_id AND to_id = l.author_id))
    ON CONFLICT (user_id, key) DO NOTHING`,
  ]
}

// ---- what falls due ---------------------------------------------------------------------------------------------------------

/** Told that the last day began, to who was in by then, and that it ended, to who is in: the ones `which` says, of those that are due. */
async function ends(c: Ctx, which: Sql, now = c.now): Promise<void> {
  const ids = (await c.all<{ id: string }>(sql`SELECT x.id FROM challenges x WHERE ${which} AND x.told < 2 AND (x.ends_at <= ${now} OR (x.told = 0 AND x.ends_at <= ${now + ENDING_MS})) ORDER BY x.ends_at LIMIT 100`)).map((r) => r.id)
  if (!ids.length) return
  const say = (kind: 'ending' | 'ended', at: Sql, when: Sql) => sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT DISTINCT l.author_id, ${kind}, l.author_id, ${at}, ${`${kind}:`} || x.id, json_object('challenge', x.id)
    FROM challenges x CROSS JOIN laps l INDEXED BY laps_told WHERE x.id IN ${list(ids)} AND ${when} AND ${counts('l', now)} ON CONFLICT (user_id, key) DO NOTHING`
  const soon = sql`x.ends_at - ${ENDING_MS}`
  await c.batch([
    say('ending', soon, sql`x.told = 0 AND x.closed = 0 AND ${soon} <= ${now} AND l.created_at <= ${soon}`),
    sql`DELETE FROM news WHERE key IN (SELECT 'ending:' || x.id FROM challenges x WHERE x.id IN ${list(ids)} AND x.closed = 1) AND user_id IN (SELECT l.author_id FROM challenges x CROSS JOIN laps l INDEXED BY laps_told WHERE x.id IN ${list(ids)} AND x.closed = 1 AND ${counts('l', now)})`,
    say('ended', of('x.ends_at'), sql`x.told < 2 AND x.ends_at <= ${now}`),
    sql`UPDATE challenges AS x SET told = CASE WHEN x.ends_at <= ${now} THEN 2 ELSE 1 END WHERE x.id IN ${list(ids)} AND x.ends_at <= ${now + ENDING_MS}`,
  ])
  tell(c, (await c.all<{ author_id: string }>(sql`SELECT DISTINCT l.author_id FROM challenges x CROSS JOIN laps l INDEXED BY laps_told WHERE x.id IN ${list(ids)} AND ${counts('l', now)} LIMIT 200`)).map((r) => r.author_id), { names: ['activity', 'challenges'] })
}

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [(c) => ends(c, of('1'))]
