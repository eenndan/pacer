// The comparison's figures (WEB-205), held without a browser: npm run check -- compare. The sample laps stand in for real ones; the
// one with a wide corner is made here, so that what is true of it is known.

import { LOOK, seenOf } from './cssCompositor'
import type { Duel } from '../community/types'
import { headline } from '../duels/words'
import type { LapPost, LapTelemetry, LapTrace } from '../social/contracts'
import { atFraction, deltaTo, honoursOf, rankLaps } from '../social/maths'
import { asksOf, gainLevel, isLevel, lapLevel } from './level'
import type { Pt } from './drawing'
import { PLAIN, fitTwo, laid, turnedRound } from './pictureAlign'
import { type Duo, type DuoHold, cardAt, duoFps, duoFrames, duoSeconds, filmAt, paintDuo } from '../export/duo'
import { gap, hundredths } from '../app/format'
import { gapTold } from './gapTold'
import { SEED, worldInSteps } from '../social/synthetic'
import { type Stretch, dominance, gainRamp, tallySays } from './dominance'
import { addsUp, lineOf, outsOf, restOf, runsOf, widestThird } from './spread'
import { mineBy, whenIn } from './names'
import type { Slot } from './store'
import { better } from './better'
import { type LapIn, middle, opens, usually, usuallySays } from './mostly'
import { clock, first, heldCorner, mostSays, rowsOf, seated, stretchSays } from './walk'
import { driveOf } from './drive'
import { type DriveLook, followIn, frameIn, seenAt, toBox, whereIs } from './driveDraw'
import { byMin, evenly, paceOf, passIn, sameCorners, spreadOf, tally, unusual, unusualSays } from './habit'
import { decidedIn, raceAt, raceLength } from './race'
import { fracAt, xOf } from './axis'
import { ownBrake } from './ownBrake'
import { readFileSync, readdirSync } from 'node:fs'
import { lapMs, brakeSpread, gapOf, lossAt, lossesOf, mostIn, partSays, slower, speedsAt } from './say'
import { type CompareAnswer, LEVEL_S, type Through, levelOf, partLevel } from './types'
import { change, sinceAt, toGo } from './cardSay'
import type { Card, Corner } from '../store/card'
import { among } from '../store/cardFor'
import { focused } from '../store/focused'
import { titleOf } from '../analyses/model'
import { day, nameIn, ranIn } from './names'
import { aheadAt, alongAt, didAt, doAt, howAt, noneAt, noneIn, beginAt, startAt, tryAt, whereAt } from './toTry'
import { factsIn, starters } from '../reviews/facts'
import { type CornerRow, comparedOf } from '../social/learn'
import { factsOf } from '../social/lesson'
import { matchTo, traceOf } from './align'
import { compareMany, lineOfOutline } from './work'

let failed = 0
const fail = (s: string) => { failed++; console.error(`compare: ${s}`) }
const end = (l: LapTelemetry) => l.t[l.t.length - 1]!, sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value
const lapOf = (id: string) => full.get(id)!()

/** The lap with `extraM` more of road in one stretch, driven at the speeds it had. */
function wide(l: LapTelemetry, from: number, to: number, extraM: number): LapTelemetry {
  const n = l.t.length, last = n - 1
  const made = (amp: number) => {
    const x = [...l.x], y = [...l.y], d = [0]
    for (let i = 1; i < last; i++) {
      const u = (i / last - from) / (to - from)
      if (u <= 0 || u >= 1) continue
      const dx = l.x[i + 1]! - l.x[i - 1]!, dy = l.y[i + 1]! - l.y[i - 1]!, m = Math.hypot(dx, dy) || 1, h = amp * Math.sin(Math.PI * u) ** 2
      x[i]! += (-dy / m) * h
      y[i]! += (dx / m) * h
    }
    for (let i = 1; i < n; i++) d.push(d[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!) * (l.lengthM / last) / Math.max(1e-6, Math.hypot(l.x[i]! - l.x[i - 1]!, l.y[i]! - l.y[i - 1]!)))
    return { x, y, d, more: d[last]! - l.lengthM }
  }
  const side = made(0.5).more > 0 ? 1 : -1
  let lo = 0, hi = 12
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (made(side * m).more < extraM) lo = m; else hi = m }
  const { x, y, d } = made(side * hi), t = [0]
  for (let i = 1; i < n; i++) t.push(t[i - 1]! + ((l.t[i]! - l.t[i - 1]!) * (d[i]! - d[i - 1]!)) / (l.lengthM / last))
  const on = (v: readonly number[]) => { let j = 0; return Array.from({ length: n }, (_, i) => { const q = (d[last]! * i) / last; while (j < last - 1 && d[j + 1]! < q) j++; return v[j]! + ((v[j + 1]! - v[j]!) * (q - d[j]!)) / (d[j + 1]! - d[j]!) }) }
  return { ...l, lengthM: d[last]!, t: on(t), x: on(x).map((v) => v + 7), y: on(y).map((v) => v - 3), speed: on(l.speed), g: undefined }
}

const holds = (what: string, laps: LapTelemetry[], a: CompareAnswer) => {
  laps.forEach((l, k) => {
    if (sum(a.parts.map((p) => p.ms[k]!)) !== Math.round(1000 * end(l))) fail(`${what}: the parts of lap ${k + 1} are not its time`)
    if (end(a.laps[k]!.lap) !== end(l)) fail(`${what}: lap ${k + 1} ends at another time`)
    if (a.laps[k]!.warp.some((f, i, v) => i > 0 && f < v[i - 1]!)) fail(`${what}: lap ${k + 1} goes back`)
  })
}

let unmatched = 0, pairs = 0, strip = 0, ms = 0
for (const t of w.tracks) {
  const laps = w.posts.filter((p) => p.track.id === t.id).map((p) => lapOf(p.id)), was = performance.now()
  for (let i = 1; i < laps.length; i++) {
    const a = compareMany({ laps: [laps[0]!, laps[i]!], ref: 0, outline: t.outline }), b = compareMany({ laps: [laps[i]!, laps[0]!], ref: 0, outline: t.outline })
    holds(`${t.id} ${i}`, [laps[0]!, laps[i]!], a)
    pairs++
    if (!a.laps[1]!.real) unmatched++
    if (JSON.stringify(a.parts.map((p) => p.ms)) !== JSON.stringify(b.parts.map((p) => [p.ms[1], p.ms[0]]))) fail(`${t.id} ${i}: swapped, the parts are others`)
    const d = deltaTo(a.laps[1]!.lap, a.laps[0]!.lap)
    for (const p of a.parts) strip = Math.max(strip, Math.abs((p.ms[1]! - p.ms[0]!) / 1000 - atFraction(d, p.to) + atFraction(d, p.from)))
  }
  ms += performance.now() - was
}
if (unmatched) fail(`${unmatched} of ${pairs} pairs are not matched by corner`)
if (strip > 0.004) fail(`a part is ${strip} s from what the delta gains through it`)

// A sample comparison has something to say (WEB-272): of two drivers' bests of a class in one weather, most have a corner that is well over its limit.
{
  let of = 0, says = 0
  for (const t of w.tracks) for (const cls of new Set(w.posts.map((p) => p.vehicleClass))) {
    const best = rankLaps(w.posts.filter((p) => p.track.id === t.id && p.vehicleClass === cls && p.conditions === 'Dry')).map((e) => e.post).slice(0, 3)
    for (const p of best.slice(1)) { of++; if (compareMany({ laps: [lapOf(best[0]!.id), lapOf(p.id)], ref: 0, outline: t.outline }).parts.some((q) => q.corner && q.ms[1]! - q.ms[0]! >= 1.3 * partLevel(q))) says++ }
  }
  { // SRV-104.38: both brake together before C6, one of them once more: "Brake ~31 m later" was to be tried.
    const [p, q] = ['s141', 's23'].map((id) => w.posts.find((x) => x.id === id)!) as [LapPost, LapPost], a = compareMany({ laps: [lapOf(p.id), lapOf(q.id)], ref: 0, outline: w.tracks.find((t) => t.id === p.track.id)!.outline }), c = a.corners.find((x) => x.n === 6)!, [m, n] = c.laps.map((l) => l.brakeM!), before = a.spans[0]!.brake.filter(([f, t]) => f > c.apex - 60 / a.laps[0]!.lap.lengthM && t < c.apex).length
    if (before < 2 || Math.abs(m! - n!) > 4 || /Brake/.test(tryAt(a, c, 1, 0))) fail(`C6 of s141 and s23: ${before} brakings before it, told of ${m} and ${n} m: ${tryAt(a, c, 1, 0)}`)
  }
  // SRV-104.26: whoever is behind and has no corner to try is told where the time is, in words that the parts bear out, from whichever side.
  let behind = 0, none = 0
  const begun = { there: 0, elsewhere: 0 }
  const heads: Record<string, number> = {}
  for (const t of w.tracks) { const ps = w.posts.filter((p) => p.track.id === t.id); for (const p of ps) for (const q of ps) {
    if (p.lapTimeS >= q.lapTimeS || p.vehicleClass !== q.vehicleClass || p.conditions !== q.conditions) continue
    const a = compareMany({ laps: [lapOf(p.id), lapOf(q.id)], ref: 0, outline: t.outline }), b = compareMany({ laps: [lapOf(q.id), lapOf(p.id)], ref: 0, outline: t.outline }), g = gapOf(a, 1), x = whereAt(a, 1, 0, 'Owl'), y = whereAt(b, 0, 1, 'Owl')
    if (g < lapMs(a, 1, 0)) { if (x) fail(`${p.id}/${q.id}: level, and told where it loses`); continue }
    behind++
    if (x?.head !== y?.head || x?.says !== y?.says) fail(`${p.id}/${q.id}: seen from the other side it is "${y?.head} ${y?.says}", not "${x?.head} ${x?.says}"`)
    // What to try begins where the list and the film say that most is lost, or says why not (SRV-104.30).
    const go = beginAt(a, 1, 0), lead = rowsOf(a, 1).lose[0], turn = beginAt(b, 0, 1)
    if (go?.c.n !== turn?.c.n || go?.why !== turn?.why) fail(`${p.id}/${q.id}: to begin with C${go?.c.n}, from the other side C${turn?.c.n}`)
    if (go && lead) { const there = go.c.part >= lead.from && go.c.part <= lead.to; begun[there ? 'there' : 'elsewhere']++; if (/^You lose more/.test(go.why) === there) fail(`${p.id}/${q.id}: most is lost in ${lead.name}, to try is C${go.c.n}: "${go.why}"`) }
    if (go) continue
    none++
    if (!x) { fail(`${p.id}/${q.id}: ${g} ms behind, and no word where`); continue }
    const kind = /^You (lose most|lose a little|may lose)/.exec(x.head)?.[1] ?? x.head, top = Math.max(...a.parts.map((r) => r.ms[1]! - r.ms[0]!))
    heads[kind] = (heads[kind] ?? 0) + 1
    if (kind === 'lose a little' && top > g / 2 && !x.at) fail(`${p.id}/${q.id}: a little everywhere, and one part has ${top} of ${g}`)
    if (kind === 'lose most' && !(x.at && x.at.x.ms > g / 3)) fail(`${p.id}/${q.id}: "${x.head}" of ${x.at?.x.ms} of ${g}`)
  } }
  console.log(`compare: ${behind} pairs with one behind, ${none} without a corner to try: ${JSON.stringify(heads)}; to try is where most is lost: ${JSON.stringify(begun)}`)
  if (says < 0.75 * of) fail(`only ${says} of ${of} sample comparisons have a corner that says where the time went`)
}

// Four metres more road in one corner: outside it no time is lost or won, and the delta says so to 0.045 s. It was 0.032 while a lap
// was laid on the line by the metres between its corners (before WEB-269): right for this lap, which has no GPS error and one wide corner, and wrong by
// far more for real ones. By its shape alone a corner driven wide and a GPS that is off look a little alike, and that little is what is left here.
let worst = 0, naive = 0, corners = 0
for (const t of w.tracks) for (const p of w.posts.filter((p) => p.track.id === t.id).slice(0, 6)) {
  const a = lapOf(p.id), n = a.t.length - 1
  for (const c of compareMany({ laps: [a], ref: 0, outline: t.outline }).corners) for (const outline of [t.outline, []]) {
    const b = wide(a, c.enter, c.exit, 4), r = compareMany({ laps: [a, b], ref: 0, outline }), all = end(b) - end(a)
    // With no outline the corners are those of the lap's own line, whose edges are a few metres from the track's.
    const by = outline.length ? 0 : 15 / a.lengthM
    const wrong = (d: number[]) => Math.max(...d.map((v, i) => (i / n <= c.enter - by ? Math.abs(v) : i / n >= c.exit + by ? Math.abs(v - all) : 0)))
    const m = wrong(deltaTo(r.laps[1]!.lap, a))
    if (m > 0.045) fail(`${p.id}: 4 m more in C${c.n} are ${m.toFixed(3)} s elsewhere`)
    holds(`${p.id} wide in C${c.n}`, [a, b], r)
    worst = Math.max(worst, m)
    naive = Math.max(naive, wrong(deltaTo(b, a)))
    corners++
  }
}

// A lap driven 6 m to the side through a third of the track, as a kart does on a wide one, still has its places there (WEB-262).
for (const t of w.tracks) {
  const line = lineOfOutline(t.outline), a = lapOf(w.posts.find((p) => p.track.id === t.id)!.id), n = a.t.length - 1, l = { ...a, x: [...a.x], y: [...a.y] }
  for (let i = 1; i < n; i++) {
    const u = (i / n - 0.33) / 0.33, dx = a.x[i + 1]! - a.x[i - 1]!, dy = a.y[i + 1]! - a.y[i - 1]!, m = Math.hypot(dx, dy) || 1, h = 6 * Math.min(1, 5 * Math.max(0, Math.min(u, 1 - u)))
    l.x[i]! -= (dy / m) * h
    l.y[i]! += (dx / m) * h
  }
  const c = compareMany({ laps: [a], ref: 0, outline: t.outline }).corners, got = matchTo(line, traceOf(l), c.flatMap((k) => [k.enter * a.lengthM, k.exit * a.lengthM])), at = got ? [...got[0]].map((d) => d / line.d[line.d.length - 1]!) : [0, 1]
  const hole = Math.max(...at.slice(1).map((v, i) => (at[i]! < 0.62 && v > 0.37 ? (v - at[i]!) * a.lengthM : 0)))
  if (hole > 75) fail(`${t.id}: a lap driven wide has no place for ${hole.toFixed(0)} m`)
}

// One, two, three, four laps: a pair's times are the same in all of them, and swapped they are the same the other way round.
{
  const t = w.tracks[0]!, [a, b, c, d] = w.posts.filter((p) => p.track.id === t.id).map((p) => lapOf(p.id)) as [LapTelemetry, LapTelemetry, LapTelemetry, LapTelemetry]
  const on = (laps: LapTelemetry[], ref = 0) => { const r = compareMany({ laps, ref, outline: t.outline }); holds(`${laps.length} laps`, laps, r); return r }
  const four = on([a, b, c, d]), two = on([a, b]), third = on([a, b, c, d], 2)
  if (on([a]).corners.length !== four.corners.length || on([a, b, c]).laps.length !== 3) fail('laps are missing')
  const ms = (r: CompareAnswer, k: number) => JSON.stringify(r.parts.map((p) => p.ms[k]))
  if (ms(four, 1) !== ms(two, 1) || ms(four, 1) !== ms(third, 1)) fail('a lap has other parts beside other laps')
  if (four.corners.some((k) => k.laps.length !== 4 || four.parts[k.part]!.corner !== k.n)) fail('a corner card is of another part')
  if (!four.spans.every((s) => s.brake.length && s.brake.every(([p, q]) => p < q))) fail('a lap never brakes')
  // The GPS away for 1.5 s: the hole is where it was on the reference.
  const l = structuredClone(b), i = Math.round(four.corners[2]!.enter * 800); let j = i
  while (l.t[j]! - l.t[i]! < 1.5) j++
  for (const [col, digits] of [['t', 3], ['x', 1], ['y', 1], ['speed', 2]] as const) for (let q = i + 1; q < j; q++) l[col][q] = +(l[col][i]! + ((l[col][j]! - l[col][i]!) * (q - i)) / (j - i)).toFixed(digits)
  const hole = on([a, l]).spans[1]!.holes
  if (!hole.some(([p, q]) => Math.abs(p - i / 800) < 0.02 && Math.abs(q - j / 800) < 0.02)) fail(`the hole is at ${JSON.stringify(hole)}`)
  // Nothing alike: matched by distance, and said so.
  const rev = (v: number[]) => [...v].reverse(), back = { ...b, t: rev(b.t).map((v) => end(b) - v), speed: rev(b.speed), x: rev(b.x), y: rev(b.y) }
  const other = lapOf(w.posts.find((p) => p.track.id === w.tracks[1]!.id)!.id), n = a.t.length - 1
  for (const [what, no] of [['the other way round', back], ['another track', other]] as const) {
    const r = on([a, no])
    if (r.laps[1]!.real || r.laps[1]!.warp.some((f, k) => Math.abs(f - k / n) > 1e-12)) fail(`${what}: matched by corner`)
    const ms = JSON.stringify(on([no, a]).parts.map((p) => [p.ms[1], p.ms[0]]))
    if (what === 'another track' && ms !== JSON.stringify(r.parts.map((p) => p.ms))) fail(`${what}: swapped, the parts are others`)
    if (!r.laps[0]!.real) fail(`${what}: the reference is not itself`)
  }
}

// SRV-104.51: each track that nobody named has a card of its own, by where it lies, also once a lap of it was shared under "My track"; a card of before is the first one's.
{
  const at = (lat: number) => ({ lat: [NaN, lat, NaN, NaN], lon: [NaN, -0.1, NaN, NaN] }), A = at(51.5), B = at(52.5), all: Card[] = []
  const put = (name: string, raw: typeof A | null, id?: string): string => { const { of, had } = among(all, 'me', name, false, raw, id), card = { ...had, ...of, at: 0, corners: had?.corners ?? [] }; if (had) all[all.indexOf(had)] = card; else all.push(card); return of.name }
  const said = [put('My track', A), put('My track', B), put('My track', A), put('My track', B, 'b'), put('My track', B), put('My track', null, 'b'), put('My track', null, 'c'), put('Hill', A), put('Hill', null, 'h')], want = ['My track', 'My track 2', 'My track', 'My track 2', 'My track 2', 'My track 2', 'My track 3', 'Hill', 'Hill']
  all.splice(0, all.length, { id: 'me|my track', by: 'me', name: 'My track', at: 0, corners: [] })
  said.push(put('My track', A), put('My track', B)); want.push('My track', 'My track 2')
  if (said.join() !== want.join()) fail(`cards of tracks without a name: ${said.join()}, not ${want.join()}`)
}
// The words, on figures typed by hand: 1000 m at 20 m/s, corners of 100 m with 100 m between them; times are ms on top of 5 s a part.
const eq = (what: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${what}:\n  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`) }
const typed = (laps: number[][], through: Partial<Through>[][] = []): CompareAnswer => {
  const n = laps[0]!.length, all = laps.map((ms) => ms.map((v) => 5000 + v))
  const lap = (k: number): LapTelemetry => {
    const t = [0]
    for (let i = 0; i < n; i++) for (let j = 1; j <= 10; j++) t.push(5 * i + sum(laps[k]!.slice(0, i)) / 1000 + (all[k]![i]! * j) / 1e4)
    return { lengthM: 100 * n, t, speed: t.map(() => 20), x: t.map((_, i) => 10 * i), y: t.map(() => 0), minSpeed: 20, maxSpeed: 20 }
  }
  const parts = laps[0]!.map((_, k) => ({ name: k % 2 ? `C${(k + 1) / 2}` : `way ${k / 2}`, ...(k % 2 ? { corner: (k + 1) / 2 } : {}), from: k / n, to: (k + 1) / n, ms: all.map((m) => m[k]!), level: all.map(() => levelOf(k % 2 ? 20 : undefined, 0)) }))
  return { unsteady: laps.map(() => 0), asks: laps.map(() => 0.07), laps: laps.map((_, k) => ({ lap: lap(k), warp: [], real: true })), parts, spans: laps.map(() => ({ brake: [], coast: [], holes: [] })),
    corners: parts.flatMap((p, k) => (p.corner ? [{ n: p.corner, left: true, turnDeg: 90, enter: p.from, apex: (p.from + p.to) / 2, exit: p.to, part: k, laps: laps.map((_, i) => ({ entry: 20, min: 12, exit: 18, brakeM: 20, offM: 4, ...through[i]?.[p.corner! - 1] })), thirds: laps.map(() => null) }] : [])) }
}
const none = [0, 0, 0, 0, 0, 0, 0], you = { names: ['Owl', 'You'], focus: 1 }
// The headline begins with what the list has first (WEB-333), a straight too, and says nothing that would be read of it.
{
  const way = typed([none, [900, 300, 0, 280, 0, 0, 0]]), corner = typed([none, [0, 420, -80, 0, 0, 0, 0]])
  eq('first', [first(way, 1)?.from, first(corner, 1)?.from], [0, 1])
  way.parts[0]!.name = 'Line to C1'
  const most = (a: CompareAnswer, who = you) => mostSays(a, who)
  eq('a straight first', most(way), ['Most on the way from the line to C1: 0.90 s.', ''])
  eq('a corner first, with its way out', most(corner)?.[0], 'Most in C1 with the way out: 0.34 s.')
  // A clip, a post and a message say of the whole lap what the list has first, and nothing where GPS cannot tell two laps apart (SRV-104.49).
  eq('of a quicker lap, a third of it, and of a near one', [most(typed([none, [0, -110, 0, 0, 0, -400, 0]]))?.[0], most(typed([none, [0, 0, -10, -20, 0, -90, -60]]))?.[0], most(typed([none, [0, 20, 0, 10, 0, 4, 0]]))], ['Most in C3: 0.40 s.', 'Most in the last third, C3: 0.15 s.', null])
  eq('the other way round it is the same place', mostSays(typed([[0, 420, -80, 0, 0, 0, 0], none]), { names: ['Owl', 'You'], focus: 0, ref: 1 })?.[0], 'Most in C1 with the way out: 0.34 s.')
}
// A clip calls two laps level as Compare does, those of one recording too: it said "Lap 37 ahead" at 0.06 s (SRV-63).
if (!/level: slotLevel\(answer, ra, rb\)/.test(readFileSync(new URL('../cards/DuoClip.tsx', import.meta.url), 'utf8'))) fail('a clip has a limit of its own for what is level')
// A picture that is saved is what was zoomed to (SRV-63), each side by its own; and whole where the two were lined up by hand.
{
  const z = { ...LOOK, zoom: { k: 2, x: 0.25, y: 0.5 } }
  eq('what is seen', [seenOf(LOOK, 0, 1920, 1080), seenOf(z, 1, 1920, 1080), seenOf({ ...z, zoomB: { k: 4, x: 0, y: 0.75 } }, 1, 1920, 1080), seenOf({ ...z, view: 'ghost', align: { dx: 0.1, dy: 0, scale: 1, rot: 0 } }, 0, 1920, 1080)], [null, [480, 540, 960, 540], [0, 810, 480, 270], null])
}
eq('level', stretchSays(typed([none, [0, 20, 0, 10, 0, 4, 0]]), [0, 1], null, you).filter(Boolean), ['By the clock Owl was 0.034\u00a0s quicker than you, too close for GPS to be sure.'])
// SRV-95: one loss is one figure wherever it stands, and what adds up does.
eq('half a hundredth', [hundredths(345), hundredths(-345), hundredths(344), hundredths(4)], ['0.35', '0.35', '0.34', '0.00'])
eq('what adds up', [addsUp(426, 345), addsUp(-428, -344), addsUp(542, 306), addsUp(345, 426)], ['0.345 + 0.081 s', '0.344 + 0.084 s', '0.306 + 0.236 s', '0.426 − 0.081 s'])
{
  const lap = (at: string, more: object = {}, slot: object = {}) => ({ post: { mine: true, lapTimeS: 32.128, createdAt: Date.parse(at), ...more }, ...slot }) as never as Slot, [a, b, c, d, e] = [lap('2026-12-27T10:00'), lap('2026-12-20T10:00'), lap('2026-12-27T14:30'), lap('2026-12-27T10:00', { source: 'file' }), lap('2026-12-27T10:00', { source: 'file', lapTimeS: 33 })] as [Slot, Slot, Slot, Slot, Slot], differ = (...v: Slot[]) => new Set(v.map((x) => whenIn(v, x))).size === v.length
  eq('one’s own laps are told apart', [differ(a, b), differ(a, c), differ(a, b, c), differ(d, e)], [true, true, true, true])
  eq('...on the table: two or more of one’s own, none that is still in this browser', [mineBy([a, b], a) !== '', mineBy([a, lap('2026-12-20T10:00', { mine: false })], a), mineBy([a, lap('2026-12-20T10:00', {}, { local: true })], a)], [true, '', ''])
}
eq('equal', stretchSays(typed([none, none]), [0, 1], null, you).filter(Boolean), ['You and Owl: the same time.'])
const lost = typed([none, [0, 180, 0, 0, 10, 150, 4]], [[], [{ min: 9, brakeM: 29 }, {}, { min: 8.7, brakeM: 31 }]])
{ // The third to look at when every part is level (WEB-272), whichever way it goes; none where GPS cannot tell.
  const third = (ms: number[]) => { const x = widestThird(typed([none, ms]), 1); return x && [x.name, x.ms, x.span.map((v) => +v.toFixed(3))] }
  eq('the widest third', [third([0, 0, 10, 20, 0, 90, 60]), third([-60, -90, 0, 20, 0, 60, 60]), third([30, 30, 30, 30, 30, 30, 30])], [['last', 150, [0.714, 1]], ['first', -150, [0, 0.286]], null])
}
{ // Parts side by side that hold it together (WEB-290): the shortest such run, from corner to corner; not where one part has it, nor by a poor clock.
  const run = (ms: number[], more: Partial<CompareAnswer> = {}) => runsOf({ ...typed([none, ms]), ...more }, 1).map((r) => [r.name, r.ms, r.from, r.to]), far = [0, 95, 65, 95, 10, 0, 0]
  eq('a run', [run(far), run(far.map((v) => -v)), run([0, 90, 0, 60, 60, 60, 0]), run([0, 60, 60, 60, 0, 0, 0]), run([0, 240, 10, 10, 0, 0, 0])], [[['C1 to C2', 255, 1, 3]], [['C1 to C2', -255, 1, 3]], [], [], []])
  eq('...by the clock, and with no GPS', [run(far, { unsteady: [0, 1] }), run(far, { unsteady: [3, 0] }), run(far, { spans: [{ brake: [], coast: [], holes: [] }, { brake: [], coast: [], holes: [[0.3, 0.4]] }] })], [[], [], []])
  eq('...and the rest', restOf(typed([none, [10, 95, 65, 95, -10, 90, 69]]), 1), 159)
}
{ // A corner and the way out of it (WEB-333): one row where both are told and go one way, and the headline, the list and the parts told together agree.
  const outs = (ms: number[], more: Partial<CompareAnswer> = {}) => outsOf({ ...typed([none, ms]), ...more }, 1).map((x) => [x.name, x.ms, x.from, x.to]), slow = [0, 358, 84, 0, 0, 0, 0], list = (ms: number[]) => rowsOf(typed([none, ms]), 1).lose.map((x) => [x.name, x.ms, `${x.rank}${x.tied ? '=' : ''}`, x.of?.map((y) => [y.name, y.ms])])
  eq('a corner with the way out', [outs(slow), outs(slow.map((v) => -v)), outs([0, 358, 60, 0, 0, 0, 0]), outs([0, 90, 84, 0, 0, 0, 0]), outs([0, 358, -84, 0, 0, 0, 0]), outs([84, 358, 0, 0, 0, 0, 0])], [[['C1 with the way out', 442, 1, 2]], [['C1 with the way out', -442, 1, 2]], [], [], [['C1 with the way out', 274, 1, 2]], []])
  eq('...by the clock, and with no GPS', [outs(slow, { unsteady: [0, 3] }), outs([0, 340, 84, 0, 0, 0, 0], { unsteady: [3, 0] }).length + outs([0, 300, 84, 0, 0, 0, 0], { unsteady: [3, 0] }).length, outs(slow, { spans: [{ brake: [], coast: [], holes: [] }, { brake: [], coast: [], holes: [[0.3, 0.4]] }] })], [[['C1 with the way out', 442, 1, 2]], 1, []])
  eq('...in the list', list([0, 358, 84, 120, 0, 0, 0]), [['C1 with the way out', 442, '1', [['C1', 358], ['way 1', 84]]], ['C2', 120, '2', undefined]])
  eq('...neither told by itself: parts together, by the same name', [list([0, 95, 66, 0, 0, 0, 0]), runsOf(typed([none, [0, 99, 69, 0, 0, 0, 0]]), 1).length, runsOf(typed([none, [0, 99, 69, 40, 0, 0, 0]]), 1).map((x) => x.name)], [[], 0, ['C1 to C2']])
  // Parts told together with a corner and its way out among them: one row that has the other in it, and no time in two (SRV-104).
  eq('...among parts together', list([0, 105, 72, 95, 65, 95, 0]), [['C1 to C3', 432, '1', [['C1 with the way out', 177]]]])
  // Lost in a corner and back on the way out: no loss and no gain, in list, words, advice and title.
  const traded = typed([none, [0, 345, 81, 0, 0, 152, -115]]), rows = rowsOf(traded, 1), c3 = traded.corners[2]!
  eq('a trade', [rows.lose.map((x) => x.name), rows.gain.length, rows.trades.map((x) => [x.name, x.ms, x.of!.map((y) => y.ms)]), startAt(traded, 1, 0)!.c.n, noneAt(traded, c3, 1, 0)], [['C1 with the way out'], 0, [['C3 with the way out', 37, [152, -115]]], 1, 'A trade: 0.15 s lost here, 0.12 s won back on the way out.'])
  // More won back than was lost, or nothing but a trade: no advice, and no words that name it as lost (what a second reader found).
  const paid = typed([none, [0, 120, -240, 0, 0, 0, 0]]), only = typed([none, [25, 139, -129, 24, -12, 50, 16]])
  eq('...that pays, or alone', [startAt(paid, 1, 0), noneAt(paid, paid.corners[0]!, 1, 0), rowsOf(only, 1).trades.length], [null, 'A trade: 0.12 s lost here, 0.24 s won back on the way out.', 1])
  // Half of it told together with other parts: then list, words and advice have the corner by itself, all three.
  const half = typed([none, [0, 166, -75, -98, -60, 0, 0]])
  eq('...half of it in parts together', [rowsOf(half, 1).lose.map((x) => x.name), rowsOf(half, 1).trades.length, startAt(half, 1, 0)?.c.n ?? null], [['C1'], 0, 1])
  eq('...and won, then lost', rowsOf(typed([none, [0, -150, 120, 0, 0, 0, 0]]), 1).trades.map((x) => x.ms), [-30])
  const every = (ms: number[]) => { const r = rowsOf(typed([none, ms]), 1), seen = new Map<number, number>(); for (const x of [...r.lose, ...r.gain, ...r.trades]) for (let k = x.from; k <= x.to; k++) seen.set(k, (seen.get(k) ?? 0) + 1); return Math.max(0, ...seen.values()) }
  eq('no part in two rows', [every([0, 105, 72, 95, 65, 95, 0]), every([0, 105, 72, 95, 65, 160, -120]), every([-90, -80, -85, 0, 0, 152, -115]), every([95, 95, 65, 95, -120, 0, 0])], [1, 1, 1, 1])
  const title = (ms: number[]) => titleOf(typed([none, ms]), 'Quillmere')
  eq('a title never says more than the gap', [title([0, 345, 81, 0, -47, 0, 0]), title([0, 200, 0, 120, 0, 0, 0]), title([0, 200, 0, 120, -80, 0, 0]), title([0, 200, 0, 0, -180, 0, 0]), title([0, 150, 0, 0, 0, -400, 0]), title([0, 0, 0, 0, 0, -400, 0]), title(none), title([0, 120, 0, 0, 338, 0, 0]), title([190, 0, 0, 0, 0, 0, 0])], ['Most lost in C1 with the way out', '0.32 s in C1 and C2', '0.20 s in C1', '0.20 s lost in C1, and won back', '0.25 s ahead, 0.15 s lost in C1', '0.40 s ahead at Quillmere', 'Two laps at Quillmere', '0.34 s between way 2', '0.19 s between way 0'])
}
{ // What is usual (WEB-333): the middle of the clean laps, this one too, on three laps of four, from four on, none by the poorest clock.
  const lapIn = (ms: (number | null)[], unsteady = 0): LapIn => ({ timeS: 40 + sum(ms.map((v) => v ?? 0)) / 1000, unsteady, parts: ms.map((v, k) => (v === null ? null : { ms: 5000 + v, level: levelOf(k % 2 ? 20 : undefined, unsteady) })) }), a = typed([none, [0, 0, 0, 600, 0, 0, 0]])
  const habit = [none.map((_, k) => (k === 3 ? 600 : 0)), ...[240, 260, 250, 230, 270].map((v) => [0, v, 0, 0, 0, 0, 0])], says = (v: (number | null)[][], clock = 0) => usually(a, v.map((x) => lapIn(x, clock)))?.rows.filter((x) => x.told).map((x) => [x.name, x.ms, x.n, x.of]) ?? null, u = usually(a, habit.map((x) => lapIn(x)))!
  eq('the middle', [middle([3, 1, 2]), middle([4, 1, 2, 3])], [2, 2.5])
  eq('a habit, and a slip elsewhere', [says(habit), rowsOf(a, 1).lose[0]!.name, rowsOf(a, 1, u).lose.map((x) => x.name), opens(u), usuallySays(u, 'You')], [[['C1', 245, 5, 6]], 'C2', ['C1'], 'usual', 'Usually you lose 0.25 s in C1 on 5 of 6 laps.'])
  eq('too few laps, half of them, too little, the poorest clock', [says(habit.slice(0, 3)), says([...habit.slice(1, 4), none, none, none]), says(habit.map((x) => x.map((v) => v / 2))), says(habit, 3)], [null, [], [], null])
  eq('laps with no GPS there are not counted', [says(habit.map((x, i) => (i > 3 ? [0, null, 0, 0, 0, 0, 0] : x))), usually(a, habit.map((x, i) => lapIn(i > 2 ? [0, null, 0, 0, 0, 0, 0] : x)))!.rows.some((x) => x.name === 'C1')], [[['C1', 245, 3, 4]], false])
  // Beside two level laps (SRV-74): the lap quicker than both in a corner, by twice what a pair is asked for, kept on the way out, and by a steady clock.
  const named = (v: (number | null)[][], two = [none, none], clock = 0) => { const b = better(a.parts, two.map((x) => lapIn(x)), v.map((x, i) => ({ ...lapIn(x, clock), key: `open-${i + 3}` }))); return b && [b.key, b.n, b.by] }
  eq('a lap quicker than both', [named([[0, -340, 0, 0, 0, 0, 0], [0, 0, 0, -400, 0, 0, 0]]), named([[0, -340, 0, 0, 0, 0, 0]], [none, [0, 40, 0, 0, 0, 0, 0]])], [['open-4', 2, [400, 400]], ['open-3', 1, [340, 380]]])
  eq('...not by little, than one of them, lost again on the way out, on the way, by another clock, with no GPS', [named([[0, -150, 0, 0, 0, 0, 0]]), named([[0, -340, 0, 0, 0, 0, 0]], [none, [0, -300, 0, 0, 0, 0, 0]]), named([[0, -340, 300, 0, 0, 0, 0]]), named([[0, 0, -340, 0, 0, 0, 0]]), named([[0, -340, 0, 0, 0, 0, 0]], undefined, 1), named([[0, null, 0, 0, 0, 0, 0]])], [null, null, null, null, null, null])
  eq('usually, a corner with the way out; and quicker', [says([1, 2, 3, 4].map((v) => [0, 200 + v, 90, 0, 0, -300, 0])), opens(usually(a, [1, 2, 3, 4].map(() => lapIn([0, -300, 0, 0, 0, 0, 0])))), opens(null)], [[['C1 with the way out', 293, 4, 4], ['C3', -300, 4, 4]], 'lap', 'lap'])
}
eq('the list', lossesOf(lost, 1).lose.map((l) => [l.name, l.rank, l.tied, l.reason]), [['C1', 1, true, 'brakes ~9 m earlier'], ['C3', 1, true, 'brakes ~11 m earlier']])
const ranks = lossesOf(typed([none, [0, 300, 200, 180, 90, 110, -200]], [[], [{ brakeM: 22, exit: 16 }, { min: 11.6 }, { brakeM: null }]]), 1)
eq('ranks', ranks.lose.map((l) => [l.name, l.rank, l.reason]), [['C1', 1, '7 km/h slower on the way out'], ['way 1', 2, ''], ['C2', 2, ''], ['C3', 2, ''], ['way 2', 5, '']])
eq('the other groups', [ranks.level.map((l) => l.name), ranks.gain.map((l) => [l.name, l.rank])], [['way 0'], [['way 3', 1]]])
eq('a corner', [partSays(lost, 1, you), partSays(lost, 3, you), partSays(lost, 1, { ...you, alike: false }), partSays(lost, 1, { ...you, focus: 0, ref: 1 })], [
  'C1: you lose 0.18 s. Owl brakes ~9 m later and is 11 km/h quicker at the slowest point.', 'C2: 0.00 s apart, too close to tell.', 'C1: Owl is 0.18 s quicker. Owl brakes ~9 m later and is 11 km/h quicker at the slowest point.', 'C1: Owl is 0.18 s quicker. Owl brakes ~9 m later and is 11 km/h quicker at the slowest point.'])
const gone = structuredClone(lost)
gone.spans[1]!.holes.push([0.2, 0.25])
eq('no GPS', [lossesOf(gone, 1).lose.map((l) => l.name), lossesOf(gone, 1).blind.map((l) => l.name), partSays(gone, 1, you)], [['C3'], ['C1'], 'C1: no GPS here on one of the laps, so its time is not known.'])

{ // The one thing to try (SRV-43): of the quicker lap, with its place; earlier only with the speed that came of it; nothing under what GPS can tell.
  const corner = (a: CompareAnswer, i = 0) => a.corners[i]!
  const tip = (ms: number, theirs: Partial<Through>, mine: Partial<Through>) => { const a = typed([none, [0, ms, 0, 0, 0, 0, 0]], [[theirs], [mine]]); return tryAt(a, corner(a), 1, 0) }
  eq('to try', [tip(180, {}, { min: 9, brakeM: 29 }), tip(180, { brakeM: 29 }, { min: 9 }), tip(180, {}, { min: 9 }), tip(180, {}, { exit: 16 })], ['Brake ~9 m later: at 72 km/h, ~20 m before the apex.', 'Brake ~9 m earlier: ~29 m before the apex. Then 11 km/h more at the slowest point.', 'Carry 11 km/h more at the slowest point: 43 km/h.', 'Carry 7 km/h more at the exit: 65 km/h.'])
  // SRV-104.46: out of the corner slower as one gathers speed later is told as the throttle, and by the corner before it where only the way out is lost; not under 10 m, nor where nobody left it slower.
  { // Kept for its way out, it is held by its way out: driven just as it was told, it was "Too close for GPS to tell".
    const a = typed([none, [0, 20, 270, 0, 0, 0, 0], none]), x = sinceAt(a, a.corners[0]!, null, undefined, 1); eq('...and what came of it', [x?.s, x?.left, x?.part, sinceAt(a, a.corners[0]!)?.s], [-0.27, 0, 2, -0.02]) }
  const late = (goM: number, exit = 16, ms = [0, 180, 0]) => typed([none, [...ms, 0, 0, 0, 0]], [[{ goM: 12 }], [{ exit, goM: 12 + goM }]])
  eq('the throttle, sooner', [tryAt(late(27), corner(late(27)), 1, 0), tryAt(late(6), corner(late(6)), 1, 0), tryAt(late(27, 18), corner(late(27, 18)), 1, 0)], ['Get on the throttle sooner: 7 km/h more at the exit.', 'Carry 7 km/h more at the exit: 65 km/h.', ''])
  { const a = late(27, 16, [0, 20, 270]), w = whereAt(a, 1, 0, 'Lap 6'); eq('...on the way out of a level corner', [w?.head, w?.says, w?.how, w?.c?.n, doAt(a, corner(a), 1, 0)], ['Out of C1', 'Get on the throttle sooner: 7 km/h more at the exit.', '0.27 of the 0.29 s against Lap 6 is on the way from way 1.', 1, 'Get on the throttle sooner: 7 km/h more at the exit.']) }
  // SRV-104: both begin to brake at one place, and one stays on the brake longer: that comes before the speed it cost, in the advice, the list and the headline; not under 10 m, nor by the poorest clock.
  const long = (offM: number, unsteady = [0, 0]) => { const a = { ...typed([none, [0, 345, 0, 0, 0, 0, 0]], [[{ min: 20.6, brakeM: 31, offM: 17 }], [{ min: 17.2, brakeM: 32, offM }]]), unsteady }; return [tryAt(a, corner(a), 1, 0), lossesOf(a, 1).lose[0]?.reason, partSays(a, 1, you).split('. ')[1]] }
  eq('what was done before what came of it', [long(5), long(12)], [['Be done with the brakes ~12 m sooner: ~17 m before the apex.', 'on the brakes ~12 m longer', 'Owl is done with the brakes ~12 m sooner and is 12 km/h quicker at the slowest point.'], ['Carry 12 km/h more at the slowest point: 74 km/h.', '12 km/h slower at the slowest point', 'Owl is 12 km/h quicker at the slowest point.']])
  // Two brake points far apart, of which no difference is told as the later kart had slowed: not one place, and nothing is "longer".
  const lifted = typed([none, [0, 345, 0, 0, 0, 0, 0]], [[{ min: 20.6, brakeM: 40, offM: 22 }], [{ min: 17.2, brakeM: 17, offM: 7 }]]); lifted.laps[1] = { ...lifted.laps[1]!, lap: { ...lifted.laps[1]!.lap, speed: lifted.laps[1]!.lap.speed.map((v) => v - 4) } }
  eq('...not of two that begin apart', tryAt(lifted, corner(lifted), 1, 0), 'Carry 12 km/h more at the slowest point: 74 km/h.')
  eq('...not by the poorest clock', long(5, [3, 0]).some((t) => /done with the brakes|longer/i.test(t ?? '')), false)
  // SRV-55: 57.4 and 60.6 are shown as 57 and 61: four apart, wherever it is said.
  eq('one figure for one difference', [tip(180, { min: 60.6 / 3.6, exit: 70 / 3.6 }, { min: 57.4 / 3.6, exit: 70 / 3.6 }), slower(57.4 / 3.6, 60.6 / 3.6), readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.tsx') && /kmh\(Math\.abs\(/.test(readFileSync(new URL(f, import.meta.url), 'utf8')))], ['Carry 4 km/h more at the slowest point: 61 km/h.', 4, []])
  eq('nothing to try: earlier alone, too near, no loss, ahead', [tip(180, { brakeM: 29 }, {}), tip(180, { brakeM: 21 }, {}), tip(60, {}, { brakeM: 29 }), tip(-180, {}, { brakeM: 29 })], ['', '', '', ''])
  eq('nor where GPS is out, by a poor clock, or on laps that do not lie on one another', [tryAt(gone, corner(gone), 1, 0), tryAt({ ...lost, parts: lost.parts.map((p) => ({ ...p, level: [0, 500] })) }, corner(lost), 1, 0), tryAt({ ...lost, laps: [lost.laps[0]!, { ...lost.laps[1]!, real: false }] }, corner(lost), 1, 0)], ['', '', ''])
  // SRV-95: where there is nothing to try it says why, or a phone's page would jump as one goes from corner to corner.
  eq('why there is nothing to try', [noneAt(lost, corner(lost), 0, 1), noneAt({ ...lost, parts: lost.parts.map((p) => ({ ...p, level: [0, 500] })) }, corner(lost), 1, 0), noneAt(gone, corner(gone), 1, 0)].map((x) => x.replace(/0\.\d\d/, 'x')), ['You are x s quicker here.', 'Level here, as far as GPS can tell.', 'GPS says nothing certain here.'])
  { const slow = (exit: number, next: number) => { const a = typed([none, [0, 20, next, 0, 0, 0, 0]], [[{ exit: 16 }], [{ exit }]]); return noneAt(a, corner(a), 1, 0) }   // SRV-104.32: level in the corner, and the way after it lost
    eq('...and what is lost right after it', [slow(13, 200), slow(16, 200), slow(13, 20)], ['Carry 11 km/h more at the exit: 58 km/h. Level in C1 itself, but you lose 0.20 s right after it.', 'Level in C1 itself, as far as GPS can tell, but you lose 0.20 s right after it.', 'Level here, as far as GPS can tell.']) }
  { // SRV-104.34: what is lost through several corners, each level by itself, and what is alike in them; not where one of them goes the other way.
    const by = (exit: number[]) => typed([none, [0, 90, 10, 90, 10, 90, 0]], [[{ exit: 18.8 }, { exit: 18.8 }, { exit: 18.8 }], exit.map((x) => ({ exit: x }))]), a = by([18, 18.1, 18]), b = by([18, 18.1, 19.2])
    eq('what they do otherwise all through it', [howAt(a, [0, 1], 1, 0), howAt(b, [0, 1], 1, 0), howAt(a, [0, 0.2], 1, 0)], [{ by: 'about 3 km/h', where: 'out of the three corners', most: '', brakes: 'You brake at the same places.' }, null, null])
    eq('...by a clock that is off a mean asks for as much as one corner', howAt({ ...a, unsteady: [0, 2] }, [0, 1], 1, 0), null)
    eq('lost all along', [alongAt(typed([none, [90, 90, 90, 90, 90, 90, 90]]), 1, 0)?.length ?? 0, alongAt(typed([none, [0, 0, 10, 20, 0, 90, 60]]), 1, 0)], [3, null])
    const won = typed([[0, 180, 0, 0, 0, 0, 0], none])
    eq('who is ahead is told where the other is quicker: nowhere', aheadAt(won, 1, 0, 'Owl')?.head, 'Owl is quicker nowhere')
  }
  eq('nor of all of them, and a third of the lap is no corner', [noneIn(lost, 1, 0), noneIn({ ...lost, laps: [lost.laps[0]!, { ...lost.laps[1]!, real: false }] }, 1, 0), heldCorner(lost, { name: 'C1', from: 1, to: 1 }), heldCorner(lost, { name: 'The middle third', from: 0, to: 1 })], ['No corner stands out, as far as GPS can tell.', 'GPS says nothing certain of these two.', 1, null])
  eq('what is done otherwise', [didAt(lost, corner(lost), 0, 1), didAt(lost, corner(lost, 1), 0, 1), didAt(lost, corner(lost), 1, 0)], ['You now brake ~9 m later and carry 11 km/h more at the slowest point.', '', 'You now brake ~9 m earlier and carry 11 km/h less at the slowest point.'])
  // SRV-63: by a poor clock the speeds and the brake points are known less well too: 4 km/h and 8 m are told of two good laps, and of no other; 11 km/h and 15 m of all.
  const by = (unsteady: number[], theirs: Partial<Through>, mine: Partial<Through>) => { const a = { ...typed([none, [0, 600, 0, 0, 0, 0, 0]], [[theirs], [mine]]), unsteady }; return [tryAt(a, corner(a), 1, 0), didAt(a, corner(a), 0, 1), lossesOf(a, 1).lose[0]!.reason].map(Boolean) }
  eq('a speed and a brake point are told by how well they are known', ([[{ min: 12.2 }, { min: 11.1 }], [{ min: 12.2 }, { min: 9.1 }], [{}, { brakeM: 28 }], [{}, { brakeM: 35 }]] as const).map(([theirs, mine]) => [[0, 0], [0, 1], [3, 0]].map((u) => by(u, theirs, mine).filter(Boolean).length)), [[3, 0, 0], [3, 3, 3], [3, 0, 0], [3, 3, 3]])
  { // SRV-63: level before the line, and yet most of a second: neither spread over the lap nor left out.
    const a = typed([none, [-150, 210, 0, 60, 0, 0, 420]]), b = typed([none, [-150, 90, 0, 60, 0, 0, 720]])
    for (const x of [a, b]) x.parts = x.parts.map((p, k) => ({ ...p, level: p.corner ? [200, 200] : k === 6 ? [900, 900] : [400, 400] }))
    eq('at the line', [lineOf(a, 1), lineOf(typed([none, [0, 210, 0, 60, 0, 0, 60]]), 1)], [{ ms: 420, name: 'between C3 and the line' }, null])
  }
  { // SRV-63: the one that brakes 14 m later has slowed 30 m before that: it is not told as braking later, but by the speed it came in with.
    const a = typed([none, [0, 380, 0, 0, 0, 0, 0]], [[{ brakeM: 39, entry: 18 }], [{ brakeM: 25, entry: 16 }]]), c = corner(a), i = Math.round((c.apex - 39 / a.laps[0]!.lap.lengthM) * (a.laps[1]!.lap.speed.length - 1)), v = [...a.laps[1]!.lap.speed]
    const was = partSays(a, 1, you).includes('brakes ~14 m earlier')
    for (let k = i - 1; k <= i + 1; k++) v[k] = v[k]! - 3
    a.laps[1] = { ...a.laps[1]!, lap: { ...a.laps[1]!.lap, speed: v } }
    eq('a later braking after a lift is none', [was, tryAt(a, c, 1, 0), lossesOf(a, 1).lose[0]!.reason, partSays(a, 1, you).includes('brake')], [true, 'Come in with 7 km/h more: 65 km/h.', '7 km/h slower on the way in', false])
  }
  // What a second reader found (SRV-104.30): the film, the words and what to try name one place, seen from either lap.
  {
    const t = (v: number[]) => typed([v.map(() => 0), v]), turn = (v: number[]) => typed([v.map(() => 0), v.map((x) => -x)]), names = (v: number[]) => [first(t(v), 1)?.name, whereAt(t(v), 1, 0, 'Owl')?.head, beginAt(t(v), 1, 0)?.why, first(turn(v), 1)?.name, whereAt(turn(v), 0, 1, 'Owl')?.head, beginAt(turn(v), 0, 1)?.why]
    eq('a corner that loses on its way out what it won', beginAt(t([0, 300, 0, 0, 0, 400, -150]), 1, 0)?.c.n, 1)
    eq('a way that costs more than any corner', beginAt(t([0, 0, 0, 0, 300, 0, 0, 150, 0].slice(0, 7).map((x, k) => (k === 5 ? 150 : x))), 1, 0)?.why, 'You lose more in way 2. Of single corners this one costs most: 0.15 s.')
    const [f, w, b, f2, w2, b2] = names([0, 110, 0, 60, 0, 65, 65])
    eq('the same place from either side', [f2, w2, b2], [f, w, b])
    const lap = (key: string, local: boolean, day: number) => ({ key, local, post: { mine: true, caption: 'Lap 3', createdAt: Date.UTC(2026, 11, day, 12), lapTimeS: 40, author: { id: 'me', name: 'Me' } } }) as unknown as Parameters<typeof nameIn>[1], [rec, p1, p2] = [lap('a', true, 20), lap('b', false, 14), lap('c', false, 9)]
    { // SRV-100.27, SRV-104.40: a lap of a recording that a friend drove has the friend's name.
      const mine = rec!, by = (n: number, name: string, k: string): Slot => ({ ...mine, key: k, post: { ...mine.post, id: k, author: { ...mine.post.author, id: `~${name}`, name }, mine: false, caption: `Lap ${n}` } }), ben = by(3, 'Ben', 'rec:a.3'), more = by(8, 'Ben', 'rec:b.8'), kim = by(3, 'Kim', 'rec:c.3')
      eq('laps of recordings, by who drove them', [nameIn([mine, ben], ben), nameIn([mine, ben], mine), nameIn([mine, ben, more], ben), nameIn([mine, ben, more], more), nameIn([ben, kim], ben), nameIn([ben, kim], kim)], ['Ben', 'You', 'Ben (Lap 3)', 'Ben (Lap 8)', 'Ben', 'Kim'])
    }
    { // SRV-104.47: two of one's own out of two recordings are told apart by when they were; out of one by their numbers.
      const at = (key: string, n: number, h: number, d = 20): Slot => ({ ...rec!, key, post: { ...rec!.post, caption: `Lap ${n}`, createdAt: new Date(2026, 11, d, h, 20).getTime() } }), [a, b, c, d] = [at('rec:x-1.6', 6, 14), at('open-4', 4, 16), at('open-8', 8, 16), at('rec:y.6', 6, 14, 18)], three = [a, b, d].map((x, _, all) => ranIn(all, x))
      eq('one’s own laps of two runs', [ranIn([a, b], a), ranIn([a, b], b), ranIn([b, c], b), ranIn([a, d], d) === day(d.post.createdAt), new Set(three).size, nameIn([a, b], a)], ['14:20', '16:20', '', true, 3, 'Lap 6'])
    }
    eq("one's own posted lap beside one of one's recording", [nameIn([rec!, p1!], rec!, p1!), nameIn([rec!, p1!], p1!, rec!), nameIn([rec!, p1!, p2!], p1!).startsWith('Your posted lap ('), nameIn([p1!, p2!], p1!, p2!)], ['Lap 3', 'Your posted lap', true, 'Your other lap'])
    eq('usual, and nothing there', beginAt(t([0, 0, 0, 300, 0, 0, 0]), 1, 0, { name: 'C1', from: 1, to: 1, ms: 200, level: 100, rank: 1, tied: false })?.why, 'You usually lose most in C1; on this lap here, 0.30 s.')
  }
  eq('where to begin', [startAt(lost, 1, 0)?.c.n, startAt(lost, 1, 0, (c) => c.n === 3)?.c.n, startAt(lost, 1, 0, (c) => c.n === 2)?.c.n, startAt(lost, 0, 1)], [1, 3, 1, null])
}

const map = dominance(typed([[0, 100, 0, 0, 0, 0, 0], [0, 0, 69, 0, 0, 0, 0], [0, 200, 200, 200, 200, -100, 200]]))
eq('who is quickest', map.map((s: Stretch) => s.winner), [null, 1, null, null, null, 2, null])
eq('...in words', tallySays(map, ['Owl', 'You', 'Newt'], 1), 'You are quicker in 1 of 7 parts, level in 5.')
const tight = typed([none, [40, 60, 0, 0, 0, 0, 0]])
tight.parts[0]!.to = tight.parts[1]!.from = 0.02
eq('a short way goes with its corner', dominance(tight).slice(0, 2).map((s) => [s.name, s.parts, s.winner, s.marginMs]), [['C1', [0, 1], 0, 100], ['way 1', [2], null, 0]])
{
  const r = typed([none, [0, 500, 0, 0, 0, 0, 0]]), ramp = gainRamp(r.laps[0]!, r.laps[1]!)
  if (Math.abs(ramp[15]! - 0.005) > 1e-9 || ramp[40] !== 0) fail(`the ramp ${ramp.slice(8, 24)}`)
}
{
  const r = typed([[0, 300, 0, 0, 0, 0, 0], none, [0, 0, 0, 0, 0, 0, 340]]), at = (t: number, from = 0) => raceAt(r.laps, t, from).map((k) => [k.slot, k.place, +k.gapS.toFixed(3)])
  eq('the start', at(0), [[0, 1, 0], [1, 1, 0], [2, 1, 0]])
  eq('after the first corner', at(12), [[1, 1, 0], [2, 1, 0], [0, 3, 0.3]])
  eq('at the flag', at(99), [[1, 1, 0], [0, 2, 0.3], [2, 2, 0.34]])
  eq('from after that corner', at(5, 0.5), [[0, 1, 0], [1, 1, 0], [2, 1, 0]])
  if (Math.abs(raceLength(r.laps) - 35.34) > 1e-9) fail(`the race lasts ${raceLength(r.laps)}`)
  eq('where it was decided', decidedIn(r), { part: 1, winner: 1, second: 0, gainMs: 300 })
  { const l = lossesOf(typed([none, [69, 99, 70, 100, 0, -99, -70]]), 1), names = (r: { name: string }[]) => r.map((x) => x.name); eq('one limit for a way, one for a corner', { lose: names(l.lose), level: names(l.level), gain: names(l.gain), blind: names(l.blind) }, { lose: ['C2', 'way 1'], level: ['way 0', 'C1', 'way 2', 'C3'], gain: ['way 3'], blind: [] }) }
  // The worse of the two laps decides; a third lap on the table changes nothing between them.
  { const l = typed([none, [0, 120, 0, 120, 0, 0, 0], none]); l.parts[1]!.level = [100, 150, 100]; l.parts[3]!.level = [100, 100, 200]; eq('a slow corner, an old camera', [lossesOf(l, 1).lose.map((x) => x.name), lossesOf(l, 0, 1).gain.map((x) => x.name), levelOf(12, 0), levelOf(12, 1), levelOf(undefined, 1)], [['C2'], ['C2'], 150, 200, 120]) }
  eq('nowhere', decidedIn(typed([none, [0, 50, 0, 0, 0, 0, 0]])), null)
}
// ...and every pair of the sample says something, with no figure missing.
for (const t of w.tracks) {
  const laps = w.posts.filter((p) => p.track.id === t.id).slice(0, 4).map((p) => lapOf(p.id)), r = compareMany({ laps, ref: 0, outline: t.outline })
  for (const focus of [1, 2, 3]) {
    const said = [clock(r, { names: ['Owl', 'You', 'Newt', 'Moth'], focus }), ...(mostSays(r, { names: ['Owl', 'You', 'Newt', 'Moth'], focus }) ?? []), ...r.parts.map((_, k) => partSays(r, k, { names: ['Owl', 'You', 'Newt', 'Moth'], focus }))]
    if (said.length < r.parts.length + 1 || said.some((l) => /NaN|undefined|Infinity|—/.test(l))) fail(`${t.id}: ${said.join(' ')}`)
  }
  if (process.argv.includes('--say')) console.log(mostSays(r, { names: ['Owl', 'You', 'Newt', 'Moth'], focus: 1 })?.join(' '), '|', partSays(r, 3, { names: ['Owl', 'You'], focus: 1 }))
}

// Two pictures lined up (WEB-255): two points put on both give back how the second lies, either way round, and too little says nothing.
{
  const near = (p: Pt, q: Pt, by: number) => Math.hypot(p[0] - q[0], p[1] - q[1]) < by
  let fitted = 0
  for (const ar of [16 / 9, 4 / 3]) for (const l of [PLAIN, { dx: 0.08, dy: -0.05, scale: 1.2, rot: 3 }, { dx: -0.2, dy: 0.11, scale: 0.7, rot: -12 }]) {
    const b: [Pt, Pt] = [[0.31, 0.72], [0.66, 0.4]], a = b.map((p) => laid(l, p, ar)) as [Pt, Pt], got = fitTwo(a, b, ar), back = turnedRound(l, ar)
    if (!got || Math.abs(got.dx - l.dx) + Math.abs(got.dy - l.dy) + Math.abs(got.scale - l.scale) > 5e-5 || Math.abs(got.rot - l.rot) > 2e-3) fail(`lined up as ${JSON.stringify(got)}, not ${JSON.stringify(l)}`)
    for (const p of [[0.1, 0.9], [0.5, 0.5], [0.8, 0.2]] as Pt[]) if (!near(laid(back, laid(l, p, ar), ar), p, 1e-4)) fail('swapped, the two pictures lie apart')
    fitted++
  }
  if (fitTwo([[0.5, 0.5], [0.51, 0.5]], [[0.2, 0.2], [0.8, 0.8]], 16 / 9) || fitTwo([[0.2, 0.2], [0.8, 0.8]], [[0.8, 0.8], [0.2, 0.2]], 16 / 9) || fitted !== 6) fail('two points that say nothing line the pictures up')
}

// A clip of two laps (WEB-238): what its frames say is what the comparison says. The gap is read off the painted frame.
{
  /** Every glyph a frame writes, in order: the figures are drawn a digit at a time. */
  const painted = (d: Duo, f: number, card: number, hold: DuoHold | null = null): string => {
    let said = ''
    const c = new Proxy({}, { get: (_, k) => (k === 'measureText' ? (s: string) => ({ width: 10 * s.length }) : k === 'fillText' ? (s: string) => { said += s } : () => {}), set: () => true }) as unknown as CanvasRenderingContext2D
    paintDuo(c, d, null!, null!, [null, null], f, card, hold)
    return said
  }
  let clips = 0
  for (const t of w.tracks) {
    const [a, b, c] = w.posts.filter((p) => p.track.id === t.id).map((p) => lapOf(p.id)) as [LapTelemetry, LapTelemetry, LapTelemetry], r = compareMany({ laps: [a, b, c], ref: 0, outline: t.outline })
    for (const focus of [1, 2]) {
      const top = mostIn(r, focus)!, ways = r.corners.map((k) => Math.abs(lossAt(r, k.part, focus))), [x, y] = [r.laps[0]!, r.laps[focus]!], studio = deltaTo(y.lap, x.lap)
      if (Math.abs(lossAt(r, top, focus)) !== Math.max(...ways)) fail(`${t.id}: C${r.parts[top]!.corner} is not where most changes hands`)
      for (const [from, to] of [[0, 1], [r.parts[top]!.from, r.parts[top]!.to], [0.31, 0.62]] as const) for (const slow of [null, [r.parts[top]!.from, r.parts[top]!.to]] as const) {
        const lap = (l: typeof x, name: string) => ({ name, at: l.lap.t.map((s) => s + 3), t: l.lap.t, speed: l.lap.speed, ink: '#fff' })
        const d: Duo = { w: 1080, h: 1920, laps: [lap(x, 'Owl'), lap(y, 'Newt')], panes: [], maps: [], speeds: [{ x: 0, y: 0, px: 80, side: 'left' }, { x: 0, y: 0, px: 80, side: 'right' }], gap: { x: 0, y: 0, px: 72 }, last: { x: 0, y: 0, px: 150, where: 'here' }, from, to, slow, level: 0.07, gain: 'g', loss: 'r' }
        const { at, live } = duoFrames(d, 30), last = at[at.length - 1]!, s = (f: number) => atFraction(x.lap.t, f)
        if (last !== to || at[live - 1] !== to || at[0] !== from || cardAt(at.length - 1, live, 30) !== 1 || cardAt(live - 2, live, 30) !== 0) fail(`${t.id}: the clip of ${from}–${to} ends at ${last}`)
        if (at.some((f, i) => i > 0 && f < at[i - 1]!)) fail(`${t.id}: a clip goes back`)
        const inside = slow ? Math.max(0, s(Math.min(to, slow[1])) - s(Math.max(from, slow[0]))) : 0, long = s(to) - s(from) + inside
        if (Math.abs((live - 1) / 30 - long) > 0.07) fail(`${t.id}: ${long.toFixed(2)} s of lap are ${((live - 1) / 30).toFixed(2)} s of clip`)
        if (duoSeconds(d) !== at.length / 30) fail('the length told is another')
        for (const k of [0, live >> 1, live - 1, at.length - 1]) {
          const f = at[k]!, card = cardAt(k, live, 30), want = atFraction(studio, f), text = Math.round(want * 1000) ? gap(want) : '0.000', said = painted(d, f, card)
          if (gapTold(x.lap.t, y.lap.t, f, 1).text !== text || said.split(`${text.slice(+/^[+−]/.test(text))} s`).length !== (card ? 3 : 2) || /[+−]\d/.test(said)) fail(`${t.id}: frame ${k} says ${said}, the studio ${text}`)
          // Both pictures are of one place: each film at its own lap's time there.
          if (Math.abs(filmAt(d.laps[1], f)! - atFraction(y.lap.t, f) - 3) > 1e-9) fail(`${t.id}: the second film is elsewhere`)
        }
        // Held (WEB-271): just as long as was asked, at the place itself, with what was measured there; the rest as it was, but for one frame.
        const mid = (from + to) / 2, stop = (place: number, long: number): DuoHold => ({ at: place, s: long, name: 'C9 · Apex', says: ['Slowest: 61', 'Slowest: 64'], drawn: [[], []] }), holds = [stop(to, 1), stop(mid, 2), stop(to === 1 ? -0.1 : to + 0.01, 3)], h = duoFrames({ ...d, holds }, 30)
        if (h.at.length !== at.length + 90 || h.held.filter((x) => x === holds[1]).length !== 60 || h.held.some((x, k) => x && h.at[k] !== x.at) || h.at.some((f, i) => i > 0 && f < h.at[i - 1]!)) fail(`${t.id}: the clip does not hold where it should`)
        if (h.at.filter((_, k) => !h.held[k]).some((f, k) => f !== at[k])) fail(`${t.id}: a hold moves what is round it`)
        const words = painted(d, mid, 0, holds[1])
        if (![...holds[1]!.says, 'C9 · Apex'].every((x) => words.includes(x)) || painted(d, mid, 0).includes('Apex')) fail(`${t.id}: held it says ${words}`)
        // A corner's clip ends on the corner's own gap, not on the lap's so far (WEB-271).
        const own = painted({ ...d, last: { ...d.last, where: 'in C9', told: { d: 0.01, is: 'level', text: '+0.010', first: null } } }, to, 1)
        if (!own.includes('Level in C9') || !own.includes('0.010 s')) fail(`${t.id}: a corner's clip ends on ${own}`)
        if (to === 1 && Math.abs(atFraction(studio, 1) - gapOf(r, focus) / 1000) > 0.0011) fail(`${t.id}: the whole lap's gap is another`)
        if (stretchSays(r, [from, to], null, { names: ['Owl', 'Newt', 'Newt'], focus }).some((l) => /NaN|undefined|You/.test(l))) fail('a clip says nonsense')
        clips++
      }
    }
  }
  if (clips < 12) fail(`${clips} clips looked at`)
  for (const [rates, smooth, want] of [[[59.94, 59.94], true, 59.94], [[59.94, 59.94], false, 29.97], [[59.94, 29.97], true, 29.97], [[50, 60], true, 60], [[119.88, 119.88], true, 59.94], [[], true, 30], [[25], true, 25]] as const) if (Math.abs(duoFps(rates, smooth) - want) > 1e-9) fail(`films of ${rates} make a clip of ${duoFps(rates, smooth)} a second`)
}

// The drawn drive (WEB-290): it shows what the clocks say, the camera goes nearer in a corner and loses nobody, and what is drawn on it lies on the same metres everywhere.
for (const t of w.tracks) {
  const laps = w.posts.filter((p) => p.track.id === t.id).slice(0, 2).map((p) => lapOf(p.id)), r = compareMany({ laps, ref: 0, outline: t.outline }), ink = { slots: ['#ff7a1a', '#35c8ff'], gain: '#0f0', loss: '#f00', fg3: '#888', speed: ['#000', '#fff'] }
  const d = driveOf({ laps: r.laps.map((l) => l.lap), ink, parts: r.parts, corners: r.corners }), look = (more: Partial<DriveLook> = {}): DriveLook => ({ follow: 1, u: 1, head: 0.2, foot: 0.14, ...more }), boxes = [{ x: 0, y: 0, w: 948, h: 450 }, { x: 0, y: 0, w: 390, h: 312 }, { x: 40, y: 200, w: 1080, h: 1450 }]
  const [ta, tb] = [r.laps[0]!.lap.t, r.laps[1]!.lap.t]
  for (let k = 0; k <= 200; k++) {
    const f = k / 200, at = whereIs(d, 1, f), s = Math.min(atFraction(ta, f), tb[tb.length - 1]!)
    if (Math.abs(atFraction(tb, at) - s) > 1e-6) fail(`${t.id}: at ${f} the second kart is elsewhere than its clock says`)
    const places = boxes.map((b) => { const v = seenAt(b, d, f, look({ held: true })), i = frameIn(b), [x, y] = toBox(b, v, atFraction(d.laps[0]!.x, f), atFraction(d.laps[0]!.y, f)); return [(x - i.x) / i.w, (y - i.y) / i.h] as const })
    if (places.some(([x, y]) => Math.hypot(x - places[0]![0], y - places[0]![1]) > 1e-9)) fail(`${t.id}: a drawing at ${f} lies elsewhere on another screen`)
    for (const b of boxes) for (const follow of [0, 0.5, 1]) for (const [i, l] of d.laps.entries()) {
      const g = i ? at : f, [x, y] = toBox(b, seenAt(b, d, f, look({ follow })), atFraction(l.x, g), atFraction(l.y, g))
      if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) fail(`${t.id}: kart ${i + 1} is out of the picture at ${f}, ${b.w} px wide, ${follow}`)
    }
  }
  const m = d.cam.m, own = r.laps[0]!.lap.speed, slow = own.indexOf(Math.min(...own)), fast = own.indexOf(Math.max(...own))
  if (!(m[slow]! < 0.75 * m[fast]!)) fail(`${t.id}: the camera shows ${m[slow]} m in the slowest place and ${m[fast]} in the quickest`)
  if (d.bands.length !== r.parts.length || followIn(ta, 0, 0, 1) !== 0 || followIn(ta, 0.5, 0, 1) !== 1 || followIn(ta, 0.3, 0.3, 0.4) !== 1) fail(`${t.id}: a drive is not what it should be`)
}

// The corner panel's figures and the charts' two axes (WEB-253).
{
  const a = typed([none, none, none], [[{ brakeM: 20 }], [{ brakeM: 31 }], [{ brakeM: null }]])
  eq('brake points apart', brakeSpread(a, a.corners[0]!), { early: 1, late: 0, apart: 11, limit: 3, told: true })
  { const b = typed([none, none], [[{ brakeM: 20 }], [{ brakeM: 22.5 }]]); eq('...one place', brakeSpread(b, b.corners[0]!)?.told, false) }
  { const b = typed([none, none], [[{ brakeM: 20 }], [{ brakeM: null }]]); eq('...one of them unknown', brakeSpread(b, b.corners[0]!), null) }
  eq('speeds at the brake point', [speedsAt(a, a.corners[0]!, 0), speedsAt(a, a.corners[0]!, 2)], [{ onset: 20, apex: 20 }, { onset: null, apex: 20 }])
  // Each at its own brake point (WEB-281): the lap's own, never the other's; a dip at the apex is none, and no picture is of a place off the lap.
  { const c = a.corners[0]!, long = a.laps[0]!.lap.lengthM, own = [0, 1, 2].map((i) => ownBrake(a, c, i))
    eq('own brake points', own.map((o) => o && Math.round((c.apex - o.frames.find((x) => x.off === 0)!.f) * long * 1e6) / 1e6), [20, 31, null])
    eq('...the pictures round one', own[1]!.frames.map((x) => [x.off, Math.round((c.apex - x.f) * long)]), [[-6, 37], [-3, 34], [0, 31], [3, 28], [6, 25]])
    const b = typed([none, none], [[{ brakeM: 2 }], [{ brakeM: c.apex * long - 1 }]])
    eq('...a dip is none; none before the line', [ownBrake(b, b.corners[0]!, 0), ownBrake(b, b.corners[0]!, 1)!.frames.map((x) => x.off)], [null, [0, 3, 6]]) }
  // ...and so it is for every reader of the answer (WEB-315): a lap that rolls to the corner and dips where it is slowest was told to brake "~1 m" before it.
  { const t = w.tracks[0]!, l = lapOf(w.posts.find((x) => x.track.id === t.id)!.id), n = l.t.length - 1, m = l.lengthM / n, on = (x: LapTelemetry) => compareMany({ laps: [l, x], ref: 0, outline: t.outline }).corners
    const c = on(l).find((k) => k.laps[0]!.brakeM! > 15)!, at = Math.round(c.apex * n), v = l.speed[at]!
    const dips = (from: number): LapTelemetry => {
      const speed = l.speed.map((x, i) => { const d = (i - at) * m; return d < -120 || d > 40 ? x : d <= from ? v + 6 : d <= from + 12 ? v + 6 - (d - from) / 2 : v + Math.max(0, d - from - 12) * 0.1 }), t = [0]
      for (let i = 1; i <= n; i++) t.push(t[i - 1]! + (2 * m) / (speed[i]! + speed[i - 1]!))
      return { ...l, speed, t, g: undefined }
    }
    const told = (from: number) => on(dips(from)).find((k) => k.n === c.n)!.laps[1]!.brakeM
    const far = told(-20)
    if (far === null || Math.abs(far - 20) > 4) fail(`braking 20 m before the apex is told as ${far}`)
    for (const d of [0, 1, 2]) { const is = told(-d); if (is !== null) fail(`a dip that begins ${d} m before the apex is told as braking ${is.toFixed(1)} m before it`) } }
  const p = w.posts.filter((x) => x.track.id === w.tracks[0]!.id).slice(0, 2).map((x) => lapOf(x.id)), r = compareMany({ laps: p, ref: 0, outline: w.tracks[0]!.outline })
  for (const along of ['m', 's'] as const) for (const window of [[0, 1], [0.31, 0.44]] as const) {
    const l = { x0: 40, x1: 988, top: 0, bottom: 0, rows: [], window, ...(along === 's' ? { clock: r.laps[0]!.lap.t } : {}) }
    let was = -Infinity
    for (let k = 0; k <= 50; k++) { const f = window[0] + (k / 50) * (window[1] - window[0]), x = xOf(l, f); if (!(x > was) || Math.abs(fracAt(l, x) - f) > 1e-9) fail(`the axis by ${along}: ${f} is ${x} px, and that ${fracAt(l, x)}`); was = x }
    if (Math.abs(xOf(l, window[0]) - l.x0) > 1e-9 || Math.abs(xOf(l, window[1]) - l.x1) > 1e-9) fail(`the axis by ${along} does not fill the plot`)
  }
}

// Two lap times (WEB-275): what a lap asks for is one figure whichever of its columns is asked, and both sides of a pair read the same.
{
  /** The clock of a poor receiver: it comes and goes every two seconds by `ms`. */
  const poor = (l: LapTrace, ms: number): LapTrace => { const T = l.t[l.t.length - 1]!; return { ...l, t: l.t.map((t) => t + (ms / 1000) * Math.sin(Math.PI * t) * Math.min(1, t, T - t)) } }
  const p = w.posts[0]!, few = (l: LapTelemetry): LapTrace => ({ ...l, t: l.t.filter((_, i) => i % 4 === 0), speed: l.speed.filter((_, i) => i % 4 === 0), x: [], y: [] })
  eq('a clock asks for more the poorer it is', [0, 20, 35, 60].map((ms) => asksOf(poor(p.trace, ms))), [0.07, 0.17, 0.25, 0.5])
  for (const q of w.posts.slice(0, 40)) for (const ms of [0, 20, 35, 60]) { const l = poor(lapOf(q.id), ms) as LapTelemetry; if (asksOf(l) !== asksOf(few(l))) fail(`${q.id}, ${ms} ms: its telemetry asks for ${asksOf(l)} s, its trace for ${asksOf(few(l))}`) }
  const off = w.posts.filter((q) => lapLevel(q) !== LEVEL_S).length
  if (off) fail(`${off} sample laps ask for more than 0.07 s`)
  const worse = { trace: poor(p.trace, 35) }
  eq('the worse lap decides, either way round', [lapLevel(p, worse), lapLevel(worse, p), lapLevel(p), lapLevel(p, { levelS: 0.5 }), lapLevel()], [0.25, 0.25, 0.07, 0.5, 0.07])
  eq('a limit is whole milliseconds', [0.069, 0.07, -0.0699999, 0.0700001].map((s) => isLevel(s)), [true, false, false, false])
  // Records stay with the quickest time; only how it is told changes.
  const at = (lapTimeS: number, createdAt: number, who: number, levelS?: number): LapPost => ({ ...w.posts[0]!, id: `x${createdAt}`, author: w.users[who]!, lapTimeS, createdAt, vehicleClass: 'Junior', visibility: 'public', source: undefined, demo: undefined, ...(levelS ? { levelS } : {}) })
  const step = (a: LapPost, b: LapPost) => { const h = honoursOf([a, b]).honours.get(b.id)!; return [h.kind, h.byS, h.levelS ?? null, isLevel(h.byS!, h.levelS)] }
  eq('a record by 0.1 s', [step(at(50, 1, 0), at(49.9, 2, 1)), step(at(50, 1, 0, 0.17), at(49.9, 2, 1)), step(at(50, 1, 0), at(49.7, 2, 1, 0.25))], [['record', 0.1, null, false], ['record', 0.1, 0.17, true], ['record', 0.3, 0.25, false]])
  // A duel: the same words from either side, a draw once it is over, and the times as they were measured.
  const side = (score: number, i: number) => ({ user: w.users[i]!, startBestS: null, lap: null, score }), duel = (x: number, y: number, more: Partial<Duel>): Duel => ({ id: 'd', track: p.track, vehicleClass: 'Junior', format: 'best', from: side(x, 0), to: side(y, 1), askedAt: 0, startsAt: 0, endsAt: 1, state: 'running', ...more })
  const says = (d: Duel) => headline(d).replace(w.users[0]!.name, 'A').replace(w.users[1]!.name, 'B')
  eq('a duel told', [duel(50, 50.1, { levelS: 0.07 }), duel(50, 50.1, { levelS: 0.17 }), duel(50, 50.1, { levelS: 0.17, state: 'finished', winner: 'level' }), duel(50, 50, { state: 'finished', winner: 'level' }), duel(50, 50.03, { state: 'finished', winner: 'from' }), duel(4, 2, { format: 'corners' })].map(says),
    ['A leads by 0.100 s', 'By the clock A leads by 0.100 s, too close to be sure', 'A draw: 0.100 s apart', 'A draw', 'A won by 0.030 s', 'A leads by 2 corners'])
  // SRV-64: a lap that was there and is deleted or no longer public is not told as one that has not come "yet".
  { const d = duel(50, 51, {}), one = says({ ...d, from: { ...d.from, lap: p }, to: { ...d.to, lap: null, score: null } }), none = says({ ...d, from: { ...d.from, lap: null, score: null }, to: { ...d.to, lap: null, score: null } }); if (/yet/.test(one + none) || !/^B has no lap/.test(one)) fail(`a duel without a lap says: ${one}; ${none}`) }
  for (const me of ['from', 'to'] as const) eq('a draw for either side', headline(duel(50, 50.1, { me, state: 'finished', winner: 'level' })), 'A draw: 0.100 s apart')
  eq('two gains', [gainLevel([p, p], [p, p], 0, 0), gainLevel([p, worse], [p, p], 0, 0)].map((s) => s.toFixed(3)), ['0.099', '0.260'])
  // The words and the race at the line go by it.
  const two = typed([[0, 0, 0, 0, 0, 0, 0], [100, 0, 0, 0, 0, 0, 0]]), rough = { ...two, asks: [0.07, 0.17] }
  eq('a lap said', [two, rough].map((a) => clock(a, { names: ['Owl', 'You'], focus: 1 })), ['Owl was 0.100\u00a0s quicker than you.', 'By the clock Owl was 0.100\u00a0s quicker than you, too close for GPS to be sure.'])
  eq('places at the line', [two, rough].map((a) => raceAt(a.laps, 99, 0, a.asks).map((r) => r.place)), [[1, 2], [1, 1]])
}

{ // WEB-283: what laps were driven with; what differs is said, never a time.
  const { alike, apart, mostAlike, said } = await import('../social/setup'), a = { kartType: 'Two-stroke', tyres: { n: 40, of: 'laps' }, weightKg: 184 } as const, b = { kartType: 'Four-stroke', tyres: { n: 2, of: 'laps' }, weightKg: 162 } as const
  eq('a setup said', [said(a), said({ tyres: { n: 0, of: 'sessions' } }), said({ tyres: { n: 1, of: 'sessions' }, weightKg: 162.5 }), said(undefined)], [['Two-stroke', 'tyres 40 laps', '184 kg'], ['new tyres'], ['tyres 1 session', '162.5 kg'], []])
  eq('what differs', [apart(a, b), apart(b, a), apart(a, a), apart(a, undefined), apart(a, { tyres: { n: 2, of: 'sessions' } }), apart({ weightKg: 160.3 }, { weightKg: 160.1 })], [['Two-stroke v four-stroke', 'tyres 38 laps older', '22 kg heavier'], ['Four-stroke v two-stroke', 'tyres 38 laps newer', '22 kg lighter'], [], [], [], ['0.2 kg heavier']])
  const of = (setup: object | undefined, more: object = {}) => ({ id: 'x', vehicleClass: 'Senior', conditions: 'Dry', lapTimeS: 50, setup, ...more }) as unknown as LapPost
  eq('alike', [alike(of(a), of({ ...a, weightKg: 180 })), alike(of(a), of(b)), alike(of(a), of(a, { conditions: 'Wet' })), alike(of(a), of(undefined)), alike(of(a), of({ weightKg: 195 })), alike(of({ kartType: 'Gearbox' }), of({ weightKg: 180 })), alike(of(a), of({ kartType: a.kartType }))], [['same kart type', '4 kg apart', 'tyres as old'], null, null, null, null, null, null])
  const all = [of(undefined), of({ weightKg: 180 }), of(a, { lapTimeS: 53 }), of(a, { lapTimeS: 51 })]
  eq('the most alike first, and no lap dropped from the list given', [mostAlike(of(a), all).map((x) => [x.post.lapTimeS, x.why.length]), all.length], [[[51, 3], [53, 3], [50, 1]], 4])
  const kits = w.posts.filter((p) => p.setup)
  eq("the sample drivers'", [kits.length > w.posts.length / 2, kits.length < w.posts.length, kits.every((p) => p.setup!.weightKg === undefined || (p.setup!.weightKg >= 100 && p.setup!.weightKg <= 300))], [true, true, true])
}
// WEB-284: several passes of a corner against one lap, counted by the limits of a comparison.
{
  const went = (min: number, ms: number, level = 100) => ({ min, ms, level }), base = went(20, 3000)
  eq('faster by more than 1.8 km/h, and no less', [19.4, 19.51, 20, 20.49, 20.5].map((v) => Math.sign(byMin(went(v, 0), base))), [-1, 0, 0, 0, 1])
  eq('counted', tally([went(20.6, 2900), went(20.4, 2901), went(22, 2700), went(21, 2850, 200)], base), { of: 4, faster: 3, quicker: 2 })
  eq('the spread of them', [spreadOf([went(20, 0), went(20.4, 0)]).level, spreadOf([went(20, 0), went(21, 0)]).level], [true, false])
  // WEB-306: one pass beside the driver's own others.
  const own = went(20, 3000), at = (...ms: number[]) => ms.map((v) => went(20, v))
  eq('a one-off: all the others slower', unusual(own, at(3600, 3580, 3650, 3610, 3590, 3700, 3400)), { byMs: 600, n: 7, of: 7, once: true })
  eq('one other lap did it too', unusual(own, at(3600, 3580, 3650, 3010)), { byMs: 590, n: 3, of: 4, once: false })
  eq('usually quicker', unusual(own, at(2700, 2690, 2750)), { byMs: -300, n: 3, of: 3, once: true })
  eq('nothing of two laps, of half of them, within twice the noise, or by a poorer clock', [unusual(own, at(3600, 3600)), unusual(own, at(3600, 3600, 3010, 3000)), unusual(own, at(3199, 3199, 3199)), unusual(own, [went(20, 3500, 300), went(20, 3500, 300), went(20, 3500, 300)])], [null, null, null, null])
  // WEB-319: a lap 6 % slower from line to line is not told of in a corner; one gone wrong there besides is, by what it took.
  const paced = (pace: number, ...ms: number[]) => at(...ms).map((p) => ({ ...p, pace }))
  eq('a slow lap is no news in a corner', unusual(went(20, 5300), paced(0.943, 5000, 5000, 5010, 4990)), null)
  eq('a slow lap, and slower still here', unusual(went(20, 5900), paced(0.943, 5000, 5000, 5010, 4990)), { byMs: -900, n: 4, of: 4, once: true })
  eq('a pace is the middle of the parts, but for the one asked about', [paceOf([{ ms: [10, 20] }, { ms: [10, 11] }, { ms: [10, 11] }, { ms: [10, 11] }], 0, 1, 1), paceOf([{ ms: [10, 11] }, { ms: [10, 30] }], 0, 1, 1)], [1.1, 1.1])
  eq('of many laps, evenly', [evenly([1, 2, 3], 3), evenly([1, 2, 3, 4, 5, 6, 7, 8, 9], 5)], [[1, 2, 3], [1, 3, 5, 7, 9]])
  eq('and it says of which', [unusualSays('Dan', { byMs: 600, n: 6, of: 7, once: false }, 8), unusualSays('You', { byMs: -300, n: 59, of: 59, once: true }, 119)], ["Dan's pass is unusual: usually 0.60 s slower, on 6 of 7 other laps", 'Your pass is a one-off: usually 0.30 s quicker, on 59 of 59 other laps, taken evenly from 118'])
  // WEB-333: a pass played takes a place, the one played before gives its own up; the reference and the lap whose losses are listed stay.
  const slot = (key: string, pass = false) => ({ key, ...(pass ? { pass } : {}) }) as never as Parameters<typeof seated>[2], sat = (keys: string[], focus: number, x: string, was = '') => { const r = seated(keys.map((k) => slot(k, k === was)), focus, slot(x)); return [r.slots.map((y) => y.key).join(' '), r.focus, r.at] }
  eq('a pass is seated', [sat(['r', 'a'], 1, 'p'), sat(['r', 'a', 'p'], 1, 'q', 'p'), sat(['r', 'a', 'b', 'c'], 3, 'p'), sat(['r', 'a', 'b', 'c'], 1, 'p'), sat(['r', 'a'], 1, 'a'), sat(['r', 'a'], 1, 'r'), sat(['r', 'p'], 1, 'q', 'p')],
    [['r a p', 1, 2], ['r a q', 1, 2], ['r a c p', 2, 3], ['r a b p', 1, 3], ['r a', 1, 1], ['r a', 1, 1], ['r p q', 1, 2]])
  // Asked with other laps, a pass has the figures the table prints.
  const table = compareMany({ laps: [lapOf('s50'), lapOf('s1')], ref: 0, outline: w.tracks.find((t) => t.id === 'quillmere')!.outline }), more = compareMany({ laps: [lapOf('s50'), lapOf('s1'), lapOf('s39'), lapOf('s91')], ref: 0, outline: w.tracks.find((t) => t.id === 'quillmere')!.outline })
  if (!table.corners.length || !sameCorners(more, table, [0, 1])) fail('two more laps moved the corners')
  for (const c of table.corners) {
    const p = passIn(more, 1, c, table.parts[c.part]!, [0, 1])
    if (!p || p.ms !== table.parts[c.part]!.ms[1] || Math.abs(p.min - c.laps[1]!.min) > 1e-9) fail(`C${c.n}: a pass is not what the table says of it`)
    if (passIn(more, 1, c, table.parts[c.part]!, [0, 1], 1)?.pace !== undefined || !(Math.abs((passIn(more, 2, c, table.parts[c.part]!, [0, 1], 1)?.pace ?? 0) - 1) < 0.2)) fail(`C${c.n}: a lap's pace is not said beside the driver's own`)
    if (passIn(more, 2, c, { ...table.parts[c.part]!, ms: table.parts[c.part]!.ms.map((v) => v + 6) }, [0, 1])) fail(`C${c.n}: a corner cut in another place is counted`)
    const blind = { ...more, spans: more.spans.map((x, i) => (i === 2 ? { ...x, holes: [[c.enter, c.exit] as const] } : x)) }
    if (passIn(blind, 2, c, table.parts[c.part]!, [0, 1])) fail(`C${c.n}: a pass with no GPS in it is counted`)
  }
}

// ---- the session card never calls a change what Compare calls level for the same two laps (WEB-334.1), nor the other way round
{
  const off = { track: [0, 0, 0, 0], none: [0, 0, 0, 0] }
  for (const t of w.tracks) {
    const laps = w.posts.filter((p) => p.track.id === t.id).slice(0, 9).map((p) => lapOf(p.id))
    for (let i = 1; i < laps.length; i++) for (let j = 1; j < laps.length; j++) if (i !== j) for (const { key, outline } of [{ key: 'track', outline: t.outline }, { key: 'none', outline: [] }] as { key: 'track' | 'none'; outline: [number, number][] }[]) {
      const card = compareMany({ laps: [laps[0]!, laps[i]!, laps[j]!], ref: 0, outline }), two = compareMany({ laps: [laps[i]!, laps[j]!], ref: 0, outline }), says = lossesOf(two, 1)
      for (const c of card.corners) {
        const x = sinceAt(card, c, key === 'none' ? two : null, card.laps[1]!.warp), told = !!x && Math.abs(x.s) >= x.level
        if (!x || says.blind.some((r) => r.part === x.part)) { off[key][3]!++; continue }
        off[key][0]!++
        if (told) off[key][1]!++
        if (told === says.level.some((r) => r.part === x.part)) off[key][2]!++
      }
    }
  }
  console.log(`compare: the card beside Compare, corners / told as changed / not as Compare says / no figure: on the track's line ${off.track.join(' / ')}, on no line ${off.none.join(' / ')}`)
  for (const v of [off.track, off.none]) if (!v[1] || v[2]) fail(`the card and Compare disagree on ${v[2]} of ${v[0]} corners of the same two laps`)
}
// ---- the session card's words, both ways (WEB-334)
eq('no change, still behind', [change(0.04, true), toGo(0.352, 0.1, 'Mika', true)], ['no change', 'Still 0.35 s to Mika'])
eq('quicker, nearer', [change(-0.21, false), toGo(0.15, 0.1, 'Mika', true)], ['0.21 s quicker', 'Still 0.15 s to Mika'])
eq('slower, behind now', [change(0.21, false), toGo(0.21, 0.1, 'Mika', false)], ['0.21 s slower', '0.21 s to Mika'])
eq('level, and ahead', [toGo(-0.05, 0.1, 'Mika', true), toGo(0.09, 0.1, 'Mika', true), toGo(-0.35, 0.1, 'Mika', true)], ['Level with Mika', 'Level with Mika', '0.35 s ahead of Mika'])
// ---- a review's first words are of what GPS measured, and of that corner (WEB-334)
{
  const pass = (v: number, brakeM = 30) => ({ entry: v + 5, min: v, exit: v + 3, brakeM, offM: null }), row = (a: number, b: number, dMs: number): CornerRow => ({ n: 1, enter: 0.1, apex: 0.15, exit: 0.2, left: true, turnDeg: 90, dMs, levelMs: 100, a: pass(a), b: pass(b), is: { brakeM: 0, entry: a - b, min: a - b, exit: a - b } })
  for (const [r, kind] of [[row(15, 18, 300), 'try'], [row(18, 15, -300), 'keep'], [row(15, 15, 0), 'try'], [row(15, 15, 0), 'keep']] as const) {
    const all = starters(r, kind)
    if (all.some((x) => /throttle|turn in|steer|use all|brake (sooner|earlier)/i.test(x))) fail(`a review begins with what GPS can't tell: ${all.join(' ')}`)
    if (r.dMs === 0 && all.some((x) => /speed|exit|quicker/i.test(x))) fail(`nothing differs, and a review begins with: ${all.join(' ')}`)
  }
  // SRV-63: nor with one that GPS cannot tell by that lap's clock: 4 km/h and 8 m are news of two good laps only, on every page that has the table.
  const on = (unsteady: number[]) => { const w = { ...typed([none, [0, -400, 0, 0, 0, 0, 0]], [[{ min: 11.1, brakeM: 28 }], [{ min: 12.2 }]]), unsteady }, r = comparedOf(w, 1).compared.rows[0]!; return [factsIn(r).length, starters(r, 'try').filter((x) => /slowest|later/.test(x)).length, factsOf(r, 5, 'you').filter((f) => /level|same place/.test(f.text)).length] }
  eq('the pages beside Compare', [on([0, 0]), on([0, 3])], [[3, 2, 2], [1, 0, 4]])
  if (!starters(row(15, 18, 300), 'try').some((x) => /slowest point/.test(x))) fail('11 km/h at the slowest point, and no word on it')
}

// SRV-64: where two laps are level the gap chart is of no colour. What is painted is looked at: what the clip lets through, and in which colour.
{
  const none: unknown = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : none), apply: () => none, construct: () => none as object }), g = globalThis as Record<string, unknown>
  for (const k of ['document', 'matchMedia', 'localStorage', 'getComputedStyle', 'Path2D', 'addEventListener', 'devicePixelRatio']) if (!(k in g)) Object.defineProperty(g, k, { configurable: true, value: none })
  const { WHOLE, drawCharts, layoutChart } = await import('./chartDraw'), l = lapOf(w.posts[0]!.id), T = l.t[l.t.length - 1]!, size = { w: 900, h: 400 }
  const painted = (byS: number) => {
    const seen: { colour: string; y0: number; y1: number }[] = []
    let colour = '', clip = [0, 0]
    const does: Record<string, unknown> = { measureText: () => ({ width: 10 }), rect: (_x: number, y: number, _w: number, h: number) => { clip = [y, y + h] }, createLinearGradient: () => ({ addColorStop: (_: number, c: string) => { colour = c } }), fill: () => { seen.push({ colour, y0: clip[0]!, y1: clip[1]! }) } }
    const ctx = new Proxy({} as Record<string, unknown>, { get: (o, k) => does[k as string] ?? o[k as string] ?? (() => {}), set: (o, k, v) => { o[k as string] = v; return true } }) as unknown as CanvasRenderingContext2D
    const m = { laps: [l, { ...l, t: l.t.map((t) => t + (byS * t) / T) }].map((lap, slot) => ({ lap, slot, name: 'x' })), focus: 1, window: WHOLE, channels: ['delta'] as const, corners: [] }, ink = { gain: 'GAIN', loss: 'LOSS', slots: ['1', '2', '3', '4'] } as unknown as Parameters<typeof drawCharts>[2]
    drawCharts(ctx, size, ink, m)
    const r = layoutChart(size, m).rows[0]!, mid = r.y + r.h / 2
    return seen.filter((c) => /GAIN|LOSS/.test(c.colour) && c.y1 > c.y0).map((c) => Math.min(Math.abs(c.y0 - mid), Math.abs(c.y1 - mid)) / (r.h / 2))
  }
  // Laps of 0.05 s apart: the axis goes to 0.1 s, and level is under 0.07.
  const near = painted(0.05)
  if (!near.length || near.some((x) => x < 0.69)) fail(`two level laps are coloured from ${near} of the chart's height`)
}

// SRV-101: a recording opened after a note was written measures that corner too. Taking it off the focus list took the note along, and three measured ones pushed out a fourth.
{
  const base = {} as NonNullable<Corner['base']>, c = (id: string, x: Partial<Corner> = {}): Corner => ({ id, n: 1, left: true, at: 1, ...x }), note = c('note', { spot: 0.4, words: 'Wait' })
  const ids = (was: Corner[], now: Corner[]) => focused(was, now).map((x) => `${x.id}${x.base ? '+' : ''}`)
  eq('a note outlasts its place in the focus list', focused([{ ...note, base }], []), [note])
  eq('a corner with a figure and no words goes', ids([c('a', { base }), c('b', { base, pair: { vs: 'x', own: 'y', apex: 0, here: 0 } })], []), [])
  eq('three measured ones leave a note its place', ids([note], ['a', 'b', 'c'].map((id) => c(id, { base }))), ['a+', 'b+', 'note'])
  eq('one that is measured now is there once', ids([note], [{ ...note, base }]), ['note+'])
}
if (failed) process.exit(1)
console.log(`compare: ${pairs} pairs of sample laps matched by corner, ${(ms / pairs / 2).toFixed(1)} ms each; parts are the lap to the ms, within ${(1000 * strip).toFixed(1)} ms of the delta; 4 m more in one of ${corners / 2} corners are at most ${worst.toFixed(3)} s elsewhere (by distance ${naive.toFixed(3)} s)`)
process.exit(0)   // store/card.ts keeps a channel to other tabs open
