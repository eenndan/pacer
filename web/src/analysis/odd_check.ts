// SRV-103: recordings that are not of a kart on a dry day, each beside its truth: `npm run check -- odd` (`-- all` of this file prints each). Rain, all day and from lap 7 on, a track that dries, the other way round, both
// ways and two roads in one file, a car at 200 km/h, a grid with a formation lap, a red flag, a bridge, trees, a camera switched on in the paddock, a clock that is a year on (odd.ts), on three kart circuits and
// one of 4 km. In each the driver loses in one corner known beforehand. Held: laps, their times and the best one; what the page says of the day; and above all that it names no corner that is not the one.
import { readFileSync } from 'node:fs'
import { circuitOf, driveOf, recorded, TRACKS } from '../compare/truth'
import { loadCore } from '../core'
import { alike, steps } from './alike'
import { analyzeDetailed } from './index'
import { odd } from './odd'
import { look, told } from './oddProbe'
import { lapsOf } from './unseen'

const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), print = process.argv[2] === 'all'
/** What a time may be off, s; of a slow lap more, as in as_filmed_check.ts. */
const COUNTS = 0.12, RIGHT = 133
let held = 0, failed = 0
const ok = (is: boolean, what: string): void => { if (is) held++; else { failed++; console.error(`odd: ${what}`) } }
const same = (got: unknown, want: unknown, what: string): void => ok(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`)

/** What the first page has to say of it, and nothing of the kind of any other. */
const SAYS: [RegExp, RegExp][] = [
  [/rain from lap 7/, /From lap 8 on you were about [\d.]+ s slower a lap, as when it rains\. Corners and advice are from laps \d to 7 alone\./],
  [/that dries/, /(Your laps got quicker and quicker, [\d.]+ s in all, as when a wet track dries|From lap \d on you were about [\d.]+ s quicker a lap, as when .*a wet track dries)\. Corners and advice are from laps \d+ to 14 alone\./],
  [/both ways/, /Laps 10 to 1[56] are not counted: you drove the other way round in them, and that is another track\./],
  [/another road for/, /From lap 10 on you took another road at one place(, and were about [\d.]+ s slower)?\. Corners and advice are from laps \d to 8 alone\./],
  [/a shower/, /In laps (7|8) to 1[34] you were about [\d.]+ s slower a lap, as in a shower\. Corners and advice are from laps \d to [67] and 1[45] to 19 alone\./],
  [/three roads/, /From lap 10 on you took another road at one place.*From lap 1[789] on you took another road at one place/], [/and then rain/, /From lap 10 on you took another road at one place.*From lap 1[56] on you were about [\d.]+ s slower a lap, as when it rains/],
  [/a year on/, /The clock in this recording says \d+ January 2028: by the clock of this device that is still to come\. It is kept under the day of its file\./],
  [/bridge/, /GPS drops out at one place in every lap/], [/formation|red flag/, /is not counted: you stopped for (35 seconds|10 minutes)\./],
]
const DAY = /Corners and advice are from|other way round/, n = { right: 0, wrong: 0, silent: 0, calm: 0 }, bad: string[] = []
for (const name of [...Object.keys(TRACKS), 'long']) for (const seed of [3, 4]) for (const o of odd(name, seed)) {
  const f = look(core, o), counts = f.laps.filter((l) => l.counts), best = f.laps.find((l) => l.best), says = `${o.name}, ${seed}`, t = told(f), { length } = o.parts[0]!.drive.circuit, roads = new Set(f.laps.map((l) => o.parts[l.part]!.drive.circuit)).size
  n[t]++
  if (t === 'wrong') bad.push(`${says}: corner ${f.lead!.n}, ${f.lead!.lostS.toFixed(2)} s, in truth ${f.lead!.trueS.toFixed(2)}`)
  // One that begins with the film is a few metres short, and does not count.
  for (const l of f.laps) if (l.counts || l.best) ok(Math.abs(l.off) <= COUNTS * Math.max(1, (18 * l.timeS) / length) && Math.abs(l.rounds - 1) < 0.02, `${says}: lap ${l.n}, ${l.timeS.toFixed(2)} s, is ${l.off.toFixed(2)} s off, of ${l.rounds.toFixed(3)} rounds`)
  ok(!!best && (/bridge/.test(o.name) || best.counts), `${says}: no best lap`)
  // Of a recording with both ways round those of one way; a lap with a stop is none, nor the one before the grid, nor one that begins with the film.
  const back = f.s.laps.filter((l) => l.back).length
  ok(f.laps.length + back >= f.driven - 2, `${says}: ${f.laps.length} laps of ${f.driven}`)
  // A chicane that is seven metres aside is seen in two of three: what it costs is said there all the same.
  ok(roads === 1 || !!f.s.days || /two layouts/.test(o.name), `${says}: laps of two circuits are held against each other`)
  if (!/two layouts/.test(o.name)) for (const [of, want] of SAYS) if (of.test(o.name)) ok(want.test(f.line), `${says}: the page says "${f.line}"`)
  ok(DAY.test(f.line) === /rain from|shower|dries|both|road|layouts/.test(o.name) || /two layouts/.test(o.name), `${says}: of its day the page says "${f.line}"`)
  ok(!/slower towards the end/.test(f.line) || !/rain|shower|dries|both|road/.test(o.name), `${says}: the driver is said to tire`)
  if (/bridge/.test(o.name)) ok(t === 'right' ? true : /What you lose (in corners? [\d, and]+, )?where GPS drops out,? is not known\./.test(f.none), `${says}: nothing is said of what was not seen: "${f.none}"`)
  if (/a year on/.test(o.name)) same([f.s.stats?.report?.wall, !!f.s.wrongClock], [0, true], says)
  else ok(!f.s.wrongClock && !!f.s.stats?.report?.wall, `${says}: its clock is right`)
  if (print) console.log(`${says}: ${f.laps.length} laps, ${counts.length} count; ${t}; ${f.lead ? `corner ${f.lead.n}, ${f.lead.lostS.toFixed(2)} s, in truth ${f.lead.trueS.toFixed(2)}` : f.none}\n    ${f.line}`)
}
// As counted on the day it was written. Of four times as many drives by hand 13 of 576 were wrong, and 97 before.
ok(n.wrong <= 1, `${n.wrong} name a corner that is not the one:\n  ${bad.join('\n  ')}`)
ok(n.right >= RIGHT, `only ${n.right} name the right one`)

// Where nothing changes nothing is said: receivers that wander, drivers who are uneven, who tire, who had traffic for two laps.
for (const [name, legs] of Object.entries(TRACKS)) for (const [what, as, on] of [['roams 4 m', {}, { roamM: 4, driftS: 30 }], ['roams 8 m', {}, { roamM: 8, driftS: 30 }], ['poor GPS', {}, { noise: 4 }], ['an older camera', {}, { gps: 'GPS5' }], ['uneven', { wobble: 5, roadM: 1 }, {}],
  ['tires', { laps: Array.from({ length: 20 }, (_, k) => 1 - 0.0012 * k) }, {}], ['two laps of traffic', { laps: Array.from({ length: 20 }, (_, k) => (k === 5 || k === 6 ? 0.9 : 1)) }, {}]] as const) {
  const { session: s, analysis } = analyzeDetailed(recorded(driveOf(circuitOf(legs), 6, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, ...as }, 16), 6, Object.assign({ gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }, on) as never), core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true })
  analysis.late?.()
  same([s.days, s.holed, s.laps.filter((l) => l.back).length], [undefined, undefined, 0], `${name}, ${what}`)
}
// The second visit of somebody whose computer is behind, by four days and by a month, has its day all the same, and so its place beside the last time (online walk nextdrive); a year does not, nor does a receiver that lost its weeks.
for (const [days, day] of [[4, true], [30, true], [366, false], [-1024 * 7, false], [-300, true]] as const) {
  const raw = recorded(driveOf(circuitOf(TRACKS.club), 6, { pace: 1, brake: 1, lineM: 1 }, 4), 6, { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46, through: (r) => ({ ...r, gpsMs: r.gpsMs!.map((v) => v + days * 864e5) }) }), { session: s, analysis } = analyzeDetailed(raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true, now: 1.8e12 })
  same([!!{ ...s, ...analysis.late?.() }.stats?.report?.wall, !s.wrongClock], [day, day], `a clock ${days} days ahead`)
}
// By hand.
same([[3, 7, 11], [2, 3, 5, 6, 7, 8], [8, 9], [4], [1, 3, 5, 7, 9, 11]].map(lapsOf), ['laps 3, 7 and 11', 'laps 2, 3 and 5 to 8', 'laps 8 and 9', 'lap 4', '6 laps'], 'laps by their numbers')
same(steps([50, 50.2, 49.9, 57, 57.3, 57.1, 56.8, 50.1, 50, 50.2]), [3, 7], 'a shower has two ends')
same(steps([50, 50.2, 49.9, 50.1, 57, 57.3, 57.1, 56.8]), [4], 'rain from the fifth on')
same([steps([50, 50.2, 49.9, 57, 57.3]), steps([50, 50.2, 57, 49.9, 57.3, 50, 50.1, 50.2]), steps([51.5, 51.2, 51, 50, 50.2, 49.9, 50.1, 50])], [[], [], []], 'two laps; now and then; a kart that warms up')
same(alike([0, 1, 2, 3, 4, 5], () => ({ x: new Float64Array(0), y: new Float64Array(0), d: new Float64Array(0) }), (i) => 50 + 0.1 * (i % 2)).kinds, [[0, 1, 2, 3, 4, 5]], 'nothing but times')
console.log(`odd: a corner is named: ${n.right} right, ${n.wrong} wrong; none: ${n.calm} rightly, ${n.silent} with one to be named`)
if (failed) { console.error(`odd: ${failed} of ${held + failed} failed`); process.exit(1) }
console.log(`odd: ${held} hold`)
