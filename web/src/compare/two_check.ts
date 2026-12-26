// SRV-83: laps of two drivers, so of two receivers and two cameras, against what is true of made-up ones (twoTruth.ts, filmTruth.ts): what is said to be won or lost is so, the limit under
// which GPS can't tell is one, and the films of two cameras place the laps nearer than GPS or not at all. The figures: docs/research/two-drivers.md. `npm run check -- two`.
import { readFileSync } from 'node:fs'
import { loadCore } from '../core'
import { atFraction } from '../social/maths'
import { filmsApart, toKeep } from './filmPlace'
import { HELMET, filmLap, sceneOf } from './filmTruth'
import { slotLevel } from './level'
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
  let n = 0, past = 0, not = 0, pairs = 0, laps = 0, said = 0, turned = 0
  const place: number[] = []
  for (const [k, legs] of Object.values(TRACKS).entries()) for (const count of [14, 6]) {
    const c = circuitOf(legs), q = 9000 + 1000 * k + count, [a, b] = [driverOf(core, c, q + 1, sky, count), driverOf(core, c, q + 2, sky, count)]
    for (const x of a.laps.slice(1, 4)) for (const y of b.laps.slice(1, 4)) {
      const p = pairOf(x, y, [])
      if (!p.a.laps[1]!.real) continue
      pairs++
      if (Math.abs(p.lapErr) >= slotLevel(p.a)) laps++
      place.push(...p.placeM.map(Math.abs))
      for (const o of p.corners) { n++; if (Math.abs(o.shown - o.truth) >= o.level) past++; if (Math.abs(o.shown) >= o.level) { said++; if (o.truth * Math.sign(o.shown) < Math.abs(o.shown) / 2) not++ } }
      if (x === a.laps[1] && y === b.laps[1]) turned = Math.max(turned, Math.abs(slotLevel(pairOf(y, x, []).a) / slotLevel(p.a) - 1))
    }
  }
  console.log(`two: GPS ${name}: ${pairs} pairs ${quantile(place, 0.5).toFixed(2)} / ${quantile(place, 0.9).toFixed(2)} m apart where they are shown at one place; past what is said ${pct(past, n).toFixed(1)}% of corners, ${pct(laps, pairs).toFixed(0)}% of lap times; told ${pct(said, n).toFixed(1)}%, not so by half ${pct(not, n).toFixed(1)}%`)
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
console.log(failed ? `two: ${failed} of ${held} failed` : `two: ${held} hold`)
process.exit(failed ? 1 : 0)
