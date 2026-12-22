// startExport: the page side of an export. Asks where to save FIRST (the picker needs the user's
// click, so this must run inside one), then hands the lap to export.worker.ts and reports back.
// The worker — and mediabunny with it — is only fetched when an export starts.
import type { ChapterFile, Lap, Session } from '../contracts'
import { U } from '../app/format'
import { deltaAlongLap } from '../analysis/delta'
import { mark } from '../perf'
import { fmtLapTime } from './overlay'
import { compareName } from './protocol'
import type { ExportChapter, ExportFromWorker, ExportJob, ExportMode, ExportProgress, LapJob } from './protocol'

export type { ExportMode, ExportProgress } from './protocol'

export interface ExportOptions {
  files: ChapterFile[]
  session: Session
  lap: Lap
  mode: ExportMode
  /** WEB-97, mode 'compare': the reference lap, pane B under `lap`. */
  vs?: Lap
  onProgress(p: ExportProgress): void
}

export interface ExportHandle {
  done: Promise<void>
  cancel(): void
}

interface SavePickerOptions {
  suggestedName?: string
  startIn?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}
declare global {
  interface Window {
    showSaveFilePicker?: (o?: SavePickerOptions) => Promise<FileSystemFileHandle>
  }
}

/** True when this browser can run an export at all. */
export const canExport = (): boolean =>
  typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined'

/** pacer-lap3-0.51.874.mp4 */
export function suggestedName(lap: Lap, mode: ExportMode): string {
  const t = fmtLapTime(lap.timeS).replace(':', '.')
  return `pacer-lap${lap.n}-${t}${mode === 'quick' ? '-clip' : ''}.mp4`
}

const abortError = () => new DOMException('The export was cancelled.', 'AbortError')

/** WEB-41: the picked file is created (empty) by the picker; an export that never completed must
 *  not leave it behind. FileSystemHandle.remove() where the browser has it, else the entry is
 *  removed from its folder when that folder is the origin's private one (resolve() finds it);
 *  anywhere else the file stays — nothing else can reach it. Never called after a completion. */
async function removeUnfinished(handle: FileSystemFileHandle): Promise<void> {
  const h = handle as FileSystemFileHandle & { remove?: () => Promise<void> }
  try {
    if (h.remove) return await h.remove()
    const root = await navigator.storage?.getDirectory?.()
    const path = root ? await root.resolve(handle) : null
    if (!root || !path?.length) return
    let dir = root
    for (const part of path.slice(0, -1)) dir = await dir.getDirectoryHandle(part)
    await dir.removeEntry(path.at(-1)!)
  } catch {
    /* gone already, or not ours to remove: leave it */
  }
}

export function startExport(opts: ExportOptions): ExportHandle {
  const { session, lap, files, mode, vs } = opts
  let worker: Worker | null = null
  let cancelledEarly = false
  let rejectDone: ((e: unknown) => void) | null = null

  mark('export-start')
  let picked: FileSystemFileHandle | null = null
  let completed = false
  // A reload or a closed tab mid-export: the removal is started; it may or may not finish. What
  // it can leave is the EMPTY file the picker created, never a partial one: the writable writes a
  // swap file that replaces the picked file only on close (edge case reload-mid-export). WEB-42
  // measured the alternative — export into an OPFS temp file, copy to the handle at the end: the
  // copy is cheap (113 MB, a 60 s lap at 15 Mbit/s: ~140 ms OPFS to OPFS, under 1 % of a 18–27 s
  // export) but it changes nothing, since the picker has already created the empty file by then,
  // and it doubles the disk use. So the write stays direct, and a later start does nothing: the
  // page holds no permission to the user's folder after a reload.
  const onHide = () => { if (picked && !completed) void removeUnfinished(picked) }
  addEventListener('pagehide', onHide)
  const done = (async () => {
    const name = vs ? compareName(files[0]!.name, lap.n, vs.n) : suggestedName(lap, mode)
    // The picker opens before anything else awaits, while the click still counts as a gesture.
    // startIn 'videos', never the footage's folder: an export must not land beside the source.
    let handle: FileSystemFileHandle | null = null
    if (window.showSaveFilePicker) {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        startIn: 'videos',
        types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }],
      }) // an AbortError here is the user closing the picker; it propagates as-is
      picked = handle
    }
    if (cancelledEarly) throw abortError()

    const job = makeJob(session, lap, files, mode, handle, vs)
    worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' })
    const w = worker
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      rejectDone = reject
      w.onmessage = (ev: MessageEvent<ExportFromWorker>) => {
        const m = ev.data
        if (m.type === 'progress') opts.onProgress({ done: m.done, total: m.total, etaS: m.etaS })
        else if (m.type === 'done') {
          console.info(`[export] ${mode} lap ${lap.n}: ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}),` +
            ` ${(Math.max(lap.endMediaT - lap.startMediaT, 0) / m.wallS).toFixed(2)}x real time`)
          resolve(m.blob)
        } else if (m.type === 'cancelled') reject(abortError())
        else if (m.type === 'error') reject(new Error(m.line))
      }
      w.onerror = (ev) => reject(new Error(`Export failed: ${ev.message || 'the export worker stopped'}`))
      w.postMessage({ ...job, mph: U.mph }, job.mode === 'compare' ? [] : [job.mediaT.buffer, job.x.buffer, job.y.buffer, job.speed.buffer,
        ...(job.delta ? [job.delta.elapsed.buffer, job.delta.deltaS.buffer] : [])])
    }).finally(() => w.terminate())
    completed = true

    if (blob) download(blob, name)
    mark('export-done')
  })().catch(async (e) => {
    if (picked && !completed) await removeUnfinished(picked)
    throw e
  }).finally(() => removeEventListener('pagehide', onHide))

  return {
    done,
    cancel() {
      cancelledEarly = true
      if (worker) {
        worker.postMessage({ type: 'cancel' })
        // a worker stuck inside a codec call still has to let go
        const w = worker, rej = rejectDone
        setTimeout(() => { w.terminate(); rej?.(abortError()) }, 3000)
      }
    },
  }
}

function makeJob(session: Session, lap: Lap, files: ChapterFile[], mode: ExportMode,
  out: FileSystemFileHandle | null, vs?: Lap): ExportJob {
  const raw = session.raw
  const chapters: ExportChapter[] = []
  if (vs) {
    for (let i = 0; i < files.length; i++) {
      chapters.push({ file: files[i].file, mediaStartS: raw.chapterMediaStartS[i] ?? 0, durationS: raw.chapterDurationS[i] ?? Infinity })
    }
    const { t, mediaT, dist, speed, laps, lapEdges, corners, summary } = session
    return { type: 'start', mode: 'compare', chapters, a: lap.n, b: vs.n, out,
      session: { t, mediaT, dist, speed, laps, lapEdges, corners, summary } }
  }
  for (let i = 0; i < files.length; i++) {
    const start = raw.chapterMediaStartS[i] ?? 0
    const dur = raw.chapterDurationS[i] ?? Infinity
    if (start + dur <= lap.startMediaT || start >= lap.endMediaT) continue
    chapters.push({ file: files[i].file, mediaStartS: start, durationS: dur })
  }
  if (!chapters.length) throw new Error('This lap has no video.')
  // the lap's samples plus one either side, so the first and last frames interpolate
  const i0 = Math.max(0, lap.startIdx - 1)
  const i1 = Math.min(session.mediaT.length, lap.endIdx + 2)
  const best = session.summary
  const along = best.fastestN !== null && best.fastestS !== null && best.fastestN !== lap.n
    ? deltaAlongLap(session, lap.n, best.fastestN) : null
  return {
    type: 'start',
    mode: mode as LapJob['mode'],
    chapters,
    lap: { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT,
      isBest: session.summary.fastestN === lap.n },
    mediaT: session.mediaT.slice(i0, i1),
    x: Float32Array.from(session.x.subarray(i0, i1)),
    y: Float32Array.from(session.y.subarray(i0, i1)),
    speed: Float32Array.from(session.speed.subarray(i0, i1)),
    ...(along ? { delta: { ...along, gapS: lap.timeS - best.fastestS! } } : {}),
    out,
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
