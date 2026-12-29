// Reports, and what staff do about them. A report is kept as the thing was then: it outlives what it is about. That somebody reported is told to staff alone.
import { recountAnalyses } from '../study/counted'
import { NOTE_LONG, NOTE_MAX, REPORT_REASONS, SocialError, type LapPost, type Report, type User } from '../../../../web/src/social/contracts'
import { plainText } from '../../../../web/src/social/outside'
import { type Ctx, cursorIn, cursorOf, lost, need, newId, no } from '../../ctx'
import { lapsBy, peopleOf, USER, userOf, type UserRow } from '../../dress'
import { limit } from '../../limit'
import { health } from '../../health'
import { tell } from '../../live'
import { mailer } from '../../mail'
import { keyed } from '../../session'
import { say, unsay } from '../../news'
import { ANALYSES, seesAnalysis, unblocked } from '../../see'
import { isMoved, list, only, sql, Sql } from '../../sql'
import type { AsNow, Became, Did, LogPage, Objection, Outcome, StaffPage, StaffReport } from '../../staff'
import type { SocialPart, Table } from '../table'
import { atOf, type OwnRow } from '../laps/own'
import { firsts, told } from '../laps/told'
import { saidUnder } from '../study/analyses'
import { lines, spokenIn } from '../study/spoken'
import { reviewAt, wordsOf } from '../study/reviews'
import { saidInDay } from '../talk/days'
import { saidInDuel } from '../talk/duels'
import { messageAt, stays as inThread } from '../talk/messages'
import { storyAt } from '../talk/stories'
import { saidAt } from '../groups/posts'
import { beside } from './before'
import { commentAt, recountComments, text } from './comments'
import { someone } from './ties'

/** So long what was settled is not opened again by who reported it, unless it is another thing by now. */
const AGAIN = 30 * 864e5
/** Of so many of one's reports, the latest, it is looked up what they are about by now. */
const SHOWN = 100
type Was = Pick<Report, 'who' | 'about' | 'lap' | 'text'>
interface Row { id: string; by_id: string | null; kind: Report['kind']; about_id: string; reason: Report['reason']; at: number; was: string; done_at: number | null; done_by: string | null; told_at: number | null; outcome: string | null; words: string | null; mail: string | null; name: string | null; ref: string | null; why: string | null }
const reportOf = (r: Pick<Row, 'kind' | 'about_id' | 'reason' | 'at' | 'was'>): Report => ({ id: `${r.kind}:${r.about_id}`, kind: r.kind, reason: r.reason, at: r.at, ...JSON.parse(r.was) as Was })
const GROUPS = { club: { table: 'clubs', name: 'name', about: 'about' }, challenge: { table: 'challenges', name: 'title', about: 'NULL' } } as const

/** The thing as it is now, if the reader may see it, and whose it is. */
export async function thing(c: Ctx, kind: unknown, id: string): Promise<{ id: string; by: string | null; was: Was }> {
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
  // Of a conversation staff are shown this one message, by somebody who is in it, and nothing else of it.
  if (kind === 'message' || kind === 'story' || kind === 'analysis') {
    const x = kind === 'message' ? await messageAt(c, id) : kind === 'story' ? await storyAt(c, id) : await c.one<{ id: string; by: string; title: string; words: string; talk: string | null }>(sql`SELECT x.id, x.author_id AS "by", x.title, x.text AS words, x.talk FROM ${ANALYSES} WHERE x.id = ${id} AND ${seesAnalysis(c)}`)
    if (!x) throw lost('That comparison')
    const who = (await peopleOf(c, [x.by])).get(x.by), words = lines(...('title' in x ? [x.title, x.words, ...spokenIn(x.talk)] : [x.text]), ...('spoken' in x ? x.spoken as string[] : []), 'with' in x && x.with ? `(with a ${x.with})` : '')
    return { id, by: x.by, was: { ...(who ? { who } : {}), ...(words ? { text: words } : {}) } }
  }
  if (kind === 'analysis-comment' || kind === 'duel-word' || kind === 'day-word' || kind === 'review') {
    const x = await { 'analysis-comment': saidUnder, 'duel-word': saidInDuel, 'day-word': saidInDay, review: reviewAt }[kind](c, id)
    if (!x) throw lost(kind === 'review' ? 'That review' : 'That comment')
    const who = (await peopleOf(c, [x.by])).get(x.by), words = x.text
    return { id, by: x.by, was: { ...(who ? { who } : {}), ...(words ? { text: words } : {}) } }
  }
  if (kind === 'club-post' || kind === 'club-answer') {
    const x = await saidAt(c, kind, id)
    if (!x) throw lost()
    const who = (await peopleOf(c, [x.by])).get(x.by), words = lines(x.text, x.with ? `(with a ${x.with})` : '')
    return { id, by: x.by, was: { ...(who ? { who } : {}), ...(words ? { text: words } : {}) } }
  }
  if (kind !== 'club' && kind !== 'challenge') throw no('That cannot be reported.')
  const t = GROUPS[kind], g = await c.one<{ name: string; about: string | null; made_by: string | null }>(sql`SELECT ${new Sql(`${t.name} AS name, ${t.about} AS about, made_by FROM ${t.table}`, [])} WHERE id = ${id} AND hidden_at IS NULL AND (made_by IS NULL OR ${unblocked(c, new Sql('made_by', []))})`)
  if (!g) throw lost(`That ${kind}`)
  const u = g.made_by && await c.one<UserRow>(sql`SELECT ${new Sql(USER, [])} FROM users WHERE id = ${g.made_by} AND banned_at IS NULL`)
  return { id, by: g.made_by, was: { ...(u ? { who: userOf(u) } : {}), about: { id, name: g.name }, ...(g.about ? { text: g.about } : {}) } }
}

/** The same of what was reported once: a driver is kept by their id there, and looked up by their name. */
const stored = async (c: Ctx, r: Pick<Row, 'kind' | 'about_id'>): Promise<{ was: Was }> => thing(c, r.kind, r.kind === 'driver' ? (await c.one<{ handle: string }>(sql`SELECT handle FROM users WHERE id = ${r.about_id}`))?.handle ?? '' : r.about_id)
/** Changed since it was settled, also in what a report does not say: its notes, its film. `reports`: the row. */
const changed = (kind: Report['kind']): Sql => new Sql(kind === 'lap' ? 'EXISTS (SELECT 1 FROM laps WHERE id = about_id AND (edited_at > done_at OR media_at > done_at))' : kind === 'comment' || kind === 'analysis' ? `EXISTS (SELECT 1 FROM ${kind === 'comment' ? 'comments' : 'analyses'} WHERE id = about_id AND edited_at > done_at)` : kind === 'club-post' ? 'EXISTS (SELECT 1 FROM club_posts WHERE id = about_id AND changed_at > done_at)' : kind === 'review' ? 'EXISTS (SELECT 1 FROM reviews WHERE id = about_id AND changed_at > done_at)' : '0', [])
export const social = {
  report: async (c, kind, id, reason, said) => {
    const me = need(c).id
    if (!REPORT_REASONS.includes(reason)) throw no('Pick a reason from the list.')
    const note = said === undefined || said === null ? null : plainText(text(said, NOTE_LONG)) || null
    if (note && note.length > NOTE_MAX) throw no(NOTE_LONG)
    const t = await thing(c, kind, text(id))
    if (t.by === me) throw no(kind === 'club' || kind === 'challenge' ? `You can't report a ${kind} of your own.` : "You can't report yourself.")
    await limit(c, 'report', 30, 36e5)
    const was = JSON.stringify(t.was)
    // Settled, and it is as it was: pressed again and again it would be before staff for good (SRV-102). With why that is wrong it can be told once more (notices.ts).
    if (await c.one(sql`SELECT 1 FROM reports WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${t.id} AND done_at > ${c.now - AGAIN} AND was = ${was} AND unseen IS NULL AND NOT ${changed(kind)}`)) throw no(kind === 'driver' || kind === 'club' ? 'A person looked at that already. If there is something new, report that itself, or tell us at “Report a problem”.' : 'A person looked at that already, and it is as it was. If you think they were wrong, tell us why at “Report a problem”.')
    // Said again it is the same report with the new reason, and has waited as long as before; one that was settled is open again.
    // Why is a word to the reason, and goes with it; to a letter of theirs (`ref`: notices.ts) it is put, and never in its place. Of a letter that was taken back the number goes: with it a word would pass for one, and stand first.
    const letter = await c.one(sql`SELECT 1 FROM reports WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${t.id} AND ref IS NOT NULL AND words IS NOT NULL`)
    await c.run(sql`INSERT INTO reports (id, by_id, kind, about_id, reason, at, was, words) VALUES (${newId('rep')}, ${me}, ${kind}, ${t.id}, ${reason}, ${c.now}, ${was}, ${note})
      ON CONFLICT (by_id, kind, about_id) DO UPDATE SET reason = excluded.reason, at = excluded.at, since = CASE WHEN done_at IS NULL THEN COALESCE(since, at) END, was = excluded.was, done_at = NULL, done_by = NULL, outcome = NULL, why = NULL, told_at = NULL, undone_at = NULL, unseen = NULL,
        words = CASE WHEN ref IS NULL OR words IS NULL THEN excluded.words WHEN excluded.words IS NULL OR instr(words, excluded.words) OR length(words) > 4000 THEN words ELSE words || char(10) || excluded.words END, ref = CASE WHEN words IS NOT NULL THEN ref END`)
    return { ...reportOf({ kind, about_id: t.id, reason, at: c.now, was }), ...(note && !letter ? { note } : {}) }
  },
  // Of what was taken away, closed, or shut to the reader since, that they reported it and no more: else to report something would be a way to keep it (SRV-102).
  reports: async (c) => {
    const all = c.me ? await c.all<Row>(sql`SELECT * FROM reports WHERE by_id = ${c.who} AND undone_at IS NULL ORDER BY at DESC LIMIT 500`) : [], now = await Promise.all(all.slice(0, SHOWN).map((r) => (r.kind === 'notice' ? JSON.parse(r.was) as Was : stored(c, r).then((t) => t.was, () => null))))
    return all.map((r, i) => ({ ...reportOf({ ...r, was: JSON.stringify(now[i] ?? {}) }), ...(r.words && !r.ref ? { note: r.words } : {}) }))
  },
  unreport: async (c, id) => {
    const me = need(c).id, [kind, ...rest] = text(id).split(':'), about = rest.join(':')
    // What was settled about it stays with staff, without what they wrote; that it was them stays too, or taken back it could be reported anew, again and again.
    await c.batch([sql`DELETE FROM reports WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${about} AND done_at IS NULL`, sql`UPDATE reports SET undone_at = ${c.now}, words = NULL, name = NULL, mail = NULL, was = CASE WHEN kind = 'notice' THEN '{}' ELSE was END WHERE by_id = ${me} AND kind = ${kind} AND about_id = ${about}`])
  },
} satisfies SocialPart

// ---- staff ----------------------------------------------------------------------------------------------------
/** To anybody else there is no such question. */
const staff = (c: Ctx): string => { if (!c.me?.staff) throw lost('That'); return c.me.id }
/** What staff can take out of sight, and whose it is. */
const HIDES = { lap: ['laps', 'author_id'], comment: ['comments', 'author_id'], club: ['clubs', 'made_by'], challenge: ['challenges', 'made_by'], analysis: ['analyses', 'author_id'], story: ['stories', 'by_id'], message: ['messages', 'by_id'],
  'analysis-comment': ['analysis_comments', 'author_id'], 'duel-word': ['duel_words', 'by_id'], 'day-word': ['day_words', 'by_id'], review: ['reviews', 'by_id'], 'club-post': ['club_posts', 'by_id'], 'club-answer': ['club_answers', 'user_id'] } as const
/** Those that are out of sight with their author by themselves, wherever they are read. */
const BY_ITSELF: readonly string[] = ['message', 'analysis-comment', 'duel-word', 'day-word', 'review']
export type HiddenKind = keyof typeof HIDES
/** The data of a 'notice' in Activity: what of theirs staff took out of sight, or put back; or what became of something they reported. */
export type NoticeData = Hid | { told: Report['kind']; id: string; why: string } | { report: Became; of: Report['kind']; why?: string }
interface Hid { hid: HiddenKind; id: string; back?: true; reason?: string; /** Of staff, in their words. */ why?: string }
const THING: Record<HiddenKind, string> = { lap: 'A lap', comment: 'A comment', club: 'A club', challenge: 'A challenge', analysis: 'A comparison', story: 'A story', message: 'A message', 'analysis-comment': 'A comment', 'duel-word': 'A comment in a duel', 'day-word': 'A comment in a day', review: 'A review', 'club-post': 'A piece of club news', 'club-answer': 'An answer' }
/** What a reader calls it, where that is not its kind. */
const CALLED: Partial<Record<Report['kind'], string>> = { analysis: 'comparison', notice: 'problem', 'analysis-comment': 'comment', 'duel-word': 'comment', 'day-word': 'comment', 'club-post': 'club news', 'club-answer': 'answer' }
const BECAME: Record<Became, string> = { nothing: 'it stays, for it is within the rules', hide: 'it was taken out of sight', ban: 'the account was shut', done: 'we did something about it', gone: 'it is not there any more' }
/** As its author, or who reported it, reads it (domains/activity.ts). */
export const noticeOf = (d: NoticeData): string => ('told' in d ? `The people who look after pacer write to you about ${d.told === 'driver' ? 'your page' : `your ${CALLED[d.told] ?? d.told}`}: “${d.why}” It can be seen as before.` : 'report' in d ? `We looked at the ${CALLED[d.of] ?? d.of} you reported: ${BECAME[d.report]}. ${d.why ? `They wrote: “${d.why}” ` : ''}If you think that is wrong, tell us at “Report a problem”.` : d.back ? `${THING[d.hid]} of yours can be seen by others again.` : `${THING[d.hid]} of yours was taken out of sight by the people who look after pacer${d.reason ? `: ${d.reason}` : ''}. ${d.why ? `They wrote: “${d.why}” ` : ''}Others do not see it any more. If you think that is wrong, tell us at “Report a problem”.`)

/** `also`: goes with it, all or nothing. Whether anything was to be done: if not, `also` was not either. */
async function hide(c: Ctx, kind: unknown, id: unknown, on: boolean, reason?: string, also: (who: string | null) => Sql[] = () => [], why?: string): Promise<boolean> {
  if (typeof kind !== 'string' || !Object.hasOwn(HIDES, kind)) throw no('That cannot be hidden.')
  const k = kind as HiddenKind, [table, by] = HIDES[k], of = text(id), it = await c.one<{ by: string | null; hidden_at: number | null }>(sql`SELECT ${new Sql(`${by} AS "by", hidden_at FROM ${table}`, [])} WHERE id = ${of}`)
  if (!it) throw lost(THING[k])
  // Out of sight only because its author is shut out: from now on for itself too, so that it stays so when they are let in again.
  const shut = on && it.by && it.hidden_at ? (await c.one<{ at: number | null }>(sql`SELECT banned_at AS at FROM users WHERE id = ${it.by}`))?.at : null
  if (!!it.hidden_at === on && !(shut && shut === it.hidden_at)) return false
  const when = on ? c.now === shut ? c.now + 1 : c.now : null
  // Put back now it would be in sight while its author is shut out, and hidden by nothing that a return of theirs takes away.
  if (!on && it.by && await c.one(sql`SELECT 1 FROM users WHERE id = ${it.by} AND banned_at IS NOT NULL`)) throw no('Their account is shut. Let them in again first.')
  const key = `notice:${k}:${of}`, data: Hid = { hid: k, id: of, ...(on ? { ...(reason ? { reason } : {}), ...(why ? { why } : {}) } : { back: true }) }
  const lap = k === 'lap' ? await c.one<OwnRow>(sql`SELECT * FROM laps WHERE id = ${of} AND kept_by IS NULL`) : null
  await c.batch([sql`UPDATE ${new Sql(table, [])} SET hidden_at = ${when} WHERE id = ${of}`, ...(lap ? told(c, atOf(lap)) : []),
    ...(k === 'comment' ? [recountComments(sql`id = (SELECT lap_id FROM comments WHERE id = ${of})`), ...(on ? [sql`DELETE FROM news WHERE key IN (SELECT 'comment:' || id FROM comments WHERE id = ${of} OR reply_to = ${of})`] : [])] : []),
    unsay(key), ...(it.by ? [say(c, { to: it.by, who: it.by, kind: 'notice', key, data: { ...data } })] : []), ...also(it.by)])
  if (k === 'analysis-comment') await c.run(recountAnalyses(sql`id = (SELECT analysis_id FROM analysis_comments WHERE id = ${of})`))
  if (BY_ITSELF.includes(k) && k !== 'message') { tell(c, await around(c, k, of), { names: ['activity', { 'analysis-comment': 'analysis-talk', 'duel-word': 'duel-talk', 'day-word': 'days', review: 'reviews' }[k as 'review']] }); return true }
  if (k === 'message') { tell(c, (await c.all<{ user_id: string }>(sql`SELECT user_id FROM thread_people p WHERE thread_id = (SELECT thread_id FROM messages WHERE id = ${of}) AND ${inThread}`)).map((p) => p.user_id), { names: ['messages', 'threads', 'activity'] }); return true }
  const near = it.by ? (await c.all<{ by_id: string }>(sql`SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${it.by} LIMIT 190`)).map((r) => r.by_id) : []
  tell(c, near, { names: k === 'comment' ? ['comments'] : k === 'story' ? ['stories'] : [], ...(k === 'lap' && on && lap?.visibility !== 'private' ? { gone: { all: [of] } } : {}) })
  if (it.by) tell(c, [it.by], { names: ['activity', 'comments', 'stories'] })
  return true
}

/** Whoever has it open, that it is told to: its author, and those it was said to. */
const around = async (c: Ctx, k: HiddenKind, id: string): Promise<string[]> => (await c.all<{ id: string }>(k === 'analysis-comment' ? sql`SELECT w.author_id AS id FROM analysis_comments w WHERE w.id = ${id} UNION SELECT x.author_id FROM analysis_comments w JOIN analyses x ON x.id = w.analysis_id WHERE w.id = ${id}`
  : k === 'duel-word' ? sql`SELECT d.from_id AS id FROM duel_words w JOIN duels d ON d.id = w.duel_id WHERE w.id = ${id} UNION SELECT d.to_id FROM duel_words w JOIN duels d ON d.id = w.duel_id WHERE w.id = ${id}`
  : k === 'day-word' ? sql`SELECT p.user_id AS id FROM day_words w JOIN day_people p ON p.day_id = w.day_id WHERE w.id = ${id} LIMIT 190` : sql`SELECT v.by_id AS id FROM reviews v WHERE v.id = ${id} UNION SELECT k.by_id FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE v.id = ${id}`)).map((r) => r.id)

/** Shut out: nowhere to be seen and signed out everywhere. What they made is hidden with the very moment of the ban, so that taking it back brings back that and
 *  nothing staff hid for itself; whom they followed and what they liked is gone for good. */
async function ban(c: Ctx, id: string, on: boolean, also: (who: string | null) => Sql[] = () => [], why?: string): Promise<boolean> {
  // Two of staff at once shut it at one moment, the first's: with two, what was hidden at the other would never come back.
  // Read, and then held to in the batch itself: they may be closing it, or having it back, at this very moment (SRV-102). Then it is looked at once more.
  for (let n = 0; ; n++) try { return await banned(c, id, on, also, why) } catch (e) { if (n > 2 || !isMoved(e)) throw e }
}
async function banned(c: Ctx, id: string, on: boolean, also: (who: string | null) => Sql[], why?: string): Promise<boolean> {
  const u = await c.one<{ staff: number; banned_at: number | null; leaves_at: number | null; staff_shut: number }>(sql`SELECT staff, banned_at, leaves_at, staff_shut FROM users WHERE id = ${id}`)
  if (!u) throw lost('That driver')
  if (u.staff) throw no('Staff cannot be shut out here.')
  // Closed by its own person: out of sight already. Staff's word shuts the way back, or opens that again, and no more (SRV-102).
  if (u.leaves_at !== null) {
    if (!!u.staff_shut === on) return false
    await c.batch([only(sql`EXISTS (SELECT 1 FROM users WHERE id = ${id} AND leaves_at IS NOT NULL)`), sql`UPDATE users SET staff_shut = ${on ? 1 : 0} WHERE id = ${id}`, ...(on ? [sql`DELETE FROM sessions WHERE user_id = ${id}`] : [settled(c, id)]), ...also(id)])
    if (on) c.later(tellShut(c, id, why))
    return true
  }
  if (!!u.banned_at === on) return false
  await outOfSight(c, id, on, [only(sql`EXISTS (SELECT 1 FROM users WHERE id = ${id} AND leaves_at IS NULL)`)], [...(on ? [] : [settled(c, id)]), ...also(id)])
  if (on) c.later(tellShut(c, id, why))
  return true
}
const settled = (c: Ctx, id: string): Sql => sql`UPDATE objections SET done_at = ${c.now}, done_by = ${c.who}, back = 1 WHERE user_id = ${id} AND done_at IS NULL`
/** All of somebody out of everybody's sight, or back into it, in one go. `first`: before anything is taken away; `last`: once it is done. */
export async function outOfSight(c: Ctx, id: string, on: boolean, first: Sql[] = [], last: Sql[] = []): Promise<void> {
  const was = (await c.one<{ at: number | null }>(sql`SELECT banned_at AS at FROM users WHERE id = ${id}`))?.at ?? 0, made = Object.entries(HIDES).filter(([k]) => k !== 'club' && k !== 'challenge' && !BY_ITSELF.includes(k)).map(([, [table, by]]) => (on
    ? sql`UPDATE ${new Sql(table, [])} SET hidden_at = (SELECT banned_at FROM users WHERE id = ${id}) WHERE ${new Sql(by, [])} = ${id} AND hidden_at IS NULL`
    : sql`UPDATE ${new Sql(table, [])} SET hidden_at = NULL WHERE ${new Sql(by, [])} = ${id} AND hidden_at = ${was}`))
  const liked = on ? await c.all<{ what: string; of_id: string }>(sql`SELECT what, of_id FROM marks WHERE what IN ('lap-like', 'comment-like', 'analysis-like') AND by_id = ${id}`) : [], of = (what: string) => list(liked.filter((m) => m.what === what).map((m) => m.of_id))
  const on_ = await c.all<{ lap_id: string }>(sql`SELECT DISTINCT lap_id FROM comments WHERE author_id = ${id}`), laps = on ? await c.all<{ id: string }>(sql`SELECT id FROM laps WHERE author_id = ${id} AND visibility <> 'private' AND kept_by IS NULL AND hidden_at IS NULL ORDER BY created_at DESC LIMIT 1000`) : []
  const near = await c.all<{ by_id: string }>(sql`SELECT by_id FROM ties WHERE kind = 'follow' AND to_id = ${id} LIMIT 200`)
  const boards = await firsts(c, id)
  await c.batch([...first, sql`UPDATE users SET banned_at = ${on ? sql`COALESCE(banned_at, ${c.now})` : null} WHERE id = ${id}`, ...made, recountComments(sql`id IN ${list(on_.map((l) => l.lap_id))}`), recountAnalyses(sql`id IN (SELECT analysis_id FROM analysis_comments WHERE author_id = ${id})`), ...(on ? [
    sql`DELETE FROM sessions WHERE user_id = ${id}`, sql`DELETE FROM news WHERE who_id = ${id} AND user_id <> ${id}`, sql`DELETE FROM ties WHERE kind IN ('follow', 'rival', 'bell', 'mine') AND by_id = ${id}`, sql`DELETE FROM reactions WHERE by_id = ${id}`,
    sql`DELETE FROM marks WHERE by_id = ${id} AND what IN ('lap-like', 'comment-like', 'analysis-like')`,
    ...([['laps', 'lap-like'], ['comments', 'comment-like'], ['analyses', 'analysis-like']] as const).map(([table, what]) => sql`UPDATE ${new Sql(table, [])} SET likes = (SELECT COUNT(*) FROM marks WHERE what = ${what} AND of_id = ${new Sql(table, [])}.id) WHERE id IN ${of(what)}`)] : []),
    ...boards.flatMap((b) => told(c, b)), ...last])
  if (on) { c.later(c.env.LIVE.get(c.env.LIVE.idFromName(id)).end()); tell(c, near.map((n) => n.by_id), { names: ['activity', 'stories', 'messages', 'analyses', 'reviews', 'sets'], gone: { all: laps.map((l) => l.id) } }) }
}
/** What was done, why, and what can be done against it: they are signed out and see it nowhere else. */
async function tellShut(c: Ctx, id: string, why?: string): Promise<void> {
  const u = await c.one<{ email: string | null; handle: string }>(sql`SELECT email, handle FROM users WHERE id = ${id} AND banned_at IS NOT NULL`)
  if (u?.email) await mailer(c).send({ to: u.email, subject: 'Your Pacer account was shut', text: `The people who look after Pacer shut the account @${u.handle}. A person decided this, no program.\n\nWhy: ${why || 'it broke the terms'}.\n\nNobody sees what you shared any more. Sign in at Pacer with this address and you can still save all that is yours, delete the account, or object: write there why this is wrong, and a person looks at it again.` })
}

/** Shut, and that was taken back: they had a mail that said so within the minute, and heard nothing more (SRV-98). Not after an objection: that has an answer of its own. */
async function tellOpen(c: Ctx, id: string): Promise<void> {
  const u = await c.one<{ email: string | null; handle: string }>(sql`SELECT email, handle FROM users WHERE id = ${id} AND banned_at IS NULL`)
  if (u?.email) await mailer(c).send({ to: u.email, subject: 'Your Pacer account is open again', text: `The people who look after Pacer shut the account @${u.handle}, and have taken that back. We are sorry for the trouble.\n\nWhat you shared can be seen as before: sign in again. What you had liked and whom you followed did not come back with it.` })
}
/** What was reported as it is by now, by `<kind>:<id>`; what is not in it is deleted. One question a kind. */
async function asNow(c: Ctx, rows: readonly Pick<Row, 'kind' | 'about_id'>[]): Promise<Map<string, AsNow>> {
  const of = (kind: Row['kind']) => list(rows.filter((r) => r.kind === kind).map((r) => r.about_id)), out = new Map<string, AsNow>(), some = (kind: Row['kind']) => rows.some((r) => r.kind === kind)
  type Now = Partial<UserRow> & { id: string; what: string | null; label: string | null; hidden_at: number | null; closed: number; banned_at: number | null }
  /** `read`: what it says, out of `what`, by the same words as `thing` has: what nobody changed does not look changed. */
  const ask = async (kind: Row['kind'], q: Sql, read = (what: string): string => what) => { if (some(kind)) for (const r of await c.all<Now>(q)) out.set(`${kind}:${r.id}`, { ...(r.hidden_at ? { hidden: true } : {}), ...(r.banned_at ? { shut: true } : {}), ...(r.closed ? { closed: true } : { ...(r.what && read(r.what) ? { text: read(r.what) } : {}), ...(r.label ? { name: r.label } : {}) }), ...(kind === 'driver' ? { who: userOf(r as unknown as UserRow) } : {}) }) }
  await Promise.all([
    ask('lap', sql`SELECT l.id, l.caption AS what, NULL AS label, l.hidden_at, l.visibility = 'private' AS closed, u.banned_at FROM laps l JOIN users u ON u.id = l.author_id WHERE l.id IN ${of('lap')} AND l.gone_at IS NULL`),
    ask('comment', sql`SELECT k.id, k.text AS what, NULL AS label, k.hidden_at, l.visibility = 'private' AS closed, u.banned_at FROM comments k JOIN laps l ON l.id = k.lap_id JOIN users u ON u.id = k.author_id WHERE k.id IN ${of('comment')} AND k.gone_at IS NULL AND l.gone_at IS NULL`),
    ask('club', sql`SELECT g.id, g.about AS what, g.name AS label, g.hidden_at, 0 AS closed, u.banned_at FROM clubs g LEFT JOIN users u ON u.id = g.made_by WHERE g.id IN ${of('club')}`),
    ask('challenge', sql`SELECT g.id, NULL AS what, g.title AS label, g.hidden_at, 0 AS closed, u.banned_at FROM challenges g LEFT JOIN users u ON u.id = g.made_by WHERE g.id IN ${of('challenge')}`),
    ask('message', sql`SELECT m.id, json_array(m.text, m.talk, m.attach ->> '$.kind') AS what, NULL AS label, m.hidden_at, 0 AS closed, u.banned_at FROM messages m JOIN users u ON u.id = m.by_id WHERE m.id IN ${of('message')} AND m.gone_at IS NULL`, (w) => { const [said, talk, kind] = JSON.parse(w) as (string | null)[]; return lines(said, ...spokenIn(talk), kind ? `(with a ${kind})` : '') }),
    ask('story', sql`SELECT s.id, COALESCE(json_extract(s.body, '$.words'), json_extract(s.body, '$.poll.ask')) AS what, NULL AS label, s.hidden_at, 0 AS closed, u.banned_at FROM stories s JOIN users u ON u.id = s.by_id WHERE s.id IN ${of('story')}`),
    ask('analysis', sql`SELECT x.id, json_array(x.title, x.text, x.talk) AS what, NULL AS label, x.hidden_at, 'private' IN (x.visibility, a.visibility, b.visibility) AS closed, u.banned_at FROM ${ANALYSES} JOIN users u ON u.id = x.author_id WHERE x.id IN ${of('analysis')}`, (w) => { const [title, said, talk] = JSON.parse(w) as (string | null)[]; return lines(title, said, ...spokenIn(talk)) }),
    ask('analysis-comment', sql`SELECT w.id, w.text AS what, NULL AS label, w.hidden_at, 'private' IN (x.visibility, a.visibility, b.visibility) AS closed, u.banned_at FROM ${ANALYSES} JOIN analysis_comments w ON w.analysis_id = x.id JOIN users u ON u.id = w.author_id WHERE w.id IN ${of('analysis-comment')}`),
    ...([['duel-word', 'duel_words', 'by_id'], ['day-word', 'day_words', 'by_id']] as const).map(([k, table, by]) => ask(k, sql`SELECT w.id, w.text AS what, NULL AS label, w.hidden_at, 0 AS closed, u.banned_at FROM ${new Sql(`${table} w JOIN users u ON u.id = w.${by}`, [])} WHERE w.id IN ${of(k)}`)),
    ask('club-post', sql`SELECT p.id, json_array(p.text, p.attach ->> '$.kind') AS what, NULL AS label, p.hidden_at, 0 AS closed, u.banned_at FROM club_posts p JOIN users u ON u.id = p.by_id WHERE p.id IN ${of('club-post')}`, (w) => { const [said, kind] = JSON.parse(w) as (string | null)[]; return lines(said, kind ? `(with a ${kind})` : '') }),
    ask('club-answer', sql`SELECT a.id, a.text AS what, NULL AS label, a.hidden_at, 0 AS closed, u.banned_at FROM club_answers a JOIN users u ON u.id = a.user_id WHERE a.id IN ${of('club-answer')}`),
    ask('review', sql`SELECT v.id, json_object('summary', v.summary, 'notes', v.notes, 'spoken', v.spoken) AS what, NULL AS label, v.hidden_at, l.visibility = 'private' AS closed, u.banned_at FROM reviews v JOIN users u ON u.id = v.by_id JOIN review_asks k ON k.id = v.ask_id JOIN laps l ON l.id = k.lap_id WHERE v.id IN ${of('review')} AND v.gone_at IS NULL`, (w) => wordsOf(JSON.parse(w) as Parameters<typeof wordsOf>[0])),
    ask('driver', sql`SELECT ${new Sql(USER, [])}, bio AS what, NULL AS label, NULL AS hidden_at, 0 AS closed, banned_at FROM users WHERE id IN ${of('driver')}`),
  ])
  return out
}

/** The rows a decision has made its own, to be given back where it cannot be done; null: somebody else had them first. */
const taken = async (c: Ctx, q: Sql): Promise<Sql | null> => { const ids = (await c.all<{ id: string }>(q)).map((r) => r.id); return ids.length ? list(ids) : null }
const OUTCOMES = ['nothing', 'hide', 'ban', 'done'] as const satisfies readonly Outcome[]
/** A line of the log, in the batch that does the thing. */
const logged = (c: Ctx, did: Did, kind: string, about: string, who: string | null, why?: string | null): Sql => sql`INSERT INTO staff_log (at, by_id, did, kind, about_id, who_id, why) VALUES (${c.now}, ${c.who}, ${did}, ${kind}, ${about}, (SELECT id FROM users WHERE id = ${who}), ${why || null})`
const KINDS: Readonly<Record<string, Report['kind']>> = { lap: 'lap', watch: 'lap', u: 'driver', club: 'club', challenge: 'challenge', analysis: 'analysis' }
/** What a link of ours leads to; null: nothing known. */
export function leadsTo(where: string): { kind: Report['kind']; id: string } | null {
  const m = /#\/([a-z]+)\/([^/?#\s]{1,200})/.exec(where), kind = m && Object.hasOwn(KINDS, m[1]!) ? KINDS[m[1]!]! : null
  try { return kind && { kind, id: decodeURIComponent(m![2]!) } } catch { return null }
}
/** A word why beside a reason (`note`) is no letter, and puts nothing first: else every "Not a real lap" with one would stand before a child that waits longer. */
/** These stand first, whatever else waits (SRV-98): a threat, a child, somebody who did not agree, and what was told in words, for whoever has no account can tell of a child or a threat in no other way. In their order as all: the longest first. Two of two found a girl of 14 last of 38. */
const FIRST = sql`((words IS NOT NULL AND ref IS NOT NULL) OR reason IN ('Threatens somebody', 'A child is shown, named or written to', 'Shows someone who did not agree to it'))`
/** Whose the thing was that was reported. */
const whose = (r: Pick<Row, 'was'>): string | null => (JSON.parse(r.was) as Was).who?.id ?? null
const saidOf = (x: { ref: string | null; reason: string; words: string; name: string | null; mail: string | null }, own: boolean): StaffReport['said'][number] => ({ words: x.words, ...(x.ref ? { ref: x.ref } : { of: x.reason }), ...(x.name && !own ? { name: x.name } : {}), ...(x.mail && !own ? { mail: x.mail } : {}) })
/** What is about oneself another of staff decides, or takes back, where there is one. */
const notOwn = async (c: Ctx, whose: string | null): Promise<void> => { if (whose === c.who && await c.one(sql`SELECT 1 FROM users WHERE staff = 1 AND banned_at IS NULL AND id <> ${c.who}`)) throw no('That is about you: somebody else of staff decides it.') }
/** What staff wrote to those it is about. */
const wrote = (v: unknown): string | undefined => (v === undefined || v === null ? undefined : plainText(text(v).trim().slice(0, 500)) || undefined)
/** The same where it cannot be left out (SRV-102): whoever has something hidden, or an account shut, reads it, and nobody can object to what was not said. */
const owed = (v: unknown): string => { const s = wrote(v); if (!s) throw no('Write why, in a few words: they read it.'); return s }
export const staffTable: Table = {
  health: async (c: Ctx) => { staff(c); return health(c) },
  /** Open ones, those that wait the longest first, so that no number of new ones puts them out of sight; or with `done` the settled, the latest first. Each thing once with how many said so. */
  reports: async (c: Ctx, cursor?: unknown, done?: unknown): Promise<StaffPage> => {
    staff(c)
    const at = cursorIn(cursor as string | null, done === true ? 2 : 3), size = 30, rank = done === true ? sql`0` : sql`MIN(NOT ${FIRST})`, by = new Sql(done === true ? 'MAX(r.done_at)' : '(SELECT MIN(COALESCE(o.since, o.at)) FROM reports o WHERE o.kind = r.kind AND o.about_id = r.about_id AND o.done_at IS NULL)', []), after = new Sql(done === true ? '<' : '>', []), way = new Sql(done === true ? 'DESC' : 'ASC', [])
    const rows = await c.all<Row & { n: number; rank: number; last: number; guests: number; before_at: number | null; before_what: Outcome | null; reasons: string; by_handle: string | null; done_handle: string | null }>(sql`SELECT r.*, ${rank} AS rank, ${by} AS last, ${new Sql(done === true ? '' : 'MAX(r.at) AS newest,', [])} COUNT(*) AS n, SUM(r.by_id IS NULL AND r.ref IS NOT NULL) AS guests, (SELECT MAX(o.done_at) FROM reports o WHERE o.kind = r.kind AND o.about_id = r.about_id AND o.done_at IS NOT NULL) AS before_at,
      (SELECT o.outcome FROM reports o WHERE o.kind = r.kind AND o.about_id = r.about_id AND o.done_at IS NOT NULL ORDER BY o.done_at DESC LIMIT 1) AS before_what, json_group_array(DISTINCT r.reason) AS reasons, u.handle AS by_handle, d.handle AS done_handle FROM reports r LEFT JOIN users u ON u.id = r.by_id LEFT JOIN users d ON d.id = r.done_by
      WHERE ${done === true ? sql`r.done_at IS NOT NULL` : sql`r.done_at IS NULL`} GROUP BY r.kind, r.about_id ${at ? sql`HAVING ${done === true ? sql`` : sql`rank > ${at[2]} OR (rank = ${at[2]} AND (`}last ${after} ${at[0]} OR (last = ${at[0]} AND r.about_id ${after} ${at[1]})${done === true ? sql`` : sql`))`}` : sql``} ORDER BY rank, last ${way}, r.about_id ${way} LIMIT ${size + 1}`)
    const on = rows.slice(0, size), end = on.at(-1), now = await asNow(c, on), open = done === true ? null : await c.one<{ n: number; f: number }>(sql`SELECT COUNT(*) AS n, COALESCE(SUM(f), 0) AS f FROM (SELECT MAX(${FIRST}) AS f FROM reports WHERE done_at IS NULL GROUP BY kind, about_id)`)
    // Of each thing the first ten and the last ten, by themselves: all that everybody wrote of one could be more than one answer holds. With the last alone whoever wrote twenty times buried what others had said (SRV-102); the rest is `said`.
    const said = await c.all<{ kind: string; about_id: string; words: string; name: string | null; mail: string | null; ref: string | null; reason: string }>(sql`SELECT kind, about_id, words, name, mail, ref, reason FROM (SELECT r.*, ROW_NUMBER() OVER (PARTITION BY r.kind, r.about_id ORDER BY r.at DESC, r.id DESC) AS nth, ROW_NUMBER() OVER (PARTITION BY r.kind, r.about_id ORDER BY r.at, r.id) AS first FROM json_each(${JSON.stringify(on.map((r) => [r.kind, r.about_id]))}) j JOIN reports r ON r.kind = json_extract(j.value, '$[0]') AND r.about_id = json_extract(j.value, '$[1]')
      WHERE r.words IS NOT NULL AND ${done === true ? sql`r.done_at IS NOT NULL` : sql`r.done_at IS NULL`}) WHERE nth <= 10 OR first <= 10 ORDER BY at DESC, id DESC`), wrote_ = new Map((await c.all<{ of: string; n: number }>(sql`SELECT kind || ':' || about_id AS of, COUNT(*) AS n FROM reports r WHERE r.words IS NOT NULL AND ${done === true ? sql`r.done_at IS NOT NULL` : sql`r.done_at IS NULL`} AND r.about_id IN ${list(on.map((r) => r.about_id))} GROUP BY kind, about_id`)).map((r) => [r.of, r.n])), more = done === true ? new Map<string, never>() : await beside(c, on.map((r) => ({ ...r, words: said.filter((x) => x.kind === r.kind && x.about_id === r.about_id).map((x) => x.words).join(' ') })))
    return { items: on.map((r): StaffReport => {
      // Of what is said of oneself staff read the words, and not by whom.
      const own = whose(r) === c.who, words = said.filter((x) => x.kind === r.kind && x.about_id === r.about_id), all = wrote_.get(`${r.kind}:${r.about_id}`) ?? 0
      return { ...reportOf(r), key: r.id, aboutId: r.about_id, times: r.n, ...(r.guests ? { guests: r.guests } : {}), reasons: JSON.parse(r.reasons) as string[], now: r.kind === 'notice' ? {} : now.get(`${r.kind}:${r.about_id}`) ?? { gone: true }, said: words.map((x) => saidOf(x, own)), ...(all > words.length ? { unread: all - words.length } : {}), ...(done !== true && !r.rank ? { first: true as const } : {}), ...more.get(`${r.kind}:${r.about_id}`),
        ...(r.why ? { why: r.why } : {}), ...(r.by_handle && !own ? { by: r.by_handle } : {}), ...(!r.done_at && r.before_at ? { before: { at: r.before_at, outcome: r.before_what! } } : {}), ...(r.done_at ? { doneAt: r.done_at, outcome: r.outcome as Outcome, ...(r.done_handle ? { doneBy: r.done_handle } : {}) } : {}) }
    }), next: rows.length > size && end ? done === true ? cursorOf(end.last, end.about_id) : cursorOf(end.last, end.about_id, end.rank) : null, ...(open ? { open: { all: open.n, first: open.f } } : {}) }
  },
  /** All that was written of the thing of this report, settled or not as it is; the first said first. */
  said: async (c: Ctx, key: unknown, cursor?: unknown): Promise<{ items: StaffReport['said']; next: string | null }> => {
    staff(c)
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`), at = cursorIn(cursor as string | null, 2)
    if (!r) throw lost('That report')
    const rows = await c.all<Row>(sql`SELECT * FROM reports WHERE kind = ${r.kind} AND about_id = ${r.about_id} AND words IS NOT NULL AND ${r.done_at ? sql`done_at IS NOT NULL` : sql`done_at IS NULL`} ${at ? sql`AND (at, id) > (${at[0]}, ${at[1]})` : sql``} ORDER BY at, id LIMIT 51`), on = rows.slice(0, 50), last = on.at(-1)
    return { items: on.map((x) => saidOf({ ref: x.ref, reason: x.reason, words: x.words!, name: x.name, mail: x.mail }, whose(r) === c.who)), next: rows.length > 50 && last ? cursorOf(last.at, last.id) : null }
  },
  /** Settles every open report about the same thing: nothing is wrong with it, it is hidden, or whoever made it is shut out. `key`: a report's, as `reports` has it. */
  decide: async (c: Ctx, key: unknown, outcome: unknown, words?: unknown) => {
    const me = staff(c), tells = outcome === 'tell', what = tells ? 'done' : OUTCOMES.find((o) => o === outcome)
    if (!what) throw no('Pick what is to be done.')
    const why = what === 'hide' || what === 'ban' || tells ? owed(words) : wrote(words)
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`)
    if (!r) throw lost('That report')
    if (r.done_at) throw no('That report was settled already.')
    const who = whose(r), of = sql`kind = ${r.kind} AND about_id = ${r.about_id}`
    if (what === 'hide' && !Object.hasOwn(HIDES, r.kind)) throw no(r.kind === 'driver' ? 'A driver cannot be hidden: shut the account, or leave it.' : 'That cannot be hidden: hide what it is about, then say that something was done.')
    if ((what === 'ban' || tells) && !who) throw no('Nobody is known to have made it.')
    if (tells && r.kind === 'notice') throw no('Write to them where the thing itself is reported.')
    await notOwn(c, who)
    if (tells) { const x = (await asNow(c, [r])).get(`${r.kind}:${r.about_id}`); if (!x || x.closed || x.hidden || x.shut) throw no('It is not there for others any more: there is nothing to write about.') }
    // The one other in a conversation is who reported it: why, in their words, would say so.
    const reason = r.kind === 'message' ? undefined : r.reason
    // Nobody could have looked at it then.
    // Nor at what was reported, where it said something else by then.
    const is = r.kind === 'notice' ? null : (await asNow(c, [r])).get(`${r.kind}:${r.about_id}`), bare = (x?: string) => (x ?? '').replace(/\n?\(with a [^\n]*\)/g, ''), unseen = r.kind === 'notice' || (is && !is.closed && (r.kind === 'driver' || bare(is.text) === bare((JSON.parse(r.was) as Was).text))) ? null : 1
    // Its first of two of staff at once has it: what the other wanted is not done, so that what was done and what is said of it are one.
    const mine = await taken(c, sql`UPDATE reports SET done_at = ${c.now}, done_by = ${me}, outcome = ${what}, why = ${tells ? null : why /* what is written to its author is theirs to read */}, unseen = ${unseen}, told_at = NULL, tell_at = NULL WHERE ${of} AND done_at IS NULL RETURNING id`)
    if (!mine) throw no('That report was settled already.')
    try {
      const line = (): Sql[] => [logged(c, tells ? 'tell' : what, r.kind, r.about_id, who, why ?? r.reason), ...(tells ? [unsay(`told:${r.kind}:${r.about_id}`), say(c, { to: who!, who: who!, kind: 'notice', key: `told:${r.kind}:${r.about_id}`, data: { told: r.kind, id: r.about_id, why: why! } satisfies NoticeData })] : [])]
      const did = what === 'hide' ? await hide(c, r.kind, r.about_id, true, reason, line, why).catch(gone) : what === 'ban' ? await ban(c, who!, true, line, why ?? reason?.toLowerCase()).catch(gone) : false
      if (!did) await c.batch(line())
    } catch (e) {
      // Not done: open again, as it was.
      await c.run(sql`UPDATE reports SET done_at = NULL, done_by = NULL, outcome = NULL, why = NULL WHERE id IN ${mine}`)
      throw e
    }
  },
  /** Takes a decision back, and what it did: the reports it settled are open again. Whom somebody shut out followed and what they liked stays gone. */
  undo: async (c: Ctx, key: unknown) => {
    staff(c)
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`)
    if (!r) throw lost('That report')
    if (!r.done_at) throw no('Nothing was decided about that yet.')
    const who = whose(r)
    await notOwn(c, who)
    // What was done with this very decision, in the same moment by the same person: a word to its author, or what the words of a report meant (`mean`).
    const with_ = await c.all<{ did: Did; kind: string; about_id: string; who_id: string | null }>(sql`SELECT did, kind, about_id, who_id FROM staff_log WHERE by_id = ${r.done_by} AND at = ${r.done_at} AND did IN ('tell', 'hide', 'ban')`), wrote_ = with_.some((x) => x.did === 'tell'), meant = r.outcome === 'done' ? with_.find((x) => x.did !== 'tell') : undefined
    if (meant) await notOwn(c, meant.who_id)
    const mine = await taken(c, sql`UPDATE reports SET done_at = NULL, done_by = NULL, outcome = NULL, why = NULL, unseen = NULL, told_at = NULL, tell_at = NULL WHERE kind = ${r.kind} AND about_id = ${r.about_id} AND done_at = ${r.done_at} AND NOT (kind = 'notice' AND undone_at IS NOT NULL) RETURNING id`)
    if (!mine) throw no('Nothing was decided about that yet.')
    const line = (): Sql[] => [unsay(`report:${r.kind}:${r.about_id}`), ...(wrote_ ? [unsay(`told:${r.kind}:${r.about_id}`)] : []), logged(c, 'undo', r.kind, r.about_id, who, r.outcome)]
    try {
      const did = r.outcome === 'hide' ? await hide(c, r.kind, r.about_id, false, undefined, line).catch(gone) : r.outcome === 'ban' && who ? await ban(c, who, false, line).catch(gone) : meant?.did === 'ban' ? await ban(c, meant.who_id ?? '', false, () => [...line(), logged(c, 'unban', 'driver', meant.about_id, meant.who_id)]).catch(gone) : meant ? await hide(c, meant.kind, meant.about_id, false, undefined, (x) => [...line(), logged(c, 'show', meant.kind, meant.about_id, x)]).catch(gone) : false
      if (!did) await c.batch(line())
      else if (r.outcome === 'ban' || meant?.did === 'ban') c.later(tellOpen(c, r.outcome === 'ban' ? who! : meant!.who_id!))
    } catch (e) {
      // Not taken back (its author's account is shut): settled, as it was.
      await c.run(sql`UPDATE reports SET done_at = ${r.done_at}, done_by = ${r.done_by}, outcome = ${r.outcome}, why = ${r.why}, told_at = ${r.told_at} WHERE id IN ${mine}`)
      throw e
    }
  },
  hide: async (c: Ctx, kind: unknown, id: unknown, on: unknown = true, reason?: unknown) => {
    staff(c)
    const why = (on === false ? wrote(reason) : owed(reason))?.slice(0, 200)
    if (on === false && typeof kind === 'string' && Object.hasOwn(HIDES, kind)) { const [table, by] = HIDES[kind as HiddenKind]; await notOwn(c, (await c.one<{ by: string | null }>(sql`SELECT ${new Sql(`${by} AS "by" FROM ${table}`, [])} WHERE id = ${text(id)}`))?.by ?? null) }
    await hide(c, kind, id, on !== false, why, (who) => [logged(c, on !== false ? 'hide' : 'show', String(kind), text(id), who, why)])
  },
  /** What a link names, by itself (`mean` settles the report with it): whoever wrote it may not have seen it, staff may take it away all the same. What it is comes back, not what it says. */
  hideAt: async (c: Ctx, link: unknown, reason?: unknown): Promise<{ kind: string; id: string }> => {
    staff(c)
    const at = leadsTo(text(link)), why = owed(reason).slice(0, 200)
    if (!at || !Object.hasOwn(HIDES, at.kind)) throw no('That is no link to a lap, a comparison, a club or a challenge.')
    if (!(await hide(c, at.kind, at.id, true, why, (who) => [logged(c, 'hide', at.kind, at.id, who, why)]))) throw no('That is out of sight already.')
    return { kind: at.kind, id: at.id }
  },
  /** What the words of a report mean, by a link or a name: that is hidden, or that account shut, and the report is settled with it; all or nothing, and taken back as one. Whoever wrote it may not have seen it, staff may take it away all the same. */
  mean: async (c: Ctx, key: unknown, what: unknown, reason?: unknown): Promise<{ kind: string }> => {
    const me = staff(c), said = text(what).trim(), at = leadsTo(said), why = owed(reason).slice(0, 200), handle = (at?.kind === 'driver' ? at.id : at ? null : /^@?([a-z0-9_]{2,20})$/i.exec(said)?.[1])?.toLowerCase()
    const r = await c.one<Row>(sql`SELECT * FROM reports WHERE id = ${text(key)}`), u = handle ? await c.one<{ id: string }>(sql`SELECT id FROM users WHERE handle = ${handle}`) : null
    if (!r) throw lost('That report')
    if (r.kind !== 'notice') throw no('Decide about the thing itself.')
    if (handle && !u) throw lost('That driver')
    if (!handle && (!at || !Object.hasOwn(HIDES, at.kind))) throw no('That is no @name, and no link to a lap, a comparison, a club or a challenge.')
    if (u) await notOwn(c, u.id)
    const mine = await taken(c, sql`UPDATE reports SET done_at = ${c.now}, done_by = ${me}, outcome = 'done', why = NULL, unseen = NULL, told_at = NULL, tell_at = NULL WHERE kind = 'notice' AND about_id = ${r.about_id} AND done_at IS NULL RETURNING id`)
    if (!mine) throw no('That report was settled already.')
    try {
      const done = (): Sql => logged(c, 'done', 'notice', r.about_id, null, r.reason)
      // Out of sight already, or shut: then the report is settled, and nothing is taken back with it.
      if (!(u ? await ban(c, u.id, true, (x) => [logged(c, 'ban', 'driver', u.id, x, why), done()], why) : await hide(c, at!.kind, at!.id, true, why, (x) => [logged(c, 'hide', at!.kind, at!.id, x, why), done()], why))) await c.run(done())
    } catch (e) { await c.run(sql`UPDATE reports SET done_at = NULL, done_by = NULL, outcome = NULL WHERE id IN ${mine}`); throw e }
    return { kind: u ? 'driver' : at!.kind }
  },
  /** Takes back what a line of the log says was hidden or shut, and with it the reports that were settled by it. */
  back: async (c: Ctx, id: unknown): Promise<void> => {
    staff(c)
    const x = typeof id === 'number' ? await c.one<{ at: number; by_id: string | null; did: Did; kind: string; about_id: string; who_id: string | null }>(sql`SELECT at, by_id, did, kind, about_id, who_id FROM staff_log WHERE id = ${id} AND did IN ('hide', 'ban')`) : null
    if (!x) throw lost('That')
    const r = await c.one<{ id: string }>(sql`SELECT id FROM reports WHERE done_at = ${x.at} AND done_by IS ${x.by_id} AND (outcome = ${x.did} AND kind = ${x.kind} AND about_id = ${x.about_id} OR outcome = 'done' AND kind = 'notice') LIMIT 1`)
    if (r) return void await staffTable.undo!(c, r.id)
    await notOwn(c, x.who_id)
    if (x.did === 'hide') return void await hide(c, x.kind, x.about_id, false, undefined, (who) => [logged(c, 'show', x.kind, x.about_id, who)])
    if (x.who_id && await ban(c, x.who_id, false, (who) => [logged(c, 'unban', 'driver', x.who_id!, who)])) c.later(tellOpen(c, x.who_id))
  },
  /** By handle, which a person shut out still has. */
  ban: async (c: Ctx, handle: unknown, on: unknown = true, words?: unknown) => {
    staff(c)
    const u = await c.one<{ id: string }>(sql`SELECT id FROM users WHERE handle = ${text(handle).toLowerCase()}`)
    if (!u) throw lost('That driver')
    const why = on === false ? wrote(words) : owed(words)
    if (await ban(c, u.id, on !== false, (who) => [logged(c, on !== false ? 'ban' : 'unban', 'driver', u.id, who, why)], why) && on === false) c.later(tellOpen(c, u.id))
  },
  /** All that staff did, the latest first. */
  log: async (c: Ctx, cursor?: unknown): Promise<LogPage> => {
    staff(c)
    const at = cursorIn(cursor as string | null, 1), rows = await c.all<{ id: number; at: number; did: Did; kind: string; about_id: string; why: string | null; by_handle: string | null; who_handle: string | null; shut: number; own: number; later: number }>(sql`SELECT s.id, s.at, s.did, s.kind, s.about_id, s.why, u.handle AS by_handle, w.handle AS who_handle, w.banned_at IS NOT NULL AND (w.leaves_at IS NULL OR w.staff_shut = 1) AS shut, s.who_id IS ${c.who} AS own, EXISTS (SELECT 1 FROM staff_log n WHERE n.who_id = s.who_id AND n.id > s.id AND n.did = s.did AND (s.did = 'ban' OR (n.kind = s.kind AND n.about_id = s.about_id))) AS later FROM staff_log s LEFT JOIN users u ON u.id = s.by_id LEFT JOIN users w ON w.id = s.who_id ${at ? sql`WHERE s.id < ${at[0]}` : sql``} ORDER BY s.id DESC LIMIT 51`), on = rows.slice(0, 50)
    // What stands of it still, by the latest line about it: a name that was shut by hand had no way back but an objection (SRV-98). Not what is one's own.
    const now = await asNow(c, on.flatMap((r) => (r.did === 'hide' ? [{ kind: r.kind as Row['kind'], about_id: r.about_id }] : []))), still = (r: (typeof on)[number]): boolean => { if (r.later || r.own) return false; const x = now.get(`${r.kind}:${r.about_id}`); return r.did === 'ban' ? !!r.shut : r.did === 'hide' && !!x?.hidden && !x.shut }
    return { items: on.map((r) => ({ ...(still(r) ? { on: true as const } : {}), id: r.id, at: r.at, did: r.did, kind: r.kind, aboutId: r.about_id, ...(r.by_handle ? { by: r.by_handle } : {}), ...(r.who_handle ? { who: r.who_handle } : {}), ...(r.why ? { why: r.why } : {}) })), next: rows.length > 50 ? cursorOf(on.at(-1)!.id) : null }
  },
  /** Those who are shut out and say that it is wrong; the oldest first, for they wait the longest. */
  objections: async (c: Ctx): Promise<Objection[]> => {
    staff(c)
    const rows = await c.all<UserRow & { oid: string; at: number; text: string; banned_at: number; reason: string | null; by_handle: string | null }>(sql`SELECT ${new Sql(USER.split(', ').map((x) => `u.${x}`).join(', '), [])}, o.id AS oid, o.at, o.text, u.banned_at, (SELECT why FROM staff_log WHERE who_id = u.id AND did = 'ban' ORDER BY id DESC LIMIT 1) AS reason, (SELECT b.handle FROM staff_log s JOIN users b ON b.id = s.by_id WHERE s.who_id = u.id AND s.did = 'ban' ORDER BY s.id DESC LIMIT 1) AS by_handle FROM objections o JOIN users u ON u.id = o.user_id WHERE o.done_at IS NULL AND u.banned_at IS NOT NULL ORDER BY o.at LIMIT 100`)
    return rows.map((r) => ({ id: r.oid, who: userOf(r), at: r.at, text: r.text, shutAt: r.banned_at, ...(r.reason ? { why: r.reason } : {}), ...(r.by_handle ? { shutBy: r.by_handle } : {}) }))
  },
  /** `back`: the account is opened again; else it stays shut. They are told either way, with what staff wrote. */
  answer: async (c: Ctx, id: unknown, back: unknown, words?: unknown) => {
    const me = staff(c), why = back === false ? owed(words) : wrote(words), o = await c.one<{ user_id: string; email: string | null; handle: string }>(sql`SELECT o.user_id, u.email, u.handle FROM objections o JOIN users u ON u.id = o.user_id WHERE o.id = ${text(id)} AND o.done_at IS NULL`)
    if (!o) throw lost('That objection')
    if (typeof back !== 'boolean') throw no('Pick what is to be done.')
    // Of two of staff at once the first answers, and one mail goes.
    if (!(await c.run(sql`UPDATE objections SET done_at = ${c.now}, done_by = ${me}, back = ${back}, answer = ${why} WHERE id = ${text(id)} AND done_at IS NULL`))) throw lost('That objection')
    const line = (): Sql[] => [logged(c, back ? 'unban' : 'stays', 'driver', o.user_id, o.user_id, why)]
    try { if (!(back && await ban(c, o.user_id, false, line))) await c.batch(line()) } catch (e) {
      await c.run(sql`UPDATE objections SET done_at = NULL, done_by = NULL, back = NULL, answer = NULL WHERE id = ${text(id)}`)
      throw e
    }
    if (o.email) c.later(mailer(c).send({ to: o.email, subject: back ? 'Your Pacer account is open again' : 'Your Pacer account stays shut', text: `A person looked again at @${o.handle}, and at what you wrote. ${back ? 'The account is open again: sign in as before.' : 'It stays shut. You can still sign in to save what is yours, or to delete the account. You may also go to a court, or to a body for settling such matters out of court where there is one.'}${why ? `\n\nThey wrote: ${why}` : ''}` }))
  },
}
/** Deleted meanwhile: then it is settled all the same. */
const gone = (e: unknown): false => { if ((e as { code?: string }).code !== 'not-found') throw e; return false }

// ---- told by itself (cron.ts)
const DAY = 864e5
/** Whether it is there at all, and not its driver's alone. */
const there = async (c: Ctx, r: Pick<Row, 'kind' | 'about_id'>): Promise<boolean> => { const is = (await asNow(c, [r])).get(`${r.kind}:${r.about_id}`); return !!is && !is.closed }
/** Whether who reported it could have it before them yet, by the rule everybody is shown things by: closed since, or shut to them, it is not there for them. Where they blocked its author themselves it is there all the same. */
async function still(c: Ctx, r: Pick<Row, 'kind' | 'about_id' | 'by_id' | 'was'>): Promise<boolean> {
  const u = r.by_id && await c.one<UserRow & { created_at: number }>(sql`SELECT ${new Sql(USER, [])}, created_at FROM users WHERE id = ${r.by_id}`), who = whose(r)
  const blocks = async (a: string, b: string): Promise<boolean> => !!(await c.one(sql`SELECT 1 FROM ties WHERE kind = 'block' AND by_id = ${a} AND to_id = ${b}`))
  if (u && who && await blocks(u.id, who)) return await there(c, r) && !(await blocks(who, u.id))
  return stored(c.as(u ? { id: u.id, user: userOf(u), staff: false, since: u.created_at } : null), r).then(() => true, (e: unknown) => { if (e instanceof SocialError) return false; throw e })
}
/** Whoever reported hears what became of it, once it was settled for a while: staff may take it back at once. By mail, where they left an address; in Activity, where they have an account. */
export async function tellReporters(c: Ctx): Promise<void> {
  const rows = await c.all<{ id: string; by_id: string | null; kind: Report['kind']; about_id: string; mail: string | null; ref: string | null; outcome: string; why: string | null; done_at: number; was: string }>(sql`SELECT id, by_id, kind, about_id, was, mail, ref, outcome, why, done_at FROM reports WHERE done_at IS NOT NULL AND told_at IS NULL AND undone_at IS NULL AND done_at < ${c.now - 6e5} AND COALESCE(tell_at, 0) <= ${c.now} ORDER BY done_at LIMIT 50`)
  for (const r of rows) try {
    // Settled as "nothing wrong", or that it is in order, is no true answer about what its author took away meanwhile; and of what was closed, or shut to who reported it, that it stays would tell them that it is there.
    const known = [...OUTCOMES, 'gone' as const].find((o) => o === r.outcome), became: Became | undefined = r.kind !== 'notice' && ((known === 'hide' && !(await there(c, r))) || (known === 'nothing' && !(await still(c, r)))) ? 'gone' : known, why = became === r.outcome ? r.why : null   // else what staff wrote would say what they found there
    // Marked first: twice is worse than once too few, and what fails is counted.
    const [n] = await c.batch([sql`UPDATE reports SET told_at = ${c.now} WHERE id = ${r.id} AND told_at IS NULL AND done_at IS NOT NULL`, ...(became && r.by_id ? [unsay(`report:${r.kind}:${r.about_id}`, r.by_id), say(c, { to: r.by_id, who: r.by_id, kind: 'notice', key: `report:${r.kind}:${r.about_id}`, data: { report: became, of: r.kind, ...(why ? { why } : {}) } satisfies NoticeData })] : [])])
    if (!n || !r.mail || !became) continue
    // As the first mail, three a day: whoever types somebody else's address into reports has them sent no more. What is over waits for the next day, for three, and holds up nobody else's.
    if (!(await limit(c, 'answer-mail', 3, DAY, await keyed(c, r.mail)).then(() => true, () => false))) { if (r.done_at > c.now - 3 * DAY) await c.run(sql`UPDATE reports SET told_at = NULL, tell_at = ${(Math.floor(c.now / DAY) + 1) * DAY} WHERE id = ${r.id}`); continue }
    await mailer(c).send({ to: r.mail, subject: `Your report ${r.ref}`, text: `A person looked at what you reported to Pacer (number ${r.ref}). ${{ nothing: 'It stays: we found nothing against the law or our terms in it.', hide: 'It was taken out of sight.', ban: 'It is out of sight, and the account it came from was shut.', done: 'We did something about it.', gone: 'It is not there any more.' }[became]}${why ? `\n\nThey wrote: ${why}` : ''}\n\nIf you think that is wrong, report it once more with this number and say why. You may also go to a court, or to a body for settling such matters out of court where there is one.\n\nIf you reported nothing, somebody typed your address by mistake, and there is nothing to do.` }).catch((e: unknown) => c.failed('cron', e, { step: 'tellReporters' }))
  } catch (e) {
    // One that cannot be read holds up nobody else's: again tomorrow.
    c.failed('cron', e, { step: 'tellReporters' })
    await c.run(sql`UPDATE reports SET tell_at = ${c.now + DAY} WHERE id = ${r.id} AND told_at IS NULL`)
  }
}
/** New reports and objections, to all staff by mail: how many and how old, never what. Once an hour at most. */
export async function tellStaff(c: Ctx): Promise<void> {
  const last = (await c.one<{ at: number }>(sql`SELECT at FROM upkeep WHERE k = 'told-staff'`))?.at ?? 0
  if (last > c.now - 36e5) return
  const r = (await c.one<{ fresh: number; open: number; oldest: number | null; first: number }>(sql`SELECT COUNT(DISTINCT CASE WHEN at > ${last} THEN of_id END) AS fresh, COUNT(DISTINCT CASE WHEN f THEN of_id END) AS first, COUNT(DISTINCT of_id) AS open, MIN(at) AS oldest FROM (SELECT kind || about_id AS of_id, CASE WHEN ${FIRST} THEN at ELSE COALESCE(since, at) END AS at, ${FIRST} AS f FROM reports WHERE done_at IS NULL UNION ALL SELECT id, at, 0 FROM objections WHERE done_at IS NULL)`))!
  if (!r.fresh) return
  // Two clean-ups at once: the one that writes it down is the one that tells (SRV-102).
  if (!(await c.run(sql`INSERT INTO upkeep (k, v, at) VALUES ('told-staff', '{}', ${c.now}) ON CONFLICT (k) DO UPDATE SET at = excluded.at WHERE upkeep.at = ${last}`))) return
  const h = Math.floor((c.now - r.oldest!) / 36e5)
  for (const s of await c.all<{ email: string }>(sql`SELECT email FROM users WHERE staff = 1 AND email IS NOT NULL AND banned_at IS NULL LIMIT 50`)) await mailer(c).send({ to: s.email, subject: `Pacer: ${r.fresh} new ${r.fresh === 1 ? 'report' : 'reports'}`, text: `${r.open} ${r.open === 1 ? 'waits' : 'wait'} for a decision${h ? `, the oldest for ${h} ${h === 1 ? 'hour' : 'hours'}` : ''}. ${r.first ? `${r.first} of them ${r.first === 1 ? 'stands' : 'stand'} first: look at ${r.first === 1 ? 'that' : 'those'} soon. ` : ''}In Pacer: Settings, Reports.` }).catch((e: unknown) => c.failed('cron', e, { step: 'tellStaff' }))
}
/** Whom to answer is needed no more. */
export const forgetWho = (c: Ctx): Promise<number> => c.run(sql`UPDATE reports SET mail = NULL, name = NULL WHERE done_at < ${c.now - 180 * DAY} AND (mail IS NOT NULL OR name IS NOT NULL)`)
