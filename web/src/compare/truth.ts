// Laps whose truth is known (WEB-241), to measure what one corner's figure is worth. A circuit, drivers who take it by their own
// line at their own speeds, and a receiver with the defects of a GoPro's: the desktop's synthetic recording (studio/dev/synth_gopro.py,
// its circuit, its noise), in memory and at both rates. What comes out is a recording as the page reads one, so that
// the laps go the page's whole way: gate, smoothing, core, crossing, telemetry. Not on any page: compare/part_check.ts reads it.

import type { RawTelemetry } from '../contracts'
import type { RawExtras } from '../analysis/index'
import type { TrackSeed } from '../analysis/track'

const DS = 0.5, G = 9.80665, D2R = Math.PI / 180
/** A straight in metres, or a corner: degrees (+ left) and radius. */
export type Leg = readonly [number] | readonly [number, number]
export const TRACKS: Record<'club' | 'fast' | 'tight', readonly Leg[]> = {
  // synth_gopro.LAYOUT: 971 m, corners of 12 to 26 m radius.
  club: [[230], [-100, 15], [60], [-60, 24], [150], [50, 22], [60], [-90, 18], [120], [-130, 12], [80], [70, 26], [70], [-100, 24]],
  // Longer, with two sweepers, a kink and two hairpins.
  fast: [[300], [-70, 55], [90], [-110, 30], [170], [35, 60], [120], [-160, 11], [60], [85, 20], [70], [-140, 38]],
  // Three hairpins, at 40 to 55 km/h.
  tight: [[250], [-175, 14], [120], [85, 30], [80], [-160, 9], [90], [60, 20], [60], [-170, 18]],
}

export function dice(seed: number) {
  let a = seed >>> 0
  const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { u, n: (sd = 1) => sd * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }
}
type Dice = ReturnType<typeof dice>

export interface Circuit { length: number; x: Float64Array; y: Float64Array; head: Float64Array; bend: Float64Array; /** The nearest corner to each step. */ near: Uint8Array; corners: number }
export function circuitOf(legs: readonly Leg[]): Circuit {
  const plan = legs.map((l) => [...l]), smooth = Math.round(10 / DS) | 1
  const bends = () => {
    const k: number[] = [], id: number[] = []
    let c = 0
    for (const l of plan) {
      const turn = l.length > 1 ? l[0]! * D2R : 0, n = Math.round((l.length > 1 ? Math.abs(turn) * l[1]! : l[0]!) / DS)
      for (let i = 0; i < n; i++) { k.push(turn / (n * DS)); id.push(l.length > 1 ? c : 255) }
      if (l.length > 1) c++
    }
    const n = k.length, half = smooth >> 1
    return { id, bend: Float64Array.from(k, (_, i) => { let s = 0; for (let j = -half; j <= half; j++) s += k[(i + j + n) % n]!; return s / smooth }) }
  }
  const run = (bend: Float64Array) => {
    const n = bend.length, x = new Float64Array(n + 1), y = new Float64Array(n + 1), head = new Float64Array(n + 1)
    for (let i = 0; i < n; i++) { const m = head[i]! + (bend[i]! * DS) / 2; head[i + 1] = head[i]! + bend[i]! * DS; x[i + 1] = x[i]! + Math.cos(m) * DS; y[i + 1] = y[i]! + Math.sin(m) * DS }
    return { x, y, head, n }
  }
  // Two straights are made as long as the loop needs to close: the first, and the first that is not along it.
  const other = 2, h = plan[1]![0]! * D2R
  for (let k = 0; k < 4; k++) { const { x, y, n } = run(bends().bend), b = -y[n]! / Math.sin(h); plan[other]![0]! += b; plan[0]![0]! += -x[n]! - b * Math.cos(h) }
  const { bend, id } = bends(), { x, y, head, n } = run(bend)
  for (let i = 0; i <= n; i++) { const f = i / n; x[i]! -= x[n]! * f; y[i]! -= y[n]! * f }
  const near = new Uint8Array(n)
  for (let i = 0; i < n; i++) for (let j = 0; ; j++) { const a = id[(i + j) % n]!, b = id[(i - j + n) % n]!; if (a !== 255 || b !== 255) { near[i] = a !== 255 ? a : b; break } }
  return { length: n * DS, x, y, head, bend, near, corners: Math.max(...near) + 1 }
}

/** One recording's true motion: where the kart was along the circuit (metres since the line of the circuit's own start) and when. */
export interface Driven { circuit: Circuit; t: Float64Array; v: Float64Array; off: Float64Array; laps: number }
export interface Driver { pace: number; brake: number; lineM: number; /** How far, about, this driver goes out before a corner and in at its apex, each corner by a figure of its own (WEB-269): 0, not at all. */ swingM?: number; /** Of each lap, the lap before the first one too, how quick it is as a whole (WEB-319): 1, as the driver is. */ laps?: readonly number[]; /** And how quick through its corners alone, on its tyres: 1. */ tyres?: readonly number[]; /** How far a corner differs from lap to lap: 1, by some 0.05 s. */ wobble?: number; /** How far the line itself does, σ in metres (SRV-34): 0.25. */ roadM?: number;
  /** SRV-103: what is driven: how fast at the most and how it pulls, m/s and m/s²; a kart. */ car?: { topMs: number; pull: number }; /** How much of its grip lap `k` (the lap before the first is 0) has in corner `q`: 1. */ at?: (k: number, q: number) => number; /** Where it comes to a stand, metres along, all laps counted on, and for how long. */ stands?: readonly (readonly [m: number, s: number])[] }
const smoothLoop = (r: Dice, terms: number) => { const w = Array.from({ length: terms }, () => [r.n(), r.u() * 2 * Math.PI] as const), s = Math.sqrt(terms / 2); return (f: number) => w.reduce((a, [k, p], i) => a + k * Math.sin(2 * Math.PI * (i + 1) * f + p), 0) / s }
/** Out, in, out: each corner taken with a swing and an apex of this driver's own, metres to the left of the circuit's line. */
function swingOf(c: Circuit, seed: number, swingM: number): Float64Array {
  const n = c.bend.length, out = new Float64Array(n), r = dice(seed ^ 0x2f6e2b1)
  for (let q = 0; q < c.corners && swingM; q++) {
    let turn = 0, mid = 0, long = 0
    for (let i = 0; i < n; i++) if (c.near[i] === q && Math.abs(c.bend[i]!) > 0.005) { turn += c.bend[i]!; mid += i; long++ }
    if (!long) continue   // a corner that another layout does without (layoutTruth.ts)
    const amp = Math.sign(turn) * Math.max(0, swingM * (1 + r.n(0.6))), at = mid / long + r.n(6 / DS), w = long / 2 + 8 / DS
    for (let i = 0; i < n; i++) { const u = (((i - at) % n) + 1.5 * n) % n - n / 2; out[i]! += amp * (1.8 * Math.exp(-((u / w) ** 2)) - 0.9 * Math.exp(-((u / (2.2 * w)) ** 2))) }
  }
  return out
}
export function driveOf(c: Circuit, seed: number, { pace: usual, brake, lineM, swingM = 0, laps: whole = [], tyres = [], wobble = 1, roadM = 0.25, car = { topMs: 27.8, pull: 4.4 }, at = () => 1, stands = [] }: Driver, laps: number): Driven {
  const r = dice(seed), n = c.bend.length, all = n * (laps + 2), swing = swingOf(c, seed, swingM), own = smoothLoop(r, 7), feel = Array.from({ length: c.corners }, () => r.n(0.02))
  const out = Math.min(5, Math.max(3, 3 * roadM)), v = new Float64Array(all + 1), off = new Float64Array(all + 1), stop = new Float64Array(all + 1), step = new Float64Array(all)
  for (let k = 0; k < laps + 2; k++) {
    // A lap differs from the last by its grip and braking in each corner, and by a quarter of a metre of line, or as much as is asked.
    const wob = smoothLoop(r, 5), pace = usual * (whole[k] ?? 1), grip = feel.map((f) => 1 + f + r.n(0.025 * wobble)), firm = feel.map(() => Math.min(1.1, Math.max(0.85, 1 + r.n(0.06)))), form = 1 + r.n(0.004)
    for (let i = 0; i < n; i++) {
      const j = k * n + i, q = c.near[i]!, fade = Math.min(1, i / 40, (n - i) / 40)   // the laps' lines meet, so that a kart does not jump
      off[j] = Math.max(-out, Math.min(out, lineM * own(i / n) + swing[i]! + fade * roadM * wob(i / n)))
      v[j] = Math.min(car.topMs * pace, Math.sqrt((1.6 * G * grip[q]! * at(k, q) * form * (pace * (tyres[k] ?? 1)) ** 2) / Math.max(1e-9, Math.abs(c.bend[i]!) / (1 - c.bend[i]! * off[j]!))))
      stop[j] = 1.15 * G * firm[q]! * brake
    }
  }
  off[all] = off[all - 1]!; v[all] = v[all - 1]!
  const waits = new Map(stands.map(([m, s]) => [Math.round(m / DS), s]))
  for (const j of waits.keys()) v[j] = 0.2
  for (let i = 0; i < all; i++) { const pace = usual * (whole[Math.floor(i / n)] ?? 1); step[i] = Math.hypot((1 - c.bend[i % n]! * off[i]!) * DS, off[i + 1]! - off[i]!); v[i + 1] = Math.min(v[i + 1]!, Math.sqrt(v[i]! ** 2 + 2 * car.pull * pace * Math.max(0, 1 - (v[i]! / ((car.topMs + 0.7) * pace)) ** 2) * step[i]!)) }
  for (let i = all - 1; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * stop[i]! * step[i]!))
  const t = new Float64Array(all + 1)
  for (let i = 0; i < all; i++) t[i + 1] = t[i]! + (2 * step[i]!) / (v[i]! + v[i + 1]!) + (waits.get(i) ?? 0)
  return { circuit: c, t, v, off, laps }
}
const find = (a: Float64Array, x: number): number => { let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m]! <= x) lo = m; else hi = m } return lo }
/** How fast it was then, m/s. */
export const speedAt = (d: Driven, t: number): number => { const i = find(d.t, t); return d.v[i]! + ((d.v[i + 1]! - d.v[i]!) * (t - d.t[i]!)) / (d.t[i + 1]! - d.t[i]!) }
/** When the kart was `s` metres along, all laps counted on. */
export const timeAt = (d: Driven, s: number): number => { const p = Math.min(d.t.length - 1.001, Math.max(0, s / DS)), i = Math.floor(p); return d.t[i]! + (d.t[i + 1]! - d.t[i]!) * (p - i) }
/** The inverse: metres along, all laps counted on. */
export const placeAt = (d: Driven, t: number): number => { const i = find(d.t, t); return DS * (i + (t - d.t[i]!) / (d.t[i + 1]! - d.t[i]!)) }

export interface Receiver {
  gps: 'GPS9' | 'GPS5'
  /** The desktop's scale: 1.9 is its cleanest real recording, 4.0 the middle one (docs/ACCURACY.md, "What the 0.07 s step covers"). */
  noise: number
  /** How long the drift remembers itself. */
  driftS: number
  /** Fixes are filed this late against the picture: the same for a whole recording, so in no time of a lap. */
  lagS: number
  /** WEB-354: the speed of a fix is of so long before its place, and that comes and goes by `wanderS` (σ, over a minute), as on a real recording. */
  lateS?: number
  wanderS?: number
  /** SRV-63: and it falls short of the kart's in every so many of the slow corners (under 16 m/s), by up to this share, as on that recording. */
  dip?: number
  /** SRV-34: all fixes are off by so much more, σ in metres east and north, that comes and goes over `driftS`: a receiver that calls every fix good and is not. */
  roamM?: number
  /** And what its page says of that with each lap (LapTrace.openMs). */
  openMs?: number
  /** WEB-285: another logger's, that many fixes a second; and what its file makes of them (demux/logger_check.ts). */
  hz?: number
  through?: (raw: RawTelemetry & RawExtras) => RawTelemetry & RawExtras
}
const LAT0 = 47, LON0 = -32, M_LAT = 111_170, M_LON = 76_050
const degrees = (x: number, y: number): [number, number] => [LAT0 + y / M_LAT, LON0 + x / M_LON]
/** The circuit as a track that is saved: its line across the first straight, the same for every recording; `onM`: moved so far on. */
export const seedOf = (c: Circuit, onM = 0): TrackSeed => {
  const i = Math.round((170 + onM) / DS), mid = (a: Float64Array) => (Math.min(...a) + Math.max(...a)) / 2
  const at = (side: number) => degrees(c.x[i]! - Math.sin(c.head[i]!) * side, c.y[i]! + Math.cos(c.head[i]!) * side)
  return { name: 'Truth', centroid: degrees(mid(c.x), mid(c.y)), start: [at(-12), at(12)] }
}

export function recorded(d: Driven, seed: number, { gps, noise, driftS, lagS, lateS = 0, wanderS = 0, dip = 0, roamM = 0, hz = gps === 'GPS9' ? 10 : 18.2, through = (raw) => raw }: Receiver): RawTelemetry & RawExtras {
  const r = dice(seed ^ 0x5bd1e995), n = Math.floor((d.t[d.t.length - 1]! - 0.1) * hz), c = d.circuit, m = c.bend.length
  const rho = Math.exp(-1 / hz / driftS), slow = (sd: number) => { let v = r.n(sd); return () => (v = rho * v + r.n(sd * Math.sqrt(1 - rho * rho))) }
  const dx = slow(0.35), dy = slow(0.35), dd = slow(0.12), col = () => new Float64Array(n)
  const t = col(), lat = col(), lon = col(), alt = col().fill(31), speed = col(), speed3d = col(), gpsMs = col(), dop = new Float32Array(n), fix = new Uint8Array(n)
  const r2 = dice(seed ^ 0x354), keep = Math.exp(-1 / hz / 60), r3 = dice(seed ^ 0x34), roam = [r3.n(roamM), r3.n(roamM)]
  let late = r2.n(wanderS)
  /** Which: by the lap and the corner, half of them. */
  const dips = (w: number): number => (dip ? (dice(seed + 31 * Math.floor(w / m) + 7 * c.near[w % m]!).u() < 0.5 ? 1 : 0) : 0)
  for (let k = 0; k < n; k++) {
    late = keep * late + r2.n(wanderS * Math.sqrt(1 - keep * keep))
    const at = 0.037 + k / hz, s = placeAt(d, at) / DS, i = Math.floor(s), f = s - i, j = i % m, off = d.off[i]! + (d.off[i + 1]! - d.off[i]!) * f
    const px = c.x[j]! + (c.x[j + 1]! - c.x[j]!) * f, py = c.y[j]! + (c.y[j + 1]! - c.y[j]!) * f, h = c.head[j]! + (c.head[j + 1]! - c.head[j]!) * f
    const q = Math.min(2.5, Math.max(0.8, 1.1 + dd())), by = (noise * q) / 1.1, was = lateS || wanderS ? placeAt(d, Math.max(0, at - Math.max(0, lateS + late))) / DS : s, w = Math.floor(was), real = d.v[w]! + (d.v[w + 1]! - d.v[w]!) * (was - w), v = real * (1 - Math.min(dip, Math.max(0, (16 - real) / 8)) * (dips(w)))
    if (roamM) for (const a of [0, 1]) roam[a] = rho * roam[a]! + r3.n(roamM * Math.sqrt(1 - rho * rho))
    const [la, lo] = degrees(px - Math.sin(h) * off + (dx() + r.n(0.3)) * by + roam[0]!, py + Math.cos(h) * off + (dy() + r.n(0.3)) * by + roam[1]!)
    t[k] = at; lat[k] = Math.round(la * 1e7) / 1e7; lon[k] = Math.round(lo * 1e7) / 1e7
    speed[k] = Math.max(0, v + r.n(0.06 * noise)); speed3d[k] = Math.max(0, v + r.n(0.08 * noise)); dop[k] = q; fix[k] = 3
    gpsMs[k] = Math.round(1.8e12 + 1000 * (at - 0.037))
  }
  if (gps === 'GPS5') {
    // No clock of its own: a packet a second, cut up to a tenth of a second late, its fixes spread evenly over it. That puts a fix
    // 28 ms from its place (docs/ACCURACY.md, "True-clock timing", measured on real files).
    gpsMs.fill(0); dop.fill(-1); fix.fill(255)
    const pack = 1.001
    for (let k = 0, p = 0; k < n; p++) { const cut = (p + 1) * pack - r.u() * 0.1; let e = k; while (e < n && 0.037 + e / hz < cut) e++; if (e === k) e++; const whole = e < n ? e - k : Math.max(e - k, 18); for (let i = k; i < e; i++) t[i] = pack * (p + (i - k) / whole); k = e }
  }
  const end = t[n - 1]! + 1
  return through({ t, mediaT: t.map((v) => v + lagS), lat, lon, alt, speed, speed3d, gpsMs, dop, fix, chapterFirstIdx: Uint32Array.of(0), chapterMediaStartS: Float64Array.of(0), chapterDurationS: Float64Array.of(end), camera: '', gps })
}
