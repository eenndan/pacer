// startExport: an export of the open session's lap, or of two compared; run.ts asks where to save and runs the worker.
import type { ChapterFile, Lap, Session } from '../contracts'
import { HUE, U } from '../app/format'
import { deltaAlongLap, refAlongLap, type RefGap } from './deltaAlong'
import { took } from './estimate'
import { fmtLapTime } from './overlay'
import type { CompareJob, ExportMode, ExportProgress, LapJob } from './protocol'
import { chaptersOf, runExport, type Done } from './run'

export type { ExportMode, ExportProgress } from './protocol'
export { canExport } from './run'

export interface ExportOptions {
  files: ChapterFile[]
  session: Session
  lap: Lap
  mode: ExportMode
  /** WEB-97, mode 'compare': the pair's file (compareOptions.ts makes both), and what is told of it once made. */
  pair?: { name: string; job: Omit<CompareJob, 'out'>; made?(m: Done): void }
  /** WEB-192: the reference loaded from another recording: the lap's Δ is against it. */
  ref?: RefGap | null
  onProgress(p: ExportProgress): void
}

export interface ExportHandle {
  done: Promise<void>
  cancel(): void
}

/** pacer-lap3-0.51.874.mp4 */
export function suggestedName(lap: Lap, mode: ExportMode): string {
  const t = fmtLapTime(lap.timeS).replace(':', '.')
  return `pacer-lap${lap.n}-${t}${mode === 'quick' ? '-clip' : ''}.mp4`
}

export function startExport(opts: ExportOptions): ExportHandle {
  const { session, lap, files, mode, pair } = opts
  const { done, cancel } = runExport({
    name: pair ? pair.name : suggestedName(lap, mode),
    onProgress: opts.onProgress,
    job: (out) => {
      if (pair) return { job: { ...pair.job, out, mph: U.mph, cb: HUE.cb } }
      const job = makeJob(session, lap, files, mode, out, opts.ref)
      return { job: { ...job, mph: U.mph, cb: HUE.cb }, move: [job.mediaT.buffer, job.x.buffer, job.y.buffer, job.speed.buffer,
        ...(job.lap.delta ? [job.lap.delta.elapsed.buffer, job.lap.delta.deltaS.buffer] : [])] }
    },
    said: (m) => {
      const seconds = Math.max(lap.endMediaT - lap.startMediaT, 0), x = seconds / m.wallS
      if (pair) pair.made?.(m)
      else if (mode === 'overlay') took(x, session, m.bytes && m.bytes / seconds)
      return `[export] ${mode} lap ${lap.n}: ${m.frames} frames in ${m.wallS.toFixed(2)} s (${m.encoder}), ${x.toFixed(2)}x real time`
    },
  })
  return { done: done.then(() => {}), cancel }
}

function makeJob(session: Session, lap: Lap, files: ChapterFile[], mode: ExportMode,
  out: FileSystemFileHandle | null, ref?: RefGap | null): LapJob {
  const chapters = chaptersOf(session, files, lap.startMediaT, lap.endMediaT)
  if (!chapters.length) throw new Error('This lap has no video.')
  // the lap's samples plus one either side, so the first and last frames interpolate
  const i0 = Math.max(0, lap.startIdx - 1)
  const i1 = Math.min(session.mediaT.length, lap.endIdx + 2)
  const best = session.summary
  const other = best.fastestN !== null && best.fastestS !== null && best.fastestN !== lap.n
  const along = other && !ref ? deltaAlongLap(session, lap.n, best.fastestN!) : null
  const delta = along ? { ...along, gapS: lap.timeS - best.fastestS! } : other && ref ? refAlongLap(session, lap.n, ref) : null
  return {
    type: 'start',
    mode: mode as LapJob['mode'],
    chapters,
    lap: { n: lap.n, timeS: lap.timeS, startMediaT: lap.startMediaT, endMediaT: lap.endMediaT,
      isBest: session.summary.fastestN === lap.n,
      ...(delta ? { delta } : {}) },
    ...(ref ? { ref: true } : {}),
    mediaT: session.mediaT.slice(i0, i1),
    x: Float32Array.from(session.x.subarray(i0, i1)),
    y: Float32Array.from(session.y.subarray(i0, i1)),
    speed: Float32Array.from(session.speed.subarray(i0, i1)),
    out,
  }
}
