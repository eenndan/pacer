// Where everything is in a clip of two laps (WEB-238), and its two still pictures: what lies over the videos, and the card at the end.
// The painter that moves them is export/duo.ts.

import { THEME } from '../app/canvas'
import { lapTime } from '../app/format'
import type { Align, CompareAnswer, Span } from '../compare/types'
import type { Duo, DuoMap, DuoPane, Pair, Rect } from '../export/duo'
import { font } from '../export/overlay'
import { artCanvas, placeOf, type ArtLine } from '../kit/TrackArt'
import { colours } from '../kit/theme'
import type { LapTelemetry } from '../social/contracts'
import { driveOf } from '../compare/drive'
import { atFraction } from '../social/maths'
import { faceFor } from '../world/face'
import { line, mark } from './paint'

export const DUO_SHAPES = { '9:16': [1080, 1920], '1:1': [1080, 1080], '16:9': [1920, 1080] } as const
export type DuoShape = keyof typeof DUO_SHAPES
/** One over the other, side by side, the second through the first, on the other side of a seam or small in its corner (WEB-255); or, with no video, the map alone. */
export type DuoLayout = 'stack' | 'split' | 'wipe' | 'ghost' | 'pip' | 'map'

/** Who drove a lap, as the clip says it. */
export interface DuoWho { name: string; seed: number; lapTimeS: number; /** Instead of the lap time: "32.5 s", where a hand took it. */ took?: string; /** By an invented driver, or of the demo: it cannot be left out. */ sample: boolean }
export interface DuoWords { track: string; /** Class and conditions; ''. */ about: string; stretch: string; where: string; says: readonly [string, string] }
export interface DuoAsk {
  answer: CompareAnswer; slots: Pair<number>; who: Pair<DuoWho>; faces: Pair<CanvasImageSource>; words: DuoWords
  /** Seconds into each video at the shared samples; null: none. */
  at: Pair<number[] | null>
  shape: DuoShape; layout: DuoLayout; map: boolean; crops: Pair<number>
  span: Span; slow: Span | null; level: number
  /** The second was lined up by hand: on a map it is not driven, nothing between its marks being known (SRV-104.44). */ hand?: boolean
  /** How the second was lined up with the first in the player (compare/pictureAlign.ts): for wipe and ghost. */ align?: Align
}

const M = 48, GAP = 8, BG = '#0b0b0d'
interface Rooms { panes: Rect[]; map: Rect | null; gap: { x: number; y: number } }
function rooms(shape: DuoShape, layout: DuoLayout): Rooms {
  const [W, H] = DUO_SHAPES[shape], tall = shape === '9:16', head = tall ? 210 : 122
  // The room of the pictures, and that of the map beside or under them. Upright, the apps put their own words over the foot.
  const wide = shape === '16:9', beside = layout === 'stack' ? !tall : wide && layout !== 'split'
  const p: Rect = layout === 'map' ? { x: 0, y: head, w: W, h: (tall ? 1660 : H) - head }
    : tall ? { x: 0, y: head, w: W, h: 1150 }
      : beside ? { x: 0, y: head, w: layout === 'stack' ? (wide ? 850 : 660) : 1360, h: H - head }
        : { x: 0, y: head, w: W, h: wide ? 640 : 610 }
  const map: Rect | null = layout === 'map' ? null
    : beside ? { x: p.w + 24, y: head + 24, w: W - p.w - 48, h: H - head - 48 }
      : { x: M, y: p.y + p.h + 24, w: W - 2 * M, h: (tall ? 1800 : H - 24) - p.y - p.h - 24 }
  const mid = p.x + p.w / 2, half = (p.h - GAP) / 2, side = (p.w - GAP) / 2
  if (layout === 'stack') return { panes: [{ ...p, h: half }, { ...p, y: p.y + half + GAP, h: half }], map, gap: { x: p.x + p.w - 220, y: p.y + half - 96 } }
  const gap = { x: mid, y: p.y + p.h - (tall ? 130 : 104) }
  return layout === 'split' ? { panes: [{ ...p, w: side }, { ...p, x: p.x + side + GAP, w: side }], map, gap } : { panes: [p], map, gap }
}

/** The small picture's place in the large one: under the names, at the right. */
const small = (b: Rect): Rect => { const w = Math.round(b.w * (b.w > b.h ? 0.34 : 0.44)), h = Math.round((w * 9) / 16); return { x: b.x + b.w - w - 32, y: b.y + (b.w > b.h ? 190 : 230), w, h } }

/** The small map: all of the lap. */
function mapOf(lap: LapTelemetry, r: Rect): { art: HTMLCanvasElement; map: DuoMap } {
  const n = lap.x.length - 1, line: ArtLine = { x: lap.x, y: lap.y, speed: lap.speed }, p = { line, head: 0, foot: 0, bare: true, piece: false, width: 7 }, at = placeOf(p, r.w, r.h)
  return { art: artCanvas(p, Math.round(r.w), Math.round(r.h)), map: { x: Array.from(at.px, (x) => x + r.x), y: Array.from(at.py, (y) => y + r.y), first: 0, of: n, w: at.w, r: 19 } }
}

type C = CanvasRenderingContext2D
function canvas(w: number, h: number): [HTMLCanvasElement, C] {
  const e = document.createElement('canvas')
  e.width = w
  e.height = h
  return [e, e.getContext('2d')!]
}
/** A driver's helmet in their colour's ring, with their number: colour is never the only cue. */
function face(c: C, img: CanvasImageSource, x: number, y: number, r: number, ink: string, n: number): void {
  c.save()
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.clip()
  c.drawImage(img, x - r, y - r, 2 * r, 2 * r)
  c.restore()
  c.strokeStyle = ink
  c.lineWidth = r * 0.12
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.stroke()
  const k = Math.max(20, r * 0.42), bx = x + r * 0.72, by = y + r * 0.72
  c.fillStyle = ink
  c.strokeStyle = BG
  c.lineWidth = 5
  c.beginPath()
  c.arc(bx, by, k, 0, 7)
  c.stroke()
  c.fill()
  c.fillStyle = BG
  c.font = font(k * 1.3, 800)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(n), bx, by + 1)
}
const TAG = 'Sample'
function tag(c: C, x: number, y: number, align: 'left' | 'right' | 'center'): void {
  c.font = font(36, 700)
  const w = c.measureText(TAG).width + 32, x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
  c.fillStyle = 'rgba(255, 255, 255, 0.92)'
  c.beginPath()
  c.roundRect(x0, y - 38, w, 50, 25)
  c.fill()
  c.fillStyle = BG
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillText(TAG, x0 + w / 2, y)
}
/** Whose lap it is: the helmet, the name, the lap's time. `x`: its outer edge. */
function plate(c: C, w: DuoWho, img: CanvasImageSource, x: number, y: number, most: number, right: boolean, ink: string, n: number): void {
  const r = 46, s = right ? -1 : 1, tx = x + s * (2 * r + 26), align = right ? 'right' : 'left', room = most - 2 * r - 26
  face(c, img, x + s * r, y + r, r, ink, n)
  c.shadowColor = '#000a'
  c.shadowBlur = 10
  line(c, w.name, tx, y + 40, room, 42, THEME.fg, 700, align)
  const t = line(c, w.took ?? lapTime(w.lapTimeS), tx, y + 88, room, 42, THEME.fg, 700, align)
  c.shadowBlur = 0
  if (!w.sample) return
  // Beside the time where there is room, under it where there is not.
  if (t + 170 < room) tag(c, tx + s * (t + 18), y + 86, align)
  else tag(c, tx, y + 144, align)
}
/** The words in lines no wider than `most`. */
function wrapped(c: C, text: string, most: number): string[] {
  const out: string[] = []
  for (const w of text.split(' ')) { const l = out[out.length - 1]; if (l !== undefined && c.measureText(`${l} ${w}`).width <= most) out[out.length - 1] = `${l} ${w}`; else out.push(w) }
  return out
}
function shade(c: C, r: Rect, from: number, to: number, a = 0.72): void {
  const g = c.createLinearGradient(0, from, 0, to)
  g.addColorStop(0, `rgba(8, 9, 12, ${a})`)
  g.addColorStop(1, 'rgba(8, 9, 12, 0)')
  c.fillStyle = g
  c.fillRect(r.x, Math.min(from, to), r.w, Math.abs(to - from))
}

const inks = () => { const c = colours('dark'); return { slots: [c.me, c.rival] as Pair<string>, gain: c.gain, loss: c.loss } }
export function layDuo(q: DuoAsk): { duo: Duo; still: HTMLCanvasElement; end: HTMLCanvasElement } {
  const [W, H] = DUO_SHAPES[q.shape], films = q.at.filter(Boolean).length, layout = !films ? 'map' : (q.layout === 'ghost' || q.layout === 'wipe' || q.layout === 'pip') && films < 2 ? 'split' : q.layout === 'map' ? 'split' : q.layout
  const { panes: boxes, map, gap } = rooms(q.shape, layout), ink = inks(), laps = q.slots.map((i) => q.answer.laps[i]!.lap) as Pair<LapTelemetry>, tall = q.shape === '9:16'
  const [still, c] = canvas(W, H), panes: DuoPane[] = [], maps: DuoMap[] = [], drives: NonNullable<Duo['drives']> = [], over = boxes.length === 1
  c.fillStyle = BG
  c.fillRect(0, 0, W, H)
  const box = (i: 0 | 1): Rect => boxes[over ? 0 : i]!
  for (const i of [0, 1] as const) {
    const b = box(i)
    if (q.at[i]) {
      if (!over || !i) c.clearRect(b.x, b.y, b.w, b.h)
      // Laid on the first one, it is cropped as that is.
      const laid = i && q.align && (layout === 'ghost' || layout === 'wipe'), crop = { x: q.crops[laid ? 0 : i], y: 0.5, zoom: 1 }
      if (i && layout === 'pip') panes.push({ ...small(b), lap: i, crop, alpha: 1, round: 28 })
      else panes.push({ ...b, lap: i, crop, alpha: i && layout === 'ghost' ? 0.5 : 1, ...(i && layout === 'wipe' ? { cut: { ...b, x: b.x + b.w / 2, w: b.w / 2 } } : {}), ...(laid ? { align: q.align } : {}) })
    } else if (!over || !i) {
      c.clearRect(b.x, b.y, b.w, b.h)
      const seen = q.hand ? q.slots.slice(0, 1) : q.slots, of = <T,>(v: readonly T[]): T[] => seen.map((k) => v[k]!), w = Math.min(300, b.w * 0.36), h = w * 0.62
      drives.push({ ...b, head: over ? 0.14 : 0.24, foot: over ? 0.16 : 0.2, inset: b.w > 700 ? { x: b.x + b.w - w - 32, y: b.y + 190, w, h } : null,
        drive: driveOf({ laps: q.hand ? laps.slice(0, 1) : laps, ink: { ...ink, fg3: THEME.dim, speed: [] }, parts: q.hand ? [] : q.answer.parts.map((p) => ({ ...p, ms: of(p.ms), level: of(p.level) })), corners: q.answer.corners.map((k) => ({ ...k, laps: of(k.laps) })) }) })
    }
    if (!over || !i) { shade(c, b, b.y, b.y + 220); shade(c, b, b.y + b.h, b.y + b.h - 200, 0.6) }
  }
  if (layout === 'wipe') { const b = box(0); for (const i of [0, 1] as const) { c.fillStyle = ink.slots[i]; c.fillRect(b.x + b.w / 2 + (i ? 0 : -4), b.y, 4, b.h) } }
  if (layout === 'pip') {
    const s = small(box(0))
    // The shade is on the large picture alone.
    c.save()
    c.beginPath()
    c.roundRect(s.x, s.y, s.w, s.h, 28)
    c.clip()
    c.clearRect(s.x, s.y, s.w, s.h)
    c.restore()
    c.strokeStyle = ink.slots[1]
    c.lineWidth = 6
    c.beginPath()
    c.roundRect(s.x, s.y, s.w, s.h, 28)
    c.stroke()
  }
  // What it is a clip of.
  const top = tall ? 96 : 44, edge = mark(c, W - M, top + 14)
  const t = line(c, q.words.track, M, top + 24, (edge - M) * 0.72, 48, THEME.fg, 700)
  line(c, q.words.stretch, M + t + 24, top + 24, edge - M - t - 48, 48, THEME.accent, 700)
  if (q.words.about) line(c, q.words.about, M, top + (tall ? 80 : 66), edge - M, 36, THEME.dim, 600)
  // Whose laps.
  const flip = layout !== 'stack', px = tall ? 88 : 76, speeds = [0, 1].map((i) => {
    const b = box(i as 0 | 1), right = flip && i === 1, x = right ? b.x + b.w - 32 : b.x + 32
    plate(c, q.who[i as 0 | 1], q.faces[i as 0 | 1], x, b.y + 26, (flip && over ? b.w / 2 : b.w) - 64, right, ink.slots[i as 0 | 1], i + 1)
    return { x, y: b.y + b.h - 34, px, side: right ? 'right' as const : 'left' as const }
  }) as Duo['speeds']
  if (map && q.map) {
    const { art, map: m } = mapOf(laps[0], map)
    c.drawImage(art, map.x, map.y)
    maps.push(m)
    // The stretch the clip shows, along the road.
    if (q.span[1] - q.span[0] < 0.98) {
      c.strokeStyle = '#fff'
      c.lineWidth = 3
      c.globalAlpha = 0.9
      for (const f of q.span) {
        const at = (g: number): [number, number] => { const p = Math.min(1, Math.max(0, g)); return [atFraction(m.x, p), atFraction(m.y, p)] }, [x, y] = at(f), [ax, ay] = at(f - 0.003), [bx, by] = at(f + 0.003), l = Math.hypot(bx - ax, by - ay) || 1
        c.beginPath()
        c.moveTo(x - ((by - ay) / l) * 16, y + ((bx - ax) / l) * 16)
        c.lineTo(x + ((by - ay) / l) * 16, y - ((bx - ax) / l) * 16)
        c.stroke()
      }
      c.globalAlpha = 1
    }
  }

  // The card at the end.
  const [end, e] = canvas(W, H), mid = W / 2, R = tall ? 84 : 70, most = Math.min(W - 2 * M, 1240)
  e.fillStyle = 'rgba(11, 11, 13, 0.955)'
  e.fillRect(0, 0, W, H)
  const em = mark(e, W - M, top + 14), et = line(e, q.words.track, M, top + 24, (em - M) * 0.72, 48, THEME.fg, 700)
  line(e, q.words.stretch, M + et + 24, top + 24, em - M - et - 48, 48, THEME.accent, 700)
  if (q.words.about) line(e, q.words.about, M, top + (tall ? 80 : 66), em - M, 36, THEME.dim, 600)
  const y0 = tall ? 470 : 190, off = Math.min(W / 4, 300)
  for (const i of [0, 1] as const) {
    const x = mid + (i ? off : -off), w = q.who[i]
    face(e, q.faces[i], x, y0 + R, R, ink.slots[i], i + 1)
    line(e, w.name, x, y0 + 2 * R + 60, 2 * off - 24, 46, THEME.fg, 700, 'center')
    line(e, w.took ?? lapTime(w.lapTimeS), x, y0 + 2 * R + 116, 2 * off - 24, 46, THEME.fg, 700, 'center')
    if (w.sample) tag(e, x, y0 + 2 * R + 176, 'center')
  }
  const big = tall ? 170 : 130, gy = y0 + 2 * R + 210 + big * 0.95
  let y = gy + big * 1.05 + 40
  for (const [text, size, colour, weight] of [[q.words.says[0], tall ? 58 : 48, THEME.fg, 700], [q.words.says[1], 40, THEME.dim, 600]] as const) {
    if (!text) continue
    e.font = font(size, weight)
    for (const l of wrapped(e, text, most)) { line(e, l, mid, y, most, size, colour, weight, 'center'); y += size * 1.3 }
    y += 14
  }
  return {
    still, end,
    duo: {
      w: W, h: H, panes, maps, drives, speeds, gap: { ...gap, px: 72 }, last: { x: mid, y: gy, px: big, where: q.words.where },
      laps: ([0, 1] as const).map((i) => ({ name: short(q.who[i].name), at: q.at[i], t: laps[i].t, speed: laps[i].speed, ink: ink.slots[i] })) as Duo['laps'],
      from: q.span[0], to: q.span[1], slow: q.slow, level: q.level, gain: ink.gain, loss: ink.loss,
    },
  }
}
const short = (s: string) => ([...s].length > 18 ? `${[...s].slice(0, 17).join('').trimEnd()}…` : s)

export async function facesOf(who: Pair<DuoWho>): Promise<Pair<HTMLImageElement>> {
  return Promise.all(who.map(async (w) => {
    const img = new Image(256, 256)
    img.src = faceFor({ avatarSeed: w.seed })
    await img.decode()
    return img
  })) as Promise<Pair<HTMLImageElement>>
}
