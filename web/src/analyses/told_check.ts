// What somebody who was sent a comparison is told of each corner (told.ts, SRV-104), over the sample's pairs of laps, both ways round, with words of the author on every corner: npm run check -- told.
// A second reader found a page with nothing on it, a trade told the wrong way round, and a verdict where GPS tells nothing.
import { compareMany } from '../compare/work'
import { partLevel } from '../compare/types'
import { hundredths, lapTime } from '../app/format'
import type { LapTelemetry } from '../social/contracts'
import { SEED, worldInSteps } from '../social/synthetic'
import { LAP, REF, placeName } from './model'
import { baseOf, notesAt, placesOf, turned, turns } from './turned'
import type { Analysis } from '../community/types'
import { cornersFor, holdOf, saysOf } from './told'
import { called, resultOf } from '../compare/whoQuicker'
import { isLevel, lapLevel } from '../compare/level'

const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value
let bad = 0
const fail = (t: string): void => { if (bad++ < 12) console.log(`FAIL told ${t}`) }, seen = { apart: 0, even: 0, pairs: 0, told: 0, whole: 0, trades: 0, turned: 0, level: 0, won: 0, blind: 0 }
for (const t of w.tracks) { const laps = w.posts.filter((p) => p.track.id === t.id).map((p) => ({ id: p.id, lap: full.get(p.id)!() })); for (let i = 0; i < laps.length; i++) for (const j of [i + 1, i + 5, i + 11]) for (const [p, q] of [[i, j], [j, i]] as const) {
  const b = laps[p], a = laps[q]
  if (!a || !b) continue
  const cmp = compareMany({ laps: [b.lap, a.lap], ref: 0, outline: t.outline }), m = cmp.laps[REF]!.lap.lengthM, id = `${b.id} ${a.id}`, notes = cmp.corners.map((c) => ({ id: `n${c.n}`, atM: c.apex * m, text: 'Look' }))
  if (seen.pairs++ % 7 === 0) cmp.spans[LAP] = { ...cmp.spans[LAP]!, holes: [[cmp.corners[0]!.enter, cmp.corners[0]!.exit]] }   // no GPS through its first corner
  const all = cornersFor(cmp, notes)
  if (!all.length) { seen.whole++; continue }
  if (new Set(all.map((x) => x.c.n)).size !== all.length) fail(`${id}: a corner twice`)
  const late = all.findIndex((x) => x.trade || /^A trade/.test(x.none)), lost = (x: (typeof all)[number]) => x.ms > 0 && !x.trade && !x.none
  if (late > 0 && all.slice(late).some(lost)) fail(`${id}: what comes back on the way out stands before a loss`)
  // One that gives way to what is lost where its author wrote of everything: with words on it alone it is there.
  const more = notes.filter((n) => !all.some((x) => n.id === `n${x.c.n}`)).flatMap((n) => cornersFor(cmp, [n]).filter((x) => n.id === `n${x.c.n}` && x.trade))
  for (const x of [...all, ...more]) {
    const { head, more } = saysOf(cmp, x, 'Owl', true, (v) => `brakes ${v}`), at = `${id} C${x.c.n}: "${head} ${more}"`, level = Math.abs(x.ms) < partLevel(cmp.parts[x.c.part]!, REF, LAP), hole = cmp.spans[LAP]!.holes.some(([f, to]) => f < x.c.exit && to > x.c.enter)
    seen.told++
    if (!head || /NaN|undefined|null|\. \.|\s{2}/.test(`${head} ${more}`)) fail(`${at}: no sentence`)
    if (hole) { seen.blind++; if (!/nothing certain/.test(head) || more) fail(`${at}: said of a corner without GPS`) }
    else if (x.trade) {
      seen.trades++
      if (x.ms < 0) seen.turned++
      if (!more.startsWith(`You ${x.ms > 0 ? 'lose' : 'win'} ${hundredths(x.ms)} s in the corner.`) || !head.includes(hundredths(x.out)) || /more than (that|you lose)/.test(head) !== Math.abs(x.out) > Math.abs(x.ms) || !head.includes(x.ms > 0 ? 'back on the way out' : 'lost again') || x.ms * x.out > 0) fail(`${at}: ${x.ms} in it, ${x.out} on the way out`)
    } else if (level) { seen.level++; if (!x.none || /costs you|quicker here/.test(`${head} ${more}`)) fail(`${at}: ${x.ms} ms is level`) }
    else if (x.ms < 0) { seen.won++; if (!/^You are .* quicker here/.test(head) || /Keep doing it/.test(head) !== x.out < 5) fail(at) }
    else if (!x.none && x.ms > all[0]!.ms && x !== all[0]) fail(`${at}: dearer than the first, ${all[0]!.ms}`)
  }
  const c = all[0]!.c, whole = holdOf(cmp, { id: 'x', atM: c.enter * m, toM: c.exit * m, text: 'Look' })
  if (Math.abs(whole - c.exit) > 0.002) fail(`${id}: of a whole corner it holds at ${whole}, its story at ${c.exit}`)
} }
// Who was quicker over the whole lap (compare/whoQuicker.ts): the same two, the same quick one and the same figure from either side; nobody is said to be quicker where GPS can't tell.
for (const p of w.posts) for (const q of w.posts) {
  if (p === q || p.track.id !== q.track.id || p.author.id === q.author.id) continue
  const r = resultOf(p, q), back = resultOf(q, p), quick = p.lapTimeS < q.lapTimeS ? p : q, by = `${Math.abs(p.lapTimeS - q.lapTimeS).toFixed(3)}\u00a0s`, even = isLevel(p.lapTimeS - q.lapTimeS, lapLevel(p, q)), name = quick.mine ? 'You' : quick.author.name, same = p.lapTimeS === q.lapTimeS
  seen[even ? 'even' : 'apart']++
  if ((!same && r.says !== back.says) || r.sure !== back.sure || r.level !== (even && !same) || (same ? !/: the same time$/.test(r.says) || !!r.sure : !r.says.includes(`${even ? `By the clock ${name.replace(/^You/, 'you')}` : name} ${quick.mine ? 'were' : 'was'} ${by} quicker than `) || /^Too close for GPS to be sure/.test(r.sure) !== even)) fail(`${p.id} ${q.id}: "${r.says}. ${r.sure}", and from the other side "${back.says}. ${back.sure}"`)
}
{ const [p] = w.posts, q = { ...p!, id: 'x', lapTimeS: p!.lapTimeS + 0.2 }, r = resultOf(p!, q), n = resultOf(p!, q, { names: called(p!, q, undefined, [1, 3]), whom: false }), t = lapTime(p!.lapTimeS); if (!r.says.startsWith(`${t} was 0.200\u00a0s quicker than `) || n.says !== 'Lap 1 was 0.200\u00a0s quicker') fail(`two laps of one driver: "${r.says}", "${n.says}"`) }
// Turned round for whoever drove the first of the two (turned.ts, SRV-104.28): a note is at the corner it was at, also where one of the laps is longer, and what is said here goes back to where it was.
let round = 0
for (const t of w.tracks) { const ps = w.posts.filter((p) => p.track.id === t.id); for (let i = 0; i + 3 < ps.length; i += 2) {
  const longer = (p: (typeof ps)[number], by: number): [typeof p, LapTelemetry] => { const l = full.get(p.id)!(); return [{ ...p, trace: { ...p.trace, lengthM: l.lengthM * by } }, { ...l, lengthM: l.lengthM * by }] }, [a, la] = longer(ps[i]!, 1), [b, lb] = longer(ps[i + 3]!, i % 4 ? 1.006 : 1)
  const x = { id: 'x', a: { ...a, mine: false }, b: { ...b, mine: true }, notes: [] as Analysis['notes'] } as unknown as Analysis, was = compareMany({ laps: [lb, la], ref: 0, outline: t.outline }), is = compareMany({ laps: [la, lb], ref: 0, outline: t.outline }), at = placesOf(x, is, true), kept = compareMany({ laps: [la, lb], ref: baseOf(x), outline: t.outline })
  if (!turns(x) || turned(x).a !== x.b || turns({ ...x, a: { ...x.a, mine: true } }) || turns({ ...x, b: { ...x.b, mine: false } })) fail('turned for another than whoever drove the first')
  const notes = was.corners.flatMap((c, k) => [{ id: `p${k}`, text: '', atM: c.apex * lb.lengthM }, { id: `s${k}`, text: '', atM: c.enter * lb.lengthM, toM: c.exit * lb.lengthM }]), there = notesAt({ ...x, notes: [...notes, { id: 'm', text: '', atM: was.corners[0]!.apex * lb.lengthM, mark: { shape: 'ring', x: lb.x[9]!, y: lb.y[9]! }, drawing: { v: 1, at: was.corners[0]!.apex, holdS: 2, layers: [{ postId: b.id, clipS: 1, shapes: [{ k: 'line', p: [[0, 0], [1, 1]], c: 'b', w: 0.01 }] }] } }] }, is, true), drawn = there.at(-1)!
  // As the page has it, on the post's own lap: every part and every corner is the post's, the two sides changed, to the millisecond, and a note lies at the metre it was written at (SRV-104.31).
  if (was.parts.some((p, k) => { const q = kept.parts[k]; return !q || p.from !== q.from || p.to !== q.to || p.ms[0] !== q.ms[1] || p.ms[1] !== q.ms[0] || p.level[0] !== q.level[1] || p.level[1] !== q.level[0] }) || was.corners.some((c, k) => { const d = kept.corners[k]; return !d || c.apex !== d.apex || JSON.stringify([...c.laps].reverse()) !== JSON.stringify(d.laps) })) fail(`${b.id} ${a.id}: turned round it is another answer`)
  // A driver's other laps are asked about on the same lap (compare/passes.ts): cut on the first here, none of them had a corner where the table has it.
  if (i < 6) { const more = compareMany({ laps: [la, lb, full.get(ps[i + 2]!.id)!()], ref: 1, outline: t.outline }); if (kept.base !== 1 || 'base' in was || more.parts.some((p, k) => [0, 1].some((j) => Math.abs(p.ms[j]! - kept.parts[k]!.ms[j]!) > 5))) fail(`${b.id} ${a.id}: with a third lap beside them the corners are cut elsewhere`) }
  if (notesAt({ ...x, notes }, kept).some((n, k) => n.atM !== notes[k]!.atM)) fail(`${b.id} ${a.id}: a note is not where it was written`)
  if (drawn.drawing!.layers[0]!.shapes[0]!.c !== 'a' || drawn.drawing!.layers[0]!.postId !== b.id || Math.abs(drawn.drawing!.at - is.corners[0]!.apex) > 0.004 || !Number.isFinite(drawn.mark!.x) || 'x2' in drawn.mark!) fail(`${b.id} ${a.id}: a drawing turned wrong`)
  notes.forEach((n, k) => { round++; const m = there[k]!; if (placeName(was, n) !== placeName(is, m)) fail(`${b.id} ${a.id}: a note at ${placeName(was, n)} stands at ${placeName(is, m)}`); if (Math.abs(at.out(m.atM) - n.atM) > 0.6) fail(`${b.id} ${a.id}: ${n.atM} m comes back as ${at.out(m.atM)}`) })
} }
if (round < 500) fail(`only ${round} notes turned round`)
console.log(`told: ${JSON.stringify(seen)}, ${round} notes turned round`)
for (const [k, least] of [['apart', 1000], ['even', 50], ['told', 500], ['trades', 5], ['turned', 1], ['level', 20], ['won', 100], ['blind', 10], ['whole', 5]] as const) if (seen[k] < least) fail(`only ${seen[k]} ${k}: this check looks at too little`)
if (bad) { console.log(`told: ${bad} wrong`); process.exit(1) }
