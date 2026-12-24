// What this place is, in one look (WEB-228): in the first visitor's card two of the sample's laps are driven, seen from above, with the difference
// where they are. The laps and the figure are the ones the studio opens on. Two rounds, then it stands still until it is pointed at.
import { clearest, factsOf, type Facts } from '../community/facts'
import { lapsOf, reader } from '../community/reader'
import { inkOf } from '../app/ink'
import { drawDots, toPx } from '../compare/mapDraw'
import { onTheme, reducedMotion } from '../kit/theme'
import type { LapPost } from './contracts'
import { atFraction, fractionAt, rankLaps, ranked } from './maths'
import { to } from './routes'
import './taste.css'

const RATE = 2, ROUNDS = 2, GAP_S = 1.4, ACROSS_M = 130   // times as fast as driven; a gap one can see

/** A record and a lap of the same class and weather some way behind it, with a corner that says where. */
export async function two(): Promise<[LapPost, LapPost] | null> {
  const r = await reader(), boards = new Map<string, LapPost[]>()
  for (const p of r.posts) if (ranked(p) && !p.mine) { const k = `${p.track.id}|${p.vehicleClass}|${p.conditions}`; boards.set(k, [...(boards.get(k) ?? []), p]) }
  const some: { of: [LapPost, LapPost]; off: number }[] = []
  for (const all of boards.values()) {
    const [a, ...rest] = rankLaps(all).map((e) => e.post)
    for (const b of rest) some.push({ of: [b, a!], off: Math.abs(b.lapTimeS - a!.lapTimeS - GAP_S) })
  }
  const near = some.sort((p, q) => p.off - q.off).slice(0, 6), known = await lapsOf(near.flatMap((x) => x.of.map((p) => p.id)), r)
  const best = (await clearest(near.flatMap(({ of: [b, a] }) => { const p = known.get(b.id), q = known.get(a.id); return p && q ? [[p, q] as const] : [] })))?.slice().reverse()
  if (!best) return null
  return best as [LapPost, LapPost]
}

type Lap = Facts['laps'][0]['lap']
function start(box: HTMLElement, f: Facts): void {
  // Slot 0 is the reference, the quicker; `laps` are laid on the places of the first given, the slower.
  const [own, ref] = f.laps.map((l) => l.lap) as [Lap, Lap]
  const road = document.createElement('canvas'), gap = document.createElement('b')
  gap.className = 'tnum'
  box.replaceChildren(road, gap)
  let size = { w: 0, h: 0 }, t = 0, raf = 0, last = 0, left = ROUNDS, seen = false, ink = inkOf(box)
  const end = Math.max(own.t.at(-1)!, ref.t.at(-1)!), at = (l: Lap, s: number): [number, number] => { const k = fractionAt(l.t, Math.max(0, s)); return [atFraction(l.x, k), atFraction(l.y, k)] }
  // Seen from above, close enough for the gap to be seen, and carried along.
  const draw = () => {
    if (!size.w) return
    const x = road.getContext('2d')!, k = devicePixelRatio || 1, [ox, oy] = at(own, t), [rx, ry] = at(ref, t)
    x.setTransform(k, 0, 0, k, 0, 0)
    x.clearRect(0, 0, size.w, size.h)
    x.lineJoin = x.lineCap = 'round'
    const v = { k: Math.max(size.w, 190) / ACROSS_M, cx: (ox + rx) / 2, cy: (oy + ry) / 2 }
    x.beginPath()
    own.x.forEach((px, i) => x.lineTo(...toPx(size, v, px, own.y[i]!)))
    x.closePath()
    for (const [m, c] of [[11, ink.fg3], [10, ink.sf3]] as const) { x.lineWidth = m * v.k; x.strokeStyle = c; x.stroke() }
    drawDots(x, size, ink, v, ([[own, 1], [ref, 0]] as const).map(([lap, slot]) => { const [px, py] = at(lap, t); return { x: px, y: py, slot, tail: [1.2, 1, 0.8, 0.6, 0.4, 0.2, 0].map((s) => at(lap, t - s)) } }), 9)
    // At the place the slower one has reached: how much later it is there.
    const f = fractionAt(own.t, t), d = atFraction(own.t, f) - atFraction(ref.t, f)
    const text = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)} s`
    if (text !== gap.textContent) gap.textContent = text
  }
  const step = (ms: number) => {
    t += last ? Math.min(0.05, (ms - last) / 1000) * RATE : 0
    last = ms
    if (t >= end) { t = end; if (--left > 0) t = 0 }
    draw()
    raf = left > 0 && seen ? requestAnimationFrame(step) : 0
  }
  const go = () => { if (!raf && seen && left > 0 && !reducedMotion() && box.isConnected) { last = 0; raf = requestAnimationFrame(step) } }
  new ResizeObserver(([e]) => {
    size = { w: e!.contentRect.width, h: e!.contentRect.height }
    if (!size.w) return
    road.width = size.w * devicePixelRatio
    road.height = size.h * devicePixelRatio
    draw()
  }).observe(box)
  new IntersectionObserver((all) => { seen = all.at(-1)!.isIntersecting; go() }).observe(box)
  onTheme(() => { ink = inkOf(box); draw() })
  box.closest('.target')!.addEventListener('pointerenter', () => { if (left <= 0) { left = 1; t = 0; go() } })
  t = reducedMotion() ? 0.7 * end : 0
  requestAnimationFrame(() => box.classList.add('on'))
}

let done = false
/** Once, for the card in index.html while it is shown. */
export async function taste(): Promise<void> {
  const box = document.getElementById('taste'), see = document.getElementById('see') as HTMLAnchorElement | null
  if (done || !box?.offsetWidth || !see) return
  done = true
  const got = await two()
  if (!got) return void see.remove()
  const [ref, own] = got
  see.href = to.compare(ref.id, own.id)
  start(box, await factsOf(own, ref))
}
