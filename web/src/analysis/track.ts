// Where the start/finish line goes (studio/tracks.py, studio/track_db.py, load.py): the built-in
// track seeds and their detection, the known track's line fitted/widened, and the unknown-track
// heuristic (the place the speed stays highest, a 30 m line square to travel) with the core's
// random pick as the last resort. Lines are LOCAL METRES about the session origin, always.

import type { Core, Laps, Line, Origin } from '../core/index'
import type { Shape } from '../social/layouts'
import { bandLapIds } from './laps'
import { runningMedianEdge } from './np'

export interface TrackSeed {
  name: string
  centroid: [number, number]                       // lat, lon
  start: [[number, number], [number, number]]      // two (lat, lon) endpoints
  /** WEB-172: of a track the user saved: its sector lines, and the extent of the drive it was saved from (track_db.make_entry). */
  sectors?: [[number, number], [number, number]][]
  bbox?: [number, number, number, number]
  /** SRV-100: the best lap it was saved from, as an outline: another layout at the place is not it. Absent on one saved before, and on the built-in ones. */
  shape?: Shape
}

export const DETECT_RADIUS_M = 1500.0
export const EARTH_RADIUS_M = 6_371_000.0
export const DEMO_TRACK_NAME = 'Synthetic demo circuit'

/** track_db.SEED, the built-in tracks (the user's own are laid over them: `withSaved`). */
export const SEED: readonly TrackSeed[] = [
  {
    name: 'Daytona Milton Keynes',
    centroid: [52.0403, -0.7847],
    start: [[52.04031, -0.78487], [52.0402, -0.7846]],
  },
  {
    name: 'Sandown Park',
    centroid: [51.37603659615385, -0.36095558076923084],
    start: [[51.37617427563954, -0.3616823772388991], [51.376337128483875, -0.3617820116787019]],
  },
  {
    name: DEMO_TRACK_NAME,
    centroid: [45.9989659, -30.9991256],
    start: [[45.9998111, -30.9985263], [46.0000806, -30.9985057]],
  },
]

const rad = (d: number) => d * Math.PI / 180

/** track_db.equirect_metres */
export function equirectMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const lat0 = rad((lat1 + lat2) / 2)
  const dx = rad(lon2 - lon1) * Math.cos(lat0) * EARTH_RADIUS_M
  const dy = rad(lat2 - lat1) * EARTH_RADIUS_M
  return Math.hypot(dx, dy)
}

/** track_db.detect: the nearest seed within DETECT_RADIUS_M of the trace's min/max centre. */
export function detectTrack(lat: number, lon: number, seeds: readonly TrackSeed[] = SEED): TrackSeed | null {
  let best: TrackSeed | null = null
  let bestD = DETECT_RADIUS_M
  for (const e of seeds) {
    const d = equirectMetres(lat, lon, e.centroid[0], e.centroid[1])
    if (d <= bestD) { best = e; bestD = d }
  }
  return best
}

/** SRV-100: those the drive may be on: all that lie there and have a shape, the nearest first, and the nearest without one, as ever. By the place alone the second layout of a venue was the first one's in
 *  90 of 90 made-up drives, and in 42 its best. */
export function tracksAt(lat: number, lon: number, seeds: readonly TrackSeed[]): { shaped: TrackSeed[]; bare: TrackSeed | null } {
  const far = (e: TrackSeed): number => equirectMetres(lat, lon, e.centroid[0], e.centroid[1])
  return { shaped: seeds.filter((e) => e.shape && far(e) <= DETECT_RADIUS_M).sort((a, b) => far(a) - far(b)), bare: detectTrack(lat, lon, seeds.filter((e) => !e.shape)) }
}

/** track_db.all_tracks: the built-in ones with the user's over them; one of the same name takes its place. */
export const withSaved = (saved: readonly TrackSeed[]): TrackSeed[] =>
  [...new Map([...SEED, ...saved].map((t) => [t.name, t])).values()]

/** tracks.start_line_segment: the seed's endpoints in local metres (altitude 0). */
export function seedLine(core: Core, origin: Origin, s: TrackSeed): Line {
  const { x, y } = core.csLocal(origin, Float64Array.of(s.start[0][0], s.start[1][0]),
    Float64Array.of(s.start[0][1], s.start[1][1]))
  return [x[0], y[0], x[1], y[1]]
}

/** Lines in local metres as (lat, lon) endpoint pairs (Session.timing_lines_latlon). */
export function latLonLines(core: Core, origin: Origin, lines: readonly Line[]): TrackSeed['start'][] {
  const at = (k: number) => Float64Array.from(lines.flatMap((l) => [l[k], l[k + 2]]))
  const { lat, lon } = core.csGlobal(origin, at(0), at(1))
  return lines.map((_, i) => [[lat[2 * i], lon[2 * i]], [lat[2 * i + 1], lon[2 * i + 1]]])
}

/** load._widen: scale a line about its midpoint. */
export function widen(l: Line, f: number): Line {
  const mx = (l[0] + l[2]) / 2, my = (l[1] + l[3]) / 2
  return [mx + (l[0] - mx) * f, my + (l[1] - my) * f, mx + (l[2] - mx) * f, my + (l[3] - my) * f]
}

function countedDriving(laps: Laps): [number, number] {
  const ids = bandLapIds(laps)
  let s = 0
  for (const i of ids) s += laps.lap(i).timeS
  return [ids.length, s]
}

/** load._fit_start_line: keep `base` unless a wider line (×1.15, 1.3, 1.5, smallest first)
 *  counts MORE band laps AND at least as much driving. Leaves `laps` segmented on the choice. */
export function fitStartLine(laps: Laps, base: Line): Line {
  laps.setLines(base)
  const [baseN, baseS] = countedDriving(laps)
  let best = base
  for (const f of [1.15, 1.3, 1.5]) {
    const seg = widen(base, f)
    laps.setLines(seg)
    const [n, secs] = countedDriving(laps)
    if (n > baseN && secs >= baseS) { best = seg; break }
  }
  laps.setLines(best)
  return best
}

export const HEURISTIC_HALF_M = 15.0
export const HEURISTIC_HEADING_SAMPLES = 5
export const SAME_WAY_DEG = 30.0
export const OTHER_STRETCH_SHARE = 0.25
export const MAX_LINE_CANDIDATES = 12
export const START_WIDEN = 3.0

/** load._crossings_by_way: (own, other) crossings of the line through (cx, cy) square to the
 *  unit heading (ux, uy), within `half` of the centre. */
function crossingsByWay(xs: Float64Array, ys: Float64Array, cx: number, cy: number, ux: number,
  uy: number, half: number): [number, number] {
  const cosLim = Math.cos(rad(SAME_WAY_DEG))
  let own = 0, all = 0
  const ahead = (k: number) => (xs[k] - cx) * ux + (ys[k] - cy) * uy
  for (let j = 0; j + 1 < xs.length; j++) {
    const a0 = ahead(j), a1 = ahead(j + 1)
    if ((a0 < 0) === (a1 < 0)) continue
    const r = a0 / (a0 - a1)
    const along = (xs[j] + r * (xs[j + 1] - xs[j]) - cx) * -uy + (ys[j] + r * (ys[j + 1] - ys[j]) - cy) * ux
    if (!(Math.abs(along) <= half)) continue
    all++
    const dx = xs[j + 1] - xs[j], dy = ys[j + 1] - ys[j]
    if (dx * ux + dy * uy >= cosLim * Math.hypot(dx, dy)) own++
  }
  return [own, all - own]
}

/** load._heuristic_start_base: the unknown track's line, or null (degenerate peak). */
export function heuristicStartBase(xs: Float64Array, ys: Float64Array, speeds: Float64Array): Line | null {
  const n = speeds.length
  const k = HEURISTIC_HEADING_SAMPLES
  if (n < 2 * k + 1) return null
  const held = runningMedianEdge(speeds, k)
  const untried = new Uint8Array(n).fill(1)
  let leastCut: [number, Line] | null = null
  for (let tried = 0; tried < MAX_LINE_CANDIDATES; tried++) {
    // np.argmax(np.where(untried, held, -inf)): the first maximum (a NaN wins, as in numpy).
    let i = 0, v = untried[0] ? held[0] : -Infinity
    for (let j = 1; j < n; j++) {
      const hj = untried[j] ? held[j] : -Infinity
      if (Number.isNaN(v)) break
      if (hj > v || Number.isNaN(hj)) { i = j; v = hj }
    }
    if (!untried[i]) break
    const a = Math.max(0, i - k), b = Math.min(n - 1, i + k)
    const dx = xs[b] - xs[a], dy = ys[b] - ys[a]
    const heading = Math.hypot(dx, dy)
    if (heading < 1e-6) {
      if (tried === 0) return null
      untried[i] = 0
      continue
    }
    const ux = dx / heading, uy = dy / heading
    const px = -uy, py = ux
    const cx = xs[i], cy = ys[i]
    const H = HEURISTIC_HALF_M
    const line: Line = [cx - px * H, cy - py * H, cx + px * H, cy + py * H]
    const [own, other] = crossingsByWay(xs, ys, cx, cy, ux, uy, H)
    if (other < Math.max(2.0, OTHER_STRETCH_SHARE * own)) return line
    const share = other / Math.max(own, 1)
    if (leastCut === null || share < leastCut[0]) leastCut = [share, line]
    for (let j = 0; j < n; j++) if (!(Math.hypot(xs[j] - cx, ys[j] - cy) > H)) untried[j] = 0
  }
  return leastCut === null ? null : leastCut[1]
}

/** load._place_unknown_start_line: the heuristic, fitted; the core's random pick ×3 when the
 *  heuristic is degenerate or counts no lap. Leaves `laps` segmented; returns the line. */
export function placeUnknownStartLine(laps: Laps, xs: Float64Array, ys: Float64Array,
  speeds: Float64Array): Line {
  const base = heuristicStartBase(xs, ys, speeds)
  let line: Line | null = null
  if (base !== null) line = fitStartLine(laps, base)
  if (base === null || bandLapIds(laps).length === 0) {
    line = widen(laps.pickRandomStart(), START_WIDEN)
    laps.setLines(line)
  }
  return line as Line
}
