// The long lists of boards, a page at a time (SRV-75). Here everything is in this browser and is cut into pages; online the server is asked for each (web/online/boardPages.ts).
import type { ArtLine } from '../kit/TrackArt'
import { lapsOf } from '../community/reader'
import { api } from '../social/api'
import { VEHICLE_CLASSES, type LapPost, type Page, type VehicleClass } from '../social/contracts'
import { plain } from '../social/maths'
import { pageArt } from './lines'
import { classToShow, type RecordsPage, type TrackRow, type WhereRow } from './rows'

const RECORDS = 16, TRACKS = 24
/** The cursor says how many went before. */
function cut<T>(all: readonly T[], cursor: string | null, size: number): Page<T> {
  const from = Number(cursor) || 0, end = from + size
  return { items: all.slice(from, end), next: end < all.length ? String(end) : null }
}
/** The records of a class, the newest first; null: of the class the reader sees first. */
export async function recordsPage(picked: VehicleClass | null, cursor: string | null): Promise<RecordsPage> {
  const [book, me] = await Promise.all([api.recordBook(), api.me()]), classes = VEHICLE_CLASSES.filter((c) => book.some((t) => t.classes.some((r) => r.vehicleClass === c))), cls = classToShow(classes, picked, me?.vehicleClass)
  const { items, next } = cut(book.flatMap(({ track, classes: all }) => all.filter((r) => r.vehicleClass === cls).map((r) => ({ track, r }))).sort((a, b) => b.r.lap.createdAt - a.r.lap.createdAt), cursor, RECORDS)
  const posts = await lapsOf(items.map((x) => x.r.lap.id)), mine = await Promise.all(items.map(async (x) => (me ? (await api.myLaps(x.track.id, { ranked: true })).find((p) => p.vehicleClass === cls)?.id : undefined)))
  return { cls, classes, next, items: items.map((x, i) => ({ ...x, post: posts.get(x.r.lap.id), mine: mine[i] })) }
}
const has = (t: { name: string; country: string }, q: string): boolean => plain(`${t.name} ${t.country}`).includes(plain(q))
const bestAt = async (id: string): Promise<LapPost | undefined> => (await api.myLaps(id, { limit: 1 }))[0]
/** The tracks: where the reader has a lap first, then by name; of those with `q` in their name or country. */
export async function tracksPage(q: string, cursor: string | null): Promise<Page<TrackRow>> {
  const all = await Promise.all((await api.trackPages()).filter((p) => has(p.track, q)).map(async (p) => ({ p, best: await bestAt(p.track.id) })))
  return cut(all.sort((a, b) => Number(!a.best) - Number(!b.best)), cursor, TRACKS)
}
/** Where a lap can be picked: at the tracks of `friends` first, then where the reader has one, then where the most are. */
export async function wherePage(q: string, friends: readonly string[], cursor: string | null): Promise<Page<WhereRow>> {
  const all = await Promise.all((await api.trackPages()).filter((p) => has(p.track, q)).map(async ({ track, laps, drivers }) => ({ track, laps, drivers, mine: !!(await bestAt(track.id).catch(() => undefined)), friend: friends.includes(track.id) })))
  return cut(all.filter((x) => x.laps > 1 || x.mine || x.friend).sort((a, b) => Number(b.friend) - Number(a.friend) || Number(b.mine) - Number(a.mine) || b.laps - a.laps), cursor, TRACKS)
}
/** The lines of these tracks, by id. */
export async function artOf(ids: readonly string[]): Promise<Record<string, ArtLine>> {
  return Object.fromEntries((await api.trackPages()).filter((p) => ids.includes(p.track.id)).map((p) => [p.track.id, pageArt(p)]))
}
