// The scan worker (WEB-PLAN §3.2): group the dropped files, read the newest recording's GPS,
// run the lap pipeline on the WASM core, and hand the Session back with its typed arrays
// transferred. The main thread never computes.
//
// In:  { files: { file: File, name: string }[] }   (File only: a FileSystemFileHandle is not
//      structured-cloneable in every browser, so main.ts strips it)
// Out: ScanWorkerMessage, below.

import type { ChapterFile, Session } from '../contracts'
import { AnalysisError, analyze } from '../analysis/index'
import { loadCore } from '../core/index'
import { groupRecordings, NotMp4Error, readRecording, type ChapterVideo } from '../demux/index'

export interface ScanRequest {
  files: { file: File; name: string }[]
  /** WEB-22: the demo's packed telemetry (src/demo/format.ts) instead of files. */
  demo?: ArrayBuffer
  /** Absolute URL of core.wasm: the page knows its base, a worker in assets/ does not. */
  coreUrl: string
}

export type ScanWorkerMessage =
  | { type: 'progress'; done: number; total: number }
  | {
      type: 'session'
      session: Session
      video: ChapterVideo[]
      /** The opened recording's chapter file names, in chapter order. */
      chapterNames: string[]
      /** Keys of the other recordings in the drop, not opened (WEB-7: open the newest). */
      otherRecordings: string[]
    }
  | { type: 'error'; code: 'no-gps' | 'not-gopro' | 'read-failed'; line: string }

// The DOM lib's Worker has the same postMessage/onmessage shape as the worker scope (whose
// lib clashes with DOM's in one tsconfig).
const scope = self as unknown as Worker
const post = (m: ScanWorkerMessage, transfer: Transferable[] = []) => scope.postMessage(m, transfer)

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

async function scan(files: ChapterFile[], coreUrl: string): Promise<void> {
  const recs = groupRecordings(files)
  const rec = recs[0]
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
  })
  const extra = rec.chapters.length > 1 ? ` +${rec.chapters.length - 1}` : ''
  const session = await analyze(raw, await core, {
    key: rec.key,
    name: first.name + extra,
    bytes: rec.chapters.reduce((s, c) => s + c.file.size, 0),
  }, {
    // The desktop applies a GPS lag only when it MEASURES one from the gyro
    // (studio/session.py `_install_gps_lag`); unmeasured, it keeps the pure two-clock map, i.e.
    // `MediaClock.gps_lag = 0.0` (studio/media_clock.py). Measuring it here is a later package.
    gpsLagS: 0,
  })
  post(
    {
      type: 'session',
      session,
      video: raw.video,
      chapterNames: rec.chapters.map((c) => c.name),
      otherRecordings: recs.slice(1).map((r) => r.key),
    },
    buffersOf(session, session.raw, raw),
  )
}

/** The demo (WEB-22): the packed synthetic telemetry through the same `analyze` as a drop. */
async function scanDemo(buf: ArrayBuffer, coreUrl: string): Promise<void> {
  const [{ decodeDemo }, core] = await Promise.all([import('../demo/format'), loadCore(coreUrl)])
  const raw = decodeDemo(buf)
  const session = await analyze(raw, core, { key: 'demo', name: 'Synthetic demo', bytes: buf.byteLength }, { gpsLagS: 0 })
  post({ type: 'session', session, video: [], chapterNames: [], otherRecordings: [] }, buffersOf(session, session.raw, raw))
}

scope.onmessage = async (e: MessageEvent<ScanRequest>) => {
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
      post({ type: 'error', code: err.code, line: err.message })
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
