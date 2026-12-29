// The library's reading of this browser's store (WEB-127): which recordings are kept, what each one's cached Session says of
// it beyond its record, whether its files can still be had, and what was shared from it. Nothing here asks for a permission or reads a video.

import { ownFilm, sweepFilms } from '../store/ownFilm'
import type { Lap, Session } from '../contracts'
import { change, get, getAll, gets, write } from '../store/db'
import { type CachedSession, type SessionRecord, type Sum, hasHandles, listSessions, setCount, trackAt, unsure } from '../store/sessions'
import type { LapPost, LapTrace } from './contracts'
import { shapeOf } from './layouts'
import { type From, tokenOf } from './mine'
import type { PbSession } from '../analysis/pbChart'
import { figuresOf } from '../store/figures'
import { traceOfLap } from './fromSession'

type Lib = NonNullable<SessionRecord['lib']>

/** The bytes a value takes in the store, near enough: its arrays, and its text. */
export function bytesOf(v: unknown): number {
  if (typeof v === 'string') return 2 * v.length
  if (!v || typeof v !== 'object') return 8
  if (ArrayBuffer.isView(v)) return v.byteLength
  return Object.values(v).reduce((n: number, x) => n + bytesOf(x), 0)
}

export const bestOf = (s: Session): Lap | undefined => s.laps.find((l) => l.n === s.summary.fastestN) ?? s.laps.find((l) => l.valid)

export const known = (r: SessionRecord): boolean => r.lib?.at === r.savedAt
/** The ideal and what goes with it (WEB-179), or none: an older build let the Session go without them. */
export const figures = (r: SessionRecord): Sum | undefined => r.sum ?? (known(r) && r.lib!.way !== undefined ? { idealS: r.lib!.idealS ?? null, trust: r.lib!.trust ?? '', way: r.lib!.way } : undefined)
/** A line for a poster: some 160 of the lap's samples, to a decimetre. */
const heatOf = (t: LapTrace): NonNullable<Lib['heat']> => {
  const n = t.x.length - 1, at = Array.from({ length: Math.min(n, 160) + 1 }, (_, i) => Math.round((i * n) / Math.min(n, 160))), of = (c: number[]) => at.map((k) => Math.round(c[k]! * 10) / 10)
  return { x: of(t.x), y: of(t.y), v: of(t.speed) }
}
/** What only the kept Session says, read once and written beside the record; null: it has none, or it can't be read. */
export async function look(r: SessionRecord): Promise<Lib | null> {
  if (known(r) && ((figures(r) && r.lib!.heat !== undefined) || !r.cached)) return r.lib!   // an older build's says nothing of the ideal, nor how far its best is to be trusted
  const s = r.cached ? (await get<CachedSession>('cache', r.id).catch(() => undefined))?.session : undefined
  if (!s) return null
  let shape: Lib['shape'] = null, heat: Lib['heat'] = null
  try {
    const l = bestOf(s), t = l && traceOfLap(s, l)
    shape = t ? shapeOf(t) : null
    heat = t ? heatOf(t) : null
  } catch (e) { console.warn('[library]', r.name, e) }   // one that a much older build kept: listed still
  const lib: Lib = { at: r.savedAt, bytes: bytesOf(s), wall: s.stats?.report?.wall ?? 0, shape, heat }, sum = r.sum ?? figuresOf(s)
  Object.assign(r, { lib, sum })
  await write([{ store: 'sessions', edit: [r.id, ((was: SessionRecord) => (was.savedAt === lib.at ? { ...was, lib, sum: was.sum ?? sum } : was)) as (was: never) => unknown] }]).catch(() => {})
  return lib
}

/** When it was driven: by the GPS's clock where one is known, else by its first file's date. */
export const drivenAt = (r: SessionRecord): number => r.wall || (known(r) && r.lib!.wall) || r.date

/** WEB-172: the day it was driven by the GPS's clock, on this machine's calendar; null with no clock. */
const dayOf = (ms: number): string | null => { if (!ms) return null; const d = new Date(ms), two = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
/** As the chart of best laps reads it. */
export const pbOf = (r: SessionRecord): PbSession => {
  const lib = known(r) ? r.lib! : undefined, sum = figures(r), startMs = r.wall || lib?.wall || 0
  return { id: r.id, track: trackAt(r), date: dayOf(startMs), startMs, way: sum?.way ?? 0, best: r.fastestS, trust: unsure(r) || r.driver ? 'provisional' : sum?.trust ?? '', wet: r.diary?.conditions === 'wet' }
}

const WORD = /[^\p{L}\p{N}]+/u
/** SRV-100: a season is asked for as it is spoken of: "9 August", "aug 9", "2 laps". A day with its month is the day it was driven, whatever else is numbered so; a small number alone is that number, and no part of another. */
export function finds(text: string): (t: string, laps: number, at: number) => boolean {
  let n = 0, date = ''
  const month = (w: string): number => (w.length > 2 ? MONTHS.findIndex((m) => m.startsWith(w)) : -1)
  const words = text.toLowerCase().replace(/(?<!\S)(\d+) ?laps?(?!\S)/, (_, k) => { n = +k; return '' }).replace(/[,.](?=\s|$)/g, '').split(/\s+/).filter(Boolean)
  const k = words.findIndex((w, i) => month(w) >= 0 && [words[i - 1], words[i + 1]].some((d) => /^\d{1,2}$/.test(d ?? '')))
  if (k >= 0) { const d = /^\d{1,2}$/.test(words[k - 1] ?? '') ? k - 1 : k + 1; date = `${month(words[k]!)} ${+words[d]!}`; words.splice(Math.min(k, d), 2) }
  return (t, laps, at) => { const of = t.toLowerCase(), day = new Date(at); return (!n || laps === n) && (!date || date === `${day.getMonth()} ${day.getDate()}`) && words.every((w) => (/^\d{1,2}$/.test(w) ? of.split(WORD).includes(w) : of.includes(w))) }
}
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
export interface Shared { href: string; label: string }
/** What was shared from each recording and is still there, by its token. */
async function shares(): Promise<Map<string, Shared[]>> {
  const out = new Map<string, Shared[]>()
  const from = await getAll<From>('social', IDBKeyRange.bound('from:', 'from:\uffff')).catch(() => [])
  // So many to a task (WEB-148).
  for (let i = 0; i < from.length; i += 200) {
    const some = from.slice(i, i + 200), posts = await gets<{ post: Pick<LapPost, 'session'> }>('social', some.map((f) => `post:${f.id.slice(5)}`)).catch(() => [])
    some.forEach((f, k) => {
      const post = posts[k]?.post, is = out.get(f.from) ?? []
      if (post) out.set(f.from, is).get(f.from)!.push({ href: `#/${post.session ? 'session' : 'lap'}/${encodeURIComponent(f.id.slice(5))}`, label: post.session ? 'Session' : `Lap ${f.lapN}` })
    })
  }
  return out
}

export interface Kept { rec: SessionRecord; token: string; shared: Shared[] }
export async function kept(): Promise<Kept[]> {
  const [recs, by] = await Promise.all([listSessions(), shares()])
  setCount(recs.length)   // the drop screen's list, should its count have been lost
  return recs.map((rec) => { const token = tokenOf(rec); return { rec, token, shared: by.get(token) ?? [] } })
}

/** Its files: here; behind a question the browser asks at the click; not where they were; there, with other bytes; or never
 *  linked (a browser that gives no handle, or one that could not be kept). */
export type Files = 'here' | 'ask' | 'gone' | 'changed' | 'none'
interface Asked extends FileSystemHandle { queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState> }
export async function filesOf(r: SessionRecord): Promise<Files> {
  if (!hasHandles(r)) return (await ownFilm(r.chapters).catch(() => null)) ? 'here' : 'none'
  try {
    for (const c of r.chapters) {
      const at = (r.dir ?? c.handle!) as Asked
      if (at.queryPermission && (await at.queryPermission({ mode: 'read' })) !== 'granted') return 'ask'
      const f = await (r.dir ? await r.dir.getFileHandle(c.name) : c.handle!).getFile()
      if (f.size !== c.size || f.lastModified !== (c.fileDate ?? c.lastModified)) return 'changed'
    }
    return 'here'
  } catch {
    return 'gone'
  }
}

export interface Removed { rec: SessionRecord; cache?: CachedSession }
/** SRV-100: the films kept here go with their recordings, some minutes later: a removal can be taken back. With the page closed by then, the next visit does it (later.ts). */
export const films = (): void => { for (const s of [1, 180]) setTimeout(() => void sweepFilms().catch(() => {}), s * 1000) }
/** Out of the store in one step, all of them or none, and what is needed to put them back. */
export async function removeAll(recs: readonly SessionRecord[]): Promise<Removed[]> {
  let out: Removed[] = []
  await change(['sessions', 'cache', 'social'], recs.flatMap((r) => [['sessions', r.id], ['cache', r.id]] as ['sessions' | 'cache', string][]), (...was: unknown[]) => {
    out = recs.flatMap((_, i) => { const rec = was[2 * i] as SessionRecord | undefined; return rec ? [{ rec, cache: was[2 * i + 1] as CachedSession | undefined }] : [] })   // what another tab took out meanwhile is not brought back
    return recs.flatMap(({ id }) => [{ store: 'sessions' as const, del: id }, { store: 'cache' as const, del: id }, { store: 'social' as const, del: `~lib:${id}` }])   // its best lap, noted by compare/storeLaps.ts
  })
  films()
  dispatchEvent(new Event('pacer-kept'))
  return out
}
export const remove = (rec: SessionRecord): Promise<Removed> => removeAll([rec]).then((l) => l[0] ?? { rec: { ...rec, cached: false } })
/** `add`: opened again meanwhile, the newer one stands. */
export const putBack = ({ rec, cache }: Removed): Promise<void> => write([{ store: 'sessions', add: rec }, ...(cache ? [{ store: 'cache' as const, add: cache }] : [])]).then(films)   // looked at now: those of a recording that is back wait anew, should it go again
/** WEB-263: "Clear library" (LibraryController._clear_library): every recording out in one step, all of them or none; what the desktop keeps apart
 *  as session records and marks is in the record here, and goes with it. Nothing else is touched. What comes back is for the way back. */
export async function clear(): Promise<Removed[]> {
  let out: Removed[] = []
  await change(['sessions', 'cache'], [['sessions', null], ['cache', null]], (recs: SessionRecord[], caches: CachedSession[]) => {
    const by = new Map(caches.map((c) => [c.id, c]))
    out = recs.map((rec) => ({ rec, cache: by.get(rec.id) }))
    return [...recs.map((r) => ({ store: 'sessions' as const, del: r.id })), ...caches.map((c) => ({ store: 'cache' as const, del: c.id }))]
  })
  films()
  return out
}
/** One opened again meanwhile stands as it is now. */
export const putAllBack = (gone: Removed[]): Promise<void> =>
  change(['sessions', 'cache'], [['sessions', null]], (now: SessionRecord[]) => {
    const here = new Set(now.map((r) => r.id))
    return gone.filter(({ rec }) => !here.has(rec.id)).flatMap(({ rec, cache }) => [{ store: 'sessions' as const, put: rec }, ...(cache ? [{ store: 'cache' as const, put: cache }] : [])])
  }).then(films)

export const TITLE_MAX = 60
/** An empty name is the files' again. */
export const rename = (id: string, title: string): Promise<void> => write([{ store: 'sessions', edit: [id, (({ title: _t, ...was }: SessionRecord) => (title ? { ...was, title } : was)) as (was: never) => unknown] }])
