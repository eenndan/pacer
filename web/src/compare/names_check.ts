// The corners' names on the comparison's map (SRV-36), as they are drawn on a phone and on a wide window: beside the road, not on it, inside the
// canvas, none over another. npm run check -- names. The canvas is one that notes what is written where.
import { SEED, worldInSteps } from '../social/synthetic'
import type { LapTelemetry } from '../social/contracts'
import { atFraction } from '../social/maths'
import type { Ink } from './useCanvas'
import { compareMany } from './work'

const g = globalThis as Record<string, unknown>, el = { dataset: {}, style: {}, addEventListener() {} }
g.document = { documentElement: el, addEventListener() {}, querySelector: () => null }
g.localStorage = { getItem: () => null }
g.matchMedia = () => ({ matches: false, addEventListener() {} })
g.getComputedStyle = () => ({ getPropertyValue: () => '', fontSize: '16px' })
g.addEventListener ??= () => {}
g.Path2D = class { moveTo() {} lineTo() {} }
const { drawQuickMap, toPx, viewOf } = await import('./mapDraw')

let failed = 0
const fail = (s: string) => { if (failed++ < 12) console.error(`names: ${s}`) }
const full = new Map<string, () => LapTelemetry>(), steps = worldInSteps(SEED, full)
let step = steps.next()
while (!step.done) step = steps.next()
const w = step.value, lapOf = (id: string) => full.get(id)!(), CH = 8
const ink = new Proxy({}, { get: (_, k) => (k === 'slots' || k === 'speed' ? ['#ff5a1f', '#2fc4ff', '#30d158', '#ffd60a'] : k === 'dark' ? true : '#888888') }) as Ink
let names = 0, corners = 0
for (const t of w.tracks) {
  const [a, b] = w.posts.filter((p) => p.track.id === t.id).slice(0, 2)
  if (!a || !b) continue
  const ans = compareMany({ laps: [lapOf(a.id), lapOf(b.id)], ref: 0, outline: t.outline }), laps = ans.laps.map(({ lap }, slot) => ({ lap, slot })), ref = laps[0]!.lap
  for (const size of [{ w: 358, h: 250 }, { w: 348, h: 243 }, { w: 640, h: 420 }]) {
    const boxes: [string, number, number, number, number][] = [], v = viewOf(size, ref)
    const ctx = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k === 'measureText' ? (s: string) => ({ width: CH * s.length }) : k === 'fillText' ? (s: string, x: number, y: number) => {
      if (/^C\d/.test(s)) boxes.push([s, x, y - 6, x + CH * s.length, y + 6])
    } : o[k as string] ?? (() => {})), set: (o, k, x) => ((o[k as string] = x), true) }) as unknown as CanvasRenderingContext2D
    drawQuickMap(ctx, size, ink, { laps, focus: 1, parts: ans.parts, mode: 'quicker' }, v)
    names += boxes.length
    corners += ans.corners.length
    boxes.forEach(([n, l, top, r, bot], i) => {
      if (l < 0 || top < 0 || r > size.w || bot > size.h) fail(`${t.id}, ${size.w} wide: ${n} is over the edge`)
      if (boxes.slice(i + 1).some((q) => l < q[3] && r > q[1] && top < q[4] && bot > q[2])) fail(`${t.id}, ${size.w} wide: ${n} is over another name`)
      for (let k = 0; k < 2000; k++) { const [x, y] = toPx(size, v, atFraction(ref.x, k / 1999), atFraction(ref.y, k / 1999)); if (x > l - 6 && x < r + 6 && y > top - 6 && y < bot + 6) { fail(`${t.id}, ${size.w} wide: ${n} is on the road`); break } }
    })
  }
}
if (names < 0.95 * corners) fail(`only ${names} of ${corners} corners have a name on the map`)
if (failed) { console.error(`names: ${failed} faults`); process.exit(1) }
console.log(`names: ${names} of ${corners} corners named on the map, each clear of the road, the edges and the others`)
