// The sessions kept between visits (WEB-20, journey step 7). On every session ready a compact
// record goes into IndexedDB — what the start screen's Recent list prints, plus the chapters'
// FileSystemFileHandles (or the folder's handle) so one click can reopen it — and, beside it in
// `cache`, the computed Session itself, so a reopen shows the lap table from the cache before
// the files are re-read (they are then only needed for the video and the export).
// Nothing leaves the browser: IndexedDB only.

import type { ChapterFile, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import { get, getAll, write } from './db'

export const MAX_RECENT = 20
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
}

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

export const loadCached = (id: string): Promise<CachedSession | undefined> =>
  get<CachedSession>('cache', id).catch(() => undefined)

function setCount(n: number): void {
  try {
    localStorage.setItem(COUNT_KEY, String(n))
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
  }
  const cache: CachedSession = { id, session, video: extra.video, otherRecordings: extra.otherRecordings }
  try {
    await write([
      { store: 'sessions', put: rec },
      { store: 'cache', put: cache },
    ])
  } catch {
    // Over quota, or a handle this browser can't clone: keep at least the summary.
    const bare: SessionRecord = {
      ...rec,
      cached: false,
      dir: undefined,
      chapters: rec.chapters.map(({ handle: _h, ...c }) => c),
    }
    try {
      await write([{ store: 'sessions', put: bare }])
    } catch {
      return null
    }
  }
  const all = await listSessions()
  const drop = all.slice(MAX_RECENT)
  if (drop.length) {
    await write(drop.flatMap((r) => [
      { store: 'sessions' as const, del: r.id },
      { store: 'cache' as const, del: r.id },
    ])).catch(() => {})
  }
  setCount(Math.min(all.length, MAX_RECENT))
  return rec
}
