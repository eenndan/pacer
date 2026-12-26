// What one part's figure is worth (WEB-241, WEB-269): the limits of types.ts against laps whose truth is known (truth.ts), the page's whole way
// from a receiver's fixes to the parts, by how steady a lap's clock is. npm run check -- truth. With --all, run by itself, more laps of each.

import { readFileSync } from 'node:fs'
import { LEVEL_STEP_S, type Outcome } from '../analysis/focus'
import { loadCore } from '../core/index'
import { LAP_LEVELS } from './level'
import { unusual } from './habit'
import { ASKS, driversOf, habits, named } from './habitTruth'
import { mostlySaid, outsSaid } from './mostlyTruth'
import { type Change, type Rec, type Seen, type Sum, type Went1, type Whole, changes, lapsOf, lineThrough, measure, picksOf, quantile, recordingOf, rms, since } from './partTruth'
import { unsteady } from './steady'
import { type Receiver, TRACKS, circuitOf, placeAt, speedAt } from './truth'
import { levelBetween } from './sameEdges'
import { OUT_MS, runsOf } from './spread'
import { LEVEL_MS, SLOW_MS, levelOf, sumLevel } from './types'
import { compareMany } from './work'

const SETS = process.argv.includes('--all') ? 10 : 2
let failed = 0
const fail = (s: string) => { failed++; console.error(`truth: ${s}`) }

async function main(): Promise<void> {
  const core = await loadCore(readFileSync(new URL('../../public/core.wasm', import.meta.url)))
  const clean: Receiver = { gps: 'GPS9', noise: 1.9, driftS: 90, lagS: 0.46 }
  await sessions(core, clean)
  late(core, clean)
  roams(core, clean)
  const seen: Seen[] = [], ways: Sum[] = [], thirds: Sum[] = [], laps: Sum[] = [], wholes: Whole[] = [], drivers: Went1[][] = []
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
      drivers.push(m.passes)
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
  // A corner and the way out of it in one row (WEB-333): the sum is worth what its limit says, and equal laps seldom have such a row.
  for (const r of [0, 1, 2, 3]) {
    const o = outsSaid(wholes, r), two = [o.sums.corner, o.sums.slow].map((v) => 2 * rms(v)), least = [SLOW_MS + 1, SLOW_MS - 1].map((v) => Math.max(OUT_MS[r]!, levelOf(v, r))), pc = (n: number, of: number) => (100 * n / Math.max(1, of)).toFixed(1)
    if (two.some((v, i) => v > 1.12 * least[i]!)) fail(`clock ${r}, a corner and the way out: 2\u03c3 is ${two.map((v) => v.toFixed(0)).join(' and ')} ms, the limits ${least.join(' and ')}`)
    if (o.said > 0.03 * o.equal || o.wrong > 0.02 * o.told) fail(`clock ${r}: ${pc(o.said, o.equal)}% of equal laps have a corner with its way out in a row, ${pc(o.wrong, o.told)}% of those told go the wrong way`)
    console.log(`truth: clock ${r}, a corner and the way out of it: 2\u03c3 ${two[0]!.toFixed(0)} (${least[0]}), slow ${two[1]!.toFixed(0)} (${least[1]}) ms; said of ${pc(o.said, o.equal)}% of ${o.equal} pairs of equal laps; of ${o.told} told ${pc(o.wrong, o.told)}% the wrong way, ${pc(o.half, o.told)}% truly under half as large; 0.2 s and 0.1 s more on the way out: found in ${pc(o.found, o.put)}%`)
  }
  // What a driver usually loses (WEB-333), on eight laps and on the four it takes.
  const many = [clean, { ...clean, gps: 'GPS5' as const }, ...[4, 8, 14].map((noise) => ({ ...clean, noise }))].flatMap((on) => Object.values(TRACKS).flatMap((legs) => Array.from({ length: SETS }, (_, k) => measure(core, legs, 100 * k + 50_007, on, 3, 8).passes)))
  for (const n of [8, 4]) for (const r of [0, 1, 2, 3]) {
    const m = mostlySaid(many, r, n), pc = (v: number) => (100 * v / Math.max(1, m.n)).toFixed(1)
    if (r === 3 ? m.equal + m.by.reduce((s, x) => s + x.usual, 0) : m.equal > 0.02 * m.n) fail(`clock ${r}: ${pc(m.equal)}% of equal drivers are said to usually lose somewhere`)
    if (m.by.some((x) => x.opens < Math.max(x.lap, x.usual) - 0.01 * m.n)) fail(`clock ${r}: the list the page opens with names a habit less often than another`)
    if (!r && m.by.some((x) => x.ms === 300 && x.usual < 0.94 * m.n)) fail('a habit of 0.3 s is not the first of what is usual')
    console.log(`truth: clock ${r}, usual on ${n} laps: a loss said of ${pc(m.equal)}% of ${m.n} pairs of equal drivers (a loss or a gain ${pc(m.either)}%; with laps that wobble a loss ${pc(m.wobble)}%); ${m.by.map((x) => `a habit of ${x.ms / 1000} s${x.slip ? ' and a slip of 0.6 s' : ''} is first in ${pc(x.usual)}% (another ${pc(x.other)}%), in the lap's own list ${pc(x.lap)}%, in the one opened ${pc(x.opens)}%`).join('; ')}`)
  }
  // One pass beside the driver's own others (WEB-306). Laps that were all driven alike show the error alone: a line about them is a false one. Asked of
  // three others and of five, of one recording and of other days; a lap has 6 to 8 corners to go wrong in. Then one corner 0.6 s quicker than it was.
  for (const r of [0, 1, 2, 3]) {
    let laps = 0, equal = 0, corners = 0, found = 0, passes = 0
    const off: number[] = [], told = [0, 0, 0]   // said of these drivers; the wrong way; truly under half as large
    for (const all of drivers) for (const x of all) if (x.rough === r) for (const day of [true, false]) for (const n of [3, 5]) {
      const from = all.filter((y) => y !== x && (y.rec === x.rec) === day), step = Math.max(1, Math.floor(from.length / n)), others = from.filter((_, i) => i % step === 0).slice(0, n)
      if (others.length < n) continue
      laps++
      const err = (y: Went1, q: number) => ({ ms: y.shown[q]! - y.truth[q]!, level: y.level[q]! }), as = (y: Went1, q: number) => ({ ms: y.shown[q]!, level: y.level[q]! })
      if (x.shown.some((_, q) => unusual(err(x, q), others.map((y) => err(y, q))))) equal++
      x.shown.forEach((_, q) => {
        const e = err(x, q), once = unusual({ ...e, ms: e.ms - 600 }, others.map((y) => err(y, q))), is = day ? unusual(as(x, q), others.map((y) => as(y, q))) : null
        corners++
        if (day) passes++
        if (once) { found++; off.push(Math.abs(once.byMs - 600)) }
        if (is) { const was = quantile(others.map((y) => y.truth[q]! - x.truth[q]!), 0.5) * Math.sign(is.byMs); told[0]!++; if (was <= 0) told[1]!++; if (was < Math.abs(is.byMs) / 2) told[2]!++ }
      })
    }
    if (equal / laps > 0.005 || (r < 2 && found / corners < 0.9) || told[1]) fail(`clock ${r}: ${(100 * equal / laps).toFixed(2)}% of laps driven as all the others are called unusual, ${(100 * found / corners).toFixed(1)}% of one-offs of 0.6 s are found, ${told[1]} go the wrong way`)
    console.log(`truth: clock ${r}, unlike the driver's other laps: said of ${equal} of ${laps} laps driven as all the others (${(100 * equal / laps).toFixed(2)}%); a one-off of 0.6 s is found in ${(100 * found / corners).toFixed(1)}% of ${corners} corners, told within ${quantile(off, 0.95).toFixed(0)} ms in 95 of 100; of ${passes} passes of these drivers ${told[0]} are said, ${told[1]} the wrong way, ${told[2]} truly under half as large`)
  }
  // The same of whole recordings, their laps spread as people's are (WEB-319): a pass gone well and one gone wrong are told as often, and a lap that is slower
  // from line to line is not told of in each corner. Beside all the others, and beside the three of a friend's file.
  // (One lap of the few there are here is let pass: of five times as many, --all, it is 1 in 3,064.)
  const whole = driversOf(core, [clean, { ...clean, gps: 'GPS5' }, ...[4, 8, 14].map((noise) => ({ ...clean, noise }))], SETS / 2)
  for (const [what, asks] of [['all their others', ASKS.all], ['three of them', ASKS.file]] as const) for (const r of [0, 1, 2, 3]) {
    const h = habits(whole, r, asks), pc = (n: number, of = h.corners) => 100 * n / of, said = `${h.quicker} usually quicker, ${h.slower} usually slower, ${h.whole} of them only the lap's pace`
    if (h.same > Math.max(1, 0.005 * h.laps) || (r < 2 && Math.min(pc(h.good), pc(h.bad)) < 85) || (r < 3 && Math.abs(pc(h.good - h.bad)) > 10) || pc(h.slow, h.slowLaps) > 10 || pc(h.quicker + h.slower) > 0.5) fail(`clock ${r}, beside ${what}: ${h.same} of ${h.laps} equal laps are called unusual, one-offs of 0.6 s are found in ${pc(h.good).toFixed(1)}% (quicker) and ${pc(h.bad).toFixed(1)}% (slower), ${h.slow} lines on ${h.slowLaps} slow laps; ${said}`)
    console.log(`truth: clock ${r}, whole recordings, beside ${what}: said of ${h.same} of ${h.laps} laps driven alike; of ${h.corners} corners a pass 0.6 s quicker is found in ${pc(h.good).toFixed(1)}%, 0.6 s slower in ${pc(h.bad).toFixed(1)}%; of ${h.slowLaps} laps slower as a whole ${h.slow} corners are said; as driven: ${said}`)
  }
  // Beside two level laps another of that recording is named as quicker in a corner than both (SRV-74): never where all were driven alike, never one that was not, and seldom by less than half of what is said.
  const nm = named(whole), told = `named beside ${nm.equal} of ${nm.pairs} pairs of laps driven alike; as driven ${nm.said} times, ${nm.wrong} of them not quicker there, ${nm.half} by less than half`
  if (!nm.said || nm.equal > 0.001 * nm.pairs || nm.wrong || nm.half > 0.1 * nm.said) fail(`a lap quicker than two level ones: ${told}`)
  console.log(`truth: a lap quicker than two level ones: ${told}`)
  // One lap beside one lap of another recording, as "Your lap since" on the session card (WEB-334.1): what is told of a corner that did not change, and
  // missed of one that did by so much, either way. By the limits between two usual passes, as it was, and by those of two laps.
  const single = (of: Seen[], level: (x: Seen) => number) => ({ false_: of.filter((x) => Math.abs(x.shown - x.truth) >= level(x)).length, missed: [100, 200, 300].map((d) => of.reduce((n, x) => n + [d, -d].filter((t) => { const v = x.shown - x.truth + t; return Math.abs(v) < level(x) || v * t < 0 }).length, 0)) })
  for (const r of [null, 0, 1, 2, 3]) {
    const of = seen.filter((x) => !x.same && x.corner && (r === null || x.rough === r)), was = single(of, (x) => 1000 * levelBetween({ slow: x.slow, clock: x.rough })), is = single(of, (x) => x.level), said = (t: typeof is) => `${t.false_} of ${of.length} unchanged are told (${(100 * t.false_ / of.length).toFixed(1)}%), of ${2 * of.length} changes of 0.1, 0.2 and 0.3 s ${t.missed.map((n) => `${n} (${(50 * n / of.length).toFixed(1)}%)`).join(', ')} missed`
    console.log(`truth: a single lap since, ${r === null ? 'every clock' : `clock ${r}`}: by the limits between sessions ${said(was)}; by those of two laps ${said(is)}`)
    if (is.false_ > 0.07 * of.length || is.false_ > was.false_) fail(`a single lap since, clock ${r}: ${is.false_} of ${of.length} unchanged corners are told as changed`)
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
/** SRV-34: a receiver that wanders with every fix good. The edges of a corner are put in place by it, so its figure is as open as the lap's: with what the laps' page says of that
 *  (openMs, about 2σ of their lap times) what is told of a part must be as true as with a steady one; without it, it was the wrong way round in every fifth corner told. */
function roams(core: Parameters<typeof measure>[0], clean: Receiver): void {
  for (const [roamM, driftS, openMs] of [[2, 90, 220], [4, 90, 400], [4, 30, 600], [6, 30, 800]] as const) {
    const tell = (says?: number) => {
      const on: Receiver = { ...clean, roamM, driftS, ...(says ? { openMs: says } : {}) }, m = Object.values(TRACKS).flatMap((legs) => [7, 107].slice(0, SETS).map((seed) => measure(core, legs, seed, on, 4, 4)))
      const of = m.flatMap((x) => x.seen.filter((v) => !v.same)), at = of.filter((v) => v.corner), told = at.filter((v) => Math.abs(v.shown) >= v.level), share = (v: Seen[], f: (s: Seen) => boolean) => (100 * v.filter(f).length) / Math.max(1, v.length)
      return { over: share(of, (v) => Math.abs(v.shown - v.truth) >= v.level), told: share(at, (v) => Math.abs(v.shown) >= v.level), wrong: share(told, (v) => v.shown * v.truth < 0) }
    }
    const was = tell(), now = tell(openMs), f = (x: typeof was) => `${x.told.toFixed(0)}% of the corners told, ${x.wrong.toFixed(1)}% of them the wrong way, ${x.over.toFixed(1)}% of the parts off by more than their limit`
    console.log(`truth: ${roamM} m of wander over ${driftS} s, not said: ${f(was)}; said, ${openMs} ms: ${f(now)}`)
    if (now.over > 8) fail(`${roamM} m of wander over ${driftS} s: ${now.over.toFixed(1)}% of the parts are off by more than their limit`)
    if ((now.wrong / 100) * now.told > 3) fail(`${roamM} m of wander over ${driftS} s: ${((now.wrong / 100) * now.told).toFixed(1)}% of all corners are told the wrong way`)
  }
}
/** The speed filed after the place (WEB-354): no time changes, the clock is no worse than 1 for it, and a corner's speeds are those the kart had there. */
function late(core: Awaited<ReturnType<typeof loadCore>>, clean: Receiver): void {
  const c = circuitOf(TRACKS.club), line = lineThrough(lapsOf(core, c, -1, 1007, clean, 2)[0]!.lap), off: number[] = []
  const [was, ...now] = [0, 0.2, 0.45, 0.6].map((lateS) => lapsOf(core, c, 0, 7, { ...clean, lateS, wanderS: lateS ? 0.05 : 0 }, 6)) as [ReturnType<typeof lapsOf>, ...ReturnType<typeof lapsOf>[]]
  for (const laps of now) laps.forEach((l, i) => {
    if (`${l.lap.t}` !== `${was[i]!.lap.t}`) fail('a speed that comes late changes a time')
    if (unsteady(was[i]!.lap) !== 0 || unsteady(l.lap) !== 1) fail(`a speed that comes late: clock ${unsteady(l.lap)}, ${unsteady(was[i]!.lap)} without`)
    const a = compareMany({ laps: [l.lap], ref: 0, outline: line })
    let t = l.startT - clean.lagS
    a.parts.forEach((p, k) => { t += p.ms[0]! / 1000; if (p.corner) { const h = 0.05, v = (placeAt(l.drive, t + h) - placeAt(l.drive, t - h)) / (2 * h); off.push(Math.abs(a.corners[k >> 1]!.laps[0]!.exit - v)) } })
  })
  console.log(`truth: speeds 0.2 to 0.6 s late: on leaving a corner off by ${(3.6 * quantile(off, 0.5)).toFixed(1)} / ${(3.6 * quantile(off, 0.9)).toFixed(1)} km/h (half / 90 of 100)`)
  if (quantile(off, 0.9) > 0.8) fail('a speed that comes late is shown where the kart no longer had it')
  // SRV-63: and it falls short in slow corners, in some passes and not in others: a corner's slowest speed is the kart's, and what is told of two passes is true.
  const slowest = Object.values(TRACKS).flatMap((legs) => {
    const c = circuitOf(legs), line = lineThrough(lapsOf(core, c, -1, 1007, clean, 2)[0]!.lap)
    return [lapsOf(core, c, 0, 7, { ...clean, lateS: 0.45, wanderS: 0.05, dip: 0.6 }, 6).map((l) => {
      const a = compareMany({ laps: [l.lap], ref: 0, outline: line })
      let t = l.startT - clean.lagS
      return a.parts.flatMap((p, k) => { const from = t; t += p.ms[0]! / 1000; return p.corner ? [{ shown: a.corners[k >> 1]!.laps[0]!.min, truth: Math.min(...Array.from({ length: 101 }, (_, j) => speedAt(l.drive, from + ((t - from) * j) / 100))) }] : [] })
    })]
  })
  const offMin = slowest.flat(2).map((x) => Math.abs(x.shown - x.truth)), pairs = slowest.flatMap((laps) => laps.flatMap((v, i) => laps.slice(i + 1).flatMap((w) => (w.length === v.length ? v.map((x, k) => ({ by: x.shown - w[k]!.shown, is: x.truth - w[k]!.truth })) : [])))), told = pairs.filter((x) => Math.abs(x.by) >= LEVEL_MS[1]), wrong = pairs.filter((x) => Math.abs(x.by - x.is) >= LEVEL_MS[1])
  console.log(`truth: speeds that fall short in slow corners: the slowest off by ${(3.6 * quantile(offMin, 0.5)).toFixed(1)} / ${(3.6 * quantile(offMin, 0.9)).toFixed(1)} km/h (half / 90 of 100); of ${pairs.length} pairs of passes ${told.length} are told apart, ${wrong.length} are off by more than is called level`)
  if (!pairs.length || quantile(offMin, 0.9) > 1.4 || wrong.length > 0.03 * pairs.length) fail('a corner is shown slower than the kart was in it')
}
/** A corner in one session beside the same corner in the next (WEB-320): what the card for the next session and the focus corners say has changed. */
async function sessions(core: Awaited<ReturnType<typeof loadCore>>, clean: Receiver): Promise<void> {
  const all: Change[] = [], ms = (v: number[]) => [0.5, 0.9, 1].map((q) => (1000 * quantile(v.map(Math.abs), q)).toFixed(0)).join(' / '), DAYS = 6 * SETS
  let apart = 0, pairs = 0
  for (const on of [clean, { ...clean, gps: 'GPS5' as const }, { ...clean, noise: 4 }]) for (const legs of Object.values(TRACKS)) for (let k = 0; k < DAYS; k++) {
    const c = circuitOf(legs), r = await changes(recordingOf(core, c, 100 * k + 11, on, 8), recordingOf(core, c, 100 * k + 12, on, 8))
    all.push(...r.all)
    pairs++
    if (r.apart) apart++
  }
  const off = (f: (x: Change) => number | null) => all.flatMap((x) => { const v = f(x); return v === null ? [] : [v - x.truth] }), said = (f: (x: Change) => Outcome) => all.filter((x) => f(x).kind === 'improved' || f(x).kind === 'slower'), told = said((x) => x.o)
  const wrong = told.filter((x) => x.o.delta! * x.truth <= 0).length, was = said((x) => x.was), wasWrong = was.filter((x) => x.was.delta! * x.truth <= 0).length, edges = off((x) => x.edges)
  console.log(`truth: the change of a corner from one session to the next, off by (half / 90 / all of 100), ms: at the same edges ${ms(edges)}, at the same shares of two best laps ${ms(off((x) => x.shares))}, at the corners each session found ${ms(off((x) => x.found))} (${apart} of ${pairs} pairs found another number of them); ${all.length} corners, ${all.length - edges.length} without a figure; ${wrong} of ${told.length} changes told go the wrong way, by the shares ${wasWrong} of ${was.length}`)
  if (quantile(edges.map(Math.abs), 0.9) > 0.11 || edges.length < 0.97 * all.length) fail('a corner beside itself in another session: the edges are not the same')
  if (wrong > 0.04 * told.length) fail(`${wrong} of ${told.length} changes of a corner go the wrong way`)
  if (told.some((x) => x.o.delta !== x.edges)) fail('what is told of a corner is not what its edges say')
  const measured = all.filter((x) => x.edges !== null && x.o.delta !== null)
  // What is told of a corner that did not change, and of one that did by so much, either way: by this error, with this spread, at a step.
  const tells = (step: (x: Change) => number) => ({ false_: measured.filter((x) => x.says(0, step(x))).length, missed: [0.1, 0.2, 0.3].map((d) => measured.reduce((n, x) => n + [d, -d].filter((t) => x.says(t, step(x)) !== Math.sign(t)).length, 0)) })
  const said_ = (what: string, t: ReturnType<typeof tells>) => `${what} ${t.false_} of ${measured.length} unchanged corners are told, and of ${2 * measured.length} changes of 0.1, 0.2 and 0.3 s ${t.missed.join(', ')} missed`
  const desk = tells(() => LEVEL_STEP_S), own = tells((x) => levelBetween(x.kind)), laps = tells((x) => levelOf(x.kind.slow ? SLOW_MS - 1 : SLOW_MS + 1, x.kind.clock) / 1000)
  console.log(`truth: between sessions, ${said_('by 0.07 s', desk)}; ${said_('by the limits between sessions', own)}; ${said_("by those of two laps", laps)}`)
  if (measured.some((x) => x.o.level !== levelBetween(x.kind))) fail('the verdict asks another limit than the one between sessions')
  if (own.false_ > 0.06 * measured.length || own.missed[1]! > 0.05 * 2 * measured.length || own.missed[2]! > 0.01 * 2 * measured.length) fail('between sessions the limits tell too much or too little')
  for (const slow of [false, true]) for (const clock of [0, 1, 2, 3]) {
    const v = measured.filter((x) => x.kind.slow === slow && x.kind.clock === clock).map((x) => 1000 * (x.edges! - x.truth)), is = 2 * rms(v), level = 1000 * levelBetween({ slow, clock })
    if (v.length > 40) console.log(`truth: between sessions, clock ${clock}, ${slow ? 'a slow corner' : 'a corner'}: 2σ ${is.toFixed(0)} ms of ${v.length} (${level.toFixed(0)})`)
    if (v.length > 40 && (is > 1.25 * level || is < 0.6 * level)) fail(`between sessions, clock ${clock}, slow ${slow}: 2σ is ${is.toFixed(0)} ms, the limit ${level.toFixed(0)}`)
  }
  // By a poor sky, which is what a real recording had (WEB-325; more of it: roadCheck.ts): a best lap is up to 4 % longer than the next session's on one track, and the analysis finds
  // three laps of four at an edge, or fewer. Neither is a reason for no figure, or for one made of the few laps found.
  const poor: Change[] = []
  for (const legs of Object.values(TRACKS)) for (let k = 0; k < 6; k++) { const q = circuitOf(legs), [x, y] = [11, 12].map((n) => recordingOf(core, q, 100 * k + n, { ...clean, noise: 14 }, 20)) as [Rec, Rec]; poor.push(...(await changes(x, y)).all) }
  const long = poor.filter((x) => x.o.detail === 'road').length, wide = poor.flatMap((x) => (x.edges === null ? [] : [x.edges - x.truth]))
  console.log(`truth: between sessions by a poor sky, off by (half / 90 / all of 100), ms: ${ms(wide)}; of ${poor.length} corners ${long} are refused as on another road`)
  if (long > 0.06 * poor.length) fail(`${long} of ${poor.length} corners of one track are refused as of two layouts`)
  if (quantile(wide.map(Math.abs), 0.9) > 0.115) fail('by a poor sky a corner is timed on the few laps that were found, not on them all')
  // Where it can't be done, no figure, and why.
  const c = circuitOf(TRACKS.club), a = recordingOf(core, c, 11, clean, 8), items = picksOf(a), says = async (what: string, detail: string, got: Promise<Outcome[]>) => {
    for (const o of await got) if (o.kind !== 'no_verdict' || o.delta !== null || o.now || o.block !== 'place' || o.detail !== detail) fail(`${what}: C${o.item.cid} is ${o.kind}, ${o.block} ${o.detail}, ${o.delta}`)
  }
  for (const m of [40, -40]) await says(`a start line moved by ${m} m`, 'line', since(a, recordingOf(core, c, 12, clean, 8, m), items))
  await says('the earlier recording is gone', 'gone', since(a, recordingOf(core, c, 12, clean, 8), items, async () => undefined))
  await says('the earlier recording was cut anew', 'recut', since(a, recordingOf(core, c, 12, clean, 8), items.map((i) => ({ ...i, median: i.median + 0.02 }))))
  const else_ = await since(a, recordingOf(core, circuitOf(TRACKS.tight), 12, clean, 8), items)
  if (else_.some((o) => o.delta !== null)) fail('a corner is compared with one of another track')
  // A chicane set into a straight, 5 % more road: another layout, whatever lap its length is taken from.
  const more = await since(a, recordingOf(core, circuitOf(TRACKS.club.flatMap((l, k) => (k === 4 ? [[l[0] / 2 - 10], [70, 12], [-140, 12], [70, 12], [l[0] / 2 - 10]] as const : [l]))), 12, clean, 8), items)
  if (more.some((o) => o.delta !== null)) fail('a corner is compared with one of another layout')
}

main().then(() => { if (failed) process.exit(1) }, (e: unknown) => { console.error(e); process.exit(1) })
