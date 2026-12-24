// What one corner's figure is worth (WEB-241): the limits of types.ts against laps whose truth is known (truth.ts), the page's whole way
// from a receiver's fixes to the parts. npm run check -- truth. With --all, run by itself, it adds the noisier recordings that web/docs/next/compare.md §9 tells.

import { readFileSync } from 'node:fs'
import { loadCore } from '../core/index'
import { type Seen, measure, quantile, rms } from './partTruth'
import { type Receiver, TRACKS } from './truth'
import { CORNER_LEVEL, LEVEL_S, SUM_LEVEL } from './types'

const WAY_LEVEL = Math.round(1000 * LEVEL_S), full = process.argv.includes('--all'), SETS = full ? 25 : 5
let failed = 0
const fail = (s: string) => { failed++; console.error(`truth: ${s}`) }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  const look = (on: Receiver, sets: number) => {
    const seen: Seen[] = [], edges: number[] = [], laps: number[] = [], ways: number[] = []
    for (const legs of Object.values(TRACKS)) for (let k = 0; k < sets; k++) {
      const m = measure(core, legs, 100 * k + 7, on, 4, 8)
      if (m.unmatched) fail(`${m.unmatched} laps are not matched by corner`)
      for (const [to, from] of [[edges, m.edges], [laps, m.lapErr], [ways, m.ways]] as const) for (const v of from) to.push(v)
      for (const v of m.seen) seen.push(v)
    }
    const of = (corner: boolean, same: boolean) => { const all = seen.filter((x) => x.corner === corner && x.same === same), off = all.map((x) => Math.abs(x.shown - x.truth)); return { all, median: quantile(off, 0.5), p90: quantile(off, 0.9), two: 2 * rms(off) } }
    const said = (what: string, r: ReturnType<typeof of>) => `${what} ${r.median.toFixed(0)} / ${r.p90.toFixed(0)} / ${r.two.toFixed(0)}`
    const [c1, c2, w1, w2] = [of(true, true), of(true, false), of(false, true), of(false, false)], abs = edges.map(Math.abs)
    console.log(`truth: ${on.gps}, noise ${on.noise}, drift ${on.driftS} s: a lap time ${rms(laps).toFixed(0)} ms (σ), an edge ${quantile(abs, 0.5).toFixed(0)} / ${quantile(abs, 0.9).toFixed(0)}; median / p90 / 2σ of a difference, ms: ${said('corner, one recording', c1)}, ${said('two', c2)}; ${said('way, one', w1)}, ${said('two', w2)}; all the ways 2σ ${(2 * rms(ways)).toFixed(0)}`)
    return { c1, c2, w1, w2, lap: rms(laps), ways: 2 * rms(ways) }
  }
  const clean: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }, r = look(clean, SETS)
  // The receiver is as good as the best recording that was held against a transponder (docs/ACCURACY.md: 0.0247 s), or the rest says nothing.
  if (!(r.lap > 19 && r.lap < 31)) fail(`a lap time is off by ${r.lap.toFixed(1)} ms, not by the 25 of a real recording`)
  // 2σ of the difference, as the lap's 0.07 s is. Within a fifth of the limit: much under it would hide what can be told.
  const near = (what: string, is: number, level: number, least = 0.8) => { if (is > 1.05 * level || is < least * level) fail(`${what}: 2σ is ${is.toFixed(0)} ms, the limit ${level}`) }
  near('a corner', r.c2.two, CORNER_LEVEL)
  near('a way', r.w2.two, WAY_LEVEL, 0.5)
  near('all the ways', r.ways, SUM_LEVEL)
  // And what is then shown: seldom of the wrong sign, seldom where two drivers were the same.
  const shown = r.c2.all.filter((x) => Math.abs(x.shown) >= CORNER_LEVEL), wrong = shown.filter((x) => x.shown * x.truth <= 0).length / shown.length
  const even = r.c2.all.filter((x) => Math.abs(x.truth) < 30), called = even.filter((x) => Math.abs(x.shown) >= CORNER_LEVEL).length / even.length
  if (wrong > 0.04 || called > 0.07) fail(`${(100 * wrong).toFixed(1)}% of the corners shown go the wrong way, ${(100 * called).toFixed(1)}% of the even ones are shown`)
  console.log(`truth: at ${CORNER_LEVEL} ms ${(100 * wrong).toFixed(1)}% of the corners shown go the wrong way, and ${(100 * called).toFixed(1)}% of those within 30 ms are shown`)
  if (full) for (const on of [{ ...clean, driftS: 30 }, { ...clean, gps: 'GPS5' as const }, { ...clean, noise: 4 }, { ...clean, gps: 'GPS5' as const, noise: 4 }]) look(on, SETS)
}
main().then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
