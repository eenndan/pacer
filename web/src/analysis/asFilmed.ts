// Recordings as people really have them (SRV-100), made up, with their truth: a drive whose place is known at every moment (compare/truth.ts), and what a pit lane, a roof, a clock, a battery or a second
// session makes of it. On no page: as_filmed_check.ts holds the laps to it, and says what a driver reads where they cannot be known.
import type { Leg, Circuit, Driven } from '../compare/truth'
import { TRACKS, circuitOf, driveOf, placeAt, recorded, timeAt } from '../compare/truth'
import { backwards } from '../compare/layouts'
import type { RawTelemetry } from '../contracts'
import type { RawExtras } from './index'

export type Raw = RawTelemetry & RawExtras
/** The columns a fix has. */
const COLS = ['t', 'mediaT', 'lat', 'lon', 'alt', 'speed', 'speed3d', 'gpsMs', 'dop', 'fix'] as const
type Col = Record<(typeof COLS)[number], Float64Array | Float32Array | Uint8Array>
const pick = (raw: Raw, ids: readonly number[]): Raw => ({ ...raw, ...Object.fromEntries(COLS.map((k) => { const v = (raw as unknown as Col)[k]; return [k, (v as Float64Array).constructor === Float32Array ? Float32Array.from(ids, (i) => v[i]!) : (v as unknown) instanceof Uint8Array ? Uint8Array.from(ids, (i) => v[i]!) : Float64Array.from(ids, (i) => v[i]!)] })) }) as Raw
const all = (raw: Raw): number[] => Array.from(raw.lat, (_, i) => i)
/** Each fix changed in place. */
const each = (raw: Raw, f: (i: number, c: Col) => void): Raw => { const c = raw as unknown as Col; for (let i = 0; i < raw.lat.length; i++) f(i, c); return raw }
const T0 = 1.8e12

export interface Made { name: string; circuit: Circuit; drive: Driven; raw: Raw; /** What was driven at second `m` of the film: the film's clock is the one that is always right. */ at: (m: number) => { drive: Driven; t: number } }
const base = (c: Circuit, seed: number, laps: number, driver = {}, on = {}): { drive: Driven; raw: Raw } => {
  const drive = driveOf(c, seed, { pace: 1, brake: 1, lineM: 1, swingM: 1.5, ...driver }, laps)
  return { drive, raw: recorded(drive, seed, { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46, ...on }) }
}
const LAG = 0.46, same = (t: number): number => t
const chapters = (raw: Raw, at: readonly number[], missing?: { k: number; names: string[] }[]): Raw => {
  // `at`: index of each chapter's first fix.
  const starts = at.map((i, k) => (k ? raw.mediaT[i]! - 0.05 : 0)), end = raw.mediaT[raw.mediaT.length - 1]! + 1
  return { ...raw, chapterFirstIdx: Uint32Array.from(at), chapterMediaStartS: Float64Array.from(starts), chapterDurationS: Float64Array.from(starts, (s, k) => (starts[k + 1] ?? end) - s), ...(missing ? { missingChapters: missing, absentChapters: missing.flatMap((m) => m.names.map((n) => [m.k + 1, n] as [number, string])) } : {}) }
}
/** So many seconds in the pits before it, by `fix` (0: no sky). */
function waiting(raw: Raw, waitS: number, fix: number, restless = 0): Raw {
  const hz = 10, n = Math.round(waitS * hz), src = pick(raw, [...Array.from({ length: n }, () => 0), ...all(raw)]), c = src as unknown as Col
  for (let i = 0; i < src.lat.length; i++) {
    const late = i >= n
    c.t[i] = late ? c.t[i]! + waitS : i / hz; c.mediaT[i] = late ? c.mediaT[i]! + waitS : i / hz + 0.46; c.gpsMs[i] = late ? c.gpsMs[i]! + 1000 * waitS : fix ? T0 + 100 * i : 0
    if (!late) { c.fix[i] = fix; c.dop[i] = fix ? 6 : 99.99; c.speed[i] = c.speed3d[i] = 0; c.lat[i]! += restless * 1e-5 * Math.sin(i / 90); c.lon[i]! += restless * 1e-5 * Math.cos(i / 130) }
  }
  return { ...src, chapterDurationS: Float64Array.of(raw.chapterDurationS[0]! + waitS) }
}
/** One recording and then another in the same file, standing between them for so long. */
export function after(one: Raw, two: Raw, gap: number): { raw: Raw; /** When the second begins, by the clock of the first. */ from: number } {
  const end = one.t.at(-1)!, n = Math.round(gap * 10), a = all(one), last = a.length - 1
  const r = pick(one, [...a, ...Array.from({ length: n }, () => last)]), s = r as unknown as Col, cat = (k: (typeof COLS)[number], by: number): Float64Array => Float64Array.from([...(s[k] as Float64Array), ...((two as unknown as Col)[k] as Float64Array).map((v) => v + by)])
  for (let i = a.length; i < r.t.length; i++) { const u = (i - last) / 10; s.t[i] = end + u; s.mediaT[i] = end + u + 0.46; s.gpsMs[i]! += 1000 * u; s.speed[i] = s.speed3d[i] = 0; s.lat[i]! += 1e-6 * Math.sin(u); s.lon[i]! += 1e-6 * Math.cos(u / 1.3) }   // where a kart stands the place trembles
  const off = end + gap + 0.1
  return { from: off, raw: { ...r, t: cat('t', off), mediaT: cat('mediaT', off), lat: cat('lat', 0), lon: cat('lon', 0), alt: cat('alt', 0), speed: cat('speed', 0), speed3d: cat('speed3d', 0), gpsMs: cat('gpsMs', 1000 * off), dop: Float32Array.from(cat('dop', 0)), fix: Uint8Array.from(cat('fix', 0)), chapterDurationS: Float64Array.of(off + two.t.at(-1)! + 1) } as Raw }
}
/** Under a roof from share `a` to `b` of each lap (past 1: over the line). `how`: no fix; or the last place told on, as good as ever; or the last way gone on with. */
function roofed(c: Circuit, drive: Driven, raw: Raw, a: number, b: number, how: 'none' | 'held' | 'coasts' | 'coasts for long'): Raw {
  let last = -1
  return each(raw, (i, k) => {
    const f = (((placeAt(drive, raw.t[i]!) - 170) / c.length) % 1 + 1) % 1
    if (b > 1 ? f < a && f >= b - 1 : f < a || f >= b) { last = i; return }
    if (how === 'none') { k.fix[i] = 0; k.dop[i] = 99.99; return }
    if (last < 1) return
    if (how === 'coasts' && raw.t[i]! - raw.t[last]! > 4) { k.fix[i] = 0; k.dop[i] = 99.99; return }
    const n = how === 'held' ? 0 : i - last
    k.lat[i] = k.lat[last]! + n * (k.lat[last]! - k.lat[last - 1]!); k.lon[i] = k.lon[last]! + n * (k.lon[last]! - k.lon[last - 1]!)
    if (how === 'held') k.speed[i] = k.speed3d[i] = 0
  })
}
/** The clock of the sky from second `from` on wrong by so much. */
const clock = (raw: Raw, from: number, by: number): Raw => { const r = each(raw, (i, k) => { if (raw.mediaT[i]! - 0.46 >= from) k.gpsMs[i]! += 1000 * by }); const t0 = r.gpsMs![0]!; for (let i = 0; i < r.t.length; i++) r.t[i] = (r.gpsMs![i]! - t0) / 1000 + 0.037; return r }

/** An eight: two loops that cross. */
const EIGHT: readonly Leg[] = [[160], [-90, 20], [120], [-90, 20], [90], [-90, 20], [200], [90, 22], [80], [90, 22], [110], [90, 22]]
/** Two straights beside each other, eleven metres apart. */
const BESIDE: readonly Leg[] = [[260], [-90, 18], [60], [-90, 14], [200], [180, 5.5], [200], [-90, 16], [60], [-90, 16], [270], [-90, 18], [130], [-90, 18]]
/** So far on from where the others have their line it lies across both. */
export const BESIDE_ON_M = 330
export const CIRCUITS = { ...Object.fromEntries(Object.entries(TRACKS).map(([k, v]) => [k, circuitOf(v)])) } as Record<string, Circuit>
export const eight = (): Circuit => circuitOf(EIGHT)
export const beside = (): Circuit => circuitOf(BESIDE)

export function cases(c: Circuit, seed: number): Made[] {
  const out: Made[] = [], add = (name: string, circuit: Circuit, drive: Driven, raw: Raw, real: (t: number) => number = same): void => { out.push({ name, circuit, drive, raw, at: (m) => ({ drive, t: real(m - LAG) }) }) }
  const L = c.length, lapEnd = (d: Driven, n: number): number => timeAt(d, 170 + n * L)
  { const { drive, raw } = base(c, seed, 9); add('nothing wrong', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 9); add('two minutes in the pits, no sky', c, drive, waiting(raw, 120, 0), (t) => t - 120) }
  { const { drive, raw } = base(c, seed, 9); add('two minutes in the pits, a poor sky that wanders', c, drive, waiting(raw, 120, 2, 20), (t) => t - 120) }
  { const { drive, raw } = base(c, seed, 9); const from = lapEnd(drive, 1.4); add('the sky found in lap 2', c, drive, each(raw, (i, k) => { if (raw.t[i]! < from) { k.fix[i] = 0; k.dop[i] = 99.99; k.gpsMs[i] = 0 } }), same) }
  for (const how of ['none', 'held', 'coasts', 'coasts for long'] as const) for (const [w, a, b] of [['the back of the lap', 0.4, 0.73], ['the line', 0.85, 1.18]] as const) {
    const { drive, raw } = base(c, seed, 9), r = roofed(c, drive, raw, a, b, how)
    add(`a roof over ${w}: ${{ none: 'no fix', held: 'the last place told on', coasts: 'the last way gone on with for 4 s', 'coasts for long': 'the last way gone on with' }[how]}`, c, drive, r)
  }
  for (const [w, by] of [['an hour on', 3600], ['18 s back', -18], ['18 s on', 18], ['half a second on', 0.5], ['a year back', -31_536_000]] as const) {
    const { drive, raw } = base(c, seed, 9), from = lapEnd(drive, 4.5), i = raw.t.findIndex((t) => t >= from)
    add(`the clock ${w} from the second chapter`, c, drive, chapters(clock(raw, from, by), [0, i]))
  }
  // Gone on with at another place of the lap, or at the very same: then the lap across it is as long as any.
  for (const told of [true, false]) for (const [w, back] of [['', 7.6], [' and goes on at the same place', 7.32]] as const) {
    const { drive, raw } = base(c, seed, 12), t1 = lapEnd(drive, 4.3), t2 = lapEnd(drive, back), keep = all(raw).filter((i) => raw.t[i]! < t1 || raw.t[i]! >= t2), cut = keep.findIndex((i) => raw.t[i]! >= t2), r = pick(raw, keep)
    for (let i = cut; i < r.mediaT.length; i++) r.mediaT[i]! -= t2 - t1
    add(`the middle chapter is missing${w}${told ? '' : ', and the names do not say so'}`, c, drive, chapters(r, [0, cut], told ? [{ k: 1, names: ['GX020001.MP4'] }] : undefined), (t) => (t < t1 ? t : t + t2 - t1))
  }
  { const { drive, raw } = base(c, seed, 12), end = lapEnd(drive, 8.6); add('the battery ended in lap 9', c, drive, { ...pick(raw, all(raw).filter((i) => raw.t[i]! < end)), chapterDurationS: Float64Array.of(end + 0.5) }) }
  {
    // Ten minutes of standing between two sessions, the second quicker by a hundredth part.
    const one = base(c, seed, 6), two = base(c, seed + 50, 6, { pace: 1.01 }), { raw, from: off } = after(one.raw, two.raw, 600)
    out.push({ name: 'two sessions in one file', circuit: c, drive: one.drive, raw, at: (m) => (m - LAG < off ? { drive: one.drive, t: m - LAG } : { drive: two.drive, t: m - LAG - off }) })
  }
  { const b = backwards(c).circuit, { drive, raw } = base(b, seed, 9); add('the other way round', b, drive, raw) }
  { const e = eight(), { drive, raw } = base(e, seed, 9); add('a figure of eight', e, drive, raw) }
  { const e = beside(), { drive, raw } = base(e, seed, 9); add('two straights eleven metres apart', e, drive, raw) }
  { const { drive, raw } = base(c, seed, 9, { pace: 0.5 }); add('rain: every lap twice as long', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 10, { laps: [1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] }); add('rain from lap 6 on', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 10, { laps: [1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] }); add('rain from lap 3 on', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 11, { laps: [1, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 0.45, 1, 1, 1, 1, 1] }); add('a wet track that dries', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 9, {}, { gps: 'GPS5' }); add('an older camera, 18 a second', c, drive, raw) }
  { const { drive, raw } = base(c, seed, 9, {}, { gps: 'GPS5' }); add('a bridge, and an older camera', c, drive, roofed(c, drive, raw, 0.4, 0.5, 'none')) }
  // The kart drove on for all of it: nobody stopped.
  for (const [w, laps] of [['over a lap', 1.2], ['over two laps', 2.3]] as const) {
    const { drive, raw } = base(c, seed, 9), a = lapEnd(drive, 3.3), b = lapEnd(drive, 3.3 + laps), i0 = raw.t.findIndex((t) => t >= a) - 1
    add(`the last place told on for ${w}`, c, drive, each(raw, (i, k) => { if (i > i0 && raw.t[i]! < b) { k.lat[i] = k.lat[i0]!; k.lon[i] = k.lon[i0]!; k.speed[i] = k.speed3d[i] = 0 } }))
  }
  return out
}
/** Ordinary recordings that a rule for the others might make worse (second reader): so many laps have to count in each, and a saved track keeps its name. */
export function plainOnes(c: Circuit, seed: number): (Made & { count: number })[] {
  const out: (Made & { count: number })[] = [], L = c.length
  const add = (name: string, count: number, f: (i: number, k: Col, lap: number, sinceS: number, d: Driven) => void, laps = 9): void => {
    const { drive, raw } = base(c, seed, laps), t = Float64Array.from(raw.t)
    out.push({ name, circuit: c, drive, count, at: (m) => ({ drive, t: m - LAG }), raw: each(raw, (i, k) => { const lap = Math.floor((placeAt(drive, t[i]!) - 170) / L); f(i, k, lap, t[i]! - timeAt(drive, 170 + lap * L), drive) }) })
  }
  const gone = (i: number, k: Col): void => { k.fix[i] = 0; k.dop[i] = 99.99 }, off = (i: number, k: Col, m: number): void => { k.lat[i]! += m / 111_200 }
  add('a bridge three seconds after the line', 0, (i, k, _, s) => { if (s > 3 && s < 4.5) gone(i, k) })
  add('three holes three seconds after the line', 6, (i, k, lap, s) => { if ([2, 4, 6].includes(lap) && s > 3 && s < 4.3) gone(i, k) })
  add('the line missed on every third pass', 0, (i, k, lap, s, d) => { const to = timeAt(d, 170 + (lap + 1) * L) - timeAt(d, 170 + lap * L) - s; if ((lap % 3 === 0 && s < 0.7) || (lap % 3 === 2 && to < 0.7) || (lap % 3 === 1 && s > 15 && s < 16.2)) gone(i, k) })
  for (const m of [18, 40]) { let had = false; add(`one fix ${m} m off`, 9, (i, k, lap, s) => { if (!had && lap === 3 && s > 12) { had = true; off(i, k, m) } }) }
  add('for a moment 22 m off at one place of each lap', 9, (i, k, _, s) => { if (s > 22 && s < 22.6) off(i, k, 22) })
  return out
}
export type { Circuit, Driven }
