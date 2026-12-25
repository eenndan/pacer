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
import { knownBetter, type PbRecord, type PbRow, rowOf } from '../store/pbs'
import { wanderLevel } from './wander'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`wander: ${what}`) } }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), SEEDS = 4, GOOD: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
  /** Of each recording: what is said, and what 95 % of its pairs of laps are truly off by less than. */
  const look = (on: Receiver, roadM: number, laps: number) => Object.values(TRACKS).flatMap((legs) => Array.from({ length: SEEDS }, (_, k) => {
    const c = circuitOf(legs), drive = driveOf(c, 100 + k, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, roadM }, laps), line = (n: number) => timeAt(drive, n * c.length + 170)
    const { session: s, analysis } = analyzeDetailed(recorded(drive, 100 + k, on), core, { key: `${k}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
    const off = s.laps.filter((l) => l.clean).map((l) => { const n = Math.round((placeAt(drive, l.startT) - 170) / c.length); return l.timeS - line(n + 1) + line(n) })
    const pairs = off.flatMap((a, i) => off.slice(i + 1).map((b) => Math.abs(a - b))).sort((a, b) => a - b)
    const said = wanderLevel(s)
    if (said) s.steady = analysis.steady()   // SRV-35: what the page then says, once it has the crossings without the drift; and for a lap by those around it
    const own = s.laps.filter((l) => l.clean).map((l, i) => wanderLevel(s, l.n) >= Math.abs(off[i]!))
    return { said, then: wanderLevel(s), covers: own.filter(Boolean).length / own.length, is: pairs[Math.floor(0.95 * pairs.length)]! }
  }))
  const told = (r: { said: number; then: number }[]) => r.filter((x) => x.said > 0 || x.then > 0).length, far = (r: { is: number }[], v: (x: never) => number) => median(r.map((x) => Math.abs(Math.log(v(x as never) / x.is))))
  for (const roadM of [0.25, 1]) for (const laps of [12, 40]) {
    holds(!told(look(GOOD, roadM, laps)), `a good receiver is said to wander, the driver ${roadM} m off his line, ${laps} laps`)
    holds(!told(look({ ...GOOD, gps: 'GPS5' }, roadM, laps)), `an older camera is said to wander, the driver ${roadM} m off his line, ${laps} laps`)
  }
  const wide = look(GOOD, 2, 40)
  holds(told(wide) <= 1 && wide.every((x) => x.said < 0.25), `a driver 2 m off his line is a poor receiver: ${wide.map((x) => x.said).join(' ')}`)
  for (const [on, name] of [[{ ...GOOD, roamM: 4 }, 'slowly'], [{ ...GOOD, roamM: 4, driftS: 30 }, 'quickly']] as const) for (const roadM of [0.25, 1]) {
    const r = look(on, roadM, 40), of = median(r.map((x) => x.said / x.is))
    holds(r.every((x) => x.said > 0 && x.then > 0), `4 m of wander, ${name}, are not told ${r.length - told(r)} times`)
    const [before, now] = [far(r, (x: { said: number }) => x.said), far(r, (x: { then: number }) => x.then)]
    holds(now < 0.2 && now < before + 0.03, `of 4 m of wander, ${name}, the drift taken out tells the size no better: off by ${now.toFixed(2)}, before by ${before.toFixed(2)}`)
    holds(median(r.map((x) => x.covers)) > 0.9, `of 4 m of wander, ${name}, a lap's own limit holds for ${median(r.map((x) => x.covers)).toFixed(2)} of them`)
    holds(of > 0.7 && of < 1.3, `of 4 m of wander, ${name}, ${of.toFixed(2)} of what it does to the times is told`)
  }
  holds(!told(look({ ...GOOD, roamM: 4 }, 1, 5)), 'five laps tell nothing')
  // It goes with a lap that is posted, and with a best that is kept; a good recording's say nothing, as laps did before (SRV-34).
  for (const roamM of [0, 4]) {
    const { s } = recordingOf(core, circuitOf(Object.values(TRACKS)[0]!), 3, { ...GOOD, roamM }, 20), l = s.laps.find((x) => x.valid && x.clean)!, ms = Math.round(1000 * wanderLevel(s, l.n)), as = roamM ? ms : undefined
    holds(!!ms === !!roamM && openMsOf(s, l) === ms && openMsOf(s, { n: l.n, openMs: 120 }) === 120, `${roamM} m: the one figure`)
    holds(traceOfLap(s, l)?.openMs === as && telemetryOfLap(s, l)?.openMs === as, `${roamM} m: with the lap`)
    const row = rowOf({ ...s, track: { ...s.track, name: 'Bowl', provisional: false } })
    holds(!!row && row.openMs === as, `${roamM} m: with the best`)
  }
  // SRV-38: a best kept before the drift was known gets the better figure and nothing else; nobody else's row does.
  {
    const c = circuitOf(Object.values(TRACKS)[0]!), on: Receiver = { ...GOOD, roamM: 4 }
    // The figure is told in tenths: of a few recordings the first whose best is told of otherwise once the drift is known.
    const [was, me] = [3, 4, 5, 6, 7, 8].map((k): [PbRow, PbRow] => {
      const { session: made, analysis } = analyzeDetailed(recorded(driveOf(c, k, { pace: 1, brake: 1, lineM: 1, swingM: 1.5 }, 20), k, on), core, { key: 'GX0001', name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
      const s = { ...made, track: { ...made.track, name: 'Bowl', provisional: false } }, before = rowOf(s)!
      s.steady = analysis.steady()
      return [before, rowOf(s)!]
    }).find(([a, b]) => a.openMs && b.openMs && a.openMs !== b.openMs)!
    const others: PbRow[] = [{ ...was, key: 'GX0002' }, { ...was, startMs: was.startMs + 3600e3 }, { ...was, timeS: was.timeS + 0.1 }, { ...was, files: ['GX010009.MP4', 'GX020009.MP4'] }]
    const prior: PbRecord = { track: 'Bowl', timeS: was.timeS, date: 5, sessionId: 'mine', rows: [others[0]!, was, ...others.slice(1)] }, now = knownBetter(prior, me)
    holds(JSON.stringify(now) === JSON.stringify({ ...prior, rows: [others[0], { ...was, openMs: me.openMs }, ...others.slice(1)] }), `a best kept before the drift: ${JSON.stringify(now)}`)
    holds(knownBetter(now!, me) === null && knownBetter({ ...prior, rows: others }, me) === null && knownBetter(undefined, me) === null && knownBetter(prior, null) === null, 'a best that is known, or is another recording\'s, is written again')
    const { openMs: _, ...none } = me, less = knownBetter(prior, none)!.rows![1]!
    holds(!('openMs' in less) && less.timeS === was.timeS, 'one that is no longer open says so still')
  }
}
await main()
console.log(failed ? `wander: ${failed} of ${held} failed` : `wander: ${held} hold`)
process.exit(failed ? 1 : 0)
