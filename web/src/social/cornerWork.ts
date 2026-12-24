// What is asked of a track's corners two ways (WEB-107): two laps through each (compare/work.ts,
// which since WEB-205 matches laps by corner), and many laps' clocks through each part of the track. Pure, no DOM; check.mjs
// holds it. It runs in a worker, and is imported by nothing on the page: what it shares with the scan worker is built into the
// page's first chunks otherwise.
//
// What a corner is, is the analysis app's own (analysis/corners.ts). The corners are found on the TRACK's outline (WEB-109),
// which does not change with its laps or its record, so C4 is one place on every lap of a track. Only where the
// outline shows no corner are they found on the page's lap.

import { compareMany, cornersOn, lineOfOutline } from '../compare/work'
import type { LapTelemetry, Track } from './contracts'
import { type Compared, type Corner, comparedOf } from './learn'

/** Every lap's time through each part of the track (WEB-112), in whole milliseconds: line to C1, C1, C1 to C2, … the last
 *  corner to the line. A part is the step between two of the lap's own times at the corners' edges, so its parts sum to the
 *  lap exactly. Of a lap's clock alone: with no line to match it by, a corner is at the same fraction of every lap. No corners: no parts. */
export function partsOf(outline: Track['outline'], laps: readonly number[][]): { corners: Corner[]; ms: number[][] } {
  const ca = outline.length > 7 ? cornersOn(lineOfOutline(outline), laps.map((t) => {
    const n = t.length
    return { d: Float64Array.from({ length: n }, (_, i) => i / (n - 1)), v: new Float64Array(n), elapsed: Float64Array.from(t) }
  })) : null
  if (!ca) return { corners: [], ms: [] }
  const m = ca.totalRef
  return { corners: ca.list.map((c) => ({ n: c.cid, enter: c.enter / m, apex: c.apex / m, exit: c.exit / m, left: c.direction > 0, turnDeg: c.turnDeg })),
    ms: laps.map((_, i) => {
      let t = 0, was = 0
      return Array.from(ca.segs.get(i + 1)!.times, (s) => { const at = Math.round((t += s) * 1000), ms = at - was; was = at; return ms })
    }) }
}

export const cornersOf = (lap: LapTelemetry, outline: Track['outline'] = []): Corner[] => comparedOf(compareMany({ laps: [lap], ref: 0, outline })).corners
/** Lap a against lap b, on a's places. */
export const compareLaps = (a: LapTelemetry, b: LapTelemetry, outline: Track['outline'] = []): { corners: Corner[]; compared: Compared } =>
  comparedOf(compareMany({ laps: [a, b], ref: 0, outline }), 1)
