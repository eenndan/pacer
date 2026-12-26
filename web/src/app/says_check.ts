// SRV-30: what the analysis says of a recording beyond the desktop's words: `npm run check -- says`. Made-up laps only: an oval (fixtures/session.ts), of which
// two laps are cut as one, as a real recording's were where its GPS passed beside the start line.
import { joinedNote, joinedOf, joinedSays, plainOut, plainOuts } from '../analysis/joined'
import type { Lap } from '../contracts'
import { makeFixtureSession } from '../fixtures/session'
import { asGood, goodMoment, goodSays, rough } from './asGood'
import { lapTime } from './format'
import { plainWhy } from './plain'

let failed = 0, held = 0
const is = (got: unknown, want: unknown, what: string) => { held++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.error(`says: ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) } }

const s = makeFixtureSession(), lap = (n: number) => s.laps.find((l) => l.n === n)!, count = s.laps.filter((l) => l.valid)
is(joinedOf(s.laps), [], 'whole laps, a slow out-lap and an in-lap are not two in one')
const [a, b] = count.slice(-2) as [Lap, Lap], both: Lap = { ...a, timeS: a.timeS + b.timeS, distanceM: a.distanceM + b.distanceM, endT: b.endT, valid: false, clean: false }
const laps = [...s.laps.filter((l) => l !== a && l !== b), both], best = Math.min(...laps.filter((l) => l.valid).map((l) => l.timeS)), of = joinedOf(laps), it = { laps }
is(of, [{ n: a.n, laps: 2, timeS: both.timeS }], 'two laps cut as one are found')
is(joinedOf([...laps.slice(0, -1), { ...both, distanceM: a.distanceM }]), [], 'as long in time but one lap in length: a stop')
is(joinedOf(laps.map((l) => (l.valid && l.n > 3 ? { ...l, valid: false } : l))), [], 'fewer than three laps that count tell nothing')
is(joinedNote(of), 'One of them is two laps in one: GPS missed the start line.', 'the line under the table')
is(joinedNote([...of, { ...of[0]!, n: 99 }]), '2 of them are two laps in one: GPS missed the start line.', 'of two')
is(joinedSays(of, best, lapTime), 'GPS missed the start line once, so 2 laps have no time of their own.', 'slower ones claim nothing')
is(joinedSays([{ n: 9, laps: 2, timeS: 90.225 }, { n: 12, laps: 3, timeS: 150 }], 45.2, lapTime),
  'GPS missed the start line 3 times, so 5 laps have no time of their own. One of the two in lap 9 took 0:45.113 or less, as quick as your best.', 'what their mean proves, rounded up')
is(plainOut(it, a.n, 'off the session median'), 'two laps in one: GPS missed the start line', 'why it is out')
const short: Lap = { ...both, n: 50, timeS: lap(3).timeS, distanceM: 600 }, long: Lap = { ...both, n: 51, timeS: 3.4 * lap(3).timeS, distanceM: lap(3).distanceM }, more = { laps: [...laps, short, long] }
is(plainOut(more, 50, 'off the session median').replace(/\d+ m$/, '# m'), 'shorter than your other laps: 600 m, they are about # m', 'a lap much shorter')
is(plainOut(more, 51, 'off the session median'), 'much slower than your other laps', 'one much slower')
is(plainOut(more, 51, 'ends 16 m from its start, heading the other way'), 'part of a lap: it crossed the start line the other way', 'one across the line backwards')
is(plainOut(more, 51, 'a reason of tomorrow'), 'a reason of tomorrow', 'a reason not known stays')
is(plainOuts(it, "2 don't end where they started, 3 off the session median, 1 with a stop"), "2 don't end where they started, 1 of several laps in one, where GPS missed the start line, 2 much longer or shorter than the rest, 1 with a stop", 'the summary')
is(plainOuts(s, 'laps 7, 8 and 9 left the line the other laps drive — flagged'), 'on laps 7, 8 and 9 you, or GPS, left the line the other laps drive — flagged', 'off the line')

// the laps as good as the best: by their times, for a clock that is steady
const top = lap(s.summary.fastestN!), near = count.find((l) => l !== top && l.clean)!, sure = { ...s.track, provisional: false }, shut = { ...s, track: sure, laps: s.laps.map((l) => (l === near ? { ...l, timeS: top.timeS + 0.05 } : l)) }
const good = asGood(shut)!
is([good.laps, good.levelS, rough(good)], [[near.n], 0.07, false], 'one lap 0.05 s behind on a steady clock')
is(goodSays(good), `Lap ${near.n} may be as good: GPS cannot tell laps under 0.07 s apart here.`, 'said')
is(goodSays(asGood({ ...s, track: sure, laps: [...s.laps] })!), '', 'none as good: nothing said')
is(asGood({ ...shut, laps: [...shut.laps], track: { ...s.track, provisional: true } }), null, 'over a guessed line nothing')
is(goodSays({ laps: [1, 2, 3, 4, 5], levelS: 0.25 }), '5 more laps may be as good: GPS cannot tell laps under 0.25 s apart here.', 'many')
const row = 'Lap 5 · 0:47.000 · Laps 3, 4 are level (0.031–0.042 s, under the 0.07 s timing precision)'
is(goodMoment(row, good), row, "a steady clock keeps the desktop's row")
is(goodMoment(row, { laps: [2, 3, 4], levelS: 0.17 }), 'Lap 5 · 0:47.000 · Laps 2, 3 and 4 are level (under 0.17 s, which GPS cannot tell apart here)', 'a poor one says its own limit')

is(goodSays({ laps: [3], levelS: 0.6 }), 'Lap 3 may be as good: GPS cannot tell laps under 0.6 s apart here.', 'one decimal of a rough limit')

for (const [was, now] of [
  ['Start with C6 or C2: +0.38 s and +0.36 s sit closer together than your own lap-to-lap spread, so either is the same call.', 'C6 and C2 cost you about the same: start with either.'],
  ['Start with C1, C2 or C3: at +0.45 s each they sit closer together than your own lap-to-lap spread, so this cannot rank them.', 'C1, C2 and C3 cost you about the same: start with any of them.'],
  ['no one habit explains it: your passes here are level with each other (middle half spans 0.06 s, under 0.07 s)', 'you lose it a little everywhere: no one thing in this corner stands out'],
  ['Not ranked: only your best lap has been this quick here, and your typical pass is within 0.07 s of your next-quickest, so there is no repeatable target to aim at.', 'You were this quick here only once, on your best lap. Your other laps are all about as quick as each other.'],
  ['Start with C2: +0.30 s, and you have matched it on 5 of 20 laps.', 'Start with C2: it costs you 0.30 s a lap. You were quick enough there on 5 of 20 laps.'],
  ['brake later / shorter (~0.52 s longer on the brakes) — most of it on the apex', 'brake later, or for less long: you are on the brakes ~0.52 s longer than on your best lap — most of it on the apex'],
  ["Slow exit costing the most: C5. Your usual exit is 0.4 km/h under your best lap's, and the C5 → C6 straight after it takes 0.06 s longer than its best. More.", "No slow exit stands out. The one that costs most is C5, and it is 0.4 km/h under your best lap's: less than GPS can tell. More."],
  ["Slow exit costing the most: C5. Your usual exit is 1.8 km/h under your best lap's, and the C5 → C6 straight after it takes 0.08 s longer than its best.", "Slow exit costing the most: C5. Your usual exit is 1.8 km/h under your best lap's, and the C5 → C6 straight after it takes 0.08 s longer than its best."],
] as const) is(plainWhy(was), now, 'in plain words')
console.log(failed ? `says: ${failed} of ${held} failed` : `says: ${held} hold`)
process.exit(failed ? 1 : 0)
