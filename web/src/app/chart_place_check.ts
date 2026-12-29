// SRV-100: all that the recording's speed chart draws of two laps stands at the same place on the track: `npm run check -- chartplace`. Each lap was drawn along its own metres while the gap, the
// colours and the corners were of one place: a lap that had driven two metres more by a corner was drawn two metres late there, and where one brakes hard it looked the quicker while it lost
// (docs/walks/2026-12-29-desk.md). Made-up laps whose true place is known at every moment (compare/truth.ts); no canvas: the view's own polyline() and xPx().
import { readFileSync } from 'node:fs'
import { analyzeDetailed } from '../analysis'
import { TRACKS, circuitOf, driveOf, placeAt, recorded } from '../compare/truth'
import { gainSigns } from '../analysis/chartInk'
import { lapDelta, placed } from '../analysis/delta'
import type { Lap, Session } from '../contracts'
import { loadCore } from '../core'

const anything: unknown = new Proxy(function () { /* a page that is not there */ }, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : anything), apply: () => anything, construct: () => anything as object })
const g = globalThis as Record<string, unknown>
for (const k of ['document', 'window', 'matchMedia', 'getComputedStyle', 'localStorage', 'MutationObserver', 'ResizeObserver', 'addEventListener']) if (!(k in g)) g[k] = anything
const { SpeedChartView } = await import('./speedChartView')
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))

/** The view with two laps on it, one pixel a decimetre. */
function view(s: Session, a: Lap, b: Lap) {
  const v = Object.create(SpeedChartView.prototype) as InstanceType<typeof SpeedChartView>, whole = s.dist[a.endIdx]! - s.dist[a.startIdx]!
  Object.assign(v, { session: s, primary: a, secondary: b, more: [], size: { w: 10 * whole + 1000, h: 400, dpr: 1 }, xLo: 0, xMax: whole, vMin: 0, vMax: 100, strip: 0, band: 0, places: new Map(), placesOf: null, other: null })
  return { x: (d: number, l: Lap) => (v.xPx(d, l) - v.xPx(0, a)) / ((v.xPx(100, a) - v.xPx(0, a)) / 100), curve: v.polyline(s, b), px: (v.xPx(100, a) - v.xPx(0, a)) / 100, zero: v.xPx(0, a) }
}
let failed = 0, held = 0
const ok = (is: boolean, what: string): void => { if (is) held++; else { failed++; console.error(`chartplace: ${what}`) } }
const q = (v: number[], p: number): number => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))]!
const far: number[] = [], longer: number[] = []
let says = 0, lies = 0
for (const [name, legs] of Object.entries(TRACKS)) for (const seed of [3, 4, 5]) {
  const c = circuitOf(legs), drive = driveOf(c, seed, { pace: 1, brake: 1, lineM: 1.5, swingM: 2, roadM: 0.6 }, 8)
  const s = analyzeDetailed(recorded(drive, seed, { gps: 'GPS9', noise: 1.5, driftS: 40, lagS: 0, roamM: 3 }), core, { key: name, name, bytes: 0 }, { gpsLagS: 0, deferG: true }).session
  const best = s.laps.find((l) => l.n === s.corners?.refLapN), place = (i: number): number => placeAt(drive, s.t[i]!)
  if (!best) { ok(false, `${name}: no best lap`); continue }
  // The best lap by itself: the figure at the cursor is the line's at that place.
  {
    const v = Object.create(SpeedChartView.prototype) as InstanceType<typeof SpeedChartView>, own = lapDelta(s, best.n, best.n)!, first = s.lapEdges![4 * s.laps.indexOf(best)]!
    Object.assign(v, { secondary: null, delta: { ...own, deltaS: own.own } })   // a gap that says its own metre
    const i = best.startIdx + 200
    ok(Math.abs(v.deltaAtSample(s, best, i)! - (s.dist[i]! - s.dist[best.startIdx]! + first)) < 0.01, `${name}: the figure at the cursor is of another place than the line`)
    const lost = { ...s, laps: s.laps.filter((l) => l !== best) } as Session, a = lost.laps.find((l) => l.valid)!, end = placed(lost, a).own(s.corners!.refDistM)
    ok(Math.abs(end + s.lapEdges![4 * lost.laps.indexOf(a)]! - a.distanceM) < 0.01, `${name}: without the best lap the corners lose their place`)
  }
  for (const a of s.laps) if (a.valid && a !== best) {
    const v = view(s, a, best), len = c.length, d = (l: Lap, i: number): number => s.dist[i]! - s.dist[l.startIdx]!, start = place(a.startIdx) , lap0 = Math.round((place(best.startIdx) - start) / len) * len
    longer.push(Math.abs(a.distanceM - best.distanceM))
    // Of each fix of the best lap: where the selected lap truly was at that place, and where the two are drawn.
    for (let i = best.startIdx, k = a.startIdx; i <= best.endIdx; i++) {
      const p = place(i) - lap0
      while (k < a.endIdx - 1 && place(k + 1) < p) k++
      const [p0, p1] = [place(k), place(k + 1)], u = (p - p0) / (p1 - p0)
      if (u < 0 || u > 1) continue
      const own = d(a, k) + u * (d(a, k + 1) - d(a, k)), mine = s.speed[k]! + u * (s.speed[k + 1]! - s.speed[k]!), at = v.x(d(best, i), best)
      far.push(Math.abs(at - own))
      // What an eye reads there: the selected lap's speed at the metre over which the best lap's stands.
      let m = k; while (m > a.startIdx && d(a, m) > at) m--; while (m < a.endIdx - 1 && d(a, m + 1) < at) m++
      const w = Math.min(1, Math.max(0, (at - d(a, m)) / (d(a, m + 1) - d(a, m)))), seen = (s.speed[m]! + w * (s.speed[m + 1]! - s.speed[m]!) - s.speed[i]!) * 3.6, real = (mine - s.speed[i]!) * 3.6
      if (Math.abs(seen) > 1.75) { says++; if (seen * real < 0) lies++ }
    }
    // The gap, the colours and both lines: at each of the gap's 400 places the four are one. And a corner's name stands over the corner.
    const gain = gainSigns(s, a.n, best.n)!, gap = lapDelta(s, a.n, best.n)!, first = (l: Lap): number => s.lapEdges![4 * s.laps.indexOf(l)]!
    ok(Math.max(...Array.from(gain.a.d, (_, i) => Math.abs(v.x(gain.a.d[i]! - first(a), a) - v.x(gain.b.d[i]! - first(best), best)))) < 0.2, `${name}, lap ${a.n}: the two lines are not at one place`)
    ok(gap.own.every((m, i) => Math.abs(m - gain.a.d[i]!) < 1e-6), `${name}, lap ${a.n}: the gap is of other metres than the lines`)
    // The line itself, not only the hook that lays it: its last point.
    const end = (v.curve.at(-2)! - v.zero) / v.px
    ok(Math.abs(end - v.x(d(best, best.endIdx), best)) < 0.2, `${name}, lap ${a.n}: the best lap's line ends at ${end.toFixed(1)} m`)
  }
}
console.log(`chartplace: ${far.length} fixes; laps ${q(longer, 0.5).toFixed(1)} m longer or shorter, up to ${Math.max(...longer).toFixed(1)}; drawn off their place by ${q(far, 0.5).toFixed(2)} m (median), ${q(far, 0.95).toFixed(2)} (95 %), ${Math.max(...far).toFixed(2)} at most; quicker where it is slower at ${((100 * lies) / says).toFixed(1)} % of the places where a difference shows`)
ok(q(far, 0.5) < 2 && q(far, 0.95) < 7, 'a lap is drawn too far off its place')
ok(lies < 0.15 * says, 'a lap is drawn quicker where it is slower, too often')
if (failed) { console.error(`chartplace: ${failed} failed`); process.exit(1) }
console.log(`chartplace: ${held} hold`)
