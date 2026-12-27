// SRV-90: the laps of one recording laid by the bumps they all went over, beside their films, against what is true of made-up ones (motionTruth.ts): more true losses are told and no more
// that are not so; and with no sensor, one that says something else, one that stops or two recordings, nothing is said by it. The figures: docs/research/motion.md. `npm run check -- motion`.
//   tsx web/src/compare/motion_check.ts judge    the tracks its constants were never set on, for some minutes
import { readFileSync } from 'node:fs'
import { analyzeDetailed } from '../analysis'
import { interp } from '../analysis/lag'
import { type Core, loadCore } from '../core'
import { atFraction } from '../social/maths'
import { telemetryOfLap } from '../social/fromSession'
import { lentOn, lentTo, roadId } from './ask'
import { besideLine } from './level'
import { type OnRoad, stripped } from './motion'
import { type Mount, MOUNTS, roadOf, sensed } from './motionTruth'
import { quantile } from './partTruth'
import { type Film, type RoadLap, type Seen, limitOf, notSo, roadsFor, toldOf, withRoad } from './roadTruth'
import { type Leg, type Receiver, TRACKS, circuitOf, dice, driveOf, placeAt, recorded, seedOf, timeAt } from './truth'
import type { LapTelemetry } from '../social/contracts'
import type { CompareAnswer } from './types'
import { compareMany } from './work'

let failed = 0
const holds = (ok: boolean, what: string) => { if (!ok) { failed++; console.error(`motion: ${what}`) } }
const core: Core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), LAG_S = 0.46, pct = (x: number) => `${(100 * x).toFixed(1)}%`
/** Tracks for judging alone: nothing was set on them. */
const HELD: Record<string, readonly Leg[]> = {
  long: [[320], [-95, 20], [90], [70, 35], [110], [-150, 13], [140], [-40, 50], [70], [-120, 16], [60], [-25, 70]],
  bends: [[210], [80, 18], [50], [-150, 12], [70], [-95, 28], [130], [-170, 10], [50], [75, 24], [90], [-100, 17]],
  hook: [[260], [100, 16], [80], [-60, 30], [90], [130, 14], [60], [-110, 20], [100], [150, 12], [70], [80, 40]],
}
const sky = (roamM: number, driftS: number, poor = false): Receiver => ({ gps: 'GPS9', noise: 1.9, driftS, lagS: LAG_S, roamM, ...(poor ? { lateS: 0.45, wanderS: 0.1, dip: 0.6 } : {}) })
const SKIES: Record<string, Receiver> = { '3 m in 45 s': sky(3, 45), '4 m in 30 s': sky(4, 30), '4 m in 15 s, poor': sky(4, 15, true), '5 m in 5 s, poor': sky(5, 5, true) }
/** How films place a lap: [how often, off by, m (1 sigma), and what they say of that], as they were found to on a real recording (place-film.md). */
const FILMS = [[0.55, 0.3, 0.25], [0.94, 1.03, 0.6], [1, 3, 1.05]] as const

function recordingOf(legs: readonly Leg[], seed: number, on: Receiver, mount: Mount, laps: number, more: { gone?: number } = {}) {
  const c = circuitOf(legs), r = dice(seed), d = driveOf(c, seed, { pace: 1 + r.n(0.012), brake: 1 + r.n(0.05), lineM: 1, swingM: 1.5, roadM: 0.3 + 0.5 * r.u() }, laps)
  const { session: s, analysis } = analyzeDetailed(recorded(d, seed, on), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: LAG_S, deferG: true, tracks: [seedOf(c)] })
  s.steady = analysis.steady()
  const all = s.laps.filter((l) => l.clean).flatMap((l): (RoadLap & { t0: number })[] => { const tele = telemetryOfLap(s, l); return tele ? [{ t0: l.startT - LAG_S, tele, at: interp(tele.t.map((t) => l.startT + t), s.t, s.mediaT) }] : [] })
  return { d, all, r, imu: sensed(d, seed, roadOf(c, seed % 7), { mount, rough: 4 * Math.exp(r.u() * Math.log(6)), knocked: r.u() < 0.33, ...more }) }
}
type Rec = ReturnType<typeof recordingOf>
/** `track`: the track's line is that of the first of the two, as it was posted: the lap that brought a track has it for good, drift and all. */
let byTrack = process.argv.includes('--track')
const outlineOf = (l: LapTelemetry): [number, number][] => (byTrack ? traceLine(l) : [])
const traceLine = (l: LapTelemetry): [number, number][] => l.x.flatMap((x, i): [number, number][] => (i % 4 || i === l.x.length - 1 ? [] : [[x, l.y[i]!]]))
interface Way { gps: Seen[]; films: Seen[]; both: Seen[]; place: { films: number[]; both: number[] }; corners: number; felt: number; /** As they would be posted: the two laps, what goes with them, and what their driver is told. */ sent: { laps: [LapTelemetry, LapTelemetry]; small: string; told: CompareAnswer }[] }
const none = (): Way => ({ gps: [], films: [], both: [], place: { films: [], both: [] }, corners: 0, felt: 0, sent: [] })
/** Laps four apart, by GPS, by films that are off as real ones were, and by these with what the camera felt. */
function pairs(o: Way, { d, all, r }: Rec, roads: readonly (OnRoad | null)[]): void {
  const L = d.circuit.length
  for (let i = 0; i + 4 < all.length && i < 4; i++) {
    const [x, y, a, b] = [all[i]!, all[i + 4]!, roads[i], roads[i + 4]], outline = outlineOf(x.tele), gps = compareMany({ laps: [x.tele, y.tele], ref: 0, outline, one: true })
    if (!gps.laps[1]!.real || !(x.tele.drift ?? y.tele.drift)) continue
    const warp = gps.laps[1]!.warp, n = warp.length, base = [x, y].map((l) => Math.round(placeAt(d, l.t0 + 1) / L) * L) as [number, number], T = (at: number, k: 0 | 1) => timeAt(d, at + base[k])
    // Every second and a half another error, and what is said of it.
    const knots = Array.from({ length: 60 }, () => { const u = r.u(), f = FILMS.find(([p]) => u < p)!; return [r.n(f[1]), f[2]] as const }), at = x.tele.t.map((t) => t / 1.5), ks = knots.map((_, k) => k), off = interp(at, ks, knots.map((k) => k[0])), sd = interp(at, ks, knots.map((k) => k[1]))
    const there = interp(x.tele.t.map((t) => T(placeAt(d, x.t0 + t) - base[0], 1) - y.t0), y.tele.t, y.tele.t.map((_, k) => (k / (n - 1)) * y.tele.lengthM)), film: Film = { cm: Array.from(there, (m, k) => Math.round(100 * (m + off[k]! - warp[k]! * y.tele.lengthM))), sd: Array.from(sd, (s) => Math.round(100 * s)) }
    const { by, both, small }: ReturnType<typeof withRoad> = a && b ? withRoad(gps, x.tele, y.tele, a, b, film, outline) : { by: compareMany({ laps: [x.tele, y.tele], ref: 0, outline, one: true, film: [null, film.cm], unsure: [null, film.sd] }), both: null }
    // Real films are searched within 9 m of GPS, and nothing further off is believed of a post.
    if (both && small && film.cm.every((cm) => Math.abs(cm) < 900)) o.sent.push({ laps: [x.tele, y.tele], small, told: both })
    gps.parts.forEach((p, k) => {
      if (p.corner === undefined || besideLine(p.from, p.to, x.tele.lengthM)) return
      const [u, v] = [p.from, p.to].map((f) => placeAt(d, x.t0 + atFraction(x.tele.t, f)) - base[0]) as [number, number], truth = 1000 * (T(v, 1) - T(u, 1) - T(v, 0) + T(u, 0)), seen = (w: typeof gps): Seen => [w.parts[k]!.ms[1]! - w.parts[k]!.ms[0]! - truth, limitOf(w, k), truth]
      o.corners++
      if (both && limitOf(both, k) < limitOf(by, k)) o.felt++
      o.gps.push(seen(gps)); o.films.push(seen(by)); o.both.push(seen(both ?? by))
      for (const [w, to] of [[by, o.place.films], [both ?? by, o.place.both]] as const) for (const f of [p.from, p.to]) { const m = placeAt(d, y.t0 + atFraction(w.laps[1]!.lap.t, f)) - base[1] - (placeAt(d, x.t0 + atFraction(x.tele.t, f)) - base[0]); to.push(Math.abs(m - Math.round(m / L) * L)) }
    })
  }
}
const line = (name: string, o: Way): void => {
  console.log(`motion: ${name}: ${o.corners} corners, ${pct(o.felt / Math.max(1, o.corners))} felt; places at a corner's ends ${[o.place.films, o.place.both].map((v) => `${quantile(v, 0.5).toFixed(2)} / ${quantile(v, 0.9).toFixed(2)}`).join(' m by films, with the sensor ')} m`)
  for (const [w, v] of [['GPS', o.gps], ['films', o.films], ['films and sensor', o.both]] as const) console.log(`motion:   ${w.padEnd(17)} off by ${quantile(v.map(([e]) => Math.abs(e)), 0.5).toFixed(0)} / ${quantile(v.map(([e]) => Math.abs(e)), 0.9).toFixed(0)} ms, more than is said in ${pct(v.filter(([e, l]) => Math.abs(e) >= l).length / v.length)}; true losses of 0.1, 0.2, 0.3 s told ${[100, 200, 300].map((ms) => pct(toldOf(v, ms))).join(', ')}; not so by half: ${notSo(v)}`)
}
const roadsBy = (r: Rec, imu: Rec['imu'] | null = r.imu): (OnRoad | null)[] => { const mv = imu && stripped(imu); return mv ? roadsFor(mv, r.all) : r.all.map(() => null) }

if (process.argv[2] === 'judge') {
  const all = none(), by: Record<string, Way> = {}
  let seed = Number(process.argv[3] ?? 91003)
  for (const [name, legs] of Object.entries(HELD)) for (const [says, on] of Object.entries(SKIES)) for (const mount of MOUNTS) { const r = recordingOf(legs, (seed += 101), on, mount, 12), roads = roadsBy(r), rnd = seed; for (const o of [all, (by[name] ??= none()), (by[says] ??= none()), (by[mount] ??= none())]) pairs(o, { ...r, r: dice(rnd) }, roads) }
  line('all', all)
  for (const [name, o] of Object.entries(by)) line(name, o)
} else {
  const o = none(), t = performance.now(), r = recordingOf(TRACKS.club, 4107, SKIES['4 m in 30 s']!, 'nose', 12), good = recordingOf(HELD.long!, 4211, SKIES['3 m in 45 s']!, 'chest', 12)
  pairs(o, r, roadsBy(r))
  pairs(o, good, roadsBy(good))
  line('two recordings, on the nose and the chest', o)
  holds(o.felt > 0.2 * o.corners, `only ${o.felt} of ${o.corners} corners were felt`)
  holds(toldOf(o.both, 200) >= toldOf(o.films, 200) + 0.1, 'no more true losses of 0.2 s are told than by the films alone')
  holds(notSo(o.both) <= notSo(o.films), `${notSo(o.both)} corners are told that were not so by half, ${notSo(o.films)} by the films alone`)
  const past = (v: readonly Seen[]): number => v.filter(([e, l]) => Math.abs(e) >= l).length
  holds(past(o.both) <= past(o.films), 'more corners are off by more than is said')
  // SRV-95: the same laps where the first of them has brought the track, whose line is then that lap's, drift and all: no fewer are told. No corner was, and GPS alone told more that was not so.
  const w = none()
  byTrack = true
  pairs(w, { ...r, r: dice(4107) }, roadsBy(r))
  byTrack = false
  console.log(`motion: on the track one of them brought: ${w.felt} of ${w.corners} corners felt`)
  holds(w.felt > 0.2 * w.corners && notSo(w.both) <= notSo(w.films) + 1, `on the track that one of the laps brought ${w.felt} of ${w.corners} corners are felt`)
  // SRV-95: whoever opens the post has every corner as its driver has, to the millisecond, and is told of the same ones; with the pair the other way round too. Before, what went with a
  // post was the films' word alone, and of these corners the reader read "level".
  let same = 0, less = 0, other = 0, off = 0
  for (const { laps, small, told } of o.sent) {
    const read = async (at: string, turned = false): Promise<CompareAnswer> => {
      const q = lentTo({ laps: turned ? [laps[1], laps[0]] : laps, ref: 0, outline: [] }, turned ? ['y', 'x'] : ['x', 'y'], { on: 'x', lap: 'y', at }), base = compareMany(q), l = (await lentOn(q, 1, base.laps[1]!.warp, base.corners))!
      return compareMany({ ...q, film: [null, l.cm], unsure: [null, l.sd], ...(l.sure ? { sure: [null, l.sure] } : {}) })
    }
    /** Of which corners less is asked for than by the films alone. */
    const films = await read(small.split('.')[0]!), by = (a: CompareAnswer) => a.parts.map((p, k) => p.corner !== undefined && limitOf(a, k) < 300 && a.laps[1]!.felt ? k : -1).filter((k) => k >= 0)
    const his = await read(small), back = await read(small, true)
    if (JSON.stringify([his.parts, his.corners]) === JSON.stringify([told.parts, told.corners]) && his.laps[1]!.felt) same++
    less += told.parts.filter((p, k) => p.corner !== undefined && limitOf(told, k) < limitOf(films, k)).length
    // Laid on the other lap the corners may be cut another way; then they are not the same to compare.
    if (back.parts.length === told.parts.length) { off += by(told).length; other += by(told).filter((k) => !by(back).includes(k)).length + by(back).filter((k) => !by(told).includes(k)).length }
  }
  console.log(`motion: ${o.sent.length} posts: every corner the same to their readers in ${same}; for ${less} of these corners more was asked by what went with a post before; the other way round ${other} of ${off} are told by another limit`)
  holds(o.sent.length > 3 && same === o.sent.length, `${o.sent.length - same} of ${o.sent.length} posts say something else to their readers`)
  holds(less > 5 && off > 5 && other <= 0.2 * off, `${less} corners more can be told, ${other} of ${off} otherwise the other way round`)
  holds(o.sent.every(({ small }) => small.length < 700 && /^[\w-]+\.[\w-]+$/.test(small)), 'more goes with a post than places on the lap')
  holds(r.all.some(({ tele }) => [...tele.x, ...tele.y].some((v) => Object.is(v, -0))) && r.all.every(({ tele }) => roadId(JSON.parse(JSON.stringify(tele)) as LapTelemetry) === roadId(tele)), 'a lap that was posted is not found on the road again')
  // SRV-95: a recording of six laps cannot tell that its GPS wandered, its laps can: what is told of two of them, by GPS alone, where it wandered by 3 m and where it did not.
  const few = (on: Receiver): [told: number, not: number] => { const v: Seen[] = []; for (const legs of Object.values(TRACKS).slice(0, 3)) { const { d, all } = recordingOf(legs, 910, on, 'nose', 6), L = d.circuit.length
    for (let i = 0; i + 3 < all.length; i++) { const [x, y] = [all[i]!, all[i + 3]!], base = [x, y].map((l) => Math.round(placeAt(d, l.t0 + 1) / L) * L) as [number, number], T = (at: number, k: 0 | 1) => timeAt(d, at + base[k]), a = compareMany({ laps: [x.tele, y.tele], ref: 0, outline: [], one: true })
      a.parts.forEach((p, k) => { if (p.corner === undefined) return; const [u, w] = [p.from, p.to].map((f) => placeAt(d, x.t0 + atFraction(x.tele.t, f)) - base[0]) as [number, number], truth = 1000 * (T(w, 1) - T(u, 1) - T(w, 0) + T(u, 0)); v.push([p.ms[1]! - p.ms[0]! - truth, limitOf(a, k), truth]) }) } }
    return [v.filter(([off, level, truth]) => Math.abs(truth + off) >= level).length, notSo(v)] }
  const [away, still6] = [few(sky(3, 45)), few({ gps: 'GPS9', noise: 1.9, driftS: 90, lagS: LAG_S })]
  console.log(`motion: six laps by GPS alone: 3 m of wander, ${away[0]} corners told, ${away[1]} not so by half; none, ${still6[0]} and ${still6[1]}`)
  holds(away[1] <= 6 && still6[0] >= 3 && still6[1] <= 1, 'what is told of two laps of a short recording is not so')
  const silent = (name: string, roads: (OnRoad | null)[]): void => { const w = none(); pairs(w, r, roads); holds(!w.felt && w.both.every((s, k) => s[0] === w.films[k]![0] && s[1] === w.films[k]![1]), `${name}: ${w.felt} of ${w.corners} corners were told by it`) }
  silent('no sensor', roadsBy(r, null))
  const flat = Float64Array.from(r.imu.accl.t, () => 0), still = { x: flat, y: flat, z: flat }
  silent('no accelerometer', roadsBy(r, { ...r.imu, accl: { t: flat.slice(0, 0), x: flat, y: flat, z: flat } }))
  silent('a sensor that is stuck', roadsBy(r, { ...r.imu, accl: { ...r.imu.accl, ...still }, gyro: { ...r.imu.gyro, ...still } }))
  silent('the sensor of another recording', roadsBy(r, good.imu))
  // Gone for 60 s in the middle: the laps it has are as good, the rest are as they were.
  const some = none(), hole = recordingOf(TRACKS.club, 4107, SKIES['4 m in 30 s']!, 'nose', 12, { gone: 60 })
  pairs(some, hole, roadsBy(hole))
  console.log(`motion: a minute without the sensor: ${some.felt} of ${some.corners} corners felt`)
  holds(notSo(some.both) <= notSo(some.films) && past(some.both) <= past(some.films), 'with a minute of the sensor gone a corner is told that was not so')
  console.log(`motion: ${failed ? `${failed} FAILED` : 'ok'}, ${((performance.now() - t) / 1000).toFixed(1)} s`)
}
process.exit(failed ? 1 : 0)
