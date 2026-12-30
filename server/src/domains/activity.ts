// Activity: what is told, how much is unread. A row of `news` holds ids (src/news.ts); here it becomes what a page shows, by what the reader may see NOW: whose
// lap, words, duel or person is gone, shut or blocked is left out. Everything a page of it needs is asked for at once, a question a kind.
import type { User, ActivityItem, ActivityPage, VehicleClass } from '../../../web/src/social/contracts'
import { lined } from '../../../web/src/boards/lined'
import { OF } from '../../../web/src/social/shelves'
import { placeFor } from '../../../web/src/compare/level'
import { between } from '../between'
import { type Ctx, cursorIn, cursorOf, need, no } from '../ctx'
import { keptIn, peopleOf } from '../dress'
import { tell } from '../live'
import { open, seesLap, unblocked, unmuted } from '../see'
import { and, list, sql, Sql } from '../sql'
import { countedIn, standingsIn } from './groups'
import { clubsIn, postsIn } from './groups/posts'
import { type FilmNotice, filmNoticeOf } from './laps/films'
import { POSTED_MS } from './laps/told'
import { type NoticeData, noticeOf } from './people/reports'
import type { SocialPart } from './table'

const PAGE = 20, DAY = 864e5
/** More are not counted: the page says 99+. */
const COUNTED = 100, FEW = 10
/** Nor is looked for further back than among so many of the newest: of a driver who wants no likes and has 15,000 of them, all were read on every page. */
const AMONG = 3000
interface Row { id: number; kind: ActivityItem['kind']; who_id: string | null; at: number; key: string; data: string }
/** What may stand in a row's data; which of it does depends on the kind. */
type Data = Partial<{ lap: string; by: string; comment: string; analysis: string; duel: string; ask: string; review: string; challenge: string; day: string; post: string; club: string; off: string; had: string; changed: 1; words: 1; laps: 1; text: string; targetS: number; atM: number; what: string; followed: 1 }>
const of = (s: string): Sql => new Sql(s, [])

/** What somebody waits for an answer to stands over the list, and the bell has a mark while it does (SRV-99): it was one of many lines, and gone from the bell at the first look. Not for ever: a duel says itself how long, a day of the club when it is, and the others a month. */
const ASKED = 12, WAITS = 30 * DAY, /** Told since: further back it is not looked for. */ BACK = 100
/** Whether nothing was answered yet, as far as a question can say it cheaply; `waits` says the rest. */
const unanswered = (c: Ctx): Sql => sql`CASE n.kind
  WHEN 'review-asked' THEN n.at > ${c.now - WAITS} AND EXISTS (SELECT 1 FROM review_asks x WHERE x.id = json_extract(n.data, '$.ask') AND x.closed_at IS NULL) AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.ask_id = json_extract(n.data, '$.ask') AND v.by_id = ${c.who} AND v.gone_at IS NULL)
  WHEN 'duel' THEN json_extract(n.data, '$.text') IS NULL AND EXISTS (SELECT 1 FROM duels d WHERE d.id = json_extract(n.data, '$.duel') AND d.yes IS NULL AND d.ends_at > ${c.now})
  WHEN 'day' THEN n.at > ${c.now - WAITS} AND json_extract(n.data, '$.text') IS NULL AND EXISTS (SELECT 1 FROM day_people p WHERE p.day_id = json_extract(n.data, '$.day') AND p.user_id = ${c.who} AND p.in_at IS NULL AND p.no_at IS NULL)
  ELSE EXISTS (SELECT 1 FROM club_posts p WHERE p.id = json_extract(n.data, '$.post') AND p.on_date >= ${new Date(c.now - DAY).toISOString().slice(0, 10)}
    AND NOT EXISTS (SELECT 1 FROM club_answers a WHERE a.post_id = p.id AND a.user_id = ${c.who} AND a.yes IS NOT NULL AND COALESCE(a.on_date, p.on_date) = p.on_date)) END`
const waits = (i: ActivityItem): boolean => (i.kind === 'review-asked' ? !i.done && !i.off : i.kind === 'club' ? !!i.asks : (i.kind === 'duel' || i.kind === 'day') && !i.text)
/** Theirs to hear of: by nobody blocked or shut out; by a muted one only what they did with the reader's own (as the page has it: likes, comments, records). */
const heard = (c: Ctx): Sql => and(sql`n.user_id = ${c.who}`, sql`(n.who_id IS NULL OR n.who_id = ${c.who} OR (${unblocked(c, of('n.who_id'))} AND (n.kind IN ('like', 'comment', 'follow', 'beaten', 'duel-ended') OR ${unmuted(c, of('n.who_id'))})))`)
/** Of a part of Activity they put away nothing is counted (SRV-101); the list has it still, and the page leaves it out or shows it. What they chose is a field of what follows them about (follows.ts), and is looked up once. Nor is anything while they are away, but what staff decided (SRV-99). */
const wanted = (c: Ctx): Sql => sql`(n.kind = 'notice' OR ${c.now} >= COALESCE((SELECT CAST(json_extract(v, '$.v') AS INTEGER) FROM kept WHERE user_id = ${c.who} AND c = 'my-look' AND id = 'away'), 0)) AND instr(COALESCE((SELECT json_extract(v, '$.v') FROM kept WHERE user_id = ${c.who} AND c = 'my-look' AND id = 'quiet'), ''), ${PART}) = 0`
/** The part a kind belongs to. The words are ours, not what somebody typed. */
const PART = of(`CASE n.kind ${Object.entries(OF).map(([kind, part]) => `WHEN '${kind}' THEN '${part}'`).join(' ')} ELSE '-' END`)
/** Who did these, but for those shut out. Whoever is no more has no row here (it goes with them). */
async function present(c: Ctx, rows: readonly Row[]): Promise<Map<string, User>> {
  const ids = [...new Set(rows.flatMap((r) => r.who_id ?? []))]
  // The list of those shut out is short; a look at each person costs three rows. So the list is read where many are named, as far as that is worth it.
  let out = ids.length > FEW ? await c.all<{ id: string }>(sql`SELECT id FROM users WHERE banned_at IS NOT NULL LIMIT ${2 * ids.length + 1}`) : null
  if (!out || out.length > 2 * ids.length) out = await c.all<{ id: string }>(sql`SELECT id FROM users WHERE id IN ${list(ids)} AND +banned_at IS NOT NULL`)
  const shut = new Set(out.map((u) => u.id))
  return new Map(rows.flatMap((r) => (r.who_id !== null && !shut.has(r.who_id) ? [[r.who_id, { id: r.who_id } as User] as const] : [])))
}

/** `who`: those who are there, where they are only counted; else each as a page shows them. */
async function dress(c: Ctx, rows: readonly Row[], who?: Promise<Map<string, User>>): Promise<ActivityItem[]> {
  const all = rows.map((r) => ({ r, d: JSON.parse(r.data) as Data })), ids = (k: keyof Data): string[] => [...new Set(all.flatMap(({ d }) => (typeof d[k] === 'string' ? d[k] as string : [])))]
  /** Nothing is asked where nothing is named. */
  const some = async <T extends { id: string }>(named: string[], q: (l: Sql) => Sql): Promise<Map<string, T>> => new Map((named.length ? await c.all<T>(q(list(named))) : []).map((x) => [x.id, x]))
  const [people, laps, comments, analyses, duels, asks, reviews, challenges, passed, days, told, clubs, shared] = await Promise.all([
    who ?? peopleOf(c, all.flatMap(({ r }) => r.who_id ?? [])),
    some<{ id: string; t: string; k: string; s: number; level_s: number | null; open_ms: number | null; caption: string }>([...ids('lap'), ...ids('by')], (l) => sql`SELECT l.id, t.name AS t, l.vehicle_class AS k, l.lap_time_s AS s, l.level_s, l.open_ms, l.caption FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.id IN ${l} AND ${seesLap(c)}`),
    some<{ id: string; text: string }>(ids('comment'), (l) => sql`SELECT id, text FROM comments WHERE id IN ${l} AND gone_at IS NULL AND hidden_at IS NULL`),
    some<{ id: string; title: string }>(ids('analysis'), (l) => sql`SELECT x.id, x.title FROM analyses x WHERE x.id IN ${l} AND x.hidden_at IS NULL AND ${open(c, of('x.author_id'), of('x.visibility'))}
      AND EXISTS (SELECT 1 FROM laps l WHERE l.id = x.a_id AND ${seesLap(c)}) AND EXISTS (SELECT 1 FROM laps l WHERE l.id = x.b_id AND ${seesLap(c)})`),
    some<{ id: string; answered: number }>(ids('duel'), (l) => sql`SELECT id, (yes IS NOT NULL OR ends_at <= ${c.now}) AS answered FROM duels WHERE id IN ${l} AND (from_id = ${c.who} OR to_id = ${c.who})`),
    some<{ id: string; ask: string; done: number; shut: number; offered: number }>(ids('ask'), (l) => sql`SELECT x.id, x.ask, x.offered, x.closed_at IS NOT NULL AS shut, EXISTS (SELECT 1 FROM reviews WHERE ask_id = x.id AND by_id = ${c.who} AND gone_at IS NULL) AS done FROM review_asks x JOIN laps l ON l.id = x.lap_id WHERE x.id IN ${l} AND ${seesLap(c)}`),
    some<{ id: string; summary: string; notes: string }>(ids('review'), (l) => sql`SELECT id, summary, notes FROM reviews WHERE id IN ${l} AND gone_at IS NULL AND hidden_at IS NULL`),
    ids('challenge').length ? standingsIn(c, ids('challenge')) : new Map<string, never>(),
    countedIn(c, all.flatMap(({ r, d }) => (r.kind === 'passed' && d.challenge && d.by ? [[d.challenge, d.by] as const] : []))),
    some<{ id: string; t: string; there: number | null; no: number | null }>(ids('day'), (l) => sql`SELECT d.id, t.name AS t, p.in_at AS there, p.no_at AS no FROM days d JOIN tracks t ON t.id = d.track_id JOIN day_people p ON p.day_id = d.id AND p.user_id = ${c.who} WHERE d.id IN ${l}`),
    postsIn(c, ids('post'), all.flatMap(({ r, d }) => (r.kind === 'club-answer' && d.post ? [d.post] : [])), all.flatMap(({ d }) => (d.changed && d.post ? [d.post] : []))),
    clubsIn(c, ids('club')),
    // What a driver shared on a day, as the reader may see it now: the last of it, and how many.
    all.some(({ r }) => r.kind === 'posted') ? c.all<{ id: string; n: number; at: number; l: string; t: string; k: string; s: number }>(sql`SELECT x.value ->> 0 AS id, COUNT(*) AS n, MAX(l.created_at) AS at, l.id AS l, t.name AS t, l.vehicle_class AS k, l.lap_time_s AS s
      FROM json_each(${JSON.stringify(all.flatMap(({ r }) => (r.kind === 'posted' ? [[r.key, r.who_id, r.at, r.key.slice('posted:'.length)]] : [])))}) x CROSS JOIN laps l ON l.id IN (SELECT x.value ->> 3 UNION SELECT e.id FROM laps e WHERE e.author_id = x.value ->> 1 AND e.created_at >= x.value ->> 2 AND e.created_at < (x.value ->> 2) + ${POSTED_MS}) JOIN tracks t ON t.id = l.track_id WHERE l.kept_by IS NULL AND l.demo = 0 AND ${seesLap(c)} GROUP BY 1`).then((l) => new Map(l.map((x) => [x.id, x]))) : null,
  ])
  const lap = (id?: string) => { const l = id === undefined ? undefined : laps.get(id); return l && { id: l.id, trackName: l.t, vehicleClass: l.k as VehicleClass, lapTimeS: l.s } }
  const by = (id?: string) => { const l = id === undefined ? undefined : laps.get(id); return l && { id: l.id, lapTimeS: l.s } }
  const levels = await lined((by) => new Map(all.flatMap(({ r, d }) => {
    const [a, b] = ['beaten', 'rival', 'passed'].includes(r.kind) ? [d.lap, d.by].map((id) => { const l = laps.get(id ?? ''); return l && { id: l.id, lapTimeS: l.s, ...keptIn(l) } }) : []
    return a && b ? [[d, placeFor(a, b, by(a, b))] as const] : []
  })), between(c)), level = (d: Data) => levels.get(d) ?? {}
  /** What the kind adds; null: its thing is not there, or not theirs. */
  const more = (kind: Row['kind'], d: Data, key: string): Partial<ActivityItem> | null => {
    const mine = lap(d.lap), theirs = by(d.by), duel = duels.get(d.duel ?? ''), ch = challenges.get(d.challenge ?? '')
    switch (kind) {
      case 'follow': return {}
      case 'like': return mine ? { lap: mine } : null
      case 'comment': case 'reply': { const x = comments.get(d.comment ?? ''); return mine && x ? { lap: mine, text: x.text } : null }
      case 'mention': { const text = d.comment === undefined ? laps.get(d.lap ?? '')?.caption : comments.get(d.comment)?.text; return mine && text !== undefined ? { lap: mine, text } : null }
      case 'beaten': case 'rival': return mine && theirs ? { lap: mine, by: theirs, ...(d.followed ? { followed: true } : {}), ...level(d) } : null
      case 'goal': return mine && d.targetS !== undefined ? { lap: mine, targetS: d.targetS } : null
      case 'reaction': return mine && d.what && d.atM !== undefined ? { lap: mine, text: d.what, place: { atM: d.atM }, open: { kind: 'lap', postId: mine.id, at: { atM: d.atM } } } : null
      case 'analysis': { const x = analyses.get(d.analysis ?? ''); return x ? { text: x.title, open: { kind: 'analysis', id: x.id } } : null }
      case 'review-asked': { const x = asks.get(d.ask ?? ''); return x ? { text: x.ask, open: { kind: 'review', id: x.id }, ...(x.done ? { done: true } : x.shut ? { off: true } : {}) } : null }
      case 'posted': { const x = shared?.get(key); return x ? { lap: { id: x.l, trackName: x.t, vehicleClass: x.k as VehicleClass, lapTimeS: x.s }, of: x.n } : null }
      case 'reviewed': { const x = asks.get(d.ask ?? ''), v = reviews.get(d.review ?? ''); return x && v ? { text: v.summary || (JSON.parse(v.notes) as { text: string }[]).map((n) => n.text).join('\n'), open: { kind: 'review', id: x.id }, ...(x.offered || d.changed ? { review: { ...(x.offered ? { offered: true as const } : {}), ...(d.changed ? { changed: true as const } : {}) } } : {}) } : null }
      case 'duel': { const text = d.text ?? (duel?.answered ? 'answered' : undefined); return duel ? { open: { kind: 'duel', id: duel.id }, ...(text ? { text } : {}) } : null }
      case 'duel-turn': return duel && theirs ? { open: { kind: 'duel', id: duel.id }, by: theirs } : null
      case 'duel-ended': return duel && d.text ? { open: { kind: 'duel', id: duel.id }, text: d.text } : null
      case 'ending': case 'ended': return ch ? { challenge: { id: d.challenge!, title: ch.title }, lap: ch.lap, rank: ch.rank, of: ch.of } : null
      case 'passed': return ch && mine && theirs && passed.has(`${d.challenge} ${theirs.id}`) ? { challenge: { id: d.challenge!, title: ch.title }, lap: mine, by: theirs, ...level(d) } : null
      case 'day': { const x = days.get(d.day ?? ''), text = d.text ?? (x?.there || x?.no ? 'answered' : undefined); return x && (!d.text || x.there) ? { trackName: x.t, href: `#/day/${x.id}`, ...(text ? { text } : {}) } : null }
      case 'club': if (d.off) { const k = clubs.get(d.club ?? ''); return k ? { club: k, on: d.off, off: true, ...(d.had ? { had: d.had } : {}), href: `#/club/${encodeURIComponent(k.id)}?told` } : null } else { const x = told.get(d.post ?? ''); return x ? { text: x.text, ...(x.old ? { old: true } : {}), club: x.club, ...(x.on ? { on: x.on, ...(x.at ? { onAt: x.at } : {}) } : {}), ...(x.on && (d.changed ? x.anew : !x.mine) ? { asks: true } : {}), ...(d.changed ? { changed: { ...(x.was ? { was: x.was } : {}), ...(d.words ? { words: true as const } : {}), ...(d.laps ? { laps: true as const } : {}) }, ...(x.track ? { trackName: x.track } : {}) } : {}), href: `#/club/${encodeURIComponent(x.club.id)}?told=${encodeURIComponent(d.post!)}` } : null }
      case 'club-answer': { const x = told.get(d.post ?? ''); return x?.last ? { who: x.last, club: x.club, of: x.of, ...(x.on ? { on: x.on, ...(x.at ? { onAt: x.at } : {}), yes: x.yes } : {}), href: `#/club/${encodeURIComponent(x.club.id)}?told=${encodeURIComponent(d.post!)}` } : null }
      case 'notice': return 'film' in d ? mine ? { lap: mine, text: filmNoticeOf(d as unknown as FilmNotice, c.zone), open: { kind: 'lap', postId: mine.id } } : null : { text: noticeOf(d as unknown as NoticeData) }
      default: return null
    }
  }
  return all.flatMap(({ r, d }): ActivityItem[] => { const who = people.get(r.who_id ?? ''), x = who && more(r.kind, d, r.key); return x ? [{ id: r.key, kind: r.kind, at: r.at, who: who!, ...x }] : [] })
}

const seenAt = async (c: Ctx): Promise<number> => (await c.one<{ s: number }>(sql`SELECT seen_at AS s FROM users WHERE id = ${c.who}`))?.s ?? 0

/** The newest they have not seen, told since `since`, as a page has it, and how many there are (push.ts). By the rule the bell counts by. */
export async function newest(c: Ctx, since: number): Promise<{ n: number; item: ActivityItem | null }> {
  const rows = await c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM (SELECT * FROM news WHERE user_id = ${c.who} AND at > MAX(${since}, (SELECT seen_at FROM users WHERE id = ${c.who})) ORDER BY at DESC LIMIT ${AMONG}) n WHERE ${heard(c)} AND ${wanted(c)} ORDER BY n.at DESC LIMIT ${COUNTED}`)
  const all = rows.length ? await dress(c, rows) : []
  return { n: all.length, item: all[0] ?? null }
}

export const social = {
  activity: async (c, cursor): Promise<ActivityPage> => {
    if (!c.me) return { items: [], next: null, seenAt: 0 }
    const items: ActivityItem[] = [], waiting: ActivityItem[] = [], was = await seenAt(c), first = (cursor ?? null) === null
    let at = cursorIn(cursor, 2)
    // A page of things that are all gone is no page: a few more are read, and then the reader may ask again.
    for (let i = 0; i < 5; i++) {
      const [rows, asked] = await Promise.all([c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM news n WHERE ${and(heard(c), at && sql`n.at <= ${at[0]} AND (n.at < ${at[0]} OR (n.at = ${at[0]} AND n.id < ${at[1]}))`)} ORDER BY n.at DESC, n.id DESC LIMIT ${PAGE + 1}`),
        first && !i ? c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM (SELECT * FROM news INDEXED BY news_asks WHERE (kind IN ('review-asked', 'duel', 'day') OR json_extract(data, '$.asks') = 1) AND user_id = ${c.who} ORDER BY at DESC LIMIT ${BACK}) n WHERE ${unanswered(c)} AND ${heard(c)} ORDER BY n.at DESC LIMIT ${ASKED}`) : []]), on = rows.slice(0, PAGE), last = on.at(-1)
      // Told once more where they are on the page already: they are the same rows, and are dressed once.
      const here = new Set(on.map((r) => r.id)), all = await dress(c, [...on, ...asked.filter((r) => !here.has(r.id))]), keys = new Set(on.map((r) => r.key)), open = new Set(asked.map((r) => r.key))
      items.push(...all.filter((x) => keys.has(x.id)))
      waiting.push(...all.filter((x) => open.has(x.id) && waits(x)).sort((a, b) => b.at - a.at))
      if (rows.length <= PAGE || !last) return { items, next: null, seenAt: was, ...(waiting.length ? { waiting } : {}) }
      at = [last.at, last.id]
      if (items.length >= PAGE / 2) break
    }
    return { items, next: cursorOf(...at!), seenAt: was, ...(waiting.length ? { waiting } : {}) }
  },
  /** Of those that would be shown: a like of a lap since deleted is no news. */
  unread: async (c) => {
    if (!c.me) return 0
    const rows = await c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM (SELECT * FROM news WHERE user_id = ${c.who} AND at > (SELECT seen_at FROM users WHERE id = ${c.who}) ORDER BY at DESC LIMIT ${AMONG}) n WHERE ${heard(c)} AND ${wanted(c)} ORDER BY n.at DESC LIMIT ${COUNTED}`)
    // It is asked on every page, and no name of them is shown: of who did it, it is enough that they are not shut out.
    return rows.length ? (await dress(c, rows, present(c, rows))).length : 0
  },
  /** Only moves forward, and never past now: what comes later was not read. */
  seen: async (c, at) => {
    const { id } = need(c)
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) throw no('That is no time.')
    if (await c.run(sql`UPDATE users SET seen_at = ${Math.min(at, c.now)} WHERE id = ${id} AND seen_at < ${Math.min(at, c.now)}`)) tell(c, [id], { names: ['activity'] })
  },
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = []
