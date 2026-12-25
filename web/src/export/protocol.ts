// The messages between startExport (index.ts) and export.worker.ts. Kept apart so the page side
// never imports the worker module (and with it mediabunny) into its own chunk.

import type { Session } from '../contracts'
import type { CompareConfig, OtherLap, PassPair, PlanSession } from './comparePlan'
import type { Course, Look } from './vertical'
import type { Duo, Pair } from './duo'
import type { FrameChoice } from './frameShape'
import type { Extras } from './looks'

/** Where it goes. A picked file or folder is the page's to hold, and comes to the worker as a port (pageFile.ts); a handle is a file of the
 *  browser's own storage; null: a download. */
export type Out = FileSystemFileHandle | MessagePort | null

export type ExportMode = 'overlay' | 'quick' | 'compare' | 'scope'

/** One chapter file the lap touches, with where it sits on the chained media clock. */
export interface ExportChapter {
  file: File
  mediaStartS: number
  durationS: number
}

/** One lap as the overlay prints it. */
export interface LapSpan {
  n: number; timeS: number; startMediaT: number; endMediaT: number; isBest: boolean
  /** WEB-31: the Δ to the fastest lap (WEB-192: or to the reference, `LapJob.ref`) along a lap that is not the fastest, by the lap's elapsed time (s),
   *  and the lap table's gap it ends on. Absent for the fastest lap (it prints ★ BEST). */
  delta?: { elapsed: Float64Array; deltaS: Float64Array; gapS: number }
  /** WEB-170: kept out of the bests (⚠): its Δ is no gain or loss. */
  flagged?: boolean
}

export interface LapJob {
  type: 'start'
  mode: 'overlay' | 'quick'
  chapters: ExportChapter[] // only the ones the lap overlaps, in order
  lap: LapSpan
  /** WEB-170: the window on the media clock where it is not the lap's own: a pass, or the whole recording. */
  cut?: { from: number; to: number }
  /** WEB-170: one lap's pass through a corner or a sector, in place of the lap's clock and Δ. */
  pass?: { label: string; timeS: number; entry: number; exit: number }
  /** WEB-170: the whole recording's laps, in order; the overlay follows them. */
  laps?: LapSpan[]
  /** WEB-170: draw the Δ bar. */
  bar?: boolean
  /** WEB-192: every Δ is against a lap of another recording: it is named Δref. */
  ref?: true
  /** WEB-170: draw the g-meter, from the session's series and what reads it (analysis/readout.ts gAt). */
  g?: Pick<Session, 'g' | 't' | 'mediaT' | 'gpsLagS'>
  // the lap's slice of the session (one sample either side for interpolation), media clock
  mediaT: Float64Array
  x: Float32Array
  y: Float32Array
  speed: Float32Array
  out: Out
  /** WEB-100: the clip of a shared lap, for the lap page's player: no overlay (the page draws the
   *  telemetry), at most 1280x720 at ~30 fps, a key frame a second; the first frame also comes back
   *  as a small JPEG, and `done` says where on the media clock the clip starts.
   *  'small' (the online build alone): a clip made of a clip, 640x360 at 0.9 Mb/s, frame for frame. */
  clip?: true | 'small'
  /** WEB-208: the frame's shape, size and bits; absent: as filmed, at most 1080p, 15 Mb/s. */
  frame?: FrameChoice
  /** WEB-208: the look and what it is given besides; absent: Classic with none. */
  extras?: Extras
  /** WEB-208: the lap's own line, where the samples reach out of it (a lead-in). */
  line?: { x: Float32Array; y: Float32Array }
  /** WEB-208: the overlay alone, over nothing, a PNG a frame into this folder; no film is made. */
  png?: FileSystemDirectoryHandle | MessagePort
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
  /** WEB-192: `b` is a lap of another recording: its columns, where the two laps are level, and its own files. */
  other?: OtherLap & { chapters: ExportChapter[] }
  /** WEB-113.10: the layout, the panes' size and the quality; absent = the desktop's defaults. */
  config?: CompareConfig
  /** WEB-170: both laps at one pass, each from its own lead-in, instead of the whole laps. */
  pass?: PassPair
  out: Out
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
  out: Out
}

/** WEB-238: two laps locked to the same place (duo.ts). */
export interface DuoJob {
  type: 'start'
  mode: 'duo'
  duo: Duo
  /** Each lap's own video, on whose clock `duo.laps[i].at` is: one file, or two that it runs over; null: it is drawn on the map. */
  films: Pair<ExportChapter[] | null>
  /** Up to 60 pictures a second, where both films have them (WEB-271). */
  smooth: boolean
  /** What does not move, and the card at the end: the clip's size, drawn by the page. */
  still: ImageBitmap
  end: ImageBitmap
  out: Out
}

/** `mph`: the speeds burnt in are miles an hour (WEB-105); `cb`: ahead and behind in the colour-blind pair (WEB-161); a worker cannot read the choice itself. */
export type ExportJob = (LapJob | CompareJob | VerticalJob | DuoJob) & { mph?: boolean; cb?: boolean }
export type ExportToWorker = ExportJob | { type: 'cancel' }

/** What was made: the media time of its first frame, its picture's size and rate. */
export interface ClipFacts { t0: number; width: number; height: number; fps: number }

/** `of` (WEB-170): which of several files. */
export interface ExportProgress { done: number; total: number; etaS: number; of?: string }

export type ExportFromWorker =
  | ({ type: 'progress' } & ExportProgress)
  /** `temp`: `blob` is a file of the browser's own storage, not memory (tempFile.ts). */
  | { type: 'done'; blob?: Blob; temp?: boolean; frames: number; wallS: number; bytes?: number; encoder: string; clip?: ClipFacts }
  | { type: 'poster'; blob: Blob } // a clip job only, once
  | { type: 'cancelled' }
  | { type: 'error'; line: string }

// Said only when a lap spans two chapters whose streams cannot be joined (different codec setup);
// GoPro's own chapters of one recording join, and those laps export normally.
export const CROSSES_FILES = 'This lap crosses two video files; export of such laps is coming.'
// WEB-180: the room ran out part way, on a picked disk or in the browser's own storage. The unfinished file is removed by then.
// One line for a picked disk: Chrome names a full one in two tries of five, else it says "Failed to write data to data pipe".
export const NOT_WRITTEN = 'The disk is full, was taken out, or takes no file this big: the video was not finished, and nothing of it is left there. Free some room, or pick another disk, and export again.'
export const FULL_BROWSER = 'This browser has no more room for the video, so it was not finished and nothing of it is left. Free some room, or export one lap at a time.'
