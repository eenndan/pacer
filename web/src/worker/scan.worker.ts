// The scan worker (WEB-PLAN §3.2): group the dropped files, read the newest recording's GPS,
// run the lap pipeline on the WASM core, and hand the Session back with its typed arrays
// transferred. The main thread never computes.
//
// In:  { files: { file: File, name: string, dir?: string }[] }   (File only: a FileSystemFileHandle
//      is not structured-cloneable in every browser, so boot.ts strips it)
// Out: ScanWorkerMessage, below.

import { LANG } from '../kit/lang'
import type { ChapterFile, RawTelemetry, Recording, Session } from '../contracts'
import type { OnRoad } from '../compare/motion'
import type { Aside } from './refusals'
import { AnalysisError, analyzeDetailed, type Analysis, type AnalyzeOptions, type LatePatch } from '../analysis/index'
import type { SectorLine } from '../analysis/sectors'
import { newer, type Old } from '../analysis/newer'
import type { TrackSeed } from '../analysis/track'
import { summarize } from '../analysis/stats'
import { degraded } from '../analysis/timing'
import { loadCore, type Line } from '../core/index'
import { savedTracks } from './saved'
import { shown, WHY_SHORT } from '../analysis/unread'
import { groupRecordings, hasGpmfTrack, nowhere, parseGoProName, readRecording, refusalOf, UnreadError, type ChapterVideo, type DemuxedRecording } from '../demux/index'
import { isMixed } from '../demux/seams'

export interface ScanRequest {
  files: ChapterFile[]
  /** WEB-22: the demo's packed telemetry (src/demo/format.ts) instead of files. */
  demo?: ArrayBuffer
  /** SRV-103: of several recordings the one with this file (its place in `files`), not the newest. */
  want?: number
  /** Absolute URL of core.wasm: the page knows its base, a worker in assets/ does not. */
  coreUrl: string
  /** WEB-54: the SECTORS / SPLITS tables for these lines (or, with `suggest`, for the lines Add
   *  sector places, chosen here). The worker re-derives the session's laps from `raw` (the stored
   *  Session's GPS) once, then answers every later request for the same key from memory. */
  sectors?: SectorsRequest
  /** SRV-90: what the camera felt of the road, read from `files` for these laps (compare/road.ts): motion.ts onRoad's own arguments. */
  /** SRV-100: a kept Session, to be read again by the rules of today (analysis/newer.ts). */
  older?: Old
  road?: { laps: { m: ArrayLike<number>; at: ArrayLike<number> }[]; ref: number; on: (ArrayLike<number> | null)[] }
}

export interface SectorsRequest {
  seq: number
  key: string
  /** Sent with the first request only (and again if the worker answers 'need-raw'). */
  raw?: RawTelemetry
  /** WEB-154: with it, what the session's own scan measured off the IMU. */
  kept?: AnalyzeOptions['kept'] & { lagS: number }
  /** WEB-154: the session's start/finish line where it is not the loader's (with `retime`, the one to cut the laps by) and
   *  whether the user placed it. */
  start?: Line | undefined
  confirmed?: boolean | undefined
  /** WEB-172, with `raw`: where the session's line was when it was opened, and of which track. */
  home?: AnalyzeOptions['home']
  /** WEB-172: answer with the start line and `lines` as a track to be saved. */
  asTrack?: boolean
  /** WEB-179: answer with these lines on the Earth in the session's own metres. */
  local?: TrackSeed['start'][]
  /** SRV-35: answer with its passes of the start line, the receiver's drift taken out. */
  steady?: boolean
  /** SRV-100: Session.out, always as it is to be. */
  out?: number[]
  /** WEB-154: answer with the Session as that line cuts it, too. */
  retime?: boolean
  lines?: SectorLine[]
  /** Place this many evenly spaced lines (Session.suggest_sectors) instead of `lines`. */
  suggest?: number
  /** WEB-55: with `suggest` = n + 1, keep these n lines and append only the last suggested one
   *  (Session.suggest_sector(n): Add sector once a line has been moved). */
  keep?: SectorLine[]
}

export type ScanWorkerMessage =
  | { type: 'progress'; done: number; total: number }
  /** SRV-96: the best lap of the recording that is being opened, ahead of its `session`; only one to stand by, with nothing missing of the recording. `chapters` as there. */
  | { type: 'best'; key: string; chapters: number[]; n: number; of: number; timeS: number; provisional: boolean }
  /** WEB-36: Session.g (and, only where the cross-check refused, the re-derived brake / coast /
   *  coaching) for the session posted just before, by its key. */
  | { type: 'late'; key: string; patch: LatePatch }
  | {
      type: 'session'
      session: Session
      /** WEB-36: a 'late' message follows (the g-meter, computed after this one is shown). */
      more?: boolean
      video: ChapterVideo[]
      /** The opened recording's chapters, in chapter order, as places in the request's files: two folders can hold
       *  files of one name (WEB-151). */
      chapters: number[]
      /** WEB-151: with several recordings handed over, which one opened and what was set aside, and why. */
      aside?: string
      /** SRV-100: of those the ones that could not be read, and what to do. */
      left?: string
      /** WEB-313: the videos without telemetry that came with one that was opened as such, by names like its own (as `chapters`). */
      plain?: number[]
      /** Keys of the other recordings in the drop, not opened (WEB-7: open the newest). */
      otherRecordings: string[]
      /** SRV-103: a part of it, or another recording before it, could not be read to its end. */
      cutOff?: boolean
      /** SRV-103: when the opened one began, where another has its name. */
      began?: string
      /** SRV-103: those of them that can be opened (of many the later ones were not looked into), by what the line above calls them, and their files (as `chapters`). */
      others?: [name: string, files: number[]][]
    }
  | { type: 'error'; line: string }
  | { type: 'road'; laps: (OnRoad | null)[] }
  | { type: 'newer'; session: Session | null }

/** WEB-54: the answer to a SectorsRequest (a sectors-only worker posts nothing else); `tables`
 *  null when there is nothing to time. */
/** WEB-154: what of a Session hangs on its start/finish line. */
export type Cut = Pick<Session, (typeof CUT)[number]>
const CUT = ['laps', 'track', 'summary', 'lapEdges', 'timing', 'noLaps', 'corners', 'ideal', 'coaching', 'brake', 'coast', 'stats', 'out', 'days', 'holed'] as const
export type SectorsWorkerMessage =
  | { type: 'sectors'; seq: number; key: string; lines: SectorLine[]; tables: SectorStats | null; ms: number; cut?: Cut; circuit?: Omit<TrackSeed, 'name'>; local?: Line[]; steady?: Session['steady'] }
  | { type: 'sectors'; seq: number; key: string; needRaw: true }

// The DOM lib's Worker has the same postMessage/onmessage shape as the worker scope (whose
// lib clashes with DOM's in one tsconfig).
const scope = self as unknown as Worker
const post = (m: ScanWorkerMessage, transfer: Transferable[] = []) => scope.postMessage(m, transfer)
const postSectors = (m: SectorsWorkerMessage) => scope.postMessage(m)

/** Every distinct ArrayBuffer under `obj`'s typed arrays (one level of nesting is all a Session has). */
function buffersOf(...objs: object[]): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>()
  const visit = (v: unknown, depth: number) => {
    if (ArrayBuffer.isView(v)) {
      if (v.buffer instanceof ArrayBuffer && v.buffer.byteLength) out.add(v.buffer)
    } else if (v && typeof v === 'object' && depth < 3) {
      for (const x of Object.values(v)) visit(x, depth + 1)
    }
  }
  for (const o of objs) visit(o, 0)
  return [...out]
}

/** WEB-285: another logger's file (demux/logger.ts, fetched for one alone), told by its name, and whether there is a log in it. */
const logged = (r: Recording): boolean => /\.(vbo|csv|gpx)$/i.test(r.chapters[0]!.name)
const logger = () => import('../demux/logger')
const isLog = (r: Recording): Promise<boolean> => logger().then((m) => m.looksLogged(r.chapters[0]!))

/** WEB-41: the recording to open — the newest with a GoPro metadata track (a newer phone clip in
 *  the same drop must not hide the GoPro one), else (WEB-151) the newest that is a whole video. The
 *  moovs are read newest first and the search stops at the first hit. */
async function pick(recs: Recording[]): Promise<Recording | undefined> {
  if (recs.length < 2) return recs[0]
  for (const r of recs) if (!logged(r) && await hasGpmfTrack(r)) return r
  for (const r of recs) if (logged(r) && await isLog(r)) return r
  // WEB-313: of a helmet camera's parts the first, not the newest.
  for (const r of recs) if (await plain(r)) return [r, ...await others(r, recs)].sort((a, b) => a.chapters[0]!.name.localeCompare(b.chapters[0]!.name, 'en', { numeric: true }))[0]
  return undefined
}

const plain = async (r: Recording): Promise<boolean> => !logged(r) && (await refusalOf(r.chapters[0]!.file)) === 'no_telemetry'
/** The other whole videos without telemetry whose names are as this one's but for their numbers. */
const others = async (rec: Recording, recs: Recording[]): Promise<Recording[]> => {
  const like = (r: Recording) => r.chapters[0]!.name.toLowerCase().replace(/\d+/g, '#'), all = recs.filter((r) => r !== rec && like(r) === like(rec)), is = await Promise.all(all.map(async (r) => await plain(r) && !(await hasGpmfTrack(r))))
  return all.filter((_, i) => is[i])
}

/** WEB-151: what is said of files that did not open: a chunk of its own, that a good recording alone never fetches. */
const words = () => import('./refusals').then((m) => (m.withLib({ WHY_SHORT, shown, parseGoProName }), m))
const ASIDES = 12   // so many are looked into: of a card's sixty, three are named (`shown`), and the laps wait for no more
/** A recording that is not the one that opened: null when it could be opened by itself, else why each chapter cannot
 *  (studio/chapters.py open_candidates). */
const aside = async (r: Recording): Promise<Aside> =>
  logged(r) ? [r, (await isLog(r)) ? null : ['not_video']] : [r, (await hasGpmfTrack(r)) ? null : await Promise.all(r.chapters.map((c) => refusalOf(c.file)))]

/** WEB-41: no lap can be timed (no GPS, or the kart never moved), but the video plays: a Session
 *  with no laps and the reason as its notice; the view shows the video and that line only. */
function videoOnly(raw: RawTelemetry, meta: { key: string; name: string; bytes: number }, notice: string): Session {
  const none = new Float64Array(0)
  return {
    ...meta, t: none, mediaT: none, x: none, y: none, dist: none, speed: none, laps: [],
    track: { name: null, provisional: true, line: [0, 0, 0, 0] },
    summary: summarize([]),
    raw: { ...raw, t: none, mediaT: none, lat: none, lon: none, alt: none, speed: none,
      dop: new Float32Array(0), fix: new Uint8Array(0) },
    notice, videoOnly: true,
  }
}

/** WEB-151: opens the first of the recordings that can be; one whose bytes stop coming is set aside, and the next tried. */
async function scan(files: ChapterFile[], coreUrl: string, want?: ChapterFile): Promise<void> {
  const recs = groupRecordings(files), began = new Map<Recording, number>(), whole = new Set<Recording>()   // whose chapters were looked at, and are of one camera
  /** SRV-103: of two karts' files by the same names each is a recording of its own (demux/apart.ts). */
  const split = async (rec: Recording, twins: ChapterFile[]): Promise<boolean> => {
    const parts = await (await import('../demux/apart')).takeApart(rec, twins, began, (done, total) => post({ type: 'progress', done, total }))
    for (const r of parts) whole.add(r)
    recs.splice(recs.indexOf(rec), 1, ...parts)
    return parts.length > 1
  }
  // The core compiles while the file is read.
  const core = loadCore(coreUrl), tracks = savedTracks()
  let noCore = false // no recording's fault: none is tried after it
  core.catch(() => (noCore = true))
  const failed = new Set<Recording>()
  let err: unknown
  for (const rec of [...recs]) if (parseGoProName(rec.chapters[0]!.name)) {
    const twins = files.filter((f) => !rec.chapters.includes(f) && f.dir === rec.chapters[0]!.dir && rec.chapters.some((c) => c.name.toUpperCase() === f.name.toUpperCase() && !(c.file.size === f.file.size && (c.file as File).lastModified === (f.file as File).lastModified)))
    if (twins.length) await split(rec, twins)
  }
  for (;;) {
    const left = recs.filter((r) => !failed.has(r)), rec = (want && left.find((r) => r.chapters.includes(want))) ?? await pick(left)
    if (!rec) break
    try {
      if (await openOne(rec, recs, files, core, failed, tracks, whole.has(rec) ? null : split, began)) return
    } catch (e) {
      if (noCore) throw e
      if (!(e instanceof UnreadError || (e as Error)?.name === 'LoggerError')) console.error(e)
      err = e
      failed.add(rec)
    }
  }
  const say = await words()
  post({ type: 'error', line: recs.length > 1 ? say.noneOpened(await Promise.all(recs.map(aside)), failed) : (err as Error)?.name === 'LoggerError' ? (err as Error).message : say.failure(err instanceof UnreadError ? err.chapters : null) })
}

async function openOne(rec: Recording, recs: Recording[], files: ChapterFile[], core: ReturnType<typeof loadCore>, failed: Set<Recording>, tracks: Promise<TrackSeed[]>, split: ((rec: Recording, twins: ChapterFile[]) => Promise<boolean>) | null, began: Map<Recording, number>): Promise<boolean> {
  const first = rec.chapters[0]!
  // Looked into while the telemetry is read. The desktop's listing is of the folder: here, of what came from the same one.
  const more = recs.length > 1 && !logged(rec) && !(await hasGpmfTrack(rec)) ? await others(rec, recs) : []
  const rest = recs.length > 1 ? Promise.all(recs.filter((r) => r !== rec && !more.includes(r)).map((r, k): Aside | Promise<Aside> => k < ASIDES ? aside(r) : [r, null])) : null

  let last = 0
  const onProgress = (done: number, total: number): void => {
    const now = performance.now()
    if (done < total && now - last < 33) return // ~30 messages a second is plenty for a bar
    last = now
    post({ type: 'progress', done, total })
  }
  const log = logged(rec) ? await logger() : null
  const raw = log ? await log.readLogger(first, onProgress) : await readRecording(rec, onProgress, { imu: true, // GYRO + GRAV from the same payloads: the GPS lag is measured off them
    // Not another recording's by the same name (SRV-103): its chapter 1 is not this one's.
    listed: files.filter((f) => f.dir === first.dir && !recs.some((r) => r !== rec && r.key === rec.key && r.chapters.includes(f))).map((f) => f.name) })
  if (split && !log && isMixed(raw as DemuxedRecording, raw.chapterNames!.map((n) => parseGoProName(n)?.chapter ?? 0)) && await split(rec, [])) return false
  const names = raw.chapterNames ?? rec.chapters.map((c) => c.name)   // WEB-74: those it could chain
  const meta = { key: rec.key, name: names[0] + (names.length > 1 ? ` +${names.length - 1}` : ''), bytes: rec.chapters.reduce((s, c) => s + c.file.size, 0) }
  const onLaps: AnalyzeOptions['onLaps'] = ({ laps, summary, track, timing }) => {
    const best = laps.find((l) => l.n === summary.fastestN)
    if (best && timing && !degraded(timing) && !raw.absentChapters?.length && !raw.unreadChapters?.length && !raw.cutChapters?.length)
      post({ type: 'best', key: rec.key, chapters: rec.chapters.map((c) => files.indexOf(c)), n: best.n, of: laps.length, timeS: best.timeS, provisional: track.provisional })
  }
  let session: Session
  let late: (() => LatePatch) | undefined
  try {
    ;({ session, analysis: { late } } = analyzeDetailed(raw, await core, meta, { deferG: true, tracks: await tracks, onLaps, now: Date.now() }))
  } catch (err) {
    if (log && err instanceof AnalysisError) throw log.refusal(first.name, err.code === 'never-moved' ? 'the kart never moves in it' : 'it has no position that can be used')
    // SRV-41: a camera without GPS, and another logger's file beside it: the laps are in that one, and this is their film (app/filmBeside.tsx).
    if (err instanceof AnalysisError) for (const r of recs) if (logged(r) && !failed.has(r) && await isLog(r)) throw new UnreadError(rec.chapters.map((c) => [c, 'no_telemetry']))
    // Nothing to time, but the picture is there: the video-only view (only when there is video).
    const plays = raw.video.length > 0 && raw.chapterDurationS.some((d) => d > 0)
    if (!(err instanceof AnalysisError) || !(err.code === 'no-gps' || err.code === 'never-moved') || !plays)
      // Neither a time nor a picture: with no GoPro track either, the file is what is wrong, not the app.
      throw !raw.video.some((v) => v.hasGpmf) ? new UnreadError(rec.chapters.map((c) => [c, 'no_telemetry']))
        : !(err instanceof AnalysisError) && nowhere(raw) ? new UnreadError(rec.chapters.map((c) => [c, 'incomplete'])) : err
    session = videoOnly(raw, meta, err.code === 'no-gps' ? (await words()).noGps(first.name, raw, more.length) : err.message)
  }
  const asides = await rest, said = asides && (await words()).opened(names, asides, failed, (r) => when(r ?? rec, began)), left = asides && (await words()).left(asides, failed)
  // Of two by one name: when each began, or the folder it lay in.
  const apart = (r: Recording): string => when(r, began) || (r.chapters[0]!.dir && recs.some((x) => x !== r && x.key === r.key) ? `, in ${r.chapters[0]!.dir.split('/').pop()}` : '')
  const openable = asides?.filter(([r, codes]) => !codes && !failed.has(r)).map(([r]): [string, number[]] => [label(r) + apart(r), r.chapters.map((c) => files.indexOf(c))])
  // No gpsLagS: analyze measures it from raw.imu as the desktop does (studio/session.py
  // `_install_gps_lag`), and keeps the pure two-clock map where that measurement refuses.
  post(
    {
      type: 'session',
      session,
      ...(late ? { more: true } : {}),
      video: raw.video,
      // WEB-74: the chained chapters only — the video's clock skips an unread one as the laps do
      chapters: rec.chapters.flatMap((c) => names.includes(c.name) ? [files.indexOf(c)] : []),
      ...(said ? { aside: said } : {}),
      ...(left ? { left } : {}),
      ...(more.length ? { plain: more.flatMap((r) => r.chapters.map((c) => files.indexOf(c))) } : {}),
      otherRecordings: recs.filter((r) => r !== rec).map((r) => r.key),
      ...(failed.size || raw.unreadChapters?.some(([, why]) => why === 'unreadable' || why === 'gone' || why === 'no_permission') ? { cutOff: true } : {}),
      ...(apart(rec) ? { began: apart(rec) } : {}),
      ...(openable?.length ? { others: openable } : {}),
    },
    buffersOf(session, session.raw, raw.video),
  )
  if (late) postLate(session.key, late)
  return true
}
/** A recording by its number, a lone file by its name (refusals.ts label). */
const label = ({ chapters: [c, ...more] }: Recording): string => more.length ? `recording ${c!.name.slice(-8, -4)}` : c!.name

/** What tells two recordings of one name apart for a person: when their cameras were started, by GPS. */
const when = (r: Recording, began: Map<Recording, number>): string => began.has(r) ? `, started ${new Date(began.get(r)!).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''

/** WEB-36: the g-meter after the session is on screen (the first lap does not wait for it). */
function postLate(key: string, late: () => LatePatch): void {
  let patch: LatePatch = {}
  try { patch = late() } catch (e) { console.error(e) }
  post({ type: 'late', key, patch }, buffersOf(patch))
}

/** The demo (WEB-22): the packed synthetic telemetry through the same `analyze` as a drop. */
async function scanDemo(buf: ArrayBuffer, coreUrl: string): Promise<void> {
  const [{ decodeDemo }, core] = await Promise.all([import('../demo/format'), loadCore(coreUrl)])
  const raw = decodeDemo(buf)
  const { session, analysis: { late } } = analyzeDetailed(raw, core, { key: 'demo', name: 'Synthetic demo', bytes: buf.byteLength }, { gpsLagS: 0, deferG: true })
  post({ type: 'session', session, more: true, video: [], chapters: [], otherRecordings: [] }, buffersOf(session, session.raw, raw))
  if (late) postLate(session.key, late)
}

export type SectorStats = Pick<NonNullable<Session['stats']>, 'sectors' | 'splits' | 'lapS' | 'sectorGuides' | 'quickestS'>

// WEB-54: the one session this worker times sectors for (a sectors worker serves one Session).
let held: { key: string; session: Session; analysis: Analysis; at: string } | null = null

function tablesOf(a: Analysis, lines: readonly SectorLine[]): SectorStats | null {
  if (!a.sectors || !lines.length) return null
  const t = a.sectors(lines)
  return { ...(t.sectors ? { sectors: t.sectors } : {}), ...(t.splits ? { splits: t.splits } : {}),
    ...(t.lapS ? { lapS: t.lapS } : {}), ...(t.guides ? { sectorGuides: t.guides } : {}),
    ...(t.quickest ? { quickestS: t.quickest } : {}) }
}

async function sectors(r: SectorsRequest, coreUrl: string): Promise<void> {
  const t0 = performance.now()
  if (held?.key !== r.key) {
    if (!r.raw) { postSectors({ type: 'sectors', seq: r.seq, key: r.key, needRaw: true }); return }
    // The same pipeline as the scan, on the same GPS: the same laps, the same local frame (check.mjs
    // proves the tables string-equal). No IMU in a stored Session: what was measured with it comes along (WEB-154).
    held = { key: r.key, at: '', ...analyzeDetailed({ ...r.raw, imu: undefined }, await loadCore(coreUrl),
      { key: r.key, name: '', bytes: 0 }, { gpsLagS: r.kept?.lagS ?? 0, kept: r.kept ?? {}, home: r.home, out: r.out, now: Date.now() }) }
  }
  const at = r.start ? `${r.start} ${r.confirmed} ${r.out}` : ''
  if (r.asTrack || r.local) {
    postSectors({ type: 'sectors', seq: r.seq, key: r.key, lines: [], tables: null, ms: 0, ...(r.local ? { local: held.analysis.toLocal(r.local) } : { circuit: held.analysis.asTrack(r.start!, r.lines ?? []) }) })
    return
  }
  if (r.start && at !== held.at) held = { key: r.key, at, ...held.analysis.recut(r.start, !!r.confirmed, r.out ?? []) }
  const a = held.analysis
  if (r.steady) return postSectors({ type: 'sectors', seq: r.seq, key: r.key, lines: [], tables: null, ms: performance.now() - t0, steady: a.steady() })
  const sug = r.suggest !== undefined ? (a.suggestSectors?.(r.suggest) ?? []) : null
  const lines = sug ? (r.keep ? [...r.keep, ...sug.slice(-1)] : sug) : (r.lines ?? [])
  const tables = tablesOf(a, lines)
  postSectors({ type: 'sectors', seq: r.seq, key: r.key, lines: lines.map((l) => [l[0], l[1], l[2], l[3]]), tables,
    ...(r.retime ? { cut: Object.fromEntries(CUT.map((k) => [k, held!.session[k]])) as Cut } : {}),
    ...(r.retime || lines.length ? { circuit: a.asTrack(r.start ?? held!.session.track.line, lines) } : {}),   // WEB-179: kept with them
    ms: performance.now() - t0 })
}

/** SRV-90. No sensor in it, or one that says nothing: no lap is on the road. */
async function road(files: ChapterFile[], { laps, ref, on }: NonNullable<ScanRequest['road']>): Promise<void> {
  const [{ onRoad, stripped }, { imu }] = await Promise.all([import('../compare/motion'), readRecording(groupRecordings(files)[0]!, undefined, { imu: true })]), felt = imu && stripped(imu)
  post({ type: 'road', laps: felt ? onRoad(felt, laps, ref, on) : laps.map(() => null) })
}

/** SRV-100: what a kept recording would be by the rules of today, its sector tables with it. */
async function again(old: Old, coreUrl: string): Promise<void> {
  const core = await loadCore(coreUrl), { session: s, analysis: a, sectorLines: lines } = newer(old, core, Date.now())
  if (lines) s.sectorLines = lines
  if (lines?.length && s.stats) s.stats = { ...s.stats, ...tablesOf(a, lines) }
  post({ type: 'newer', session: s })
}

/** One request for lines at a time: the first reads the whole recording, and one that came meanwhile found nothing held (WEB-162). */
let before: Promise<void> = Promise.resolve()

scope.onmessage = async (e: MessageEvent<ScanRequest>) => {
  if (e.data.sectors) {
    const turn = before
    let next!: () => void
    before = new Promise((ok) => (next = ok))
    await turn
    try {
      await sectors(e.data.sectors, e.data.coreUrl)
    } catch (err) {
      // No tables: the lines stay drawn; the console says why.
      console.error(err)
      postSectors({ type: 'sectors', seq: e.data.sectors.seq, key: e.data.sectors.key, lines: [], tables: null, ms: 0 })
    } finally {
      next()
    }
    return
  }
  if (e.data.road) return road(e.data.files, e.data.road).catch((err) => { console.warn('[road]', err); post({ type: 'road', laps: e.data.road!.laps.map(() => null) }) })
  if (e.data.older) return again(e.data.older, e.data.coreUrl).catch((err) => { console.error(err); post({ type: 'newer', session: null }) })
  if (e.data.demo) {
    try {
      await scanDemo(e.data.demo, e.data.coreUrl)
    } catch (err) {
      post({ type: 'error', line: `The demo didn't load: ${err instanceof Error ? err.message : String(err)}` })
    }
    return
  }
  try {
    await scan(e.data.files, e.data.coreUrl, e.data.want === undefined ? undefined : e.data.files[e.data.want])
  } catch (err) {
    console.error(err)
    post({ type: 'error', line: 'Something went wrong loading the app — reload the page and try again.' })
  }
}
