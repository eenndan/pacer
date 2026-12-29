// A day (SRV-46): everybody's laps of one track on one date (docs/BACKEND-PLAN.md, "A day"). Two kinds: a FOUND one is a view, worked out for this reader from laps they
// may see anyway, kept nowhere and told to nobody; a MADE one has the people who said yes themselves, and no others. Neither opens a lap: every lap goes through `seesLap`.
import { SocialError, Track, User, VehicleClass, Visibility } from '../../../../web/src/social/contracts'
import { DAY_CLOSES_MS, DAY_LATE_MS, DAY_PEOPLE_MAX, DAY_WORDS_MAX, foundDay, type DayCard, type DayNear, type DayPage, type DayWord } from '../../../../web/src/community/types'
import { forHome, forTrack } from '../../../../web/src/days/when'
import { type Ctx, lost, mayNot, need, newId, no } from '../../ctx'
import { laps, peopleOf } from '../../dress'
import { limit } from '../../limit'
import { whoSee } from '../../hears'
import { tell } from '../../live'
import { say, unsay } from '../../news'
import { seesLap, shownOf, stays, unblocked, unmuted } from '../../see'
import { hashOf, secret } from '../../session'
import { list, sql, Sql } from '../../sql'
import { knowsTrack } from '../../tracks'
import type { Table } from '../table'
import { idIn, keyIn, number, obj, on, text } from './given'

const DAY = 864e5, HOUR = 36e5, LOST = 'This day', LISTED = 30, FACES = 5, /** Of one day and track; more are not looked at. */ MOST = 3000, /** Bests with their traces. */ BESTS = 120
const of = (s: string): Sql => new Sql(s, [])
interface Row { id: string; track_id: string; on_date: string; from_at: number; to_at: number }
/** One day at a track. `date`: what it is called, which a lap goes by whose driver said when it was driven (SRV-64). */
interface Span { track: Sql | string; from: Sql | number; to: Sql | number; date: Sql | string }
/** `l` is of that day: driven on it where its driver said so, else posted on it. */
const ofDay = (d: Omit<Span, 'track'>): Sql => sql`(CASE WHEN l.drove_on IS NULL THEN l.created_at >= ${d.from} AND l.created_at < ${d.to} ELSE l.drove_on = ${d.date} END)`
/** The laps of it, each way by its own index. */
const within = (d: Span): Sql => sql`(SELECT id FROM laps WHERE track_id = ${d.track} AND created_at >= ${d.from} AND created_at < ${d.to} AND drove_on IS NULL UNION ALL SELECT id FROM laps WHERE track_id = ${d.track} AND drove_on = ${d.date})`
const spanOf = (d: Row): Span => ({ track: d.track_id, from: d.from_at, to: d.to_at, date: d.on_date })
const SPAN: Span = { track: of('d.track_id'), from: of('d.from_at'), to: of('d.to_at'), date: of('d.on_date') }
/** How the reader stands to it. */
interface Mine { asked_by: string | null; in_at: number | null; no_at: number | null }

/** Those the reader follows who follow them back; nobody blocked, muted or shut out. */
const mutual = (c: Ctx): Sql => sql`(SELECT a.to_id FROM ties a WHERE a.kind = 'follow' AND a.by_id = ${c.who} AND EXISTS (SELECT 1 FROM ties b WHERE b.kind = 'follow' AND b.by_id = a.to_id AND b.to_id = ${c.who})
  AND ${unblocked(c, of('a.to_id'))} AND ${unmuted(c, of('a.to_id'))} AND ${stays(of('a.to_id'))})`
/** A lap somebody drove and shared: not out of a file, not of the demo. */
const driven = of('(l.kept_by IS NULL AND l.demo = 0 AND l.gone_at IS NULL)')
const isIn = (day: Sql, who: Sql): Sql => sql`EXISTS (SELECT 1 FROM day_people WHERE day_id = ${day} AND user_id = ${who} AND in_at IS NOT NULL)`
/** Nobody waits for an answer of theirs any more: whoever asked has left. `p`: a row of day_people. */
const stale = sql`(p.in_at IS NULL AND p.no_at IS NULL AND (p.asked_by IS NULL OR NOT ${isIn(of('p.day_id'), of('p.asked_by'))}))`

// ---- who may open it --------------------------------------------------------------------------------------

/** From one midnight to the next: an hour more or less where the clocks are changed. Only the reader's page knows that. */
const isDay = (from: number, to: number): boolean => Math.abs(to - from - DAY) <= HOUR
/** What an address says: a made day's id, or a track and a midnight. */
function foundAt(id: string): { track: string; from: number; to: number } | null {
  const m = /^(.{1,150}?)~(\d{12,14})(?:~(\d{4}))?$/.exec(id), from = Number(m?.[2]), to = m?.[3] ? from + Number(m[3]) * 6e4 : from + DAY
  return m && isDay(from, to) ? { track: m[1]!, from, to } : null
}
const linkOf = (c: Ctx, day: Sql, hash: string): Sql => sql`SELECT k.by_id FROM day_links k WHERE k.hash = ${hash} AND k.day_id = ${day} AND k.ends_at > ${c.now} AND ${isIn(of('k.day_id'), of('k.by_id'))} AND ${unblocked(c, of('k.by_id'))} AND ${stays(of('k.by_id'))}`
const keyHash = async (key: unknown): Promise<string> => (typeof key === 'string' && /^[\w-]{20,60}$/.test(key) ? hashOf(key) : '')
/** Asked, by somebody who is still in it and not parted from the reader. */
const asked = (c: Ctx): Sql => sql`(p.in_at IS NULL AND p.asked_by IS NOT NULL AND ${unblocked(c, of('p.asked_by'))} AND ${stays(of('p.asked_by'))} AND ${isIn(of('p.day_id'), of('p.asked_by'))})`

/** The day, if it is the reader's to open; to anybody else there is none. `by`: whose word they have for it, where they are not in it. */
async function open(c: Ctx, id: string, key?: unknown): Promise<{ d: Row; me: Mine | null; by: string | null }> {
  const d = await c.one<Row>(sql`SELECT id, track_id, on_date, from_at, to_at FROM days WHERE id = ${id}`)
  if (!d) throw lost(LOST)
  const me = c.me && await c.one<Mine>(sql`SELECT p.asked_by, p.in_at, p.no_at FROM day_people p WHERE p.day_id = ${d.id} AND p.user_id = ${c.who} AND (p.in_at IS NOT NULL OR ${asked(c)})`)
  if (me) return { d, me, by: me.in_at === null ? me.asked_by : null }
  const hash = await keyHash(key), k = hash && await c.one<{ by_id: string }>(linkOf(c, sql`${d.id}`, hash))
  if (!k) throw lost(LOST)
  return { d, me: null, by: k.by_id }
}
async function inside(c: Ctx, id: unknown): Promise<Row> {
  need(c)
  const { d, me } = await open(c, idIn(id))
  if (!me?.in_at) throw mayNot('Say that you were there first.')
  return d
}

// ---- the page ---------------------------------------------------------------------------------------------

type Where = Pick<Track, 'id' | 'name' | 'country' | 'lengthM'>
const wheres = async (c: Ctx, ids: Iterable<string>): Promise<Map<string, Where>> => new Map((await c.all<{ id: string; name: string; country: string; length_m: number }>(sql`SELECT id, name, country, length_m FROM tracks WHERE id IN ${list(new Set(ids))}`)).map((t) => [t.id, { id: t.id, name: t.name, country: t.country, lengthM: t.length_m }]))
const stateAt = (c: Ctx, to: number): DayCard['state'] => (c.now >= to + DAY_CLOSES_MS ? 'over' : 'open')
interface Fact { id: string; author_id: string; s: number; at: number; cls: VehicleClass; cond: string; vis: Visibility; within: number }

/** Laps of the day that the reader may see, by whoever `who` holds for, the quickest first. */
const lapsOf = (c: Ctx, d: Span & { id?: string }, who: Sql): Promise<Fact[]> => c.all<Fact>(sql`WITH w(id) AS (SELECT id FROM ${within(d)}${d.id ? sql` UNION SELECT lap_id FROM day_laps WHERE day_id = ${d.id} AND within = 1` : sql``})
  SELECT l.id, l.author_id, l.lap_time_s AS s, l.created_at AS at, l.vehicle_class AS cls, l.conditions AS cond, l.visibility AS vis, 1 AS within FROM w JOIN laps l ON l.id = w.id
  WHERE l.track_id = ${d.track} AND ${driven} AND ${who} AND ${seesLap(c)}${d.id ? sql` AND NOT EXISTS (SELECT 1 FROM day_laps x WHERE x.day_id = ${d.id} AND x.lap_id = l.id AND x.within = 0)` : sql``} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT ${MOST}`)
async function bestsOf(c: Ctx, all: readonly Fact[]): Promise<DayPage['bests']> {
  const best = new Map<string, string>()
  for (const l of all) { const k = `${l.author_id}|${l.cls}|${l.cond}`; if (!best.has(k)) best.set(k, l.id) }
  return laps(c, [...best.values()].slice(0, BESTS))
}
/** The first is the quickest there; those without a lap come last. */
const inOrder = (people: Map<string, User>, all: readonly Fact[]): User[] => [...new Set([...all.map((l) => l.author_id), ...people.keys()])].flatMap((id) => people.get(id) ?? [])
const dateIn = (v: unknown, from: number): string => {
  // The day has the name its maker's clock gives it: no clock on earth is further than 14 hours from noon's.
  if (typeof v !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(v) || !(Math.abs(Date.parse(v) - from) <= 14 * HOUR)) throw no('That is no day.')
  return v
}
const holds = (date: string, from: number, to: number, l: { at: number; on_day: string | null }): boolean => (l.on_day === null ? l.at >= from && l.at < to : l.on_day === date)
/** A lap that is of the day, or that its driver may put in: posted since, and not said to be of another day. */
const fit = (d: Row): Sql => sql`(CASE WHEN l.drove_on IS NULL THEN l.created_at >= ${d.from_at} AND l.created_at < ${d.to_at + DAY_LATE_MS} ELSE l.drove_on = ${d.on_date} END)`
/** Of a found day: the reader's own calendar is known by its midnight alone. 13 hours on it is that date in Greenwich too, from Hawaii to New Zealand's summer. */
const nameOf = (from: number): string => new Date(from + 13 * HOUR).toISOString().slice(0, 10)

async function found(c: Ctx, at: { track: string; from: number; to: number }): Promise<DayPage> {
  need(c)
  const { to } = at, all = await lapsOf(c, { ...at, date: nameOf(at.from) }, sql`(l.author_id = ${c.who} OR l.author_id IN ${mutual(c)})`)
  // Without a lap of one's own there is no day of one's own.
  if (!all.some((l) => l.author_id === c.who)) throw lost(LOST)
  const [people, tracks, bests] = await Promise.all([peopleOf(c, all.map((l) => l.author_id)), wheres(c, [at.track]), bestsOf(c, all)]), track = tracks.get(at.track)
  if (!track) throw lost(LOST)
  const who = inOrder(people, all)
  return { id: foundDay(at.track, at.from, to), made: false, track, date: nameOf(at.from), from: at.from, to, state: stateAt(c, to), people: who, drivers: who.length, laps: all.length, bests, own: [], askable: [], waiting: [] }
}
async function made(c: Ctx, id: string, key?: unknown): Promise<DayPage> {
  const { d, me, by } = await open(c, id, key), there = me !== null && me.in_at !== null, tracks = await wheres(c, [d.track_id]), track = tracks.get(d.track_id)
  if (!track) throw lost(LOST)
  const [all, members] = await Promise.all([
    lapsOf(c, { id: d.id, ...spanOf(d) }, isIn(sql`${d.id}`, of('l.author_id'))),
    c.all<{ user_id: string; asked_by: string | null; in_at: number | null }>(sql`SELECT user_id, asked_by, in_at FROM day_people WHERE day_id = ${d.id} AND (in_at IS NOT NULL OR no_at IS NULL) ORDER BY in_at, user_id`),
  ])
  const at = members.filter((m) => m.in_at !== null).map((m) => m.user_id), known = await peopleOf(c, [...at, ...members.map((m) => m.user_id), ...(by ? [by] : [])]), drove = new Set(all.map((l) => l.author_id))
  // Who is not in it learns of nobody but whoever asked, and of those whose laps there they may see anyway.
  const seen = new Map(at.flatMap((x) => { const u = known.get(x); return u && (there || drove.has(x) || x === by) ? [[x, u] as const] : [] })), who = inOrder(seen, all), asks = by ? known.get(by) : undefined
  const base = { id: d.id, made: true, track, date: d.on_date, from: d.from_at, to: d.to_at, state: stateAt(c, d.to_at), ...(me ? { me: me.in_at !== null ? 'in' as const : me.no_at !== null ? 'left' as const : 'asked' as const } : {}), ...(asks ? { by: asks } : {}), people: who, drivers: who.length, laps: all.length }
  if (!there) return { ...base, ...(at.length > who.length ? { more: true as const } : {}), bests: await bestsOf(c, all), own: [], askable: [], waiting: [] }
  const [bests, own, friends] = await Promise.all([
    bestsOf(c, all),
    c.all<Fact>(sql`SELECT l.id, l.lap_time_s AS s, l.created_at AS at, l.vehicle_class AS cls, l.visibility AS vis, COALESCE((SELECT within FROM day_laps WHERE day_id = ${d.id} AND lap_id = l.id), ${ofDay(spanOf(d))}) AS within
      FROM laps l WHERE l.author_id = ${c.who} AND l.track_id = ${d.track_id} AND ${fit(d)} AND ${driven} ORDER BY l.created_at DESC LIMIT 60`),
    c.all<{ id: string; there: number }>(sql`SELECT u.to_id AS id, EXISTS (SELECT 1 FROM laps l WHERE l.id IN ${within(spanOf(d))} AND l.author_id = u.to_id AND ${driven} AND ${seesLap(c)}) AS there
      FROM ${mutual(c)} u WHERE NOT EXISTS (SELECT 1 FROM day_people p WHERE p.day_id = ${d.id} AND p.user_id = u.to_id AND NOT ${stale}) ORDER BY there DESC, id LIMIT 100`),
  ])
  const askable = await peopleOf(c, friends.map((f) => f.id))
  return { ...base, bests, own: own.map((l) => ({ id: l.id, lapTimeS: l.s, at: l.at, vehicleClass: l.cls, within: !!l.within, visibility: l.vis })), askable: friends.flatMap((f) => { const user = askable.get(f.id); return user ? [{ user, there: !!f.there }] : [] }),
    // Whom others asked is theirs to know.
    waiting: members.flatMap((m) => (m.in_at === null && m.asked_by === c.who ? known.get(m.user_id) ?? [] : [])) }
}
const page = (c: Ctx, id: string, key?: unknown): Promise<DayPage> => { const f = foundAt(id); return f ? found(c, f) : made(c, id, key) }

// ---- the list ---------------------------------------------------------------------------------------------

/** Made ones that the reader is in or asked to, and those the reader has a lap of, found with others or alone: `starts` are the reader's own midnights, the last few weeks'.
 *  `track`: there alone; `since`: none that ended before. */
async function listed(c: Ctx, starts: readonly number[], { track, since }: { track?: string; since?: number } = {}): Promise<DayCard[]> {
  const rows = await c.all<Row & Mine>(sql`SELECT d.id, d.track_id, d.on_date, d.from_at, d.to_at, p.asked_by, p.in_at, p.no_at FROM day_people p JOIN days d ON d.id = p.day_id WHERE p.user_id = ${c.who} AND (p.in_at IS NOT NULL OR (p.no_at IS NULL AND ${asked(c)}))${track === undefined ? sql`` : sql` AND d.track_id = ${track}`}${since === undefined ? sql`` : sql` AND d.to_at > ${since}`} ORDER BY d.from_at DESC, d.id LIMIT ${LISTED}`)
  const first = starts[0], own = first === undefined ? [] : await c.all<{ track_id: string; at: number; on_day: string | null }>(sql`SELECT l.track_id, l.created_at AS at, l.drove_on AS on_day FROM laps l WHERE l.id IN (SELECT id FROM laps WHERE author_id = ${c.who} AND created_at >= ${first} AND drove_on IS NULL UNION ALL SELECT id FROM laps WHERE author_id = ${c.who} AND drove_on >= ${nameOf(first)})${track === undefined ? sql`` : sql` AND l.track_id = ${track}`} AND ${driven} ORDER BY l.created_at DESC LIMIT 1000`)
  const pairs = new Map<string, [string, number, number, string]>(), names = starts.map(nameOf)
  for (const l of own) { const i = l.on_day === null ? starts.findLastIndex((s) => s <= l.at) : names.indexOf(l.on_day), from = starts[i], next = starts[i + 1], to = from !== undefined && next !== undefined && isDay(from, next) ? next : (from ?? 0) + DAY; if (from !== undefined && (l.on_day !== null || l.at < to) && !rows.some((r) => r.track_id === l.track_id && holds(r.on_date, r.from_at, r.to_at, l))) pairs.set(foundDay(l.track_id, from, to), [l.track_id, from, to, names[i]!]) }
  const near = [...pairs.values()].slice(0, LISTED), [with_, there] = await Promise.all([
    near.length ? c.all<{ track: string; from_at: number; who: string }>(sql`WITH m AS MATERIALIZED (SELECT to_id FROM ${mutual(c)}) SELECT j.value ->> 0 AS track, j.value ->> 1 AS from_at, l.author_id AS who FROM json_each(${JSON.stringify(near)}) j CROSS JOIN laps l ON l.id IN ${within({ track: of('j.value ->> 0'), from: of('j.value ->> 1'), to: of('j.value ->> 2'), date: of('j.value ->> 3') })}
      WHERE l.author_id IN (SELECT to_id FROM m) AND ${driven} AND ${seesLap(c)} GROUP BY 1, 2, 3 ORDER BY MIN(l.lap_time_s)`) : [],
    rows.length ? c.all<{ day_id: string; user_id: string }>(sql`SELECT day_id, user_id FROM day_people WHERE in_at IS NOT NULL AND day_id IN ${list(rows.filter((r) => r.in_at !== null).map((r) => r.id))} ORDER BY in_at, user_id`) : [],
  ])
  const [people, tracks] = await Promise.all([peopleOf(c, [c.who, ...with_.map((w) => w.who), ...there.map((t) => t.user_id), ...rows.flatMap((r) => r.asked_by ?? [])]), wheres(c, [...rows.map((r) => r.track_id), ...near.map((n) => n[0])])])
  const known = (ids: readonly string[]): User[] => ids.flatMap((id) => people.get(id) ?? [])
  const cards = rows.flatMap((r): DayCard[] => {
    const track = tracks.get(r.track_id), by = r.in_at === null ? people.get(r.asked_by ?? '') : undefined, who = known(r.in_at === null ? [r.asked_by ?? ''] : there.filter((t) => t.day_id === r.id).map((t) => t.user_id))
    return track ? [{ id: r.id, made: true, track, date: r.on_date, from: r.from_at, to: r.to_at, state: stateAt(c, r.to_at), me: r.in_at === null ? 'asked' : 'in', ...(by ? { by } : {}), people: who.slice(0, FACES), drivers: who.length }] : []
  })
  for (const [t, from, to] of near) {
    const others = with_.filter((w) => w.track === t && w.from_at === from).map((w) => w.who), track = tracks.get(t), who = known([c.who, ...others])
    if (track && who.length) cards.push({ id: foundDay(t, from, to), made: false, track, date: nameOf(from), from, to, state: stateAt(c, to), people: who.slice(0, FACES), drivers: who.length })
  }
  return cards.sort((a, b) => Number(b.me === 'asked') - Number(a.me === 'asked') || b.from - a.from || (a.id < b.id ? 1 : -1))
}

/** The day that has this lap, as far as the reader knows of both: one they are in, one they are asked to, one their own lap could still be put in, one that is found. */
async function withLap(c: Ctx, starts: readonly number[], id: string): Promise<DayNear | null> {
  const l = await c.one<{ track_id: string; author_id: string; at: number; on_day: string | null }>(sql`SELECT l.track_id, l.author_id, l.created_at AS at, l.drove_on AS on_day FROM laps l WHERE l.id = ${id} AND ${driven} AND ${seesLap(c)}`)
  if (!l) return null
  const all = await listed(c, starts, { track: l.track_id }), made = all.filter((d) => d.made), own = l.author_id === c.who, held = (d: DayCard): boolean => holds(d.date, d.from, d.to, l)
  const put = made.length ? await c.all<{ id: string; there: number; within: number | null; mine: number }>(sql`SELECT d.id, ${isIn(of('d.id'), sql`${l.author_id}`)} AS there, (SELECT within FROM day_laps WHERE day_id = d.id AND lap_id = ${id}) AS within,
    EXISTS (SELECT 1 FROM laps l WHERE l.author_id = ${c.who} AND l.track_id = d.track_id AND ${driven} AND COALESCE((SELECT within FROM day_laps WHERE day_id = d.id AND lap_id = l.id), ${ofDay(SPAN)})) AS mine FROM days d WHERE d.id IN ${list(made.map((d) => d.id))}`) : []
  const at = new Map(put.map((x) => [x.id, x])), has = (d: DayCard): boolean => { const x = at.get(d.id); return !!x?.there && (x.within === null ? held(d) : !!x.within) }
  const is = made.find(has) ?? (own ? made.find((d) => d.me === 'asked' && held(d)) : undefined)
  if (is) return is
  const fits = own && made.find((d) => { const x = at.get(d.id)!; return d.me === 'in' && !x.mine && x.within === null && l.on_day === null && l.at >= d.to && l.at < d.to + DAY_LATE_MS })
  if (fits) return { ...fits, fits: true }
  const found = all.find((d) => !d.made && d.drivers > 1 && held(d))
  return found && (own || await c.one(sql`SELECT 1 WHERE ${l.author_id} IN ${mutual(c)}`)) ? found : null
}

/** Everybody in it who is not parted from the one who does this: their open pages read it again. */
async function told(c: Ctx, day: string, ...more: string[]): Promise<void> { tell(c, [c.who, ...more, ...(await c.all<{ user_id: string }>(sql`SELECT user_id FROM day_people p WHERE day_id = ${day} AND in_at IS NOT NULL AND ${unblocked(c, of('p.user_id'))}`)).map((r) => r.user_id)], { names: ['days'] }) }

/** The reader's midnights, the first first; the last may be the one to come. */
const startsIn = (c: Ctx, starts: unknown): number[] => {
  if (!Array.isArray(starts) || starts.length > 62 || starts.some((x, i) => typeof x !== 'number' || !Number.isInteger(x) || x < 0 || x > c.now + 2 * DAY || (i > 0 && x <= (starts[i - 1] as number)))) throw no('That could not be read.')
  return starts as number[]
}
export const days = {
  days: async (c, starts: unknown): Promise<DayCard[]> => { const all = startsIn(c, starts); return c.me ? listed(c, all) : [] },
  /** The one day to tell of where the reader is: on a lap, at a track, or on Home, which has none that is over. Asking tells nobody. */
  dayNear: async (c, starts: unknown, at: unknown): Promise<DayNear | null> => {
    const all = startsIn(c, starts), o = obj(at, 'lap', 'track'), track = o.track === undefined ? undefined : idIn(o.track)
    if (o.lap !== undefined) { const id = idIn(o.lap); return c.me ? withLap(c, all, id) : null }
    if (!c.me) return null
    return track === undefined ? forHome(await listed(c, all.slice(-5), { since: c.now - DAY_CLOSES_MS })) : forTrack(await listed(c, all, { track }))
  },
  day: (c, id: unknown, key?: unknown): Promise<DayPage> => page(c, idIn(id), key),
  /** Made of a day the reader has a lap of. Twice it is the same one: at a track one is in one day at a time. The next one may begin within it: after
   *  a night of 23 hours, or where its maker's clock is another (SRV-52). */
  makeDay: async (c, draft: unknown): Promise<DayPage> => {
    const me = need(c), d = obj(draft, 'key', 'trackId', 'from', 'to', 'date'), from = Math.round(number(d.from, c.now - 400 * DAY, c.now, 'That is no day.')), to = d.to === undefined ? from + DAY : Math.round(number(d.to, from + DAY - HOUR, from + DAY + HOUR, 'That is no day.')), date = dateIn(d.date, from), track = idIn(d.trackId), key = keyIn(d.key), id = newId('dy', c, key)
    if (!(await knowsTrack(c, track))) throw lost('That track')
    await limit(c, 'day', 30, DAY)
    const has = (): Promise<{ id: string } | null> => c.one<{ id: string }>(sql`SELECT d.id FROM day_people p JOIN days d ON d.id = p.day_id WHERE p.user_id = ${me.id} AND p.in_at IS NOT NULL AND d.track_id = ${track} AND ABS(d.from_at - ${from}) < ${DAY / 2} ORDER BY ABS(d.from_at - ${from}) LIMIT 1`)
    const [n] = await c.batch([
      sql`INSERT INTO days (id, track_id, on_date, from_at, to_at, made_by, made_at) SELECT ${id}, ${track}, ${date}, ${from}, ${to}, ${me.id}, ${c.now} WHERE EXISTS (SELECT 1 FROM laps l WHERE l.author_id = ${me.id} AND l.track_id = ${track} AND ${ofDay({ from, to, date })} AND ${driven})
        AND NOT EXISTS (SELECT 1 FROM day_people p JOIN days d ON d.id = p.day_id WHERE p.user_id = ${me.id} AND p.in_at IS NOT NULL AND d.track_id = ${track} AND ABS(d.from_at - ${from}) < ${DAY / 2}) ON CONFLICT (id) DO NOTHING`,
      sql`INSERT INTO day_people (day_id, user_id, asked_at, in_at) SELECT id, ${me.id}, ${c.now}, ${c.now} FROM days WHERE id = ${id} AND made_by = ${me.id} ON CONFLICT DO NOTHING`,
    ])
    const is = n ? { id } : await has()
    if (!is) throw no('Share a lap of that day first.')
    if (n) tell(c, [me.id], { names: ['days'] })
    return made(c, is.id)
  },
  /** One's own yes, or no; no is also how one leaves. `key`: out of a link. */
  joinDay: async (c, id: unknown, yes: unknown = true, key?: unknown): Promise<DayPage | null> => {
    const me = need(c), is = on(yes), day = idIn(id), hash = await keyHash(key)
    // A no asked again: whoever has left sees the day no more, nor whether there is one.
    const at = await open(c, day, key).catch((e: unknown) => { if (!is && e instanceof SocialError && e.code === 'not-found') return null; throw e })
    if (!at) return null
    const { d, me: was, by } = at
    if (is) {
      if (was?.in_at) return made(c, d.id)
      await limit(c, 'day-in', 60, DAY)
      // Looked at again in the statement: whoever asked may have left, or the last place be taken, at this moment.
      const may = sql`(EXISTS (SELECT 1 FROM day_people p WHERE p.day_id = ${d.id} AND p.user_id = ${me.id} AND ${asked(c)}) OR EXISTS (${linkOf(c, sql`${d.id}`, hash)}))`
      const [n] = await c.batch([
        sql`INSERT INTO day_people (day_id, user_id, asked_by, asked_at, in_at) SELECT d.id, ${me.id}, ${by}, ${c.now}, ${c.now} FROM days d WHERE d.id = ${d.id} AND ${may} AND (SELECT COUNT(*) FROM day_people WHERE day_id = ${d.id} AND in_at IS NOT NULL) < ${DAY_PEOPLE_MAX}
          ON CONFLICT (day_id, user_id) DO UPDATE SET in_at = excluded.in_at, no_at = NULL, asked_by = excluded.asked_by WHERE in_at IS NULL`,
        ...(by ? [say(c, { to: by, kind: 'day', key: `day-in:${d.id}:${me.id}`, data: { day: d.id, text: 'in' }, on: isIn(sql`${d.id}`, sql`${me.id}`) })] : []),
      ])
      if (!n && !(await c.one(sql`SELECT 1 WHERE ${isIn(sql`${d.id}`, sql`${me.id}`)}`))) { await open(c, day, key); throw no(`${DAY_PEOPLE_MAX} are in it already: that is as many as there can be.`) }
      await told(c, d.id)
      tell(c, [me.id], { names: ['activity'] })
      return made(c, d.id)
    }
    // Where nobody asked them there is nothing to say no to.
    if (!was) return null
    await c.batch([
      sql`DELETE FROM day_links WHERE day_id = ${d.id} AND by_id = ${me.id}`, sql`DELETE FROM day_words WHERE day_id = ${d.id} AND by_id = ${me.id}`,
      sql`DELETE FROM day_laps WHERE day_id = ${d.id} AND lap_id IN (SELECT lap_id FROM day_laps x JOIN laps l ON l.id = x.lap_id WHERE x.day_id = ${d.id} AND l.author_id = ${me.id})`,
      sql`DELETE FROM news WHERE user_id = ${me.id} AND key IN (${`day:${d.id}`}, ${`day-over:${d.id}`})`, unsay(`day-in:${d.id}:${me.id}`),
      // Whom they asked and who has not answered: there is nobody any more who asks.
      sql`DELETE FROM news WHERE key = ${`day:${d.id}`} AND who_id = ${me.id}`, sql`DELETE FROM day_people WHERE day_id = ${d.id} AND asked_by = ${me.id} AND in_at IS NULL AND no_at IS NULL`,
      // Last: with the last one in it the day itself goes.
      sql`UPDATE day_people SET in_at = NULL, no_at = ${c.now} WHERE day_id = ${d.id} AND user_id = ${me.id}`,
    ])
    await told(c, d.id)
    tell(c, [me.id], { names: ['activity'] })
    return null
  },
  /** "Were you there too?", to those who follow the reader back. Said once: whoever was asked already, or said no, hears nothing. */
  askToDay: async (c, id: unknown, handles: unknown): Promise<DayPage> => {
    const d = await inside(c, id)
    if (!Array.isArray(handles) || !handles.length || handles.length > 20) throw no('Pick whom to ask, twenty at most.')
    const names = [...new Set(handles.map((h) => idIn(h).toLowerCase()))], who = await c.all<{ id: string }>(sql`SELECT u.id FROM users u WHERE u.handle IN ${list(names)} AND u.id IN ${mutual(c)}`)
    if (who.length < names.length) throw no('Only somebody you follow who follows you can be asked. For others there is the link.')
    await limit(c, 'day-ask', 30, HOUR)
    await c.batch([sql`DELETE FROM day_people AS p WHERE p.day_id = ${d.id} AND ${stale}`, ...who.flatMap((u) => [
      say(c, { to: u.id, kind: 'day', key: `day:${d.id}`, data: { day: d.id }, on: sql`NOT EXISTS (SELECT 1 FROM day_people WHERE day_id = ${d.id} AND user_id = ${u.id}) AND ${isIn(sql`${d.id}`, sql`${c.who}`)}` }),
      sql`INSERT INTO day_people (day_id, user_id, asked_by, asked_at) SELECT ${d.id}, ${u.id}, ${c.who}, ${c.now} WHERE ${isIn(sql`${d.id}`, sql`${c.who}`)} AND (SELECT COUNT(*) FROM day_people WHERE day_id = ${d.id}) < ${4 * DAY_PEOPLE_MAX} ON CONFLICT DO NOTHING`,
    ])])
    tell(c, [c.who, ...who.map((u) => u.id)], { names: ['days'] })
    return made(c, d.id)
  },
  /** A secret for a link, shown this once. */
  dayLink: async (c, id: unknown): Promise<{ key: string; until: number }> => {
    const d = await inside(c, id), key = secret(18), until = c.now + 30 * DAY
    await limit(c, 'day-link', 20, DAY)
    await c.run(sql`INSERT INTO day_links (hash, day_id, by_id, ends_at) SELECT ${await hashOf(key)}, ${d.id}, ${c.who}, ${until} WHERE ${isIn(sql`${d.id}`, sql`${c.who}`)}`)
    return { key, until }
  },
  /** One's own lap at that track, of that day or shared up to DAY_LATE_MS after it, in or out. */
  putInDay: async (c, id: unknown, lap: unknown, within: unknown): Promise<DayPage> => {
    const d = await inside(c, id), is = on(within)
    const n = await c.run(sql`INSERT INTO day_laps (day_id, lap_id, within) SELECT ${d.id}, l.id, ${is} FROM laps l WHERE l.id = ${idIn(lap)} AND l.author_id = ${c.who} AND l.track_id = ${d.track_id} AND ${fit(d)} AND ${driven} AND ${isIn(sql`${d.id}`, sql`${c.who}`)}
      ON CONFLICT (day_id, lap_id) DO UPDATE SET within = excluded.within`)
    if (!n) throw lost('That lap')
    const there = (await c.all<{ user_id: string }>(sql`SELECT user_id FROM day_people WHERE day_id = ${d.id} AND in_at IS NOT NULL`)).map((r) => r.user_id)
    tell(c, [c.who, ...await whoSee(c, idIn(lap), there)], { names: ['days'] })
    return made(c, d.id)
  },
  /** The last few hundred words, the oldest first; for who is in it. */
  dayTalk: async (c, id: unknown): Promise<DayWord[]> => {
    const d = await inside(c, id), rows = await c.all<{ id: string; by_id: string; text: string; at: number }>(sql`SELECT w.id, w.by_id, w.text, w.at FROM day_words w WHERE w.day_id = ${d.id} AND ${shownOf(c, 'w')} AND ${unmuted(c, of('w.by_id'))} ORDER BY w.at DESC, w.id LIMIT 300`), people = await peopleOf(c, rows.map((r) => r.by_id))
    return rows.reverse().flatMap((w) => { const author = people.get(w.by_id); return author ? [{ id: w.id, author, text: w.text, at: w.at, ...(w.by_id === c.who ? { mine: true } : {}) }] : [] })
  },
  /** `key`: the same words asked again are said once. */
  sayInDay: async (c, id: unknown, said: unknown, key?: unknown): Promise<void> => {
    const d = await inside(c, id), line = text(said, DAY_WORDS_MAX, 'Write something first.'), its = keyIn(key), word = newId('dw', c, its)
    if (its && await c.one(sql`SELECT 1 FROM day_words WHERE id = ${word}`)) return
    await limit(c, 'message', 60, 6e4)
    await c.run(sql`INSERT INTO day_words (id, day_id, by_id, text, at) SELECT ${word}, ${d.id}, ${c.who}, ${line}, ${c.now} WHERE ${isIn(sql`${d.id}`, sql`${c.who}`)} ON CONFLICT (id) DO NOTHING`)
    await told(c, d.id)
  },
  /** One's own words alone. */
  unsayInDay: async (c, word: unknown): Promise<void> => {
    need(c)
    const w = await c.one<{ day_id: string }>(sql`DELETE FROM day_words WHERE id = ${idIn(word)} AND by_id = ${c.who} RETURNING day_id`)
    if (!w) throw lost('That')
    await told(c, w.day_id)
  },
} satisfies Table

/** For people/reports.ts: words as somebody who is in that day has them before them. */
export async function saidInDay(c: Ctx, id: string): Promise<{ id: string; by: string; text: string } | null> {
  const w = await c.one<{ id: string; day_id: string; by: string; text: string }>(sql`SELECT w.id, w.day_id, w.by_id AS "by", w.text FROM day_words w WHERE w.id = ${id} AND ${shownOf(c, 'w')} AND ${unmuted(c, of('w.by_id'))} AND ${stays(of('w.by_id'))}`)
  return w && await inside(c, w.day_id).then(() => w, () => null)
}

/** What the clean-up does: links that ended go, and everybody in a day that is over hears it once. */
export async function close(c: Ctx): Promise<void> {
  await c.run(sql`DELETE FROM day_links WHERE ends_at < ${c.now}`)
  const due = (await c.all<{ id: string }>(sql`SELECT id FROM days WHERE told = 0 AND to_at <= ${c.now - DAY_CLOSES_MS} ORDER BY to_at LIMIT 50`)).map((r) => r.id)
  if (!due.length) return
  const who = await c.all<{ user_id: string }>(sql`SELECT DISTINCT user_id FROM day_people WHERE in_at IS NOT NULL AND day_id IN ${list(due)}`)
  await c.batch([
    // Alone in it there is nothing to sum up.
    sql`INSERT INTO news (user_id, kind, who_id, at, key, data) SELECT p.user_id, 'day', p.user_id, d.to_at + ${DAY_CLOSES_MS}, 'day-over:' || d.id, json_object('day', d.id, 'text', 'over') FROM days d JOIN day_people p ON p.day_id = d.id AND p.in_at IS NOT NULL
      WHERE d.told = 0 AND d.id IN ${list(due)} AND (SELECT COUNT(*) FROM day_people q WHERE q.day_id = d.id AND q.in_at IS NOT NULL) > 1 ON CONFLICT (user_id, key) DO NOTHING`,
    sql`UPDATE days SET told = 1 WHERE id IN ${list(due)}`,
  ])
  tell(c, who.map((w) => w.user_id), { names: ['days', 'activity'] })
}
