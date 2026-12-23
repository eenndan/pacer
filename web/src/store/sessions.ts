// The sessions kept between visits (WEB-20, journey step 7). On every session ready a compact
// record goes into IndexedDB — what the start screen's Recent list prints, plus the chapters'
// FileSystemFileHandles (or the folder's handle) so one click can reopen it — and, beside it in
// `cache`, the computed Session itself, so a reopen shows the lap table from the cache before
// the files are re-read (they are then only needed for the video and the export).
// Nothing leaves the browser: IndexedDB only.

import type { ChapterFile, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import { hasMph } from '../analysis/mph'
import { U } from '../app/format'
import { get, getAll, write } from './db'

export const MAX_RECENT = 20
/** WEB-127: every recording's record stays, for the library; so many of the newest keep their computed Session too (a few
 *  MB each). One that lost it opens from its files. */
const MAX_CACHED = 60
/** localStorage mirror of the list's length: index.html reserves the list's rows before paint. */
export const COUNT_KEY = 'pacer.recent'

export interface ChapterRef {
  name: string
  size: number
  lastModified: number
  /** Absent where the files came from <input type=file> (Safari, Firefox) or a webkit entry. */
  handle?: FileSystemFileHandle
}

export interface SessionRecord {
  /** recording key + first chapter's size + lastModified: two cards' GX010070 don't collide. */
  id: string
  key: string
  name: string
  /** The first chapter's lastModified, ms: when it was recorded, near enough. */
  date: number
  bytes: number
  track: string | null
  lapCount: number
  fastestS: number | null
  fastestN: number | null
  lapTimes: number[]
  chapters: ChapterRef[]
  /** The folder the user picked or dropped; one permission covers every chapter in it. */
  dir?: FileSystemDirectoryHandle
  savedAt: number
  /** Whether `cache` holds this id's Session. */
  cached: boolean
  /** WEB-54: the sector lines the user placed, [x1, y1, x2, y2] in the Session's LOCAL metres
   *  ([] once he reset them), and the frame they are in: the first fix's local x, y and the fix
   *  count. The frame is a pure function of the recording's bytes (the cleaned fixes' centre), so
   *  a re-scan of the same files gets the same numbers back; a mismatch drops the lines. */
  sectorLines?: [number, number, number, number][]
  sectorFrame?: [number, number, number]
  /** WEB-59: the map line's colouring mode last picked for this recording (Session.lineMode). */
  lineMode?: string
  /** WEB-127: the user's own name for it; absent: the files'. */
  title?: string
  /** WEB-127: when it was driven by the GPS's clock, ms; absent on an older build's record, or 0 with no clock. */
  wall?: number
  /** WEB-127: read off the cached Session by the library (social/libraryWork.ts), good for this `savedAt` alone. */
  lib?: { at: number; bytes: number; wall: number; shape: { lengthM: number; outline: [number, number][] } | null }
}

/** WEB-127: what a list calls the recording. */
export const nameOf = (r: SessionRecord): string => r.title ?? r.name

const frameOf = (s: Session): [number, number, number] => [s.x[0] ?? NaN, s.y[0] ?? NaN, s.x.length]

export interface CachedSession {
  id: string
  session: Session
  video: ChapterVideo[] | undefined
  otherRecordings: string[] | undefined
}

export function sessionId(key: string, first: { size: number; lastModified: number }): string {
  return `${key}:${first.size}:${first.lastModified}`
}

export const hasHandles = (r: SessionRecord): boolean => !!r.dir || r.chapters.every((c) => !!c.handle)

/** Most recent first. An empty list where IndexedDB is unavailable (private windows, old browsers). */
export async function listSessions(): Promise<SessionRecord[]> {
  try {
    const all = await getAll<SessionRecord>('sessions')
    return all.sort((a, b) => b.savedAt - a.savedAt)
  } catch {
    return []
  }
}

/** The cached Session, or none. WEB-106: with mph chosen, one kept by an older build that has speeds in km/h only
 *  counts as none, so its files (a reopen has them) are scanned once more. */
export const loadCached = (id: string): Promise<CachedSession | undefined> =>
  get<CachedSession>('cache', id).then((c) => (U.mph && c?.session.stats?.perLap?.[0] && !hasMph(c.session) ? undefined : c), () => undefined)

export function setCount(n: number): void {
  try {
    localStorage.setItem(COUNT_KEY, String(Math.min(n, MAX_RECENT)))
  } catch {
    /* storage off: the list just appears without reserved space */
  }
}

export async function forget(id: string): Promise<void> {
  await write([
    { store: 'sessions', del: id },
    { store: 'cache', del: id },
  ])
  setCount((await listSessions()).length)
}

/** Drops the computed Sessions of these; their records stay. */
const uncache = (rs: SessionRecord[]): Promise<void> => write(rs.flatMap((r) => [
  { store: 'cache' as const, del: r.id },
  { store: 'sessions' as const, edit: [r.id, (was: SessionRecord) => ({ ...was, cached: false })] as [string, (was: never) => unknown] },
]))

/** Saves (or refreshes) the record of a session that just became ready; returns its id. */
export async function remember(
  session: Session,
  chapters: ChapterFile[],
  extra: { dir?: FileSystemDirectoryHandle; video?: ChapterVideo[]; otherRecordings?: string[] },
): Promise<SessionRecord | null> {
  const first = chapters[0]?.file
  if (!first) return null
  const id = sessionId(session.key, first)
  const timed = session.laps.filter((l) => l.valid)
  // WEB-54: a Session that never touched its lines keeps the record's (a re-scan, before restore); WEB-127: and its name.
  const prev = await get<SessionRecord>('sessions', id).catch(() => undefined)
  const lines = session.sectorLines ?? prev?.sectorLines
  const lineMode = session.lineMode ?? prev?.lineMode   // WEB-59: likewise the line's mode
  const rec: SessionRecord = {
    id,
    key: session.key,
    name: session.name,
    date: first.lastModified,
    bytes: session.bytes,
    track: session.track.name,
    lapCount: session.summary.lapCount,
    fastestS: session.summary.fastestS,
    fastestN: session.summary.fastestN,
    lapTimes: timed.map((l) => l.timeS),
    chapters: chapters.map((c) => ({ name: c.name, size: c.file.size, lastModified: c.file.lastModified, handle: c.handle })),
    dir: extra.dir,
    savedAt: Date.now(),
    cached: true,
    ...(lines ? { sectorLines: lines, sectorFrame: frameOf(session) } : {}),
    ...(lineMode ? { lineMode } : {}),
    ...(prev?.title ? { title: prev.title } : {}),
    wall: session.stats?.report?.wall,
  }
  const cache: CachedSession = { id, session, video: extra.video, otherRecordings: extra.otherRecordings }
  for (;;) {
    try {
      await write([
        { store: 'sessions', put: rec },
        { store: 'cache', put: cache },
      ])
      break
    } catch (e) {
      // WEB-127: over quota, the oldest kept Session makes room, and the next, until this one fits.
      const old = (e as DOMException)?.name === 'QuotaExceededError' && (await listSessions()).filter((r) => r.cached && r.id !== id).pop()
      if (old && await uncache([old]).then(() => true, () => false)) continue
      // Nothing left to drop, or a handle this browser can't clone: keep at least the summary.
      const bare: SessionRecord = {
        ...rec,
        cached: false,
        dir: undefined,
        chapters: rec.chapters.map(({ handle: _h, ...c }) => c),
      }
      try {
        await write([{ store: 'sessions', put: bare }])
        break
      } catch {
        return null
      }
    }
  }
  const all = await listSessions()
  await uncache(all.filter((r) => r.cached).slice(MAX_CACHED)).catch(() => {})
  setCount(all.length)
  return rec
}

/** WEB-54: after a sector edit — the lines into the Recent record, and the Session (its lines and
 *  tables) into the cache, so a reopen shows both with no work. Nothing for an unkept session. */
export async function saveSectors(session: Session, chapters: ChapterFile[]): Promise<void> {
  const first = chapters[0]?.file
  if (!first) return
  const id = sessionId(session.key, first)
  const [rec, cache] = await Promise.all([get<SessionRecord>('sessions', id), get<CachedSession>('cache', id)])
  if (!rec) return
  const lines = session.sectorLines ?? []
  await write([
    { store: 'sessions', put: { ...rec, sectorLines: lines, sectorFrame: frameOf(session) } },
    ...(cache && rec.cached ? [{ store: 'cache' as const, put: { ...cache, session } }] : []),
  ])
}

/** WEB-54: the lines a fresh scan of these files should get back, or null. */
export async function storedSectors(session: Session, chapters: ChapterFile[]): Promise<[number, number, number, number][] | null> {
  const first = chapters[0]?.file
  if (!first || session.sectorLines) return null
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  const f = rec?.sectorFrame, now = frameOf(session)
  if (!rec?.sectorLines?.length || !f || f[0] !== now[0] || f[1] !== now[1] || f[2] !== now[2]) return null
  return rec.sectorLines
}

/** WEB-59: after a pick of the map line's mode — into the Recent record, and the Session into the
 *  cache, so a reopen and a fresh scan open on it. Nothing for an unkept session. */
export async function saveLineMode(session: Session, chapters: ChapterFile[]): Promise<void> {
  const first = chapters[0]?.file
  if (!first || !session.lineMode) return
  const id = sessionId(session.key, first)
  const [rec, cache] = await Promise.all([get<SessionRecord>('sessions', id), get<CachedSession>('cache', id)])
  if (!rec) return
  await write([
    { store: 'sessions', put: { ...rec, lineMode: session.lineMode } },
    ...(cache && rec.cached ? [{ store: 'cache' as const, put: { ...cache, session } }] : []),
  ])
}

/** WEB-59: the mode a fresh scan of these files should open on, or null. */
export async function storedLineMode(session: Session, chapters: ChapterFile[]): Promise<string | null> {
  const first = chapters[0]?.file
  if (!first || session.lineMode) return null
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  return rec?.lineMode ?? null
}
