// What one part's figure is worth (WEB-241): the limits of types.ts against laps whose truth is known (truth.ts), the page's whole way
// from a receiver's fixes to the parts. npm run check -- truth. With --all, run by itself, it adds the receivers that web/docs/next/compare.md §9 tells.

import { readFileSync } from 'node:fs'
import { loadCore } from '../core/index'
import { type Seen, measure, quantile, rms } from './partTruth'
import { type Receiver, TRACKS } from './truth'
import { SLOW_MS, levelOf, sumLevel } from './types'

const full = process.argv.includes('--all'), SETS = full ? 20 : 4
let failed = 0
const fail = (s: string) => { failed++; console.error(`truth: ${s}`) }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  const look = (on: Receiver, sets: number) => {
    const seen: Seen[] = [], edges: number[] = [], laps: number[] = [], ways: number[] = [], thirds: number[] = []
    let rough = 0
    for (const legs of Object.values(TRACKS)) for (let k = 0; k < sets; k++) {
      const m = measure(core, legs, 100 * k + 7, on, 3, 7)
      if (m.unmatched) fail(`${m.unmatched} laps are not matched by corner`)
      for (const [to, from] of [[edges, m.edges], [laps, m.lapErr], [ways, m.ways], [thirds, m.thirds]] as const) for (const v of from) to.push(v)
      for (const v of m.seen) seen.push(v)
      rough += m.rough
    }
    const of = (same: boolean, corner: boolean, slow = false) => {
      const all = seen.filter((x) => x.same === same && x.corner === corner && x.slow === slow), off = all.map((x) => Math.abs(x.shown - x.truth))
      return { all, two: 2 * rms(off), says: `${quantile(off, 0.5).toFixed(0)} / ${quantile(off, 0.9).toFixed(0)} / ${(2 * rms(off)).toFixed(0)}` }
    }
    const r = { corner: of(false, true), slow: of(false, true, true), way: of(false, false), ways: 2 * rms(ways), third: 2 * rms(thirds), lap: rms(laps), rough: rough / laps.length }, abs = edges.map(Math.abs)
    console.log(`truth: ${on.gps}, noise ${on.noise}, drift ${on.driftS} s: a lap time ${r.lap.toFixed(0)} ms (σ), an edge ${quantile(abs, 0.5).toFixed(0)} / ${quantile(abs, 0.9).toFixed(0)}, ${(100 * r.rough).toFixed(0)}% unsteady; median / p90 / 2σ of a difference, ms, two recordings (one): corner ${r.corner.says} (${of(true, true).says}), slow corner ${r.slow.says} (${of(true, true, true).says}), way ${r.way.says} (${of(true, false).says}); 2σ of all the ways ${r.ways.toFixed(0)}, of a third ${r.third.toFixed(0)}`)
    return r
  }
  const clean: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }, good = look(clean, SETS), old = look({ ...clean, gps: 'GPS5' }, SETS)
  // The receiver is as good as the best recording that was held against a transponder (docs/ACCURACY.md: 0.0247 s), or the rest says nothing.
  if (!(good.lap > 19 && good.lap < 31)) fail(`a lap time is off by ${good.lap.toFixed(1)} ms, not by the 25 of a real recording`)
  // Which of the two a lap is, by its own trace.
  if (good.rough > 0.02 || old.rough < 0.98) fail(`${(100 * good.rough).toFixed(1)}% of the good laps are called unsteady, ${(100 * old.rough).toFixed(1)}% of GPS5's`)
  // 2σ of the difference, as the lap's 0.07 s is, and not much under the limit: that would hide what can be told.
  for (const [r, u, of] of [[good, false, 'GPS9'], [old, true, 'GPS5']] as const) {
    const near = (what: string, is: number, level: number) => { if (is > 1.12 * level || is < 0.7 * level) fail(`${of}, ${what}: 2σ is ${is.toFixed(0)} ms, the limit ${level}`) }
    near('a corner', r.corner.two, levelOf(SLOW_MS + 1, u))
    near('a slow corner', r.slow.two, levelOf(SLOW_MS - 1, u))
    near('a way', r.way.two, levelOf(undefined, u))
    near('all the ways', r.ways, sumLevel({ unsteady: [u] }, 'ways'))
    near('a third', r.third, sumLevel({ unsteady: [u] }, 'third'))
    // And what is then shown: seldom of the wrong sign, seldom where two drivers were the same.
    const corners = [...r.corner.all, ...r.slow.all], shown = corners.filter((x) => Math.abs(x.shown) >= x.level), wrong = shown.filter((x) => x.shown * x.truth <= 0).length / shown.length
    const even = corners.filter((x) => Math.abs(x.truth) < 30), called = even.filter((x) => Math.abs(x.shown) >= x.level).length / even.length
    if (wrong > 0.05 || called > 0.07) fail(`${of}: ${(100 * wrong).toFixed(1)}% of the corners shown go the wrong way, ${(100 * called).toFixed(1)}% of the even ones are shown`)
    console.log(`truth: ${of}: ${(100 * wrong).toFixed(1)}% of the corners shown go the wrong way, and ${(100 * called).toFixed(1)}% of those within 30 ms are shown`)
  }
  if (full) for (const on of [{ ...clean, driftS: 30 }, { ...clean, noise: 4 }, { ...clean, gps: 'GPS5' as const, noise: 4 }]) look(on, SETS)
}
main().then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
