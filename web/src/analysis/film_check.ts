// SRV-39: lap times read off the film (film.ts), on made-up film (madeFilm.ts): `npm run check -- film`. The true moments are known.
import { filmTimes, HIGH, joined, type Pass, placesOf, WIDE } from './film'
import { between, madeRoad, shot } from './madeFilm'

const road = madeRoad()

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`film: ${what}`) } }

const FPS = 30, LINE = 60
interface Asked { off?: number; away?: 'all' | 'some'; other?: boolean; lost?: boolean }
/** A pass whose GPS crossing is `off` metres late. */
function pass(k: number, how: Asked): { pass: Pass; place: (t: number) => number; going: (t: number) => number } {
  const from = 100 + 50 * k, v0 = between(13, 15), gain = between(2.2, 3), x = between(-0.3, 0.3), late = how.off ?? between(-4, 4), n = 150
  const at = (t: number) => v0 * t + 0.5 * gain * t * t, when = (z: number) => (-v0 + Math.sqrt(v0 * v0 + 2 * gain * z)) / gain
  const gps = when(LINE + late), start = gps - 2.5
  const times = Float64Array.from({ length: n }, (_, i) => from + start + i / FPS), speed = times.map((t) => (how.lost ? 1 : v0 + gain * (t - from))), grey = new Uint8Array(n * WIDE * HIGH)
  const slow = [between(1, 3), between(0, 6), between(2, 5), between(0, 6)]
  for (let i = 0; i < n; i++) {
    const t = start + i / FPS, gone = how.away === 'all' || (how.away === 'some' && i > 30 && i < 60)
    const yaw = 5 * Math.sin(slow[0]! * t + slow[1]!) + (gone ? 75 : 0), nod = 1.5 * Math.sin(slow[2]! * t + slow[3]!)
    shot(road, HIGH, gone && how.away === 'all' ? 250 - at(t) : at(t), x, yaw, nod, grey, i * WIDE * HIGH, !!how.other)
  }
  return { pass: { times, speed, crossing: from + gps, grey }, place: (t) => at(t - from), going: (t) => v0 + gain * (t - from) }
}

const HOW: Asked[] = [{}, {}, { other: true }, {}, { off: 11 }, {}, { away: 'some' }, {}, { away: 'all' }, { lost: true }, {}, {}]
const made = HOW.map((h, k) => pass(k, h)), passes = made.map((m) => m.pass), before = performance.now(), film = filmTimes(passes)!, took = performance.now() - before
// All at one place, wherever it is: how far each was from it at the time told, and how long that takes
const where = made.map((m, i) => m.place(film.times[i]!)), sorted = where.filter((_, i) => film.sure[i]).sort((a, b) => a - b), mid = sorted[sorted.length >> 1]!
const off = where.map((z, i) => Math.abs(z - mid) / made[i]!.going(film.times[i]!))
holds(Math.abs(mid - LINE) < 5, `the place is ${mid.toFixed(1)} m along, the line ${LINE}`)
holds(film.sure.filter(Boolean).length >= 10, `sure of ${film.sure.filter(Boolean).length} of 12 passes`)
off.forEach((x, i) => { if (HOW[i]!.away !== 'all') holds(film.sure[i]! && x < 0.02, `pass ${i} ${JSON.stringify(HOW[i])}: off by ${x.toFixed(3)} s, clear ${film.clear[i]!.toFixed(2)}, ${film.agree[i]} agree`) })
holds(!film.sure[8], 'a head that looked away all along is believed')
holds(!film.refs.includes(8), 'a head that looked away is a reference')
const both = joined(film, passes)
holds(both[8] === passes[8]!.crossing && both[0] === film.times[0], 'GPS does not stand in where the film is not sure')
holds(filmTimes(passes.slice(0, 3)) === null, 'three passes are enough')
{ const p = placesOf(passes)[9]!, q = placesOf(passes)[0]!; holds(Math.abs(p[149]! - p[0]! - (q[149]! - q[0]!)) < 8, 'a speed that was lost is not the usual one') }
console.log(failed ? `film: ${failed} of ${held} failed` : `film: ${held} hold, 12 passes in ${(took / 1000).toFixed(1)} s, off by at most ${(1000 * Math.max(...off.filter((_, i) => film.sure[i]))).toFixed(0)} ms`)
process.exit(failed ? 1 : 0)
