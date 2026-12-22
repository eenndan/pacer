// WEB-67: the DATA behind the desktop Stats page's three charts — the PACE trend sparkline
// (stats_panel.StatsView._refresh_spark / _spark_frame), the DISTRIBUTIONS band charts
// (_refresh_bands, _BandChart.set_bands, _band_ticks / _band_tick_step over stats.SessionStats'
// speed_bands / lateral_g_bands) and the g-g friction circle (_refresh_gg over gg_cloud /
// gg_envelope): every point, bin edge, band value, axis range, tick label and printed string,
// DOM-free, proven equal to the desktop by dump_charts.py + check.mjs. The view (app/StatsCharts.tsx)
// only draws what this returns. None of the three reads the selected lap (the desktop draws them
// over the session), so a lap click changes nothing here.
//
// Built on the MAIN thread when the Stats panel shows them, from what Session already carries (the
// lap columns through delta.lapColumnsOf, Session.g, the laps' clean flags), not in the worker:
// nothing new runs before the first lap is posted and the scan worker does not grow.

import type { Session } from '../contracts'
import { lapColumnsOf } from './delta'
import { fmtSigned, fmtTime } from './statsTables'
import { fx } from './statsTiles'
import { unitOf } from './mph'

// np.median / np.percentile ('linear'), as np.ts has them. NOT imported from np.ts: MapLine.js uses
// it too, and a second lazy chunk reading it would split it into a chunk of its own, one more
// preload in boot.js (which must not grow). Equal to np.ts's to the bit (same steps, same lerp).
function percentile(a: ArrayLike<number>, p: number): number {
  const s = Float64Array.from(a).sort(), n = s.length
  if (!n) return NaN
  const pos = (p / 100) * (n - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, n - 1), t = pos - lo
  const x = s[lo]!, y = s[hi]!, d = y - x
  return t >= 0.5 ? y - d * (1 - t) : x + d * t
}
function median(a: ArrayLike<number>): number {
  const s = Float64Array.from(a).sort(), n = s.length, m = n >> 1
  return !n ? NaN : n % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

const MAX_SAMPLE_GAP_S = 1.0                     // stats.MAX_SAMPLE_GAP_S
const SPEED_BAND = 5.0, SPEED_BAND_MPH = 2.5, LAT_G_BAND = 0.2   // stats.SPEED_BAND (km/h), SPEED_BAND_MPH, LAT_G_BAND (g)
const SPLIT_DENOM = 4, SPLIT_MIN_SIDE = 3, MIN_SPLIT_LAPS = 2 * SPLIT_MIN_SIDE + 2
const SPARK_OUTLIER_IQR = 3.0, SPARK_MIN_FOR_FENCE = 6, SPARK_Y_PAD_FRAC = 0.12
const BAND_Y_PAD_FRAC = 0.12, BAND_MAX_TICKS = 6
export const BAND_BAR_FRAC = 0.86
const GG_RING_STEP = 0.5, CLOUD_MAX = 4000

export const BAND_SECTION = 'DISTRIBUTIONS · s per lap'
export const GG_AXIS_X = 'lateral g<br>− right · + left'
export const GG_AXIS_Y = 'longitudinal g<br>− braking<br>+ accelerating'
const BAND_LAT_LABEL = GG_AXIS_X                // the friction circle's own axis wording
const GG_KEY_RINGS = 'solid rings: 0.5 g steps'
const SPARK_TOOLTIP = 'Lap-time trend over the clean laps (GPS-dropout ⚠ laps excluded). ' +
  'Highlighted dots mark session-best (PB) laps; the dashed line is the session best (the floor). ' +
  'Y labels: fastest / slowest lap.'

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** What the three charts read, by 0-based lap id (Session.laps order). */
export interface ChartsInput {
  valid: number[]; clean: number[]
  lapTime: (i: number) => number
  /** Session.lap_window on the telemetry clock: (start, start + lap time). */
  window: (i: number) => [number, number]
  /** Session._lap_arrays: the lap's speed (km/h) and elapsed seconds; null for no columns. */
  speed: (i: number) => { v: ArrayLike<number>; elapsed: ArrayLike<number> } | null
  g: { t: ArrayLike<number>; lat: ArrayLike<number>; long: ArrayLike<number>; source: 'accl' | 'gps'; refusal?: string; notShown?: string } | null
  /** SessionStats.gg_envelope: the worker's (statsTiles.gripEnvelope, beside the tile it prints). */
  env: number | null
}

export function chartsInput(s: Session): ChartsInput {
  const laps = s.laps
  return {
    valid: laps.flatMap((l, i) => (l.valid ? [i] : [])), clean: laps.flatMap((l, i) => (l.clean ? [i] : [])),
    lapTime: (i) => laps[i]!.timeS, window: (i) => [laps[i]!.startT, laps[i]!.startT + laps[i]!.timeS],
    speed: (i) => { const c = lapColumnsOf(s, laps[i]!); return c ? { v: c.speed.map((x) => x * 3.6), elapsed: c.elapsed } : null },
    g: s.g ?? null, env: s.stats?.tiles?.env ?? null,
  }
}

// ------------------------------------------------------------------ the PACE trend sparkline
export interface Spark {
  laps: number[]; times: number[]; pb: boolean[]
  lo: number; hi: number
  /** The fenced laps (1-based) and the y their up-triangles sit at (a pad over the ceiling). */
  over: number[]; overY: number
  x: [number, number]; y: [number, number]
  yTicks: [number, string][]; xTicks: [number, string][]
  tip: string; label: string
}

/** _refresh_spark: null (hidden) under two clean laps. */
export function sparkChart(p: ChartsInput): Spark | null {
  if (p.clean.length < 2) return null
  const laps = p.clean.map((i) => i + 1), times = p.clean.map(p.lapTime)
  let best = Infinity
  const pb = times.map((t) => { const on = t < best; if (on) best = t; return on })
  const lo = Math.min(...times)
  let hi = Math.max(...times), over: number[] = []
  if (times.length >= SPARK_MIN_FOR_FENCE) {
    const q1 = percentile(times, 25), q3 = percentile(times, 75)
    if (q3 - q1 > 0) {
      const fence = q3 + SPARK_OUTLIER_IQR * (q3 - q1)
      const out = times.filter((t) => t > fence)
      if (out.length) { over = out; hi = Math.max(...times.filter((t) => t <= fence)) }
    }
  }
  const pad = Math.max((hi - lo) * SPARK_Y_PAD_FRAC, 1e-3)
  const span = laps[laps.length - 1]! - laps[0]!
  let tip = SPARK_TOOLTIP
  if (over.length) tip += `\n\n${plural(over.length, 'lap')} slower than the rest of the session and left out of the frame ` +
    `(up to ${fmtTime(Math.max(...over))}) — marked at the top. The y labels are the fastest and slowest lap IN the frame, ` +
    `so the other ${times.length - over.length} keep the full height.`
  const bestLap = laps[times.indexOf(lo)]!
  const pbs = laps.filter((_, k) => pb[k])
  const label = `Lap-time trend over ${times.length} clean laps, laps ${laps[0]} to ${laps[laps.length - 1]}: ` +
    `fastest ${fmtTime(lo)} on lap ${bestLap} (the dashed floor), slowest in the frame ${fmtTime(hi)}; ` +
    `session bests on ${pbs.length === 1 ? 'lap' : 'laps'} ${pbs.join(', ')}` +
    (over.length ? `; ${plural(over.length, 'lap')} slower than the frame, marked at the top (up to ${fmtTime(Math.max(...over))})` : '') + '.'
  return {
    laps, times, pb, lo, hi,
    over: laps.filter((_, k) => times[k]! > hi), overY: hi + pad,
    x: [laps[0]! - 0.04 * span, laps[laps.length - 1]! + 0.04 * span], y: [lo - pad, hi + pad * (over.length ? 2 : 1)],
    yTicks: [[lo, fmtTime(lo)], [hi, fmtTime(hi)]], xTicks: [[laps[0]!, String(laps[0])], [laps[laps.length - 1]!, String(laps[laps.length - 1])]],
    tip, label,
  }
}

// ------------------------------------------------------------------ the DISTRIBUTIONS band charts
/** stats.sample_durations: trapezoidal weights, a step over MAX_SAMPLE_GAP_S counting for neither end. */
function sampleDurations(t: ArrayLike<number>): Float64Array {
  const n = t.length, w = new Float64Array(n)
  for (let k = 0; k + 1 < n; k++) {
    let dt = t[k + 1]! - t[k]!
    if (!(Number.isFinite(dt) && dt > 0 && dt <= MAX_SAMPLE_GAP_S)) dt = 0
    w[k] += dt / 2
    w[k + 1] += dt / 2
  }
  return w
}

/** stats.band_edges (np.arange's start + k·step). */
function bandEdges(v: number[], width: number, centre: boolean): number[] {
  const f = v.filter(Number.isFinite)
  if (!f.length) return [0, width]
  let lo = Infinity, hi = -Infinity, amax = 0
  for (const x of f) { if (x < lo) lo = x; if (x > hi) hi = x; if (Math.abs(x) > amax) amax = Math.abs(x) }
  if (centre) {
    const k = Math.max(0, Math.ceil((amax - width / 2) / width))
    return Array.from({ length: 2 * k + 2 }, (_, j) => (-k - 1 + j + 0.5) * width)
  }
  const a = Math.floor(lo / width) * width
  let b = Math.ceil(hi / width) * width
  if (b <= a) b = a + width
  const n = Math.ceil((b + width / 2 - a) / width)
  return Array.from({ length: n }, (_, j) => a + j * width)
}

/** stats.band_seconds: np.histogram with weights — [e_k, e_k+1), the last band closed. */
function bandSeconds(v: ArrayLike<number>, w: ArrayLike<number>, e: number[]): number[] {
  const out = new Array<number>(e.length - 1).fill(0)
  const n = Math.min(v.length, w.length), last = e[e.length - 1]!
  for (let k = 0; k < n; k++) {
    const x = v[k]!, d = w[k]!
    if (!(Number.isFinite(x) && Number.isFinite(d) && d > 0) || x < e[0]! || x > last) continue
    let lo = 0, hi = e.length - 1      // the last edge <= x
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (e[m]! <= x) lo = m; else hi = m }
    out[Math.min(lo, e.length - 2)] += d
  }
  return out
}

export interface BandGroup { seconds: number[]; laps: number; medianLapS: number | null }
export interface BandChart {
  edges: number[]; all: BandGroup; fast: BandGroup | null; slow: BandGroup | null
  top: number; x: [number, number]; y: [number, number]
  xTicks: [number, string][]; yTicks: [number, string][]; xLabel: string; label: string
}
export interface Bands { heading: string; speed: BandChart | null; lat: BandChart | null; note: string }

/** SessionStats._band_report + _BandChart.set_bands's axes. */
function bandChart(p: ChartsInput, perLap: (i: number) => [ArrayLike<number>, Float64Array] | null, width: number,
  centre: boolean, xLabel: string, preferred: number | null, what: string): BandChart | null {
  const vals = new Map<number, ArrayLike<number>>(), wts = new Map<number, Float64Array>()
  for (const i of p.clean) {
    const got = perLap(i)
    if (!got) continue
    const [v, w] = got
    let sw = 0, fin = false
    for (let k = 0; k < w.length; k++) sw += w[k]!
    for (let k = 0; k < v.length; k++) if (Number.isFinite(v[k]!)) { fin = true; break }
    if (!v.length || !fin || !(sw > 0)) continue
    vals.set(i, v); wts.set(i, w)
  }
  if (!vals.size) return null
  const pooled: number[] = []
  for (const v of vals.values()) for (let k = 0; k < v.length; k++) pooled.push(v[k]!)
  const edges = bandEdges(pooled, width, centre)
  const hist = new Map([...vals.keys()].map((i) => [i, bandSeconds(vals.get(i)!, wts.get(i)!, edges)]))
  const group = (ids: number[]): BandGroup => {
    const keep = ids.filter((i) => hist.has(i))
    const seconds = edges.slice(1).map((_, b) => { let s = 0; for (const i of keep) s += hist.get(i)![b]!; return s / keep.length })
    return { seconds, laps: keep.length, medianLapS: keep.length ? median(keep.map(p.lapTime)) : null }
  }
  const ids = [...hist.keys()].sort((a, b) => a - b)
  const pairs = ids.map((i) => [p.lapTime(i), i] as [number, number]).filter(([t]) => Number.isFinite(t))
  let fast: BandGroup | null = null, slow: BandGroup | null = null
  if (pairs.length >= MIN_SPLIT_LAPS) {
    pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    const q = Math.max(SPLIT_MIN_SIDE, Math.floor(pairs.length / SPLIT_DENOM))
    fast = group(pairs.slice(0, q).map(([, i]) => i)); slow = group(pairs.slice(-q).map(([, i]) => i))
  }
  const all = group(ids)
  let top = all.seconds.length ? Math.max(...all.seconds) : 0
  if (fast && slow) top = Math.max(top, ...fast.seconds, ...slow.seconds)
  const e0 = edges[0]!, eN = edges[edges.length - 1]!, span = eN - e0, bw = edges[1]! - e0
  const step = preferred !== null && span / preferred <= 2 * BAND_MAX_TICKS ? preferred
    : bw * Math.max(1, Math.ceil((edges.length - 1) / BAND_MAX_TICKS))
  const vs: number[] = []
  for (let k = Math.ceil(e0 / step); k <= Math.floor(eN / step); k++) vs.push(k * step)
  const dec = vs.every((v) => Math.abs(v - Math.round(v)) < 1e-9) ? 0 : 1
  const xTicks = vs.map((v): [number, string] => [v, e0 < 0 ? (Math.abs(v) < 1e-9 ? '0' : (v >= 0 ? '+' : '') + fx(v, dec)) : fx(v, dec)])
  let most = 0
  all.seconds.forEach((s, b) => { if (s > all.seconds[most]!) most = b })
  const unit = ` ${what}`, d = width % 1 ? 1 : 0
  const band = (b: number) => `${fx(edges[b]!, d)} to ${fx(edges[b + 1]!, d)}${unit}`
  const label = `Time at ${centre ? 'lateral g' : 'speed'}, seconds per clean lap in ${edges.length - 1} bands of ${fx(bw, d)}${unit} ` +
    `from ${fx(e0, d)} to ${fx(eN, d)}${unit}: your average of ${plural(all.laps, 'lap')} spends the most, ${fx(all.seconds[most]!, 1)} s, ` +
    `at ${band(most)}` + (fast && slow ? `; outlines: the fastest ${fast.laps} laps solid, the slowest ${slow.laps} dashed` : '') + '.'
  return { edges, all, fast, slow, top, x: [e0 - 0.01 * span, eN + 0.01 * span], y: [0, top * (1 + BAND_Y_PAD_FRAC)],
    xTicks, yTicks: [[0, '0'], [top, `${fx(top, 0)} s`]], xLabel, label }
}

/** stats_panel.gps_lateral_clause (WEB-71: with the partial-GPS coverage refusal). */
export function gpsLateralClause(g: ChartsInput['g']): string | null {
  if (!g || g.source !== 'gps') return null
  return g.refusal ? `this recording's accelerometer was not used: ${g.refusal}`
    : g.notShown ? `this recording's accelerometer is not shown: ${g.notShown}` : 'no usable accelerometer'
}

/** _refresh_bands: null (the group hidden) with no clean lap to bin. In mph the speeds are binned in mph. */
export function bandsChart(p: ChartsInput, mph = false): Bands | null {
  const [unit, k] = unitOf(mph ? { mph } : {})
  const speed = bandChart(p, (i) => { const a = p.speed(i); if (!a) return null
    const n = Math.min(a.v.length, a.elapsed.length)
    return [Array.from({ length: n }, (_, j) => a.v[j]! * k), sampleDurations(Array.prototype.slice.call(a.elapsed, 0, n) as number[])] },
  mph ? SPEED_BAND_MPH : SPEED_BAND, false, `speed (${unit})`, null, unit)
  const g = p.g
  const lat = g ? bandChart(p, (i) => {
    const [a, b] = p.window(i), v: number[] = [], t: number[] = []
    for (let k = 0; k < g.t.length; k++) { const x = g.t[k]!; if (x >= a && x < b) { v.push(g.lat[k]!); t.push(x) } }
    return [v, sampleDurations(t)]
  }, LAT_G_BAND, true, BAND_LAT_LABEL, GG_RING_STEP, 'g') : null
  if (!speed && !lat) return null
  const parts = ["Bars: your average clean lap's seconds in each band."]
  if (speed) parts.push('Speed: the 10 Hz GPS trace.')
  if (lat) {
    const why = gpsLateralClause(g)
    parts.push(why === null ? 'Lateral g: the accelerometer, smoothed over 0.15 s.' : `Lateral g: derived from the GPS path (${why}).`)
  }
  const shown = (speed ?? lat)!
  parts.push(shown.fast && shown.slow
    ? `Outlines: your fastest ${shown.fast.laps} clean laps (median ${fmtTime(shown.fast.medianLapS!)}) against your slowest ` +
      `${shown.slow.laps} (median ${fmtTime(shown.slow.medianLapS!)}) — solid is faster, dashed is slower.`
    : `Only ${plural(shown.all.laps, 'clean lap')} — a fastest-vs-slowest comparison needs ${plural(MIN_SPLIT_LAPS, 'lap')}, so this is the ` +
      "session's own profile with nothing to compare it against yet.")
  return { heading: BAND_SECTION, speed, lat, note: parts.join(' ') }
}

// ------------------------------------------------------------------ the g-g friction circle
export interface GG {
  lat: Float64Array; lon: Float64Array
  rMax: number; rings: number[]; env: number | null
  ticks: [number, string][]; range: [number, number]; key: string; label: string
}

/** _refresh_gg over gg_cloud (the VALID laps' windows, strided to ≤ 4000) and gg_envelope; null
 *  (hidden, plot and key) with no g sample on a valid lap. */
export function ggChart(p: ChartsInput): GG | null {
  const g = p.g
  if (!g || !p.valid.length) return null
  const ws = p.valid.map(p.window)
  const la: number[] = [], lo: number[] = []
  for (let k = 0; k < g.t.length; k++) {
    const t = g.t[k]!
    if (ws.some(([a, b]) => t >= a && t < b)) { la.push(g.lat[k]!); lo.push(g.long[k]!) }
  }
  if (!la.length) return null
  const stride = Math.max(1, Math.ceil(la.length / CLOUD_MAX)), m = Math.ceil(la.length / stride)
  const lat = new Float64Array(m), lon = new Float64Array(m)
  let amax = 0, maxL = 0, minB = 0
  for (let j = 0; j < m; j++) {
    lat[j] = la[j * stride]!; lon[j] = lo[j * stride]!
    amax = Math.max(amax, Math.abs(lat[j]!), Math.abs(lon[j]!)); maxL = Math.max(maxL, Math.abs(lat[j]!)); minB = Math.min(minB, lon[j]!)
  }
  const rMax = Math.max(Math.ceil(amax / GG_RING_STEP) * GG_RING_STEP, GG_RING_STEP)
  const rings: number[] = []
  for (let r = GG_RING_STEP; r <= rMax + 1e-9; r += GG_RING_STEP) rings.push(r)
  const env = p.env
  const key = env ? `dashed ring: your grip envelope, ${fx(env, 2)} g (p98 of combined g) · ${GG_KEY_RINGS}` : GG_KEY_RINGS
  const ticks = [-rMax, 0, rMax].map((v): [number, string] => [v, v ? fmtSigned(v, 1) : '0'])
  const label = `Friction circle: ${m} g-meter samples on ${plural(p.valid.length, 'valid lap')}, lateral g across (right negative, left positive) ` +
    `and longitudinal g up (braking down); the cloud reaches ${fx(maxL, 2)} g lateral and ${fx(-minB, 2)} g braking, ` +
    `rings every 0.5 g to ${fx(rMax, 1)} g` + (env ? `; your grip envelope ${fx(env, 2)} g (p98 of combined g), dashed` : '') + '.'
  return { lat, lon, rMax, rings, env, ticks, range: [-rMax - 0.1 * rMax, rMax + 0.1 * rMax], key, label }
}
