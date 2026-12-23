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
import { change, get, getAll, write, type Write } from './db'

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
  /** WEB-165: these laps are of a start/finish line nobody confirmed; absent on an older build's record. */
  provisional?: boolean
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
  /** WEB-154: the start/finish line he moved, in the same frame, and 1 where that confirmed the timing. */
  startLine?: [number, number, number, number, 0 | 1]
  /** WEB-59: the map line's colouring mode last picked for this recording (Session.lineMode). */
  lineMode?: string
  /** WEB-161: the driver's own marks (app/myMarks.ts), in the desktop's fields. Private: nothing that is shared is made from a record. */
  marks?: import('../analysis/ownMarks').OwnMark[]
  /** WEB-127: the user's own name for it; absent: the files'. */
  title?: string
  /** WEB-172: what the driver wrote down of the day (analysis/diary.ts). Private, as the marks are. */
  diary?: import('../analysis/diary').Diary
  /** WEB-127: when it was driven by the GPS's clock, ms; absent on an older build's record, or 0 with no clock. */
  wall?: number
  /** WEB-127: read off the cached Session by the library (social/libraryWork.ts), good for this `savedAt` alone. */
  lib?: { at: number; bytes: number; wall: number; shape: { lengthM: number; outline: [number, number][] } | null
    /** WEB-172: the ideal lap its own page shows, whether its best may stand as one ('' : it may), and which way round it ran (1 anticlockwise,
     *  -1 clockwise, 0 unknown); absent on an older build's. */
    idealS?: number | null; trust?: '' | 'estimated' | 'dropout'; way?: number }
}

const inIt = (r: SessionRecord, c: ChapterRef): boolean => r.chapters.some((d) => d.name === c.name && d.size === c.size && d.lastModified === c.lastModified)
/** WEB-172: `a` is part of the recording that `b` has more of (library._keeps): one chapter opened alone, beside all of them. */
export const partOf = (a: Pick<SessionRecord, 'key' | 'chapters'>, b: SessionRecord): boolean => a.key === b.key && b.chapters.length > a.chapters.length && a.chapters.every((c) => inIt(b, c))
export const refsOf = (chapters: ChapterFile[]): ChapterRef[] => chapters.map((c) => ({ name: c.name, size: c.file.size, lastModified: c.file.lastModified, handle: c.handle }))
/** The record that `files`, opened together, are kept in: one that has more of the recording stays as it is. */
export const homeOf = (all: SessionRecord[], key: string, files: ChapterRef[]): SessionRecord | undefined =>
  all.find((r) => partOf({ key, chapters: files }, r)) ?? (files[0] && all.find((r) => r.id === sessionId(key, files[0]!)))

/** WEB-165: its lap times are provisional (library.trust_label): the line is the loader's guess at a circuit it does not know. An older build's
 *  record says so by having neither a track nor a line that was confirmed. */
export const unsure = (r: SessionRecord): boolean => r.fastestS !== null && (r.provisional ?? (!r.track && !r.startLine?.[4]))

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

/** Its laps are not yet those of the line that was kept for it. */
export const uncut = (s: Session, r?: SessionRecord): boolean => !!s.track.due || (!!r?.startLine && !s.track.fitted && `${r.sectorFrame}` === `${frameOf(s)}`)

/** The cached Session, or none. WEB-106: with mph chosen, one kept by an older build that has speeds in km/h only
 *  counts as none, so its files (a reopen has them) are scanned once more. WEB-162: so does one kept while its moved line was still
 *  cutting the laps, the page closed before they came. */
export const loadCached = (id: string): Promise<CachedSession | undefined> =>
  Promise.all([get<CachedSession>('cache', id), get<SessionRecord>('sessions', id)]).then(([c, r]) => (c && uncut(c.session, r) || (U.mph && c?.session.stats?.perLap?.[0] && !hasMph(c.session)) ? undefined : (c?.session.track.name && r?.track && (c.session.track.name = r.track), c)), () => undefined)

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

/** The oldest computed Sessions but for the newest `keep` and that of `but`: they go, and their records stay. */
const uncache = (all: SessionRecord[], keep: number, but: string): Write[] =>
  all.filter((r) => r.cached && r.id !== but).sort((a, b) => b.savedAt - a.savedAt).slice(keep)
    .flatMap((r) => [{ store: 'cache', del: r.id }, { store: 'sessions', put: { ...r, cached: false } }])

const lapsOf = ({ laps, track: { provisional }, summary: { lapCount, fastestS, fastestN } }: Session) =>
  ({ lapCount, fastestS, fastestN, provisional, lapTimes: laps.filter((l) => l.valid).map((l) => l.timeS) })
const startOf = ({ track: { line, confirmed } }: Session): SessionRecord['startLine'] =>
  confirmed === undefined ? undefined : [...line, confirmed ? 1 : 0]

/** WEB-162: the lines beside a record's own, each with the frame it is in. A chapter that is missing this time makes another one: the
 *  record's lines wait there for the whole recording, unless this Session has some of its own. */
const linesOver = (s: Session, prev?: SessionRecord): Partial<SessionRecord> => {
  const now = frameOf(s), own = s.sectorLines || s.track.fitted, was = !own || `${prev?.sectorFrame}` === `${now}` ? prev : undefined
  return { sectorLines: s.sectorLines ?? was?.sectorLines, sectorFrame: own ? now : was?.sectorFrame, startLine: startOf(s) ?? was?.startLine }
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
  const rec: SessionRecord = {
    id,
    key: session.key,
    name: session.name,
    date: first.lastModified,
    bytes: session.bytes,
    track: session.track.name,
    ...lapsOf(session),
    chapters: refsOf(chapters),
    dir: extra.dir,
    savedAt: Date.now(),
    cached: true,
    wall: session.stats?.report?.wall,
  }
  // WEB-54: a Session that never touched its lines keeps the record's (a re-scan, before restore); WEB-59: likewise the line's
  // mode; WEB-127: and its name; WEB-161: and its marks. WEB-134: as they stand when this is written, whatever another tab did since it was opened.
  const over = (r: SessionRecord, prev?: SessionRecord): SessionRecord => {
    const lineMode = session.lineMode ?? prev?.lineMode
    // WEB-165: until its own line has cut the laps again, the record has those it cut before.
    // WEB-172: what was timed at a known line stays where this scan knows none, its track deleted since (library._verified_row_outlives).
    const laps = prev && (uncut(session, prev) || (prev.track && prev.fastestS !== null && !unsure(prev) && !session.track.name && !session.track.confirmed)) ? (({ lapCount, fastestS, fastestN, lapTimes, provisional }) => ({ lapCount, fastestS, fastestN, lapTimes, provisional }))(prev) : {}
    return kept = { ...r, ...laps, track: r.track ?? prev?.track ?? null, ...linesOver(session, prev), ...(lineMode ? { lineMode } : {}), ...(prev?.title ? { title: prev.title } : {}), ...(prev?.marks ? { marks: prev.marks } : {}), ...(prev?.diary ? { diary: prev.diary } : {}) }
  }
  /** WEB-172: one chapter alone leaves the fuller row, and its Session, as they were (it was opened just now, no more); and all of them opened
   *  together take the place of what was kept of some, with what the user had said of it. */
  const into = (all: SessionRecord[], as: SessionRecord, then: Write[]): Write[] => {
    const full = all.find((r) => partOf(as, r))
    if (full) return [{ store: 'sessions', put: kept = { ...full, savedAt: as.savedAt, ...(full.lib?.at === full.savedAt ? { lib: { ...full.lib, at: as.savedAt } } : {}) } }]
    const parts = all.filter((r) => r.id !== id && partOf(r, as)), was = [...all.filter((r) => r.id === id), ...parts], prev = was[0]
    const marks = [...new Map(was.flatMap((r) => r.marks ?? []).reverse().map((m) => [m.id, m])).values()].reverse(), title = was.find((r) => r.title)?.title, diary = was.find((r) => r.diary)?.diary
    return [{ store: 'sessions', put: over(as, prev && { ...prev, title, diary, marks: marks.length ? marks : undefined }) }, ...then, ...parts.flatMap((r): Write[] => [{ store: 'sessions', del: r.id }, { store: 'cache', del: r.id }])]
  }
  let kept = rec
  const cache: CachedSession = { id, session, video: extra.video, otherRecordings: extra.otherRecordings }
  const both: ['sessions', 'cache'] = ['sessions', 'cache']
  for (;;) {
    try {
      await change(both, [['sessions', null]], (all: SessionRecord[]) => into(all, rec, [{ store: 'cache', put: cache }, ...uncache(all.filter((r) => !partOf(r, rec)), MAX_CACHED - 1, id)]))
      break
    } catch (e) {
      // WEB-127: over quota, the oldest kept Session makes room, and the next, until this one fits. In a transaction of its own:
      // what one deletes is room only once it has ended.
      let freed = false
      if ((e as DOMException)?.name === 'QuotaExceededError') {
        await change(both, [['sessions', null]], (all: SessionRecord[]) => {
          const ops = uncache(all, Math.max(0, all.filter((r) => r.cached && r.id !== id).length - 1), id)
          freed = !!ops.length
          return ops
        }).catch(() => (freed = false))
      }
      if (freed) continue
      // Nothing left to drop, or a handle this browser can't clone: keep at least the summary. A Session of it from before is
      // not this one's.
      const bare: SessionRecord = { ...rec, cached: false, dir: undefined, chapters: rec.chapters.map(({ handle: _h, ...c }) => c) }
      try {
        await change(both, [['sessions', null]], (all: SessionRecord[]) => into(all, bare, [{ store: 'cache', del: id }]))
        break
      } catch {
        return null
      }
    }
  }
  setCount((await listSessions()).length)
  return kept
}

/** What the user set on an open recording, into its record, and the Session with it into the cache, so that a reopen shows both
 *  with no work. Nothing for an unkept session, nor for one another tab took out meanwhile (WEB-134). */
async function saveSet(session: Session, chapters: ChapterFile[], set: (was: SessionRecord) => Partial<SessionRecord>): Promise<{ id: string; date: number } | void> {
  const first = chapters[0]?.file
  if (!first) return
  let is: { id: string; date: number } = { id: sessionId(session.key, first), date: first.lastModified }
  await change(['sessions', 'cache'], [['sessions', null]], (all: SessionRecord[]) => {
    const was = homeOf(all, session.key, refsOf(chapters))
    if (!was) return []
    is = { id: was.id, date: was.date }
    // WEB-172: of some chapters alone, the lines and laps are not the fuller recording's.
    return was.chapters.length > chapters.length ? [] : [{ store: 'sessions', put: { ...was, ...set(was) } }, { store: 'cache', edit: [was.id, (c: CachedSession) => ({ ...c, session })] }]
  })
  return is
}
/** WEB-54: after an edit of a line: the lines, and all that came of them (WEB-154: the laps, where the start line moved; what
 *  the library read off the old ones goes). */
export const saveLines = (session: Session, chapters: ChapterFile[]): ReturnType<typeof saveSet> =>
  saveSet(session, chapters, (was) => ({ ...linesOver(session, was), sectorLines: session.sectorLines ?? [], ...(session.track.fitted ? { startLine: startOf(session), ...lapsOf(session), lib: undefined } : {}) }))

/** WEB-172: the recording is of a track the user has just saved: named, and timed by that track's own line from then on (Session.adopt_track). */
export const saveTrack = (session: Session, chapters: ChapterFile[]): ReturnType<typeof saveSet> =>
  saveSet(session, chapters, () => ({ track: session.track.name, startLine: undefined, sectorLines: session.sectorLines ?? [], sectorFrame: frameOf(session), ...lapsOf(session), lib: undefined }))

export interface StoredLines { start: SessionRecord['startLine']; sectors: [number, number, number, number][] }
/** WEB-54: the lines a fresh scan of these files should get back, or null. */
export async function storedSectors(session: Session, chapters: ChapterFile[]): Promise<StoredLines | null> {
  const first = chapters[0]?.file
  if (!first || session.sectorLines) return null
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  const f = rec?.sectorFrame, now = frameOf(session), own = session.track.sectors
  if (own && !rec?.sectorLines && !rec?.startLine) return { start: undefined, sectors: own }   // WEB-172: those saved with the track
  if (!(rec?.startLine || rec?.sectorLines?.length) || !f || f[0] !== now[0] || f[1] !== now[1] || f[2] !== now[2]) return null
  return { start: rec.startLine, sectors: rec.sectorLines ?? [] }
}

/** WEB-59: after a pick of the map line's mode. */
export const saveLineMode = async (session: Session, chapters: ChapterFile[]): Promise<void> => {
  if (session.lineMode) await saveSet(session, chapters, () => ({ lineMode: session.lineMode }))
}

/** WEB-59: the mode a fresh scan of these files should open on, or null. */
export async function storedLineMode(session: Session, chapters: ChapterFile[]): Promise<string | null> {
  const first = chapters[0]?.file
  if (!first || session.lineMode) return null
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  return rec?.lineMode ?? null
}
