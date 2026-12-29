// SRV-30: what the analysis says of a recording beyond the desktop's words: `npm run check -- says`. Made-up laps only: an oval (fixtures/session.ts), of which
// two laps are cut as one, as a real recording's were where its GPS passed beside the start line.
import { joinedNote, joinedOf, joinedSays, plainOut, plainOuts } from '../analysis/joined'
import { roofed, stops as stood, unalike, unseen, weakly } from '../analysis/unseen'
import type { Lap, RawTelemetry } from '../contracts'
import { makeFixtureSession } from '../fixtures/session'
import { asGood, goodMoment, goodSays, rough } from './asGood'
import { lapTime } from './format'
import { plainSlow, plainWhy } from './plain'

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

// SRV-100: what gave no laps is said, and nothing of a whole recording
const sky = (fix: (t: number) => number, more: Partial<RawTelemetry> = {}): RawTelemetry => { const mediaT = Float64Array.from({ length: 3600 }, (_, i) => i); return { mediaT, fix: Uint8Array.from(mediaT, fix), speed: new Float64Array(3600).fill(15), chapterMediaStartS: Float64Array.of(0, 1800), chapterDurationS: Float64Array.of(1800, 1800), ...more } as RawTelemetry }
is(unseen(sky((t) => (t < 40 ? 0 : 3)), []), [], 'forty seconds to find the sky')
is(unseen(sky((t) => (t < 2520 ? 3 : 0)), []), ['No GPS in the last 18 minutes: any laps driven there are missing.'], 'the end without a sky')
is(unseen(sky(() => 3, { mediaT: Float64Array.from({ length: 3600 }, (_, i) => i / 2) }), []), ['No GPS in the last 30 minutes: any laps driven there are missing.'], 'nor a row of it')
is(unseen(sky((t) => (t < 180 || (t > 1000 && t < 1070) ? 0 : 3)), []), ['No GPS in the first 3 minutes: any laps driven there are missing.', 'No GPS for a minute in the middle: any laps driven there are missing.'], 'the start and the middle')
is(unseen(sky((t) => (t < 180 ? 0 : 3)), [], false), [], 'a sky found late is said once, not over the laps')
is(unseen(sky((t) => (t < 2520 ? 3 : 0), { cutChapters: ['GX029001.MP4'] }), []), ['GX029001.MP4 was not copied whole, so laps are missing. Copy it from the card again.'], 'a copy that stopped, once')
is(unseen(sky(() => 3, { logger: { format: 'VBO', hz: 10 } }), []), [], "another logger's file")
const drive = (stops: [number, number][], valid = false) => { const t = Float64Array.from({ length: 6000 }, (_, i) => i / 10); return { t, speed: t.map((x) => (stops.some(([a, b]) => x >= a && x < b) ? 0.4 : 15)), laps: [0, 1, 2].map((k) => ({ n: k + 1, valid: valid || !stops.some(([a]) => Math.floor(a / 200) === k), startIdx: k * 2000, endIdx: k * 2000 + 1999 })) } as unknown as Parameters<typeof stood>[0] }
is([stood(drive([])), stood(drive([[250, 380]])), stood(drive([[250, 310]])), stood(drive([[250, 258]])), stood(drive([[250, 380]], true)), stood(drive([[20, 80], [450, 500]]))],
  [[], ['Lap 2 is not counted: you stopped for 2 minutes.'], ['Lap 2 is not counted: you stopped for 60 seconds.'], ['Lap 2 is not counted: you all but stopped for 8 seconds.'], [], ['Laps 1 and 3 are not counted: you stopped, or nearly, in them.']], 'a stop in the pits, a spin, a lap that counts')
{ // Laps that are out for being unlike the others, and a roof over each (the whole of it: asfilmed)
  const t = Float64Array.from({ length: 4000 }, (_, i) => i / 10), laps = (of: [n: number, s: number, m: number, valid: boolean][]) => ({ t, speed: new Float64Array(4000).fill(15), laps: of.map(([n, timeS, distanceM, valid]) => ({ n, timeS, distanceM, valid, clean: valid, startIdx: 10 * n, endIdx: 10 * n + 9 })) as unknown as Lap[] }), usual: [number, number, number, boolean][] = [[1, 45, 970, true], [2, 45.2, 971, true], [3, 45.1, 969, true]]
  is([unalike(laps(usual)), unalike(laps([...usual, [4, 88, 970, false], [5, 91, 972, false], [6, 89, 969, false]])), unalike(laps([...usual, [5, 70, 970, false]])), unalike(laps([...usual, [5, 46, 700, false], [7, 45, 1200, false]])), unalike(laps([...usual, [4, 20, 300, false]]))],
    [[], ['Laps 4 to 6 are not counted: they took about twice as long as your others, as in the rain or behind somebody.'], ['Lap 5 is not counted: it took 1.6 times as long as your others, as in the rain or behind somebody.'], ['Laps 5 and 7 are not counted: they went another way than your others, or GPS did.'], []], 'laps unlike the others; a piece of one is none')
  is([unalike(laps([...usual, [5, 77, 970, false], [7, 130, 970, false]])), unalike(laps([...usual, [5, 22, 970, false]])), unalike(laps([...usual, [5, 22, 970, false], [6, 21, 970, false]]))],
    [['Laps 5 and 7 are not counted: they took 1.7 to 2.9 times as long as your others, as in the rain or behind somebody.'], ['Lap 5 is not counted, though it was much quicker than your others, as when a wet track dries: your best may be that one.'],
      ['Laps 5 and 6 are not counted, though they were much quicker than your others, as when a wet track dries: your best may be among them.']], 'no one figure for laps that are nothing alike; the quick ones are named')
  is([weakly({ media: false, droppedFraction: 0.3, lapDropouts: [0, 9] } as never, ''), weakly({ media: false, droppedFraction: 0.3, lapDropouts: [0, 9] } as never, 'a roof'), weakly({ media: true, droppedFraction: 0.3, lapDropouts: [0, 9] } as never, 'a roof'), weakly({ media: false, droppedFraction: 0, lapDropouts: [0, 9] } as never, '')],
    ['GPS was weak here: times are less certain', '', 'This camera’s lap times may be up to 0.15 s off', ''], 'a roof says it of the sky, and not of the clock')
  is(roofed({ ...laps(usual), dist: t, summary: { fastestN: 1 } } as never), '', 'whole laps have no roof')
}
const flawed = (n: number, excludedBy?: Lap['excludedBy']) => ({ n, valid: true, clean: !excludedBy, ...(excludedBy ? { excludedBy } : {}) })
is(unseen(sky(() => 3), [flawed(1), flawed(15, 'dropout'), flawed(23, 'missing-chapter'), flawed(35, 'dropout'), flawed(40, 'off-line')]), ['Laps 15 and 35 are not counted: GPS dropped out.', 'Lap 23 is not counted: the missing part lies in it.'], 'laps left out, and why')
is(unseen(sky(() => 3), [flawed(9), ...[1, 2, 3, 4, 5].map((n) => flawed(n, 'dropout'))]), ['5 laps are not counted: GPS dropped out.'], 'many')
is(unseen(sky(() => 3), [1, 2].map((n) => flawed(n, 'dropout'))), ['No lap is without a gap in its GPS or its recording: these times are less certain.'], 'none whole: the best is one of them')
is(unseen(sky((t) => (t < 2520 ? 3 : 0), { speed: new Float64Array(3600).fill(1) }), []), [], 'carried indoors after the last lap')
is(unseen(sky((t) => (t < 1800 || t % 50 === 0 ? 3 : 0)), []), ['No GPS in the last 30 minutes: any laps driven there are missing.'], 'a fix by itself is no sky')
is([unseen(sky(() => 255), []), unseen(sky(() => 255, { unlocked: [[2520, 3600]] }), [])], [[], ['No GPS in the last 18 minutes: any laps driven there are missing.']], 'an older camera, whose rows go on without a lock')
{ // and that lock as such a camera writes it: a second a payload, the last three without, the fixes as they were
  const klv = (key: string, type: string, size: number, rep: number, data: number[]) => { const b = new Uint8Array(8 + ((data.length + 3) & ~3)); b.set([...key].map((c) => c.charCodeAt(0))); b[4] = type ? type.charCodeAt(0) : 0; b[5] = size; b[6] = rep >> 8; b[7] = rep & 255; b.set(data, 8); return [...b] }, i32 = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255], text = (t: string) => [...t].map((c) => c.charCodeAt(0))
  const load = (lock: number) => { const st = [...klv('GPSF', 'L', 4, 1, i32(lock)), ...klv('GPSU', 'U', 16, 1, text('260601100000.000')), ...klv('SCAL', 'l', 4, 1, i32(1)), ...klv('GPS5', 'l', 20, 2, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap(i32))], strm = klv('STRM', '', 1, st.length, st); return klv('DEVC', '', 1, strm.length, strm) }
  const parts = [3, 3, 0, 0, 0, 0].map(load), len = parts[0]!.length, empty = new Uint8Array(len), { readGpmf } = await import('../demux/gpmf')
  const read = (p: (number[] | Uint8Array)[]) => readGpmf(new Blob(p.map((x) => Uint8Array.from(x))), { n: 6, offsets: Float64Array.from({ length: 6 }, (_, i) => i * len), sizes: Uint32Array.from({ length: 6 }, () => len), spanIn: Float64Array.of(0, 1, 2, 3, 4, 5), spanOut: Float64Array.of(1, 2, 3, 4, 5, 6), durationS: 6 } as unknown as Parameters<typeof readGpmf>[1], undefined, 4, 100)
  const dark = await read(parts), short = await read(parts.slice(0, 4)), noughts = await read([...parts.slice(0, 2), empty, empty, empty, empty])
  is([dark.unlocked, dark.fixes.n, dark.fixes.fix[11], dark.hollow], [[[102, 106]], 12, 255, 0], 'its lock, beside its fixes')
  is([short.hollow, noughts.hollow], [2, 4], 'what the index names and the file has not: past its end, or noughts')
}
is([asGood({ ...shut, laps: [...shut.laps], track: { ...s.track, provisional: true } }, true)?.laps], [[near.n]], 'how far GPS can be trusted is known over a guessed line too')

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
// where a slow lap's time went (SRV-100): every shape of analysis/slowLaps.ts's sentence
for (const [was, now] of [
  ['5.69 s over your typical lap · C5 +3.03 s of it, over your typical pass (▼); also C6 ▼ +0.85 s', '5.69 s slower than your usual lap. Most of it in corner 5: 3.03 s. You were down to 20 km/h there, usually 50. Also in corner 6 (0.85 s).'],
  ['1.20 s over your typical lap · C2 +0.40 s and C7 +0.38 s of it, over your typical passes (▼)', '1.20 s slower than your usual lap. Most of it in corner 2 (0.40 s) and corner 7 (0.38 s).'],
  ['0.80 s over your typical lap · C5 ▼ +0.95 s, more than the whole lap: time was gained back elsewhere', '0.80 s slower than your usual lap. You lost 0.95 s in corner 5, and won some of it back elsewhere. You were down to 20 km/h there, usually 50.'],
  ['First lap · 0.80 s over your typical lap · C1 ▼ +0.15 s, C3 ▼ +0.12 s; the rest is spread across the lap', 'Your first lap: 0.80 s slower than your usual lap. You lost it in corner 1 (0.15 s) and corner 3 (0.12 s), and the rest all over the lap.'],
  ['0.80 s over your typical lap · Spread across the lap: no corner beyond its ▼ step', '0.80 s slower than your usual lap. It is spread over the lap: no corner stands out.'], ['anything else', 'anything else'],
] as const) is(plainSlow(was, (n) => (n === 5 ? ['20 km/h', '50'] : null)), now, 'a slow lap in plain words')
console.log(failed ? `says: ${failed} of ${held} failed` : `says: ${held} hold`)
process.exit(failed ? 1 : 0)
