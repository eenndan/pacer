// The messages between startExport (index.ts) and export.worker.ts. Kept apart so the page side
// never imports the worker module (and with it mediabunny) into its own chunk.

import type { CompareConfig, PlanSession } from './comparePlan'
import type { Course, Look } from './vertical'

export type ExportMode = 'overlay' | 'quick' | 'compare'

/** One chapter file the lap touches, with where it sits on the chained media clock. */
export interface ExportChapter {
  file: File
  mediaStartS: number
  durationS: number
}

export interface LapJob {
  type: 'start'
  mode: 'overlay' | 'quick'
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
  /** WEB-100: the clip of a shared lap, for the lap page's player: no overlay (the page draws the
   *  telemetry), at most 1280x720 at ~30 fps, a key frame a second; the first frame also comes back
   *  as a small JPEG, and `done` says where on the media clock the clip starts. */
  clip?: true
}

/** WEB-97: lap `a` over lap `b` (1-based), locked to the same place on track. The worker plans it
 *  from the Session's few columns it needs (cloned: the page keeps its own). */
export interface CompareJob {
  type: 'start'
  mode: 'compare'
  chapters: ExportChapter[]
  session: PlanSession
  a: number
  b: number
  /** WEB-113.10: the layout, the panes' size and the quality; absent = the desktop's defaults. */
  config?: CompareConfig
  out: FileSystemFileHandle | null
}

/** WEB-105: the video of a sample lap, drawn from its telemetry (sampleFrame.ts): columns as contracts.ts LapTrace. */
export interface SampleJob {
  type: 'start'
  mode: 'sample'
  t: number[]
  x: number[]
  y: number[]
  lengthM: number
  out: FileSystemFileHandle
}

/** WEB-128: an upright clip of a lap or a part of it, to be posted by the one who made it (vertical.ts). */
export interface VerticalJob {
  type: 'start'
  mode: 'vertical'
  /** Empty: a lap with no video, driven again on its map. */
  chapters: ExportChapter[]
  course: Course
  look: Look
  /** All that does not move, drawn by the page, the clip's size and clear where the video shows. */
  still: ImageBitmap
  /** From and to on the clock `course.at` is on. `finish`: `to` is the lap's finish line. */
  from: number
  to: number
  finish: boolean
  sound: boolean
  out: FileSystemFileHandle | null
}

/** The desktop's name for a comparison (export_controller._compare_door): the first chapter's stem
 *  and the pair, GX010067_lap14_vs_lap15_compare.mp4. */
export const compareName = (file: string, a: number, b: number): string =>
  `${file.replace(/\.[^.]*$/, '')}_lap${a}_vs_lap${b}_compare.mp4`

/** `mph`: the speeds burnt in are miles an hour (WEB-105); `cb`: ahead and behind in the colour-blind pair (WEB-161); a worker cannot read the choice itself. */
export type ExportJob = (LapJob | CompareJob | VerticalJob) & { mph?: boolean; cb?: boolean }
export type ExportToWorker = ExportJob | SampleJob | { type: 'cancel' }

/** What was made: the media time of its first frame, its picture's size and rate. */
export interface ClipFacts { t0: number; width: number; height: number; fps: number }

export interface ExportProgress { done: number; total: number; etaS: number }

export type ExportFromWorker =
  | ({ type: 'progress' } & ExportProgress)
  | { type: 'done'; blob?: Blob; frames: number; wallS: number; encoder: string; clip?: ClipFacts }
  | { type: 'poster'; blob: Blob } // a clip job only, once
  | { type: 'cancelled' }
  | { type: 'error'; line: string }

// Said only when a lap spans two chapters whose streams cannot be joined (different codec setup);
// GoPro's own chapters of one recording join, and those laps export normally.
export const CROSSES_FILES = 'This lap crosses two video files; export of such laps is coming.'
