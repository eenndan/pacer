// Reports, and what staff do about them. A report is kept as the thing was then: it outlives what it is about. That somebody reported is told to staff alone.
import { recountAnalyses } from '../study/counted'
import { REPORT_REASONS, type LapPost, type Report, type User } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { type Ctx, cursorIn, cursorOf, lost, need, newId, no } from '../../ctx'
import { lapsBy, USER, userOf, type UserRow } from '../../dress'
import { limit } from '../../limit'
import { health } from '../../health'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { unblocked } from '../../see'
import { list, sql, Sql } from '../../sql'
import type { AsNow, Outcome, StaffPage } from '../../staff'
import type { SocialPart, Table } from '../table'
import { atOf, type OwnRow } from '../laps/own'
import { firsts, told } from '../laps/told'
import { commentAt, recountComments, text } from './comments'
import { someone } from './ties'

type Was = Pick<Report, 'who' | 'about' | 'lap' | 'text'>
interface Row { id: string; by_id: string | null; kind: Report['kind']; about_id: string; reason: Report['reason']; at: number; was: string; done_at: number | null; outcome: string | null }
const reportOf = (r: Pick<Row, 'kind' | 'about_id' | 'reason' | 'at' | 'was'>): Report => ({ id: `${r.kind}:${r.about_id}`, kind: r.kind, reason: r.reason, at: r.at, ...JSON.parse(r.was) as Was })
const GROUPS = { club: { table: 'clubs', name: 'name', about: 'about' }, challenge: { table: 'challenges', name: 'title', about: 'NULL' } } as const

/** The thing as it is now, if the reader may see it, and whose it is. */
async function thing(c: Ctx, kind: unknown, id: string): Promise<{ id: string; by: string | null; was: Was }> {
  const lapWas = (l: LapPost) => ({ lap: { id: l.id, trackName: l.track.name, lapTimeS: l.lapTimeS } })
  if (kind === 'driver') { const u = await someone(c, id); return { id: u.id, by: u.id, was: { who: u } } }
  if (kind === 'lap' || kind === 'comment') {
    const said = kind === 'comment' ? await commentAt(c, id) : null, l = (await lapsBy(c, [said?.postId ?? id])).get(said?.postId ?? id)
    if (!l) throw lost('That lap')
    // A lap out of a file: its driver is nobody here, and the copy is the reader's own.
    if (!said && l.source) throw no('This lap came out of a file, and is on nobody else\'s page.')
    const who = said?.author ?? l.author
    return { id, by: who.id, was: { who, ...lapWas(l), ...(said || l.caption ? { text: said?.text ?? l.caption } : {}) } }
  }
  if (kind !== 'club' && kind !== 'challenge') throw no('That cannot be reported.')
  const t = GROUPS[kind], g = await c.one<{ name: string; about: string | null; made_by: string | null }>(sql`SELECT ${new Sql(`${t.name} AS name, ${t.about} AS about, made_by FROM ${t.table}`, [])} WHERE id = ${id} AND hidden_at IS NULL AND (made_by IS NULL OR ${unblocked(c, new Sql('made_by', []))})`)
  if (!g) throw lost(`That ${kind}`)
  const u = g.made_by && await c.one<UserRow>(sql`SELECT ${new Sql(USER, [])} FROM users WHERE id = ${g.made_by} AND banned_at IS NULL`)
  return { id, by: g.made_by, was: { ...(u ? { who: userOf(u) } : {}), about: { id, name: g.name }, ...(g.about ? { text: g.about } : {}) } }
}

export const social = {
  report: async (c, kind, id, reason) => {
    const me = need(c).id
    if (!REPORT_REASONS.includes(reason)) throw no('Pick a reason from the list.')
    const t = await thing(c, kind, text(id))
    if (t.by === me) throw no(kind === 'club' || kind === 'challenge' ? `You can't report a ${kind} of your own.` : "You can't report yourself.")
    await limit(c, 'report', 30, 36e5)
    const was = JSON.stringify(t.was)
    // Said again it is the same report with the new reason; one that was settled is open again.
    await c.run(sql`INSERT INTO reports (id, by_id, kind, about_id, reason, at, was) VALUES (${newId('rep')}, ${me}, ${kind}, ${t.id}, ${reason}, ${c.now}, ${was})
      ON CONFLICT (by_id, kind, about_id) DO UPDATE SET reason = excluded.reason, at = excluded.at, was = excluded.was, done_at = NULL, done_by = NULL, outcome = NULL`)
    return reportOf({ kind, about_id: t.id, reason, at: c.now, was })
  },
  reports: async (c) => (c.me ? (await c.all<Row>(sql`SELECT * FROM reports WHERE by_id = ${c.who} ORDER BY at DESC LIMIT 500`)).map(reportOf) : []),
  unreport: async (c, id) => {
    const me = need(c).id, [kind, ...rest] = text(id).split(':'), about = rest.join(':')
    // What was settled about it stays with staff, without a name.
    await c.batch([sql`DELETE FROM reports WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${about} AND done_at IS NULL`, sql`UPDATE reports SET by_id = NULL WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${about}`])
  },
} satisfies SocialPart

// ---- staff ----------------------------------------------------------------------------------------------------
/** To anybody else there is no such question. */
const staff = (c: Ctx): string => { if (!c.me?.staff) throw lost('That'); return c.me.id }
/** What staff can take out of sight, and whose it is. */
const HIDES = { lap: ['laps', 'author_id'], comment: ['comments', 'author_id'], club: ['clubs', 'made_by'], challenge: ['challenges', 'made_by'], analysis: ['analyses', 'author_id'], story: ['stories', 'by_id'] } as const
export type HiddenKind = keyof typeof HIDES
/** The data of a 'notice' in Activity: what of theirs staff took out of sight, or put back. */
export interface NoticeData { hid: HiddenKind; id: string; back?: true; reason?: string }
const THING: Record<HiddenKind, string> = { lap: 'A lap', comment: 'A comment', club: 'A club', challenge: 'A challenge', analysis: 'A comparison', story: 'A story' }
/** As its author reads it (domains/activity.ts). */
export const noticeOf = (d: NoticeData): string => (d.back ? `${THING[d.hid]} of yours can be seen by others again.` : `${THING[d.hid]} of yours was taken out of sight by the people who look after pacer${d.reason ? `: ${d.reason}` : ''}. Others do not see it any more.`)

async function hide(c: Ctx, kind: unknown, id: unknown, on: boolean, reason?: string): Promise<void> {
  if (typeof kind !== 'string' || !Object.hasOwn(HIDES, kind)) throw no('That cannot be hidden.')
  const k = kind as HiddenKind, [table, by] = HIDES[k], of = text(id), it = await c.one<{ by: string | null; hidden_at: number | null }>(sql`SELECT ${new Sql(`${by} AS "by", hidden_at FROM ${table}`, [])} WHERE id = ${of}`)
  if (!it) throw lost(THING[k])
  if (!!it.hidden_at === on) return
  // Put back now it would be in sight while its author is shut out, and hidden by nothing that a return of theirs takes away.
  if (!on && it.by && await c.one(sql`SELECT 1 FROM users WHERE id = ${it.by} AND banned_at IS NOT NULL`)) throw no('Their account is shut. Let them in again first.')
  const key = `notice:${k}:${of}`, data: NoticeData = { hid: k, id: of, ...(on ? reason ? { reason } : {} : { back: true }) }
  const lap = k === 'lap' ? await c.one<OwnRow>(sql`SELECT * FROM laps WHERE id = ${of} AND kept_by IS NULL`) : null
  await c.batch([sql`UPDATE ${new Sql(table, [])} SET hidden_at = ${on ? c.now : null} WHERE id = ${of}`, ...(lap ? told(c, atOf(lap)) : []),
    ...(k === 'comment' ? [recountComments(sql`id = (SELECT lap_id FROM comments WHERE id = ${of})`), ...(on ? [sql`DELETE FROM news WHERE key IN (SELECT 'comment:' || id FROM comments WHERE id = ${of} OR reply_to = ${of})`] : [])] : []),
    unsay(key), ...(it.by ? [say(c, { to: it.by, who: it.by, kind: 'notice', key, data: { ...data } })] : [])])
  const near = it.by ? (await c.all<{ by_id: string }>(sql`SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${it.by} LIMIT 190`)).map((r) => r.by_id) : []
  tell(c, near, { names: k === 'comment' ? ['comments'] : k === 'story' ? ['stories'] : [], ...(k === 'lap' && on ? { gone: { all: [of] } } : {}) })
  if (it.by) tell(c, [it.by], { names: ['activity', 'comments', 'stories'] })
}

/** Shut out: nowhere to be seen and signed out everywhere. What they made is hidden with the very moment of the ban, so that taking it back brings back that and
 *  nothing staff hid for itself; whom they followed and what they liked is gone for good. */
async function ban(c: Ctx, id: string, on: boolean): Promise<void> {
  // Two of staff at once shut it at one moment, the first's: with two, what was hidden at the other would never come back.
  const u = await c.one<{ staff: number; banned_at: number | null }>(sql`SELECT staff, banned_at FROM users WHERE id = ${id}`)
  if (!u) throw lost('That driver')
  if (u.staff) throw no('Staff cannot be shut out here.')
  if (!!u.banned_at === on) return
  const was = u.banned_at ?? 0, made = Object.entries(HIDES).filter(([k]) => k !== 'club' && k !== 'challenge').map(([, [table, by]]) => (on
    ? sql`UPDATE ${new Sql(table, [])} SET hidden_at = (SELECT banned_at FROM users WHERE id = ${id}) WHERE ${new Sql(by, [])} = ${id} AND hidden_at IS NULL`
    : sql`UPDATE ${new Sql(table, [])} SET hidden_at = NULL WHERE ${new Sql(by, [])} = ${id} AND hidden_at = ${was}`))
  const liked = on ? await c.all<{ what: string; of_id: string }>(sql`SELECT what, of_id FROM marks WHERE what IN ('lap-like', 'comment-like', 'analysis-like') AND by_id = ${id}`) : [], of = (what: string) => list(liked.filter((m) => m.what === what).map((m) => m.of_id))
  const on_ = await c.all<{ lap_id: string }>(sql`SELECT DISTINCT lap_id FROM comments WHERE author_id = ${id}`), laps = on ? await c.all<{ id: string }>(sql`SELECT id FROM laps WHERE author_id = ${id} AND visibility <> 'private' AND kept_by IS NULL ORDER BY created_at DESC LIMIT 1000`) : []
  const near = await c.all<{ by_id: string }>(sql`SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${id} LIMIT 200`)
  const boards = await firsts(c, id)
  await c.batch([sql`UPDATE users SET banned_at = ${on ? sql`COALESCE(banned_at, ${c.now})` : null} WHERE id = ${id}`, ...made, recountComments(sql`id IN ${list(on_.map((l) => l.lap_id))}`), recountAnalyses(sql`id IN (SELECT analysis_id FROM analysis_comments WHERE author_id = ${id})`), ...(on ? [
    sql`DELETE FROM sessions WHERE user_id = ${id}`, sql`DELETE FROM news WHERE who_id = ${id} AND user_id <> ${id}`, sql`DELETE FROM ties WHERE kind IN ('follow', 'rival') AND by_id = ${id}`, sql`DELETE FROM reactions WHERE by_id = ${id}`,
    sql`DELETE FROM marks WHERE by_id = ${id} AND what IN ('lap-like', 'comment-like', 'analysis-like')`,
    ...([['laps', 'lap-like'], ['comments', 'comment-like'], ['analyses', 'analysis-like']] as const).map(([table, what]) => sql`UPDATE ${new Sql(table, [])} SET likes = (SELECT COUNT(*) FROM marks WHERE what = ${what} AND of_id = ${new Sql(table, [])}.id) WHERE id IN ${of(what)}`)] : []),
    ...boards.flatMap((b) => told(c, b))])
  if (on) { c.later(c.env.LIVE.get(c.env.LIVE.idFromName(id)).end()); tell(c, near.map((n) => n.by_id), { names: ['activity', 'stories', 'messages', 'analyses', 'reviews', 'sets'], gone: { all: laps.map((l) => l.id) } }) }
}

/** What was reported as it is by now, by `<kind>:<id>`; what is not in it is deleted. One question a kind. */
async function asNow(c: Ctx, rows: readonly Pick<Row, 'kind' | 'about_id'>[]): Promise<Map<string, AsNow>> {
  const of = (kind: Row['kind']) => list(rows.filter((r) => r.kind === kind).map((r) => r.about_id)), out = new Map<string, AsNow>(), some = (kind: Row['kind']) => rows.some((r) => r.kind === kind)
  type Now = Partial<UserRow> & { id: string; what: string | null; label: string | null; hidden_at: number | null; closed: number; banned_at: number | null }
  const ask = async (kind: Row['kind'], q: Sql) => { if (some(kind)) for (const r of await c.all<Now>(q)) out.set(`${kind}:${r.id}`, { ...(r.hidden_at ? { hidden: true } : {}), ...(r.banned_at ? { shut: true } : {}), ...(r.closed ? { closed: true } : { ...(r.what ? { text: r.what } : {}), ...(r.label ? { name: r.label } : {}) }), ...(kind === 'driver' ? { who: userOf(r as unknown as UserRow) } : {}) }) }
  await Promise.all([
    ask('lap', sql`SELECT l.id, l.caption AS what, NULL AS label, l.hidden_at, l.visibility = 'private' AS closed, u.banned_at FROM laps l JOIN users u ON u.id = l.author_id WHERE l.id IN ${of('lap')} AND l.gone_at IS NULL`),
    ask('comment', sql`SELECT k.id, k.text AS what, NULL AS label, k.hidden_at, l.visibility = 'private' AS closed, u.banned_at FROM comments k JOIN laps l ON l.id = k.lap_id JOIN users u ON u.id = k.author_id WHERE k.id IN ${of('comment')} AND k.gone_at IS NULL AND l.gone_at IS NULL`),
    ask('club', sql`SELECT g.id, g.about AS what, g.name AS label, g.hidden_at, 0 AS closed, u.banned_at FROM clubs g LEFT JOIN users u ON u.id = g.made_by WHERE g.id IN ${of('club')}`),
    ask('challenge', sql`SELECT g.id, NULL AS what, g.title AS label, g.hidden_at, 0 AS closed, u.banned_at FROM challenges g LEFT JOIN users u ON u.id = g.made_by WHERE g.id IN ${of('challenge')}`),
    ask('driver', sql`SELECT ${new Sql(USER, [])}, bio AS what, NULL AS label, NULL AS hidden_at, 0 AS closed, banned_at FROM users WHERE id IN ${of('driver')}`),
  ])
  return out
}

const OUTCOMES = ['nothing', 'hide', 'ban'] as const satisfies readonly Outcome[]
export const staffTable: Table = {
  health: async (c: Ctx) => { staff(c); return health(c) },
  /** Open ones, or with `done` the settled; the latest first, each thing once with how many said so. */
  reports: async (c: Ctx, cursor?: unknown, done?: unknown): Promise<StaffPage> => {
    staff(c)
    const at = cursorIn(cursor as string | null, 2), size = 30, by = done === true ? new Sql('r.done_at', []) : new Sql('r.at', [])
    const rows = await c.all<Row & { n: number; last: number; reasons: string; by_handle: string | null; done_handle: string | null }>(sql`SELECT r.*, MAX(${by}) AS last, COUNT(*) AS n, json_group_array(DISTINCT r.reason) AS reasons, u.handle AS by_handle, d.handle AS done_handle FROM reports r LEFT JOIN users u ON u.id = r.by_id LEFT JOIN users d ON d.id = r.done_by
      WHERE ${done === true ? sql`r.done_at IS NOT NULL` : sql`r.done_at IS NULL`} GROUP BY r.kind, r.about_id ${at ? sql`HAVING MAX(${by}) < ${at[0]} OR (MAX(${by}) = ${at[0]} AND r.about_id < ${at[1]})` : sql``} ORDER BY last DESC, r.about_id DESC LIMIT ${size + 1}`)
    const on = rows.slice(0, size), end = on.at(-1), now = await asNow(c, on)
    return { items: on.map((r) => ({ ...reportOf(r), key: r.id, aboutId: r.about_id, times: r.n, reasons: JSON.parse(r.reasons) as string[], now: now.get(`${r.kind}:${r.about_id}`) ?? { gone: true }, ...(r.by_handle ? { by: r.by_handle } : {}),
      ...(r.done_at ? { doneAt: r.done_at, outcome: r.outcome as Outcome, ...(r.done_handle ? { doneBy: r.done_handle } : {}) } : {}) })), next: rows.length > size && end ? cursorOf(end.last, end.about_id) : null }
  },
  /** Settles every open report about the same thing: nothing is wrong with it, it is hidden, or whoever made it is shut out. `key`: a report's, as `reports` has it. */
  decide: async (c: Ctx, key: unknown, outcome: unknown) => {
    const me = staff(c), what = OUTCOMES.find((o) => o === outcome)
    if (!what) throw no('Pick what is to be done.')
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`)
    if (!r) throw lost('That report')
    if (r.done_at) throw no('That report was settled already.')
    if (what === 'hide') { if (r.kind === 'driver') throw no('A driver cannot be hidden: shut the account, or leave it.'); await hide(c, r.kind, r.about_id, true, r.reason).catch(gone) }
    if (what === 'ban') { const who = (JSON.parse(r.was) as { who?: User }).who; if (!who) throw no('Nobody is known to have made it.'); await ban(c, who.id, true).catch(gone) }
    await c.run(sql`UPDATE reports SET done_at = ${c.now}, done_by = ${me}, outcome = ${what} WHERE kind = ${r.kind} AND about_id = ${r.about_id} AND done_at IS NULL`)
  },
  /** Takes a decision back, and what it did: the reports it settled are open again. Whom somebody shut out followed and what they liked stays gone. */
  undo: async (c: Ctx, key: unknown) => {
    staff(c)
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`)
    if (!r) throw lost('That report')
    if (!r.done_at) throw no('Nothing was decided about that yet.')
    if (r.outcome === 'hide') await hide(c, r.kind, r.about_id, false).catch(gone)
    if (r.outcome === 'ban') { const who = (JSON.parse(r.was) as Was).who; if (who) await ban(c, who.id, false).catch(gone) }
    await c.run(sql`UPDATE reports SET done_at = NULL, done_by = NULL, outcome = NULL WHERE kind = ${r.kind} AND about_id = ${r.about_id} AND done_at = ${r.done_at}`)
  },
  hide: async (c: Ctx, kind: unknown, id: unknown, on: unknown = true, reason?: unknown) => { staff(c); await hide(c, kind, id, on !== false, reason === undefined || reason === null ? undefined : plainText(text(reason)).slice(0, 200)) },
  /** By handle, which a person shut out still has. */
  ban: async (c: Ctx, handle: unknown, on: unknown = true) => {
    staff(c)
    const u = await c.one<{ id: string }>(sql`SELECT id FROM users WHERE handle = ${text(handle).toLowerCase()}`)
    if (!u) throw lost('That driver')
    await ban(c, u.id, on !== false)
  },
}
/** Deleted meanwhile: then it is settled all the same. */
const gone = (e: unknown): void => { if ((e as { code?: string }).code !== 'not-found') throw e }
