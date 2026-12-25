// What is told of the inside of a corner (WEB-335), against laps whose truth is known (insideTruth.ts): which third the time goes in, and who brakes longer.
// npm run check -- inside. With --all, run by itself, eight times as many laps, and the poorest receiver, by which nothing is told; --seed n, other drivers.
import { readFileSync } from 'node:fs'
import { loadCore } from '../core/index'
import { type Cut, type Let, cuts, lets } from './insideTruth'
import { quantile, rms } from './partTruth'
import { releaseM, slowingOf } from './release'
import { type Receiver, TRACKS } from './truth'
import { hundredths, told } from './within'

const all = process.argv.includes('--all'), SETS = all ? 8 : 1, SEED = Number(process.argv[process.argv.indexOf('--seed') + 1]) || 31
let failed = 0
const fail = (s: string) => { failed++; console.error(`inside: ${s}`) }
const pc = (n: number, of: number) => `${((100 * n) / Math.max(1, of)).toFixed(1)}%`, off = (v: number[]) => (v.length ? [0.5, 0.9, 1].map((q) => quantile(v, q).toFixed(1)).join(' / ') : 'none')

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url))), clean: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
  const cut: Cut[] = [], let_: Let[] = []
  let uncut = 0
  for (const on of [clean, { ...clean, gps: 'GPS5' as const }, ...(all ? [4, 8, 14] : [4, 8]).map((noise) => ({ ...clean, noise }))]) for (const legs of Object.values(TRACKS)) for (let k = 0; k < SETS; k++) {
    if (all || on.noise < 8) {   // of thirds nothing is told past clock 1
      const r = cuts(core, legs, 100 * k + SEED, on, all ? 4 : 3, all ? 4 : 3)
      for (const x of r.all) cut.push(x)
      uncut += r.uncut
    }
    for (const x of lets(core, legs, 100 * k + SEED, on)) let_.push(x)
  }
  // Which third. Where one is named at all it is the wrong one in fewer than one case of twenty, and two equal laps seldom have one that stands out.
  for (const r of [0, 1, 2, 3]) for (const slow of [false, true]) {
    const v = cut.filter((x) => x.rough === r && x.slow === slow)
    if (!v.length) continue
    const level = v.find((x) => x.lost)?.lost!.level, named = v.filter((x) => x.lost && told(x.lost).length), wrong = named.filter((x) => told(x.lost!).some((i) => i !== x.planted)).length, two = [0, 1, 2].map((q) => 2 * rms(v.map((x) => x.err[q]!)))
    const lit = v.filter((x) => x.equal && told(x.equal).length).length, what = `clock ${r}, ${slow ? 'a slow corner' : 'a corner'}`
    console.log(`inside: ${what}, thirds: 2σ ${two.map((x) => x.toFixed(0)).join(' / ')} ms of ${v.length}; ${level ? `the limit ${level}: 0.2 s lost in one is told in ${pc(named.length, v.length)}, of them ${pc(wrong, named.length)} in another third, alone or besides; ${pc(lit, v.length)} of equal laps have a third past it` : 'nothing is told'}`)
    if (!!level !== (r < 2 && !slow)) fail(`${what}: thirds are ${level ? '' : 'not '}told`)
    if (level && (wrong > 0.05 * named.length || lit > 0.05 * v.length || Math.max(...two) > level)) fail(`${what}: the limit of a third is too low`)
  }
  if (uncut > 0.02 * cut.length) fail(`${uncut} corners could not be cut in three`)
  // Who brakes longer, of those who begin at one place.
  const asked = let_.filter((x) => x.place)
  for (const r of [0, 1, 2, 3]) {
    const v = asked.filter((x) => x.rough === r), says = v.filter((x) => x.told), same = v.filter((x) => x.same), big = v.filter((x) => Math.abs(x.truth) >= 12 && !x.ways.includes('dab'))
    console.log(`inside: clock ${r}, brakes longer: of ${v.length} passes that begin to brake at one place ${says.length} are told, off by (half / 90 / all of 100) ${off(says.map((x) => Math.abs(x.told - x.truth)))} m; ${same.filter((x) => x.told).length} of ${same.length} of equal drivers; 12 m or more, each braking once, found in ${pc(big.filter((x) => x.told).length, big.length)} of ${big.length}`)
    if (r === 3 && says.length) fail('by the poorest clock it is told who brakes longer')
  }
  const longer = asked.filter((x) => x.told), same = asked.filter((x) => x.same && x.rough < 3), alike = same.filter((x) => x.told).length
  if (longer.length < 3 || quantile(longer.map((x) => Math.abs(x.told - x.truth)), 0.9) > 8) fail('how much longer a lap brakes is off by more than 8 m in one case of ten')
  if (alike > 0.01 * same.length) fail(`${alike} of ${same.length} pairs of equal drivers: one is said to brake longer`)
  const wrong = longer.filter((x) => x.told * x.truth <= 0).length
  if (wrong > 0.02 * longer.length) fail(`${wrong} of ${longer.length} that brake longer brake shorter`)
  // The end is that of the braking that was found, not of another that comes after it (WEB-344): from 40 m, 60 m before the apex, by g every metre.
  for (const [what, by, want] of [['one braking', (m: number) => (m < 70 ? 0.6 : 0.05), 30], ['a light one let go, and a slowing at the apex', (m: number) => (m < 52 ? 0.22 : m < 86 ? 0 : 0.6), null]] as const) {
    const v = [24], elapsed = [0]
    for (let m = 1; m <= 110; m++) { v.push(Math.sqrt(v[m - 1]! ** 2 - 2 * 9.80665 * (m <= 40 || m > 100 ? 0 : by(m)))); elapsed.push(elapsed[m - 1]! + 2 / (v[m]! + v[m - 1]!)) }
    const lap = { d: Float64Array.from(v, (_, m) => m), v: Float64Array.from(v), elapsed: Float64Array.from(elapsed) }, off = releaseM(lap, slowingOf(lap), 40, 100)
    if (want === null ? off !== null : off === null || Math.abs(off - want) > 4) fail(`${what}: its end is read ${off} m before the apex, not ${want}`)
  }
  // What is printed adds up to what is printed of the corner.
  for (const [ms, want] of [[[4, 4, 4], [0, 1, 0]], [[14, 104, 24], [1, 11, 2]], [[-4, 206, -7], [0, 20, 0]], [[-120, 60, -60], [-12, 6, -6]]] as const) if (`${hundredths(ms).map((v) => v || 0)}` !== `${want}`) fail(`${ms} ms are printed ${hundredths(ms)}`)
}
main().then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
