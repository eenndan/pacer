// The comparison's figures (WEB-205), held without a browser: npm run check:compare. The sample laps stand in for real ones; the
// one with a wide corner is made here, so that what is true of it is known.

import type { LapTelemetry } from '../social/contracts'
import { atFraction, deltaTo } from '../social/maths'
import { SEED, worldInSteps } from '../social/synthetic'
import type { CompareAnswer } from './types'
import { compareMany } from './work'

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

// Four metres more road in one corner: outside it no time is lost or won, and the delta says so.
let worst = 0, naive = 0, corners = 0
for (const t of w.tracks) for (const p of w.posts.filter((p) => p.track.id === t.id).slice(0, 6)) {
  const a = lapOf(p.id), n = a.t.length - 1
  for (const c of compareMany({ laps: [a], ref: 0, outline: t.outline }).corners) for (const outline of [t.outline, []]) {
    const b = wide(a, c.enter, c.exit, 4), r = compareMany({ laps: [a, b], ref: 0, outline }), all = end(b) - end(a)
    // With no outline the corners are those of the lap's own line, whose edges are a few metres from the track's.
    const by = outline.length ? 0 : 15 / a.lengthM
    const wrong = (d: number[]) => Math.max(...d.map((v, i) => (i / n <= c.enter - by ? Math.abs(v) : i / n >= c.exit + by ? Math.abs(v - all) : 0)))
    const m = wrong(deltaTo(r.laps[1]!.lap, a))
    if (m > 0.03) fail(`${p.id}: 4 m more in C${c.n} are ${m.toFixed(3)} s elsewhere`)
    holds(`${p.id} wide in C${c.n}`, [a, b], r)
    worst = Math.max(worst, m)
    naive = Math.max(naive, wrong(deltaTo(b, a)))
    corners++
  }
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
    if (!r.laps[0]!.real) fail(`${what}: the reference is not itself`)
  }
}

if (failed) process.exit(1)
console.log(`compare: ${pairs} pairs of sample laps matched by corner, ${(ms / pairs / 2).toFixed(1)} ms each; parts are the lap to the ms, within ${(1000 * strip).toFixed(1)} ms of the delta; 4 m more in one of ${corners / 2} corners are at most ${worst.toFixed(3)} s elsewhere (by distance ${naive.toFixed(3)} s)`)
