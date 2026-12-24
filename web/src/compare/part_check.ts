// What one part's figure is worth (WEB-241, WEB-269): the limits of types.ts against laps whose truth is known (truth.ts), the page's whole way
// from a receiver's fixes to the parts, by how steady a lap's clock is. npm run check -- truth. With --all, run by itself, more laps of each.

import { readFileSync } from 'node:fs'
import { loadCore } from '../core/index'
import { LAP_LEVELS } from './level'
import { type Seen, type Sum, type Whole, measure, quantile, rms } from './partTruth'
import { type Receiver, TRACKS } from './truth'
import { runsOf } from './spread'
import { SLOW_MS, levelOf, sumLevel } from './types'

const SETS = process.argv.includes('--all') ? 10 : 2
let failed = 0
const fail = (s: string) => { failed++; console.error(`truth: ${s}`) }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  const clean: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
  const seen: Seen[] = [], ways: Sum[] = [], thirds: Sum[] = [], laps: Sum[] = [], wholes: Whole[] = []
  const look = (on: Receiver, many = 4) => {
    const lapErr: number[] = [], rough: number[] = [], byLine: number[] = []
    let unmatched = 0
    for (const legs of Object.values(TRACKS)) for (let k = 0; k < SETS; k++) {
      const m = measure(core, legs, 100 * k + 7, on, 4, many)
      unmatched += m.unmatched
      for (const [to, from] of [[lapErr, m.lapErr], [rough, m.rough], [byLine, m.byLine.map(Math.abs)]] as const) for (const v of from) to.push(v)
      for (const v of m.seen) seen.push(v)
      ways.push(...m.ways)
      thirds.push(...m.thirds)
      laps.push(...m.laps)
      wholes.push(...m.wholes)
    }
    console.log(`truth: ${on.gps}, noise ${on.noise}: a lap time ${rms(lapErr).toFixed(0)} ms (σ); clocks 0 to 3: ${[0, 1, 2, 3].map((r) => rough.filter((x) => x === r).length).join(' ')}; a corner's loss on another lap's line: ${quantile(byLine, 0.5)} / ${quantile(byLine, 0.9)} ms apart`)
    return { lap: rms(lapErr), rough, byLine, unmatched }
  }
  const good = look(clean, 6), steady = laps.filter((x) => !x[1]).map((x) => x[0]), old = look({ ...clean, gps: 'GPS5' })
  for (const noise of [4, 8, 14]) look({ ...clean, noise })
  // The receiver is as good as the best recording that was held against a transponder (docs/ACCURACY.md: 0.0247 s), or the rest says nothing.
  if (!(good.lap > 19 && good.lap < 31)) fail(`a lap time is off by ${good.lap.toFixed(1)} ms, not by the 25 of a real recording`)
  if (good.unmatched + old.unmatched) fail(`${good.unmatched + old.unmatched} laps are not matched by corner`)
  // Which it is, by a lap's own trace.
  const share = (r: number[]) => r.filter((x) => x > 0).length / r.length
  if (share(good.rough) > 0.02 || share(old.rough) < 0.98) fail(`${(100 * share(good.rough)).toFixed(1)}% of the good laps are called unsteady, ${(100 * share(old.rough)).toFixed(1)}% of GPS5's`)
  // Whose lap the track's line was taken from is nobody's loss (107 ms before WEB-269; what is left is where a corner begins on either line).
  if (quantile(good.byLine, 0.9) > 70) fail(`on another lap's line one corner in ten is ${quantile(good.byLine, 0.9)} ms another`)
  // 2σ of the difference, as the lap's 0.07 s is, and with a steady clock not much under the limit: that would hide what can be told.
  // Neighbouring parts told together (WEB-290). Two equal laps show the error alone: over a whole lap they are seldom said to differ anywhere.
  const runs = (w: Whole, ms: readonly number[]) => runsOf({ parts: ms.map((v, k) => ({ name: '', from: k, to: k + 1, ...(w.corner[k] ? { corner: k } : {}), ms: [0, v], level: [w.level[k]!, w.level[k]!] })), unsteady: [w.rough, w.rough], spans: [0, 1].map(() => ({ brake: [], coast: [], holes: [] })) }, 1)
  for (const r of [0, 1, 2]) {
    const of = wholes.filter((w) => w.rough === r), equal = of.filter((w) => runs(w, w.shown.map((v, k) => Math.round(v - w.truth[k]!))).length).length / of.length
    const told = of.flatMap((w) => runs(w, w.shown).map((x) => [x.ms, w.truth.slice(x.from, x.to + 1).reduce((p, q) => p + q, 0)] as const)), wrong = told.filter(([is, was]) => is * was <= 0).length / Math.max(1, told.length)
    if (equal > 0.02 || wrong > 0.02) fail(`clock ${r}: ${(100 * equal).toFixed(1)}% of equal laps have a run of parts, ${(100 * wrong).toFixed(1)}% of the runs go the wrong way`)
    console.log(`truth: clock ${r}, parts together: said of ${(100 * equal).toFixed(1)}% of ${of.length} pairs of equal laps; of ${told.length} said of these drivers ${(100 * wrong).toFixed(1)}% the wrong way, ${(100 * told.filter(([is, was]) => was * Math.sign(is) < Math.abs(is) / 2).length / Math.max(1, told.length)).toFixed(0)}% truly under half as large`)
  }
  for (const r of [0, 1, 2, 3]) {
    const of = seen.filter((x) => !x.same && x.rough === r), err = (v: Seen[]) => v.map((x) => x.shown - x.truth), mine = (v: Sum[]) => v.filter((x) => x[1] === r).map((x) => x[0]), says: string[] = []
    const near = (what: string, v: number[], level: number) => { const is = 2 * rms(v); says.push(`${what} ${is.toFixed(0)} (${level})`); if (is > 1.12 * level || (!r && is < 0.7 * level)) fail(`clock ${r}, ${what}: 2σ is ${is.toFixed(0)} ms, the limit ${level}`) }
    near('a corner', err(of.filter((x) => x.corner && !x.slow)), levelOf(SLOW_MS + 1, r))
    near('a slow corner', err(of.filter((x) => x.slow)), levelOf(SLOW_MS - 1, r))
    near('a way', err(of.filter((x) => !x.corner)), levelOf(undefined, r))
    near('all the ways', mine(ways), sumLevel({ unsteady: [r] }, 'ways'))
    // The first is what a real recording was timed at, so it is held against the receiver that is as good as that one. A poorer one whose clock looks
    // steady all the same is called level too seldom (compare.md §9.2): it is said, not hidden.
    near('a lap time', r ? mine(laps) : steady, 1000 * LAP_LEVELS[r]!)
    if (!r) says.push(`and of every receiver ${(2 * rms(mine(laps))).toFixed(0)}`)
    near('a third', mine(thirds), sumLevel({ unsteady: [r] }, 'third'))
    // And what is then shown: seldom where two drivers were the same, and seldom of the wrong sign. The last only up to clock 1: past it these
    // drivers, 0.05 s apart in a corner, are nearer than GPS can tell, and what little is shown is chance. Real laps were several times further apart.
    const corners = of.filter((x) => x.corner), shown = corners.filter((x) => Math.abs(x.shown) >= x.level), wrong = shown.filter((x) => x.shown * x.truth <= 0).length / Math.max(1, shown.length)
    const even = corners.filter((x) => Math.abs(x.truth) < 30), called = even.filter((x) => Math.abs(x.shown) >= x.level).length / Math.max(1, even.length)
    if ((r < 2 && wrong > 0.05) || called > 0.07) fail(`clock ${r}: ${(100 * wrong).toFixed(1)}% of the corners shown go the wrong way, ${(100 * called).toFixed(1)}% of the even ones are shown`)
    console.log(`truth: clock ${r}, 2σ of a difference (the limit), ms: ${says.join(', ')}; ${corners.length} corners, ${(100 * shown.length / Math.max(1, corners.length)).toFixed(0)}% shown, of them ${(100 * wrong).toFixed(1)}% the wrong way; of those within 30 ms ${(100 * called).toFixed(1)}% are shown`)
  }
}
main().then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
