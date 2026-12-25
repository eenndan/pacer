// Files of two friends (WEB-306) for the smoke walk `compare-one-off`: Mia's four laps, all alike; Dan's best, level with hers in C5, and seven more of his,
// six of them 0.6 s slower there than that best.   tsx scripts/contract/habitLaps.ts <dir>
import { writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { join } from 'node:path'
import { compareMany } from '../../src/compare/work'
import type { LapTelemetry, SharedLap } from '../../src/social/contracts'
import { makeTrace, sectorsOf } from '../../src/social/maths'
import { SEED, worldInSteps } from '../../src/social/synthetic'

const none = 'data:text/javascript,export const api = {}, refreshFeed = 0, lineOf = 0'
registerHooks({ resolve: (spec, ctx, next) => (/\.css$|\/(api|kept|ui)$/.test(spec) ? { url: none, shortCircuit: true } : next(spec, ctx)) })
const { checkLap, writeLapFile } = await import('../../src/social/lapFile')

const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value, post = w.posts.find((p) => p.id === 's50')!, track = w.tracks.find((t) => t.id === post.track.id)!, base = full.get('s50')!()
const { corners } = compareMany({ laps: [base], ref: 0, outline: track.outline })
/** The lap with so many seconds more in some corners. */
function slower(more: Record<number, number>): LapTelemetry {
  const n = base.t.length - 1, dt = base.t.slice(1).map((v, i) => v - base.t[i]!), by = dt.map(() => 1)
  for (const [c, s] of Object.entries(more)) {
    const { enter, exit } = corners.find((x) => x.n === Number(c))!, shape = dt.map((_, i) => { const u = ((i + 0.5) / n - enter) / (exit - enter); return u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0 }), all = shape.reduce((a, v, i) => a + v * dt[i]!, 0)
    shape.forEach((v, i) => { by[i]! += (v * s) / all })
  }
  const t = [0]
  dt.forEach((d, i) => t.push(t[i]! + d * by[i]!))
  const last = Math.round(t[n]! * 1000) / 1000
  return { ...base, t: t.map((v) => (v * last) / t[n]!), speed: base.speed.map((v, i) => v / ((by[Math.max(0, i - 1)]! + by[Math.min(n - 1, i)]!) / 2)), g: undefined }
}
const shared = (name: string, sharedAt: number, more: Record<number, number>): SharedLap => {
  const l = slower(more), n = l.t.length - 1, lapTimeS = l.t[n]!, trace = makeTrace({ dist: Float64Array.from(l.t, (_, i) => (l.lengthM * i) / n), t: l.t, speed: l.speed, x: l.x, y: l.y }, lapTimeS)!
  return checkLap({ author: { handle: name.toLowerCase(), name, avatarSeed: name === 'Dan' ? 21 : 34 }, track, lapTimeS, sharedAt, vehicleClass: post.vehicleClass, conditions: post.conditions, caption: '', visibility: 'private', sectorsS: sectorsOf(trace), trace, telemetry: l })
}
const sent = Date.UTC(2026, 11, 31, 12), dir = process.argv[2]!
const dan = (k: number, c5: number) => shared('Dan', sent, { 2: 0.32 + 0.011 * k, 5: c5, 7: 0.02 * k }), mia = (k: number) => shared('Mia', sent, { 1: 0.013 * k, 6: 0.017 * k })
const files = {
  dan1: { lap: dan(0, 0.05), letter: { note: "Where do I lose it?\nI can't find it by myself: I tried another line through the long left all afternoon, and on the clock nothing came of it at all.", drivenOn: '2026-12-19', others: [dan(1, 0.66), dan(2, 0.62), dan(3, 0.7)] } },
  dan2: { lap: dan(4, 0.64), letter: { note: '', drivenOn: '2026-12-18', others: [dan(5, 0.06), dan(6, 0.68), dan(7, 0.65)] } },
  mia: { lap: mia(0), letter: { note: 'Is my C1 any good?', drivenOn: '2026-12-19', others: [mia(1), mia(2), mia(3)] } },
}
for (const [name, x] of Object.entries(files)) writeFileSync(join(dir, `${name}.pacerlap`), new Uint8Array(await (await writeLapFile(x)).arrayBuffer()))
console.log(corners.map((c) => c.n).join(' '))
