// SRV-55: laps of one road are told as of one, however the receiver drifted, and another layout is told as another. Made-up laps, their road known: drift of 2
// to 16 m that comes and goes in 25 to 90 s, a chicane, a corner cut short, half a lap driven elsewhere, the other way round, another start line.
// `npm run check -- same`; `tsx src/social/road_check.ts all` prints what was asked before beside it, the shares of the length alone.
import { backwards, chicane, elsewhere, moved, sooner } from '../compare/layouts'
import { interp } from '../analysis/lag'
import { readFileSync } from 'node:fs'
import { analyzeDetailed, type RawExtras } from '../analysis'
import { driftedOf } from '../analysis/drifted'
import type { RawTelemetry } from '../contracts'
import { loadCore } from '../core'
import { type Circuit, TRACKS, circuitOf, dice, driveOf, recorded, seedOf, timeAt } from '../compare/truth'
import { DRIFT_AT } from './contracts'
import { type Shape, astray, layouts, roadUnsure, shapeOf } from './layouts'
import { apart, trackLike } from './sameTrack'

const all = process.argv[2] === 'all', bad: string[] = []
let held = 0
const ok = (what: string, is: boolean): void => { if (is) held++; else { bad.push(what); console.error(`FAIL ${what}`) } }

type Lap = Parameters<typeof shapeOf>[0]
/** A lap as a receiver has it that drifts by `driftM` at the most, begun `from` metres on; `told`: with its drift, as a recording that knows it hands it over. */
function lapOf(c: Circuit, seed: number, driftM: number, { from = 0, told = false } = {}): Lap {
  const r = dice(seed), n = 600, lapS = c.length / 14, waves = [0, 1].map(() => [0, 1, 2].map(() => [25 + 65 * r.u(), 2 * Math.PI * r.u(), r.n(1)] as const))
  const raw = waves.map((w) => Array.from({ length: n + 1 }, (_, i) => w.reduce((s, [p, h, g]) => s + g * Math.sin((2 * Math.PI * i * lapS) / n / p + h), 0))), mid = raw.map((v) => v.reduce((a, b) => a + b, 0) / v.length)
  const most = Math.max(...raw[0]!.map((_, i) => Math.hypot(raw[0]![i]! - mid[0]!, raw[1]![i]! - mid[1]!))), [ex, ny] = raw.map((v, k) => v.map((x) => ((x - mid[k]!) * driftM) / most)) as [number[], number[]], p = 6 * r.u(), q = 6 * r.u()
  const at = Array.from({ length: n + 1 }, (_, i) => { const s = (from + (i / n) * c.length) % c.length, k = Math.round(2 * s), o = Math.sin(s / 17 + p) + 0.7 * Math.sin(s / 41 + q); return [c.x[k]! - Math.sin(c.head[k]!) * o + ex[i]! + r.n(0.3), c.y[k]! + Math.cos(c.head[k]!) * o + ny[i]! + r.n(0.3)] as const })
  const d = new Float64Array(n + 1)
  for (let i = 1; i <= n; i++) d[i] = d[i - 1]! + Math.hypot(at[i]![0] - at[i - 1]![0], at[i]![1] - at[i - 1]![1])
  const even = (m: number) => Float64Array.from({ length: m }, (_, i) => (i / (m - 1)) * d[n]!), on = (v: number[], m = 201) => [...interp(even(m), d, Float64Array.from(v))]
  const drift = on(ex, DRIFT_AT).flatMap((x, i) => [Math.round(10 * x), Math.round(10 * on(ny, DRIFT_AT)[i]!)])
  return { lengthM: d[n]!, x: on(at.map((v) => v[0])), y: on(at.map((v) => v[1])), ...(told ? { drift } : {}) }
}
/** What was asked before SRV-55. */
const before = (a: Shape, b: Shape) => Math.abs(a.lengthM / b.lengthM - 1) < 0.03 && apart({ name: '', ...a }, { name: '', ...b }) < 10 + 0.003 * b.lengthM
const PLACES = { club: { straight: [380, 520, 660], corner: [715, 751, 50], half: [346, 822] }, fast: { straight: [480, 680, 820], corner: [774, 813, 45], half: [455, 902] }, tight: { straight: [325, 440, 510], corner: [362, 397, 60], half: [221, 507] } } as const
const circuits = Object.entries(TRACKS).map(([k, legs]) => { const c = moved(circuitOf(legs), (_, p) => p).circuit; return { c, ...PLACES[k as keyof typeof PLACES] } })

const SEEDS = all ? 30 : 8
for (const m of [0, 2, 4, 8, 12, 16]) for (const told of m ? [false, true] : [false]) {
  let of = 0, yes = 0, was = 0, said = 0, one = 0
  for (const { c } of circuits) for (let s = 0; s < SEEDS; s++) {
    const [a, b] = [lapOf(c, 7 * s + 1, m, { told }), lapOf(c, 7 * s + 4, m, { told })], [p, q] = [shapeOf(a), shapeOf(b)]
    of++; yes += Number(layouts(p, q) === 'same'); was += Number(before(shapeOf({ ...a, drift: undefined }), shapeOf({ ...b, drift: undefined }))); said += Number(astray(p, b) === null); one += Number(layouts(p, q, 'one') === 'same' && (layouts(p, q) === 'same' || roadUnsure(p, q)))
  }
  console.log(`same: ${of} pairs of one road, drift ${m} m${told ? ', known' : ''}: of one by the road ${yes}, by the length and equal shares ${was}`)
  ok(`${m} m of drift${told ? ', known' : ''}: one road is one, ${yes} of ${of}`, yes >= (told || m <= 4 ? 1 : m < 16 ? 0.95 : 0.85) * of)
  ok(`${m} m of drift: a lap said to be of a track is, ${said} of ${of}`, said >= (m < 16 ? 1 : 0.95) * of)
  ok(`${m} m of drift: one recording's laps are of one road, ${one} of ${of}`, one === of)
}
/** Of circuits that are two, how many may pass for one: 16 and 33 of 1770 did when this was set, 87 and 130 before (SRV-100). */
const MOST_ONE = 0.015, MOST_SAID = 0.025
/** Another layout: how many of so many are told, at the least, where nothing drifts, by 8 m of drift, and by 8 m that is known. */
const OTHERS: [string, (x: (typeof circuits)[number]) => Circuit[], [number, number, number], one?: boolean][] = [
  ['a chicane, 14 m to the side', ({ c, straight }) => straight.map((s) => chicane(c, s, 45, 14).circuit), [0.9, 0, 0.9]],
  ['a chicane, 20 m to the side', ({ c, straight }) => straight.map((s) => chicane(c, s, 60, 20).circuit), [1, 0.4, 1]],
  ['a corner 25 m sooner', ({ c, corner: [a, b, l] }) => [sooner(c, a, b, 25, l).circuit], [1, 0.6, 1]],
  ['most of the road shared, the rest driven elsewhere', ({ c, half: [a, b] }) => [0.7, 1.2, 2].map((k) => elsewhere(c, a, b, k).circuit), [1, 1, 1], true],
  ['the other way round', ({ c }) => [backwards(c).circuit], [1, 1, 1], true],
]
for (const [what, made, least, one] of OTHERS) for (const [k, [m, told]] of ([[0, false], [8, false], [8, true]] as const).entries()) {
  let of = 0, no = 0, was = 0, alone = 0
  for (const x of circuits) for (const o of made(x)) for (let s = 0; s < (all ? 8 : 2); s++) for (const back of [false, true]) {
    const l = [lapOf(x.c, 7 * s + 1, m, { told }), lapOf(o, 7 * s + 4, m, { told })], [a, b] = (back ? l.reverse() : l).map(shapeOf) as [Shape, Shape], how = layouts(a, b)
    of++; no += Number(how === (what === 'the other way round' ? 'turned' : 'other')); was += Number(!before(a, b)); alone += Number(layouts(a, b, 'one') !== 'same')
    if (what !== 'the other way round' && how === 'other' && trackLike({ name: 'x', ...a }, [{ name: 'x', ...b }])) ok(`${what}: another track, and like it`, false)
  }
  console.log(`same: ${what}, drift ${m} m${told ? ', known' : ''}: told ${no} of ${of}, before ${was}`)
  ok(`${what}, drift ${m} m${told ? ', known' : ''}: told ${no} of ${of}`, no >= least[k]! * of)
  if (one) ok(`${what}, drift ${m} m: within one recording too, ${alone} of ${of}`, alone === of)
}
// Circuits that have nothing to do with each other, all begun along a straight the same way (SRV-100): few may pass for one, and a pair that did is told.
{
  const r = dice(11), made: Shape[] = []
  while (made.length < 60) {
    const n = 5 + Math.floor(3 * r.u()), turns = Array.from({ length: n }, () => 45 + 90 * r.u()), f = 360 / turns.reduce((a, b) => a + b, 0)
    const c = circuitOf(turns.flatMap((t) => [[90 + 80 * r.u()], [-t * f, 12 + 15 * r.u()]] as const))
    if (c.length > 600 && c.length < 1300 && Math.max(...c.x.map(Math.abs), ...c.y.map(Math.abs)) < 500) made.push(shapeOf(lapOf(c, made.length, 0)))
  }
  let of = 0, one = 0, said = 0
  made.forEach((a, i) => made.slice(0, i).forEach((b) => { of++; one += Number(layouts(a, b) === 'same'); said += Number(layouts(a, b, 'said') === 'same') }))
  console.log(`same: ${of} pairs of circuits that are two: of one by the road ${one}, where it is said ${said}`)
  ok(`two circuits are two, but for ${one} and ${said} of ${of}`, one <= MOST_ONE * of && said <= MOST_SAID * of)
}
for (const m of [0, 8]) for (const { c } of circuits) ok(`another start line, drift ${m} m`, layouts(shapeOf(lapOf(c, 1, m)), shapeOf(lapOf(c, 4, m, { from: 60 }))) === 'line')
// The laps kept out of the bests as off the line: by a drift that is known, those of the others' road are told from one that was driven elsewhere for 80 m.
{
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  let off = 0, on = 0, left = 0, cut = 0, best = 0
  for (const [k, { c }] of circuits.entries()) for (const seed of [3, 4, 5]) {
    const drive = driveOf(c, 100 * k + seed, { pace: 1, brake: 1, lineM: 1, swingM: 1.5 }, 14), sky = { gps: 'GPS9', noise: 1.9, driftS: 20, lagS: 0.46, roamM: 5 } as const, from = timeAt(drive, 170 + 7.4 * c.length), to = timeAt(drive, 170 + 7.4 * c.length + 80)
    const through = (raw: RawTelemetry & RawExtras) => { const t0 = raw.t[0]!; for (let i = 0; i < raw.t.length; i++) { const u = (raw.t[i]! - t0 - from) / (to - from); if (u > 0 && u < 1) raw.lat[i]! += (45 * Math.sin(Math.PI * u)) / 111_320 } return raw }
    const { session: s, analysis } = analyzeDetailed(recorded(drive, seed, { ...sky, through }), core, { key: `${k} ${seed}`, name: '', bytes: 0 }, { gpsLagS: sky.lagS, deferG: true, tracks: [seedOf(c)] }), was = s.summary.fastestN
    s.steady = analysis.steady()
    const told = driftedOf(s), out = s.laps.filter((l) => l.valid && l.excludedBy === 'off-line'), at = out.find((l) => l.startT - s.t[0]! < from && l.endT - s.t[0]! > from)
    for (const l of out) if (l !== at) { off++; on += Number(told.includes(l.n)) } else { left++; cut += Number(!told.includes(l.n)) }
    best += Number(s.summary.fastestN === was && s.laps.every((l) => !told.includes(l.n) || !l.clean))
  }
  console.log(`same: laps off the line that GPS alone took there: told ${on} of ${off}; one driven elsewhere is not, ${cut} of ${left}`)
  ok('laps that drifted off the line are told as such', off >= 3 && on >= 0.8 * off)
  ok('and one that left it is not', left >= 4 && cut === left)
  ok('and the best and what counts stay', best === 9)
}
console.log(`same: ${held} hold`)
if (bad.length) { console.error(`${bad.length} failed`); process.exit(1) }
