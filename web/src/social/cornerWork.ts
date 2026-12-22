// The corners of a shared lap, and two laps through them (WEB-107). Pure, no DOM; check.mjs holds it. It runs in
// a worker (corners.worker.ts), and is imported by nothing on the page: what it shares with the scan worker is
// built into the page's first chunks otherwise.
//
// What a corner is, its speeds and where a lap brakes for it are the analysis app's own (analysis/corners.ts,
// channels.ts, brakePoints.ts), run on the page's lap alone, so a lap's C4 is its C4 whatever it is compared
// with. The other lap's corners are the same fractions of its distance: the pairing every Δ of these pages has
// (maths.ts deltaTo), so a corner's row is what the Δ strip gains or loses across it.

import { BRAKE_MATCH_LEAD_M, brakeOnsetRows } from '../analysis/brakePoints'
import { type LapChannels, cornerWindows, lapChannels, sessionTheta } from '../analysis/channels'
import { type LapArrays, type Trace, analyzeCorners } from '../analysis/corners'
import type { LapTelemetry } from './contracts'
import type { Compared, Corner, CornerRow, Pass } from './learn'

const arrays = (l: LapTelemetry): LapArrays => {
  const n = l.t.length
  return { d: Float64Array.from({ length: n }, (_, i) => (l.lengthM * i) / (n - 1)), v: Float64Array.from(l.speed), elapsed: Float64Array.from(l.t) }
}
const NOWHERE: Trace = { x: new Float64Array(0), y: new Float64Array(0), d: new Float64Array(0) }
// The lap whose line the corners are found on; then the two that are measured. These have no line of their own
// here, which is analysis/corners.ts's way to be told: pair by equal fractions.
const LINE = 0, A = 1, B = 2

function analyse(a: LapTelemetry, b: LapTelemetry | null) {
  const la = arrays(a), lb = b && arrays(b), of = (id: number) => (id === B ? lb! : la)
  const line: Trace = { x: Float64Array.from(a.x), y: Float64Array.from(a.y), d: la.d }
  const ids = lb ? [A, B] : [A]
  const ca = analyzeCorners(LINE, [LINE], ids, (id) => (id === LINE ? line : NOWHERE), of)
  const corners = (ca?.list ?? []).map((c): Corner => ({ n: c.cid, enter: c.enter / ca!.totalRef, apex: c.apex / ca!.totalRef, exit: c.exit / ca!.totalRef, left: c.direction > 0, turnDeg: c.turnDeg }))
  return { ca, corners, ids, of }
}

export const cornersOf = (lap: LapTelemetry): Corner[] => analyse(lap, null).corners

export function compareLaps(a: LapTelemetry, b: LapTelemetry): { corners: Corner[]; compared: Compared } {
  const { ca, corners, ids, of } = analyse(a, b)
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
    return { entry: s.entrySpeed, min: Math.min(s.minSpeed, s.entrySpeed, s.exitSpeed), exit: s.exitSpeed, brakeM: before > 0 ? before : null }
  }
  const rows = corners.map((c, i): CornerRow => ({ ...c, dMs: at[2 * i + 1]! - at[2 * i]!, a: pass(A, i), b: pass(B, i) }))
  return { corners, compared: { rows, straightsMs: lapMs - rows.reduce((s, r) => s + r.dMs, 0), lapMs } }
}
