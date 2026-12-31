// Reviews: a question about a lap of one's own, and the answers to it (web/src/community/api/reviews.ts).
import { meanwhile } from '../../../../web/src/social/meanwhile'
import { shift } from '../../clock'
import { NOTE_MAX, type Review, type ReviewNote, type ReviewRequest } from '../../../../web/src/community/types'
import { CORNERS_MAX, SocialError, type Page } from '../../../../web/src/social/contracts'
import type { Talk } from '../../../../web/src/talk/clock'
import { Ctx, cursorIn, cursorOf, lost, mayNot, need, no } from '../../ctx'
import { lapsBy, peopleOf, personAt, refs } from '../../dress'
import { limit } from '../../limit'
import { giving } from '../../media'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { ASKS, ranks, reach, seesAsk, seesLap, shownOf, stays, unblocked, unmuted } from '../../see'
import { and, list, sql, Sql } from '../../sql'
import type { Table } from '../table'
import { comparedHere, lostIn } from './compared'
import { lines, spokenIn, spokenOf, tied } from './spoken'
import { idIn, keyed, only, placeIn, text, type Obj } from './typed'

interface Row { id: string; by_id: string; lap_id: string; vs_id: string | null; ask: string; corners: string; club_id: string | null; club: string | null; anyone: number; at: number; closed_at: number | null; offered: number; track_id: string; vehicle_class: string; conditions: string }
interface Answer { id: string; ask_id: string; by_id: string; at: number; notes: string; first: number; summary: string; spoken: string | null; changed_at: number | null }
type Over = { a: string; b: string; talk: Talk }
const UNDO_MS = 3e5, BY = new Sql('k.by_id', [])
const rows = (c: Ctx, where: Sql, tail = new Sql('', [])): Promise<Row[]> => c.all<Row>(sql`SELECT k.*, l.track_id, l.vehicle_class, l.conditions, (SELECT name FROM clubs WHERE id = k.club_id AND hidden_at IS NULL) AS club FROM ${ASKS} WHERE ${and(where, seesAsk(c))} ${tail}`)

async function dress(c: Ctx, all: readonly Row[]): Promise<ReviewRequest[]> {
  if (!all.length) return []
  const ids = list(all.map((k) => k.id))
  const [laps, named, given] = await Promise.all([lapsBy(c, all.flatMap((k) => [k.lap_id, ...(k.vs_id ? [k.vs_id] : [])])), c.all<{ ask_id: string; user_id: string }>(sql`SELECT ask_id, user_id FROM review_people WHERE ask_id IN ${ids}`),
    c.all<Answer>(sql`SELECT v.id, v.ask_id, v.by_id, v.at, v.notes, v.first, v.summary, v.spoken, v.changed_at FROM reviews v WHERE v.ask_id IN ${ids} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${unblocked(c, new Sql('v.by_id', []))} AND ${stays(new Sql('v.by_id', []))} ORDER BY v.at, v.id`)])
  const people = await peopleOf(c, [...all.map((k) => k.by_id), ...named.map((p) => p.user_id), ...given.map((v) => v.by_id)]), told = given.filter((v) => people.has(v.by_id)).map((v) => ({ ...v, notes: JSON.parse(v.notes) as ReviewNote[] }))
  const firsts = all.flatMap((k) => { const v = told.find((x) => x.ask_id === k.id); return v ? [{ id: k.id, by: k.by_id, track: k.track_id, cls: k.vehicle_class, dry: k.conditions, at: v.at, shift: shift(c, k.by_id === c.who) }] : [] })
  // Driven since, where that is known, and not only shared since (by the driver's own day: clock.ts `shift`). The quickest since, in the same weather: the first one after was six seconds slower, in the wet, and stood there as what the advice had done (SRV-97.8).
  const [marks, after] = await Promise.all([
    told.length ? c.all<{ of_id: string; by_id: string }>(sql`SELECT of_id, by_id FROM marks WHERE what IN ('note-done', 'review-helped') AND of_id IN ${list(told.flatMap((v) => [v.id, ...v.notes.map((n) => n.id)]))} AND by_id IN ${list(new Set(all.map((k) => k.by_id)))}`) : [],
    firsts.length ? c.all<{ id: string; lap: string | null }>(sql`SELECT j.value ->> 'id' AS id, (SELECT l.id FROM laps l WHERE l.author_id = j.value ->> 'by' AND l.track_id = j.value ->> 'track' AND l.vehicle_class = j.value ->> 'cls' AND l.conditions = j.value ->> 'dry' AND l.created_at > j.value ->> 'at' AND (l.drove_on IS NULL OR l.drove_on >= date(j.value ->> 'at' / 1000 + (j.value ->> 'shift'), 'unixepoch')) AND ${ranks()} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS lap FROM json_each(${JSON.stringify(firsts)}) j`) : [],
  ])
  const done = new Set(marks.map((m) => `${m.by_id} ${m.of_id}`)), then = await refs(c, after.flatMap((a) => a.lap ?? []))
  return all.flatMap((k): ReviewRequest[] => {
    const lap = laps.get(k.lap_id), vs = k.vs_id ? laps.get(k.vs_id) : undefined, users = named.flatMap((p) => (p.ask_id === k.id && people.get(p.user_id)) || []), next = then.get(after.find((a) => a.id === k.id)?.lap ?? ''), was = (id: string) => done.has(`${k.by_id} ${id}`)
    if (!lap || !people.has(k.by_id)) return []
    const reviews = told.filter((v) => v.ask_id === k.id).map((v): Review => ({ id: v.id, by: people.get(v.by_id)!, at: v.at, notes: v.notes.map((n) => (was(n.id) ? { ...n, done: true as const } : n)), first: v.first, summary: v.summary, ...(v.spoken ? { spoken: JSON.parse(v.spoken) as Over } : {}), ...(was(v.id) ? { helped: true as const } : {}), ...(v.changed_at ? { changed: v.changed_at } : {}) }))
    if (k.offered && !reviews.length) return []
    return [{ id: k.id, lap, ...(vs ? { vs } : {}), ask: k.ask, corners: JSON.parse(k.corners) as number[], to: { ...(users.length ? { users } : {}), ...(k.club ? { club: { id: k.club_id!, name: k.club } } : {}), ...(k.anyone ? { anyone: true as const } : {}) }, at: k.at,
      state: k.closed_at ? 'closed' : reviews.length ? 'answered' : 'open', reviews, ...(next ? { after: next } : {}), ...(k.by_id === c.who ? { mine: true } : {}), ...(k.offered ? { offered: true } : {}) }]
  })
}
/** Those of these the reader may see, by id: for whatever they are attached to. */
export const asksBy = async (c: Ctx, ids: Iterable<string>): Promise<Map<string, ReviewRequest>> => new Map((await dress(c, await rows(c, sql`k.id IN ${list(new Set(ids))}`))).map((k) => [k.id, k]))
async function one(c: Ctx, id: unknown): Promise<ReviewRequest> { const [k] = await dress(c, await rows(c, sql`k.id = ${idIn(id)}`)); if (!k) throw lost('That request'); return k }
/** As the page has it (web/src/reviews/limits.ts). */
const ASKED_MOST = 5
const corner = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0 && (v as number) <= CORNERS_MAX
const NAMES = ['review-asks', 'reviews', 'activity']
function notesIn(v: unknown): Omit<ReviewNote, 'id'>[] {
  if (!Array.isArray(v) || v.length > 20) throw no('20 notes at most.')
  return (v as unknown[]).map((x) => { const n = only(x, 'atM', 'toM', 'kind', 'text'); if (n.kind !== 'keep' && n.kind !== 'try' && n.kind !== 'question') throw no('That could not be read.'); return { ...placeIn(n), kind: n.kind, text: text(n.text, NOTE_MAX) } })
}

/** The asker's own marks on an answer: a note done, a review that helped. */
async function mark(c: Ctx, what: 'note-done' | 'review-helped', of: unknown, on: unknown): Promise<void> {
  need(c)
  const id = idIn(of), review = what === 'note-done' ? id.replace(/-\d+$/, '') : id
  const v = await c.one<{ by_id: string; asker: string; notes: string }>(sql`SELECT v.by_id, k.by_id AS asker, v.notes FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${review} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${seesAsk(c)}`)
  if (!v || (what === 'note-done' && !(JSON.parse(v.notes) as ReviewNote[]).some((n) => n.id === id))) throw lost('That review')
  if (v.asker !== c.who) throw mayNot('Only who asked can say that.')
  await c.run(on ? sql`INSERT INTO marks (what, of_id, by_id, at) SELECT ${what}, ${id}, ${c.who}, ${c.now} WHERE EXISTS (SELECT 1 FROM reviews WHERE id = ${review} AND gone_at IS NULL) ON CONFLICT DO NOTHING` : sql`DELETE FROM marks WHERE what = ${what} AND of_id = ${id} AND by_id = ${c.who}`)
  tell(c, [c.who, v.by_id], { names: ['review-marks'] })
}

export const reviews = {
  /** open: that the reader may answer; asked: of the reader by name; mine. Newest first. */
  reviews: async (c, box: unknown, cursor?: string | null): Promise<Page<ReviewRequest>> => {
    if (box !== 'open' && box !== 'asked' && box !== 'mine') throw no('That could not be read.')
    const at = cursorIn(cursor, 2), all = await rows(c, and(box === 'mine' ? sql`k.by_id = ${c.who}` : box === 'asked' ? sql`k.id IN (SELECT ask_id FROM review_people WHERE user_id = ${c.who})` : sql`k.by_id <> ${c.who} AND k.closed_at IS NULL`, unmuted(c, BY),
      at && sql`k.at <= ${at[0]} AND (k.at < ${at[0]} OR (k.at = ${at[0]} AND k.id < ${at[1]}))`), sql`ORDER BY k.at DESC, k.id DESC LIMIT 9`), on = all.slice(0, 8), last = on.at(-1)
    return { items: await dress(c, on), next: all.length > 8 && last ? cursorOf(last.at, last.id) : null }
  },
  reviewRequest: one,
  askReview: async (c, v: unknown): Promise<ReviewRequest> => {
    need(c)
    const d = only(v, 'key', 'postId', 'vs', 'ask', 'corners', 'to'), to = only(d.to, 'handles', 'clubId', 'anyone'), id = keyed('rq', c, d.key), handles = to.handles ?? [], corners = d.corners ?? []
    if (!Array.isArray(handles) || !Array.isArray(corners) || !corners.every(corner)) throw no('That could not be read.')
    if (corners.length > ASKED_MOST || handles.length > 3) throw no(`${ASKED_MOST} corners and three drivers at most.`)
    const post = idIn(d.postId), vsId = d.vs === undefined ? null : idIn(d.vs), laps = await lapsBy(c, [post, ...(vsId ? [vsId] : [])]), lap = laps.get(post), vs = vsId === null ? null : laps.get(vsId)
    if (!lap?.mine) throw mayNot('Ask about a lap of your own.')
    if (vs === undefined) throw lost('The other lap')
    if (vs && (vs.id === lap.id || vs.track.id !== lap.track.id)) throw no('Two laps of one track can be compared.')
    const people = [...new Set(await Promise.all(handles.map(async (h) => { const u = await personAt(c, idIn(h)); if (!u) throw lost('That driver'); return u.id })))], club = to.clubId === undefined ? null : idIn(to.clubId), anyone = to.anyone === true
    if (people.includes(c.who)) throw no('Ask somebody else.')
    if (club !== null && !(await c.one(sql`SELECT 1 FROM club_members m JOIN clubs b ON b.id = m.club_id WHERE m.club_id = ${club} AND m.user_id = ${c.who} AND m.left_at IS NULL AND b.hidden_at IS NULL`))) throw lost('That club')
    if (lap.visibility === 'private') throw no('Only you can see this lap. Let others see it first.')
    if (lap.visibility === 'followers' && (anyone || club !== null || (people.length && (await c.one<{ n: number }>(sql`SELECT COUNT(*) AS n FROM ties WHERE kind = 'follow' AND to_id = ${c.who} AND by_id IN ${list(people)}`))!.n < people.length))) throw no('Only followers can see this lap: ask one of them.')
    if (!people.length && club === null && !anyone) throw no('Choose whom to ask.')
    const ask = text(d.ask, 200, 'Ask one question.')
    await limit(c, 'review-ask', 20, 864e5)
    // Beside another lap and with no corner named: the two where most is lost to it. Laps do not change, so once is enough.
    const about = corners.length || !vs ? [...new Set(corners as number[])] : await comparedHere(c, lap.id, vs.id).then((w) => lostIn(w).slice(0, 2).sort((p, q) => p - q), () => [])
    await c.batch([sql`INSERT INTO review_asks (id, by_id, lap_id, vs_id, ask, corners, club_id, anyone, at) SELECT ${id}, ${c.who}, id, ${vsId}, ${ask}, ${JSON.stringify(about)}, ${club}, ${anyone}, ${c.now} FROM laps WHERE id = ${lap.id} AND visibility = ${lap.visibility} AND gone_at IS NULL ON CONFLICT (id) DO NOTHING`,
      ...people.flatMap((p) => [sql`INSERT INTO review_people (ask_id, user_id) SELECT id, ${p} FROM review_asks WHERE id = ${id} AND by_id = ${c.who} AND at = ${c.now} ON CONFLICT DO NOTHING`, say(c, { to: p, kind: 'review-asked', key: `review-asked:${id}`, data: { ask: id } })])])
    const k = await one(c, id)
    tell(c, [c.who, ...people], { names: NAMES })
    return k
  },
  closeReview: async (c, of: unknown): Promise<void> => {
    need(c)
    const id = idIn(of)
    if (!(await c.run(sql`UPDATE review_asks SET closed_at = COALESCE(closed_at, ${c.now}) WHERE id = ${id} AND by_id = ${c.who}`))) throw (await rows(c, sql`k.id = ${id}`)).length ? mayNot() : lost('That request')
    tell(c, [c.who, ...(await c.all<{ user_id: string }>(sql`SELECT user_id FROM review_people WHERE ask_id = ${id}`)).map((p) => p.user_id)], { names: NAMES })
  },
  sendReview: async (c, of: unknown, v: unknown): Promise<Review> => {
    const me = need(c), [k] = await rows(c, sql`k.id = ${idIn(of)}`), d = only(v, 'key', 'notes', 'first', 'summary', 'spoken', 'sound'), id = keyed('rv', c, d.key)
    if (!k) throw lost('That request')
    // One that was offered is one review: by it a driver's setting could be passed for good, and the day's limit.
    if (k.by_id === c.who || k.closed_at || k.offered) throw new SocialError('forbidden', "That can't be reviewed.")
    if (!corner(d.first)) throw no('Say which corner to work on first.')
    const notes = notesIn(d.notes).map((n, i): ReviewNote => ({ ...n, id: `${id}-${i}` }))
    if (!notes.length && !d.spoken) throw no('Write a note, or answer by voice.')
    const o: Obj | null = d.spoken === undefined ? null : only(d.spoken, 'a', 'b', 'talk'), a = idIn(o?.a), b = idIn(o?.b)
    if (o) {
      const laps = await lapsBy(c, [a, b]), p = laps.get(a), q = laps.get(b)
      if (!p || !q) throw lost('One of the laps')
      if (a === b || (a !== k.lap_id && b !== k.lap_id) || p.track.id !== q.track.id) throw no("That talk can't be used. Record it again.")
    }
    const spoken = await spokenOf(c, o?.talk, d.sound, [a, b]), summary = text(d.summary, 500)
    if (o && !spoken) throw no("That talk can't be used. Record it again.")
    await limit(c, 'review', 40, 36e5)
    const over = spoken && { a, b, talk: spoken.talk } satisfies Over
    await giving(c, `talk:review:${id}`, spoken?.key ? [spoken.key] : [], [sql`INSERT INTO reviews (id, ask_id, by_id, at, notes, first, summary, spoken, sound_key) SELECT ${id}, k.id, ${c.who}, ${c.now}, ${JSON.stringify(notes)}, ${d.first}, ${summary}, ${over && JSON.stringify(over)}, ${spoken?.key} FROM ${ASKS} WHERE k.id = ${k.id} AND k.closed_at IS NULL AND ${seesAsk(c)} ON CONFLICT (id) DO NOTHING`,
      ...(spoken?.key ? [tied(c, 'review', id, spoken)] : []), say(c, { to: k.by_id, kind: 'reviewed', key: `reviewed:${id}`, data: { ask: k.id, review: id } })])
    const x = await c.one<Answer>(sql`SELECT * FROM reviews WHERE id = ${id} AND by_id = ${c.who} AND ask_id = ${k.id} AND gone_at IS NULL`)
    if (!x) { await c.run(unsay(`reviewed:${id}`)); throw new SocialError('forbidden', "That can't be reviewed.") }
    tell(c, [c.who, k.by_id], { names: NAMES })
    return { id, by: me.user, at: x.at, notes: JSON.parse(x.notes) as ReviewNote[], first: x.first, summary: x.summary, ...(x.spoken ? { spoken: JSON.parse(x.spoken) as Over } : {}) }
  },
  /** One's own, put right: what stays as it was keeps its mark ("tried it"), and what is said anew has none. Whoever has it reads that it was changed, and hears of it once more. */
  changeReview: async (c, of: unknown, v: unknown): Promise<ReviewRequest> => {
    need(c)
    const id = idIn(of), asked = only(v, 'notes', 'first', 'summary', 'was'), was = await c.one<Answer & { asker: string; offered: number }>(sql`SELECT v.*, k.by_id AS asker, k.offered FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${seesAsk(c)}`)
    if (!was) throw lost('That review')
    if (was.by_id !== c.who) throw mayNot("That isn't yours to change.")
    if (await c.one(sql`SELECT 1 FROM reviews WHERE id = ${id} AND hidden_at IS NOT NULL`)) throw new SocialError('forbidden', "That can't be changed.")
    if (was.offered) await reach(c, was.asker, 'comments').catch((e) => { throw e instanceof SocialError && e.code === 'forbidden' ? new SocialError('forbidden', "This driver doesn't take reviews from everyone any more.") : e })
    const had = JSON.parse(was.notes) as ReviewNote[], d = (asked.was ? { notes: had.map(({ id: _, ...n }) => n), first: was.first, summary: was.summary, ...meanwhile(asked, { notes: had, first: was.first, summary: was.summary }, { notes: 'the notes', first: 'where to begin', summary: 'the words' }) } : asked) as typeof asked
    if (!corner(d.first)) throw no('Say which corner to work on first.')
    const same = (a: ReviewNote, b: Omit<ReviewNote, 'id'>): boolean => a.kind === b.kind && a.text === b.text && a.atM === b.atM && a.toM === b.toM, notes: ReviewNote[] = []
    // A number no note of it ever had: the marks are by it.
    notesIn(d.notes).forEach((n, i) => { const old = had.find((h) => same(h, n) && !notes.some((x) => x.id === h.id)); notes.push({ ...n, id: old?.id ?? `${id}-${c.now}${String(i).padStart(2, '0')}` }) })
    if (!notes.length && !was.spoken) throw no('Write a note, or take the review back.')
    const summary = text(d.summary, 500)
    if (JSON.stringify(notes) !== was.notes || summary !== was.summary || d.first !== was.first) {
      await limit(c, 'review', 40, 36e5)
      // Only what was read is written over: of two at once the second is told, and nothing is said to be done that is not. That it helped was said of other words, where none of the notes is left.
      const done = sql`EXISTS (SELECT 1 FROM reviews WHERE id = ${id} AND changed_at = ${c.now} AND notes = ${JSON.stringify(notes)})`, [n] = await c.batch([sql`UPDATE reviews SET notes = ${JSON.stringify(notes)}, first = ${d.first}, summary = ${summary}, changed_at = ${c.now} WHERE id = ${id} AND by_id = ${c.who} AND gone_at IS NULL AND hidden_at IS NULL AND notes = ${was.notes} AND summary = ${was.summary} AND first = ${was.first} AND changed_at IS ${was.changed_at}`,
        sql`UPDATE news SET at = ${c.now}, data = json_set(data, '$.changed', 1) WHERE key = ${`reviewed:${id}`} AND ${done}`,
        ...(notes.some((x) => had.some((h) => h.id === x.id)) || was.spoken ? [] : [sql`DELETE FROM marks WHERE what = 'review-helped' AND of_id = ${id} AND ${done}`])])
      if (!n) throw no('It was changed or deleted elsewhere meanwhile. Open it again.')
      tell(c, [c.who, was.asker], { names: NAMES })
    }
    return one(c, was.ask_id)
  },
  /** Of a lap whose driver did not ask (SRV-97.21): who may write under it may write this, and its driver alone reads it. */
  reviewLap: async (c, of: unknown, v: unknown): Promise<ReviewRequest> => {
    need(c)
    const d = only(v, 'key', 'notes', 'first', 'summary'), lap = (await lapsBy(c, [idIn(of)])).get(idIn(of)), rq = keyed('rq', c, d.key), id = keyed('rv', c, d.key)
    if (!lap || lap.source || lap.demo) throw lost('That lap')
    if (lap.mine) throw no('That is your own lap.')
    if (!corner(d.first)) throw no('Say which corner to work on first.')
    const notes = notesIn(d.notes).map((n, i): ReviewNote => ({ ...n, id: `${id}-${i}` })), summary = text(d.summary, 500)
    if (!notes.length) throw no('Write a note.')
    await reach(c, lap.author.id, 'comments').catch((e) => { throw e instanceof SocialError && e.code === 'forbidden' ? new SocialError('forbidden', "This driver doesn't take reviews from everyone.") : e })
    await limit(c, 'review', 40, 36e5)
    await limit(c, 'review-offer', 30, 864e5)
    await c.batch([sql`INSERT INTO review_asks (id, by_id, lap_id, ask, corners, anyone, at, offered) SELECT ${rq}, l.author_id, l.id, '', '[]', 0, ${c.now}, 1 FROM laps l WHERE l.id = ${lap.id} AND ${seesLap(c)} ON CONFLICT (id) DO NOTHING`,
      sql`INSERT INTO review_people (ask_id, user_id) SELECT id, ${c.who} FROM review_asks WHERE id = ${rq} AND offered = 1 ON CONFLICT DO NOTHING`,
      sql`INSERT INTO reviews (id, ask_id, by_id, at, notes, first, summary) SELECT ${id}, id, ${c.who}, ${c.now}, ${JSON.stringify(notes)}, ${d.first}, ${summary} FROM review_asks WHERE id = ${rq} AND offered = 1 ON CONFLICT (id) DO NOTHING`,
      say(c, { to: lap.author.id, kind: 'reviewed', key: `reviewed:${id}`, data: { ask: rq, review: id }, on: sql`EXISTS (SELECT 1 FROM reviews WHERE id = ${id} AND gone_at IS NULL)` })])
    tell(c, [c.who, lap.author.id], { names: NAMES })
    return one(c, rq)
  },
  noteDone: (c, id: unknown, on: unknown = true): Promise<void> => mark(c, 'note-done', id, on),
  markHelped: (c, id: unknown, on: unknown = true): Promise<void> => mark(c, 'review-helped', id, on),
  /** How many drivers said that this one helped them: the same number for every reader. */
  helped: async (c, handle: unknown): Promise<number> => {
    const u = await personAt(c, idIn(handle))
    return u ? (await c.one<{ n: number }>(sql`SELECT COUNT(DISTINCT m.by_id) AS n FROM reviews v JOIN marks m ON m.what = 'review-helped' AND m.of_id = v.id WHERE v.by_id = ${u.id} AND v.gone_at IS NULL AND v.hidden_at IS NULL AND ${stays(new Sql('m.by_id', []))}`))!.n : 0
  },
} satisfies Table
/** All that a review says in words. */
export const wordsOf = (v: { summary: string; notes: string; spoken: string | null }): string => lines(v.summary, ...(JSON.parse(v.notes) as ReviewNote[]).map((n) => n.text), ...spokenIn(v.spoken && JSON.stringify((JSON.parse(v.spoken) as Over).talk)))
/** For people/reports.ts: a review as the reader has it before them. */
export async function reviewAt(c: Ctx, id: string): Promise<{ id: string; by: string; text: string } | null> {
  const v = await c.one<{ id: string; by: string; summary: string; notes: string; spoken: string | null }>(sql`SELECT v.id, v.by_id AS "by", v.summary, v.notes, v.spoken FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND v.gone_at IS NULL AND ${shownOf(c, 'v')} AND ${unblocked(c, new Sql('v.by_id', []))} AND ${stays(new Sql('v.by_id', []))} AND ${seesAsk(c)}`)
  return v && { id: v.id, by: v.by, text: wordsOf(v) }
}

/** One's own review away, with its voice, and back for as long as the clean-up leaves it (cron.ts): `more/undo`. */
export const undo = {
  removeReview: async (c, of: unknown): Promise<void> => {
    need(c)
    const id = idIn(of), v = await c.one<{ by_id: string; asker: string }>(sql`SELECT v.by_id, k.by_id AS asker FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE v.id = ${id} AND v.gone_at IS NULL`)
    if (!v) throw lost('That review')
    // To whoever does not see it there is none (SRV-98).
    if (v.by_id !== c.who) throw (await c.one(sql`SELECT 1 FROM ${ASKS} JOIN reviews v ON v.ask_id = k.id WHERE v.id = ${id} AND ${shownOf(c, 'v')} AND ${seesAsk(c)}`)) ? mayNot("That isn't yours to delete.") : lost('That review')
    await c.batch([sql`UPDATE reviews SET gone_at = ${c.now} WHERE id = ${id} AND by_id = ${c.who} AND gone_at IS NULL`, unsay(`reviewed:${id}`)])
    tell(c, [c.who, v.asker], { names: NAMES })
  },
  restoreReview: async (c, of: unknown): Promise<void> => {
    need(c)
    const id = idIn(of), v = await c.one<{ ask_id: string; asker: string; at: number }>(sql`SELECT v.ask_id, k.by_id AS asker, v.at FROM reviews v JOIN review_asks k ON k.id = v.ask_id WHERE v.id = ${id} AND v.by_id = ${c.who}`)
    if (!v || !(await c.run(sql`UPDATE reviews SET gone_at = NULL WHERE id = ${id} AND by_id = ${c.who} AND (gone_at IS NULL OR gone_at > ${c.now - UNDO_MS})`))) throw lost('That review')
    await c.batch([say(c, { to: v.asker, kind: 'reviewed', key: `reviewed:${id}`, at: v.at, data: { ask: v.ask_id, review: id } })])
    tell(c, [c.who, v.asker], { names: NAMES })
  },
} satisfies Table
