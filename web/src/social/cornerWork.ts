// The corners of a shared lap, and two laps through them (WEB-107). Pure, no DOM; check.mjs holds it. It runs in
// a worker (corners.worker.ts), and is imported by nothing on the page: what it shares with the scan worker is
// built into the page's first chunks otherwise.
//
// What a corner is, its speeds and where a lap brakes for it are the analysis app's own (analysis/corners.ts,
// channels.ts, brakePoints.ts). The corners are found on the TRACK's outline (WEB-109), which does not change with its
// laps or its record, so C4 is one place on every lap of a track. On a lap it is the same fractions of its
// distance: the pairing every Δ of these pages has (maths.ts deltaTo), so a corner's row is what the Δ strip gains or
// loses across it. Only where the outline shows no corner are they found on the page's lap.

import { BRAKE_MATCH_LEAD_M, brakeOnsetRows } from '../analysis/brakePoints'
import { type LapChannels, cornerWindows, lapChannels, sessionTheta } from '../analysis/channels'
import { type CornerAnalysis, type LapArrays, type Trace, analyzeCorners } from '../analysis/corners'
import type { LapTelemetry, Track } from './contracts'
import type { Compared, Corner, CornerRow, Pass } from './learn'

const arrays = (l: LapTelemetry): LapArrays => {
  const n = l.t.length
  return { d: Float64Array.from({ length: n }, (_, i) => (l.lengthM * i) / (n - 1)), v: Float64Array.from(l.speed), elapsed: Float64Array.from(l.t) }
}
const NOWHERE: Trace = { x: new Float64Array(0), y: new Float64Array(0), d: new Float64Array(0) }
// The line the corners are found on; then the two that are measured. These have no line of their own
// here, which is analysis/corners.ts's way to be told: pair by equal fractions.
const LINE = 0, A = 1, B = 2

const STEPS = 800   // of an outline as it is searched: ~1.3 m on a 1 km track, as a lap's telemetry
/** The outline through its points as a smooth line (Catmull-Rom). A lap's two ends do not quite meet, and the step
 *  that joins them is a corner that is not there: the last step goes straight on instead. */
export function lineOfOutline(o: Track['outline']): Trace {
  const n = o.length, on = (a: number, b: number): [number, number] => [2 * o[a]![0] - o[b]![0], 2 * o[a]![1] - o[b]![1]]
  const p = [on(0, 1), ...o, on(n - 1, n - 2)], end: [number, number] = [2 * p[n + 1]![0] - p[n]![0], 2 * p[n + 1]![1] - p[n]![1]]
  p.push(end)
  const x = new Float64Array(STEPS + 1), y = new Float64Array(STEPS + 1), d = new Float64Array(STEPS + 1)
  for (let k = 0; k <= STEPS; k++) {
    const s = (k / STEPS) * n, i = Math.min(n - 1, Math.floor(s)), u = s - i
    const at = (c: 0 | 1) => {
      const [q, r, v, w] = [p[i]![c], p[i + 1]![c], p[i + 2]![c], p[i + 3]![c]]
      return r + 0.5 * u * (v - q + u * (2 * q - 5 * r + 4 * v - w + u * (3 * (r - v) + w - q)))
    }
    x[k] = at(0)
    y[k] = at(1)
    d[k] = k ? d[k - 1]! + Math.hypot(x[k]! - x[k - 1]!, y[k]! - y[k - 1]!) : 0
  }
  return { x, y, d }
}

const named = (ca: CornerAnalysis): Corner[] => ca.list.map((c) => ({ n: c.cid, enter: c.enter / ca.totalRef, apex: c.apex / ca.totalRef, exit: c.exit / ca.totalRef, left: c.direction > 0, turnDeg: c.turnDeg }))

function analyse(a: LapTelemetry, b: LapTelemetry | null, outline: Track['outline']) {
  const la = arrays(a), lb = b && arrays(b), of = (id: number) => (id === B ? lb! : la)
  const own: Trace = { x: Float64Array.from(a.x), y: Float64Array.from(a.y), d: la.d }
  const ids = lb ? [A, B] : [A]
  const on = (line: Trace) => analyzeCorners(LINE, [LINE], ids, (id) => (id === LINE ? line : NOWHERE), of)
  let ca = outline.length > 7 ? on(lineOfOutline(outline)) : null
  if (!ca?.list.length) ca = on(own)
  return { ca, corners: ca ? named(ca) : [], ids, of }
}

/** Every lap's time through each part of the track (WEB-112), in whole milliseconds: line to C1, C1, C1 to C2, … the last
 *  corner to the line. A part is the step between two of the lap's own times at the corners' edges, so its parts sum to the
 *  lap exactly, and a corner's part is the one `compareLaps` takes its rows from. No corners: no parts. */
export function partsOf(outline: Track['outline'], laps: readonly number[][]): { corners: Corner[]; ms: number[][] } {
  const line = lineOfOutline(outline), of = (id: number): LapArrays => {
    const t = laps[id - 1]!, n = t.length
    return { d: Float64Array.from({ length: n }, (_, i) => i / (n - 1)), v: new Float64Array(n), elapsed: Float64Array.from(t) }
  }
  const ca = outline.length > 7 ? analyzeCorners(LINE, [LINE], laps.map((_, i) => i + 1), (id) => (id === LINE ? line : NOWHERE), of) : null
  if (!ca?.list.length) return { corners: [], ms: [] }
  return { corners: named(ca), ms: laps.map((_, i) => {
    let t = 0, was = 0
    return Array.from(ca.segs.get(i + 1)!.times, (s) => { const at = Math.round((t += s) * 1000), ms = at - was; was = at; return ms })
  }) }
}

export const cornersOf = (lap: LapTelemetry, outline: Track['outline'] = []): Corner[] => analyse(lap, null, outline).corners

export function compareLaps(a: LapTelemetry, b: LapTelemetry, outline: Track['outline'] = []): { corners: Corner[]; compared: Compared } {
  const { ca, corners, ids, of } = analyse(a, b, outline)
  const end = (l: LapTelemetry) => l.t[l.t.length - 1]!, lapMs = Math.round((end(a) - end(b)) * 1000)
  if (!ca || !corners.length) return { corners, compared: { rows: [], straightsMs: lapMs, lapMs } }
  for (const s of ca.segs.values()) s.edgeOk.fill(true)   // paired by fraction, every edge has its place
  // One threshold for both laps, the more willing of the two, or the same foot would count on one lap only.
  const theta = Math.min(...ids.map((id) => sessionTheta(of(id).elapsed, of(id).v.map((v) => v * 3.6)) ?? Infinity))
  const laps = new Map(ids.flatMap((id): [number, LapChannels][] => {
    const { d, v, elapsed } = of(id), c = lapChannels(d, v, elapsed, theta, cornerWindows(ca, id, d[d.length - 1]!))
    return c ? [[id, c]] : []
  }))
  const brakes = new Map(brakeOnsetRows({ dropout: new Set(), offLine: new Map(), best: LINE, corners: ca, clean: ids, arrays: of,
    cols: () => { throw new Error('no columns') } }, { thetaB: theta, laps }))
  // The Δ at every edge, in milliseconds; a row is the step between two of them.
  const step = (id: number) => { let t = 0; return Array.from(ca.segs.get(id)!.times, (s) => (t += s)) }
  const ta = step(A), tb = step(B), at = ta.map((t, i) => Math.round((t - tb[i]!) * 1000))
  const pass = (id: number, i: number): Pass => {
    const s = ca.stats.get(id)![i]!, c = ca.list[i]!, { d } = of(id), scale = ca.totalRef / d[d.length - 1]!
    let onset = brakes.get(id)?.get(c.cid)
    // The app's onset is the last one in the corner. In a double corner that can be past the apex, and what is asked
    // here is the braking for it: the last before it.
    if (onset !== undefined && onset >= c.apex) {
      const from = Math.max(c.enter - BRAKE_MATCH_LEAD_M, ca.list[i - 1]?.apex ?? -Infinity)
      onset = laps.get(id)!.events.map((e) => e.onsetDist * scale).filter((x) => x > from && x < c.apex).pop()
    }
    const before = onset === undefined ? 0 : c.apex - onset
    // The slowest sample, or an edge read between two of them, whichever is slower.
    return { entry: s.entrySpeed, min: Math.min(s.minSpeed, s.entrySpeed, s.exitSpeed), exit: s.exitSpeed, brakeM: before > 0 ? before / scale : null }
  }
  const rows = corners.map((c, i): CornerRow => ({ ...c, dMs: at[2 * i + 1]! - at[2 * i]!, a: pass(A, i), b: pass(B, i) }))
  return { corners, compared: { rows, straightsMs: lapMs - rows.reduce((s, r) => s + r.dMs, 0), lapMs } }
}
