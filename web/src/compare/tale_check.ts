// Every figure Compare shows for two laps, held against every other, over all pairs of the sample's laps in both orders (SRV-104.40): npm run check -- tale. The lap times against the sum of the parts, the sentences, the first row, the
// card that is sent and the way to it against the list, the list against the map and the chart, the tips against the table and the bars, and one order of the two against the other. What stands on the page itself: walks/compare-one-tale.mjs.
import { SEED, worldInSteps } from '../social/synthetic'
import type { LapTelemetry } from '../social/contracts'
import { comparedOf, takeaway } from '../social/learn'
import { deltaTo, atFraction } from '../social/maths'
import { kmh } from '../app/format'
import { outsOn, runName, runsOf } from './spread'
import { gapOf, lapMs, lossesOf } from './say'
import { winners } from './mapSums'
import { beginAt, tryAt } from './toTry'
import { type CompareAnswer, partLevel } from './types'
import { first, headSays, isThird, leadCard, rowsOf } from './walk'
import { compareMany } from './work'

const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value, lapOf = (id: string) => full.get(id)!(), end = (v: readonly number[]) => v[v.length - 1]!
const seen: Record<string, { n: number; of: number; eg: string[] }> = {}
const hold = (what: string, ok: boolean, eg: () => string) => { const s = (seen[what] ??= { n: 0, of: 0, eg: [] }); s.of++; if (!ok) { s.n++; if (s.eg.length < 6) s.eg.push(eg()) } }
const near = (said: string, ms: number) => Math.abs(1000 * Number(said) - Math.abs(ms)) <= 5.01

for (const p of w.posts) {
  const l = lapOf(p.id)
  hold('the lap time: the post, its trace, its telemetry', Math.round(1000 * p.lapTimeS) === Math.round(1000 * end(l.t)) && Math.round(1000 * p.lapTimeS) === Math.round(1000 * end(p.trace.t)), () => `${p.id}: ${p.lapTimeS} ${end(p.trace.t)} ${end(l.t)}`)
}
const slowest = new Map<string, Map<string, number>>()
const says = (a: CompareAnswer) => headSays(a, { names: ['Ann', 'Bob'], focus: 1, ref: 0 })
for (const t of w.tracks) {
  const ps = w.posts.filter((p) => p.track.id === t.id)
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const [p, q] = [ps[i]!, ps[j]!], a = compareMany({ laps: [lapOf(p.id), lapOf(q.id)], ref: 0, outline: t.outline }), b = compareMany({ laps: [lapOf(q.id), lapOf(p.id)], ref: 0, outline: t.outline })
    for (const [x, u, v] of [[a, p, q], [b, q, p]] as const) {
      const id = `${u.id}/${v.id}`, gap = gapOf(x, 1), rows = rowsOf(x, 1), all = [...rows.lose, ...rows.gain, ...rows.trades], m = x.laps[0]!.lap.lengthM
      hold('the parts come to the two lap times', gap === Math.round(1000 * v.lapTimeS) - Math.round(1000 * u.lapTimeS), () => `${id}: ${gap}`)
      const used = new Set<number>()
      let twice = false
      for (const r of all) for (let k = r.from; k <= r.to; k++) { if (used.has(k)) twice = true; used.add(k) }
      hold('no part is in two rows', !twice, () => id)
      hold('a row is its parts', all.every((r) => Math.abs(r.ms - x.parts.slice(r.from, r.to + 1).reduce((s, y) => s + y.ms[1]! - y.ms[0]!, 0)) <= 1), () => id)
      const text = says(x)
      // Every "0.42 s (of it is | back) in C1, C2 with the way out and C4": the rows it names, and their sum.
      for (const [, s, place] of text.matchAll(/(\d+\.\d\d) s,? (?:of it is |back )?in ((?:C\d+(?: to C\d+)?(?: with the way (?:out|to it|in and out)| together)?(?:, (?=C)| and (?=C))?)+)/g)) {
        const names = place!.split(/, | and (?=C)/).filter(Boolean), found = names.map((n) => [...all, ...all.flatMap((r) => r.of ?? [])].find((y) => (y.run || y.of ? runName(y) : y.name) === n))
        hold('the sentence names rows of the list', found.every(Boolean), () => `${id}: "${names}" in "${text}"; rows ${all.map((y) => `${y.name} ${y.ms}`)}`)
        if (found.every(Boolean)) hold('the sentence has the rows\' figure', near(s!, found.reduce((n, y) => n + y!.ms, 0)), () => `${id}: ${s} ${names} (${found.map((y) => y!.ms)}) "${text}"`)
      }
      const top = first(x, 1), lead = leadCard(x, gap < 0)
      if (top && gap >= lapMs(x, 1) && top.ms > 0) {
        hold('the headline is of what the list has first', text.includes(top.run || top.of ? runName(top) : top.name.replace('Line', 'the line').replace(/line$/, 'the line').replace('the the', 'the')) || isThird(top) || (/straights/.test(text) && x.parts.reduce((n, y) => n + (y.corner ? 0 : y.ms[1]! - y.ms[0]!), 0) > gap / 3), () => `${id}: first ${top.name} ${top.ms}; "${text}"`)
        hold('the card is of what the list has first', !!lead && lead.slow === 1 && lead.ms === Math.abs(top.ms), () => `${id}: ${top.name} ${top.ms} / ${JSON.stringify(lead)}`)
      }
      // The map: a part has the colour of who is quicker in the row it is in, and none beside.
      const runs = runsOf(x, 1), won = winners(x.parts, runs)
      for (const [k, who] of won.entries()) {
        const r = all.find((y) => k >= y.from && k <= y.to), d = x.parts[k]!.ms[1]! - x.parts[k]!.ms[0]!, told = r && !rows.trades.includes(r) ? (r.ms > 0 ? 0 : 1) : null
        if (r && rows.trades.includes(r)) continue
        hold('the map has the colour of the list', who === told || (who !== null && !!(r?.run ?? r?.of) && Math.sign(d) !== Math.sign(r!.ms)) /* its own colour within a row that opens to it */, () => `${id}: ${x.parts[k]!.name} ${d} ms (limit ${partLevel(x.parts[k]!, 0, 1)}), map ${who}, list ${told} (${r?.name} ${r?.ms})`)
      }
      for (const o of outsOn(x, 1)) hold('the map\'s label has a row', [...all, ...all.flatMap((r) => r.of ?? [])].some((r) => r.from === o.from && r.ms === o.ms), () => `${id}: ${o.name} ${o.ms}; rows ${all.map((r) => `${r.name} ${r.ms}`)}`)
      // The chart: what the line gains through a row.
      const delta = deltaTo(x.laps[1]!.lap, x.laps[0]!.lap)
      for (const r of all) { const by = 1000 * (atFraction(delta, x.parts[r.to]!.to) - atFraction(delta, x.parts[r.from]!.from)); hold('the chart gains what the row says', Math.abs(by - r.ms) <= 5, () => `${id}: ${r.name} ${r.ms}, the line ${by.toFixed(1)}`) }
      const [bars, off] = [x.spans.map((v) => v.brake), x.spans.map((v) => v.coast)]
      hold('no place is braked and coasted at once', bars.every((v, n) => v.every(([f, u]) => off[n]!.every(([y, z]) => Math.min(u, z) - Math.max(f, y) < 1.5 / x.laps[n]!.lap.t.length))), () => id)
      for (const c of x.corners) {
        for (const [n, l] of c.laps.entries()) {
          const lap = n ? v.id : u.id, key = `${lap} C${c.n}`, k = kmh(l.min), had = slowest.get(key) ?? slowest.set(key, new Map()).get(key)!
          had.set(k, (had.get(k) ?? 0) + 1)
          if (l.brakeM !== null) { const at = c.apex - l.brakeM / m, off = Math.min(...x.spans[n]!.brake.map(([f]) => Math.abs(f - at) * m)); hold('a brake point has its bar in the chart', off <= 5, () => `${id}: C${c.n} lap ${n + 1} ${l.brakeM!.toFixed(1)} m, bar ${off.toFixed(1)} m off`) }
        }
        const tip = tryAt(x, c, 1, 0), slow = /(\d+) km\/h more at the slowest point: (\d+) km\/h/.exec(tip)
        if (slow) hold('a tip has the table\'s speeds', slow[2] === kmh(c.laps[0]!.min) && Number(slow[1]) === Number(kmh(c.laps[0]!.min)) - Number(kmh(c.laps[1]!.min)), () => `${id}: C${c.n} "${tip}" ${kmh(c.laps[0]!.min)} ${kmh(c.laps[1]!.min)}`)
      }
      // The lap's page and Learn have their words of the same corners (social/learn.ts), slot 0 the learner.
      const { compared } = comparedOf(x, 1), said = takeaway(compared, { is: 'a', name: 'Ann', other: 'Bob' }), m0 = /(\d+\.\d\d) s (?:of the \d+\.\d\d s \S+ loses is )?in \w+ corners?, ((?:C\d+(?:, | and )?)+)/.exec(said)
      if (m0) { const of = m0[2]!.split(/, | and /).filter(Boolean).map((n) => x.parts.find((y) => y.name === n)!); hold('Learn says what the list says', near(m0[1]!, of.reduce((n, y) => n + y.ms[0]! - y.ms[1]!, 0)) && of.every((y) => lossesOf(x, 1).gain.some((r) => r.part === x.parts.indexOf(y))), () => `${id}: "${said}"; ${of.map((y) => `${y.name} ${y.ms[0]! - y.ms[1]!}`)}`) }
      hold('Learn has a line of the whole gap', !/of the/.test(said) || near(/of the (\d+\.\d\d) s/.exec(said)![1]!, gap), () => `${id}: ${gap} "${said}"`)
      const go = beginAt(x, 1, 0)
      if (go?.whole) hold('the way to it has the row\'s figure', all.some((r) => r === go.whole!.x || (r.of ?? []).some((y) => y.name === go.whole!.x.name && y.ms === go.whole!.ms) || (r.name === go.whole!.x.name && r.ms === go.whole!.ms)), () => `${id}: ${go.whole!.x.name} ${go.whole!.ms}`)
    }
    // Both orders.
    const id = `${p.id}/${q.id}`, ra = rowsOf(a, 1), rb = rowsOf(b, 1), list = (v: typeof ra.lose, s: number) => v.map((r) => `${r.name} ${s * r.ms}`).join('; ')
    hold('both orders: the same rows', list(ra.lose, 1) === list(rb.gain, -1) && list(ra.gain, 1) === list(rb.lose, -1), () => `${id}: ${list(ra.lose, 1)} | ${list(ra.gain, 1)} <> ${list(rb.gain, -1)} | ${list(rb.lose, -1)}`)
    hold('both orders: the same limits', a.parts.every((y, k) => partLevel(y, 0, 1) === partLevel(b.parts[k]!, 0, 1)), () => `${id}: ${a.parts.flatMap((y, k) => (partLevel(y, 0, 1) === partLevel(b.parts[k]!, 0, 1) ? [] : `${y.name} ${partLevel(y, 0, 1)} ${partLevel(b.parts[k]!, 0, 1)}`))}`)
    // Two receivers of another kind each: the sample's are all alike.
    if ((i + j) % 4 === 0) {
      const odd = { ...lapOf(q.id), logger: true as const }, one = { ...lapOf(p.id) }, [y, z] = [compareMany({ laps: [one, odd], ref: 0, outline: t.outline }), compareMany({ laps: [odd, one], ref: 0, outline: t.outline })]
      hold('both orders, of two receivers: the same limits and rows', y.unsteady[0] !== y.unsteady[1] && y.parts.every((u, k) => partLevel(u, 0, 1) === partLevel(z.parts[k]!, 0, 1)) && list(rowsOf(y, 1).lose, 1) === list(rowsOf(z, 1).gain, -1), () => `${id}: ${y.unsteady} ${y.parts.flatMap((u, k) => (partLevel(u, 0, 1) === partLevel(z.parts[k]!, 0, 1) ? [] : `${u.name} ${partLevel(u, 0, 1)} ${partLevel(z.parts[k]!, 0, 1)}`))}`)
    }
    hold('both orders: the same card', JSON.stringify([leadCard(a, gapOf(a, 1) < 0)].map((l) => l && { ...l, slow: 0 })) === JSON.stringify([leadCard(b, gapOf(b, 1) < 0)].map((l) => l && { ...l, slow: 0 })) || gapOf(a, 1) === 0, () => `${id}: ${JSON.stringify(leadCard(a, gapOf(a, 1) < 0))} <> ${JSON.stringify(leadCard(b, gapOf(b, 1) < 0))}`)
    for (const c of a.corners) {
      const d = b.corners.find((y) => y.n === c.n)!
      hold('both orders: the same tip', tryAt(a, c, 1, 0) === tryAt(b, d, 0, 1), () => `${id}: C${c.n} "${tryAt(a, c, 1, 0)}" <> "${tryAt(b, d, 0, 1)}"`)
      const f = (l: typeof c.laps[0]) => [kmh(l.entry), kmh(l.min), kmh(l.exit), l.brakeM === null ? '–' : Math.round(l.brakeM)].join(' ')
      hold('both orders: the same table', f(c.laps[0]!) === f(d.laps[1]!) && f(c.laps[1]!) === f(d.laps[0]!), () => `${id}: C${c.n} ${f(c.laps[0]!)} / ${f(c.laps[1]!)} <> ${f(d.laps[1]!)} / ${f(d.laps[0]!)}`)
      const near_ = (u?: number, v?: number) => u === v || Math.abs(u! - v!) < 1e-6
      hold('both orders: the same speeds', c.laps.every((l, n) => { const o = d.laps[1 - n]!; return near_(l.onset, o.onset) && near_(l.over, o.over) && near_(l.first, o.first) }), () => `${id}: C${c.n}`)
      hold('both orders: level alike', (['lose', 'gain', 'level'] as const).find((k) => lossesOf(a, 1)[k].some((r) => r.part === c.part)) === ({ lose: 'gain', gain: 'lose', level: 'level' } as const)[(['lose', 'gain', 'level'] as const).find((k) => lossesOf(b, 1)[k].some((r) => r.part === d.part))!], () => id)
    }
  }
}
for (const [k, v] of slowest) { const all = [...v.keys()].map(Number); hold('a lap has one slowest speed in a corner, whatever it is beside', Math.max(...all) - Math.min(...all) <= 1, () => `${k}: ${[...v].map(([s, n]) => `${s} (${n})`)}`) }
for (const [what, { n, of, eg }] of Object.entries(seen)) { if (n) console.error(`tale: ${what}: not so in ${n} of ${of}`); for (const e of eg) console.error(`      ${e.slice(0, 420)}`) }
// A rule that finds its words no more would hold of nothing.
for (const [what, { of }] of Object.entries(seen)) if (of < 500 && !/the post/.test(what)) { console.error(`tale: ${what}: looked at ${of} times alone`); process.exitCode = 1 }
if (Object.values(seen).some((x) => x.n)) process.exit(1)
console.log(`tale: ${Object.keys(seen).length} things hold of ${seen['the parts come to the two lap times']!.of} comparisons, ${Object.values(seen).reduce((n, x) => n + x.of, 0)} times looked at`)
