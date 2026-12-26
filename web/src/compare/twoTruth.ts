// SRV-83: two made-up drivers in one session, each with a kart, a receiver and a recording of its own, as the page takes them in; and two of their laps laid on each other, with what is
// true of it: whether both are shown at one place of the track, and what each corner and the lap gave or took. Test code (two_check.ts). Made-up receivers wander as real ones were seen to,
// but a real one may do so in a way that is not here.
import { analyzeDetailed } from '../analysis'
import { wanderLevel } from '../analysis/wander'
import type { Core } from '../core/index'
import type { LapTelemetry, Track } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { atFraction } from '../social/maths'
import { type Circuit, type Driven, type Receiver, dice, driveOf, placeAt, recorded, seedOf, timeAt } from './truth'
import { type CompareAnswer, type CompareAsk, partLevel } from './types'
import { compareMany } from './work'

export interface OneLap { startT: number; tele: LapTelemetry; drive: Driven }
/** Of as many laps. `told`: what the recording says of its own clock (analysis/wander.ts). */
export function driverOf(core: Core, c: Circuit, seed: number, on: Receiver, laps: number): { told: number; laps: OneLap[] } {
  const r = dice(seed), drive = driveOf(c, seed, { pace: 1 + r.n(0.012), brake: 1 + r.n(0.05), lineM: 1, swingM: 1.5 }, laps)
  const { session: s, analysis } = analyzeDetailed(recorded(drive, seed, on), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
  s.steady = analysis.steady()
  return { told: wanderLevel(s), laps: s.laps.filter((l) => l.clean).flatMap((l) => { const tele = telemetryOfLap(s, l); return tele ? [{ startT: l.startT, tele, drive }] : [] }) }
}
/** Where truth.ts has the line, m. */
const LINE_M = 170
export interface Corner { shown: number; truth: number; level: number; slow: boolean; from: number; to: number }
export interface Pair { a: CompareAnswer; /** How far the second lap is shown past where the first is, at every twentieth of the lap; and in its own seconds. */ placeM: number[]; placeS: number[]; corners: Corner[]; /** What the lap times are apart by, less what they truly are, s. */ lapErr: number; lapLevel: number }
export function pairOf(x: OneLap, y: OneLap, outline: Track['outline'], more: Partial<CompareAsk> = {}): Pair {
  const a = compareMany({ laps: [x.tele, y.tele], ref: 0, outline, ...more }), L = x.drive.circuit.length
  const pa = (f: number) => placeAt(x.drive, x.startT + atFraction(a.laps[0]!.lap.t, f)), pb = (f: number) => placeAt(y.drive, y.startT + atFraction(a.laps[1]!.lap.t, f)), off = Math.round((pa(0.5) - pb(0.5)) / L) * L
  const placeM: number[] = [], placeS: number[] = [], corners: Corner[] = []
  for (let f = 0.05; f < 0.96; f += 0.05) { const m = pb(f) + off - pa(f); placeM.push(m); placeS.push(y.startT + atFraction(a.laps[1]!.lap.t, f) - timeAt(y.drive, pa(f) - off)) }
  for (const p of a.parts) if (p.corner !== undefined) {
    const u = pa(p.from), v = pa(p.to), truth = 1000 * (timeAt(y.drive, v - off) - timeAt(y.drive, u - off) - timeAt(x.drive, v) + timeAt(x.drive, u)), c = a.corners.find((q) => q.n === p.corner)!
    corners.push({ shown: p.ms[1]! - p.ms[0]!, truth, level: partLevel(p), slow: Math.min(...c.laps.map((l) => l.min)) < 16, from: p.from, to: p.to })
  }
  // The first lap's own line: how long each truly took to come by it again.
  const lap = (o: OneLap): number => { const s = Math.round((placeAt(o.drive, o.startT) - LINE_M) / L) * L + LINE_M; return timeAt(o.drive, s + L) - timeAt(o.drive, s) }
  return { a, placeM, placeS, corners, lapErr: y.tele.t.at(-1)! - x.tele.t.at(-1)! - lap(y) + lap(x), lapLevel: Math.max(...a.asks) }
}
