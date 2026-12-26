// SRV-40: "Same place" without the drift of GPS, on made-up laps whose place is known: nearer where GPS wanders, within one recording, between two and on the
// track's line, and as it was, to the bit, where it does not. The laps' times stay as measured, the gap ends at their difference, and what a lap says of its
// drift is held to its form. `npm run check -- drift`; `tsx src/compare/drift_check.ts all` prints the figures of docs/research/same-place.md.
import { readFileSync } from 'node:fs'
import { analyzeDetailed } from '../analysis'
import { wanderLevel } from '../analysis/wander'
import { loadCore } from '../core'
import { traceHolds } from '../social/checks'
import { DRIFT_AT, type LapTelemetry, type Track } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { atFraction } from '../social/maths'
import { driftless } from './align'
import { type Often, noOften, oftenSaid } from './oftenTruth'
import { lineThrough, quantile, rms } from './partTruth'
import { TRACKS, circuitOf, driveOf, placeAt, recorded, seedOf, timeAt } from './truth'
import { compareMany } from './work'

let held = 0
const bad: string[] = [], ok = (what: string, is: boolean): void => { if (is) held++; else { bad.push(what); console.error(`FAIL ${what}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), all = process.argv[2] === 'all'
const clean = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 } as const, on = (roamM: number, driftS: number) => ({ ...clean, roamM, driftS })
type On = typeof clean & { roamM?: number }
const LAPS = 40
const SKIES: [string, On][] = [['a steady GPS', clean], ['4 m in 30 s', on(4, 30) as unknown as On], ...(all ? [['2 m in 30 s', on(2, 30)], ['4 m in 60 s', on(4, 60)], ['4 m in 15 s', on(4, 15)]] as unknown as [string, On][] : [])]
const drive1 = (c: ReturnType<typeof circuitOf>, seed: number, laps: number, sky: On) => {
  const drive = driveOf(c, seed, { pace: 1 + 0.01 * (seed % 2), brake: 1, lineM: 1, swingM: 1.5 }, laps)
  return { drive, ...analyzeDetailed(recorded(drive, seed, sky), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: sky.lagS, deferG: true, tracks: [seedOf(c)] }) }
}
type Took = { was: LapTelemetry; is: LapTelemetry; startT: number; drive: ReturnType<typeof driveOf> }

for (const [name, sky] of SKIES) {
  const place: Record<string, [number[], number[]]> = {}, corner: Record<string, [number[], number[]]> = {}, over: number[] = []
  let told = 0, recs = 0
  for (const [k, legs] of Object.values(TRACKS).entries()) {
    const c = circuitOf(legs), taken = [3, 4].map((j) => {
      const { drive, session: s, analysis } = drive1(c, 100 * k + j, 14, sky), laps = s.laps.filter((l) => l.clean).slice(1, 7), was = laps.map((l) => telemetryOfLap(s, l)!)
      s.steady = analysis.steady()
      recs++
      if (wanderLevel(s) > 0) told++
      return laps.map((l, i): Took => ({ drive, startT: l.startT, was: was[i]!, is: telemetryOfLap(s, l)! }))
    }), third = drive1(c, 100 * k + 77, 5, sky).session, outline = lineThrough(telemetryOfLap(third, third.laps[1]!)!)
    const beside = (a: Took, b: Took, kind: string, outline: Track['outline'], one = false): void => {
      for (const n of [0, 1] as const) {
        const laps = n ? [a.is, b.is] : [a.was, b.was], A = compareMany({ laps, ref: 0, outline, ...(one ? { one } : {}) }), other = A.laps[1]!
        const pa = (f: number) => placeAt(a.drive, a.startT + atFraction(A.laps[0]!.lap.t, f)), pb = (f: number) => placeAt(b.drive, b.startT + atFraction(other.lap.t, f)), off = Math.round((pa(0.5) - pb(0.5)) / c.length) * c.length
        for (let f = 0.08; f < 0.95; f += 0.07) (place[kind] ??= [[], []])[n].push(Math.abs(pb(f) + off - pa(f)))
        for (const p of A.parts) if (p.corner !== undefined) {
          const x = pa(p.from), y = pa(p.to), truth = 1000 * (timeAt(b.drive, y - off) - timeAt(b.drive, x - off) - timeAt(a.drive, y) + timeAt(a.drive, x)), err = p.ms[1]! - p.ms[0]! - truth
          ;(corner[kind] ??= [[], []])[n].push(err)
          if (n && one) over.push(Math.abs(err) / Math.max(...p.level))
        }
        const sum = A.parts.reduce((v, p) => v + p.ms[1]! - p.ms[0]!, 0), end = 1000 * (laps[1]!.t.at(-1)! - laps[0]!.t.at(-1)!)
        if (Math.abs(sum - end) > 1e-3 || Math.abs(1000 * (other.lap.t.at(-1)! - A.laps[0]!.lap.t.at(-1)!) - end) > 1e-3) ok(`${name}, ${kind}: the gap ends at the difference of the two times`, false)
        if (n && !!other.driftless && !b.is.drift) ok(`${name}: said to be without a drift nobody knows`, false)
      }
    }
    for (let i = 0; i < 4; i++) {
      const [a, b] = [taken[0]![i], taken[0]![i + 1]], d = taken[1]![i]
      if (a && b) beside(a, b, 'one recording', [], true)
      if (a && d) { beside(a, d, 'two recordings', []); beside(a, d, 'on the track’s line', outline) }
    }
    const l = taken[0]![0]!
    ok(`${name}: only the drift is new`, JSON.stringify({ ...l.is, drift: undefined, openMs: 0 }) === JSON.stringify({ ...l.was, openMs: 0 }))
  }
  if (sky === clean) ok('a steady GPS says no drift and is compared as it was', told === 0 && Object.values(place).every(([x, y]) => x.every((v, i) => v === y[i])))
  else for (const [kind, [x, y]] of Object.entries(place)) {
    ok(`${name}, ${kind}: nearer the same place`, quantile(y, 0.5) < 0.75 * quantile(x, 0.5) && quantile(y, 0.9) < 0.8 * quantile(x, 0.9))
    ok(`${name}, ${kind}: truer corners`, rms(corner[kind]![1]) < 0.85 * rms(corner[kind]![0]))
  }
  if (sky !== clean) ok(`${name}: told of every recording`, told === recs)
  // The limit is 2σ: one in twenty may be past it.
  if (sky !== clean) ok(`${name}: corners of one recording are within what is said to be known`, over.filter((v) => v > 1).length <= 0.07 * over.length)
  const m = (v: number[]) => `${quantile(v, 0.5).toFixed(2)} / ${quantile(v, 0.9).toFixed(2)} m`
  for (const kind of Object.keys(place)) console.log(`drift: ${name}, ${kind}: ${m(place[kind]![0])} -> ${m(place[kind]![1])}; a corner, 2σ: ${(2 * rms(corner[kind]![0])).toFixed(0)} -> ${(2 * rms(corner[kind]![1])).toFixed(0)} ms${kind === 'one recording' ? `; past its limit ${((100 * over.filter((v) => v > 1).length) / over.length).toFixed(1)}%` : ''}`)
}

// SRV-59: two short recordings say nothing of a drift, and show it between them: the limits are those of such a GPS. By a steady one they stay.
for (const [name, sky] of SKIES) {
  let seen = 0, pairs = 0, past = 0, corners = 0
  for (const [k, legs] of Object.values(TRACKS).entries()) {
    const c = circuitOf(legs), [x, y] = [5, 6].map((j) => { const { drive, session: s } = drive1(c, 100 * k + j, 7, sky); return s.laps.filter((l) => l.clean).slice(0, 4).map((l) => ({ drive, startT: l.startT, lap: { ...telemetryOfLap(s, l)!, openMs: 0 } as LapTelemetry })) }) as [{ drive: ReturnType<typeof driveOf>; startT: number; lap: LapTelemetry }[], { drive: ReturnType<typeof driveOf>; startT: number; lap: LapTelemetry }[]]
    for (const a of x) for (const b of y) {
      const A = compareMany({ laps: [a.lap, b.lap], ref: 0, outline: [] }), pa = (f: number) => placeAt(a.drive, a.startT + atFraction(A.laps[0]!.lap.t, f)), pb = (f: number) => placeAt(b.drive, b.startT + atFraction(A.laps[1]!.lap.t, f)), off = Math.round((pa(0.5) - pb(0.5)) / c.length) * c.length
      pairs++
      if (A.laps[1]!.roamM) seen++
      for (const p of A.parts) if (p.corner !== undefined) { const u = pa(p.from), v = pa(p.to), truth = 1000 * (timeAt(b.drive, v - off) - timeAt(b.drive, u - off) - timeAt(a.drive, v) + timeAt(a.drive, u)); corners++; if (Math.abs(p.ms[1]! - p.ms[0]! - truth) > Math.max(...p.level)) past++ }
    }
  }
  console.log(`drift: ${name}, seven laps each: ${seen} of ${pairs} pairs show it; ${((100 * past) / corners).toFixed(1)}% of ${corners} corners are off by more than their limit`)
  ok(`${name}: two short recordings show ${sky === clean ? 'none' : 'it'}`, sky === clean ? seen <= 0.05 * pairs : seen > 0.7 * pairs)
  ok(`${name}: few of their corners are off by more than is said`, past < 0.09 * corners)
}

// SRV-59: two lines some metres apart, just before a corner, and no drift at all: the corner is told as it was driven, not with the time between the two lines in it.
for (const [k, legs] of Object.values(TRACKS).entries()) {
  const c = circuitOf(legs), [a, b] = [1, 2].map((j) => driveOf(c, 900 + 10 * k + j, { pace: j === 1 ? 1 : 0.985, brake: 1, lineM: 0.5 }, 3)) as [ReturnType<typeof driveOf>, ReturnType<typeof driveOf>]
  const lapOf = (d: typeof a, from: number): LapTelemetry => {
    const t0 = timeAt(d, from), end = timeAt(d, from + c.length) - t0, n = 401, t = Array.from({ length: n }, (_, i) => (i / (n - 1)) * end), s = t.map((v) => placeAt(d, t0 + v)), i = s.map((v) => Math.round((v % c.length) / (c.length / (c.x.length - 1)))), speed = t.map((v) => (placeAt(d, t0 + v + 0.05) - placeAt(d, t0 + v - 0.05)) / 0.1)
    return { lengthM: c.length, t, speed, x: i.map((v) => c.x[v]!), y: i.map((v) => c.y[v]!), minSpeed: Math.min(...speed), maxSpeed: Math.max(...speed) }
  }
  // The line just before the first corner: found by where that begins from a line far from it.
  const far = compareMany({ laps: [lapOf(a, c.length + 100), lapOf(b, c.length + 100)], ref: 0, outline: [] }), at = c.length + 100 + far.corners[0]!.enter * c.length, own = lapOf(a, at)
  for (const aside of [-20, -9, 9]) {
    const { parts } = compareMany({ laps: [own, lapOf(b, at + aside)], ref: 0, outline: [] }), p = parts.find((x) => x.corner !== undefined)!, x = at + p.from * c.length, y = at + p.to * c.length
    const truth = 1000 * (timeAt(b, y) - timeAt(b, x) - timeAt(a, y) + timeAt(a, x)), told = p.ms[1]! - p.ms[0]!
    ok(`track ${k}, a line ${aside} m aside: the first corner is off by ${(told - truth).toFixed(0)} ms`, p.from * c.length < 25 && Math.abs(told - truth) < 60)
    ok(`track ${k}, a line ${aside} m aside: the road between the two lines is nobody's loss`, [parts[0]!, parts.at(-1)!].every((x) => Math.abs(x.ms[1]! - x.ms[0]!) < Math.max(...x.level)))
  }
}

// SRV-78: beside two level laps of such a recording, a lap that was quicker in a corner. The last two skies are as far off in a corner as the one real recording was found to be (half of the
// pairs within 0.1 s, nine of ten within 0.3 s): 5 m in 5 s, or 8 m in 15 s, with speeds that come late and fall short.
const poor = { lateS: 0.45, wanderS: 0.1, dip: 0.6 }, HARD: [string, On][] = [...[[4, 30], ...(all ? [[2, 30], [3, 30], [5, 30], [4, 60], [5, 15]] : [])].map(([m, s]): [string, On] => [`${m} m in ${s} s`, on(m!, s!) as unknown as On]), ...[[5, 5], ...(all ? [[4, 8], [8, 15]] : [])].map(([m, s]): [string, On] => [`${m} m in ${s} s, poor speeds`, { ...on(m!, s!), ...poor } as unknown as On])]
for (const [name, sky] of HARD) {
  const by: { how: { equal?: boolean; habit?: number }; o: Often }[] = [{ equal: true }, ...(all ? [{}, { habit: 200 }, { habit: 400 }] : []), { habit: 300 }].map((how) => ({ how, o: noOften() }))
  for (const [k, legs] of Object.values(TRACKS).entries()) for (let j = 0; j < (all ? 6 : 1); j++) {
    const { drive, session: s, analysis } = drive1(circuitOf(legs), 1000 * k + 31 + j, LAPS, sky)
    s.steady = analysis.steady()
    if (wanderLevel(s) > 0) for (const { how, o } of by) oftenSaid(o, s, drive, 1000 * k + j, how)
  }
  const pc = (n: number, of: number) => `${((100 * n) / Math.max(1, of)).toFixed(1)}%`
  for (const { how, o } of by) for (const w of ['alone', 'films'] as const) {
    const x = o[w]
    console.log(`drift: ${name}, ${JSON.stringify(how)}, ${w === 'alone' ? 'by GPS alone' : 'with films'}: a lap is named beside ${x.said} of ${o.pairs} level pairs, ${x.wrong} not quicker there, ${x.half} by less than half${how.habit ? `; found beside ${pc(x.found, o.lost)} of the ${o.lost} that lose it` : ''}`)
    if (how.equal) ok(`${name}, ${w}: ${x.said} of ${o.pairs} pairs of laps driven alike have a lap named`, o.pairs > 100 && x.said < 0.005 * o.pairs)
    else ok(`${name}, ${w}, ${how.habit ?? 0} ms: ${x.wrong} of ${x.said} laps named were not quicker, ${x.half} by less than half`, x.wrong <= Math.max(1, 0.02 * x.said) && x.half <= Math.max(3, 0.1 * x.said))
    if (how.habit === 300 && sky === HARD[0]![1]) ok(`${name}, ${w}: 0.3 s is found beside ${x.found} of ${o.lost}`, x.found > 0.25 * o.lost)
  }
}

// What a lap may say of it.
const N = 201, at = (f: (q: number) => number): number[] => Array.from({ length: N }, (_, i) => f(i / (N - 1))), pairs = (east: number, north: number): number[] => Array.from({ length: 2 * DRIFT_AT }, (_, i) => (i % 2 ? north : east))
const line = (drift?: unknown) => ({ lengthM: 200 * Math.PI, t: at((q) => 50 * q), speed: at(() => 12.5), x: at((q) => 100 * Math.cos(2 * Math.PI * q)), y: at((q) => 100 * Math.sin(2 * Math.PI * q)), minSpeed: 12.5, maxSpeed: 12.5, ...(drift === undefined ? {} : { drift }) }) as unknown as LapTelemetry
ok('a drift is held', traceHolds(line(pairs(30, -40)), 50))
for (const v of [[], pairs(30, 0).slice(2), [...pairs(0, 0), 0, 0], pairs(0.5, 0), pairs(1001, 0), pairs(NaN, 0), null, 'x', {}]) ok(`${JSON.stringify(v).slice(0, 30)} is refused`, !traceHolds(line(v), 50))
{ const l = line(), less = driftless(line(pairs(30, -40))); ok('and taken out: 3 m east, 4 m south', less.drift === undefined && less.x.every((x, i) => Math.abs(x + 3 - l.x[i]!) < 1e-9) && less.y.every((y, i) => Math.abs(y - 4 - l.y[i]!) < 1e-9) && driftless(l) === l) }
console.log(`drift: ${held} hold`)
if (bad.length) { console.error(`${bad.length} failed`); process.exit(1) }
