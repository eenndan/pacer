// The sample content of the local build (WEB-98): invented people on invented tracks, generated
// from a seed. Nothing here comes from a recording, a real circuit or a real person — the outlines
// are polygons typed below with their corners rounded, and every speed trace is a point mass driven
// round one of them. The same seed gives the same world, to the last digit (check.mjs).

import type { Comment, Conditions, KartType, LapPost, LapSetup, LapTelemetry, SessionLap, Track, User, VehicleClass } from './contracts'
import { TELEMETRY_N, alongLap, makeTrace, rankLaps, sectorsOf, TRACE_N } from './maths'

export const SEED = 98
/** When the newest sample lap was shared, unless a page says when (sampleEpoch.ts): a fixed date, so that the content can be checked. */
export const NEWEST = Date.UTC(2026, 11, 20, 17, 30)
export const POSTS = 90
/** The laps of the season before those (WEB-112, WEB-207): each driver once at each track their class goes to, over the fourteen months
 *  before, so that "this month", "this year" and "all time" are three different tables and most records have a history. */
export const SEASON = 120

/** mulberry32: 32 bits of state, uniform in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- tracks ------------------------------------------------------------------------------------

type P = readonly [number, number]
/** A polygon in metres and the radius of each corner; lap direction is the order typed. */
interface Shape { id: string; name: string; country: string; pts: readonly (readonly [number, number, number])[] }

const SHAPES: readonly Shape[] = [
  { id: 'quillmere', name: 'Quillmere Park', country: 'Norvane',
    pts: [[0, 0, 22], [250, 0, 16], [290, 90, 14], [205, 75, 11], [190, 150, 18], [95, 160, 13], [110, 80, 12], [15, 95, 18]] },
  { id: 'dustbowl-nine', name: 'Dustbowl Nine', country: 'Eastmarch',
    pts: [[0, 0, 15], [150, -25, 26], [310, 20, 15], [285, 85, 12], [175, 55, 14], [160, 125, 11], [270, 150, 13], [240, 205, 15], [60, 190, 20], [45, 90, 12], [-35, 70, 14]] },
  { id: 'marrow-bay', name: 'Marrow Bay Ring', country: 'Calder Isles',
    pts: [[0, 0, 30], [200, -40, 34], [330, 40, 20], [290, 130, 16], [215, 95, 18], [150, 170, 14], [60, 120, 16], [-40, 130, 17]] },
  { id: 'tinder-hollow', name: 'Tinder Hollow', country: 'Norvane',
    pts: [[0, 0, 12], [140, 0, 10], [150, 60, 9], [90, 55, 9], [80, 110, 10], [165, 120, 11], [155, 175, 12], [10, 165, 12], [35, 85, 13]] },
  // WEB-207: six more, each with a place of its own (world/looks.ts).
  { id: 'lantern-yard', name: 'Lantern Yard', country: 'Eastmarch',
    pts: [[0, 0, 8], [130, 0, 8], [135, 31, 7], [68, 29, 6.5], [66, 55, 6.5], [135, 60, 8], [132, 91, 8], [26, 94, 8], [21, 62, 7], [43, 55, 7], [38, 28, 7], [0, 31, 8]] },
  { id: 'gantry-harbour', name: 'Gantry Harbour', country: 'Calder Isles',
    pts: [[0, 0, 14], [230, 0, 13], [230, 60, 12], [150, 64, 11], [150, 118, 12], [262, 122, 13], [258, 190, 14], [70, 186, 14], [66, 110, 10], [20, 104, 10], [-30, 60, 14]] },
  { id: 'sallow-fen', name: 'Sallow Fen', country: 'Norvane',
    pts: [[0, 0, 28], [260, -30, 26], [360, 50, 22], [300, 130, 22], [190, 90, 20], [110, 150, 18], [190, 230, 20], [60, 260, 22], [-30, 170, 18], [20, 90, 18], [-60, 50, 18]] },
  { id: 'corrie-pass', name: 'Corrie Pass', country: 'Skaldmark',
    pts: [[0, 0, 13], [210, 20, 12], [220, 60, 9], [60, 50, 9], [55, 90, 9], [235, 105, 9], [240, 150, 11], [120, 150, 12], [90, 210, 14], [0, 190, 14], [-30, 90, 20]] },
  { id: 'hangar-six', name: 'Hangar Six', country: 'Eastmarch',
    pts: [[0, 0, 18], [330, 0, 13], [342, 48, 11], [180, 60, 15], [170, 120, 13], [320, 130, 15], [295, 195, 16], [40, 180, 16], [60, 90, 13], [-20, 70, 14]] },
  { id: 'cinder-point', name: 'Cinder Point', country: 'Skaldmark',
    pts: [[0, 0, 15], [130, -60, 17], [250, -10, 13], [210, 60, 10], [290, 110, 12], [230, 180, 13], [160, 110, 9], [90, 180, 12], [10, 150, 13], [70, 70, 10], [-40, 60, 11]] },
]

/** The polygon with each corner replaced by an arc, as a dense closed line from the middle of its
 *  first side (the start line), resampled to `n` equal steps. */
function outlineOf(s: Shape, n: number): { line: P[]; lengthM: number } {
  const m = s.pts.length
  const dense: P[] = []
  const at = (i: number) => s.pts[((i % m) + m) % m]!
  const a0 = at(0), a1 = at(1)
  const start: P = [(a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2]
  dense.push(start)
  for (let k = 1; k <= m; k++) {
    const [px, py] = at(k - 1), [x, y, r] = at(k), [nx, ny] = at(k + 1)
    const il = Math.hypot(px - x, py - y), ol = Math.hypot(nx - x, ny - y)
    const u: P = [(px - x) / il, (py - y) / il], w: P = [(nx - x) / ol, (ny - y) / ol]
    const half = Math.acos(Math.max(-1, Math.min(1, u[0] * w[0] + u[1] * w[1]))) / 2
    const cut = Math.min((1.7 * r) / Math.tan(half), 0.48 * il, 0.48 * ol)
    const rad = cut * Math.tan(half)
    const bis: P = [u[0] + w[0], u[1] + w[1]], bl = Math.hypot(...bis), cd = rad / Math.sin(half)
    const c: P = [x + (bis[0] / bl) * cd, y + (bis[1] / bl) * cd]
    const from = Math.atan2(y + u[1] * cut - c[1], x + u[0] * cut - c[0])
    let sweep = Math.atan2(y + w[1] * cut - c[1], x + w[0] * cut - c[0]) - from
    if (sweep > Math.PI) sweep -= 2 * Math.PI
    if (sweep < -Math.PI) sweep += 2 * Math.PI
    for (let j = 0; j <= 24; j++) dense.push([c[0] + rad * Math.cos(from + (sweep * j) / 24), c[1] + rad * Math.sin(from + (sweep * j) / 24)])
  }
  dense.push(start)
  const d = [0]
  for (let i = 1; i < dense.length; i++) d.push(d[i - 1]! + Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]))
  const lengthM = d[d.length - 1]!
  const line: P[] = []
  let j = 0
  for (let i = 0; i < n; i++) {
    const q = (lengthM * i) / n
    while (d[j + 1]! < q) j++
    const f = (q - d[j]!) / (d[j + 1]! - d[j]! || 1)
    line.push([dense[j]![0] + (dense[j + 1]![0] - dense[j]![0]) * f, dense[j]![1] + (dense[j + 1]![1] - dense[j]![1]) * f])
  }
  return { line, lengthM }
}

// ---- driving one lap ---------------------------------------------------------------------------

/** What a class can do: top speed (m/s), cornering, drive and braking (m/s²). Invented figures. */
const KIT: Record<string, { v: number; lat: number; acc: number; brk: number }> = {
  Rental: { v: 19, lat: 12, acc: 2.3, brk: 6 },
  Junior: { v: 25, lat: 16, acc: 3.2, brk: 8.5 },
  Senior: { v: 30, lat: 19, acc: 4.2, brk: 10 },
  Shifter: { v: 37, lat: 21, acc: 6.2, brk: 12 },
}
const GRIP: Record<Conditions, number> = { Dry: 1, Damp: 0.84, Wet: 0.68 }
const GRID = 360

/** The sine and cosine of 1, 2, … 9 turns at each step of the grid: a wobble is sums of these, not 5 000 sines a lap. */
const TERMS = 9
const waves = (f: (a: number) => number) => Array.from({ length: TERMS }, (_, k) => Float64Array.from({ length: GRID }, (_, i) => f(2 * Math.PI * (k + 1) * (i / GRID))))
let SIN: Float64Array[] = [], COS: Float64Array[] = []

/** A smooth closed wobble, about ±1, at each step of the grid. */
function wobble(r: () => number, terms: number): Float64Array {
  if (!SIN.length) { SIN = waves(Math.sin); COS = waves(Math.cos) }
  const out = new Float64Array(GRID)
  for (let k = 0; k < terms; k++) {
    const p = r() * 2 * Math.PI, a = (0.5 + r()) / Math.sqrt(terms), c = a * Math.cos(p), d = a * Math.sin(p), sin = SIN[k]!, cos = COS[k]!
    for (let i = 0; i < GRID; i++) out[i]! += sin[i]! * c + cos[i]! * d
  }
  return out
}

/** What every lap of a track shares: the way across the line at each step, and how sharply it turns there. */
function wayOf({ line, lengthM }: { line: P[]; lengthM: number }) {
  const n = line.length, ds = lengthM / n, nx = new Float64Array(n), ny = new Float64Array(n), bend = new Float64Array(n)
  const at = (i: number) => line[(i + n) % n]!
  for (let i = 0; i < n; i++) {
    const [ax, ay] = at(i - 1), [bx, by] = at(i + 1), l = Math.hypot(bx - ax, by - ay) || 1
    nx[i] = -(by - ay) / l
    ny[i] = (bx - ax) / l
    // The heading's change over ±2 steps of the centre line.
    const [px, py] = at(i - 2), [x, y] = at(i), [qx, qy] = at(i + 2)
    let turn = Math.atan2(qy - y, qx - x) - Math.atan2(y - py, x - px)
    if (turn > Math.PI) turn -= 2 * Math.PI
    if (turn < -Math.PI) turn += 2 * Math.PI
    bend[i] = Math.max(Math.abs(turn) / (2 * ds), 1e-4)
  }
  // The quick way round (WEB-207): wide before a corner, to its inside in the middle, wide again: how far left of the middle, in metres.
  const turned = Float64Array.from(bend, (b, i) => { const [ax, ay] = at(i - 2), [x, y] = at(i), [bx, by] = at(i + 2); return Math.sign((x - ax) * (by - y) - (y - ay) * (bx - x)) * b }), near = soft(turned, 9 / ds), far = soft(turned, 34 / ds)
  const race = soft(Float64Array.from(near, (v, i) => 1.9 * Math.tanh(45 * (v - 1.05 * far[i]!))), 5 / ds)
  // Where a corner is slowest: the sharpest places, no two within 24 m.
  const sharp = Float64Array.from(near, Math.abs), room = Math.round(24 / ds), apexes: number[] = []
  for (const i of Array.from(sharp.keys()).filter((i) => sharp[i]! > 0.02).sort((p, q) => sharp[q]! - sharp[p]!)) if (apexes.every((a) => Math.min((i - a + n) % n, (a - i + n) % n) > room)) apexes.push(i)
  return { line, ds, nx, ny, bend, race, turned: near, apexes }
}
/** The mean of what is within `half` steps, twice, round and round. */
function soft(a: Float64Array, half: number): Float64Array {
  const n = a.length, h = Math.max(1, Math.round(half))
  for (let k = 0; k < 2; k++) { const b = new Float64Array(n); let s = 0; for (let i = -h; i <= h; i++) s += a[(i + n) % n]!; for (let i = 0; i < n; i++) { b[i] = s / (2 * h + 1); s += a[(i + h + 1) % n]! - a[(i - h + n) % n]! } a = b }
  return a
}

/** The middle of a sample track's road and the quick way round it, in the metres of its laps' own traces: what their pictures are drawn on (WEB-207). */
export function middleOf(trackId: string): { x: number[]; y: number[]; off: number[] } | null {
  const s = SHAPES.find((q) => q.id === trackId)
  if (!s) return null
  const { line, nx, ny, race } = wayOf(outlineOf(s, GRID)), mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2, cx = mid(line.map((p, i) => p[0] + nx[i]! * race[i]!)), cy = mid(line.map((p, i) => p[1] + ny[i]! * race[i]!))   // as makeTrace centres a lap
  return { x: line.map((p) => p[0] - cx), y: line.map((p) => p[1] - cy), off: Array.from(race) }
}

/** A flying lap: corner speeds from the line's curvature, joined by what the kit can brake and pull. */
/** What is a driver's own at a track, lap after lap: where they are strong and where they are not, and their way through (WEB-207). */
interface Habit { feel: Float64Array; off: Float64Array; weak: Weak[] }
/** A corner that is not theirs (WEB-272), as real drivers have a few: braking early, too slow in the middle, late on the throttle, or wide of the
 *  apex. `by`: how much of it, about 1. */
interface Weak { at: number; how: 'brake' | 'slow' | 'exit' | 'wide'; by: number }
const HOWS = ['brake', 'slow', 'exit', 'wide'] as const, WEAK = 3
const habitOf = (r: () => number, apexes: readonly number[]): Habit => {
  const feel = wobble(r, 9), off = wobble(r, 7), left = [...apexes], first = Math.floor(r() * HOWS.length)
  return { feel, off, weak: Array.from({ length: Math.min(WEAK, apexes.length - 3) }, (_, k) => ({ at: left.splice(Math.floor(r() * left.length), 1)[0]!, how: HOWS[(first + k) % HOWS.length]!, by: 0.6 + 0.35 * r() })) }
}
/** 1 within `flat` metres of a place, falling to 0 over `fade` more. */
const near = (m: number, flat: number, fade: number): number => { const u = Math.min(1, Math.max(0, (Math.abs(m) - flat) / fade)); return 1 - u * u * (3 - 2 * u) }

function drive({ line, ds, nx, ny, bend, race, turned }: ReturnType<typeof wayOf>, kit: string, grip: number, skill: number, own: Habit, r: () => number) {
  const { v: top, lat, acc, brk } = KIT[kit]!
  const n = line.length
  const off = wobble(r, 5), feel = wobble(r, 9), most = top * (0.97 + 0.03 * skill), wide = new Float64Array(n), hold = new Float64Array(n), reach = Math.ceil(60 / ds)
  for (let i = 0; i < n; i++) hold[i] = Math.min(most, Math.sqrt((lat * grip * skill * (1 + 0.07 * own.feel[i]! + 0.018 * feel[i]!)) / bend[i]!))
  /** The lap as it would be, or with the driver's weak corners. */
  const speeds = (weak: readonly Weak[]): Float64Array => {
    const v = new Float64Array(n), cap = new Float64Array(n).fill(1), go = new Float64Array(n).fill(1), brake = new Float64Array(n).fill(1)
    for (const { at, how, by } of weak) for (let q = -reach; q <= reach; q++) {
      const i = (at + q + n) % n, m = q * ds
      if (how === 'brake') { brake[i]! *= 1 - 0.3 * by * near(m + 22, 22, 12); cap[i]! *= 1 - 0.14 * by * near(m, 8, 12) }
      else if (how === 'slow') cap[i]! *= 1 - 0.17 * by * near(m, 7, 12)
      else if (how === 'exit') { cap[i]! *= 1 - 0.12 * by * near(m - 6, 8, 10); go[i]! *= 1 - 0.6 * by * near(m - 18, 16, 14) }
      else { cap[i]! *= 1 - 0.15 * by * near(m, 8, 12); wide[i]! -= Math.sign(turned[at]!) * 1.3 * by * near(m, 6, 16) }
    }
    for (let i = 0; i < n; i++) v[i] = cap[i]! * hold[i]!
    const pull = 2 * acc * grip * skill, stop = 2 * brk * grip * skill * ds, end = top * 1.06
    for (let i = 1; i < 2 * n; i++) {
      const p = v[(i - 1) % n]!, q = p / end
      v[i % n] = Math.min(v[i % n]!, Math.sqrt(p * p + go[i % n]! * pull * Math.max(0, 1 - q * q) * ds))
    }
    for (let i = 2 * n - 2; i >= 0; i--) {
      const p = v[(i + 1) % n]!
      v[i % n] = Math.min(v[i % n]!, Math.sqrt(p * p + brake[i % n]! * stop))
    }
    return v
  }
  // What those corners cost is made up all round the lap: the lap takes what it would have, so that boards, records and duels are what they were,
  // and only where a driver is quick is their own.
  const timeOf = (v: Float64Array): number => { let t = 0; for (let i = 1; i <= n; i++) t += (2 * ds) / (v[i - 1]! + v[i % n]!); return t }
  const plain = speeds([]), v = speeds(own.weak), k = timeOf(v) / timeOf(plain)
  for (let i = 0; i < n; i++) v[i]! *= k
  const col = () => new Float64Array(n + 1), c = { dist: col(), t: col(), speed: col(), x: col(), y: col() }
  for (let i = 0; i <= n; i++) {
    const j = i % n, o = race[j]! + wide[j]! + 0.42 * own.off[j]! + 0.22 * off[j]!
    c.dist[i] = i * ds
    c.t[i] = i ? c.t[i - 1]! + (2 * ds) / (v[i - 1]! + v[j]!) : 0
    c.speed[i] = v[j]! + 0.05 * Math.sin(2.3 * j + 9 * off[0]!)   // as a receiver reads it: never quite steady
    c.x[i] = line[j]![0] + nx[j]! * o
    c.y[i] = line[j]![1] + ny[j]! * o
  }
  return c
}

type Drive = ReturnType<typeof drive>

/** A lap in full (WEB-102), with the g of a point mass on its own line: v² × curvature, v × dv/ds. */
function telemetryOf(c: Drive, lapTimeS: number): LapTelemetry {
  const n = c.x.length - 1, ds = c.dist[1]!, G = 9.80665
  const i = (k: number) => ((k % n) + n) % n
  const head = (a: number, b: number) => Math.atan2(c.y[i(b)]! - c.y[i(a)]!, c.x[i(b)]! - c.x[i(a)]!)
  const at = Array.from(c.x, (_, k) => {
    let turn = head(k, k + 3) - head(k - 3, k)
    if (turn > Math.PI) turn -= 2 * Math.PI
    if (turn < -Math.PI) turn += 2 * Math.PI
    const v = c.speed[k]!
    return [(v * v * turn) / (3 * ds) / G, (v * (c.speed[i(k + 1)]! - c.speed[i(k - 1)]!)) / (2 * ds) / G] as const
  })
  const col = (j: 0 | 1) => Array.from(alongLap(c.dist, at.map((g) => g[j]), TELEMETRY_N), (g) => Math.round(g * 100) / 100)
  return { ...makeTrace(c, lapTimeS, TELEMETRY_N)!, g: { across: col(0), along: col(1), source: 'gps' } }
}

// ---- people and words --------------------------------------------------------------------------

const PEOPLE: readonly [handle: string, name: string, kit: VehicleClass, bio: string, kart: string][] = [
  ['apex_otter', 'Apex Otter', 'Senior', 'Late on the brakes, early on the snacks.', 'Own chassis, 125 two-stroke'],
  ['kerb_heron', 'Kerb Heron', 'Junior', 'Stands on one wheel at every hairpin.', 'Hand-me-down frame, 60 two-stroke'],
  ['slipstream_newt', 'Slipstream Newt', 'Rental', 'Whatever kart they hand me.', 'Number 14 if it is free'],
  ['turbo_turnip', 'Turbo Turnip', 'Shifter', 'Six gears, mostly third.', '125 six-speed, water-cooled'],
  ['chicane_moth', 'Chicane Moth', 'Senior', 'Drawn to bright brake lights.', 'Direct drive, 125 two-stroke'],
  ['lift_n_coast', 'Lift N. Coast', 'Rental', 'Saving fuel I do not pay for.', 'House karts, 9 hp four-stroke'],
  ['marshal_mallow', 'Marshal Mallow', 'Junior', 'Soft hands, soft tyres.', 'Restricted 125, long gearing'],
  ['oversteer_owl', 'Oversteer Owl', 'Shifter', 'I can see behind me. Often.', '125 six-speed, front brakes'],
  ['gravel_gecko', 'Gravel Gecko', 'Rental', 'Track limits are a suggestion.', 'Twin-engine four-stroke'],
  ['pit_lane_pixel', 'Pit Lane Pixel', 'Senior', 'Data first, excuses second.', '125 two-stroke, three sets of tyres'],
  ['captain_understeer', 'Captain Understeer', 'Junior', 'Turning in, one day.', 'Restricted 125, narrow front'],
  ['redline_radish', 'Redline Radish', 'Shifter', 'Short straights, tall stories.', '175 six-speed'],
  ['velvet_vole', 'Velvet Vole', 'Rental', 'Smooth is fast. So I am told.', 'House karts, any with a straight wheel'],
  ['mika_marrow', 'Mika Marrow', 'Senior', 'Second gear corners in a one-gear kart.', '125 two-stroke, soft rear axle'],
  ['nine_volt_nell', 'Nine Volt Nell', 'Rental', 'Indoor all winter, outdoor when it rains.', 'Electric, 9 kW'],
  ['bram_brakes', 'Bram Brakes', 'Junior', 'The board says 50. I say 30.', 'Restricted 125, new front discs'],
  ['quiet_quokka', 'Quiet Quokka', 'Shifter', 'No radio, no excuses.', '125 six-speed'],
  ['sideways_sable', 'Sideways Sable', 'Senior', 'If the wheel is straight I am bored.', 'Direct drive, hard tyres'],
  ['pebble_pike', 'Pebble Pike', 'Junior', 'Small kart, large opinions.', '60 two-stroke, short gearing'],
  ['ada_afterburn', 'Ada Afterburn', 'Shifter', 'Engineer in the week, late braker at the weekend.', '175 six-speed, own mapping'],
  ['hopper_hex', 'Hopper Hex', 'Rental', 'Kerbs are part of the track.', 'Twin-engine four-stroke'],
  ['wet_line_wren', 'Wet Line Wren', 'Senior', 'Pray for rain.', '125 two-stroke, wets always packed'],
  ['tuck_n_roll', 'Tuck N. Roll', 'Junior', 'Chin down on the straights.', 'Restricted 125, tall seat'],
  ['cobalt_civet', 'Cobalt Civet', 'Shifter', 'One more lap. Always one more lap.', '125 six-speed, front brakes'],
]
/** Where each class goes, by place in SHAPES: five tracks each, so that six drivers of a class meet at every one of them (WEB-207). */
export const ROUNDS: Record<string, readonly number[]> = { Senior: [0, 1, 7, 8, 9], Junior: [1, 2, 4, 6, 9], Rental: [2, 0, 3, 4, 5], Shifter: [3, 5, 6, 7, 8] }
/** A lap's own figures, for the words about it. */
export interface Told { min: string; top: string; third: string; quick: string }
const CAPTIONS: readonly ((l: Told) => string)[] = [
  () => 'Braked one marker later into the last corner and it finally stuck.',
  () => 'Did less with the wheel today. It likes that.',
  () => 'Lost the rear on the exit, kept it anyway.',
  (l) => `The ${l.third} sector is still a mess. The rest I would keep.`,
  () => 'Tyres came in on lap six and then it all worked.',
  () => 'Trying a wider entry. Slower in, a lot faster out.',
  () => 'Clean lap, no traffic. No excuses either.',
  () => 'Gave up the first corner to win the straight.',
  (l) => `${l.min} km/h in the slowest corner. Rolling more there next time.`,
  () => 'Last lap of the day, sun in my eyes.',
  () => '',
  (l) => `${l.top} km/h before the big stop. My hands knew it.`,
  (l) => `Best bit: the ${l.quick} sector. Do not look at the others.`,
  () => 'Followed somebody quicker for ten laps, then did it alone.',
  () => 'New seat, two centimetres lower. Whole kart feels different.',
  () => 'One kerb I will not touch again.',
  (l) => `From ${l.top} down to ${l.min} km/h and never locked a wheel.`,
  () => 'Dropped the front pressures a touch. It turned at last.',
  () => 'Who else is here on Sunday?',
  () => 'Put this next to yours and tell me where I am slow.',
  (l) => `Never under ${l.min} km/h all lap. That is the plan from now on.`,
  () => 'Arms are gone. Worth it.',
  () => 'Two sessions of nothing, then this.',
  () => 'Late apex, early throttle, big smile.',
]
const WET_CAPTIONS: readonly ((l: Told) => string)[] = [
  () => 'Track was greasy until noon.',
  () => 'Off the rubber, onto the grip. The wet line is real.',
  (l) => `Still ${l.top} km/h down the straight, in that.`,
  () => 'Spray, cold hands, best hour of the week.',
  (l) => `${l.min} km/h at the slowest point, and it felt like ice.`,
  () => 'Everybody went in for tea. I went out.',
]
/** One after another through all of them, so that two near each other in a list are not the same. */
const dealt = <T,>(a: readonly T[], k: number): T => a[(k * 5 + 2 * Math.floor(k / a.length)) % a.length]!
const REMARKS: readonly ((l: Told) => string)[] = [
  () => 'That exit is lovely. How late are you on the throttle?',
  () => 'You turn in earlier than I do. Look at the two lines together.',
  (l) => `${l.min} km/h at the slowest point? Show me how.`,
  () => 'What tyre pressures were you on?',
  () => 'Putting mine beside it now.',
  () => 'Try turning in a kart length later.',
  () => 'Clean!',
  () => 'I need to see this one next to mine.',
  (l) => `The ${l.quick} sector is where you win it.`,
  () => 'Same gearing as last time?',
  () => 'Watched it twice. That second one was for the hands.',
  (l) => `${l.top} km/h there! I am still braking.`,
]
/** `trace` in words' figures: the thirds against how long each would take at the lap's own mean speed. */
export function toldOf(trace: LapPost['trace'], sectorsS: readonly number[]): Told {
  const names = ['first', 'middle', 'last'], order = sectorsS.map((s, i) => [s, i] as const).sort((a, b) => a[0] - b[0]), kmh = (v: number) => String(Math.round(v * 3.6))
  return { min: kmh(trace.minSpeed), top: kmh(trace.maxSpeed), quick: names[order[0]![1]]!, third: names[order.at(-1)![1]]! }
}

/** About one place on a lap (WEB-107): where it is slowest, and the last of where it is quickest. */
const PINNED = [
  ['minSpeed', 'This is where it is won. Look at the speed still there at the slowest point.'],
  ['maxSpeed', 'I have lifted by here already. What do you use as a marker?'],
] as const

/** The posts that are whole sessions (WEB-109), by their place in the list, newest first. */
const SESSIONS = [1, 5, 10, 17]
/** The laps around a lap that was the best of its day: slow at first, then near it, one of them spoilt. */
function dayAround({ lapTimeS, sectorsS }: LapPost, r: () => number): NonNullable<LapPost['session']> {
  const n = 9 + Math.floor(r() * 9), bestN = 4 + Math.floor(r() * (n - 5)), spoilt = bestN > 4 && r() < 0.5 ? bestN - 2 : bestN + 1
  const laps = Array.from({ length: n }, (_, i): SessionLap => {
    if (i + 1 === bestN) return { n: bestN, timeS: lapTimeS, sectorsS }
    const over = 0.002 + 0.011 * r() + 0.05 * Math.exp(-i / 1.3) + (i + 1 === spoilt ? 0.05 + 0.05 * r() : 0)
    const share = sectorsS.map(() => 0.2 + r()), all = share.reduce((a, b) => a + b, 0)
    const parts = sectorsS.map((s, k) => Math.round(1000 * (s + (lapTimeS * over * share[k]!) / all)))
    return { n: i + 1, timeS: parts.reduce((a, b) => a + b, 0) / 1000, sectorsS: parts.map((p) => p / 1000), ...(i + 1 === spoilt ? { off: true } : {}) }
  })
  return { bestN, laps }
}

/** Each driver's home, by place in SHAPES. */
export const HOMES = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 4, 7, 4, 6, 5, 8, 9, 7, 5, 9, 4, 8]

export interface World {
  users: User[]
  tracks: Track[]
  /** Newest first; counts are the sample's own, before anything this browser adds. */
  posts: LapPost[]
  comments: Comment[]
  followers: Map<string, number>
  /** How many drivers have saved a lap to study (WEB-112): the number alone. */
  saves: Map<string, number>
  /** One more lap by driver `w` at track `q` (WEB-331, later.ts): no words, no likes. */
  lap: (id: string, w: number, q: number, conditions: Conditions, form: number, r: () => number, createdAt: number) => LapPost
}

export function makeWorld(seed = SEED, count = POSTS, newest = NEWEST): World {
  const w = worldInSteps(seed, undefined, count, newest)
  for (;;) {
    const s = w.next()
    if (s.done) return s.value
  }
}

/** The same world, a lap at a time: ~15 ms of work that a page can spread over its frames (WEB-102).
 *  `full` is given each lap's telemetry, computed when it is asked for. `count` laps instead of the sample's own
 *  (WEB-114, `?social-scale=`): more go on into the past behind the same first ones; 0 is a place nobody has shared in.
 *  `first` is told the newest lap at once. */
export function* worldInSteps(seed = SEED, full?: Map<string, () => LapTelemetry>, count = POSTS, newest = NEWEST, first?: (p: LapPost) => void): Generator<void, World> {
  const r = rng(seed)
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!
  const shapes: ({ s: (typeof SHAPES)[number]; way: ReturnType<typeof wayOf> } & ReturnType<typeof outlineOf>)[] = []
  for (const s of SHAPES) { const o = outlineOf(s, GRID); shapes.push({ s, ...o, way: wayOf(o) }); yield }   // all of them in one step held a slow phone up for 0.15 s (SRV-100)
  const tracks: Track[] = shapes.map(({ s, line, lengthM }) => {
    const cx = line.reduce((a, p) => a + p[0], 0) / line.length, cy = line.reduce((a, p) => a + p[1], 0) / line.length
    return { id: s.id, name: s.name, country: s.country, lengthM: Math.round(lengthM),
      outline: line.filter((_, i) => i % 3 === 0).map(([x, y]) => [Math.round((x - cx) * 10) / 10, Math.round((y - cy) * 10) / 10]) }
  })
  const users: User[] = PEOPLE.map(([handle, name, vehicleClass, bio, kart], i) => ({
    id: `s-${i + 1}`, handle, name, bio, avatarSeed: Math.floor(r() * 0xffffffff), homeTrackId: tracks[HOMES[i]!]!.id, vehicleClass, kart }))
  const skill = users.map(() => 0.97 + 0.03 * r())
  const habits = new Map<number, Habit>(), habit = (w: number, q: number) => { const k = 100 * w + q; if (!habits.has(k)) habits.set(k, habitOf(rng(seed * 7919 + k), shapes[q]!.way.apexes)); return habits.get(k)! }
  const followers = new Map(users.map((u) => [u.id, 3 + Math.floor(r() * 240)]))
  const lapOf: World['lap'] = (id, w, q, conditions, form, r, createdAt) => {
    const vehicleClass = PEOPLE[w]![2], lap = drive(shapes[q]!.way, vehicleClass, GRIP[conditions], skill[w]! * form, habit(w, q), r)
    const lapTimeS = Math.round(lap.t[lap.t.length - 1]! * 1000) / 1000, trace = makeTrace(lap, lapTimeS)!, { outline: _, ...track } = tracks[q]!
    full?.set(id, () => telemetryOf(lap, lapTimeS))
    return { id, author: users[w]!, track, lapTimeS, createdAt, vehicleClass, conditions, caption: '', visibility: 'public', sectorsS: sectorsOf(trace), trace, likeCount: 0, commentCount: 0, likedByMe: false }
  }
  const posts: LapPost[] = []
  const comments: Comment[] = []
  let when = newest
  for (let k = 0; k < count; k++) {
    const w = k < users.length ? k : Math.floor(r() * users.length)   // everyone has shared something
    const vehicleClass = PEOPLE[w]![2]
    const q = r() < 0.4 ? HOMES[w]! : pick(ROUNDS[vehicleClass]!)
    const wx = r()
    const conditions: Conditions = shapes[q]!.s.id === 'lantern-yard' || wx < 0.76 ? 'Dry' : wx < 0.88 ? 'Damp' : 'Wet'
    const post = lapOf(`s${k + 1}`, w, q, conditions, 0.97 + 0.03 * r(), r, when), told = toldOf(post.trace, post.sectorsS)
    post.caption = dealt(conditions === 'Dry' ? CAPTIONS : WET_CAPTIONS, k)(told)
    post.likeCount = Math.floor(r() ** 2 * 90)
    let at = when
    for (let c = Math.floor(r() * 4); c > 0; c--) {
      at += Math.floor((5 + r() * 90) * 60e3)
      let a = Math.floor(r() * users.length)
      if (a === w) a = (a + 1) % users.length
      comments.push({ id: `sc${comments.length + 1}`, postId: post.id, author: users[a]!, text: pick(REMARKS)(told), createdAt: Math.min(at, newest + 60e3 * (comments.length % 50)) })
      post.commentCount++
    }
    posts.push(post)
    if (!k) first?.(post)
    yield
    when -= Math.floor((0.4 + r() * 8) * 3600e3)
  }
  // The season before, with dice of its own: the sixty laps above are what they were. Not in a world of a size asked for.
  const r4 = rng(seed + 112)
  for (let k = 0; k < (count === POSTS ? SEASON : 0); k++) {
    when -= Math.floor((1 + r4() * 5) * 86400e3)
    const w = (5 * k) % users.length, vehicleClass = PEOPLE[w]![2], q = ROUNDS[vehicleClass]![(w + Math.floor(k / users.length)) % 5]!
    const conditions: Conditions = shapes[q]!.s.id === 'lantern-yard' || r4() < 0.85 ? 'Dry' : 'Damp'
    const post = lapOf(`s${posts.length + 1}`, w, q, conditions, 0.965 + 0.03 * r4(), r4, when)
    post.likeCount = Math.floor(r4() ** 2 * 60)
    posts.push(post)
    yield
  }
  // What they drove with (WEB-283), made up: a kart as their page says, a weight that hardly moves. Most say something, some let only their followers
  // see the weight, a few say nothing. Dice of its own again.
  const r8 = rng(seed + 283), KG: Partial<Record<VehicleClass, readonly [number, number]>> = { Senior: [156, 172], Junior: [128, 146], Rental: [236, 268], Shifter: [174, 188] }
  const kits = PEOPLE.map(([, , cls, , kart], i) => { const [lo, hi] = KG[cls] ?? [150, 180]; return { i, say: r8(), who: r8(), kg: Math.round(lo + (hi - lo) * r8()), of: r8() < 0.6 ? 'sessions' as const : 'laps' as const, kartType: (/electric/i.test(kart) ? 'Electric' : cls === 'Shifter' ? 'Gearbox' : cls === 'Rental' ? 'Four-stroke' : 'Two-stroke') as KartType } })
  for (const p of posts) {
    const k = kits[users.indexOf(p.author)]!, old = r8(), by = Math.round((r8() - 0.5) * 6) / 2
    if (k.say < 0.12) continue
    const setup: LapSetup = { kartType: k.kartType, ...(p.vehicleClass === 'Rental' ? {} : { tyres: { n: Math.floor(k.of === 'laps' ? old * 90 : old * 7), of: k.of } }), ...(k.say < 0.3 ? {} : { weightKg: k.kg + by, weightFor: k.who < 0.75 ? 'public' as const : 'followers' as const }) }
    p.setup = setup
  }
  const saves = new Map(posts.map((p) => [p.id, Math.floor(r4() ** 3 * 40)]))
  // Pinned comments, on each track's record: the lap most opened to learn from. Dice of their own, so the rest
  // of the world is what it was.
  const r2 = rng(seed + 107)
  for (const t of tracks) {
    const post = rankLaps(posts.filter((p) => p.track.id === t.id))[0]?.post
    if (post) PINNED.forEach(([k, text], i) => {
      const { trace } = post, others = users.filter((u) => u !== post.author)
      const atM = Math.round((trace.speed.lastIndexOf(trace[k], TRACE_N - 10) / (trace.t.length - 1)) * trace.lengthM * 10) / 10
      comments.push({ id: `sc${comments.length + 1}`, postId: post.id, author: others[Math.floor(r2() * others.length)]!, text,
        createdAt: post.createdAt + Math.floor((100 * (i + 1) + 60 * r2()) * 60e3), atM })
      post.commentCount++
    })
  }
  const r3 = rng(seed + 109)
  for (const k of SESSIONS) if (posts[k]) posts[k].session = dayAround(posts[k], r3)
  return { users, tracks, posts, comments, followers, saves, lap: lapOf }
}
