// Activity: what is told, how much is unread. A row of `news` holds ids (src/news.ts); here it becomes what a page shows, by what the reader may see NOW: whose
// lap, words, duel or person is gone, shut or blocked is left out. Everything a page of it needs is asked for at once, a question a kind.
import type { ActivityItem, ActivityPage, User, VehicleClass } from '../../../web/src/social/contracts'
import { lined } from '../../../web/src/boards/lined'
import { placeFor } from '../../../web/src/compare/level'
import { between } from '../between'
import { type Ctx, cursorIn, cursorOf, need, no } from '../ctx'
import { keptIn, peopleOf } from '../dress'
import { tell } from '../live'
import { barred, open, seesLap } from '../see'
import { and, list, sql, Sql } from '../sql'
import { countedIn, standingsIn, toldIn } from './groups'
import { type FilmNotice, filmNoticeOf } from './laps/films'
import { type NoticeData, noticeOf } from './people/reports'
import type { SocialPart } from './table'

const PAGE = 20
/** More are not counted: the page says 99+. */
const COUNTED = 100
interface Row { id: number; kind: ActivityItem['kind']; who_id: string | null; at: number; key: string; data: string }
/** What may stand in a row's data; which of it does depends on the kind. */
type Data = Partial<{ lap: string; by: string; comment: string; analysis: string; duel: string; ask: string; review: string; challenge: string; day: string; thing: string; club: string; off: string; text: string; targetS: number; atM: number; what: string }>
const of = (s: string): Sql => new Sql(s, [])

/** Theirs to hear of: by nobody blocked or shut out; by a muted one only what they did with the reader's own (as the page has it: likes, comments, records). */
const heard = (c: Ctx): Sql => and(sql`n.user_id = ${c.who}`, sql`(n.who_id IS NULL OR n.who_id = ${c.who} OR (n.who_id NOT IN ${barred(c)} AND (n.kind IN ('like', 'comment', 'follow', 'beaten', 'duel-ended') OR n.who_id NOT IN (SELECT to_id FROM ties WHERE kind = 'mute' AND by_id = ${c.who}))))`)

/** `counted`: they are only counted, and whoever did them was asked about with the rows: a person goes with their news, and `unread` leaves out the banned. */
async function dress(c: Ctx, rows: readonly Row[], counted = false): Promise<ActivityItem[]> {
  const all = rows.map((r) => ({ r, d: JSON.parse(r.data) as Data })), ids = (k: keyof Data): string[] => [...new Set(all.flatMap(({ d }) => (typeof d[k] === 'string' ? d[k] as string : [])))]
  /** Nothing is asked where nothing is named. */
  const some = async <T extends { id: string }>(named: string[], q: (l: Sql) => Sql): Promise<Map<string, T>> => new Map((named.length ? await c.all<T>(q(list(named))) : []).map((x) => [x.id, x]))
  const [people, laps, comments, analyses, duels, asks, reviews, challenges, passed, days, clubs] = await Promise.all([
    counted ? new Map(all.flatMap(({ r }) => (r.who_id === null ? [] : [[r.who_id, {} as User] as const]))) : peopleOf(c, all.flatMap(({ r }) => r.who_id ?? [])),
    some<{ id: string; t: string; k: string; s: number; level_s: number | null; open_ms: number | null; caption: string }>([...ids('lap'), ...ids('by')], (l) => sql`SELECT l.id, t.name AS t, l.vehicle_class AS k, l.lap_time_s AS s, l.level_s, l.open_ms, l.caption FROM laps l JOIN tracks t ON t.id = l.track_id WHERE l.id IN ${l} AND ${seesLap(c)}`),
    some<{ id: string; text: string }>(ids('comment'), (l) => sql`SELECT id, text FROM comments WHERE id IN ${l} AND gone_at IS NULL AND hidden_at IS NULL`),
    some<{ id: string; title: string }>(ids('analysis'), (l) => sql`SELECT x.id, x.title FROM analyses x WHERE x.id IN ${l} AND x.hidden_at IS NULL AND ${open(c, of('x.author_id'), of('x.visibility'))}
      AND EXISTS (SELECT 1 FROM laps l WHERE l.id = x.a_id AND ${seesLap(c)}) AND EXISTS (SELECT 1 FROM laps l WHERE l.id = x.b_id AND ${seesLap(c)})`),
    some<{ id: string; answered: number }>(ids('duel'), (l) => sql`SELECT id, (yes IS NOT NULL OR ends_at <= ${c.now}) AS answered FROM duels WHERE id IN ${l} AND (from_id = ${c.who} OR to_id = ${c.who})`),
    some<{ id: string; ask: string }>(ids('ask'), (l) => sql`SELECT x.id, x.ask FROM review_asks x JOIN laps l ON l.id = x.lap_id WHERE x.id IN ${l} AND ${seesLap(c)}`),
    some<{ id: string; summary: string }>(ids('review'), (l) => sql`SELECT id, summary FROM reviews WHERE id IN ${l} AND gone_at IS NULL`),
    ids('challenge').length ? standingsIn(c, ids('challenge')) : new Map<string, never>(),
    countedIn(c, all.flatMap(({ r, d }) => (r.kind === 'passed' && d.challenge && d.by ? [[d.challenge, d.by] as const] : []))),
    some<{ id: string; t: string; there: number | null; no: number | null }>(ids('day'), (l) => sql`SELECT d.id, t.name AS t, p.in_at AS there, p.no_at AS no FROM days d JOIN tracks t ON t.id = d.track_id JOIN day_people p ON p.day_id = d.id AND p.user_id = ${c.who} WHERE d.id IN ${l}`),
    toldIn(c, ids('thing'), ids('club')),
  ])
  const lap = (id?: string) => { const l = id === undefined ? undefined : laps.get(id); return l && { id: l.id, trackName: l.t, vehicleClass: l.k as VehicleClass, lapTimeS: l.s } }
  const by = (id?: string) => { const l = id === undefined ? undefined : laps.get(id); return l && { id: l.id, lapTimeS: l.s } }
  const levels = await lined((by) => new Map(all.flatMap(({ r, d }) => {
    const [a, b] = ['beaten', 'rival', 'passed'].includes(r.kind) ? [d.lap, d.by].map((id) => { const l = laps.get(id ?? ''); return l && { id: l.id, lapTimeS: l.s, ...keptIn(l) } }) : []
    return a && b ? [[d, placeFor(a, b, by(a, b))] as const] : []
  })), between(c)), level = (d: Data) => levels.get(d) ?? {}
  /** What the kind adds; null: its thing is not there, or not theirs. */
  const more = (kind: Row['kind'], d: Data): Partial<ActivityItem> | null => {
    const mine = lap(d.lap), theirs = by(d.by), duel = duels.get(d.duel ?? ''), ch = challenges.get(d.challenge ?? '')
    switch (kind) {
      case 'follow': return {}
      case 'like': return mine ? { lap: mine } : null
      case 'comment': case 'reply': { const x = comments.get(d.comment ?? ''); return mine && x ? { lap: mine, text: x.text } : null }
      case 'mention': { const text = d.comment === undefined ? laps.get(d.lap ?? '')?.caption : comments.get(d.comment)?.text; return mine && text !== undefined ? { lap: mine, text } : null }
      case 'beaten': case 'rival': return mine && theirs ? { lap: mine, by: theirs, ...level(d) } : null
      case 'goal': return mine && d.targetS !== undefined ? { lap: mine, targetS: d.targetS } : null
      case 'reaction': return mine && d.what && d.atM !== undefined ? { lap: mine, text: d.what, place: { atM: d.atM }, open: { kind: 'lap', postId: mine.id, at: { atM: d.atM } } } : null
      case 'analysis': { const x = analyses.get(d.analysis ?? ''); return x ? { text: x.title, open: { kind: 'analysis', id: x.id } } : null }
      case 'review-asked': { const x = asks.get(d.ask ?? ''); return x ? { text: x.ask, open: { kind: 'review', id: x.id } } : null }
      case 'reviewed': { const x = asks.get(d.ask ?? ''), v = reviews.get(d.review ?? ''); return x && v ? { text: v.summary, open: { kind: 'review', id: x.id } } : null }
      case 'duel': { const text = d.text ?? (duel?.answered ? 'answered' : undefined); return duel ? { open: { kind: 'duel', id: duel.id }, ...(text ? { text } : {}) } : null }
      case 'duel-turn': return duel && theirs ? { open: { kind: 'duel', id: duel.id }, by: theirs } : null
      case 'duel-ended': return duel && d.text ? { open: { kind: 'duel', id: duel.id }, text: d.text } : null
      case 'ending': case 'ended': return ch ? { challenge: { id: d.challenge!, title: ch.title }, lap: ch.lap, rank: ch.rank, of: ch.of } : null
      case 'passed': return ch && mine && theirs && passed.has(`${d.challenge} ${theirs.id}`) ? { challenge: { id: d.challenge!, title: ch.title }, lap: mine, by: theirs, ...level(d) } : null
      case 'day': { const x = days.get(d.day ?? ''), text = d.text ?? (x?.there || x?.no ? 'answered' : undefined); return x && (!d.text || x.there) ? { trackName: x.t, href: `#/day/${x.id}`, ...(text ? { text } : {}) } : null }
      case 'club': {
        if (d.off !== undefined) { const club = clubs.clubs.get(d.club ?? ''); return club ? { club: { id: club.id, name: club.name }, trackName: d.off, off: true, href: `#/club/${club.id}` } : null }
        const x = clubs.things.get(d.thing ?? '')
        return !x ? null : x.kind === 'word' ? { club: x.club, text: x.text ?? '', href: `#/club/${x.club.id}` } : x.day && x.track ? { club: x.club, trackName: x.title ?? x.track, on: x.day, href: `#/clubday/${x.club.id}/${encodeURIComponent(x.day)}`, ...(x.time ? { time: x.time } : {}), ...(x.me === undefined ? {} : { answered: true }) } : null
      }
      case 'notice': return 'film' in d ? mine ? { lap: mine, text: filmNoticeOf(d as unknown as FilmNotice), open: { kind: 'lap', postId: mine.id } } : null : { text: noticeOf(d as unknown as NoticeData) }
      default: return null
    }
  }
  return all.flatMap(({ r, d }): ActivityItem[] => { const who = people.get(r.who_id ?? ''), x = who && more(r.kind, d); return x ? [{ id: r.key, kind: r.kind, at: r.at, who: who!, ...x }] : [] })
}

const seenAt = async (c: Ctx): Promise<number> => (await c.one<{ s: number }>(sql`SELECT seen_at AS s FROM users WHERE id = ${c.who}`))?.s ?? 0

export const social = {
  activity: async (c, cursor): Promise<ActivityPage> => {
    if (!c.me) return { items: [], next: null, seenAt: 0 }
    const items: ActivityItem[] = [], was = await seenAt(c)
    let at = cursorIn(cursor, 2)
    // A page of things that are all gone is no page: a few more are read, and then the reader may ask again.
    for (let i = 0; i < 5; i++) {
      const rows = await c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM news n WHERE ${and(heard(c), at && sql`(n.at < ${at[0]} OR (n.at = ${at[0]} AND n.id < ${at[1]}))`)} ORDER BY n.at DESC, n.id DESC LIMIT ${PAGE + 1}`), on = rows.slice(0, PAGE), last = on.at(-1)
      items.push(...(await dress(c, on)))
      if (rows.length <= PAGE || !last) return { items, next: null, seenAt: was }
      at = [last.at, last.id]
      if (items.length >= PAGE / 2) break
    }
    return { items, next: cursorOf(...at!), seenAt: was }
  },
  /** Of those that would be shown: a like of a lap since deleted is no news. */
  unread: async (c) => {
    if (!c.me) return 0
    const rows = await c.all<Row>(sql`SELECT n.id, n.kind, n.who_id, n.at, n.key, n.data FROM news n WHERE ${heard(c)} AND n.who_id NOT IN (SELECT id FROM users WHERE banned_at IS NOT NULL) AND n.at > (SELECT seen_at FROM users WHERE id = ${c.who}) ORDER BY n.at DESC LIMIT ${COUNTED}`)
    return rows.length ? (await dress(c, rows, true)).length : 0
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
