// SRV-100: a kept recording read again by the rules of today (newer.ts): `npm run check -- newer`. The Sessions of before are made from those of today: laps joined, a frame that lay elsewhere. Held: what it would
// change is what a fresh read gives; the line, the name and the sector lines are where the driver put them; and of a recording that is read the same not a word is said.
import { readFileSync } from 'node:fs'
import type { Session } from '../contracts'
import { seedOf } from '../compare/truth'
import { loadCore } from '../core'
import { CIRCUITS, cases } from './asFilmed'
import { analyzeDetailed } from './index'
import { changes, newer, stays } from './newer'
import { RULES } from './rules'

const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
let held = 0, failed = 0
const is = (a: unknown, b: unknown, what: string): void => { if (JSON.stringify(a) === JSON.stringify(b)) held++; else { failed++; console.error(`newer: ${what}: ${JSON.stringify(a)}, not ${JSON.stringify(b)}`) } }
const c = CIRCUITS.club!, made = cases(c, 3), by = (name: string) => made.find((m) => m.name === name)!, seed = seedOf(c)
const read = (name: string, tracks = [seed]) => analyzeDetailed(by(name).raw, core, { key: 'k', name: 'n', bytes: 1 }, { gpsLagS: 0, tracks, kept: {} })
const lapsOf = (s: Session): unknown => [s.laps.map((l) => [l.n, +l.timeS.toFixed(6), l.valid, l.clean]), s.summary.fastestN]
/** As an older build kept it: all its laps but the last one in one, and no word of the rules. */
const joined = (s: Session): Session => { const [a, z] = [s.laps[0]!, s.laps.at(-2)!], one = { ...a, valid: true, endT: z.endT, endIdx: z.endIdx, endMediaT: z.endMediaT, timeS: z.endT - a.startT }; const { rules: _, ...rest } = s; return { ...rest, laps: [one], summary: { ...s.summary, lapCount: 1, fastestN: 1, fastestS: one.timeS } } }
const by_ = (s: Session, x: number, y: number): Session => ({ ...s, x: s.x.map((v) => v + x), y: s.y.map((v) => v + y), track: { ...s.track, line: s.track.line.map((v, i) => v + (i % 2 ? y : x)) as never, ...(s.track.fitted ? { fitted: s.track.fitted.map((v, i) => v + (i % 2 ? y : x)) as never } : {}) } })
const at = (l: readonly number[]): number[] => l.map((v) => Math.round(v * 10))

for (const name of ['nothing wrong', 'an older camera, 18 a second', 'a roof over the back of the lap: no fix', 'two sessions in one file', 'rain from lap 6 on']) for (const tracks of [[], [seed]]) {
  const { session: s } = read(name, tracks), n = newer(s, core).session
  is([changes(s, n), lapsOf(n)], ['', lapsOf(s)], `${name}: read again it is the same`)
}
{
  const { session: s } = read('a roof over the line: the last way gone on with'), n = newer(joined(s), core).session
  is([lapsOf(n), n.track.line, n.track.unpassed, n.rules], [lapsOf(s), s.track.line, s.track.unpassed, RULES], 'what was one lap is what a fresh read gives')
  is(/^Your best lap, \d:\d\d\.\d{3}, would be 0:44\.\d{3}, and it would have \d laps, not 1\.$/.test(changes(joined(s), n)), true, changes(joined(s), n))
}
{ // Where the driver put the line, by whichever name, and in a frame that lay 7 m off
  const { session: first, analysis } = read('nothing wrong'), i = first.laps[1]!.startIdx + 150, dx = first.x[i + 1]! - first.x[i - 1]!, dy = first.y[i + 1]! - first.y[i - 1]!, k = 8 / Math.hypot(dx, dy)
  const line = [first.x[i]! - dy * k, first.y[i]! + dx * k, first.x[i]! + dy * k, first.y[i]! - dx * k] as [number, number, number, number], own = analysis.recut(line, true).session, sectorLines = [[...line.map((v) => v + 40)]] as [number, number, number, number][]
  const n = newer({ ...by_(own, 7, -3), track: { ...by_(own, 7, -3).track, name: 'My own' }, sectorLines: sectorLines.map((l) => l.map((v, j) => v + (j % 2 ? -3 : 7)) as never) }, core)
  is([at(n.session.track.line), n.session.track.name, n.session.track.confirmed, lapsOf(n.session)], [at(line), 'My own', true, lapsOf(own)], 'the line that was placed')
  is(n.sectorLines!.map(at), sectorLines.map(at), 'its sector lines')
}
{ // Under a name whose track was taken out since; and under one it was given later
  const { session: s } = read('nothing wrong')
  const n = newer(s, core).session, r = newer({ ...s, track: { ...s.track, name: 'Renamed' } }, core).session
  is([n.track.name, n.track.provisional, lapsOf(n), r.track.name], [s.track.name, false, lapsOf(s), 'Renamed'], 'the name it has')
}
{ // Of a track of one's own, by another line than the one that is known there now; and of none, where one was saved since: read as it was
  for (const [name, m] of [['nothing wrong', 90], ['nothing wrong', 400], ['an older camera, 18 a second', 200]] as const) {
    const s = read(name, [{ ...seedOf(c, m), name: 'Mine' }]).session, n = newer(s, core).session, u = read(name, []).session
    is([s.track.name, n.track.name, at(n.track.line), changes(s, n), changes(u, newer(u, core).session)], ['Mine', 'Mine', at(s.track.line), '', ''], `${name}, a line of one's own ${m} m on`)
  }
  // GPS never caught it: another line, and that is said
  const s = read('a roof over the line: no fix').session, was = { ...s, track: { ...s.track, name: 'Mine', unpassed: undefined, provisional: false, line: read('nothing wrong').session.track.line } } as never as Session, n = newer(was, core).session
  is([n.track.name, n.track.unpassed, stays(n).startsWith('GPS hardly ever caught the start line of Mine: laps would begin elsewhere')], [null, 'Mine', true], 'a line in the dark')
  is(newer({ ...s, kept: { lag: null, cross: null, coverage: null, axis: null } }, core).session.kept !== undefined, true, 'what was measured with its sensors')
}
{ // A lap that the driver left out: every figure is as if it had not been, wherever the line lies, and back again
  const { session: s, analysis } = read('nothing wrong'), best = s.laps.find((l) => l.n === s.summary.fastestN)!, mid = (best.startT + best.endT) / 2, line = s.track.line, rest = s.laps.filter((l) => l.clean && l !== best)
  const cut = analysis.recut(line, false, [mid]), o = cut.session, lap = (x: Session) => x.laps.find((l) => mid > l.startT && mid < l.endT)!
  is([lap(o).valid, lap(o).clean, lap(o).hand, o.out, o.summary.fastestS], [false, false, true, [mid], Math.min(...rest.map((l) => l.timeS))], 'left out')
  is(o.stats?.lapsTbl?.excl?.map((e) => e[3]), ['left out by you'], 'and why')
  const x = o.x, y = o.y, i = best.startIdx + 60, dx = x[i + 1]! - x[i]!, dy = y[i + 1]! - y[i]!, k = 12 / Math.hypot(dx, dy), on = cut.analysis.recut([x[i]! - dy * k, y[i]! + dx * k, x[i]! + dy * k, y[i]! - dx * k], true).session
  is([lap(on).hand, on.laps.filter((l) => l.hand).length], [true, 1], 'by another line it is the lap that has its middle')
  is(newer({ ...o }, core).session.laps.filter((l) => l.hand).map((l) => l.n), [lap(o).n], 'read again it is out still')
  is(lapsOf(cut.analysis.recut(line, false, []).session), lapsOf(s), 'and counted again')
  const kept = newer({ ...o, track: s.track }, core).session
  is([kept.track.name, kept.track.provisional, lap(kept).hand], [s.track.name, false, true], 'a track that is known stays so')
}
const of = (...t: number[]) => ({ laps: t.map((timeS, i) => ({ n: i + 1, timeS, valid: true })), summary: { fastestN: t.length ? t.indexOf(Math.min(...t)) + 1 : null } }) as unknown as Session
is([changes(of(316.179), of(43.9, 44)), changes(of(), of(43.9)), changes(of(43.9), of()), changes(of(43.9, 44), of(43.92, 44)), changes(of(43.9, 44, 45), of(43.9, 44)), changes(of(), of()), changes(of(43, 44), of(43.5, 44))],
  ['Your best lap, 5:16.179, would be 0:43.900, and it would have 2 laps, not 1.', 'It has no lap time now. It would have 1 lap, the best 0:43.900.', 'Your best lap, 0:43.900, would go, and no other would take its place.', '',
    'Your best lap stays 0:43.900, but it would have 2 laps, not 3.', '', 'Your best lap, 0:43.000, would be 0:43.500.'], 'what is said')
console.log(failed ? `newer: ${failed} of ${held + failed} failed` : `newer: ${held} hold`)
process.exit(failed ? 1 : 0)
