// What a driver is said to usually lose (mostly.ts, WEB-333), and a corner told with the way out of it (spread.ts outsOf), against laps whose truth is known
// (partTruth.ts). A habit of so much is put into one corner of all of a driver's laps, and into some other corner of the lap that is looked at a slip of
// 0.6 s; and drivers who are equal show the error alone. Read by part_check.ts; web/docs/next/compare.md §9.7 tells what it found.
import { type Usually, type LapIn, opens, usually } from './mostly'
import { type Went1, type Whole, quantile } from './partTruth'
import { outsOf } from './spread'
import { dice } from './truth'
import type { CompareAnswer } from './types'
import { type Item, rowsOf } from './walk'

const mean = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0) / v.length
/** An answer of two laps by their parts alone. */
const answerOf = (ref: { ms: number[]; level: number[]; rough: number }, lap: { ms: number[]; level: number[]; rough: number }): CompareAnswer => ({
  laps: [], corners: [], asks: [0, 0], unsteady: [ref.rough, lap.rough], spans: [0, 1].map(() => ({ brake: [], coast: [], holes: [] })),
  parts: ref.ms.map((v, k) => ({ name: k % 2 ? `C${(k + 1) / 2}` : `way ${k}`, from: k / ref.ms.length, to: (k + 1) / ref.ms.length, ...(k % 2 ? { corner: (k + 1) / 2 } : {}), ms: [v, lap.ms[k]!], level: [ref.level[k]!, lap.level[k]!] })),
})
export const HABITS = [200, 250, 300] as const
/** Of `n` comparisons. `equal`: a usual loss is said of drivers who are equal, by the error alone, `either`: a loss or a gain; `wobble`: a loss, where their laps differ from one another as
 *  people's do, so that the reference may truly have gone better than usual. By the habit's size, with a slip elsewhere and without: how often it is the first row of the
 *  usual list, of the lap's own list, and of the one the page opens with; `other`: the usual list names something else first. */
export interface Mostly { n: number; equal: number; either: number; wobble: number; by: { slip: boolean; ms: number; usual: number; other: number; lap: number; opens: number }[] }
export function mostlySaid(all: readonly Went1[][], rough: number, laps: number, seed = 5): Mostly {
  const m: Mostly = { n: 0, equal: 0, either: 0, wobble: 0, by: [true, false].flatMap((slip) => HABITS.map((ms) => ({ slip, ms, usual: 0, other: 0, lap: 0, opens: 0 }))) }, r = dice(seed)
  for (const track of all) for (const a of new Set(track.map((x) => x.rec))) for (const b of new Set(track.map((x) => x.rec))) {
    if (a === b) continue
    const refs = track.filter((x) => x.rec === a), theirs = track.filter((x) => x.rec === b).slice(0, laps), parts = refs[0]!.parts.shown.length
    if (theirs.length < laps) continue
    const usualOf = (v: readonly Went1[]) => refs[0]!.parts.shown.map((_, k) => mean(v.map((x) => x.parts.truth[k]!))), [own, other] = [usualOf(refs), usualOf(theirs)]
    for (const ref of refs.filter((_, i) => i % 3 === 0)) {
      if (Math.max(ref.rough, Math.round(quantile(theirs.map((x) => x.rough), 0.5))) !== rough) continue
      m.n++
      /** The error alone, on a lap that is as all are; `wob`: and what the lap truly differs from its driver's usual one; `plus`: and what was put in. */
      const as = (x: Went1, wob: number[] | null, plus: Record<number, number> = {}) => ({ rough: x.rough, level: x.parts.level, ms: x.parts.shown.map((v, k) => Math.round(5000 + v - x.parts.truth[k]! + (wob ? x.parts.truth[k]! - wob[k]! : 0) + (plus[k] ?? 0))) })
      const said = (r0: ReturnType<typeof as>, v: ReturnType<typeof as>[]): Usually | null => usually(answerOf(r0, v[0]!), v.map((x): LapIn => ({ timeS: 1, unsteady: x.rough, parts: x.ms.map((ms, k) => ({ ms, level: x.level[k]! })) }))), loss = (u: Usually | null) => !!u?.rows.some((x) => x.told && x.ms > 0)
      const even = said(as(ref, null), theirs.map((x) => as(x, null)))
      if (loss(even)) m.equal++
      if (even?.rows.some((x) => x.told)) m.either++
      if (loss(said(as(ref, own), theirs.map((x) => as(x, other))))) m.wobble++
      const corner = () => 1 + 2 * Math.floor(r.u() * Math.floor(parts / 2)), q = corner(), at = Math.floor(r.u() * laps)
      let q2 = corner()
      while (q2 === q) q2 = corner()
      for (const x of m.by) {
        const r0 = as(ref, own), v = theirs.map((y, i) => as(y, other, { [q]: x.ms, ...(x.slip && i === at ? { [q2]: 600 } : {}) })), u = said(r0, v), a2 = answerOf(r0, v[at]!), first = (y: Item | undefined) => !!y && q >= y.from && q <= y.to
        const [usual, lap] = [u ? rowsOf(a2, 1, u).lose[0] : undefined, rowsOf(a2, 1).lose[0]]
        if (first(usual)) x.usual++
        else if (usual) x.other++
        if (first(lap)) x.lap++
        if (first(opens(u) === 'usual' ? usual : lap)) x.opens++
      }
    }
  }
  return m
}

/** A corner with the way out of it, of pairs of laps. `sums`: each sum's error, ms. Of `equal` pairs of equal laps, `said` have such a row; of the `told` of these drivers, `wrong` go
 *  the other way and `half` are truly under half as large; of `put` corners that lose 0.2 s and 0.1 s more on the way out, `found` have the row. */
export interface Outs { sums: { slow: number[]; corner: number[] }; equal: number; said: number; told: number; wrong: number; half: number; put: number; found: number }
export function outsSaid(wholes: readonly Whole[], rough: number): Outs {
  const o: Outs = { sums: { slow: [], corner: [] }, equal: 0, said: 0, told: 0, wrong: 0, half: 0, put: 0, found: 0 }
  for (const w of wholes) if (w.rough === rough) {
    const err = w.shown.map((v, k) => v - w.truth[k]!), outs = (ms: readonly number[]) => outsOf(answerOf({ ms: ms.map(() => 0), level: w.level, rough }, { ms: ms.map(Math.round), level: w.level, rough }), 1)
    o.equal++
    if (outs(err).length) o.said++
    for (const x of outs(w.shown)) { const was = (w.truth[x.from]! + w.truth[x.to]!) * Math.sign(x.ms); o.told++; if (was <= 0) o.wrong++; if (was < Math.abs(x.ms) / 2) o.half++ }
    for (let k = 1; k + 1 < err.length; k += 2) {
      o.sums[w.slow[k] ? 'slow' : 'corner'].push(err[k]! + err[k + 1]!)
      o.put++
      if (outs(err.map((v, i) => v + (i === k ? 200 : i === k + 1 ? 100 : 0))).some((x) => x.from === k)) o.found++
    }
  }
  return o
}
