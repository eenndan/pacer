// SRV-100: recordings as people really have them, each beside its truth: `npm run check -- asfilmed`. A camera switched on in the pits, a roof over a third of the lap, a clock that jumps, a chapter that is missing,
// a battery that ends, two sessions in one file, the other way round, an eight, two straights side by side, rain, an older camera (asFilmed.ts). At a track nobody saved, at one that is saved, and with another
// layout saved there as an older build did it, without a shape. Held: a lap that counts is one round and its time is right; the best lap is, too, where none counts; there are laps wherever there can be.
import { readFileSync } from 'node:fs'
import { placeAt, seedOf, timeAt } from '../compare/truth'
import { loadCore } from '../core'
import { endsOf, follows } from '../demux/seams'
import { joinedOf, joinedSays } from './joined'
import { BESIDE_ON_M, CIRCUITS, cases, plainOnes } from './asFilmed'
import { analyzeDetailed } from './index'
import { roofed, stops, unalike, unseen, weakly } from './unseen'

const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), print = process.argv[2] === 'all'
/** What a time may be off, s: a lap that counts, and the best of laps that all have a hole. Slowly driven, a metre that GPS is out at the line is so much longer a time. */
const COUNTS = 0.12, BEST = 0.3
let held = 0, failed = 0, worst = 0
const SAYS: [string, RegExp][] = [
  ['the last way gone on with for 4 s', /^GPS drops out at one place in (nearly )?every lap/], ['the last way gone on with', /not counted|less certain|^GPS drops/], ['a roof over', /^GPS drops out at one place in (nearly )?every lap, .*The lap times hold/],
  ['a bridge, and an older camera', /^This camera’s lap times may be up to 0\.15 s off GPS drops out at one place in every lap, as under a bridge or in a hall\. They go into no best times\./], ['an older camera', /^This camera’s lap times may be up to 0\.15 s off/],
  ['a wet track that dries', /not counted, though (they were|it was) much quicker than your others/], ['rain from lap 3 on', /not counted, though they were much quicker/],
  ['told on for over a lap', /not counted: GPS was lost in it for|^GPS missed the start line once/], ['told on for over two laps', /^No GPS for (a|2) minutes? in the middle: any laps driven there are missing\.( Lap 1 is not counted: GPS dropped out\.)?( GPS missed the start line twice, so 3 laps have no time of their own\.)?$/],
  ['rain from lap 6 on', /Laps 7 to 11 are not counted: they took about twice as long as your others/], ['two sessions', /^Lap \d is not counted: you stopped for 10 minutes\.$/], ['two minutes in the pits, no sky', /^No GPS in the first 2 minutes/],
]
const ok = (is: boolean, what: string): void => { if (is) held++; else { failed++; console.error(`asfilmed: ${what}`) } }
for (const [cn, c] of Object.entries(CIRCUITS)) for (const m of cases(c, 3)) {
  if (/names do not say so/.test(m.name)) {   // never read as one: the clock says that the second file is not the next one
    ok(follows(endsOf(m.raw as never, 0), endsOf(m.raw as never, 1), 1) === Infinity, `${cn}, ${m.name}: the two files are joined`)
    continue
  }
  const L = m.circuit.length, back = /other way/.test(m.name)
  for (const [where, tracks] of [['nobody saved it', []], ['saved', [seedOf(back ? c : m.circuit, /eleven/.test(m.name) ? BESIDE_ON_M : 0)]], ['another layout saved there', [seedOf(CIRCUITS[cn === 'club' ? 'fast' : 'club']!)]]] as const) {
    const says = `${cn}, ${m.name}, ${where}`, { session: s } = analyzeDetailed(m.raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true, tracks })
    const of = s.laps.filter((l) => l.valid).map((l) => { const a = m.at(l.startMediaT), b = m.at(l.endMediaT), p = placeAt(a.drive, a.t); return { l, off: l.timeS - (timeAt(a.drive, p + L) - a.t), rounds: a.drive === b.drive ? (placeAt(b.drive, b.t) - p) / L : NaN } })
    const best = of.find((x) => x.l.n === s.summary.fastestN), clean = of.filter((x) => x.l.clean), slow = (t: number): number => Math.max(1, 18 / (L / t))
    ok(!!best || /the last way gone on with$/.test(m.name), `${says}: no lap at all`)   // a receiver that makes up a third of each lap and calls it good: no time is better than a wrong one
    ok(!best || Math.abs(best.off) <= BEST * slow(best.l.timeS), `${says}: the best lap, ${best?.l.timeS.toFixed(2)} s, is ${best?.off.toFixed(2)} s off, of ${best?.rounds.toFixed(2)} rounds`)
    for (const x of clean) { worst = Math.max(worst, Math.abs(x.off)); ok(Math.abs(x.off) <= COUNTS * slow(x.l.timeS), `${says}: lap ${x.l.n}, ${x.l.timeS.toFixed(2)} s, counts and is ${x.off.toFixed(2)} s off, of ${x.rounds.toFixed(2)} rounds`) }
    // And what the first page says of it: of what is missing or in doubt a sentence, and of nothing else.
    const roof = roofed(s), clock = s.timing && !/GPS was/.test(weakly(s.timing, roof)) ? weakly(s.timing, roof) : '', line = [clock, ...unseen(s.raw, s.laps, true, roof), ...stops(s), ...unalike(s), joinedSays(joinedOf(s.laps), best?.l.timeS ?? 0, String)].filter(Boolean).join(' '), want = SAYS.find(([k]) => m.name.includes(k))?.[1]
    ok(want && !(/rain|dries/.test(m.name) && s.laps.every((l) => l.valid)) && best ? want.test(line) : !/bridge|as long as|another way|stopped|quicker|lost|camera/.test(line), `${says}: the page says "${line}"`)
    ok(!/stopped/.test(line) || /two sessions/.test(m.name), `${says}: nobody stopped, and the page says "${line}"`)
    if (print) console.log(`${says}: ${of.length} laps, ${clean.length} count; best ${best?.l.timeS.toFixed(2)} (${best?.off.toFixed(2)})`)
  }
}
for (const [cn, c] of Object.entries(CIRCUITS)) for (const m of plainOnes(c, 3)) {
  const { session: s } = analyzeDetailed(m.raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, deferG: true, tracks: [seedOf(c)] }), clean = s.laps.filter((l) => l.clean).length
  ok(s.track.name === 'Truth' && !s.track.unpassed, `${cn}, ${m.name}: the saved track was given up`)
  ok(clean >= m.count, `${cn}, ${m.name}: ${clean} laps count, not ${m.count}`)
  if (/a bridge/.test(m.name)) ok(/their times may be half a second off: do not count on them\.$/.test(roofed(s)), `${cn}, ${m.name}: the page says "${roofed(s)}"`)
  if (print) console.log(`${cn}, ${m.name}: ${s.laps.filter((l) => l.valid).length} laps, ${clean} count`)
}
console.log(`asfilmed: a lap that counts is ${worst.toFixed(2)} s off at the most`)
if (failed) { console.error(`asfilmed: ${failed} of ${held + failed} failed`); process.exit(1) }
console.log(`asfilmed: ${held} hold`)
