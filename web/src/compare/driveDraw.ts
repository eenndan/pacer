// Laps driven on the track, seen from above (WEB-290): what stands where a lap has no film, on the page and in a clip. A camera goes with them,
// nearer in a corner than on a straight. One painter for both, so that what is seen is what is saved; drive.ts makes what it reads. No DOM.
//
// What is seen at a place of the lap follows from the laps and that place alone: a drawing on it lies on the same metres when it is shown again.

import { font } from '../export/overlay'
import { atFraction, fractionAt } from '../social/maths'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export interface Box { x: number; y: number; w: number; h: number }
/** Metres, x to the right and y up, turned so that the lap lies well in a wide picture. Sample i of the first lap is the place `i / (n - 1)`. */
export interface DriveLap { x: number[]; y: number[]; t: number[]; ink: string; /** Its number, from 1. */ n: number }
export interface Drive {
  laps: DriveLap[]
  /** The road's colours, one after another round the lap. null: nobody's. */ bands: { from: number; to: number; ink: string | null }[]
  /** `x, y`: the apex; `ox, oy`: the way out of the turn, one metre long. Those that say something first. */
  corners: { name: string; says: string; ink: string; x: number; y: number; ox: number; oy: number }[]
  /** Where each lap begins to brake and where it is slowest, in the corners. */ marks: { lap: number; at: number; is: 'brake' | 'slow' }[]
  /** The camera at each sample of the first lap: its middle, and the metres from the top of a 16:9 picture to its foot. */
  cam: { x: number[]; y: number[]; m: number[] }
  all: Box; lengthM: number
}
export interface Seen { k: number; cx: number; cy: number }
/** `follow`: 0 the whole lap, 1 with the karts. `u`: how large words and karts are, 1 on a page. */
export interface DriveLook { /** The corner to drive otherwise, on the small map: a fraction of the lap. */ mark?: number | null; follow: number; u: number; /** Parts of the height kept free over the whole lap and under it. */ head: number; foot: number; /** Where the whole lap is drawn small while the camera is with the karts. */ inset?: Box | null; /** Of the parts: the one chosen. */ lit?: readonly [number, number] | null
  /** Where each lap is, when they were started together elsewhere than at the line. */ at?: readonly number[] | null
  /** The camera keeps to its own way, however far apart the karts are: something is drawn on what it shows. */ held?: boolean
  /** So many times nearer: a picture with nothing drawn on it need not keep to the 16:9. */ near?: number }

const ROAD_M = 8, TAIL_S = 1.1, TAIL = 12, GROUND = '#0d0f12'
export const WIDE = 16 / 9
/** The 16:9 of a box that the camera goes by, in its middle. */
export const frameIn = (r: Box): Box => { const w = Math.min(r.w, r.h * WIDE), h = w / WIDE; return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h } }

/** Where lap `i` is when the first is at `f`: by the clocks, so that the way between them is the gap. */
export const whereIs = (d: Drive, i: number, f: number, at?: readonly number[] | null): number => at?.[i] ?? (i ? fractionAt(d.laps[i]!.t, Math.min(atFraction(d.laps[0]!.t, f), d.laps[i]!.t[d.laps[i]!.t.length - 1]!)) : f)
const put = (l: DriveLap, f: number): [number, number] => [atFraction(l.x, f), atFraction(l.y, f)]

export function seenAt(r: Box, d: Drive, f: number, { follow, head, foot, at: told, held, near: by = 1 }: DriveLook): Seen {
  const room = r.h * (1 - head - foot), k0 = Math.min((r.w * 0.9) / d.all.w, (room * 0.92) / d.all.h), far: Seen = { k: k0, cx: d.all.x + d.all.w / 2, cy: d.all.y + d.all.h / 2 + ((head - foot) * r.h) / 2 / k0 }
  if (follow <= 0) return far
  const at = d.laps.map((l, i) => put(l, whereIs(d, i, f, told))), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]), apart = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), one = atFraction(d.cam.m, f)
  // Karts far apart: all of them stay in the picture.
  const m = held ? one : Math.max(one / by, 1.7 * apart), u = held ? 0 : Math.min(1, Math.max(0, ((apart * by) / one - 0.2) / 0.4)), mix = (a: number, b: number) => a + (b - a) * u
  const near: Seen = { k: frameIn(r).h / m, cx: mix(atFraction(d.cam.x, f), (Math.max(...xs) + Math.min(...xs)) / 2), cy: mix(atFraction(d.cam.y, f), (Math.max(...ys) + Math.min(...ys)) / 2) }
  if (follow >= 1) return near
  // The middle goes with the scale, so the place gone to does not swing past.
  const k = far.k * (near.k / far.k) ** follow, p = Math.abs(near.k - far.k) < 1e-9 ? follow : (1 / far.k - 1 / k) / (1 / far.k - 1 / near.k)
  return { k, cx: far.cx + (near.cx - far.cx) * p, cy: far.cy + (near.cy - far.cy) * p }
}
export const toBox = (r: Box, v: Seen, x: number, y: number): [number, number] => [r.x + r.w / 2 + v.k * (x - v.cx), r.y + r.h / 2 - v.k * (y - v.cy)]

/** Black or white, whichever is read on this ink. */
const on = (ink: string): string => { const h = /^#([0-9a-f]{6})/i.exec(ink)?.[1]; if (!h) return '#0b0b0d'; const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); return 0.3 * r! + 0.59 * g! + 0.11 * b! > 110 ? '#0b0b0d' : '#fff' }

export function paintDrive(c: Ctx, r: Box, d: Drive, f: number, look: DriveLook): Seen {
  const v = seenAt(r, d, f, look), { u, follow } = look, ref = d.laps[0]!, px = (x: number, y: number) => toBox(r, v, x, y), road = Math.max(9 * u, ROAD_M * v.k)
  const line = (l: DriveLap, a = 0, b = 1) => {
    const n = l.x.length - 1
    c.beginPath()
    c.moveTo(...px(...put(l, a)))
    for (let i = Math.floor(a * n) + 1; i < b * n; i++) c.lineTo(...px(l.x[i]!, l.y[i]!))
    c.lineTo(...px(...put(l, b)))
  }
  const stroke = (ink: string, width: number, alpha = 1) => { c.strokeStyle = ink; c.lineWidth = width; c.globalAlpha = alpha; c.stroke(); c.globalAlpha = 1 }
  /** Where a lap is at `at`, and the unit along its way there, on the picture. */
  const way = (l: DriveLap, at: number): [number, number, number, number] => { const e = 3 / d.lengthM, [x, y] = px(...put(l, at)), [ax, ay] = px(...put(l, Math.max(0, at - e))), [bx, by] = px(...put(l, Math.min(1, at + e))), n = Math.hypot(bx - ax, by - ay) || 1; return [x, y, (bx - ax) / n, (by - ay) / n] }
  c.save()
  c.beginPath()
  c.rect(r.x, r.y, r.w, r.h)
  c.clip()
  c.fillStyle = GROUND
  c.fillRect(r.x, r.y, r.w, r.h)
  c.lineJoin = c.lineCap = 'round'
  // A net on the ground, 20 m wide: without it nothing would say that a kart on a straight moves.
  if (follow > 0.05) {
    const w = r.w / v.k / 2, h = r.h / v.k / 2, step = 20
    c.beginPath()
    for (let x = Math.ceil((v.cx - w) / step) * step; x < v.cx + w; x += step) { c.moveTo(...px(x, v.cy - h)); c.lineTo(...px(x, v.cy + h)) }
    for (let y = Math.ceil((v.cy - h) / step) * step; y < v.cy + h; y += step) { c.moveTo(...px(v.cx - w, y)); c.lineTo(...px(v.cx + w, y)) }
    stroke('#ffffff', u, 0.055 * follow)
  }
  line(ref)
  stroke('#4a4c55', road + 3 * u)
  stroke('#24262c', road)
  c.lineCap = 'butt'
  for (const b of d.bands) if (b.ink) { line(ref, b.from, b.to); stroke(b.ink, follow > 0.5 ? road : Math.max(5 * u, road * 0.72), 1 - 0.78 * follow) }
  if (look.lit && follow < 1) { line(ref, ...look.lit); stroke('#fff', road + 7 * u, 0.25 * (1 - follow)) }
  // The line they start from.
  { const [x, y, dx, dy] = way(ref, 0), half = road / 2 + 3 * u; c.beginPath(); c.moveTo(x - dy * half, y + dx * half); c.lineTo(x + dy * half, y - dx * half); stroke('#fff', Math.max(3 * u, 0.9 * v.k)) }
  c.lineCap = 'round'
  if (follow > 0) {
    // Where each one drove; its braking and its slowest place.
    for (const l of [...d.laps].reverse()) { line(l); stroke(l.ink, 2.25 * u, 0.7 * follow) }
    for (const m of d.marks) {
      const l = d.laps[m.lap]!, [x, y, dx, dy] = way(l, m.at)
      if (x < r.x - 40 * u || x > r.x + r.w + 40 * u || y < r.y - 40 * u || y > r.y + r.h + 40 * u) continue
      c.beginPath()
      if (m.is === 'brake') { const out = (9 + 3 * m.lap) * u; c.moveTo(x - dy * out, y + dx * out); c.lineTo(x + dy * out, y - dx * out); stroke(GROUND, 7 * u, follow); stroke(l.ink, 4 * u, follow) } else { c.arc(x, y, 5 * u, 0, 7); c.fillStyle = GROUND; c.globalAlpha = follow; c.fill(); stroke(l.ink, 2.5 * u, follow) }
    }
  }
  names(c, r, d, v, look, road)
  // The karts, the way of the last second behind each; the first on top, as its place is the one that is shown.
  for (let i = d.laps.length - 1; i >= 0; i--) {
    const l = d.laps[i]!, at = whereIs(d, i, f, look.at), s = atFraction(l.t, at)
    let was = put(l, at)
    for (let k = 1; k <= TAIL; k++) {
      const back = s - (TAIL_S * k) / TAIL
      if (back < 0) break
      const to = put(l, fractionAt(l.t, back))
      c.beginPath(); c.moveTo(...px(...was)); c.lineTo(...px(...to))
      stroke(l.ink, (9 - (6 * k) / TAIL) * u, 0.75 * (1 - k / (TAIL + 1)))
      was = to
    }
  }
  const long = Math.min(54 * u, Math.max((26 + 8 * follow) * u, 2.4 * v.k)), at = d.laps.map((l, i) => way(l, whereIs(d, i, f, look.at)))
  // Two at one place stand side by side, so that both are seen; the road has room.
  if (at.length === 2) { const [a, b] = at as [typeof at[0], typeof at[0]], near = Math.hypot(a[0] - b[0], a[1] - b[1]), by = Math.max(0, 0.62 * long - near) / 2, s = (b[0] - a[0]) * a[3] - (b[1] - a[1]) * a[2] >= 0 ? 1 : -1; if (by) { a[0] -= s * by * a[3]; a[1] += s * by * a[2]; b[0] += s * by * a[3]; b[1] -= s * by * a[2] } }
  for (let i = d.laps.length - 1; i >= 0; i--) kart(c, at[i]!, long, d.laps[i]!)
  if (look.inset && follow > 0.5) small(c, look.inset, d, f, u, (follow - 0.5) * 2, look.at, look.mark)
  c.restore()
  return v
}

function names(c: Ctx, r: Box, d: Drive, v: Seen, { u, head, foot, follow }: DriveLook, road: number): void {
  const taken: Box[] = [], top = r.y + r.h * head, low = r.y + r.h - r.h * foot, h = 24 * u
  c.textBaseline = 'middle'
  c.textAlign = 'left'
  for (const q of d.corners) {
    const [x, y] = toBox(r, v, q.x, q.y)
    if (x < r.x - 60 * u || x > r.x + r.w + 60 * u || y < (follow > 0.5 ? top : r.y - 60 * u) || y > (follow > 0.5 ? low : r.y + r.h + 60 * u)) continue
    c.font = font(14 * u, 750)
    const nw = c.measureText(q.name).width, w = nw + 16 * u + (q.says ? c.measureText(q.says).width + 7 * u : 0), off = road / 2 + 9 * u
    for (const s of [1, -1]) {
      const cx = x + s * q.ox * (off + (w / 2) * Math.abs(q.ox)), cy = y - s * q.oy * (off + (h / 2) * Math.abs(q.oy)), b = { x: Math.min(r.x + r.w - w - 4 * u, Math.max(r.x + 4 * u, cx - w / 2)), y: Math.min(low - h - 4 * u, Math.max(top + 4 * u, cy - h / 2)), w, h }
      if (taken.some((t) => b.x < t.x + t.w + 3 * u && b.x + w > t.x - 3 * u && b.y < t.y + t.h + 3 * u && b.y + h > t.y - 3 * u)) continue
      taken.push(b)
      c.fillStyle = q.says ? '#1f2127' : '#15171b'
      c.beginPath(); c.roundRect(b.x, b.y, w, h, 9 * u); c.fill()
      c.fillStyle = q.says ? '#fff' : '#b4b4bd'
      c.fillText(q.name, b.x + 8 * u, b.y + h / 2 + u)
      if (q.says) { c.fillStyle = q.ink; c.fillText(q.says, b.x + 15 * u + nw, b.y + h / 2 + u) }
      break
    }
  }
}
/** From above: four wheels, a body in the lap's colour, and its number, which stays upright. */
function kart(c: Ctx, [x, y, dx, dy]: readonly [number, number, number, number], long: number, l: DriveLap): void {
  const w = long * 0.56
  c.save()
  c.translate(x, y)
  c.save()
  c.rotate(Math.atan2(dy, dx))
  c.shadowColor = '#000c'
  c.shadowBlur = long * 0.3
  c.fillStyle = '#e9e9ee'
  for (const [a, s] of [[-0.3, -1], [-0.3, 1], [0.3, -1], [0.3, 1]] as const) { c.beginPath(); c.roundRect(a * long - long * 0.13, s * w * 0.42 - w * 0.13, long * 0.26, w * 0.26, long * 0.05); c.fill() }
  c.fillStyle = l.ink
  c.strokeStyle = '#0b0b0d'
  c.lineWidth = long * 0.045
  c.beginPath()
  c.moveTo(long * 0.54, -w * 0.13)
  c.quadraticCurveTo(long * 0.6, 0, long * 0.54, w * 0.13)
  c.lineTo(long * 0.2, w * 0.33); c.lineTo(-long * 0.42, w * 0.38); c.lineTo(-long * 0.48, 0); c.lineTo(-long * 0.42, -w * 0.38); c.lineTo(long * 0.2, -w * 0.33)
  c.closePath()
  c.fill()
  c.shadowBlur = 0
  c.stroke()
  c.restore()
  c.fillStyle = on(l.ink)
  c.beginPath(); c.arc(0, 0, long * 0.225, 0, 7); c.fill()
  c.fillStyle = l.ink
  c.font = font(long * 0.34, 800)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(l.n), 0, long * 0.02)
  c.restore()
}
/** The whole lap, and where they are on it. */
function small(c: Ctx, r: Box, d: Drive, f: number, u: number, alpha: number, at?: readonly number[] | null, mark?: number | null): void {
  const pad = 9 * u, v: Seen = { k: Math.min((r.w - 2 * pad) / d.all.w, (r.h - 2 * pad) / d.all.h), cx: d.all.x + d.all.w / 2, cy: d.all.y + d.all.h / 2 }, l = d.laps[0]!
  c.globalAlpha = alpha
  c.fillStyle = 'rgba(11, 11, 13, 0.8)'
  c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, 12 * u); c.fill()
  c.beginPath()
  l.x.forEach((x, i) => { const p = toBox(r, v, x, l.y[i]!); if (i) c.lineTo(...p); else c.moveTo(...p) })
  c.strokeStyle = '#8b8d97'; c.lineWidth = 2.5 * u; c.stroke()
  if (mark != null) { const [x, y] = toBox(r, v, ...put(l, mark)); c.beginPath(); c.arc(x, y, 9 * u, 0, 7); c.strokeStyle = '#ffd60a'; c.lineWidth = 2.5 * u; c.stroke() }
  for (let i = d.laps.length - 1; i >= 0; i--) { const q = d.laps[i]!, [x, y] = toBox(r, v, ...put(q, whereIs(d, i, f, at))); c.beginPath(); c.arc(x, y, 4.5 * u, 0, 7); c.fillStyle = q.ink; c.fill(); c.strokeStyle = '#0b0b0d'; c.lineWidth = 1.5 * u; c.stroke() }
  c.globalAlpha = 1
}

/** How far the camera of a clip is with the karts: all of the lap at its ends, where it is a clip of all of it. */
export function followIn(t: readonly number[], f: number, from: number, to: number): number {
  if (from > 0.02 || to < 0.98) return 1
  const u = Math.min(1, Math.max(0, (Math.min(atFraction(t, f) - atFraction(t, from) - 0.5, atFraction(t, to) - atFraction(t, f))) / 0.9))
  return u * u * (3 - 2 * u)
}
