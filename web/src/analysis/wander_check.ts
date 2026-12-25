// SRV-34: when a recording's GPS is said to wander, on laps whose truth is known (compare/truth.ts): `npm run check -- wander`. A driver who is all over the
// road must not be taken for a poor receiver, and a receiver that wanders with every fix "good" must be told, by about as much as its times are wrong.
import { readFileSync } from 'node:fs'
import { circuitOf, driveOf, placeAt, recorded, type Receiver, seedOf, timeAt, TRACKS } from '../compare/truth'
import { loadCore } from '../core/index'
import { recordingOf } from '../compare/partTruth'
import { telemetryOfLap, traceOfLap } from '../social/fromSession'
import { analyzeDetailed } from './index'
import { median } from './np'
import { openMsOf } from './open'
import { rowOf } from '../store/pbs'
import { wanderLevel } from './wander'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`wander: ${what}`) } }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), SEEDS = 4, GOOD: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
  /** Of each recording: what is said, and what 95 % of its pairs of laps are truly off by less than. */
  const look = (on: Receiver, roadM: number, laps: number) => Object.values(TRACKS).flatMap((legs) => Array.from({ length: SEEDS }, (_, k) => {
    const c = circuitOf(legs), drive = driveOf(c, 100 + k, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, roadM }, laps), line = (n: number) => timeAt(drive, n * c.length + 170)
    const { session: s } = analyzeDetailed(recorded(drive, 100 + k, on), core, { key: `${k}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
    const off = s.laps.filter((l) => l.clean).map((l) => { const n = Math.round((placeAt(drive, l.startT) - 170) / c.length); return l.timeS - line(n + 1) + line(n) })
    const pairs = off.flatMap((a, i) => off.slice(i + 1).map((b) => Math.abs(a - b))).sort((a, b) => a - b)
    return { said: wanderLevel(s), is: pairs[Math.floor(0.95 * pairs.length)]! }
  }))
  const told = (r: { said: number }[]) => r.filter((x) => x.said > 0).length
  for (const roadM of [0.25, 1]) for (const laps of [12, 40]) {
    holds(!told(look(GOOD, roadM, laps)), `a good receiver is said to wander, the driver ${roadM} m off his line, ${laps} laps`)
    holds(!told(look({ ...GOOD, gps: 'GPS5' }, roadM, laps)), `an older camera is said to wander, the driver ${roadM} m off his line, ${laps} laps`)
  }
  const wide = look(GOOD, 2, 40)
  holds(told(wide) <= 1 && wide.every((x) => x.said < 0.25), `a driver 2 m off his line is a poor receiver: ${wide.map((x) => x.said).join(' ')}`)
  for (const [on, name] of [[{ ...GOOD, roamM: 4 }, 'slowly'], [{ ...GOOD, roamM: 4, driftS: 30 }, 'quickly']] as const) for (const roadM of [0.25, 1]) {
    const r = look(on, roadM, 40), of = median(r.map((x) => x.said / x.is))
    holds(told(r) === r.length, `4 m of wander, ${name}, are not told ${r.length - told(r)} times`)
    holds(of > 0.7 && of < 1.3, `of 4 m of wander, ${name}, ${of.toFixed(2)} of what it does to the times is told`)
  }
  holds(!told(look({ ...GOOD, roamM: 4 }, 1, 5)), 'five laps tell nothing')
  // It goes with a lap that is posted, and with a best that is kept; a good recording's say nothing, as laps did before (SRV-34).
  for (const roamM of [0, 4]) {
    const { s } = recordingOf(core, circuitOf(Object.values(TRACKS)[0]!), 3, { ...GOOD, roamM }, 20), l = s.laps.find((x) => x.valid && x.clean)!, ms = Math.round(1000 * wanderLevel(s)), as = roamM ? ms : undefined
    holds(!!ms === !!roamM && openMsOf(s, l) === ms && openMsOf(s, { openMs: 120 }) === 120, `${roamM} m: the one figure`)
    holds(traceOfLap(s, l)?.openMs === as && telemetryOfLap(s, l)?.openMs === as, `${roamM} m: with the lap`)
    const row = rowOf({ ...s, track: { ...s.track, name: 'Bowl', provisional: false } })
    holds(!!row && row.openMs === as, `${roamM} m: with the best`)
  }
}
await main()
console.log(failed ? `wander: ${failed} of ${held} failed` : `wander: ${held} hold`)
process.exit(failed ? 1 : 0)
