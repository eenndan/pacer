// SRV-39: lap times read off the film (film.ts), on made-up film of a made-up straight: `npm run check -- film`. A row of posts, boards and marks on the road is
// passed by a camera on a head that turns and nods, above a kart that is the same in every frame. The true moments are known.
import { filmTimes, HIGH, joined, type Pass, placesOf, WIDE } from './film'

let failed = 0, held = 0
const holds = (ok: boolean, what: string) => { held++; if (!ok) { failed++; console.error(`film: ${what}`) } }
let seed = 7
const random = (): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const between = (a: number, b: number): number => a + (b - a) * random()

// ---- the straight: upright and lying rectangles, metres: across (right of the middle), up from the road, along
interface Thing { x: number; w: number; low: number; high: number; z: number; long: number; grey: number }
const things: Thing[] = []
for (let z = -60; z < 420; z += between(1.5, 4)) for (const side of [-1, 1]) things.push({ x: side * between(5, 7), w: between(0.4, 1.8), low: 0, high: between(0.5, 1.2), z, long: 0, grey: between(20, 230) })
for (let z = -50; z < 420; z += between(9, 22)) things.push({ x: between(-14, 14), w: between(0.3, 3), low: between(0, 3), high: between(3.5, 7), z, long: 0, grey: between(10, 240) })
for (let z = -55; z < 300; z += between(4, 9)) things.push({ x: between(-4, 3), w: between(0.5, 3), low: 0, high: 0, z, long: between(0.3, 1.5), grey: between(150, 250) })
things.sort((a, b) => b.z - a.z)

const EYE = 1.1, FOCUS = 62, SKY = 14          // m above the road, pixels, the row of the horizon
/** One small grey picture: a camera `z` m along, `x` across, turned by `yaw` and nodding by `nod` pixels. `other`: a kart ahead. */
function shot(z: number, x: number, yaw: number, nod: number, to: Uint8Array, at: number, other: boolean): void {
  for (let r = 0; r < HIGH; r++) for (let c = 0; c < WIDE; c++) to[at + r * WIDE + c] = (r < SKY + nod ? 190 : 95) + between(-4, 4)
  const box = (x0: number, x1: number, y0: number, y1: number, grey: number) => {
    for (let r = Math.max(0, Math.round(y0)); r < Math.min(HIGH, Math.round(y1)); r++) for (let c = Math.max(0, Math.round(x0)); c < Math.min(WIDE, Math.round(x1)); c++) to[at + r * WIDE + c] = grey + between(-4, 4)
  }
  const put = (t: Thing, depth: number) => {
    const by = FOCUS / depth, l = WIDE / 2 + yaw + (t.x - x) * by, foot = SKY + nod + EYE * by
    if (t.long) box(l, l + t.w * by, SKY + nod + (EYE * FOCUS) / (depth + t.long), foot, t.grey)
    else box(l, l + t.w * by, SKY + nod + (EYE - t.high) * by, SKY + nod + (EYE - t.low) * by, t.grey)
  }
  for (const t of things) if (t.z - z > 1 && t.z - z < 90) put(t, t.z - z)
  if (other) put({ x: x - 0.8, w: 1.6, low: 0, high: 1.2, z: 0, long: 0, grey: 40 }, 7)
  box(42, 78, 20, HIGH, 30); box(50, 70, 21, 24, 220)          // the kart
}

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
    shot(gone && how.away === 'all' ? 250 - at(t) : at(t), x, yaw, nod, grey, i * WIDE * HIGH, !!how.other)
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
