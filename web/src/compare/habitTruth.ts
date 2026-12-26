// When a pass is called unlike its driver's other laps (habit.ts `unusual`), against whole recordings of drivers whose laps spread as people's do
// (WEB-319): a first lap or two to learn, tyres, one lap in eight behind somebody, and four laps 3 to 6 % slower from line to line. Every lap is asked
// about beside all the others, and beside the three that a friend's file holds. Read by part_check.ts; web/docs/next/compare.md §9.5 tells what it found.
import type { Core } from '../core/index'
import { better } from './better'
import { LAPS_MOST, type Went, evenly, paceOf, unusual } from './habit'
import { lapsOf, lineThrough, quantile } from './partTruth'
import { type Receiver, TRACKS, circuitOf, dice, placeAt, timeAt } from './truth'
import { partLevel } from './types'
import { compareMany } from './work'

const LAPS = 40, ODD = 4
interface Lap { rough: number; /** Every part, ms: what is shown, and what is true. */ ms: number[]; truth: number[]; level: number[]; /** Slower as a whole than the middle lap, a share. */ off: number; slow: boolean }
const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0), mid = (v: readonly number[]): number => quantile(v, 0.5)

/** How quick each lap of a recording is as a whole; the lap before the first is one too. */
function form(seed: number): { pace: number[]; tyres: number[]; slow: Set<number> } {
  const r = dice(seed ^ 0x77aa11), slow = new Set<number>()
  while (slow.size < ODD) slow.add(1 + Math.floor(r.u() * LAPS))
  // Half of the slow ones on every part of the lap, half through the corners alone.
  const cold = new Set([...slow].slice(0, ODD / 2)), lost = Array.from({ length: LAPS + 2 }, (_, k) => (slow.has(k) ? 0.03 + 0.03 * r.u() : 0))
  return { slow, tyres: lost.map((v, k) => (cold.has(k) ? 1 - v : 1)), pace: Array.from({ length: LAPS + 2 }, (_, k) => 1 - 0.03 * Math.exp(-k / 5) - (0.006 * k) / LAPS + r.n(0.005) - (r.u() < 0.12 ? 0.015 + 0.015 * r.u() : 0) - (cold.has(k) ? 0 : lost[k]!)) }
}
function driver(core: Core, legs: (typeof TRACKS)['club'], seed: number, on: Receiver): Lap[] {
  const c = circuitOf(legs), outline = lineThrough(lapsOf(core, c, -1, seed + 1000, on, 3)[0]!.lap), as = form(seed)
  const all = lapsOf(core, c, 0, seed, on, LAPS, { laps: as.pace, tyres: as.tyres, wobble: 1.6 }).map((l) => { const a = compareMany({ laps: [l.lap], ref: 0, outline }); let t = l.startT; return { l, a, at: [t, ...a.parts.map((p) => (t += p.ms[0]! / 1000))].map((s) => placeAt(l.drive, s)) } })
  const parts = Math.max(...all.map((x) => x.a.parts.length)), ok = all.filter((x) => x.a.parts.length === parts), from = ok.map((x) => Math.floor((x.at[1]! - 1) / c.length))
  // An edge's place is where the laps have it in the middle, as in partTruth.ts.
  const gate = ok[0]!.at.map((_, q) => mid(ok.map((x, i) => x.at[q]! - from[i]! * c.length)))
  const laps = ok.map(({ l, a }, i): Lap => { const t = gate.map((g) => timeAt(l.drive, from[i]! * c.length + g)); return { rough: a.unsteady[0]!, ms: a.parts.map((p) => p.ms[0]!), truth: a.parts.map((_, q) => 1000 * (t[q + 1]! - t[q]!)), level: a.parts.map((p) => p.level[0]!), off: 0, slow: as.slow.has(from[i]!) } })
  const usual = mid(laps.map((x) => sum(x.truth)))
  for (const x of laps) x.off = sum(x.truth) / usual - 1
  return laps
}

/** `laps` asked about, `corners` of them. `same`: laps with a line though all are driven the same. `good`, `bad`: of a pass 0.6 s quicker, slower than this driver's at this lap's
 *  pace, those told so. `quicker`, `slower`: what is said of the laps as they were driven, to be usual; `whole`: of them, only the lap's pace; `slow`: said of the laps slower as a whole. */
export interface Habit { laps: number; corners: number; same: number; good: number; bad: number; quicker: number; slower: number; whole: number; slow: number; slowLaps: number }
/** Which of the others are asked, the quickest first. */
export type Asks = (others: readonly Lap[]) => Lap[]
export const ASKS = { all: (o) => evenly(o, LAPS_MOST - 1), file: (o) => evenly(o, 3), best: (o) => o.slice(0, 3) } satisfies Record<string, Asks>

export const driversOf = (core: Core, on: readonly Receiver[], sets: number): Lap[][] => on.flatMap((r) => Object.values(TRACKS).flatMap((legs) => Array.from({ length: sets }, (_, k) => driver(core, legs, 100 * k + 7, r))))
export function habits(drivers: readonly Lap[][], rough: number, asks: Asks, paced = true): Habit {
  const h: Habit = { laps: 0, corners: 0, same: 0, good: 0, bad: 0, quicker: 0, slower: 0, whole: 0, slow: 0, slowLaps: 0 }
  const say = (x: Lap, rest: readonly Lap[], q: number) => {
    const went = (y: Lap): Pick<Went, 'ms' | 'level' | 'pace'> => ({ ms: y.ms[q]!, level: y.level[q]!, ...(paced && y !== x ? { pace: paceOf(x.ms.map((v, k) => ({ ms: [v, y.ms[k]!], ...(k % 2 ? { corner: k } : {}) })), 0, 1, q) } : {}) })
    return unusual(went(x), asks(rest).map(went))
  }
  for (const all of drivers) {
    const usual = all[0]!.truth.map((_, q) => mid(all.map((y) => y.truth[q]!))), as = (y: Lap): Lap => ({ ...y, ms: y.ms.map((v, q) => v - y.truth[q]! + usual[q]!) }), sorted = (v: Lap[]) => v.sort((a, b) => sum(a.ms) - sum(b.ms))
    for (const x of all) if (x.rough === rough) {
      const rest = sorted(all.filter((y) => y !== x)), alike = sorted(rest.map(as)), one = as(x)
      let same = false
      h.laps++
      if (x.slow) h.slowLaps++
      for (let q = 1; q < x.ms.length; q += 2) {
        h.corners++
        same ||= !!say(one, alike, q)
        for (const by of [-600, 600]) { const u = say({ ...x, ms: x.ms.map((v, k) => (k === q ? v - x.truth[q]! + usual[q]! * (1 + x.off) + by : v)) }, rest, q); if (u && u.byMs * by < 0) h[by < 0 ? 'good' : 'bad']++ }
        const u = say(x, rest, q)
        if (!u) continue
        h[u.byMs > 0 ? 'slower' : 'quicker']++
        if (x.slow) h.slow++
        if (Math.sign(u.byMs) * mid(rest.map((y) => y.truth[q]! - (x.truth[q]! * (1 + y.off)) / (1 + x.off))) < Math.abs(u.byMs) / 2) h.whole++
      }
      if (same) h.same++
    }
  }
  return h
}

/** Of pairs of a recording's laps, no part of which GPS can tell apart: how often another of its laps is named as quicker in a corner than both (better.ts). `equal`: where all laps are
 *  driven the same, so by the error alone; `said`: as they were driven; of these `wrong` were not quicker there than both, `half` by less than half of what is said. */
export interface Named { pairs: number; equal: number; said: number; wrong: number; half: number }
export function named(drivers: readonly Lap[][]): Named {
  const o: Named = { pairs: 0, equal: 0, said: 0, wrong: 0, half: 0 }, level = (a: Lap, b: Lap) => a.ms.every((v, q) => Math.abs(v - b.ms[q]!) < partLevel({ level: [a.level[q]!, b.level[q]!] }))
  for (const all of drivers) {
    const usual = all[0]!.truth.map((_, q) => mid(all.map((y) => y.truth[q]!))), as = (y: Lap): Lap => ({ ...y, ms: y.ms.map((v, q) => v - y.truth[q]! + usual[q]!) }), parts = usual.map((_, q) => (q % 2 ? { corner: q } : {}))
    const ask = (v: readonly Lap[], i: number, j: number) => { const into = (x: Lap) => ({ timeS: 1, unsteady: x.rough, key: `${v.indexOf(x)}`, parts: x.ms.map((ms, q) => ({ ms, level: x.level[q]! })) }); return better(parts, [v[i]!, v[j]!].map(into), v.filter((_, k) => k !== i && k !== j).map(into)) }
    const same = all.map(as)
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      if (level(same[i]!, same[j]!) && ++o.pairs && ask(same, i, j)) o.equal++
      const x = level(all[i]!, all[j]!) ? ask(all, i, j) : null
      if (!x) continue
      const by = Math.min(...[i, j].map((k) => all[k]!.truth[x.n]!)) - all[Number(x.key)]!.truth[x.n]!
      o.said++
      if (by <= 0) o.wrong++
      if (by < x.ms / 2) o.half++
    }
  }
  return o
}
