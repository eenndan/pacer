// The library's reading of this browser's store (WEB-127): which recordings are kept, what each one's cached Session says of
// it beyond its record, whether its files can still be had, and what was shared from it. Nothing here asks for a permission or reads a video.

import type { Lap, Session } from '../contracts'
import { change, get, getAll, gets, write } from '../store/db'
import { type CachedSession, type SessionRecord, hasHandles, listSessions, setCount } from '../store/sessions'
import type { LapPost } from './contracts'
import { shapeOf } from './layouts'
import { type From, tokenOf } from './mine'
import { traceOfLap } from './ui'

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
/** What only the kept Session says, read once and written beside the record; null: it has none, or it can't be read. */
export async function look(r: SessionRecord): Promise<Lib | null> {
  if (known(r)) return r.lib!
  const s = r.cached ? (await get<CachedSession>('cache', r.id).catch(() => undefined))?.session : undefined
  if (!s) return null
  let shape: Lib['shape'] = null
  try {
    const l = bestOf(s), t = l && traceOfLap(s, l)
    shape = t ? shapeOf(t) : null
  } catch (e) { console.warn('[library]', r.name, e) }   // one that a much older build kept: listed still
  const lib: Lib = { at: r.savedAt, bytes: bytesOf(s), wall: s.stats?.report?.wall ?? 0, shape }
  r.lib = lib
  await write([{ store: 'sessions', edit: [r.id, ((was: SessionRecord) => (was.savedAt === lib.at ? { ...was, lib } : was)) as (was: never) => unknown] }]).catch(() => {})
  return lib
}

/** When it was driven: by the GPS's clock where one is known, else by its first file's date. */
export const drivenAt = (r: SessionRecord): number => r.wall || (known(r) && r.lib!.wall) || r.date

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
  if (!hasHandles(r)) return 'none'
  try {
    for (const c of r.chapters) {
      const at = (r.dir ?? c.handle!) as Asked
      if (at.queryPermission && (await at.queryPermission({ mode: 'read' })) !== 'granted') return 'ask'
      const f = await (r.dir ? await r.dir.getFileHandle(c.name) : c.handle!).getFile()
      if (f.size !== c.size || f.lastModified !== c.lastModified) return 'changed'
    }
    return 'here'
  } catch {
    return 'gone'
  }
}

export interface Removed { rec: SessionRecord; cache?: CachedSession }
/** Out of the store, and what is needed to put it back. */
export async function remove(rec: SessionRecord): Promise<Removed> {
  let out: Removed = { rec }
  await change(['sessions', 'cache'], [['sessions', rec.id], ['cache', rec.id]], (now?: SessionRecord, cache?: CachedSession) => {
    out = { rec: now ?? rec, cache }
    return [{ store: 'sessions', del: rec.id }, { store: 'cache', del: rec.id }]
  })
  return out
}
/** `add`: opened again meanwhile, the newer one stands. */
export const putBack = ({ rec, cache }: Removed): Promise<void> => write([{ store: 'sessions', add: rec }, ...(cache ? [{ store: 'cache' as const, add: cache }] : [])])

export const TITLE_MAX = 60
/** An empty name is the files' again. */
export const rename = (id: string, title: string): Promise<void> => write([{ store: 'sessions', edit: [id, (({ title: _t, ...was }: SessionRecord) => (title ? { ...was, title } : was)) as (was: never) => unknown] }])
