// How far a part's figure is from the truth (WEB-241): recordings of known laps (truth.ts) go the page's whole way, and every edge is
// set against when the kart was really there. compare/part_check.ts holds what is found; web/docs/next/compare.md tells it.

import { lapColumnsOf } from '../analysis/delta'
import { contextOf, isoDay, type Item, itemsOf, type Outcome, samples, type Unplaced, verdict } from '../analysis/focus'
import { analyzeDetailed } from '../analysis/index'
import { interp } from '../analysis/lag'
import type { Session } from '../contracts'
import type { Core } from '../core/index'
import type { LapTelemetry, Track } from '../social/contracts'
import { telemetryOfLap } from '../social/fromSession'
import { makeTrace } from '../social/maths'
import { lineOf } from './align'
import { type Class, classes, judged, placed, usual as usualOf } from './sameEdges'
import { clockOf } from './level'
import { type Circuit, type Driven, type Driver, type Leg, type Receiver, circuitOf, dice, driveOf, placeAt, recorded, seedOf, timeAt } from './truth'
import { SLOW_MS } from './types'
import { compareMany } from './work'

export interface TrueLap { rec: number; startT: number; lap: LapTelemetry; drive: Driven }
/** The clean laps of one recording, as the page would share them. */
export function lapsOf(core: Core, c: Circuit, rec: number, seed: number, on: Receiver, laps: number, as: Partial<Driver> = {}): TrueLap[] {
  const r = dice(seed), drive = driveOf(c, seed, { pace: 1 + r.n(0.012), brake: 1 + r.n(0.04), lineM: 1, swingM: 1.5, ...as }, laps)   // the laps of two drivers are 1 to 6 m apart
  const { session: s } = analyzeDetailed(recorded(drive, seed, on), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c)] })
  return s.laps.flatMap((l) => { const lap = l.clean ? telemetryOfLap(s, l) : null; return lap ? [{ rec, startT: l.startT, lap: on.openMs ? { ...lap, openMs: on.openMs } : lap, drive }] : [] })
}

/** Every part of one pair of two recordings, in the lap's order: what is shown and what is true, ms, the second lap against the first. */
export interface Whole { rough: number; shown: number[]; truth: number[]; level: number[]; corner: boolean[]; slow: boolean[] }
/** Error in ms, and the worse lap's clock. */
export type Sum = readonly [ms: number, rough: number]
/** One part of one pair: ms, the second lap against the first. `partS`: how long it takes. */
export interface Seen { same: boolean; corner: boolean; /** Under this it is called level, and `slow`: a slow corner. */ level: number; /** The worse lap's (steady.ts). */ rough: number; slow: boolean; name: string; partS: number; shown: number; truth: number }
/** One lap through every corner (WEB-306): what is shown and what is true, ms, what it asks for, and whose recording it is. */
export interface Went1 { rec: number; rough: number; lapS: number; shown: number[]; truth: number[]; level: number[]; /** The same of every part, the ways between them too (WEB-333), and which corners are slow in this lap. */ parts: { shown: number[]; truth: number[]; level: number[] }; slow: boolean[] }
export function measure(core: Core, legs: readonly Leg[], seed: number, on: Receiver, days: number, laps: number, ): { seen: Seen[]; /** How far every edge of every lap is from its place, by the clock, ms. */ edges: number[]; lapErr: number[]; /** All the straights of a pair together, and each third of the lap: shown less true, ms, and the worse lap's clock. Of two recordings. */ ways: Sum[]; thirds: Sum[]; /** Two lap times' difference, shown less true, ms, and the worse lap's clock by its trace (level.ts). Of two recordings. */ laps: Sum[]; /** Of the laps, how unsteady each is (steady.ts). */ rough: number[]; /** A corner's figure of two recordings on this track's line less that on another lap's, ms. */ byLine: number[]; wholes: Whole[]; passes: Went1[]; recs: TrueLap[][]; outline: Track['outline']; unmatched: number } {
  const c = circuitOf(legs), outline = lineThrough(lapsOf(core, c, -1, seed + 1000, on, 3)[0]!.lap)
  const recs = Array.from({ length: days }, (_, k) => lapsOf(core, c, k, seed + k, on, laps)), all = recs.flat(), seen: Seen[] = [], edges: number[] = [], lapErr: number[] = [], ways: Sum[] = [], thirds: Sum[] = [], pairs: Sum[] = [], byLine: number[] = [], wholes: Whole[] = []
  let unmatched = 0
  // Where each lap's edges are said to be, by its own clock and so by the kart's true place then.
  const said = all.map((l) => { const a = compareMany({ laps: [l.lap], ref: 0, outline }); if (!a.laps[0]!.real) unmatched++; let t = l.startT; return { a, at: [t, ...a.parts.map((p) => (t += p.ms[0]! / 1000))] } })
  // The same laps on the line of another driver's lap: where that has the same corners, each should come to the same.
  const line2 = lineThrough(lapsOf(core, c, -2, seed + 2000, on, 3)[0]!.lap), again = all.map((l) => compareMany({ laps: [l.lap], ref: 0, outline: line2 }).parts)
  const names = said[0]!.a.parts.map((p) => p.name), L = c.length
  const places = said.map((q, i) => q.at.map((t) => placeAt(all[i]!.drive, t)))
  const base = places.map((p) => Math.floor((p[1]! - 1) / L) * L)
  // An edge's place is where the laps have it in the middle: what it is off by for all of them is nobody's loss or gain.
  const gate = names.concat('end').map((_, k) => { const v = places.map((p, i) => p[k]! - base[i]!).sort((a, b) => a - b); return v[v.length >> 1]! })
  const really = all.map((l, i) => gate.map((g) => timeAt(l.drive, base[i]! + g)))
  all.forEach((_, i) => gate.forEach((_, k) => edges.push(1000 * (said[i]!.at[k]! - really[i]![k]!))))
  all.forEach((l, i) => lapErr.push(1000 * (l.lap.t[l.lap.t.length - 1]! - (really[i]![gate.length - 1]! - really[i]![0]!))))
  const passes = all.flatMap((l, i): Went1[] => { const { parts, unsteady } = said[i]!.a, odd = <T>(v: readonly T[]) => v.filter((_, k) => k % 2); return parts.length !== names.length ? [] : [{ rec: l.rec, rough: unsteady[0]!, lapS: l.lap.t[l.lap.t.length - 1]!, shown: odd(parts.map((p) => p.ms[0]!)), truth: odd(parts.map((_, k) => 1000 * (really[i]![k + 1]! - really[i]![k]!))), level: odd(parts.map((p) => p.level[0]!)), parts: { shown: parts.map((p) => p.ms[0]!), truth: parts.map((_, k) => 1000 * (really[i]![k + 1]! - really[i]![k]!)), level: parts.map((p) => p.level[0]!) }, slow: said[i]!.a.corners.map((c) => c.laps[0]!.min < SLOW_MS) }] })
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    // The page measures a lap against the outline alone, so a pair's parts are the two laps' own (compare/check.ts holds that).
    const [p, q] = [said[i]!.a.parts, said[j]!.a.parts], same = all[i]!.rec === all[j]!.rec, rough = Math.max(said[i]!.a.unsteady[0]!, said[j]!.a.unsteady[0]!), [p2, q2] = [again[i]!, again[j]!]
    if (p.length !== names.length || q.length !== names.length) continue
    if (!same) pairs.push([lapErr[j]! - lapErr[i]!, Math.max(clockOf(all[i]!.lap), clockOf(all[j]!.lap))])
    const third = [0, 0, 0]
    let sum = 0
    names.forEach((name, k) => {
      if (!same && k % 2 && p2.length === names.length && q2.length === names.length) byLine.push(q[k]!.ms[0]! - p[k]!.ms[0]! - q2[k]!.ms[0]! + p2[k]!.ms[0]!)
      const one: Seen = { same, rough, corner: k % 2 === 1, level: Math.max(p[k]!.level[0]!, q[k]!.level[0]!), slow: k % 2 === 1 && [said[i]!, said[j]!].some((s) => s.a.corners[k >> 1]!.laps[0]!.min < SLOW_MS), name, partS: p[k]!.ms[0]! / 1000, shown: q[k]!.ms[0]! - p[k]!.ms[0]!, truth: 1000 * (really[j]![k + 1]! - really[j]![k]! - really[i]![k + 1]! + really[i]![k]!) }
      seen.push(one)
      if (!one.corner) sum += one.shown - one.truth
      third[Math.min(2, Math.floor(1.5 * (p[k]!.from + p[k]!.to)))]! += one.shown - one.truth
    })
    if (!same) { const own = seen.slice(-names.length); wholes.push({ rough, shown: own.map((v) => v.shown), truth: own.map((v) => v.truth), level: own.map((v) => v.level), corner: own.map((v) => v.corner), slow: own.map((v) => v.slow) }); ways.push([sum, rough]); thirds.push(...third.map((v): Sum => [v, rough])) }
  }
  return { seen, edges, lapErr, ways, thirds, laps: pairs, rough: said.map((s) => s.a.unsteady[0]!), byLine, wholes, passes, recs, outline, unmatched }
}
/** The track's line, taken from one lap. */
export const lineThrough = (l: LapTelemetry): Track['outline'] => lineOf(makeTraceOf(l))
const makeTraceOf = (l: LapTelemetry) => { const n = l.t.length; return makeTrace({ dist: Float64Array.from({ length: n }, (_, i) => (l.lengthM * i) / (n - 1)), t: l.t, speed: l.speed, x: l.x, y: l.y }, l.t[n - 1]!)! }

export const quantile = (v: readonly number[], q: number): number => { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]! }
export const rms = (v: readonly number[]): number => Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length)

// ---- a corner in one session beside the same corner in another (WEB-320) ---------------------------------------------------------------------------
export interface Rec { s: Session; drive: Driven }
/** A whole recording. `lineM`: its start line is so far further on than the track's; `as`: a driver who drives otherwise. */
export function recordingOf(core: Core, c: Circuit, seed: number, on: Receiver, laps: number, lineM = 0, as: Partial<Driver> = {}): Rec {
  const r = dice(seed), drive = driveOf(c, seed, { pace: 1 + r.n(0.012), brake: 1 + r.n(0.04), lineM: 1, swingM: 1.5, ...as }, laps)
  return { drive, s: analyzeDetailed(recorded(drive, seed, on), core, { key: `${seed}`, name: '', bytes: 0 }, { gpsLagS: on.lagS, deferG: true, tracks: [seedOf(c, lineM)] }).session }
}
const DAY = [Date.UTC(2026, 0, 10, 12), Date.UTC(2026, 1, 10, 12)] as const
export const ctxOf = (s: Session, k: 0 | 1) => ({ ...contextOf(s, `rec${k}`, 'Truth'), track: 'Truth', startMs: DAY[k], date: isoDay(DAY[k]), verified: true, degraded: false })
export const picksOf = ({ s }: Rec): Item[] => (s.corners?.list ?? []).flatMap((q) => itemsOf(s, [q.n], ctxOf(s, 0)))
export const since = (a: Rec, b: Rec, items: readonly Item[], load = async (): Promise<Session | undefined> => a.s): Promise<Outcome[]> =>
  judged(b.s, ctxOf(b.s, 1), items, { rec0: DRY, rec1: DRY }, '2026-03-01', true, load).then((r) => r.outcomes)
const DRY = { conditions: 'dry' } as Parameters<typeof judged>[3][string]
/** The change of the usual pass, s: what is true; by the same shares of two best laps, as it was; between the same edges; by the corners as each session found them. */
export interface Change { truth: number; shares: number | null; edges: number | null; found: number | null; lost: Unplaced; o: Outcome; /** What the shares had told. */ was: Outcome; /** What is told, for a true change of so many seconds, with this step. */ kind: Class; says: (trueS: number, step: number) => number }
export async function changes(a: Rec, b: Rec): Promise<{ all: Change[]; /** The two found another number of corners. */ apart: boolean }> {
  const items = picksOf(a), theirs = picksOf(b), out = await since(a, b, items), at = placed(a.s, b.s, items), { length } = a.drive.circuit
  // Where every corner has a figure, what was measured is in the outcomes already.
  const shares = samples(b.s, items.map((i) => [i.enter, i.exit])), edges = out.every((o) => o.delta !== null) ? out.map((o) => ({ then: o.item, now: o.now })) : usualOf(a.s, b.s, items)
  const what = classes(a.s, b.s), was = verdict(items, ctxOf(b.s, 1), shares, { rec0: DRY, rec1: DRY }, '2026-03-01').outcomes
  const clean = (r: Rec) => r.s.laps.filter((l) => l.valid && l.clean), lapAt = (r: Rec, t: number) => Math.round((placeAt(r.drive, t) - 170) / length) * length   // the metres driven before this lap
  // Where the kart truly was at the first session's edges, by the clocks of its laps: the middle one of them all is the place.
  const total = a.s.corners!.refDistM, gate = (f: number) => quantile(clean(a).flatMap((l) => {
    const w = l.n === a.s.corners!.refLapN ? null : l.warpToBest, d = w ? interp([f * total], w.best, w.lap)[0]! : f * total, L = lapColumnsOf(a.s, l)!
    return [placeAt(a.drive, l.startT + interp([d], L.dist, L.elapsed)[0]!) - lapAt(a, l.startT)]
  }), 0.5)
  const usual = (r: Rec, p: number, q: number) => { const v = clean(r).map((l) => { const o = lapAt(r, l.startT); return timeAt(r.drive, o + q) - timeAt(r.drive, o + p) }).sort((x, y) => x - y), k = v.length >> 1; return v.length % 2 ? v[k]! : (v[k - 1]! + v[k]!) / 2 }
  return { apart: items.length !== theirs.length, all: items.map((i, k): Change => {
    const p = gate(i.enter), q = gate(i.exit), own = theirs.find((x) => x.cid === i.cid), by = (m: number | undefined) => (m === undefined ? null : m - i.median)
    const truth = usual(b, p, q) - usual(a, p, q), { then, now } = edges[k]!, on = typeof at[k] !== 'string' && !!then && !!now
    const says = (trueS: number, step: number): number => {
      if (!on) return 0
      const o = verdict([{ ...i, ...then }], ctxOf(b.s, 1), [{ ...now, median: now.median - truth + trueS }], { rec0: DRY, rec1: DRY }, '2026-03-01', true, [{ levelS: step }]).outcomes[0]!
      return o.kind === 'improved' ? -1 : o.kind === 'slower' ? 1 : 0
    }
    return { says, kind: typeof at[k] === 'string' ? { slow: false, clock: 0 } : what([i.enter, i.exit], at[k]), truth, shares: by(shares[k]?.median), edges: on ? now.median - then.median : null, found: by(own?.median), lost: typeof at[k] === 'string' ? at[k] as Unplaced : '', o: out[k]!, was: was[k]! }
  }) }
}
