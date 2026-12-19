// The messages between startExport (index.ts) and export.worker.ts. Kept apart so the page side
// never imports the worker module (and with it mediabunny) into its own chunk.

export type ExportMode = 'overlay' | 'quick'

/** One chapter file the lap touches, with where it sits on the chained media clock. */
export interface ExportChapter {
  file: File
  mediaStartS: number
  durationS: number
}

export interface ExportJob {
  type: 'start'
  mode: ExportMode
  chapters: ExportChapter[] // only the ones the lap overlaps, in order
  lap: { n: number; timeS: number; startMediaT: number; endMediaT: number; isBest: boolean }
  // the lap's slice of the session (one sample either side for interpolation), media clock
  mediaT: Float64Array
  x: Float32Array
  y: Float32Array
  speed: Float32Array
  /** WEB-31: the Δ to the fastest lap along a lap that is not it, by the lap's elapsed time (s),
   *  and the lap table's gap it ends on. Absent for the fastest lap (it prints ★ BEST). */
  delta?: { elapsed: Float64Array; deltaS: Float64Array; gapS: number }
  out: FileSystemFileHandle | null
}

export type ExportToWorker = ExportJob | { type: 'cancel' }

export interface ExportProgress { done: number; total: number; etaS: number }

export type ExportFromWorker =
  | ({ type: 'progress' } & ExportProgress)
  | { type: 'done'; blob?: Blob; frames: number; wallS: number; encoder: string }
  | { type: 'cancelled' }
  | { type: 'error'; line: string }

// Said only when a lap spans two chapters whose streams cannot be joined (different codec setup);
// GoPro's own chapters of one recording join, and those laps export normally.
export const CROSSES_FILES = 'This lap crosses two video files; export of such laps is coming.'
