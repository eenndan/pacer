// Recordings that are not of a kart on a dry day (SRV-103), made up, with their truth: rain, a circuit driven the other way round, two layouts in one file, a car at 200 km/h, a grid with a formation lap, a red
// flag, a bridge, trees, a camera switched on in the paddock, a clock that is wrong by a year. asFilmed.ts has what a file does to a drive; these are what a day does to it, and each has one corner in which the
// driver loses, known beforehand, so that the advice has a truth too. On no page: odd_check.ts reads it.
import { backwards, chicane } from '../compare/layouts'
import { type Circuit, circuitOf, dice, type Driven, type Driver, driveOf, type Leg, placeAt, type Receiver, recorded } from '../compare/truth'
import { after, CIRCUITS, type Raw } from './asFilmed'

/** Longer: a car's circuit, 4 km, with corners of 35 to 150 m radius and a straight of 900 m. */
export const LONG: readonly Leg[] = [[900], [-80, 60], [300], [60, 90], [600], [-120, 45], [250], [-40, 150], [450], [95, 70], [350], [-135, 35], [500], [-140, 60]]
const CAR = { topMs: 57, pull: 4.5 }
const LAG = 0.46, /** truth.ts's own clock, and an hour. */ TODAY = 1.8e12 + 3.6e6
export const long = (): Circuit => circuitOf(LONG)

/** What was driven at second `m` of the film; null: nothing that is a lap. */
export interface Odd { name: string; raw: Raw; parts: { drive: Driven; from: number }[]; /** The corner in which most is lost, of the circuit that most of it is on, and about how much, s; null: none. */ weak: number | null; /** The day it was read on, ms. */ now: number }
export const partAt = (o: Odd, m: number): { drive: Driven; t: number } => { const p = [...o.parts].reverse().find((x) => m - LAG >= x.from) ?? o.parts[0]!; return { drive: p.drive, t: m - LAG - p.from } }

/** In three laps of four corner `q` is taken with so much less grip: slower by a third or half a second there, the same road. */
const weakIn = (q: number, grip: number, seed: number) => { const r = dice(seed ^ 0x77), bad = Array.from({ length: 60 }, (_, k) => (k % 4 === 2 ? 1 : grip * (1 + r.n(0.02)))); return (k: number, c: number): number => (c === q ? bad[k]! : 1) }
const film = (c: Circuit, seed: number, laps: number, as: Partial<Driver> = {}, on: Partial<Receiver> = {}): { drive: Driven; raw: Raw } => {
  const drive = driveOf(c, seed, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, ...as }, laps)
  return { drive, raw: recorded(drive, seed, { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: LAG, ...on }) }
}
/** Each fix changed in place, by the share of its lap from the line on. */
const each = (raw: Raw, d: Driven, f: (i: number, share: number, lap: number) => void): Raw => { for (let i = 0; i < raw.lat.length; i++) { const l = (placeAt(d, raw.t[i]!) - 170) / d.circuit.length, k = Math.floor(l); f(i, l - k, k) } return raw }
const gone = (raw: Raw, i: number): void => { raw.fix[i] = 0; raw.dop[i] = 99.99 }

export function odd(name: string, seed: number): Odd[] {
  const c = CIRCUITS[name] ?? long(), car = !CIRCUITS[name], own = car ? { car: CAR } : {}, L = c.length, q = 1 + (seed % (c.corners - 1)), at = weakIn(q, car ? 0.86 : 0.75, seed), out: Odd[] = []
  const one = (what: string, { drive, raw }: { drive: Driven; raw: Raw }, more: Partial<Odd> = {}): void => { out.push({ name: `${name}, ${what}`, raw, parts: [{ drive, from: 0 }], weak: q, now: TODAY, ...more }) }
  const two = (what: string, a: { drive: Driven; raw: Raw }, b: { drive: Driven; raw: Raw }, gapS: number, more: Partial<Odd> = {}): void => { const { raw, from } = after(a.raw, b.raw, gapS); out.push({ name: `${name}, ${what}`, raw, parts: [{ drive: a.drive, from: 0 }, { drive: b.drive, from }], weak: q, now: TODAY, ...more }) }
  one('dry', film(c, seed, 12, { ...own, at }))
  one('rain: slower by a sixth, more scatter', film(c, seed, 12, { ...own, at, pace: 0.85, brake: 0.7, wobble: 3, roadM: 0.6 }))
  { const laps = Array.from({ length: 16 }, (_, k) => (k < 7 ? 1 : 0.86)); one('rain from lap 7 on, slower by a sixth', film(c, seed, 13, { ...own, at, laps })) }
  { const laps = Array.from({ length: 20 }, (_, k) => (k > 6 && k < 13 ? 0.86 : 1)); one('a shower: rain in six laps of the middle', film(c, seed, 18, { ...own, at, laps })) }
  { const laps = Array.from({ length: 16 }, (_, k) => Math.min(1, 0.8 + 0.017 * k)); one('a wet track that dries, lap by lap', film(c, seed, 13, { ...own, at, laps })) }
  { const b = backwards(c).circuit; one('the other way round', film(b, seed, 12, { ...own, at }))
    two('both ways round in one file', film(c, seed, 7, { ...own, at }), film(b, seed + 9, 6, { ...own, at }), 300) }
  // The road between two corners, by another way: 14 m to the side and more.
  { const b = chicane(c, 0.62 * L, 120, 14).circuit; two('another road for a part of the lap, in one file', film(c, seed, 7, { ...own, at }), film(b, seed + 9, 6, { ...own, at }), 300) }
  {
    // One road, then a second, then a third; and one, a second, and rain on that.
    const [b, d] = [chicane(c, 0.62 * L, 120, 14).circuit, chicane(c, 0.62 * L, 120, -14).circuit], x = film(c, seed, 7, { ...own, at }), y = film(b, seed + 9, 6, { ...own, at }), z = film(d, seed + 18, 6, { ...own, at }), wet = film(b, seed + 9, 12, { ...own, at, laps: Array.from({ length: 16 }, (_, k) => (k > 5 ? 0.86 : 1)) })
    const p = after(x.raw, y.raw, 300), t = after(p.raw, z.raw, 300), w = after(x.raw, wet.raw, 300)
    out.push({ name: `${name}, three roads in one file`, raw: t.raw, parts: [{ drive: x.drive, from: 0 }, { drive: y.drive, from: p.from }, { drive: z.drive, from: t.from }], weak: q, now: TODAY })
    out.push({ name: `${name}, another road, and then rain`, raw: w.raw, parts: [{ drive: x.drive, from: 0 }, { drive: wet.drive, from: w.from }], weak: q, now: TODAY })
  }
  { const b = chicane(c, 0.62 * L, 80, 7).circuit; two('two layouts in one file', film(c, seed, 7, { ...own, at }), film(b, seed + 9, 6, { ...own, at }), 300) }
  for (const [w, m] of [['just before the line', 160], ['forty metres behind it', 210]] as const) one(`a formation lap, and a grid ${w}`, film(c, seed, 12, { ...own, at, laps: [0.5, ...Array<number>(15).fill(1)], stands: [[m + L, 35]] }))
  { const laps = Array.from({ length: 16 }, (_, k) => (k === 6 ? 0.45 : k === 7 ? 0.6 : 1)); one('a red flag, ten minutes of standing', film(c, seed, 13, { ...own, at, laps, stands: [[6.55 * L, 600]] })) }
  { const f = film(c, seed, 12, { ...own, at }); each(f.raw, f.drive, (i, s) => { if (s > 0.35 && s < 0.35 + (car ? 100 : 40) / L) gone(f.raw, i) }); one('a bridge, no GPS for two seconds', f) }
  { const f = film(c, seed, 12, { ...own, at }), r = dice(seed ^ 0x99); let e = 0, n = 0; each(f.raw, f.drive, (i, s) => { if (s < 0.3 || s > 0.5) { e = n = 0; return } e = 0.97 * e + r.n(0.9); n = 0.97 * n + r.n(0.9); f.raw.lat[i]! += e / 111_170; f.raw.lon[i]! += n / 76_050; f.raw.dop[i] = 4 + Math.abs(r.n(2)); if (r.u() < 0.1) gone(f.raw, i) }); one('trees over a fifth of the lap', f) }
  {
    // Eight minutes in a hand between the vans, then on the kart's nose: it walks about, thirty metres from the track.
    const f = film(c, seed, 12, { ...own, at }), r = dice(seed ^ 0x51), S = 480, hz = 10, n = S * hz, walk = { ...f.raw, ...Object.fromEntries((['t', 'mediaT', 'lat', 'lon', 'alt', 'speed', 'speed3d', 'gpsMs', 'dop', 'fix'] as const).map((k) => [k, (f.raw[k] as Float64Array).slice(0, 1)])) } as Raw
    const { raw, from } = after(walk, f.raw, S); let x = 0, y = 0, h = 0
    for (let i = 1; i <= n; i++) { const goes = Math.sin(i / 400) > -0.2; h += r.n(0.12); if (goes) { x += 0.13 * Math.cos(h); y += 0.13 * Math.sin(h) } x *= 0.9995; y *= 0.9995; const away = 30 * Math.min(1, (n - i) / 200, i / 200); raw.lat[i] = raw.lat[0]! + (away + y) / 111_170; raw.lon[i] = raw.lon[0]! + x / 76_050; raw.speed[i] = raw.speed3d![i] = goes ? 1.3 + Math.abs(r.n(0.2)) : 0.1; raw.dop[i] = 3 }
    out.push({ name: `${name}, switched on in the paddock`, raw, parts: [{ drive: f.drive, from }], weak: q, now: TODAY })
  }
  { const f = film(c, seed, 12, { ...own, at }); for (let i = 0; i < f.raw.lat.length; i++) f.raw.gpsMs![i]! += 366 * 86_400_000; one('a clock that is a year on', f) }
  return out
}
