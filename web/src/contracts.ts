// The shared types every package codes against (WEB-PLAN §3.7, copied verbatim).
// Speeds are m/s, angles degrees, times seconds; x/y are local metres.
// Arrays of one object share a length.

export interface ChapterFile { file: File; name: string; handle?: FileSystemFileHandle }
export interface Recording { key: string; chapters: ChapterFile[] }   // chained, in order

export interface RawTelemetry {
  t: Float64Array        // GPS clock, seconds from the first fix of the recording
  mediaT: Float64Array   // the same fixes on the chained media clock, seconds
  lat: Float64Array; lon: Float64Array; alt: Float64Array
  speed: Float64Array    // m/s, 2D
  dop: Float32Array; fix: Uint8Array
  chapterFirstIdx: Uint32Array
  chapterMediaStartS: Float64Array   // media time at which each chapter starts
  chapterDurationS: Float64Array     // from the video track
  camera: string                     // e.g. "HERO11 Black", '' if unknown
  gps: 'GPS9' | 'GPS5' | 'none'
}

export interface Lap {
  n: number                 // 1-based, as shown
  startT: number; endT: number; timeS: number     // GPS clock
  startMediaT: number; endMediaT: number
  startIdx: number; endIdx: number
  distanceM: number
  valid: boolean; clean: boolean
}

export interface Summary {
  fastestN: number | null; fastestS: number | null
  gapToSecondS: number | null
  lapCount: number; cleanCount: number
  spreadS: number | null; sigmaS: number | null
}

export interface Session {
  key: string; name: string; bytes: number
  t: Float64Array; mediaT: Float64Array
  x: Float64Array; y: Float64Array; dist: Float64Array; speed: Float64Array
  laps: Lap[]
  track: { name: string | null; provisional: boolean; line: [number, number, number, number] }
  summary: Summary
  raw: RawTelemetry
  /** The GPS stamps' latency behind the picture (s), measured from the gyro and already folded
   *  into mediaT / startMediaT; absent when not measured (the map is then uncorrected). */
  gpsLagS?: number
  /** WEB-31: per lap (Session.laps order) [startChordM, finishChordM, startSpeed, finishSpeed] —
   *  the interpolated crossings the track columns lack, so analysis/delta.ts can rebuild the
   *  core's lap columns. Absent from an older Session: no Δ is drawn. */
  lapEdges?: Float64Array
}

export type ScanMessage =
  | { type: 'progress'; done: number; total: number }
  | { type: 'session'; session: Session }
  | { type: 'error'; code: 'no-gps' | 'not-gopro' | 'read-failed'; line: string }
