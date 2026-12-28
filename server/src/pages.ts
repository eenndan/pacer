// The long lists of boards a page at a time (SRV-75, `more/boards`): the records of a class, the tracks, and where to pick a lap to compare with. What a page shows is as in the
// whole answers (`recordBook`, `trackPages`), which stay for whoever wants all of it; scripts/try/pages.mjs holds the two together.
import type { LapPost, Page, VehicleClass } from '../../web/src/social/contracts'
import { VEHICLE_CLASSES } from '../../web/src/social/contracts'
import { matches } from '../../web/src/social/maths'
import { classToShow, type RecordsPage, type TrackRow, type WhereRow } from '../../web/src/boards/rows'
import { cursorIn, cursorOf, no, type Ctx } from './ctx'
import { lapsBy } from './dress'
import { classes, unsure } from './held'
import { apartFor, counts, ranks, ranksFor } from './see'
import { traceIn } from './short'
import { and, list, sql } from './sql'
import { byName, recordsNow, seesTrack, trackPagesOf, type BoardId } from './tracks'

const RECORDS = 16, TRACKS = 24, WORDS = 80

/** The records of a class, the newest first: `cls` null is the one the reader sees first. */
export async function recordsPage(c: Ctx, cls: unknown, cursor: unknown): Promise<RecordsPage> {
  if (cls !== null && cls !== undefined && !VEHICLE_CLASSES.includes(cls as VehicleClass)) throw no('There is no such class.')
  const at = cursorIn(cursor as string, 2)
  type Row = { track_id: string; cls: string; at: number; id: string }
  // What is not kept as this reader has it is worked out, and put among the rest: a handful, where somebody is blocked or a lap has just come.
  const others = await c.all<Row>(sql`SELECT track_id, cls, at, holds AS id FROM (${classes(c, undefined, undefined, unsure(c))}) WHERE holds IS NOT NULL`)
  const theirs = sql`(track_id, vehicle_class) NOT IN (${unsure(c)})`
  const there = new Set([...others.map((r) => r.cls), ...(await c.all<{ v: string }>(sql`SELECT k.value AS v FROM json_each(${JSON.stringify(VEHICLE_CLASSES)}) k WHERE EXISTS (SELECT 1 FROM held WHERE vehicle_class = k.value AND ${theirs})`)).map((r) => r.v)])
  const all = VEHICLE_CLASSES.filter((v) => there.has(v)), on = classToShow(all, cls as VehicleClass | null | undefined, c.me?.user.vehicleClass ?? undefined)
  if (!on) return { cls: null, classes: [], items: [], next: null }
  const after = (r: Row): boolean => !at || r.at < Number(at[0]) || (r.at === at[0] && r.id < String(at[1]))
  const rows = [...await c.all<Row>(sql`SELECT track_id, vehicle_class AS cls, at, lap_id AS id FROM held WHERE ${and(sql`vehicle_class = ${on}`, at && sql`at <= ${at[0]} AND (at < ${at[0]} OR lap_id < ${at[1]})`, theirs)} ORDER BY at DESC, lap_id DESC LIMIT ${RECORDS + 1}`),
    ...others.filter((r) => r.cls === on && after(r))].sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
  const some = rows.slice(0, RECORDS), last = some.at(-1), [book, laps, mine] = await Promise.all([
    recordsNow(c, some.map((r): BoardId => [r.track_id, on])), lapsBy(c, some.map((r) => r.id)),
    c.who ? c.all<{ t: string; id: string | null }>(sql`SELECT k.value AS t, (SELECT l.id FROM laps l INDEXED BY laps_own WHERE l.track_id = k.value AND l.vehicle_class = ${on} AND l.author_id = ${c.who} AND ${counts()} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS id FROM json_each(${JSON.stringify(some.map((r) => r.track_id))}) k`) : []])
  const by = new Map(book.map((t) => [t.track.id, t])), own = new Map(mine.map((r) => [r.t, r.id]))
  return { cls: on, classes: all, next: rows.length > RECORDS && last ? cursorOf(last.at, last.id) : null, items: some.flatMap((r) => {
    const t = by.get(r.track_id), post = laps.get(r.id), best = own.get(r.track_id)
    return t ? [{ track: t.track, r: t.classes[0]!, ...(post ? { post } : {}), ...(best ? { mine: best } : {}) }] : []
  }) }
}

interface Named { id: string; name: string; country: string; laps: number }
const named = (c: Ctx): Promise<Named[]> => c.all(sql`SELECT t.id, t.name, t.country, COALESCE(b.laps, 0) AS laps FROM tracks t LEFT JOIN boards b ON b.track_id = t.id AND b.vehicle_class = ''`)
const wordsIn = (q: unknown): string => (typeof q === 'string' ? q.slice(0, WORDS) : '')
/** The reader's quickest lap of any kind, at each of these tracks. */
async function ownAt(c: Ctx, tracks: readonly string[]): Promise<Map<string, TrackRow['best']>> {
  const rows = c.me ? await c.all<{ t: string; id: string; s: number }>(sql`SELECT t, id, s FROM (SELECT l.track_id AS t, l.id, l.lap_time_s AS s, ROW_NUMBER() OVER (PARTITION BY l.track_id ORDER BY l.lap_time_s, l.created_at, l.id) AS n FROM laps l WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL AND +l.track_id IN ${list(tracks)}) WHERE n = 1`) : []
  return new Map(rows.map((r) => [r.t, { id: r.id, lapTimeS: r.s }]))
}
const beenAt = async (c: Ctx): Promise<Set<string>> => new Set(c.me ? (await c.all<{ id: string }>(sql`SELECT DISTINCT l.track_id AS id FROM laps l WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL`)).map((r) => r.id) : [])
/** From `all`, in its order, as many as fill a page and the reader knows of. `key`: what a place in that order is told by. */
async function fill<T>(c: Ctx, all: readonly Named[], after: (t: Named) => boolean, key: (t: Named) => string, row: (ids: readonly string[]) => Promise<Map<string, T>>): Promise<Page<T>> {
  const rest = all.filter(after), items: T[] = []
  let i = 0
  // A track whose laps are not theirs to see is passed over: rarely one in a page.
  while (i < rest.length && items.length < TRACKS) {
    const some = rest.slice(i, i + TRACKS - items.length), got = await row(some.map((t) => t.id))
    i += some.length
    for (const t of some) { const x = got.get(t.id); if (x) items.push(x) }
  }
  return { items, next: i < rest.length ? key(rest[i - 1]!) : null }
}

/** The tracks: those where the reader has a lap, then the others, by name. `q`: of those with it in their name or country. */
export async function tracksPage(c: Ctx, q: unknown, cursor: unknown): Promise<Page<TrackRow>> {
  const words = wordsIn(q), at = cursorIn(cursor as string, 3), [names, been] = await Promise.all([named(c), beenAt(c)]), first = (t: { id: string }): number => (been.has(t.id) ? 0 : 1)
  const order = (a: { id: string; name: string; at?: number }, b: { id: string; name: string; at?: number }): number => (a.at ?? first(a)) - (b.at ?? first(b)) || byName(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const last = at && { at: Number(at[0]), name: String(at[1]), id: String(at[2]) }
  return fill(c, names.filter((t) => matches(`${t.name} ${t.country}`, words) > 0).sort(order), (t) => !last || order(t, last) > 0, (t) => cursorOf(first(t), t.name, t.id), async (ids) => {
    const [pages, bests] = await Promise.all([trackPagesOf(c, ids), ownAt(c, ids)])
    return new Map(pages.map((p) => { const best = bests.get(p.track.id); return [p.track.id, { p, ...(best ? { best } : {}) }] }))
  })
}

/** Where to pick a lap: at the tracks of `friends` (whose laps came by message and are the page's own), where the reader has been, then where the most laps are. */
export async function wherePage(c: Ctx, q: unknown, friends: unknown, cursor: unknown): Promise<Page<WhereRow>> {
  if (friends !== undefined && friends !== null && (!Array.isArray(friends) || friends.length > 500 || friends.some((x) => typeof x !== 'string'))) throw no('That could not be read.')
  const words = wordsIn(q), at = cursorIn(cursor as string, 5), near = new Set((friends as string[] | null | undefined) ?? [])
  const [names, been] = await Promise.all([named(c), beenAt(c)])
  // A lap that only its followers see is in no count that is kept: where there is next to nothing else it is asked for.
  const more = new Set((await c.all<{ id: string }>(sql`SELECT DISTINCT l.track_id AS id FROM laps l INDEXED BY laps_apart WHERE l.track_id IN ${list(names.filter((t) => t.laps < 2).map((t) => t.id))} AND ${apartFor(c)}`)).map((r) => r.id))
  type At = readonly [number, number, number, string, string]
  const place = (t: Named): At => [near.has(t.id) ? 0 : 1, been.has(t.id) ? 0 : 1, -t.laps, t.name, t.id], order = (a: At, b: At): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].localeCompare(b[3]) || (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0)
  const last = at && ([Number(at[0]), Number(at[1]), Number(at[2]), String(at[3]), String(at[4])] as const)
  return fill(c, names.filter((t) => (t.laps > 1 || near.has(t.id) || been.has(t.id) || more.has(t.id)) && matches(`${t.name} ${t.country}`, words) > 0).sort((a, b) => order(place(a), place(b))), (t) => !last || order(place(t), last) > 0, (t) => cursorOf(...place(t)), async (ids) =>
    new Map((await trackPagesOf(c, ids, 0)).flatMap(({ track, laps, drivers }) => (laps > 1 || near.has(track.id) || been.has(track.id) ? [[track.id, { track, laps, drivers, mine: been.has(track.id), friend: near.has(track.id) }] as const] : []))))
}

const ART = 300
/** The lines of these tracks' records, of those that have one; else the outline. */
export async function artOf(c: Ctx, ids: unknown): Promise<Record<string, { x: readonly number[]; y: readonly number[]; speed?: readonly number[] }>> {
  if (!Array.isArray(ids) || ids.length > ART || ids.some((x) => typeof x !== 'string')) throw no('That could not be read.')
  const rows = await c.all<{ id: string; outline: string; trace: string | null }>(sql`SELECT t.id, t.outline, (SELECT d.trace FROM lap_data d WHERE d.lap_id = (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1)) AS trace FROM tracks t WHERE t.id IN ${list(ids as string[])} AND ${seesTrack(c)}`)
  return Object.fromEntries(rows.map((r) => {
    if (r.trace) { const { x, y, speed } = traceIn(r.trace); return [r.id, { x, y, speed }] }
    const o = JSON.parse(r.outline) as [number, number][], all = [...o, ...o.slice(0, 1)]
    return [r.id, { x: all.map((p) => p[0]), y: all.map((p) => p[1]) }]
  }))
}
