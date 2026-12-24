// What moves on Watch (WEB-214), painted at each frame without a component or a layout: the figures over the picture, the kart's
// trail over the track art, and the speed over the lap. What stands still is drawn once; a frame is a blit and a few strokes.

import { type CanvasSize, makeLayer, observeCanvasSize } from '../app/canvas'
import { U, gap, kmh, lapTime } from '../app/format'
import { lapLevel } from '../compare/level'
import { type ArtLine, type Place, placeOf } from '../kit/TrackArt'
import { TEXT } from '../kit/textSize'
import { FONT, colours, heat } from '../kit/theme'
import type { Clip } from './clipSync'
import type { LapTrace } from './contracts'
import { begin } from './draw'
import type { Corner } from './learn'
import { atFraction, fractionAt } from './maths'

/** The lap this one is held against: its clock and speed at this lap's places (compare/ask.ts). */
export interface Against { id: string; name: string; short: string; lapTimeS: number; /** What it asks for (level.ts). */ levelS?: number; t: readonly number[]; speed: readonly number[] }
/** 'own': the lap is the record itself; null: there is nothing to hold it against; undefined: not known yet. */
export type Rival = Against | 'own' | null | undefined
export const against = (r: Rival): Against | null => (r && r !== 'own' ? r : null)
export const gapAt = (lap: LapTrace, r: Against, f: number): number => atFraction(lap.t, f) - atFraction(r.t, f)
/** What GPS can tell of the two times: the live gap goes by it too, so that it says at the line what the page says. */
export const levelWith = (lap: LapTrace, r: Against): number => lapLevel({ trace: lap }, r)
/** A live gap, as a chip says it: its sign, its arrow and its colour. `level`: levelWith. */
export const gapSaid = (d: number, level: number): { text: string; tone: 'gain' | 'loss' | 'fg2' } =>
  Math.abs(d) < level ? { text: 'Level', tone: 'fg2' } : { text: `${d < 0 ? '▲' : '▼'} ${gap(d)}`, tone: d < 0 ? 'gain' : 'loss' }
/** The figures in words, for the position's control. */
export const saidAt = (lap: LapTrace, r: Rival, f: number): string => {
  const o = against(r)
  return `${lapTime(atFraction(lap.t, f))} · ${kmh(atFraction(lap.speed, f))} ${U.speed}${o ? ` · ${gap(gapAt(lap, o, f))} to ${o.name}` : ''}`
}

/** Where the lap is, told to everything that shows it. `seen`: the place whose picture is on the screen (WEB-141). */
export class Ticker {
  f = 0
  private seen = 0
  private readonly all = new Set<(f: number, seen: number) => void>()
  on(fn: (f: number, seen: number) => void): () => void {
    this.all.add(fn)
    fn(this.f, this.seen)
    return () => void this.all.delete(fn)
  }
  at(f: number, seen = f): void {
    this.f = f
    this.seen = seen
    for (const fn of this.all) fn(f, seen)
  }
}

type Paint = (ctx: CanvasRenderingContext2D, f: number) => void
/** A canvas with a ground, and what is drawn over it at a place of the lap. */
export function live(canvas: HTMLCanvasElement, tick: Ticker, make: (ground: CanvasRenderingContext2D, size: CanvasSize) => Paint): () => void {
  let size: CanvasSize | null = null, ground: HTMLCanvasElement | null = null, over: Paint | null = null
  const paint = (seen: number) => {
    if (!size?.w || !size.h) return
    if (!ground) { ground = makeLayer(size); over = make(begin(ground, size), size) }
    const ctx = begin(canvas, size)
    ctx.drawImage(ground, 0, 0, size.w, size.h)
    over!(ctx, seen)
  }
  let last = 0
  const off = tick.on((_, seen) => paint((last = seen)))
  const gone = observeCanvasSize(canvas, (s) => { size = s; ground = null; paint(last) })
  return () => { off(); gone() }
}

const widths = new Map<string, number>()
/** A figure whose digits all take the room of a 0, so that it does not shiver as it counts. `side`: 0 from `x` on, 0.5 about it, 1 up to it. */
function figure(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, side: number): number {
  const room = (c: string) => {
    const d = c >= '0' && c <= '9' ? '0' : c, key = ctx.font + d
    let w = widths.get(key)
    if (w === undefined) widths.set(key, (w = ctx.measureText(d).width))
    return w
  }
  let w = 0
  for (const c of s) w += room(c)
  let at = x - side * w
  ctx.textAlign = 'center'
  for (const c of s) { const r = room(c); ctx.fillText(c, at + r / 2, y); at += r }
  return w
}
const face = (weight: number, px: number) => `${weight} ${px}px ${FONT}`
const lit = (ctx: CanvasRenderingContext2D) => { ctx.shadowColor = '#000c'; ctx.shadowBlur = 6 }
const unlit = (ctx: CanvasRenderingContext2D) => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0 }
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, ink: string): void {
  ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, 7); ctx.fillStyle = '#0b0b0dcc'; ctx.fill()
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = ink; ctx.fill()
}
const spot = ({ px, py }: Place, f: number): [number, number] => [atFraction(px as unknown as number[], f), atFraction(py as unknown as number[], f)]
function chip(ctx: CanvasRenderingContext2D, d: number, x: number, y: number, side: number, level: number, h = 28 * TEXT): void {
  const { text, tone } = gapSaid(d, level)
  ctx.font = face(750, h / 2)
  ctx.textBaseline = 'middle'
  let w = 0
  for (const c of text) w += c >= '0' && c <= '9' ? ctx.measureText('0').width : ctx.measureText(c).width
  w += h * 0.8
  const x0 = x - side * w
  ctx.fillStyle = '#0b0b0db8'
  ctx.beginPath(); ctx.roundRect(x0, y, w, h, h / 2); ctx.fill()
  ctx.fillStyle = colours('dark')[tone]
  figure(ctx, text, x0 + h * 0.4, y + h / 2 + 1, 0)
  ctx.textBaseline = 'alphabetic'
}

const TURN0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5
/** Over the picture: the lap's clock and the gap at the left, the track with the kart (and the other's, at the same clock) and the speed at the right. */
export function hud(canvas: HTMLCanvasElement, tick: Ticker, lap: LapTrace, rival: Rival): () => void {
  const o = against(rival), c = colours('dark'), top = Math.max(1, Math.ceil((lap.maxSpeed * U.kmh) / 10) * 10) / U.kmh
  return live(canvas, tick, (g, { w, h }) => {
    const r = Math.min(46, h / 2 - 4), gx = w - r - 12, gy = r + 4, side = 2 * r - 6, map = placeOf({ line: lap, bare: true, width: 3 }, side, side), mx = gx - r - 10 - side, my = 6
    g.lineCap = g.lineJoin = 'round'
    g.beginPath(); g.arc(gx, gy, r - 1, 0, 7); g.fillStyle = '#0b0b0d80'; g.fill()
    g.beginPath(); g.arc(gx, gy, r - 5, TURN0, TURN0 + SWEEP); g.strokeStyle = '#ffffff30'; g.lineWidth = 6; g.stroke()
    g.save()
    g.translate(mx, my)
    const path = new Path2D()
    map.px.forEach((x, i) => (i ? path.lineTo(x, map.py[i]!) : path.moveTo(x, map.py[i]!)))
    g.strokeStyle = '#0b0b0d99'; g.lineWidth = 7; g.stroke(path)
    g.strokeStyle = '#ffffffd0'; g.lineWidth = 2.5; g.stroke(path)
    g.restore()
    lit(g)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.font = face(600, 11 * TEXT)
    g.fillText(U.speed, gx, gy + 14 + 11 * TEXT)
    g.textAlign = 'left'
    g.font = face(600, 12 * TEXT)
    if (o) g.fillText(`vs ${o.short}`, 17, 37 + 43 * TEXT)
    return (ctx, f) => {
      const v = atFraction(lap.speed, f), part = Math.min(1, v / top)
      ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(gx, gy, r - 5, TURN0, TURN0 + SWEEP * part)
      ctx.strokeStyle = heat((v - lap.minSpeed) / (lap.maxSpeed - lap.minSpeed || 1)); ctx.lineWidth = 6; ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.font = face(800, 32)
      figure(ctx, kmh(v), gx, gy + 11, 0.5)
      if (o) { const [x, y] = spot(map, fractionAt(o.t, atFraction(lap.t, f))); dot(ctx, mx + x, my + y, 3.5, c.rival) }
      const [x, y] = spot(map, f)
      dot(ctx, mx + x, my + y, 4.5, c.flame)
      ctx.fillStyle = '#fff'
      lit(ctx)
      ctx.font = face(800, 26)
      figure(ctx, lapTime(atFraction(lap.t, f)), 16, 27, 0)
      unlit(ctx)
      if (o) chip(ctx, gapAt(lap, o, f), 14, 37, 0, levelWith(lap, o))
    }
  })
}

/** Over two pictures, where they meet: each lap's speed at this place, and the gap between them. */
export function duo(canvas: HTMLCanvasElement, tick: Ticker, a: LapTrace, b: Against): () => void {
  const c = colours('dark')
  return live(canvas, tick, (_, { w, h }) => (ctx, f) => {
    chip(ctx, gapAt(a, b, f), w / 2, h / 2 - 20, 0.5, levelWith(a, b), 40)
    lit(ctx)
    ctx.textBaseline = 'middle'
    ctx.font = face(800, 28)
    ctx.fillStyle = c.me
    const x = Math.max(16, w / 2 - 170), l = figure(ctx, kmh(atFraction(a.speed, f)), x, h / 2 + 1, 0)
    ctx.fillStyle = c.rival
    const s = figure(ctx, kmh(atFraction(b.speed, f)), w - x, h / 2 + 1, 1)
    ctx.font = face(600, 11 * TEXT)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'left'; ctx.fillText(U.speed, x + l + 5, h / 2 + 5)
    ctx.textAlign = 'right'; ctx.fillText(U.speed, w - x - s - 5, h / 2 + 5)
    unlit(ctx)
  })
}

/** The turn that lets the line fill a box of this shape best, degrees. */
export function turnFor(line: ArtLine, w: number, h: number): number {
  let best = 0, most = 0
  for (let deg = -90; deg < 90; deg += 15) {
    const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
    line.x.forEach((x, i) => { const X = x * ca - line.y[i]! * sa, Y = x * sa + line.y[i]! * ca; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y) })
    const k = Math.min(w / (x1 - x0 || 1), h / (y1 - y0 || 1)) * (deg ? 1 : 1.04)   // as it is, where the turn wins nothing
    if (k > most) { most = k; best = deg }
  }
  return best
}

const TAIL_S = 1.6, TAIL = 22
/** The kart on the track art, its last second and a half glowing behind it; `b`: the other's, as far as it was at the same clock. */
export function comet(canvas: HTMLCanvasElement, tick: Ticker, lap: LapTrace, art: { turn: number; head: number; foot: number; side: number }, b: Against | null): () => void {
  const c = colours('dark')
  let place: Place | null = null, was: [number, number, number, number] | null = null, dpr = 1, last = 0
  const one = (ctx: CanvasRenderingContext2D, t: readonly number[], s: number, ink: string | null, box: number[]) => {
    const p = place!, f = fractionAt(t, s)
    let [x, y] = spot(p, f)
    const [hx, hy] = [x, y], add = (X: number, Y: number) => { box[0] = Math.min(box[0]!, X); box[1] = Math.min(box[1]!, Y); box[2] = Math.max(box[2]!, X); box[3] = Math.max(box[3]!, Y) }
    add(x, y)
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 1; i <= TAIL; i++) {
      const back = s - (TAIL_S * i) / TAIL
      if (back < 0) break
      const g = fractionAt(t, back), [X, Y] = spot(p, g)
      ctx.globalAlpha = 0.75 * (1 - i / TAIL) ** 1.5
      ctx.strokeStyle = ink ?? heat((atFraction(lap.speed, g) - lap.minSpeed) / (lap.maxSpeed - lap.minSpeed || 1))
      ctx.lineWidth = p.w * (2.6 - (1.6 * i) / TAIL)
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(X, Y); ctx.stroke()
      x = X; y = Y
      add(x, y)
    }
    ctx.globalCompositeOperation = 'source-over'
    const r = p.w * 5, glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, r)
    ctx.globalAlpha = 0.6
    glow.addColorStop(0, ink ?? c.flame); glow.addColorStop(1, '#0000')
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(hx, hy, r, 0, 7); ctx.fill()
    ctx.globalAlpha = 1
    dot(ctx, hx, hy, Math.max(5, p.w * 1.25), ink ?? '#fff')
  }
  const paint = (f: number) => {
    last = f
    const ctx = canvas.getContext('2d')
    if (!ctx || !place) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (was) ctx.clearRect(...was)   // where it was, not the whole of a phone's screen
    const s = atFraction(lap.t, f), box = [Infinity, Infinity, -Infinity, -Infinity], pad = place.w * 5 + 4
    ctx.lineCap = 'round'
    if (b) one(ctx, b.t, Math.min(s, b.t[b.t.length - 1]!), c.rival, box)
    one(ctx, lap.t, s, b ? c.me : null, box)
    was = [box[0]! - pad, box[1]! - pad, box[2]! - box[0]! + 2 * pad, box[3]! - box[1]! + 2 * pad]
  }
  const off = tick.on((_, seen) => paint(seen))
  const gone = observeCanvasSize(canvas, (s) => { place = s.w && s.h ? placeOf({ line: lap, ...art }, s.w, s.h) : null; dpr = s.dpr; was = null; paint(last) })
  return () => { off(); gone() }
}

export const RIBBON = { l: 12, r: 12, t: 22 * TEXT, b: 20 * TEXT }
/** The speed over the lap, the other's behind it, the corners under it. Drawn once: what moves over it is an element of its own. */
export function ribbon(ctx: CanvasRenderingContext2D, { w, h }: Pick<CanvasSize, 'w' | 'h'>, lap: LapTrace, rival: Rival, corners: readonly Corner[]): void {
  const { l, r, t, b } = RIBBON, o = against(rival), c = colours('dark'), n = lap.speed.length
  const lo = Math.min(lap.minSpeed, ...(o?.speed ?? [])), hi = Math.max(lap.maxSpeed, ...(o?.speed ?? []))
  const X = (f: number) => l + f * (w - l - r), Y = (v: number) => h - b - ((v - lo) / (hi - lo || 1)) * (h - t - b)
  ctx.font = face(700, 11 * TEXT)
  ctx.textBaseline = 'alphabetic'
  let free = -Infinity
  for (const k of corners) {
    const x = X(k.enter), W = X(k.exit) - x
    ctx.fillStyle = '#ffffff0f'
    ctx.beginPath(); ctx.roundRect(x, t - 6, Math.max(2, W), h - t - b + 6, 4); ctx.fill()
    const said = `C${k.n}`, half = ctx.measureText(said).width / 2, m = X(k.apex)
    if (m - half < free + 6) continue
    free = m + half
    ctx.fillStyle = c.fg2; ctx.textAlign = 'center'; ctx.fillText(said, m, h - 6)
  }
  const trace = (v: readonly number[]) => { const p = new Path2D(); v.forEach((s, i) => { const x = X(i / (v.length - 1)), y = Y(s); if (i) p.lineTo(x, y); else p.moveTo(x, y) }); return p }
  const under = trace(lap.speed), fill = ctx.createLinearGradient(0, t, 0, h - b)
  under.lineTo(X(1), h - b); under.lineTo(X(0), h - b); under.closePath()
  fill.addColorStop(0, '#ff5a1f52'); fill.addColorStop(1, '#ff5a1f00')
  ctx.fillStyle = fill; ctx.fill(under)
  ctx.lineJoin = ctx.lineCap = 'round'
  if (o) { ctx.strokeStyle = c.rival; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.stroke(trace(o.speed)); ctx.setLineDash([]) }
  const ink = ctx.createLinearGradient(0, h - b, 0, t)
  for (let i = 0; i <= 6; i++) ink.addColorStop(i / 6, heat(i / 6))
  if (n) { ctx.strokeStyle = ink; ctx.lineWidth = 2.5; ctx.stroke(trace(lap.speed)) }
  ctx.textAlign = 'left'
  ctx.font = face(600, 11 * TEXT)
  ctx.fillStyle = c.fg2
  ctx.fillText(`${kmh(lo)}–${kmh(hi)} ${U.speed}`, l, 11 * TEXT)
  if (!o) return
  const says = o.short
  ctx.textAlign = 'right'
  ctx.fillText(says, w - r, 11 * TEXT)
  const x = w - r - ctx.measureText(says).width - 8
  ctx.strokeStyle = c.rival; ctx.lineWidth = 2; ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(x - 18, 7 * TEXT); ctx.lineTo(x, 7 * TEXT); ctx.stroke(); ctx.setLineDash([])
}

/** What Watch asks of a playing lap: a video's (clipSync.ts), or this clock's. */
export type Playing = Pick<Clip, 'seek' | 'playing' | 'toggle'>

/** The lap without a video, by its own clock, round and round as a video's `loop`. */
export class Replay implements Playing {
  rate = 1
  private s = 0
  private raf = 0
  private last = 0
  constructor(private readonly t: readonly number[], private readonly moved: (f: number) => void) {}
  get playing(): boolean {
    return this.raf !== 0
  }
  seek(f: number): void {
    this.s = atFraction(this.t, f)
    this.moved(f)
  }
  toggle(): void {
    if (this.raf) return this.close()
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }
  close(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }
  private readonly tick = (now: number): void => {
    // A long gap between two frames is no driving: a quarter of a second at most.
    this.s = (this.s + (this.rate * Math.min(250, Math.max(0, now - this.last))) / 1000) % this.t[this.t.length - 1]!
    this.last = now
    this.raf = requestAnimationFrame(this.tick)
    this.moved(fractionAt(this.t, this.s))
  }
}
