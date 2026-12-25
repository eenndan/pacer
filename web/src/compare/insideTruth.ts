// The inside of a corner against the truth (WEB-335): 0.2 s driven into one third of it, and brakes let go of in every way there is, by drivers who are
// known, through a receiver's fixes and the page's whole way. compare/inside_check.ts holds what is found; web/docs/next/compare.md §9.7 tells it.
import { analyzeDetailed } from '../analysis/index'
import type { Core } from '../core/index'
import type { Track } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { type TrueLap, lapsOf, lineThrough, quantile } from './partTruth'
import { type Circuit, type Driven, type Leg, type Receiver, circuitOf, dice, driveOf, placeAt, recorded, seedOf, timeAt } from './truth'
import { differsAt } from './say'
import { type CompareAnswer, SLOW_MS } from './types'
import { type Inside, insideOf, longerM } from './within'
import { compareMany } from './work'

const DS = 0.5, G = 9.80665
type Dice = ReturnType<typeof dice>
/** The clean laps of a drive. Theirs is the picture's clock, so the lag is taken off: `startT` is when the kart was at the line. */
function seenBy(core: Core, c: Circuit, rec: number, drive: Driven, seed: number, on: Receiver): TrueLap[] {
  const { session: s } = analyzeDetailed(recorded(drive, seed, on), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
  return s.laps.flatMap((l) => { const lap = l.clean ? telemetryOfLap(s, l) : null; return lap ? [{ rec, startT: l.startT - on.lagS, lap, drive }] : [] })
}
/** The track's line, from another driver's lap: one for both questions. */
const lines = new Map<string, Track['outline']>()
function lineFor(core: Core, c: Circuit, seed: number, on: Receiver): Track['outline'] {
  const key = `${c.length} ${seed} ${on.gps} ${on.noise}`, line = lines.get(key) ?? lineThrough(lapsOf(core, c, -1, seed + 1000, on, 2)[0]!.lap)
  lines.set(key, line)
  return line
}
/** Metres that were driven before this lap, and a lap's four places at each corner by its own clock: so where the kart truly was. */
const before = (l: TrueLap): number => { const { length } = l.drive.circuit; return Math.round((placeAt(l.drive, l.startT) - 170) / length) * length }
const alone = (l: TrueLap, outline: Track['outline']) => compareMany({ laps: [l.lap], ref: 0, outline })
function clocks(l: TrueLap, a: CompareAnswer): number[][] {
  let t = l.startT
  const at = a.parts.map((p) => (t += p.ms[0]! / 1000))
  return a.corners.map((c) => { const from = at[c.part - 1]!, q = c.thirds[0]; return q ? [from, from + q[0] / 1000, from + (q[0] + q[1]) / 1000, at[c.part]!] : [NaN, NaN, NaN, NaN] })
}

// ---- where the time goes ---------------------------------------------------------------------------------------------------------------------------
/** The same drive, `ms` more spent between two places of every lap: slower there, evenly but for the ends. */
function planted(d: Driven, at: readonly { from: number; to: number; ms: number }[]): Driven {
  const { length } = d.circuit, slow = new Float64Array(d.v.length)
  for (const { from, to, ms } of at) for (let k = -1; k < d.laps + 2; k++) {
    const w = (i: number) => { const u = ((i + 0.5) * DS - k * length - from) / (to - from); return Math.max(0, Math.min(1, u / 0.2, (1 - u) / 0.2)) }
    const a = Math.max(0, Math.floor((k * length + from) / DS)), b = Math.min(d.v.length - 2, Math.ceil((k * length + to) / DS))
    let was = 0
    for (let i = a; i <= b; i++) was += w(i) * (d.t[i + 1]! - d.t[i]!)
    for (let i = a; i <= b; i++) slow[i]! += was ? (w(i) * ms) / 1000 / was : 0
  }
  const t = new Float64Array(d.t.length)
  for (let i = 0; i + 1 < t.length; i++) t[i + 1] = t[i]! + (d.t[i + 1]! - d.t[i]!) * (1 + slow[i]!)
  return { ...d, t, v: d.v.map((x, i) => x / (1 + (slow[i]! + (slow[i - 1] ?? 0)) / 2)) }
}
/** One corner of one pair of two recordings. `err`: shown less true, ms, a third each; `equal`, `lost`: what is told where nothing else sets the two laps apart
 *  than that error, and where one of them loses 0.2 s in the third `planted` besides. */
export interface Cut { rough: number; slow: boolean; planted: number; err: number[]; equal: Inside | null; lost: Inside | null }
export function cuts(core: Core, legs: readonly Leg[], seed: number, on: Receiver, days = 4, laps = 4, ms = 200): { all: Cut[]; /** Corners of a lap that could not be cut. */ uncut: number } {
  const c = circuitOf(legs), r = dice(seed ^ 0x33), outline = lineFor(core, c, seed, on)
  const see = (d: Driven, k: number) => seenBy(core, c, k, d, seed + k, on).map((l) => { const a = alone(l, outline); return { l, a, at: clocks(l, a), base: before(l) } })
  const drives = Array.from({ length: days }, (_, k) => { const x = dice(seed + k); return driveOf(c, seed + k, { pace: 1 + x.n(0.012), brake: 1 + x.n(0.04), lineM: 1, swingM: 1.5 }, laps) }), was = drives.flatMap(see), n = was[0]!.a.corners.length
  // A place is where the laps have it in the middle, as in partTruth.ts.
  const gate = Array.from({ length: n }, (_, k) => [0, 1, 2, 3].map((q) => quantile(was.map((x) => placeAt(x.l.drive, x.at[k]?.[q] ?? NaN) - x.base).filter(Number.isFinite), 0.5)))
  const third = drives.map(() => gate.map(() => Math.floor(3 * r.u()))), now = drives.flatMap((d, k) => see(planted(d, gate.map((g, q) => { const i = third[k]![q]!; return { from: g[i]!, to: g[i + 1]!, ms } })), k))
  const off = (x: (typeof was)[number], k: number) => [0, 1, 2].map((q) => 1000 * (x.at[k]![q + 1]! - x.at[k]![q]! - timeAt(x.l.drive, x.base + gate[k]![q + 1]!) + timeAt(x.l.drive, x.base + gate[k]![q]!)))
  // The page measures a lap against the outline alone, so a pair is its two laps.
  const says = (x: CompareAnswer, y: CompareAnswer, k: number, by: number[]) => {
    const part = 2 * k + 1, [p, q] = [x.parts[part]!, y.parts[part]!], v = by.map(Math.round) as [number, number, number], corner = { ...x.corners[k]!, laps: [x.corners[k]!.laps[0]!, y.corners[k]!.laps[0]!], thirds: [[0, 0, 0], v] as const }
    return insideOf({ ...x, unsteady: [x.unsteady[0]!, y.unsteady[0]!], spans: [x.spans[0]!, y.spans[0]!], parts: x.parts.map((z, i) => (i === part ? { ...p, ms: [0, v[0] + v[1] + v[2]], level: [p.level[0]!, q.level[0]!] } : z)) }, { ...corner, thirds: [...corner.thirds] }, 1)
  }
  const all = now.flatMap((y) => was.filter((x) => x.l.rec !== y.l.rec).flatMap((x) => gate.flatMap((_, k): Cut[] => {
    if (!x.at[k] || !y.at[k]) return []
    const a = off(x, k), err = off(y, k).map((v, q) => v - a[q]!), i = third[y.l.rec]![k]!
    return err.every(Number.isFinite) ? [{ rough: Math.max(x.a.unsteady[0]!, y.a.unsteady[0]!), slow: Math.min(x.a.corners[k]!.laps[0]!.min, y.a.corners[k]!.laps[0]!.min) < SLOW_MS, planted: i, err, equal: says(x.a, y.a, k, err), lost: says(x.a, y.a, k, err.map((v, q) => v + (q === i ? ms : 0))) }] : []
  })))
  return { all, uncut: [...was, ...now].reduce((s, x) => s + x.at.filter((v) => !v.every(Number.isFinite)).length, 0) }
}

// ---- where braking ends ----------------------------------------------------------------------------------------------------------------------------
const WAYS = ['let go', 'fading out', 'then coasting', 'a second dab'] as const
interface Foot { way: (typeof WAYS)[number]; /** Metres before the slowest place, and over which it fades. */ offM: number; fadeM: number; /** g, rolling. */ drag: number }
const footOf = (r: Dice): Foot => {
  const way = r.u() < 0.15 ? WAYS[3] : WAYS[Math.floor(3 * r.u())]!, fades = way === 'fading out'
  return { way, drag: 0.04 + 0.16 * r.u(), fadeM: fades ? 10 + 18 * r.u() : 2 + 3 * r.u(), offM: way === 'then coasting' ? 8 + 14 * r.u() : way === 'a second dab' ? 14 + 10 * r.u() : 3 * r.u() }
}
/** Every corner is braked for as its foot says, counted back from its slowest place; before that the kart accelerates on. All begin at about one place, which
 *  is what the page asks first: so who lets go sooner brakes harder, up to 1.3 g, and past that begins sooner. */
function braked(d: Driven, apexes: readonly number[], feet: readonly Foot[], r: Dice): { drive: Driven; decel: Float64Array } {
  const n = d.circuit.bend.length, v = Float64Array.from(d.v), decel = new Float64Array(v.length), t = new Float64Array(v.length)
  for (let k = 0; k < d.laps + 2; k++) apexes.forEach((apex, q) => {
    const f = feet[q]!, at = k * n + apex, from = Math.max(0, q ? k * n + apexes[q - 1]! : (k - 1) * n + apexes[apexes.length - 1]!), off = Math.max(0, f.offM + r.n(1)), go = [v[from]!]
    if (at >= v.length - 2) return
    for (let i = from + 1; i <= at; i++) { const w = go[i - from - 1]!; go.push(d.v[i]! > d.v[i - 1]! ? d.v[i]! : Math.min(27.8, Math.sqrt(w * w + 8.8 * Math.max(0, 1 - (w / 28.5) ** 2) * DS))) }
    /** Back from the slowest place, by so many g: where that braking begins. */
    const run = (full: number, { way, fadeM, drag }: Pick<Foot, 'way' | 'fadeM' | 'drag'>, off: number, put?: boolean): number => {
      let w = v[at]!
      for (let i = at - 1; i > from; i--) {
        const u = (at - i - 0.5) * DS, g = way === 'a second dab' && u > 4 && u < 9 ? 0.6 : u < off ? drag : Math.max(drag, full * Math.min(1, (u - off) / fadeM))
        w = Math.sqrt(w * w + 2 * g * G * DS)
        if (w >= go[i - from]!) return i
        if (put) { v[i] = w; decel[i] = g }
      }
      return from
    }
    const begin = run(0.6, { way: 'let go', fadeM: 4, drag: 0.1 }, 2) + Math.round(r.n(1) / DS)
    let lo = 0.35, hi = 1.3
    for (let k = 0; k < 12; k++) { const mid = (lo + hi) / 2; if (run(mid, f, off) < begin) lo = mid; else hi = mid }
    const last = run(hi, f, off, true)
    for (let i = from + 1; i <= last; i++) v[i] = go[i - from]!
  })
  for (let i = 0; i + 1 < t.length; i++) t[i + 1] = t[i]! + (2 * Math.hypot((1 - d.circuit.bend[i % n]! * d.off[i]!) * DS, d.off[i + 1]! - d.off[i]!)) / (v[i]! + v[i + 1]!)
  return { drive: { ...d, v, t }, decel }
}
/** One corner of one pair: how much longer the second brakes, m, as it is told (0: not) and in truth; `same`: two drivers with the same foot. `place`: both begin
 *  at about one place, as far as the page can tell, so that it is asked. `read`: what was read, told or not; null: no one end on one of them. */
export interface Let { rough: number; same: boolean; ways: string; place: boolean; told: number; read: number | null; truth: number }
export function lets(core: Core, legs: readonly Leg[], seed: number, on: Receiver, days = 4, each = 2): Let[] {
  const c = circuitOf(legs), n = c.bend.length, r = dice(seed ^ 0x77), outline = lineFor(core, c, seed, on), plain = driveOf(c, 1, { pace: 1, brake: 1, lineM: 0 }, 1)
  const apexes = Array.from({ length: c.corners }, (_, q) => { let b = -1; for (let i = 0; i < n; i++) if (c.near[i] === q && (b < 0 || plain.v[n + i]! < plain.v[n + b]!)) b = i; return b })
  const feet: Foot[][] = [], recs = Array.from({ length: days }, (_, k) => {
    // Two and two alike; the second two let go in a way of their own, or 8 to 20 m sooner than the first and coast.
    feet.push(k % 2 ? feet[k - 1]! : apexes.map((_, q): Foot => { const own = footOf(r), was = feet[0]?.[q]; return was && was.way !== 'a second dab' && r.u() < 0.6 ? { ...was, way: 'then coasting', fadeM: 3, offM: was.offM + 8 + 12 * r.u() } : own }))
    const x = dice(seed + k), { drive, decel } = braked(driveOf(c, seed + k, { pace: 1 + x.n(0.012), brake: 1, lineM: 1, swingM: 1.5 }, 3), apexes, feet[k]!, r)
    return seenBy(core, c, k, drive, seed + k, on).slice(0, each).map((l) => ({ l, decel, base: before(l), a: alone(l, outline) }))
  }), all = recs.flat()
  // Where each corner's apex is said to be: by the time a lap is there.
  const gate = all[0]!.a.corners.map((_, k) => quantile(all.flatMap((x) => { const p = x.a.corners[k]; return p ? [placeAt(x.l.drive, x.l.startT + x.l.lap.t[Math.round(p.apex * (x.l.lap.t.length - 1))]!) - x.base] : [] }), 0.5))
  /** From where a corner's apex is said to be to its slowest place, metres. */
  const from = (k: number, q: number) => ((apexes[q]! * DS - (gate[k] ?? NaN) + 1.5 * c.length) % c.length) - c.length / 2
  /** The end of the longest braking on the way to a corner, metres before its apex. */
  const end = (x: (typeof all)[number], k: number, q: number): number => {
    const at = Math.round((x.base + gate[k]!) / DS), back = at + Math.round(from(k, q) / DS) - ((apexes[q]! - apexes[(q + apexes.length - 1) % apexes.length]! + n) % n) + 6
    let best = 0, off = NaN
    for (let i = at; i > back && i > 0; i--) if (x.decel[i]! >= 0.3) { const e = i; while (i > back && x.decel[i]! >= 0.3) i--; if (e - i > best) { best = e - i; off = (at - e - 1) * DS } }
    return off
  }
  return all.flatMap((x, i) => all.slice(i + 1).filter((y) => y.l.rec !== x.l.rec).flatMap((y) => {
    const a = compareMany({ laps: [x.l.lap, y.l.lap], ref: 0, outline })
    return a.corners.flatMap((card, k): Let[] => {
      const q = apexes.findIndex((_, p) => Math.abs(from(k, p)) < 15), [f, g] = [card.laps[0]!, card.laps[1]!], truth = q < 0 ? NaN : end(x, k, q) - end(y, k, q)
      if (!Number.isFinite(truth) || f.brakeM === null || g.brakeM === null) return []
      return [{ rough: Math.max(...a.unsteady), same: x.l.rec >> 1 === y.l.rec >> 1, ways: [feet[x.l.rec]![q]!.way, feet[y.l.rec]![q]!.way].sort().join(' / '), place: !differsAt(a, card, 1).brakeM, told: longerM(a, card, 1), read: f.offM === null || g.offM === null ? null : f.offM - g.offM, truth }]
    })
  }))
}
