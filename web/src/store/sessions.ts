// The sessions kept between visits (WEB-20, journey step 7). On every session ready a compact
// record goes into IndexedDB — what the start screen's Recent list prints, plus the chapters'
// FileSystemFileHandles (or the folder's handle) so one click can reopen it — and, beside it in
// `cache`, the computed Session itself, so a reopen shows the lap table from the cache before
// the files are re-read (they are then only needed for the video and the export).
// Nothing leaves the browser: IndexedDB only.

import type { ChapterFile, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import { laid } from '../analysis/beside'
import { type FilmTimes, filmOf } from '../analysis/filmLaps'
import { hasMph } from '../analysis/mph'
import { U } from '../app/format'
import { change, COUNT_KEY, get, getAll, write, type Write } from './db'

export const MAX_RECENT = 20
/** WEB-127: every recording's record stays, for the library; so many of the newest keep their computed Session too (a few
 *  MB each). One that lost it opens from its files. */
export const MAX_CACHED = 60

export interface ChapterRef {
  name: string
  size: number
  lastModified: number
  /** Absent where the files came from <input type=file> (Safari, Firefox) or a webkit entry. */
  handle?: FileSystemFileHandle
  /** SRV-100: the date of the file the handle leads to, where that is another: a copy, by which the recording is not known. */
  fileDate?: number
}

/** The ideal lap, or null; whether the best lap may stand as one ('': it may); which way round it ran: 1 anticlockwise, -1 clockwise, 0 unknown. */
export interface Sum { idealS: number | null; trust: '' | 'estimated' | 'dropout'; way: number }
type Pair = [[number, number], [number, number]]
/** Lines as (lat, lon) endpoint pairs, and 1 where the start line was confirmed. */
export interface Earth { start?: Pair; sure: 0 | 1; sectors: Pair[] }

export interface SessionRecord {
  /** recording key + first chapter's size + lastModified: two cards' GX010070 don't collide. */
  id: string
  key: string
  name: string
  /** The first chapter's lastModified, ms: when it was recorded, near enough. */
  date: number
  bytes: number
  track: string | null
  /** SRV-59: what the track is called by a shared lap that lies on it (app/findPlace.ts), of a recording that is not timed by a saved track's line. A name for lists; nothing is measured by it. */
  at?: string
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
  /** SRV-100: the laps that the driver left out (Session.out). */
  out?: number[]
  /** When any of these lines was last set, ms: another tab may have set them since (SRV-97.39). */
  linesAt?: number
  /** WEB-179: the lines last set on it, whichever of its chapters were open then (the desktop's sidecar.py): on the Earth, as another set of
   *  chapters has another local frame. `by` is the frame they were set in: opened in that one, the fields above are the same lines. No start: it
   *  was never moved. Never shared: it says where. */
  earth?: Earth & { by: [number, number, number] }
  /** WEB-59: the map line's colouring mode last picked for this recording (Session.lineMode). */
  lineMode?: string
  /** SRV-35: its laps are looked at by the steadier times (Session.steadier). */
  steadier?: boolean
  /** SRV-100: the rules its laps were read by (analysis/rules.ts), those that were asked about: it is asked no more; and that laps posted from it may stand with a time that it had before. */
  rules?: number
  asked?: number
  stale?: 1
  /** SRV-48: what the film told of its passes of the start line (Session.film). */
  byFilm?: FilmTimes
  /** WEB-161: the driver's own marks (app/myMarks.ts), in the desktop's fields. Private: nothing that is shared is made from a record. */
  marks?: import('../analysis/ownMarks').OwnMark[]
  /** WEB-127: the user's own name for it; absent: the files'. */
  title?: string
  /** SRV-41: where the film beside another logger's file lies on its clock; the files after the first are that film's. */
  film?: { at: number; by: 'hand' | 'clocks'; mark?: number; on?: number }
  /** WEB-172: what the driver wrote down of the day (analysis/diary.ts). Private, as the marks are. */
  diary?: import('../analysis/diary').Diary
  /** SRV-100: who drove it, where that was somebody else: it counts for none of one's own bests, days and next steps. Private, as the diary is. */
  driver?: string
  /** SRV-103: when it was first opened here, ms: what its page said was not known to anybody before. Absent on an older build's record. */
  first?: number
  /** WEB-127: when it was driven by the GPS's clock, ms; absent on an older build's record, or 0 with no clock. */
  wall?: number
  /** WEB-179: the ideal lap its own page shows and how its laps may be judged, of the laps above; absent on an older build's record. */
  sum?: Sum
  /** WEB-127: read off the cached Session by the library (social/libraryWork.ts), good for this `savedAt` alone. */
  lib?: { at: number; bytes: number; wall: number; shape: { lengthM: number; outline: [number, number][] } | null
    /** WEB-218: that lap's line with its speeds, for the poster: local metres, m/s; null: none to draw. Absent: read by an older build. */
    heat?: { x: number[]; y: number[]; v: number[] } | null
    /** WEB-172's place for `sum`; read, no longer written. */
    idealS?: number | null; trust?: '' | 'estimated' | 'dropout'; way?: number }
}

const inIt = (r: SessionRecord, c: ChapterRef): boolean => r.chapters.some((d) => d.name === c.name && d.size === c.size && d.lastModified === c.lastModified)
/** WEB-172: `a` is part of the recording that `b` has more of (library._keeps): one chapter opened alone, beside all of them. */
export const partOf = (a: Pick<SessionRecord, 'key' | 'chapters'>, b: SessionRecord): boolean => a.key === b.key && b.chapters.length > a.chapters.length && a.chapters.every((c) => inIt(b, c))
/** SRV-100: the open recording's files where this browser cannot reach them: their names, sizes and dates, which is all that its record is found by. So what is set or
 *  written on it is kept as ever, though the page has no film (`store.files` is empty). Nothing may be read out of them. */
let unheld: ChapterFile[] = []
export const holdNone = (rec: Pick<SessionRecord, 'chapters'> | null): void => { unheld = rec?.chapters.map((c) => ({ name: c.name, handle: c.handle, file: { name: c.name, size: c.size, lastModified: c.lastModified } as File })) ?? [] }
/** SRV-41: a film beside another logger's file is kept after that file: by it the recording is known. */
export const wholeOf = (chapters: ChapterFile[]): ChapterFile[] => { const all = chapters.length ? chapters : unheld; return all[0]?.of ? [all[0].of, ...all] : all }
export const refsOf = (chapters: ChapterFile[]): ChapterRef[] => wholeOf(chapters).map((c) => ({ name: c.name, size: c.file.size, lastModified: c.file.lastModified, handle: c.handle, ...(c.fileDate === undefined ? {} : { fileDate: c.fileDate }) }))
/** The record that `files`, opened together, are kept in: one that has more of the recording stays as it is. */
export const homeOf = (all: SessionRecord[], key: string, files: ChapterRef[]): SessionRecord | undefined =>
  all.find((r) => partOf({ key, chapters: files }, r)) ?? (files[0] && all.find((r) => r.id === sessionId(key, files[0]!)))

/** WEB-165: its lap times are provisional (library.trust_label): the line is the loader's guess at a circuit it does not know. An older build's
 *  record says so by having neither a track nor a line that was confirmed. */
export const unsure = (r: SessionRecord): boolean => r.fastestS !== null && (r.provisional ?? (!r.track && !r.startLine?.[4]))

/** What a list calls the track; null: nobody knows. */
export const trackAt = (r: Pick<SessionRecord, 'track' | 'at'>): string | null => r.track ?? r.at ?? null
/** False: the recording is not kept (yet). */
export async function savePlace(session: Session, chapters: ChapterFile[], at: string): Promise<boolean> {
  let is = false
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => { const was = homeOf(all, session.key, refsOf(chapters)); is = !!was; return was && was.at !== at ? [{ store: 'sessions', put: { ...was, at } }] : [] })
  if (is) dispatchEvent(new Event('pacer-kept'))
  return is
}

/** WEB-127: what a list calls the recording. */
export const nameOf = (r: SessionRecord): string => r.title ?? r.name

const frameOf = (s: Session): [number, number, number] => [s.x[0] ?? NaN, s.y[0] ?? NaN, s.x.length]

export interface CachedSession {
  id: string
  session: Session
  video: ChapterVideo[] | undefined
  otherRecordings: string[] | undefined
  /** Its sector lines were put into it from a page that had gone, and nothing is timed by them yet. */
  due?: 1 | undefined
  /** Kept before its g-meter was worked out: with its files there it is read again. */
  part?: true | undefined
}

export function sessionId(key: string, first: { size: number; lastModified: number }): string {
  return `${key}:${first.size}:${first.lastModified}`
}

export const hasHandles = (r: SessionRecord): boolean => !!r.dir || r.chapters.every((c) => !!c.handle)

/** Most recent first. An empty list where IndexedDB is unavailable (private windows, old browsers). */
export async function listSessions(): Promise<SessionRecord[]> {
  await settleLines()
  try {
    const all = await getAll<SessionRecord>('sessions')
    return all.sort((a, b) => b.savedAt - a.savedAt)
  } catch {
    return []
  }
}

/** Whether this browser lets anything be kept at all: an empty list alone does not say. */
export const canKeep = (): Promise<boolean> => getAll('sessions').then(() => true, () => false)

/** Its laps are not yet those of the line that was kept for it. */
export const uncut = (s: Session, r?: SessionRecord): boolean => !!s.track.due || (!!r?.startLine && !s.track.fitted && `${r.sectorFrame}` === `${frameOf(s)}`)

/** The cached Session, or none. WEB-106: with mph chosen, one kept by an older build that has speeds in km/h only
 *  counts as none, so its files (a reopen has them) are scanned once more. WEB-162: so does one kept while its moved line was still
 *  cutting the laps, the page closed before they came.
 *  SRV-100: `alone`: there are no files to scan, so km/h have to do. */
export const loadCached = (id: string, alone = false): Promise<CachedSession | undefined> =>
  settleFilms().then(settleLines).then(() => Date.now()).then((now) => Promise.all([get<CachedSession>('cache', id), get<SessionRecord>('sessions', id)]).then(([c, r]) => (c && uncut(c.session, r) || (U.mph && !alone && c?.session.stats?.perLap?.[0] && !hasMph(c.session)) ? undefined : (c && readAt.set(c.session, now), c?.session.track.name && r?.track && (c.session.track.name = r.track), (c?.due || (c?.session.sectorLines?.length && c.session.stats && !c.session.stats.lapS)) && untimed.add(c.session), c)), () => undefined))

export function setCount(n: number): void {
  try {
    localStorage.setItem(COUNT_KEY, String(Math.min(n, MAX_RECENT)))
  } catch {
    /* storage off: the list just appears without reserved space */
  }
}

/** SRV-100: the recordings with one's own best lap at each track, each way round, as far as records tell. */
export const bests = (all: readonly SessionRecord[]): Set<string> => {
  const at = new Map<string, SessionRecord>()
  for (const r of all) {
    const where = trackAt(r), key = `${r.sum?.way ?? 0} ${where}`
    if (where && r.fastestS !== null && !r.driver && !r.sum?.trust && !unsure(r) && !(at.get(key)?.fastestS! <= r.fastestS)) at.set(key, r)
  }
  return new Set([...at.values()].map((r) => r.id))
}
/** The oldest computed Sessions but for the newest `keep` and that of `but`: they go, and their records stay. SRV-100: those of the bests go last; without its file such a lap is seen no more. */
export const uncache = (all: SessionRecord[], keep: number, but: string, top = bests(all)): Write[] =>
  all.filter((r) => r.cached && r.id !== but).sort((a, b) => +top.has(b.id) - +top.has(a.id) || b.savedAt - a.savedAt).slice(keep)
    .flatMap((r) => [{ store: 'cache', del: r.id }, { store: 'sessions', put: { ...r, cached: false } }])

const lapsOf = ({ laps, track: { provisional }, summary: { lapCount, fastestS, fastestN } }: Session) =>
  ({ lapCount, fastestS, fastestN, provisional, lapTimes: laps.filter((l) => l.valid).map((l) => l.timeS) })
/** Beside the laps, always: these are of them alone. */
const sumOf = (s: Session): Promise<Sum | undefined> => import('./figures').then((m) => m.figuresOf(s)).catch(() => undefined)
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
  /** `short`: told where there was no room for its laps, though every older one gave up its own (SRV-103). */
  extra: { /** The g-meter is still to come. */ part?: boolean; dir?: FileSystemDirectoryHandle; video?: ChapterVideo[]; otherRecordings?: string[]; short?: () => void; /** SRV-100: nothing gives way for it: where it has no room whole, it is not kept. */ whole?: boolean; /** Who drove it, if that was somebody else. */ driver?: string },
): Promise<SessionRecord | null> {
  chapters = wholeOf(chapters)   // now: what follows waits, and another recording may be open by then
  const first = chapters[0]?.file
  if (!first) return null
  const id = sessionId(session.key, first), sum = await sumOf(session)
  const rec: SessionRecord = {
    id,
    key: session.key,
    name: session.name,
    date: Math.min(first.lastModified, Date.now()),   // SRV-103: the camera's clock may be ahead of today
    bytes: session.bytes,
    track: session.track.name,
    ...lapsOf(session),
    sum,
    chapters: refsOf(chapters),
    dir: extra.dir,
    ...(session.raw.logger?.film ? { film: session.raw.logger.film } : {}),
    savedAt: Date.now(),
    first: Date.now(),
    cached: true,
    wall: session.stats?.report?.wall,
    ...(session.rules ? { rules: session.rules } : {}),
    ...(extra.driver ? { driver: extra.driver } : {}),
  }
  // WEB-54: a Session that never touched its lines keeps the record's (a re-scan, before restore); WEB-59: likewise the line's
  // mode; WEB-127: and its name; WEB-161: and its marks. WEB-134: as they stand when this is written, whatever another tab did since it was opened.
  /** Its moments count from the start of the files that were open: of one chapter alone they mean another lap of all of them. */
  const wholeOut = (prev?: SessionRecord): number[] | undefined => (prev?.chapters.length === rec.chapters.length ? prev.out : undefined)
  const over = (r: SessionRecord, prev?: SessionRecord): SessionRecord => {
    const lineMode = session.lineMode ?? prev?.lineMode, steadier = session.steadier ?? prev?.steadier, byFilm = session.film ?? prev?.byFilm
    // WEB-165: until its own line has cut the laps again, the record has those it cut before.
    // WEB-172: what was timed at a known line stays where this scan knows none, its track deleted since (library._verified_row_outlives).
    const laps = prev && (uncut(session, prev) || (prev.track && prev.fastestS !== null && !unsure(prev) && !session.track.name && !session.track.confirmed)) ? (({ lapCount, fastestS, fastestN, lapTimes, provisional, sum }) => ({ lapCount, fastestS, fastestN, lapTimes, provisional, sum }))(prev) : {}
    return kept = { ...r, ...(filmSince(r, prev) ? { film: prev!.film } : {}), ...laps, track: r.track ?? prev?.track ?? null, first: prev ? prev.first : r.first, ...(prev?.at ? { at: prev.at } : {}), ...linesOver(session, prev), ...(session.out ?? wholeOut(prev) ? { out: session.out ?? wholeOut(prev) } : {}), ...(lineMode ? { lineMode } : {}), ...(steadier ? { steadier } : {}), ...(byFilm ? { byFilm } : {}), ...(prev?.title ? { title: prev.title } : {}), ...(prev?.driver ? { driver: prev.driver } : {}), ...(prev?.marks ? { marks: prev.marks } : {}), ...(prev?.diary ? { diary: prev.diary } : {}), ...(prev?.earth ? { earth: prev.earth } : {}), ...(prev?.linesAt ? { linesAt: prev.linesAt } : {}),
      ...(prev?.asked ? { asked: prev.asked } : {}), ...(prev && (prev.stale || (r.rules ?? 0) > (prev.rules ?? 0)) ? { stale: 1 as const } : {}) }
  }
  /** WEB-172: one chapter alone leaves the fuller row, and its Session, as they were (it was opened just now, no more); and all of them opened
   *  together take the place of what was kept of some, with what the user had said of it. */
  const into = (all: SessionRecord[], as: SessionRecord, then: Write[]): Write[] => {
    const full = all.find((r) => partOf(as, r))
    if (full) return [{ store: 'sessions', put: kept = { ...full, savedAt: as.savedAt, ...(full.lib?.at === full.savedAt ? { lib: { ...full.lib, at: as.savedAt } } : {}) } }]
    // Drawn in another tab since this one was read (it is kept again as its g-meter comes): that one kept it with them, and it stays so.
    const drew = all.find((r) => r.id === id && r.linesAt! > (readAt.get(session) ?? Infinity) && !mine.has(r.linesAt!) && isOther(session, r))
    if (drew) return [{ store: 'sessions', put: kept = { ...drew, savedAt: as.savedAt, ...(drew.lib?.at === drew.savedAt ? { lib: { ...drew.lib, at: as.savedAt } } : {}) } }]
    const parts = all.filter((r) => r.id !== id && partOf(r, as)), was = [...all.filter((r) => r.id === id), ...parts], prev = was[0]
    const marks = [...new Map(was.flatMap((r) => r.marks ?? []).reverse().map((m) => [m.id, m])).values()].reverse(), title = was.find((r) => r.title)?.title, diaries = was.flatMap((r) => r.diary ?? []), earth = was.find((r) => r.earth)?.earth
    // WEB-184: a record of each part: the first one's fields, and what the others' notes say after its own.
    const notes = [...new Set(diaries.flatMap((d) => d.notes ?? []))].join('\n').slice(0, 10_000), diary = diaries[0] && { ...diaries[0], ...(notes ? { notes } : {}) }
    return [{ store: 'sessions', put: over(as, prev && { ...prev, title, diary, earth, marks: marks.length ? marks : undefined }) }, ...then, ...parts.flatMap((r): Write[] => [{ store: 'sessions', del: r.id }, { store: 'cache', del: r.id }])]
  }
  let kept = rec
  const cache: CachedSession = { id, session, video: extra.video, otherRecordings: extra.otherRecordings, ...(extra.part ? { part: true } : {}) }
  const both: ['sessions', 'cache'] = ['sessions', 'cache']
  for (;;) {
    try {
      await change(both, [['sessions', null]], (all: SessionRecord[]) => into(all, rec, [{ store: 'cache', put: { ...cache, session: laid(session, filmSince(rec, all.find((r) => r.id === id))) } }, ...uncache(all.filter((r) => !partOf(r, rec)), MAX_CACHED - 1, id)]))
      break
    } catch (e) {
      // WEB-127: over quota, the oldest kept Session makes room, and the next, until this one fits. In a transaction of its own:
      // what one deletes is room only once it has ended.
      let freed = false
      if (extra.whole) { if ((e as DOMException)?.name === 'QuotaExceededError') extra.short?.(); return null }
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
      if ((e as DOMException)?.name === 'QuotaExceededError') extra.short?.()
      try {
        await change(both, [['sessions', null]], (all: SessionRecord[]) => into(all, bare, [{ store: 'cache', del: id }]))
        break
      } catch {
        return null
      }
    }
  }
  releaseFilm(id, kept.film?.on ?? 0)
  setCount((await listSessions()).length)
  if (typeof window !== 'undefined') dispatchEvent(new Event('pacer-kept'))   // the library may be open already
  return kept
}

/** SRV-100: it was opened from what is kept of it, which stays as it is: written anew it would want its room twice, and in a full browser it would lose its laps, with no file to read them from. */
export async function opened(id: string): Promise<SessionRecord | null> {
  let rec: SessionRecord | null = null
  await change(['sessions'], [['sessions', id]], (was?: SessionRecord) => {
    rec = was ? { ...was, savedAt: Date.now(), ...(was.lib?.at === was.savedAt ? { lib: { ...was.lib, at: Date.now() } } : {}) } : null
    return rec ? [{ store: 'sessions', put: rec }] : []
  })
  if (rec && typeof window !== 'undefined') dispatchEvent(new Event('pacer-kept'))
  return rec
}

/** SRV-103: what was kept of two karts' files as of one recording: only the files of its first one's camera are left in it, with what the driver wrote, and its laps are to be read again.
 *  `own`: the files of one of the cameras, among all that were chosen. Else the mixed record would be the fuller one, and neither recording kept beside it. */
export const unmix = (key: string, own: ChapterFile[], all: ChapterFile[]): Promise<void> => change(['sessions', 'cache'], [['sessions', null]], (kept: SessionRecord[]) => {
  const is = (c: ChapterRef, of: ChapterFile[]): boolean => refsOf(of).some((f) => f.name === c.name && f.size === c.size && f.lastModified === c.lastModified), rest = all.filter((f) => !own.includes(f))
  return kept.filter((r) => r.key === key && r.chapters.some((c) => is(c, own)) && r.chapters.some((c) => is(c, rest))).flatMap((r): Write[] => {
    const mine = is(r.chapters[0]!, own)
    return [{ store: 'sessions', put: { ...r, cached: false, lib: undefined, lapCount: 0, fastestS: null, fastestN: null, lapTimes: [], sum: undefined, chapters: r.chapters.filter((c) => is(c, own) === mine) } }, { store: 'cache', del: r.id }]
  })
}).catch((e) => console.warn('[recent] not taken apart:', e))

/** SRV-41: the film beside a log was taken off: without this its record, which has more files than the log alone, would stay as it was. */
export const dropFilm = (key: string, log: ChapterFile): Promise<void> => (releaseFilm(sessionId(key, log.file)), change(['sessions'], [['sessions', null]], (all: SessionRecord[]) =>
  all.filter((r) => r.id === sessionId(key, log.file) && r.film).map(({ film: _, ...r }): Write => ({ store: 'sessions', put: { ...r, chapters: r.chapters.slice(0, 1) } }))))

/** What the user set on an open recording, into its record, and the Session with it into the cache, so that a reopen shows both
 *  with no work. Nothing for an unkept session, nor for one another tab took out meanwhile (WEB-134). */
async function saveSet(session: Session, chapters: ChapterFile[], set: (was: SessionRecord) => Partial<SessionRecord>, /** All that is set, where that is no line: the kept Session keeps the lines that another tab has set since, for one press on the map's colours took them away (SRV-97.39). */ only?: Partial<Session>): Promise<{ id: string; date: number } | void> {
  chapters = wholeOf(chapters)
  const first = chapters[0]?.file
  if (!first) return
  let is: { id: string; date: number } = { id: sessionId(session.key, first), date: first.lastModified }
  const refs = refsOf(chapters)
  await change(['sessions', 'cache'], [['sessions', null]], (all: SessionRecord[]) => {
    const was = homeOf(all, session.key, refsOf(chapters))
    if (!was) return []
    is = { id: was.id, date: was.date }
    const now = laid(session, filmSince({ film: session.raw?.logger?.film, chapters: refs }, was))
    // WEB-172: of some chapters alone, the lines and laps are not the fuller recording's.
    return was.chapters.length > wholeOf(chapters).length ? [] : [{ store: 'sessions', put: { ...was, ...set(was) } }, { store: 'cache', edit: [was.id, (c: CachedSession) => ((c.session.rules ?? 0) > (session.rules ?? 0) ? c : only && isOther(session, was) ? { ...c, session: { ...c.session, ...only } } : { ...c, due: undefined, session: now })] }]   // SRV-100: read again in another tab meanwhile
  })
  return is
}
/** WEB-179: these lines are the newest now. Those on the Earth stay until `saveEarth` has the new ones, for the other chapters alone: were the page
 *  closed in between, they would have none. */
const earthly = (s: Session, was: SessionRecord): Partial<SessionRecord> => (was.earth ? { earth: { ...was.earth, by: frameOf(s) } } : {})
/** WEB-54: after an edit of a line: the lines, and all that came of them (WEB-154: the laps, where the start line moved; what
 *  the library read off the old ones goes). */
/** Sector lines that were drawn and are not in the record yet: in the very moment, for what the record asks first is dropped with the page. By record; there for some tenths of a second (SRV-97.39). */
const DRAWN = 'pacer.lines'
interface Drawn { at: number; lines: NonNullable<SessionRecord['sectorLines']>; frame: [number, number, number]; /** So many files were open: of some alone they are not the fuller recording's. */ n: number
  /** SRV-103: the laps are to be cut anew by it, which only an open recording can be: its start line, where that was moved, and the laps that are out. */ cut?: { start?: SessionRecord['startLine']; out: number[]; /** What was kept to do in a corner went with the line already. */ went?: 1 } }
/** The moments at which this very tab drew: what it finds of them is not another's. */
const mine = new Set<number>()
/** When the record's lines were read for it: what another tab has drawn since is not in it. */
export const readAt = new WeakMap<Session, number>()
/** The figures that come of the sector lines (Session.stats). */
export const LINE_TABLES = ['sectors', 'splits', 'lapS', 'sectorGuides', 'quickestS'] as const
/** Kept Sessions that were given lines and not timed by them yet (`settleLines`): app/Sectors.tsx does it once they are open. */
export const untimed = new WeakSet<Session>()
const drawn = (): Record<string, Drawn> => { try { return JSON.parse(localStorage.getItem(DRAWN) ?? '{}') as Record<string, Drawn> } catch { return {} } }
const hold = (id: string, d: Drawn | null): void => { const { [id]: _, ...rest } = drawn(), all = d ? { ...rest, [id]: d } : rest; try { if (Object.keys(all).length) localStorage.setItem(DRAWN, JSON.stringify(all)); else localStorage.removeItem(DRAWN) } catch { /* storage off or full: the record has it in a moment */ } }
/** Answers with what takes them off again. `cut`: the start line or the laps that count, too: they were in the record only once the laps had been cut, seconds later on a phone (SRV-103). */
export function holdLines(session: Session, chapters: ChapterFile[], at: number, cut = false): () => void {
  const first = wholeOf(chapters)[0]?.file, id = first && sessionId(session.key, first)
  if (!id) return () => {}
  mine.add(at)
  hold(id, { at, lines: session.sectorLines ?? [], frame: frameOf(session), n: wholeOf(chapters).length, ...(cut || drawn()[id]?.cut ? { cut: { ...(session.track.fitted ? { start: startOf(session) } : {}), out: session.out ?? [] } } : {}) })
  return () => { if (drawn()[id]?.at === at) hold(id, null) }
}
/** Of the line that is held, if one is. */
export const wentAlong = (s: Session, chapters: ChapterFile[]): void => { const r = refsOf(chapters)[0], id = r && sessionId(s.key, r), d = id && drawn()[id]; if (d && d.cut) hold(id, { ...d, cut: { ...d.cut, went: 1 } }) }
export const isHeld = (at: number): boolean => Object.values(drawn()).some((d) => d.at === at)
/** SRV-103: what was done to this recording and is not in its record: the page had gone first, or there was no room. Newer than the record, or it is another tab's by now. */
export async function heldLines(session: Session, chapters: ChapterFile[]): Promise<StoredLines & { went: boolean } | null> {
  const refs = refsOf(chapters), id = refs[0] && sessionId(session.key, refs[0])
  if (!id || !drawn()[id]) return null
  await settleLines()
  const d = drawn()[id], rec = await get<SessionRecord>('sessions', id).catch(() => undefined)
  if (!d || d.n !== refs.length || `${d.frame}` !== `${frameOf(session)}`) return null
  if ((rec?.linesAt ?? 0) >= d.at) { hold(id, null); return null }
  return { start: d.cut?.start, sectors: d.lines, out: d.cut?.out, went: !!d.cut?.went }
}
/** SRV-103: where a film lies on a logger's laps, put there by hand: here from the press on, for it was written with the whole recording, in a moment. By record, with the files it is of. */
const LAID = 'pacer.film'
type Laid = Pick<SessionRecord, 'film'> & { of: string }
const filesOf = (all: readonly ChapterRef[]): string => JSON.stringify(all.map((c) => [c.name, c.size]))
const heldFilms = (): Record<string, Laid> => { try { return JSON.parse(localStorage.getItem(LAID) ?? '{}') as Record<string, Laid> } catch { return {} } }
const setFilms = (all: [string, Laid][]): void => { try { if (all.length) localStorage.setItem(LAID, JSON.stringify(Object.fromEntries(all.slice(-20)))); else localStorage.removeItem(LAID) } catch { /* off or full: the record has it in a moment */ } }
export function holdFilm(s: Session, chapters: ChapterFile[]): void {
  const refs = refsOf(wholeOf(chapters)), id = refs[0] && sessionId(s.key, refs[0])
  if (id) setFilms([...Object.entries(heldFilms()).filter(([k]) => k !== id), [id, { film: s.raw.logger?.film, of: filesOf(refs) }]])
}
/** `on`: what is in the record now; a later one stays. */
const releaseFilm = (id: string, on = Infinity): void => { const all = Object.entries(heldFilms()), rest = all.filter(([k, h]) => k !== id || (h.film?.on ?? 0) > on); if (rest.length < all.length) setFilms(rest) }
/** That of these files, where the record does not have it. */
export const heldFilm = (key: string, refs: ChapterRef[]): SessionRecord['film'] => { const h = heldFilms()[sessionId(key, refs[0]!)]; return h?.of === filesOf(refs) ? h.film : undefined }
/** The place the record has, where it is of the same files and was put there later than this one. */
const filmSince = (is: Pick<SessionRecord, 'film' | 'chapters'>, was?: SessionRecord): SessionRecord['film'] => (was?.film?.on && is.film && was.film.on > (is.film.on ?? 0) && filesOf(is.chapters) === filesOf(was.chapters) ? was.film : undefined)
/** What a page that went left there. With other files in the record (it had no film yet) it waits for the film to be brought again. */
async function settleFilms(): Promise<void> {
  const all = Object.entries(heldFilms()), there: [string, number][] = []
  if (all.length) await change(['sessions', 'cache'], [['sessions', null]], (recs: SessionRecord[]) => all.flatMap(([id, h]): Write[] => {
    const was = recs.find((r) => r.id === id)
    if (!was?.film || h.of !== filesOf(was.chapters)) return []
    there.push([id, h.film?.on ?? 0])
    return (was.film.on ?? 0) >= (h.film?.on ?? 0) ? [] : [{ store: 'sessions', put: { ...was, film: h.film } }, { store: 'cache', edit: [id, (c: CachedSession): CachedSession => ({ ...c, session: laid(c.session, h.film) })] }]
  })).then(() => there.forEach(([id, on]) => releaseFilm(id, on)), (e) => console.warn('[film] its place was not taken over:', e))
}
/** What a page that went left there, into the record and the kept Session, which is timed by them when it is opened. */
async function settleLines(): Promise<void> {
  const all = Object.entries(drawn())
  if (!all.length) return
  try { await change(['sessions', 'cache'], [['sessions', null]], (recs: SessionRecord[]) => all.flatMap(([id, d]): Write[] => {
    const was = recs.find((r) => r.id === id)
    if (!was || d.cut || was.chapters.length > d.n || (was.linesAt ?? 0) >= d.at || JSON.stringify(was.sectorLines ?? []) === JSON.stringify(d.lines)) return []
    return [{ store: 'sessions', put: { ...was, sectorLines: d.lines, sectorFrame: d.frame, linesAt: d.at, ...(was.earth ? { earth: { ...was.earth, by: d.frame } } : {}) } }, { store: 'cache', edit: [id, (c: CachedSession): CachedSession => {
      const stats = c.session.stats && { ...c.session.stats }, here = `${frameOf(c.session)}` === `${d.frame}`
      for (const k of LINE_TABLES) delete stats?.[k]
      return { ...c, due: here && d.lines.length ? 1 : undefined, session: { ...c.session, ...(stats ? { stats } : {}), sectorLines: here ? d.lines : undefined } }
    }] }]
  })) } catch (e) { return console.warn('[recent] lines not taken over:', e) }
  for (const [id, d] of all) if (!d.cut && drawn()[id]?.at === d.at) hold(id, null)
}
/** Whether these are other lines than the record's, or other laps are left out: opened again, a recording is written with the ones it has. */
const isOther = (s: Session, was: SessionRecord): boolean => JSON.stringify([s.sectorLines ?? [], s.out ?? [], s.track.fitted ? startOf(s) : null]) !== JSON.stringify([was.sectorLines ?? [], was.out ?? [], s.track.fitted ? was.startLine ?? null : null])
/** Set by this tab, now. */
const own = (): { linesAt: number } => { const linesAt = Date.now(); mine.add(linesAt); return { linesAt } }
/** SRV-103: named, or read again, in a tab that has not seen what another drew or left out since: that stays, and is laid on when the recording is opened the next time. */
function theirs(s: Session, was: SessionRecord, known: number): Partial<SessionRecord> {
  if (!was.linesAt || was.linesAt <= known || mine.has(was.linesAt) || `${was.sectorFrame}` !== `${frameOf(s)}` || JSON.stringify([was.sectorLines ?? [], was.out ?? []]) === JSON.stringify([s.sectorLines ?? [], s.out ?? []])) return {}
  hold(was.id, { at: Date.now(), lines: was.sectorLines ?? [], frame: frameOf(s), n: was.chapters.length, cut: { out: was.out ?? [] } })
  return { sectorLines: was.sectorLines, out: was.out, linesAt: was.linesAt }
}
const elsewhere = (): never => { throw new Elsewhere() }
/** `known`: when this tab last set or read them. Throws `Elsewhere`, and keeps nothing, where another tab set them after that. */
export class Elsewhere extends Error {}
export const saveLines = async (session: Session, chapters: ChapterFile[], known = Infinity, now = Date.now()): Promise<{ id: string; date: number } | void> => {
  chapters = wholeOf(chapters)
  mine.add(now)
  const sum = await sumOf(session)
  return saveSet(session, chapters, (was) => ({ ...(!isOther(session, was) ? {} : (was.linesAt ?? 0) > known && !mine.has(was.linesAt!) ? elsewhere() : { linesAt: now }), ...earthly(session, was), ...linesOver(session, was), sectorLines: session.sectorLines ?? [], out: session.out, ...(session.track.fitted || session.out || was.out ? { ...(session.track.fitted ? { startLine: startOf(session) } : {}), ...lapsOf(session), sum, lib: undefined, ...((session.rules ?? 0) > (was.rules ?? 0) ? { rules: session.rules!, stale: 1 as const } : {}) } : {}) }))
}

/** SRV-100: it was read again by the rules of today: its laps, and what the driver set on it where that lies now. */
export async function saveNewer(session: Session, chapters: ChapterFile[], known = Infinity): Promise<SessionRecord | null> {
  chapters = wholeOf(chapters)
  const sum = await sumOf(session), is = await saveSet(session, chapters, (was) => ({ ...earthly(session, was), track: session.track.name, ...(session.sectorLines ? { sectorLines: session.sectorLines } : {}), startLine: startOf(session), sectorFrame: frameOf(session), ...own(), ...lapsOf(session), sum, lib: undefined, rules: session.rules!, stale: 1, ...theirs(session, was, known) }))
  if (!is) return null
  await write([{ store: 'social', del: `~lib:${is.id}` }])   // as in `saveSteadier`
  dispatchEvent(new Event('pacer-kept'))
  return (await get<SessionRecord>('sessions', is.id)) ?? null
}
/** Asked, or nothing to ask. */
export const saveAsked = (id: string, set: Pick<SessionRecord, 'asked'> | { stale: undefined }): Promise<void> => change(['sessions'], [['sessions', id]], (was?: SessionRecord) => (was ? [{ store: 'sessions', put: { ...was, ...set } }] : []))

/** WEB-172: the recording is of a track the user has just saved: named, and timed by that track's own line from then on (Session.adopt_track). */
export const saveTrack = async (session: Session, chapters: ChapterFile[], known = Infinity): Promise<{ id: string; date: number } | void> => {
  chapters = wholeOf(chapters)
  const sum = await sumOf(session)
  return saveSet(session, chapters, (was) => ({ ...earthly(session, was), track: session.track.name, startLine: undefined, sectorLines: session.sectorLines ?? [], sectorFrame: frameOf(session), ...own(), ...lapsOf(session), sum, lib: undefined, ...theirs(session, was, known) }))
}

const ends = (e: Earth | undefined): number[] => (e ? [...(e.start ?? []), ...e.sectors.flat()].flat() : [])
/** WEB-179: the lines as they lie on the Earth, into the record of the recording, also when only some of its chapters are open: the next opening,
 *  of any of them, is timed by these (sidecar.py). Its row stays as it is until then (library.upsert). */
export async function saveEarth(session: Session, chapters: ChapterFile[], e: Earth): Promise<void> {
  chapters = wholeOf(chapters)
  if (!chapters[0]) return
  const by = frameOf(session)
  await change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => {
    const was = homeOf(all, session.key, refsOf(chapters))
    if (!was) return []
    const part = was.chapters.length > wholeOf(chapters).length, next: Earth = { ...(part && !e.start && was.earth?.start ? { start: was.earth.start, sure: was.earth.sure } : e), sectors: e.sectors }, a = ends(was.earth), b = ends(next)
    // Given to these chapters by the record, not set on them: 1e-9 degrees are 0.1 mm.
    if (part && was.earth && was.earth.sure === next.sure && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < 1e-9)) return []
    return [{ store: 'sessions', put: { ...was, earth: { ...next, by } } }]
  })
}
/** The lines set on this recording with other chapters open than now, which this Session does not have yet. */
export async function earthOf(session: Session, chapters: ChapterFile[]): Promise<Earth | null> {
  if (!wholeOf(chapters)[0]) return null
  const all = await getAll<SessionRecord>('sessions').catch((): SessionRecord[] => []), files = refsOf(chapters), home = homeOf(all, session.key, files)
  const e = home?.earth ?? all.find((r) => r.earth && r.key === session.key && r.chapters.length < files.length && partOf(r, { key: r.key, chapters: files } as SessionRecord))?.earth
  return e && `${e.by}` !== `${frameOf(session)}` ? e : null
}

export interface StoredLines { out?: number[] | undefined; start: SessionRecord['startLine']; sectors: [number, number, number, number][] }
/** SRV-100: what the driver had left out of this very recording, all its files together. */
export async function outOf(session: Session, chapters: ChapterFile[]): Promise<number[] | undefined> {
  const refs = refsOf(chapters), rec = homeOf(await getAll<SessionRecord>('sessions').catch(() => []), session.key, refs)
  return rec?.chapters.length === refs.length ? rec.out : undefined
}
/** WEB-54: the lines a fresh scan of these files should get back, or null. `alone`: nothing else will give it those of `earthOf`. */
export async function storedSectors(session: Session, chapters: ChapterFile[], alone = false): Promise<StoredLines | null> {
  const first = wholeOf(chapters)[0]?.file
  if (!first || session.sectorLines) return null
  await settleLines()
  readAt.set(session, Date.now())
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  if (!alone && (await heldLines(session, chapters) || await earthOf(session, chapters))) return null   // Sectors.tsx puts those on
  const f = rec?.sectorFrame, now = frameOf(session), own = session.track.sectors, out = rec?.out?.length && rec.chapters.length === wholeOf(chapters).length ? rec.out : undefined
  if (own && !rec?.sectorLines && !rec?.startLine) return { start: undefined, sectors: own, out }   // WEB-172: those saved with the track
  if (!(rec?.startLine || rec?.sectorLines?.length) || !f || f[0] !== now[0] || f[1] !== now[1] || f[2] !== now[2]) return out ? { start: undefined, sectors: own ?? [], out } : null   // by the clock: whatever became of the lines
  return { start: rec.startLine, sectors: rec.sectorLines ?? [], out }
}

/** WEB-59: after a pick of the map line's mode. */
export const saveLineMode = async (session: Session, chapters: ChapterFile[]): Promise<void> => {
  if (session.lineMode) await saveSet(session, chapters, () => ({ lineMode: session.lineMode }), { lineMode: session.lineMode })
}

/** WEB-59: the mode a fresh scan of these files should open on, or null. */
export async function storedLineMode(session: Session, chapters: ChapterFile[]): Promise<string | null> {
  const first = wholeOf(chapters)[0]?.file
  if (!first || session.lineMode) return null
  const rec = await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined)
  return rec?.lineMode ?? null
}

/** SRV-35: after the switch of the steadier times, and once they are there: the kept Session has them. */
export const saveSteadier = async (session: Session, chapters: ChapterFile[]): Promise<void> => {
  const is = await saveSet(session, chapters, (was) => ({ steadier: session.steadier ?? was.steadier }), { steadier: session.steadier })
  if (is) await write([{ store: 'social', del: `~lib:${is.id}` }])   // SRV-40: its best lap as Compare has it (storeLaps.ts) is of before the drift was known
}
/** What a fresh scan of these files was last looked at by. */
export async function storedSteadier(session: Session, chapters: ChapterFile[]): Promise<boolean> {
  const first = wholeOf(chapters)[0]?.file
  return !!first && !!(await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined))?.steadier
}

/** SRV-48: after the film was read, and the switch of its times. */
export const saveFilm = async (session: Session, chapters: ChapterFile[]): Promise<void> => void (await saveSet(session, chapters, () => ({ byFilm: session.film }), { film: session.film }))
/** What the film told of these files, at the line their laps are cut by now. */
export async function storedFilm(session: Session, chapters: ChapterFile[]): Promise<FilmTimes | undefined> {
  const first = wholeOf(chapters)[0]?.file, film = first && (await get<SessionRecord>('sessions', sessionId(session.key, first)).catch(() => undefined))?.byFilm
  return film?.of === filmOf(session) ? film : undefined
}
/** The films that are being read, or were stopped, each in a row of its own that goes when it is done; the last few, for a start line that was moved leaves one behind. No picture is in them.
 *  SRV-103: it was one row for all (`~film`, still read): two tabs took it from each other, and the end of one took the other's. */
const HALF = '~film', MOST_HALVES = 4, halves = (): IDBKeyRange => IDBKeyRange.bound(HALF, `${HALF}!`)
export const filmId = (s: Session, chapters: ChapterFile[]): string => `${wholeOf(chapters)[0] ? sessionId(s.key, wholeOf(chapters)[0]!.file) : s.key} ${filmOf(s)}`
export const keepHalf = <T extends { of: string }>(of: string, half: T | null): Promise<void> => change(['cache'], [['cache', halves()]], (was: { id: string; of: string; at?: number }[]) => [
  ...was.filter((h) => h.of !== of).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(MOST_HALVES - 1).concat(was.filter((h) => h.of === of)).map((h): Write => ({ store: 'cache', del: h.id })),
  ...(half ? [{ store: 'cache' as const, put: { ...half, id: `${HALF} ${of}`, at: Date.now() } }] : [])]).catch(() => {})
export const halfOf = async <T extends { of: string }>(of: string): Promise<T | null> => (await getAll<T>('cache', halves()).catch(() => [])).find((h) => h.of === of) ?? null
