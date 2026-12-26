// SRV-83: laps of two drivers, so of two receivers and two cameras, against what is true of made-up ones (twoTruth.ts, filmTruth.ts): what is said to be won or lost is so, the limit under
// which GPS can't tell is one, and the films of two cameras place the laps nearer than GPS or not at all. The figures: docs/research/two-drivers.md. `npm run check -- two`.
import { readFileSync } from 'node:fs'
import { type Between, type Two, lined, rowsBy, twoOf } from '../boards/lined'
import { loadCore } from '../core'
import { levelIn } from '../duels/score'
import type { LapPost } from '../social/contracts'
import { atFraction, rankLaps, recordBook } from '../social/maths'
import { filmsApart, toKeep } from './filmPlace'
import { HELMET, filmLap, sceneOf } from './filmTruth'
import { linesS } from './apart'
import { asked, isLevel, placeLevel, slotLevel } from './level'
import { quantile } from './partTruth'
import { type Receiver, TRACKS, circuitOf, placeAt } from './truth'
import { driverOf, pairOf } from './twoTruth'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`two: ${what}`) } }
const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), pct = (n: number, of: number) => (100 * n) / Math.max(1, of)
const on = (roamM: number, driftS = 30): Receiver => ({ gps: 'GPS9', noise: 1.9, driftS: roamM ? driftS : 90, lagS: 0.46, roamM })
/** At the most, of a hundred: corners off by more than is said, lap times off by more than is said, and, of all corners, those told as won or lost that were not by half. */
const SKIES: [string, Receiver, number, number, number][] = [['steady', on(0), 3, 10, 5], ['2 m', on(2), 5, 12, 6], ['8 m', on(8), 3, 20, 4]]
for (const [name, sky, corner, lap, half] of SKIES) {
  let n = 0, past = 0, not = 0, pairs = 0, laps = 0, said = 0, turned = 0, asks = 0, bare = 0, other = 0, wrong = 0, wrongly = 0
  const place: number[] = []
  for (const [k, legs] of Object.values(TRACKS).entries()) for (const count of [14, 6]) {
    const c = circuitOf(legs), q = 9000 + 1000 * k + count, [a, b] = [driverOf(core, c, q + 1, sky, count), driverOf(core, c, q + 2, sky, count)]
    for (const x of a.laps.slice(1, 4)) for (const y of b.laps.slice(1, 4)) {
      const p = pairOf(x, y, [])
      if (!p.a.laps[1]!.real) continue
      pairs++
      if (Math.abs(p.lapErr) >= slotLevel(p.a)) laps++
      place.push(...p.placeM.map(Math.abs))
      // The same two in places of a leaderboard, up to a second apart: what is level there is so in Compare (SRV-83.5). Their clocks are moved, the truth with them.
      const [ka, kb, by] = [asked(x.tele), asked(y.tele), linesS(x.tele, y.tele)]
      for (let g = -1; g <= 1.001; g += 0.1) if (Math.abs(g) > 0.01) {
        const [one, two] = [{ lapTimeS: 50, ...ka }, { lapTimeS: 50 + g, ...kb }], here = isLevel(g, slotLevel(p.a)), board = isLevel(g, placeLevel(one, two, by)), off = Math.sign(g - p.lapErr) !== Math.sign(g)
        asks++; if (isLevel(g, placeLevel(one, two, 0)) !== here) bare++; if (board !== here) other++; if (off && !here) wrong++; if (off && !board) wrongly++
      }
      for (const o of p.corners) { n++; if (Math.abs(o.shown - o.truth) >= o.level) past++; if (Math.abs(o.shown) >= o.level) { said++; if (o.truth * Math.sign(o.shown) < Math.abs(o.shown) / 2) not++ } }
      if (x === a.laps[1] && y === b.laps[1]) turned = Math.max(turned, Math.abs(slotLevel(pairOf(y, x, []).a) / slotLevel(p.a) - 1))
    }
  }
  console.log(`two: GPS ${name}: ${pairs} pairs ${quantile(place, 0.5).toFixed(2)} / ${quantile(place, 0.9).toFixed(2)} m apart where they are shown at one place; past what is said ${pct(past, n).toFixed(1)}% of corners, ${pct(laps, pairs).toFixed(0)}% of lap times; told ${pct(said, n).toFixed(1)}%, not so by half ${pct(not, n).toFixed(1)}%`)
  console.log(`two: GPS ${name}: a leaderboard says of ${pct(other, asks).toFixed(1)}% of close laps another than Compare (${pct(bare, asks).toFixed(1)}% without their lines), and has the slower one ahead in ${pct(wrongly, asks).toFixed(1)}%, Compare in ${pct(wrong, asks).toFixed(1)}%`)
  holds(pct(other, asks) <= 2 && other <= bare, `GPS ${name}: a leaderboard says another than Compare of ${pct(other, asks).toFixed(1)}% of close laps`)
  holds(pct(wrongly - wrong, asks) <= 0.5, `GPS ${name}: a leaderboard has the slower one ahead more often than Compare`)
  holds(pairs > 30, `GPS ${name}: only ${pairs} pairs`)
  holds(pct(past, n) <= corner, `GPS ${name}: ${pct(past, n).toFixed(1)}% of corners are off by more than is said`)
  holds(pct(laps, pairs) <= lap, `GPS ${name}: ${pct(laps, pairs).toFixed(0)}% of lap times are off by more than is said`)
  holds(pct(not, n) <= half, `GPS ${name}: ${pct(not, n).toFixed(1)}% of corners are told as won or lost and were not by half`)
  holds(turned < 0.3, `GPS ${name}: the laps swapped, the lap's limit is another by ${pct(turned, 1).toFixed(0)}%`)
}
{
  // Films: the other camera with a wider lens sees the same road, and one of another track must place nothing.
  const c = circuitOf(TRACKS.tight), q = 7702, x = driverOf(core, c, q + 1, on(6), 10).laps[1]!, y = driverOf(core, c, q + 2, on(6), 10).laps[2]!, p = pairOf(x, y, []), [la, lb] = p.a.laps.map((l) => l.lap), L = c.length, scene = sceneOf(c, q)
  const one = filmLap(x.drive, x.startT, x.tele.t.at(-1)!, scene, HELMET, q + 3), by = (s: typeof scene, focus: number) => filmsApart(one, filmLap(y.drive, y.startT, y.tele.t.at(-1)!, s, { ...HELMET, focus }, q + 4), { a: la!.t, b: lb!.t, v: lb!.speed })
  const wide = by(scene, 48), other = by(sceneOf(c, q + 99), HELMET.focus), warp = p.a.laps[1]!.warp, keep = (g: typeof wide) => toKeep(g, la!.t, warp, y.tele.lengthM), kept = keep(wide)
  /** How far a place on lap two, a part of it, is from where the first lap is at its sample `i`, m. */
  const away = (i: number, part: number): number => { const m = placeAt(y.drive, y.startT + atFraction(y.tele.t, Math.min(1, Math.max(0, part)))) - placeAt(x.drive, x.startT + la!.t[i]!); return Math.abs(m - Math.round(m / L) * L) }
  const gps = warp.map((w, i) => away(i, w)), films = kept.cm.map((cm, i) => away(i, cm / 100 / y.tele.lengthM)), sure = pct(films.filter((m, i) => m > kept.sd[i]! / 50).length, films.length)
  console.log(`two: films, the second by a lens 1.29 times as wide (taken for ${wide.lens.toFixed(2)}): ${quantile(films, 0.5).toFixed(2)} / ${quantile(films, 0.9).toFixed(2)} m, by GPS ${quantile(gps, 0.5).toFixed(2)} / ${quantile(gps, 0.9).toFixed(2)}; past what is said ${sure.toFixed(1)}%; they say ${wide.told.toFixed(2)} a picture, films of two roads ${other.told.toFixed(2)}`)
  holds(films.length > 0 && Math.abs(wide.lens - 1.29) < 0.25, `the other lens is taken for ${wide.lens.toFixed(2)}, or its film for nothing`)
  holds(quantile(films, 0.9) < 0.7 * quantile(gps, 0.9) && sure < 10, `films of two lenses: a tenth is over ${quantile(films, 0.9).toFixed(2)} m off, ${sure.toFixed(1)}% past what is said`)
  holds(keep(other).cm.length === 0, 'films of two roads place a lap')
}
{
  // Leaderboard, record and duel of three: the lines are asked of the near ones only, and change what is called level, never a time, a place, or who holds what.
  const post = (id: string, lapTimeS: number, more = {}) => ({ id, author: { id: `u-${id}`, handle: id, name: id }, track: { id: 't', name: 'T' }, vehicleClass: 'Senior', conditions: 'Dry', lapTimeS, createdAt: +id.slice(1), visibility: 'public', trace: { lengthM: 1000, t: [0, lapTimeS], speed: [20, 20], x: [0, 0], y: [0, 0] }, ...more }) as unknown as LapPost
  const all = [post('p1', 50.5), post('p2', 50.2), post('p3', 55)], asked2: string[] = [], lines: Between = (a, b) => (twoOf(a.id, b.id) === 'p1 p2' ? 0.4 : 0), ask = async (two: readonly Two[]) => { asked2.push(...two.map(([a, b]) => twoOf(a.id, b.id))); return lines }
  const plain = rankLaps(all), rows = await lined((by) => rowsBy(plain, by), ask), was = recordBook(all)[0]!.classes[0]!, book = (await lined((by) => recordBook(all, by), ask))[0]!.classes[0]!
  holds(JSON.stringify(rows.map((r) => ({ ...r, lined: undefined }))) === JSON.stringify(plain.map((r) => ({ ...r, lined: undefined }))) && rows.map((r) => r.lined?.join() ?? '').join('|') === '|0.4,0.4|', 'a leaderboard: the same times and places, the second level by its line')
  holds(was.levelS === undefined && was.history[0]!.levelS === undefined && book.levelS === 0.4 && book.history[0]!.levelS === 0.4 && book.lap.id === was.lap.id && book.marginS === was.marginS, 'a record: the same holder and margin, level by the lines')
  holds(asked2.every((k) => k === 'p1 p2') && asked2.length > 0, `asked of ${asked2.join(', ')}`)
  const [one, two, , near] = [...all, post('p4', 50.52)]
  holds(levelIn('best', [one, two], [null, null]) === 0.07 && levelIn('best', [one, two], [null, null], lines) === 0.4, 'a duel on best laps is level by the lines')
  holds(levelIn('improved', [two, near], [one, all[2]!], lines) >= 0.4, 'and one on what was gained, by those of a driver’s two laps')
  const wild = (m: number) => { const n = 200, x = Array.from({ length: n + 1 }, (_, i) => 150 * Math.cos((2 * Math.PI * i) / n)), y = x.map((_, i) => 90 * Math.sin((2 * Math.PI * i) / n)), w = (f: number) => x.map((_, i) => m * Math.sin((2 * Math.PI * f * i) / n)); return { t: x.map((_, i) => i / 4), speed: x.map(() => 15), minSpeed: 15, maxSpeed: 15, lengthM: 750, x: x.map((v, i) => v + w(1)[i]!), y: y.map((v, i) => v + w(2)[i]!) } }
  holds(linesS(wild(0), wild(15)) === 2 && linesS(wild(0), wild(4)) > 0.3 && linesS(wild(0), wild(4)) < 2, `a line made to wander by 15 m leaves ${linesS(wild(0), wild(15))} s open, by 4 m ${linesS(wild(0), wild(4))}`)
  // A gain of over 2 s is as open as a small one: with 0.6 s of it, 2.6 and 2.2 s gained are level.
  const gained = [post('g1', 50), post('g2', 52.6), post('g3', 50), post('g4', 52.2)] as const, improved = await lined((by) => levelIn('improved', [gained[0], gained[2]], [gained[1], gained[3]], by), async () => () => 0.6, Infinity)
  holds(improved > 0.8, `two gains of over 2 s, each 0.6 s open, are level under ${improved} s`)
  const none: string[] = []; await lined((by) => rowsBy(rankLaps([one!, near!]), by), async (l) => { none.push(...l.map(() => '')); return () => 0 }); holds(!none.length, 'two that are level by the table are asked about')
}
console.log(failed ? `two: ${failed} of ${held} failed` : `two: ${held} hold`)
process.exit(failed ? 1 : 0)
