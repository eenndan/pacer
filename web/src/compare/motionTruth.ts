// SRV-90: what a GoPro's accelerometer and gyroscope would write on a made-up drive (truth.ts), at 200 Hz on the film's clock, in the columns the page reads (demux/index.ts). Test code.
// No two laps share a signal: the road is a surface in two dimensions, with the roughness of ISO 8608, and each lap runs over its own strip of it by four wheels; the kart's nose is off its
// path by a slip that is another each time, with a slide now and then; a head turns into bends by a gain and a lead of its driver's own, another each lap, and looks aside. Then the sensor:
// noise, a bias, what warmth does to it, an engine whose vibration is folded back by the 200 Hz, a camera at an angle, and a knock. docs/research/motion.md has each figure's source.
import type { Imu, ImuColumns } from '../analysis/lag'
import { type Circuit, type Driven, dice } from './truth'

const HZ = 200, G = 9.80665, D2R = Math.PI / 180, DS = 0.5
export type Mount = 'helmet' | 'chest' | 'nose' | 'column'
export const MOUNTS: readonly Mount[] = ['helmet', 'chest', 'nose', 'column']
/** Of a mount: how it takes up what the seat does (resonance, damping; 0: it is the kart's), how much it moves by itself (up, m/s²; about up, degrees), of the frame's vibration how much is
 *  left there, and how far a head turns into a bend: seconds of the kart's turning rate, and how much sooner. */
const HOW: Record<Mount, { at: number; damp: number; bodyMs2: number; sway: number; buzz: number; into: number; lead: number }> = {
  helmet: { at: 5, damp: 0.35, bodyMs2: 0.6, sway: 4, buzz: 0.05, into: 0.5, lead: 0.8 },
  chest: { at: 5, damp: 0.45, bodyMs2: 0.4, sway: 1.5, buzz: 0.12, into: 0.08, lead: 0.3 },
  nose: { at: 0, damp: 0, bodyMs2: 0, sway: 0, buzz: 1, into: 0, lead: 0 },
  column: { at: 0, damp: 0, bodyMs2: 0, sway: 0.3, buzz: 2, into: 0, lead: 0 },
}
export interface Sensing { mount: Mount; /** Gd(n0) of the road, 1e-6 m³: 16 is the middle of ISO 8608's class A. */ rough: number; /** The camera is knocked, once. */ knocked?: boolean; /** s: the sensor stops for so long, once. */ gone?: number }

// ---- the road
interface Road { n: number; z: Float32Array }
const LAT_M = 7, STEP = 0.125, WIDE = 57, SIDE = (2 * LAT_M) / (WIDE - 1), roads = new Map<string, Road>()
/** Heights over the plane, on a grid along the circuit and across it: waves of every direction, so two lines a metre apart share the long ones and not the short ones. */
export function roadOf(c: Circuit, seed: number): Road {
  const key = `${c.length} ${c.corners} ${seed}`, had = roads.get(key)
  if (had) return had
  const r = dice(seed ^ 0x60ad), n = Math.round(c.length / STEP), z = new Float32Array(n * WIDE), WAVES = 360, lo = Math.log(1 / 40), hi = Math.log(1 / 0.6)
  // Of one line's spectrum G n0² / n², one-sided, the surface has c / k³ with 4 c = G n0²; for G = 1e-6.
  const c0 = (1e-6 * 0.01) / 4, waves = Array.from({ length: WAVES }, (_, i) => { const du = (hi - lo) / WAVES, k = Math.exp(lo + (i + r.u()) * du), a = Math.sqrt(2 * 2 * Math.PI * c0 * (1 / k) * du), w = 2 * Math.PI * r.u(); return [2 * Math.PI * k * Math.cos(w), 2 * Math.PI * k * Math.sin(w), 2 * Math.PI * r.u(), a] as const })
  for (let i = 0; i < n; i++) {
    const p = (i * STEP) / DS, j = Math.floor(p), u = p - j, h = c.head[j]!, x = c.x[j]! + (c.x[j + 1]! - c.x[j]!) * u, y = c.y[j]! + (c.y[j + 1]! - c.y[j]!) * u, sx = -Math.sin(h) * SIDE, sy = Math.cos(h) * SIDE
    for (const [kx, ky, ph, a] of waves) {
      // By a recurrence across the road: a sine for every point of the grid would take seconds.
      let s = Math.sin(kx * (x - (LAT_M / SIDE) * sx) + ky * (y - (LAT_M / SIDE) * sy) + ph), co = Math.cos(kx * (x - (LAT_M / SIDE) * sx) + ky * (y - (LAT_M / SIDE) * sy) + ph)
      const d = kx * sx + ky * sy, sd = Math.sin(d), cd = Math.cos(d)
      for (let q = 0, o = i * WIDE; q < WIDE; q++, o++) { z[o]! += a * s; const t = s * cd + co * sd; co = co * cd - s * sd; s = t }
    }
  }
  const road = { n, z }
  roads.set(key, road)
  return road
}
function height({ n, z }: Road, s: number, off: number): number {
  const p = s / STEP, i = Math.floor(p), u = p - i, q = Math.min(WIDE - 1.001, Math.max(0, (off + LAT_M) / SIDE)), k = Math.floor(q), w = q - k
  const at = (j: number) => { const o = (((i + j) % n) + n) % n * WIDE + k; return z[o]! * (1 - w) + z[o + 1]! * w }, a = at(-1), b = at(0), c = at(1), d = at(2)
  return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

const smooth = (v: Float64Array, w: number): Float64Array => { const n = v.length, sum = new Float64Array(n + 1), h = w >> 1; for (let i = 0; i < n; i++) sum[i + 1] = sum[i]! + v[i]!; return v.map((_, i) => { const a = Math.max(0, i - h), b = Math.min(n, i + h + 1); return (sum[b]! - sum[a]!) / (b - a) }) }
const rate = (v: Float64Array): Float64Array => v.map((_, i) => ((v[Math.min(v.length - 1, i + 1)]! - v[Math.max(0, i - 1)]!) * HZ) / 2)
/** What wanders and comes back: σ, and the seconds it remembers. */
const ou = (r: ReturnType<typeof dice>, n: number, sd: number, s: number): Float64Array => { const k = Math.exp(-1 / HZ / s), e = sd * Math.sqrt(1 - k * k), o = new Float64Array(n); let v = r.n(sd); for (let i = 0; i < n; i++) o[i] = v = k * v + r.n(e); return o }
/** A mass on a spring over what moves. */
function carried(a: Float64Array, hz: number, damp: number): Float64Array {
  const w = 2 * Math.PI * hz, dt = 1 / HZ, o = new Float64Array(a.length)
  let x = 0, v = 0   // against the base
  for (let i = 0; i < a.length; i++) { const f = -a[i]! - 2 * damp * w * v - w * w * x; v += f * dt; x += v * dt; o[i] = -2 * damp * w * v - w * w * x }
  return o
}
type M3 = readonly (readonly [number, number, number])[]
const turn = (axis: 0 | 1 | 2, a: number): M3 => { const c = Math.cos(a), s = Math.sin(a); return axis === 0 ? [[1, 0, 0], [0, c, s], [0, -s, c]] : axis === 1 ? [[c, 0, -s], [0, 1, 0], [s, 0, c]] : [[c, s, 0], [-s, c, 0], [0, 0, 1]] }
const by = (m: M3, v: readonly number[]): [number, number, number] => [0, 1, 2].map((i) => m[i]![0] * v[0]! + m[i]![1] * v[1]! + m[i]![2] * v[2]!) as [number, number, number]

/** The recording's own: `seed` is the driver's and the camera's. Times are the drive's. */
export function sensed(d: Driven, seed: number, road: Road, { mount, rough, knocked = false, gone = 0 }: Sensing): Imu & { accl: ImuColumns } {
  const r = dice(seed ^ 0x9907), c = d.circuit, m = c.bend.length, n = Math.floor((d.t[d.t.length - 1]! - 0.2) * HZ), how = HOW[mount], high = Math.sqrt(rough), col = () => new Float64Array(n), t = col()
  const slip0 = (3 + 2 * r.u()) * D2R, gain = how.into * (1 + r.n(0.3)), lead = how.lead * (1 + r.n(0.2)), geared = r.u() < 0.5 ? 10 : 4.5   // Hz of the engine for each m/s: one gear
  const v = col(), nose = col(), side = col(), z = col(), dip = col(), bank = col()
  const noise = ou(r, n, 1.2 * D2R, 0.6)
  // A slip and a gain of each corner's own on each lap; one pass in twenty slides.
  const passes = (d.laps + 2) * c.corners, own = Array.from({ length: passes }, () => ({ slip: 1 + r.n(0.3), slide: r.u() < 0.05 ? (5 + 8 * r.u()) * D2R * Math.sign(r.u() - 0.3) : 0, at: 0.3 + 0.5 * r.u(), into: 1 + r.n(0.15), lead: r.n(0.1) }))
  const slid = col()
  for (let i = 0, j = 0; i < n; i++) {
    t[i] = i / HZ
    while (d.t[j + 1]! < t[i]!) j++
    const u = (t[i]! - d.t[j]!) / (d.t[j + 1]! - d.t[j]!), q = j % m, off = d.off[j]! + (d.off[j + 1]! - d.off[j]!) * u, s = (q + u) * DS, sp = d.v[j]! + (d.v[j + 1]! - d.v[j]!) * u, b = c.bend[q]!, p = own[Math.min(passes - 1, Math.floor(j / m) * c.corners + c.near[q]!)]!
    v[i] = sp
    const kap = b / (1 - b * off), ay = sp * sp * kap
    side[i] = ay
    nose[i] = c.head[q]! + (c.head[q + 1]! - c.head[q]!) * u + 2 * Math.PI * Math.sign(c.head[m]!) * Math.floor(j / m) + Math.atan2(d.off[j + 1]! - d.off[j]!, (1 - b * off) * DS) + slip0 * p.slip * (ay / (1.6 * G))
    if (p.slide && Math.abs(kap) > 0.02) slid[i] = p.slide
    // Four wheels, 1.05 m apart along the kart and 1.1 across it.
    let h = 0, front = 0, left = 0
    for (const [f, l] of [[0.52, 0.55], [0.52, -0.55], [-0.52, 0.55], [-0.52, -0.55]] as const) { const y = (height(road, s + f, off + l) * high) / 4; h += y; front += y / f; left += y / l }
    z[i] = h; dip[i] = -front; bank[i] = left
  }
  const yawed = smooth(nose.map((h, i) => h + noise[i]!), 41), slide = smooth(smooth(slid, 81), 61), yaw = rate(yawed.map((h, i) => h + slide[i]!)), ax = smooth(rate(v), 31), ay = smooth(side, 31)
  // A tyre stands on some 0.1 m of road, and has no more under it to spring on: the kart has no other springs.
  const jolt = smooth(rate(rate(smooth(z, 5))), 5), up = how.at ? carried(jolt, how.at, how.damp) : jolt
  const tips = [dip, bank].map((x) => smooth(rate(smooth(x, 5)), 5))
  const body = smooth(ou(r, n, how.bodyMs2 * 1.6, 0.05), 9), slow = smooth(body, 201)
  // The head, against the kart: into the bend, sooner than the kart turns; its own sway; a look aside every 20 s or so.
  const aside = smooth(ou(r, n, how.sway * D2R, 0.5), 41), head = smooth(col().map((_, i) => { const k = Math.min(n - 1, i + Math.round(lead * HZ)); return gain * yaw[k]! }), 81), look = col()
  if (mount === 'helmet') for (let at = 5; at < n / HZ; at += 5 + 30 * r.u()) { const a = r.n(18) * D2R, w = 0.3 + 0.5 * r.u(); for (let i = Math.max(0, Math.floor((at - 2) * HZ)); i < Math.min(n, (at + 2) * HZ); i++) look[i]! += a * Math.exp(-(((i / HZ - at) / w) ** 2)) }
  const about = head.map((h, i) => h + aside[i]! + look[i]!), nod = ou(r, n, (how.at ? 3 : 0.2) * D2R, 1.5), roll = ou(r, n, (how.at ? 3 : 0.2) * D2R, 1.5).map((x, i) => smoothRoll(how.at, ay[i]!) + x), wh = rate(about), rides = how.at ? (mount === 'chest' ? 0.3 : 0) : 1, wn = rate(smooth(nod, 41)).map((w, i) => w + rides * tips[0]![i]!), wr = rate(smooth(roll, 41)).map((w, i) => w + rides * tips[1]![i]!)
  // The engine and the frame's own noise, at 200 a second; over 100 Hz a filter leaves a third, folded back.
  const buzzed = [0, 1, 2].map(() => 6.28 * r.u()), pow = how.buzz * (8 + 6 * r.u())
  let ph = 0
  // The sensor: Bosch's figures for the parts of this kind.
  const biasW = [0, 1, 2].map(() => r.n(0.25) * D2R), biasA = [0, 1, 2].map(() => r.n(0.01) * G), warmW = [0, 1, 2].map(() => r.n(0.02) * D2R), warmA = [0, 1, 2].map(() => r.n(0.00025) * G), scale = [0, 1, 2].map(() => 1 + r.n(0.004)), hot = 20 + 15 * r.u()
  const put = (a: number): M3[] => [turn(2, r.n(10) * D2R * a), turn(1, r.n(12) * D2R * a), turn(0, r.n(5) * D2R * a)], first = put(1), knock = put(0.7), at = knocked ? (0.3 + 0.4 * r.u()) * n : n, from = gone ? 0.5 * n : n
  const out = { gyro: { t, x: col(), y: col(), z: col() }, accl: { t, x: col(), y: col(), z: col() }, grav: { t, x: col(), y: col(), z: col() } }, tilt = [ou(r, n, 0.8 * D2R, 4), ou(r, n, 0.8 * D2R, 4)] as const
  const xyz = ['x', 'y', 'z'] as const
  for (let i = 0; i < n; i++) {
    const f = geared * v[i]!, left = f > 100 ? 0.33 : 1, warm = hot * (1 - Math.exp(-i / HZ / 600)), rel = [turn(2, about[i]!), turn(1, nod[i]!), turn(0, roll[i]!)]
    ph += (2 * Math.PI * f) / HZ
    let force: readonly number[] = [ax[i]!, ay[i]!, G + up[i]! + body[i]! - slow[i]!], spin: readonly number[] = [0, 0, yaw[i]!], over: readonly number[] = [tilt[0][i]! - (0.03 * ax[i]!) / G, tilt[1][i]! - (0.03 * ay[i]!) / G, 1]
    for (const x of rel) { force = by(x, force); spin = by(x, spin); over = by(x, over) }
    spin = [spin[0]! + wr[i]!, spin[1]! + wn[i]!, spin[2]! + wh[i]!]
    force = force.map((a, k) => a + left * pow * Math.sin(ph + buzzed[k]!) + r.n(2.5 * how.buzz + 0.15))
    spin = spin.map((w, k) => w + 0.02 * left * pow * Math.sin(ph + 1 + buzzed[k]!) + r.n(0.04 * how.buzz))
    for (const x of first) { force = by(x, force); spin = by(x, spin); over = by(x, over) }
    if (i >= at) for (const x of knock) { force = by(x, force); spin = by(x, spin); over = by(x, over) }
    const long = Math.hypot(...over), dead = i >= from && i < from + gone * HZ
    // As a GoPro that stands writes them, ORIN ZXY: up, right, along the lens.
    const [f3, w3, u3] = [force, spin, over].map(([along, left, high]) => [high!, -left!, along!]) as [number[], number[], number[]]
    xyz.forEach((k, q) => {
      out.accl[k][i] = dead ? 0 : Math.round((scale[q]! * f3[q]! + biasA[q]! + warmA[q]! * warm + r.n(0.00016 * G * 10)) * 417) / 417
      out.gyro[k][i] = dead ? 0 : Math.round((scale[q]! * w3[q]! + biasW[q]! + warmW[q]! * warm + r.n(0.008 * D2R * 10)) * 939) / 939
    })
    // GRAV has the elements in another order (analysis/lag.ts GRAV_PERM).
    out.grav.y[i] = u3[0]! / long; out.grav.x[i] = u3[1]! / long; out.grav.z[i] = u3[2]! / long
  }
  return out
}
/** A body leans out of a bend, rad. */
const smoothRoll = (soft: number, ay: number): number => (soft ? (-0.05 * ay) / G : 0)
