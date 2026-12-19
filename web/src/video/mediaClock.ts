// The chained media clock (WEB-PLAN §3.4), pure: no DOM. A recording is several chapter files
// played back to back; chapter k covers chained media time [start_k, start_k + dur_k). The video
// is the master clock: everything drawn over it (map dot, chart cursor, lap clock) looks up the
// telemetry sample at the chained time the picture is showing.

export interface ChapterPos {
  chapter: number // 0-based
  localT: number // seconds into that chapter's file
}

export interface ChapterTable {
  starts: ArrayLike<number> // chained media time at which each chapter starts
  durations: ArrayLike<number> // each chapter's video-track duration
}

/** The chapter showing chained time `t`, and the time inside its file. Before the first chapter
 * clamps to its start; past the last, to the last chapter (the browser clamps currentTime).
 * A table with no chapters is one unbounded chapter on the identity clock. */
export function chapterAt(table: ChapterTable, t: number): ChapterPos {
  const n = table.starts.length
  if (n === 0) return { chapter: 0, localT: Math.max(0, t) }
  // Chapters are few (a GoPro chapter is ~12 min): a linear scan from the end is plenty.
  let k = n - 1
  while (k > 0 && t < table.starts[k]!) k--
  return { chapter: k, localT: Math.max(0, t - table.starts[k]!) }
}

/** Chained media time of `localT` seconds into `chapter`. */
export function chainedT(table: ChapterTable, chapter: number, localT: number): number {
  const start = table.starts.length ? (table.starts[Math.min(chapter, table.starts.length - 1)] ?? 0) : 0
  return start + localT
}

/** The chained time at which `chapter` ends (Infinity when unknown). */
export function chapterEnd(table: ChapterTable, chapter: number): number {
  const s = table.starts[chapter]
  const d = table.durations[chapter]
  return s === undefined || d === undefined ? Infinity : s + d
}

// The last index each mediaT array answered, so sequential playback (one call per frame, t
// creeping forward) is O(1): a step or two from the last answer instead of a fresh search.
const lastIdx = new WeakMap<Float64Array, number>()

/** Index of the sample of `mediaT` (ascending) NEAREST to `t`, clamped; a tie goes to the later
 * sample — the desktop's one time → sample rule (studio/timeline.py `nearest_sample`): a ceiling
 * search would put the overlay half a GPS period ahead of the picture. -1 for an empty array. */
export function sampleIdxAt(mediaT: Float64Array, t: number): number {
  const n = mediaT.length
  if (n === 0) return -1
  // i = the first sample at or after t (searchsorted left), found near the cached index first.
  let i: number
  const c = lastIdx.get(mediaT)
  if (c !== undefined && c > 0 && c < n && mediaT[c - 1]! < t && t <= mediaT[c]!) {
    i = c
  } else if (c !== undefined && c + 1 < n && c >= 0 && mediaT[c]! < t && t <= mediaT[c + 1]!) {
    i = c + 1
  } else {
    let lo = 0
    let hi = n
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (mediaT[mid]! < t) lo = mid + 1
      else hi = mid
    }
    i = lo
  }
  lastIdx.set(mediaT, i)
  if (i >= n) return n - 1
  if (i > 0 && t - mediaT[i - 1]! < mediaT[i]! - t) return i - 1
  return i
}

/** `m:ss.mmm` (negative times get a leading minus), for lap clocks. */
export function formatLapTime(s: number): string {
  const neg = s < 0
  const ms = Math.round(Math.abs(s) * 1000)
  const m = Math.floor(ms / 60000)
  const rest = ms - m * 60000
  const sec = Math.floor(rest / 1000)
  const milli = rest - sec * 1000
  return `${neg ? '-' : ''}${m}:${String(sec).padStart(2, '0')}.${String(milli).padStart(3, '0')}`
}
