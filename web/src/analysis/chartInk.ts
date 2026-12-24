// WEB-168: where time is won and lost, as the desktop's chart and map mark it. Pure, no DOM.
//   brakePoints()  DrivingChannels.lap_brake_events with lap_brake_map_markers' places: the ▼ of one lap
//   glyphSize()    theme.brake_glyph_size; glyphShape(): theme.series_symbol of _driving_lap_colour
//   gainSigns()    plots_view.gain_signs over Session.delta's grid: where lap A is quicker or slower than B
//   idealLine()    Session.ideal_delta_to_best (distance mode); idealState(): PlotsView._sync_chart_controls
//
// Nothing is stored for it: the worker's threshold (Session.thetaB, on the late message) and the corners the
// Session holds are what the detector needs besides the lap's own columns.

import type { Lap, Session } from '../contracts'
import { CORNER_LEAD_M, brakeEvents, speedLongG } from './channels'
import { bestLap, cols } from './compare'
import type { RefCurves } from './crossRef'
import { DELTA_S_GRID, lapDelta } from './delta'
import { deltaToIdeal, idealLapElapsed } from './idealCurve'
import { interp } from './lag'
import { lapLine } from './mapLine'
import { deltaRate, RATE_FLAT_EPS_SS } from './mapLineModes'

/** One brake onset: metres and m/s on the lap's own columns, its place in local metres, peak decel in g. */
export interface BrakePoint { dist: number; speed: number; x: number; y: number; decel: number }

const lapOf = (s: Session, n: number): Lap | undefined => s.laps.find((l) => l.n === n)
const last = (a: ArrayLike<number>): number => a[a.length - 1]!

/** DrivingChannels._corner_windows off the stored corners: each corner on this lap, from CORNER_LEAD_M before it. */
function windows(s: Session, lap: Lap, total: number): Array<[number, number]> | null {
  const c = s.corners, w = lap.warpToBest
  if (!c?.list.length || !(c.refDistM > 0) || !(total > 0)) return null
  const edges = c.list.flatMap((k) => [k.startDist, k.endDist])
  const p = w ? interp(edges, w.best, w.lap) : edges.map((v) => v * (total / c.refDistM))
  return c.list.map((_, i) => [Math.max(0, p[2 * i]! - CORNER_LEAD_M), p[2 * i + 1]!])
}

/** The lap's brake onsets in track order; none before the threshold is known, or for a degenerate lap. */
export function brakePoints(s: Session, lapN: number): BrakePoint[] {
  const lap = lapOf(s, lapN), c = lap && cols(s, lap)
  if (!lap || !c || s.thetaB == null) return []
  const g = speedLongG(c.speed.map((v) => v * 3.6), c.elapsed)
  const events = brakeEvents(c.dist, c.elapsed, g, s.thetaB, windows(s, lap, last(c.dist)))
  const line = lapLine(s, lap)
  // An onset is one of the lap's own points.
  return events.map((ev) => {
    const i = c.dist.indexOf(ev.onsetDist)
    return { dist: ev.onsetDist, speed: c.speed[i]!, x: line?.x[i] ?? NaN, y: line?.y[i] ?? NaN, decel: ev.peakDecel }
  })
}

const MIN_PX = 9, MAX_PX = 18, DECEL_LO = 0.10, DECEL_HI = 0.45 // theme.BRAKE_MARKER_*, BRAKE_DECEL_*
export const glyphSize = (decel: number): number =>
  MIN_PX + Math.min(Math.max((decel - DECEL_LO) / (DECEL_HI - DECEL_LO), 0), 1) * (MAX_PX - MIN_PX)

/** pyqtgraph's own paths, in a box one unit wide (y down, as both canvases have it). */
export const GLYPHS = {
  t: [[-0.5, -0.5], [0, 0.5], [0.5, -0.5]],
  star: [[0, -0.5], [-0.1123, -0.1545], [-0.4755, -0.1545], [-0.1816, 0.059], [-0.2939, 0.4045], [0, 0.191], [0.2939, 0.4045],
    [0.1816, 0.059], [0.4755, -0.1545], [0.1123, -0.1545]],
  s: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]],
  d: [[0, -0.5], [-0.4, 0], [0, 0.5], [0.4, 0]],
  t1: [[-0.5, 0.5], [0, -0.5], [0.5, 0.5]],
  p: [[0, -0.5], [-0.4755, -0.1545], [-0.2939, 0.4045], [0.2939, 0.4045], [0.4755, -0.1545]],
} as const
export type Glyph = keyof typeof GLYPHS
/** theme.SERIES_SYMBOL: the shape of the k-th lap on the chart, where laps are laid over each other (WEB-169). */
export const SHAPES: readonly Glyph[] = ['t', 'star', 's', 'd', 't1', 'p']
/** The k-th lap of the pair (0: the selected one): the fastest lap and the first are ▼, a reference is ★. */
export const glyphShape = (best: boolean, k: number): Glyph => (best || !k ? 't' : 'star')
/** theme.MAP_BRAKE_COLOR and map_view.BRAKE_HOLLOW_PLATE: on the map every glyph is violet, the reference's hollow. */
export const MAP_BRAKE = '#8a5cff', MAP_PLATE = '#21252e', RIM = '#15181e'

export const GAIN_GATE_KMH = 1.75 // chart_stats.GAIN_GATE_KMH: twice the noise of the difference of two traces
/** plots_view.GAIN_TIME_MODE_NOTE. */
export const GAIN_ON_TIME = 'gain shading: x = distance only'
export const GAIN_ALPHA = 110 / 255 // plots_view.GAIN_FILL_ALPHA

/** Per point of the best lap's 400-point grid: +1 where lap `a` gains on `b`, −1 where it loses, 0 where nothing
 *  is shaded; and where each lap was there: metres on its own odometer, m/s. */
export interface Gain { sign: Int8Array; a: { d: Float64Array; v: Float64Array }; b: { d: Float64Array; v: Float64Array } }
export function gainSigns(s: Session, a: number, b: number): Gain | null {
  const best = bestLap(s), bc = best && cols(s, best)
  if (!best || !bc || a === b) return null
  const on = (n: number) => {
    const lap = lapOf(s, n), c = lap && cols(s, lap), d = lapDelta(s, n, best.n)
    if (!lap || !c || !d) return null
    const w = lap !== best && s.corners?.refLapN === best.n && lap.warpToBest && lap.warpToBest.best.length > 2 ? lap.warpToBest : null
    return { delta: d.deltaS, v: d.speed, d: w ? interp(d.dist, w.best, w.lap) : DELTA_S_GRID.map((f) => f * last(c.dist)) }
  }
  const A = on(a), B = on(b)
  if (!A || !B) return null
  const t0 = interp(DELTA_S_GRID, bc.dist.map((v) => v / last(bc.dist)), bc.elapsed)
  return { sign: signs(t0.map((v, i) => v + A.delta[i]!), A.delta.map((v, i) => v - B.delta[i]!), A.v, B.v), a: { d: A.d, v: A.v }, b: { d: B.d, v: B.v } }
}
/** plots_view.gain_signs: from lap A's seconds, its gap to B and the two speeds, at each place of the grid. */
function signs(t: Float64Array, gap: Float64Array, a: Float64Array, b: Float64Array): Int8Array {
  return Int8Array.from(deltaRate(t, gap), (r, i) => {
    const way = r < -RATE_FLAT_EPS_SS ? 1 : r > RATE_FLAT_EPS_SS ? -1 : 0, dv = (a[i]! - b[i]!) * 3.6
    return Math.abs(dv) > GAIN_GATE_KMH && Math.sign(dv) === way ? way : 0
  })
}
/** WEB-171: against a lap of another recording, on that lap's grid (crossRef.ts refCurves). */
export const gainToRef = (c: Pick<RefCurves, 'dist' | 'deltaS' | 'speed' | 'refSpeed' | 'own' | 't'>): Gain =>
  ({ sign: signs(c.t, c.deltaS, c.speed, c.refSpeed), a: { d: c.own, v: c.speed }, b: { d: c.dist, v: c.refSpeed } })
/** The runs of one sign as [first, last] grid points, each closed one point past its end (plots_view._gain_path). */
export function runsOf(sign: Int8Array, way: number): [number, number][] {
  const out: [number, number][] = []
  sign.forEach((v, i) => {
    if (v !== way) return
    const r = out[out.length - 1]
    if (r && r[1] === i) r[1] = Math.min(i + 1, sign.length - 1)
    else out.push([i, Math.min(i + 1, sign.length - 1)])
  })
  return out
}
/** PlotsView._lap_name: the lap as the legend calls it; the fastest has no number while the timing is provisional. */
export const lapName = (s: Session, n: number): string => (s.track.provisional && n === bestLap(s)?.n ? 'best lap' : lapOf(s, n)?.label ?? `lap ${n}`)
export const gainWords = (lap: string, way: number): string => `${lap} ${way > 0 ? 'quicker' : 'slower'} here`
export const gainTip = (mph: boolean, colours: readonly [string, string]): string =>
  `Shaded where the speed gap is beyond twice the noise of two traces (±${mph ? '1.09 mph' : '1.75 km/h'}) and the Δ-rate agrees: ${colours[0]} ` +
  `where this lap is quicker at that place, ${colours[1]} where slower. It shows SPEED; the Δ chart below shows time — a gain made by line ` +
  '(a tighter line at a lower speed) can stay unshaded.'

/** Whether "Ideal lap" would draw a curve over lap `n`'s Δ to the fastest, or why not: 'baseline' (the fastest lap alone is
 *  drawn against the ideal itself), 'one' (one lap was quickest everywhere: the ideal is that lap), 'none' (no corners). */
export type IdealState = 'ok' | 'baseline' | 'one' | 'none'
export function idealState(s: Session, n: number): IdealState {
  const donors = new Set((s.stats?.idealSegs ?? []).map((g) => g[1]).filter((d) => d !== null))
  if (!donors.size || !idealLapElapsed(s)) return 'none'
  return donors.size === 1 ? 'one' : n === bestLap(s)?.n ? 'baseline' : 'ok'
}
export const IDEAL_WHY: Record<Exclude<IdealState, 'ok'>, string> = {
  baseline: 'Unavailable here: with only the best lap drawn, the lower chart is ALREADY Δ to the ideal — the y = 0 line IS the ideal lap and the curve above ' +
    'it is your gap to it, so this overlay would draw the same comparison mirrored. Select a second lap and it overlays the ideal on the Δ-to-best chart.',
  one: 'Unavailable here: one lap was quickest through every corner and every straight, so your ideal lap IS that lap — there is nothing stitched to ' +
    'overlay. It returns as soon as a different lap is quickest somewhere.',
  none: 'Unavailable here: Pacer found no corners on this recording, so there is no corner/straight partition to stitch an ideal lap from and nothing to overlay.',
}

/** The ideal lap's Δ to the fastest on the 400-point grid (≤ 0 at every corner's edge, its end the whole gap). */
export function idealLine(s: Session): Float64Array | null {
  const best = bestLap(s), d = best && deltaToIdeal(s, best.n)
  return d ? d.dy.map((v) => -v) : null
}
/** What the Δ strip draws for the fastest lap alone: its Δ to the ideal, where that is not the lap itself. */
export function ownDelta(s: Session, n: number): Float64Array | null {
  return idealState(s, n) === 'baseline' ? deltaToIdeal(s, n)!.dy : null
}
