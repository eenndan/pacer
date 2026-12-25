// SRV-35: the crossings without the receiver's drift (steady.ts) are studio/dev/lap_crossing.py's on the made-up drives of dump_steady.py, nearer the truth
// than the measured ones, and what is shown of them (steadyLaps.ts) leaves the measured Session as it was: `npm run check -- steady`.
import { readFileSync } from 'node:fs'
import { circuitOf, driveOf, type Receiver, recorded, seedOf, timeAt, TRACKS } from '../compare/truth'
import { loadCore } from '../core/index'
import { traceHolds } from '../social/checks'
import { traceOfLap } from '../social/fromSession'
import { filmOf, passesOf } from './filmLaps'
import { analyzeDetailed } from './index'
import { steady } from './steady'
import { quickerFound, steadyLaps } from './steadyLaps'
import { wanderLevel } from './wander'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`steady: ${what}`) } }
interface Drive { name: string; t0: number; dx: number[]; dy: number[]; dv: number[]; line: [number, number, number, number]; crossings: number[]; true: number[]; times: number[]; sigma: number[]; stint: number[] }
const summed = (d: number[]): Float64Array => { let at = 0; return Float64Array.from(d, (v) => (at += v) / 1000) }
const rms = (v: number[]): number => Math.sqrt(v.reduce((a, x) => a + x * x, 0) / v.length), worst = (v: number[]): number => Math.max(...v.map(Math.abs))
const lapsOff = (c: ArrayLike<number>, true_: number[]): number[] => true_.slice(1).map((b, i) => { const near = (x: number) => Array.from(c).reduce((p, q) => (Math.abs(q - x) < Math.abs(p - x) ? q : p)); return near(b) - near(true_[i]!) - (b - true_[i]!) })

const drives = JSON.parse(readFileSync(new URL('./fixtures/steady.json', import.meta.url), 'utf8')) as Drive[]
for (const d of drives) {
  const [x, y, v] = [summed(d.dx), summed(d.dy), summed(d.dv)], t = Float64Array.from(x, (_, i) => d.t0 + 0.1 * i), is = steady(t, x, y, v, d.crossings, d.line)
  if (!is) { holds(false, `${d.name}: no answer`); continue }
  holds(is.times.length === d.times.length && worst(d.times.map((a, i) => a - is.times[i]!)) < 1e-6 && worst(d.sigma.map((a, i) => a - is.sigma[i]!)) < 1e-6 && d.stint.join() === [...is.stint].join(), `${d.name}: not the Python's crossings`)
  holds(is.times.length === d.true.length, `${d.name}: ${is.times.length} passes of ${d.true.length}`)
  const off = rms(lapsOff(is.times, d.true))
  holds(d.name === 'good' ? off < 0.05 : off < 0.12, `${d.name}: laps are off by ${off.toFixed(3)} s`)
  if (d.name === 'drifts') { const was = rms(lapsOff(d.crossings, d.true)); holds(off < 0.6 * was, `the drift stays in: ${off.toFixed(3)} of ${was.toFixed(3)} s`) }
}
{ const d = drives[0]!, x = summed(d.dx); holds(steady(Float64Array.from(x, (_, i) => d.t0 + 0.1 * i), x, summed(d.dy), summed(d.dv), d.crossings.slice(0, 4), d.line) === null, 'three laps are no track') }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), c = circuitOf(Object.values(TRACKS)[0]!)
  const drive = driveOf(c, 5, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, roadM: 0.25 }, 30), line = (n: number) => timeAt(drive, n * c.length + 170), on: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 40, lagS: 0.46, roamM: 5 }
  const { session: s, analysis } = analyzeDetailed(recorded(drive, 5, on), core, { key: 'k', name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
  const was = JSON.stringify([s.laps, s.summary]), first = s.laps.find((l) => l.clean)!, posted = () => JSON.stringify({ ...traceOfLap(s, first), openMs: undefined, drift: undefined }), sent = posted()
  s.steady = analysis.steady()
  const is = steadyLaps(s)!
  holds(!!is && wanderLevel(s) > 0, 'the receiver that wanders is not told')
  // What the page shows of one lap missed: its double lap goes, two are found in it, each its place in the film.
  const kill = s.laps[9]!, next = s.laps[10]!, both = { ...kill, endT: next.endT, endIdx: next.endIdx, endMediaT: next.endMediaT, timeS: next.endT - kill.startT, valid: false, clean: false }
  const holed = { ...s, laps: [...s.laps.slice(0, 9), both, ...s.laps.slice(11).map((l) => ({ ...l, n: l.n - 1 }))] }, two = steadyLaps(holed)!
  holds(two.found.size === 2 && [...two.found].every((n) => Math.floor(n) === kill.n), `the double lap ${kill.n} holds ${[...two.found]}`)
  const got = two.view.laps.filter((l) => two.found.has(l.n))
  holds(got.every((l) => !l.clean && l.valid) && !two.found.has(two.view.summary.fastestN!), 'a lap found is a best')
  holds(Math.abs(got[0]!.startMediaT - kill.startMediaT) < 1.5 && Math.abs(got[0]!.endMediaT - kill.endMediaT) < 1.5 && got[1]!.startMediaT === got[0]!.endMediaT, 'a lap found has another place in the film')
  holds(new Set(two.view.laps.map((l) => l.n)).size === two.view.laps.length, 'two laps have one number')
  // SRV-37: one quicker than the best by what is printed is told of; one that prints as the best is not.
  const made = (by: number) => quickerFound({ ...two, view: { ...two.view, summary: two.view.summary, laps: two.view.laps.map((l) => (two.found.has(l.n) ? { ...l, timeS: two.view.summary.fastestS! - by } : l)) } as typeof s })
  holds(two.found.has(made(0.3)?.n ?? -1) && !made(0) && !quickerFound(is), 'the quicker lap found is not told of, or a level one is')
  // nearer the truth than the measured, as printed
  const err = (laps: typeof s.laps) => rms(laps.filter((l) => l.clean).map((l) => { const n = Array.from({ length: 40 }, (_, i) => i).reduce((a, b) => (Math.abs(line(b) - l.startT) < Math.abs(line(a) - l.startT) ? b : a)); return l.timeS - line(n + 1) + line(n) }))
  holds(err(is.view.laps) < 0.75 * err(s.laps), `the estimate is off by ${err(is.view.laps).toFixed(3)} s, the measured by ${err(s.laps).toFixed(3)}`)
  const kept = is.view.laps.filter((l) => l.clean && s.laps.some((k) => k.n === l.n && k.clean && Math.abs(k.startT - l.startT) < 3))
  holds(kept.length === is.view.laps.filter((l) => l.clean).length, 'a lap changed its number')
  // The measured laps are what is posted, saved and a best. How far its time is known (SRV-34) and how far GPS drifted (SRV-40) go with it, told by the estimate (open.ts): those alone may differ.
  holds(JSON.stringify([s.laps, s.summary]) === was && posted() === sent && !sent.includes('teady'), 'the estimate is in what goes out')
  holds(traceHolds(traceOfLap(s, first)!, first.timeS), 'what goes out with the drift known is not a lap that may be posted')
  // SRV-48: by the film where it is sure of both ends, else the one time the lap has without it; and nothing of it in what goes out.
  const passes = passesOf(holed, s.steady), media = (t: number): number => { let i = 1; while (i < s.t.length - 1 && s.t[i]! < t) i++; return s.mediaT[i - 1]! + ((s.mediaT[i]! - s.mediaT[i - 1]!) * (t - s.t[i - 1]!)) / (s.t[i]! - s.t[i - 1]!) }
  const film = { ...passes, of: filmOf(holed), at: passes.t.map((t, i) => media(t) + 0.01 * (i % 3)), sure: passes.t.map((_, i) => i !== 3), on: true }, by = steadyLaps(holed, film)!, laps = by.view.laps
  holds(by.filmed === laps.length - 2 && laps.filter((l) => l.by === 'drift').map((l) => l.n).join() === '3,4', `by the film: ${by.filmed} of ${laps.length}, not by it ${laps.filter((l) => l.by !== 'film').map((l) => l.n)}`)
  holds(laps.every((l) => l.by !== 'film' || (l.dp === 2 && Math.abs(l.timeS - (l.endMediaT - l.startMediaT)) < 0.0051 && Math.abs(l.endT - l.startT - l.timeS) < 1e-9)), 'a lap by the film is not as long as its film')
  holds(by.found.size === 2 && laps.filter((l) => by.found.has(l.n)).every((l) => l.by === 'film' && !l.clean) && !by.found.has(by.view.summary.fastestN!), 'the laps missed have no time by the film, or are a best')
  holds(laps.filter((l) => l.by === 'drift').every((l) => l.timeS === two.view.laps.find((k) => k.n === l.n)!.timeS && l.dp === two.view.estimate), 'a lap that the film is not sure of has a third time')
  s.film = { ...film, of: filmOf(s) }
  holds(JSON.stringify([s.laps, s.summary]) === was && posted() === sent, 'the film is in what goes out')
  // Where GPS does not wander such a lap keeps the time measured.
  const calm = analyzeDetailed(recorded(drive, 5, { ...on, noise: 0.5, roamM: 0 }), core, { key: 'k', name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] }).session, p = passesOf(calm, null)
  const seen = steadyLaps(calm, { ...p, of: filmOf(calm), at: p.t.map(media), sure: p.t.map((_, i) => i !== 3) })!, gps = seen.view.laps.filter((l) => l.by !== 'film')
  holds(wanderLevel(calm) === 0 && gps.length === 2 && gps.every((l) => l.by === 'gps' && l.timeS === +calm.laps.find((k) => k.n === l.n)!.timeS.toFixed(2)), `good GPS: ${gps.map((l) => `${l.n} ${l.by}`)}`)
  // What is said of them holds, where the GPS drifts slowly and where it drifts fast: 19 times of 20 (SRV-42).
  for (const driftS of [20, 60]) {
    let all = 0, over = 0
    for (const legs of Object.values(TRACKS)) for (const [seed, laps] of [[4, 20], [5, 30]] as const) {
      const c = circuitOf(legs), drive = driveOf(c, seed, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, roadM: 0.25 }, laps), line = (n: number) => timeAt(drive, n * c.length + 170)
      const { session: s, analysis } = analyzeDetailed(recorded(drive, seed, { ...on, roamM: 4.5, driftS }), core, { key: 'k', name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
      s.steady = analysis.steady()
      const v = steadyLaps(s)!
      for (const l of v.view.laps) if (l.clean) { const n = Array.from({ length: laps + 2 }, (_, i) => i).reduce((a, b) => (Math.abs(line(b) - l.startT) < Math.abs(line(a) - l.startT) ? b : a)); all++; if (Math.abs(l.timeS - line(n + 1) + line(n)) > v.withinS) over++ }
    }
    holds(all > 100 && over <= 0.07 * all, `drift within ${driftS} s: ${over} of ${all} times are off by more than is said`)
  }
}
await main()
console.log(failed ? `steady: ${failed} of ${held} failed` : `steady: ${held} hold`)
process.exit(failed ? 1 : 0)
