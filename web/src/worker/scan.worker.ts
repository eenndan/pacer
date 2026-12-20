// The scan worker (WEB-PLAN §3.2): group the dropped files, read the newest recording's GPS,
// run the lap pipeline on the WASM core, and hand the Session back with its typed arrays
// transferred. The main thread never computes.
//
// In:  { files: { file: File, name: string }[] }   (File only: a FileSystemFileHandle is not
//      structured-cloneable in every browser, so main.ts strips it)
// Out: ScanWorkerMessage, below.

import type { ChapterFile, RawTelemetry, Recording, Session } from '../contracts'
import { AnalysisError, analyzeDetailed, type Analysis, type LatePatch } from '../analysis/index'
import type { SectorLine } from '../analysis/sectors'
import { summarize } from '../analysis/stats'
import { loadCore } from '../core/index'
import { groupRecordings, hasGpmfTrack, IncompleteMp4Error, NotMp4Error, readRecording, type ChapterVideo } from '../demux/index'

export interface ScanRequest {
  files: { file: File; name: string }[]
  /** WEB-22: the demo's packed telemetry (src/demo/format.ts) instead of files. */
  demo?: ArrayBuffer
  /** Absolute URL of core.wasm: the page knows its base, a worker in assets/ does not. */
  coreUrl: string
  /** WEB-54: the SECTORS / SPLITS tables for these lines (or, with `suggest`, for the lines Add
   *  sector places, chosen here). The worker re-derives the session's laps from `raw` (the stored
   *  Session's GPS) once, then answers every later request for the same key from memory. */
  sectors?: SectorsRequest
}

export interface SectorsRequest {
  seq: number
  key: string
  /** Sent with the first request only (and again if the worker answers 'need-raw'). */
  raw?: RawTelemetry
  lines?: SectorLine[]
  /** Place this many evenly spaced lines (Session.suggest_sectors) instead of `lines`. */
  suggest?: number
  /** WEB-55: with `suggest` = n + 1, keep these n lines and append only the last suggested one
   *  (Session.suggest_sector(n): Add sector once a line has been moved). */
  keep?: SectorLine[]
}

export type ScanWorkerMessage =
  | { type: 'progress'; done: number; total: number }
  /** WEB-36: Session.g (and, only where the cross-check refused, the re-derived brake / coast /
   *  coaching) for the session posted just before, by its key. */
  | { type: 'late'; key: string; patch: LatePatch }
  | {
      type: 'session'
      session: Session
      /** WEB-36: a 'late' message follows (the g-meter, computed after this one is shown). */
      more?: boolean
      video: ChapterVideo[]
      /** The opened recording's chapter file names, in chapter order. */
      chapterNames: string[]
      /** Keys of the other recordings in the drop, not opened (WEB-7: open the newest). */
      otherRecordings: string[]
    }
  | { type: 'error'; code: 'no-gps' | 'not-gopro' | 'read-failed'; line: string }

/** WEB-54: the answer to a SectorsRequest (a sectors-only worker posts nothing else); `tables`
 *  null when there is nothing to time. */
export type SectorsWorkerMessage =
  | { type: 'sectors'; seq: number; key: string; lines: SectorLine[]; tables: SectorStats | null; ms: number }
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

/** WEB-41: the recording to open — the newest whose first chapter has a GoPro metadata track (a
 *  newer phone clip in the same drop must not hide the GoPro one), else the newest. The moovs
 *  are read newest first and the search stops at the first hit. */
async function pick(recs: Recording[]): Promise<Recording | undefined> {
  if (recs.length < 2) return recs[0]
  for (const r of recs) if (await hasGpmfTrack(r)) return r
  return recs[0]
}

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

async function scan(files: ChapterFile[], coreUrl: string): Promise<void> {
  const recs = groupRecordings(files)
  const rec = await pick(recs)
  if (!rec) throw new NotMp4Error('no recording')
  const first = rec.chapters[0]!
  // The core compiles while the file is read.
  const core = loadCore(coreUrl)
  core.catch(() => {}) // surfaced at the await below

  let last = 0
  const raw = await readRecording(rec, (done, total) => {
    const now = performance.now()
    if (done < total && now - last < 33) return // ~30 messages a second is plenty for a bar
    last = now
    post({ type: 'progress', done, total })
  }, { imu: true }) // GYRO + GRAV from the same payloads: the GPS lag is measured off them
  const extra = rec.chapters.length > 1 ? ` +${rec.chapters.length - 1}` : ''
  const meta = { key: rec.key, name: first.name + extra, bytes: rec.chapters.reduce((s, c) => s + c.file.size, 0) }
  let session: Session
  let late: (() => LatePatch) | undefined
  try {
    ;({ session, analysis: { late } } = analyzeDetailed(raw, await core, meta, { deferG: true }))
  } catch (err) {
    // Nothing to time, but the picture is there: the video-only view (only when there is video).
    const plays = raw.video.length > 0 && raw.chapterDurationS.some((d) => d > 0)
    if (!(err instanceof AnalysisError) || !(err.code === 'no-gps' || err.code === 'never-moved') || !plays) throw err
    session = videoOnly(raw, meta, err.message)
  }
  // No gpsLagS: analyze measures it from raw.imu as the desktop does (studio/session.py
  // `_install_gps_lag`), and keeps the pure two-clock map where that measurement refuses.
  post(
    {
      type: 'session',
      session,
      ...(late ? { more: true } : {}),
      video: raw.video,
      // WEB-74: the chained chapters only — the video's clock skips an unread one as the laps do
      chapterNames: raw.chapterNames ?? rec.chapters.map((c) => c.name),
      otherRecordings: recs.filter((r) => r !== rec).map((r) => r.key),
    },
    buffersOf(session, session.raw, raw.video),
  )
  if (late) postLate(session.key, late)
}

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
  post({ type: 'session', session, more: true, video: [], chapterNames: [], otherRecordings: [] }, buffersOf(session, session.raw, raw))
  if (late) postLate(session.key, late)
}

export type SectorStats = Pick<NonNullable<Session['stats']>, 'sectors' | 'splits' | 'lapS' | 'sectorGuides' | 'quickestS'>

// WEB-54: the one session this worker times sectors for (a sectors worker serves one Session).
let held: { key: string; analysis: Analysis } | null = null

async function sectors(r: SectorsRequest, coreUrl: string): Promise<void> {
  const t0 = performance.now()
  if (held?.key !== r.key) {
    if (!r.raw) { postSectors({ type: 'sectors', seq: r.seq, key: r.key, needRaw: true }); return }
    // The same pipeline as the scan, on the same GPS: the same laps, the same local frame (check.mjs
    // proves the tables string-equal). No IMU in a stored Session, so no lag: sectors never read it.
    held = { key: r.key, analysis: analyzeDetailed({ ...r.raw, imu: undefined }, await loadCore(coreUrl),
      { key: r.key, name: '', bytes: 0 }, { gpsLagS: 0 }).analysis }
  }
  const a = held.analysis
  const sug = r.suggest !== undefined ? (a.suggestSectors?.(r.suggest) ?? []) : null
  const lines = sug ? (r.keep ? [...r.keep, ...sug.slice(-1)] : sug) : (r.lines ?? [])
  let tables: SectorStats | null = null
  if (a.sectors && lines.length) {
    const t = a.sectors(lines)
    tables = { ...(t.sectors ? { sectors: t.sectors } : {}), ...(t.splits ? { splits: t.splits } : {}),
      ...(t.lapS ? { lapS: t.lapS } : {}), ...(t.guides ? { sectorGuides: t.guides } : {}),
      ...(t.quickest ? { quickestS: t.quickest } : {}) }
  }
  postSectors({ type: 'sectors', seq: r.seq, key: r.key, lines: lines.map((l) => [l[0], l[1], l[2], l[3]]), tables,
    ms: performance.now() - t0 })
}

scope.onmessage = async (e: MessageEvent<ScanRequest>) => {
  if (e.data.sectors) {
    try {
      await sectors(e.data.sectors, e.data.coreUrl)
    } catch (err) {
      // No tables: the lines stay drawn; the console says why.
      console.error(err)
      postSectors({ type: 'sectors', seq: e.data.sectors.seq, key: e.data.sectors.key, lines: [], tables: null, ms: 0 })
    }
    return
  }
  if (e.data.demo) {
    try {
      await scanDemo(e.data.demo, e.data.coreUrl)
    } catch (err) {
      post({ type: 'error', code: 'read-failed', line: `The demo didn't load: ${err instanceof Error ? err.message : String(err)}` })
    }
    return
  }
  const files: ChapterFile[] = e.data.files.map((f) => ({ file: f.file, name: f.name }))
  try {
    await scan(files, e.data.coreUrl)
  } catch (err) {
    if (err instanceof AnalysisError) {
      post({ type: 'error', code: err.code === 'never-moved' ? 'no-gps' : err.code, line: err.message })
    } else if (err instanceof IncompleteMp4Error) {
      post({ type: 'error', code: 'not-gopro', line: `${err.fileName ?? nameOf(files)} looks incomplete — copy it from the card again.` })
    } else if (err instanceof NotMp4Error) {
      post({ type: 'error', code: 'not-gopro', line: `This isn't a GoPro MP4 (${nameOf(files)}).` })
    } else {
      const m = err instanceof Error ? err.message : String(err)
      post({ type: 'error', code: 'read-failed', line: `Couldn't read ${nameOf(files)}: ${m}` })
    }
  }
}

/** The file to name in a one-line error: the newest recording's first chapter. */
function nameOf(files: ChapterFile[]): string {
  const rec = groupRecordings(files)[0]
  return rec?.chapters[0]?.name ?? files[0]?.name ?? 'the file'
}
