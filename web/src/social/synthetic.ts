// The sample content of the local build (WEB-98): invented people on invented tracks, generated
// from a seed. Nothing here comes from a recording, a real circuit or a real person — the outlines
// are polygons typed below with their corners rounded, and every speed trace is a point mass driven
// round one of them. The same seed gives the same world, to the last digit (check.mjs).

import type { Comment, Conditions, LapPost, LapTelemetry, SessionLap, Track, User, VehicleClass } from './contracts'
import { TELEMETRY_N, alongLap, makeTrace, rankLaps, sectorsOf, TRACE_N } from './maths'

export const SEED = 98
/** The newest sample post. A fixed date: the content must not depend on when it is generated. */
const NEWEST = Date.UTC(2026, 11, 20, 17, 30)
export const POSTS = 60
/** The laps of the season before those (WEB-112): each driver at each track that is not their home, over the fourteen months
 *  before, so that "this month", "this year" and "all time" are three different tables and most records have a history. */
export const SEASON = 36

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
  return { line, ds, nx, ny, bend }
}

/** A flying lap: corner speeds from the line's curvature, joined by what the kit can brake and pull. */
function drive({ line, ds, nx, ny, bend }: ReturnType<typeof wayOf>, kit: string, grip: number, skill: number, r: () => number) {
  const { v: top, lat, acc, brk } = KIT[kit]!
  const n = line.length
  const off = wobble(r, 5), feel = wobble(r, 9)
  const v = new Float64Array(n), most = top * (0.97 + 0.03 * skill)
  for (let i = 0; i < n; i++) v[i] = Math.min(most, Math.sqrt((lat * grip * skill * (1 + 0.035 * feel[i]!)) / bend[i]!))
  const pull = 2 * acc * grip * skill, stop = 2 * brk * grip * skill * ds, end = top * 1.06
  for (let i = 1; i < 2 * n; i++) {
    const p = v[(i - 1) % n]!, q = p / end
    v[i % n] = Math.min(v[i % n]!, Math.sqrt(p * p + pull * Math.max(0, 1 - q * q) * ds))
  }
  for (let i = 2 * n - 2; i >= 0; i--) {
    const p = v[(i + 1) % n]!
    v[i % n] = Math.min(v[i % n]!, Math.sqrt(p * p + stop))
  }
  const col = () => new Float64Array(n + 1), c = { dist: col(), t: col(), speed: col(), x: col(), y: col() }
  for (let i = 0; i <= n; i++) {
    const j = i % n, o = 1.1 * off[j]!
    c.dist[i] = i * ds
    c.t[i] = i ? c.t[i - 1]! + (2 * ds) / (v[i - 1]! + v[j]!) : 0
    c.speed[i] = v[j]!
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
]
const CAPTIONS = [
  'Braked one marker later into the last corner and it finally stuck.',
  'Found two tenths by doing less with the wheel.',
  'Lost the rear on the exit, kept it anyway.',
  'New personal best. The middle sector is still a mess.',
  'Tyres came in on lap six and then it all worked.',
  'Trying a wider entry. Slower in, a lot faster out.',
  'Clean lap, no traffic. No excuses either.',
  'Gave up the first corner to win the straight.',
  'Watch the minimum speed in the slow one. Rolling more there next time.',
  'Track was greasy until noon.',
  'Last lap of the day, sun in my eyes.',
  '',
]
const REMARKS = [
  'That exit is lovely. How late are you on the throttle?',
  'You are giving away time before the slow corner, look at the trace.',
  'Huge minimum speed there.',
  'What tyre pressures were you on?',
  'Same line as me, but a tenth quicker. Annoying.',
  'Try turning in a kart length later.',
  'Clean!',
  'I need to see this one next to mine.',
]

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

export interface World {
  users: User[]
  tracks: Track[]
  /** Newest first; counts are the sample's own, before anything this browser adds. */
  posts: LapPost[]
  comments: Comment[]
  followers: Map<string, number>
  /** How many drivers have saved a lap to study (WEB-112): the number alone. */
  saves: Map<string, number>
}

export function makeWorld(seed = SEED, count = POSTS): World {
  const w = worldInSteps(seed, undefined, count)
  for (;;) {
    const s = w.next()
    if (s.done) return s.value
  }
}

/** The same world, a lap at a time: ~15 ms of work that a page can spread over its frames (WEB-102).
 *  `full` is given each lap's telemetry, computed when it is asked for. `count` laps instead of the sample's own
 *  (WEB-114, `?social-scale=`): more go on into the past behind the same first ones; 0 is a place nobody has shared in. */
export function* worldInSteps(seed = SEED, full?: Map<string, () => LapTelemetry>, count = POSTS): Generator<void, World> {
  const r = rng(seed)
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(r() * a.length)]!
  const shapes = SHAPES.map((s) => { const o = outlineOf(s, GRID); return { s, ...o, way: wayOf(o) } })
  yield
  const tracks: Track[] = shapes.map(({ s, line, lengthM }) => {
    const cx = line.reduce((a, p) => a + p[0], 0) / line.length, cy = line.reduce((a, p) => a + p[1], 0) / line.length
    return { id: s.id, name: s.name, country: s.country, lengthM: Math.round(lengthM),
      outline: line.filter((_, i) => i % 3 === 0).map(([x, y]) => [Math.round((x - cx) * 10) / 10, Math.round((y - cy) * 10) / 10]) }
  })
  const users: User[] = PEOPLE.map(([handle, name, vehicleClass, bio, kart], i) => ({
    id: `s-${i + 1}`, handle, name, bio, avatarSeed: Math.floor(r() * 0xffffffff), homeTrackId: tracks[i % tracks.length]!.id, vehicleClass, kart }))
  const skill = users.map(() => 0.9 + 0.1 * r())
  const followers = new Map(users.map((u) => [u.id, 3 + Math.floor(r() * 240)]))
  const posts: LapPost[] = []
  const comments: Comment[] = []
  let when = NEWEST
  for (let k = 0; k < count; k++) {
    const w = k < users.length ? k : Math.floor(r() * users.length)   // everyone has shared something
    const home = tracks.findIndex((t) => t.id === users[w]!.homeTrackId)
    const q = r() < 0.5 ? home : Math.floor(r() * tracks.length)
    const wx = r()
    const conditions: Conditions = wx < 0.78 ? 'Dry' : wx < 0.92 ? 'Damp' : 'Wet'
    const vehicleClass = PEOPLE[w]![2]
    const lap = drive(shapes[q]!.way, vehicleClass, GRIP[conditions], skill[w]! * (0.97 + 0.03 * r()), r)
    const lapTimeS = Math.round(lap.t[lap.t.length - 1]! * 1000) / 1000
    const trace = makeTrace(lap, lapTimeS)!
    const { id, name, country, lengthM } = tracks[q]!
    const post: LapPost = { id: `s${k + 1}`, author: users[w]!, track: { id, name, country, lengthM }, lapTimeS, createdAt: when,
      vehicleClass, conditions, caption: pick(CAPTIONS), visibility: 'public', sectorsS: sectorsOf(trace), trace,
      likeCount: Math.floor(r() ** 2 * 90), commentCount: 0, likedByMe: false }
    let at = when
    for (let c = Math.floor(r() * 4); c > 0; c--) {
      at += Math.floor((5 + r() * 90) * 60e3)
      let a = Math.floor(r() * users.length)
      if (a === w) a = (a + 1) % users.length
      comments.push({ id: `sc${comments.length + 1}`, postId: post.id, author: users[a]!, text: pick(REMARKS), createdAt: at })
      post.commentCount++
    }
    posts.push(post)
    full?.set(post.id, () => telemetryOf(lap, lapTimeS))
    yield
    when -= Math.floor((1 + r() * 14) * 3600e3)
  }
  // The season before, with dice of its own: the sixty laps above are what they were. Not in a world of a size asked for.
  const r4 = rng(seed + 112)
  for (let k = 0; k < (count === POSTS ? SEASON : 0); k++) {
    when -= Math.floor((4 + r4() * 16) * 86400e3)
    const w = (5 * k + Math.floor(k / 12)) % users.length, home = tracks.findIndex((t) => t.id === users[w]!.homeTrackId), q = (home + 1 + Math.floor(k / 12)) % tracks.length
    const conditions: Conditions = r4() < 0.8 ? 'Dry' : 'Damp', vehicleClass = PEOPLE[w]![2]
    const lap = drive(shapes[q]!.way, vehicleClass, GRIP[conditions], skill[w]! * (0.95 + 0.045 * r4()), r4)
    const lapTimeS = Math.round(lap.t[lap.t.length - 1]! * 1000) / 1000, trace = makeTrace(lap, lapTimeS)!
    const { id, name, country, lengthM } = tracks[q]!
    posts.push({ id: `s${posts.length + 1}`, author: users[w]!, track: { id, name, country, lengthM }, lapTimeS, createdAt: when, vehicleClass, conditions,
      caption: '', visibility: 'public', sectorsS: sectorsOf(trace), trace, likeCount: Math.floor(r4() ** 2 * 60), commentCount: 0, likedByMe: false })
    full?.set(`s${posts.length}`, () => telemetryOf(lap, lapTimeS))
    yield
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
  return { users, tracks, posts, comments, followers, saves }
}
