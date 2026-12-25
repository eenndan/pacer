// SRV-39, SRV-48: lap times read off the film (film.ts), on made-up film (film_made.ts): `npm run check -- film`. A camera on a head that turns and nods passes a row
// of posts, boards and marks; and the film of days that the one real recording had not: sun and its shadows, rain on the lens, dusk, other lenses, a camera on the
// kart, a place with nothing to go by, a fence that is the same every few metres. There it may be sure or not, and never sure and wrong. Five of them go with every
// check, those that were wrong once among them; all of them, two minutes: `npx tsx src/analysis/film_check.ts all`.
import { filmTimes, joined, placesOf } from './film'
import { LINE, type Look, type Made, type Odd, world } from './film_made'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`film: ${what}`) } }
/** Of the passes believed: s that each is from where the middle one is. */
function offs(made: readonly Made[], film: NonNullable<ReturnType<typeof filmTimes>>): { mid: number; off: number[] } {
  const where = made.map((m, i) => m.place(film.times[i]!)), sorted = where.filter((_, i) => film.sure[i]).sort((a, b) => a - b), mid = sorted[sorted.length >> 1] ?? NaN
  return { mid, off: where.map((z, i) => Math.abs(z - mid) / made[i]!.going(film.times[i]!)) }
}

const HOW: Odd[] = [{}, {}, { ahead: true }, {}, { off: 11 }, {}, { away: 'some' }, {}, { away: 'all' }, { lost: true }, {}, {}], w = world(7)
const made = HOW.map((h, k) => w.pass(k, h)), passes = made.map((m) => m.pass), before = performance.now(), film = filmTimes(passes)!, took = performance.now() - before
const { mid, off } = offs(made, film)
holds(Math.abs(mid - LINE) < 5, `the place is ${mid.toFixed(1)} m along, the line ${LINE}`)
off.forEach((x, i) => { if (HOW[i]!.away !== 'all' && !HOW[i]!.off) holds(film.sure[i]! && x < 0.02, `pass ${i} ${JSON.stringify(HOW[i])}: off by ${x.toFixed(3)} s, clear ${film.clear[i]!.toFixed(2)}, ${film.agree[i]} agree`) })
holds(!film.sure[4] || off[4]! < 0.02, 'a pass that GPS has far off is wrong')
holds(!film.sure[8], 'a head that looked away all along is believed')
holds(!film.refs.includes(8), 'a head that looked away is a reference')
const both = joined(film, passes)
holds(both[8] === passes[8]!.crossing && both[0] === film.times[0], 'GPS does not stand in where the film is not sure')
holds(filmTimes(passes.slice(0, 3)) === null, 'three passes are enough')
{ const p = placesOf(passes)[9]!, q = placesOf(passes)[0]!; holds(Math.abs(p[149]! - p[0]! - (q[149]! - q[0]!)) < 8, 'a speed that was lost is not the usual one') }

// [what, the look, whether it must be sure of most (else of none; absent: either), how far GPS is off, m, the laps]
const N = 8, all = (how: Odd): Odd[] => Array.from({ length: N }, () => how)
const DAYS: [string, Look, boolean?, number?, Odd[]?][] = [
  ['sun, its shadows long and wandering', { sun: { wanders: 8 } }, true], ['the sun in the picture', { sun: { wanders: 1, seen: true }, clouds: true }, true],
  ['a wide lens', { lens: 38 }, true], ['a narrow one', { lens: 110 }, true], ['a camera on the kart', { fixed: true }, true],
  ['drops on the lens', { rain: 12 }, true], ['a lens full of them', { rain: 45, noise: 8 }], ['dusk', { light: 0.15, noise: 5 }], ['night', { light: 0.03, noise: 6 }, false],
  ['nearly nothing beside the road', { place: 'bare', sun: { wanders: 4, seen: true } }], ['the same post every 3 m', { place: 3 }, false], ['every 6 m, GPS far off', { place: 6 }, false, 9], ['every 10 m, GPS far off', { place: 10 }, false, 9],
  ['karts all round', {}, true, 4, all({ traffic: true })], ['a picture that stands still', {}, false, 4, all({ stuck: true })], ['slow laps', {}, undefined, 4, [{}, { slow: 0.5 }, {}, {}, { slow: 0.4 }, {}, { slow: 0.7 }, {}]],
]
const EACH = ['the sun in the picture', 'a narrow one', 'a lens full of them', 'night', 'every 6 m, GPS far off']
let told = 0, asked = 0
for (const [i, [what, look, must, spread, odd]] of DAYS.entries()) {
  if (process.argv[2] !== 'all' && !EACH.includes(what)) continue
  const d = world(100 + 7919 * i, look, spread), m = Array.from({ length: N }, (_, k) => d.pass(k, odd?.[k])), f = filmTimes(m.map((x) => x.pass))!, sure = f.sure.filter(Boolean).length, worst = Math.max(0, ...offs(m, f).off.filter((_, k) => f.sure[k]))
  told += sure; asked += N
  holds(worst < 0.08, `${what}: sure, and wrong by ${worst.toFixed(2)} s`)
  if (must !== undefined) holds(must ? sure >= 0.75 * N : !sure, `${what}: sure of ${sure} of ${N}`)
}
console.log(failed ? `film: ${failed} of ${held} failed` : `film: ${held} hold, 12 passes in ${(took / 1000).toFixed(1)} s, off by at most ${(1000 * Math.max(...off.filter((_, i) => film.sure[i]))).toFixed(0)} ms; under other skies sure of ${told} of ${asked}, none wrong`)
process.exit(failed ? 1 : 0)
