// Two laps in one clip, locked to the same place on the track (WEB-238). The page's preview and the export worker paint with `paintDuo`,
// so what is seen is what is saved; the pairing and the gap are the comparison's own (compare/work.ts, compare/gapTold.ts). No DOM.
// What does not move (faces, names, lap times, the maps) is one picture the page has drawn, clear where a video shows; the card at the
// end is another (cards/duoStill.ts).

import { U } from '../app/format'
import { type Told, gapTold } from '../compare/gapTold'
import type { Align } from '../compare/types'
import { atFraction, fractionAt } from '../social/maths'
import { drawTabular, font } from './overlay'
import { type Crop, type Picture, cropped } from './vertical'

/** Draws a w × h picture as it lies on the box `on` of another one, contained in it, then moved, scaled and turned by `l` (compare/pictureAlign.ts `laid`). */
export function alignedOn(c: Ctx, on: Rect, l: Align, w: number, h: number, draw: (x: number, y: number, w: number, h: number) => void): void {
  const k = Math.min(on.w / w, on.h / h)
  c.translate(on.x + on.w * (0.5 + l.dx), on.y + on.h * (0.5 + l.dy))
  c.rotate((l.rot * Math.PI) / 180)
  c.scale(l.scale, l.scale)
  draw((-w * k) / 2, (-h * k) / 2, w * k, h * k)
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Pair<T> = [T, T]
export interface Rect { x: number; y: number; w: number; h: number }
/** Both laps' samples are at the same places: sample i of one is where sample i of the other is. */
export interface DuoLap {
  name: string
  /** Seconds into its video at each sample; null: it has none here. */
  at: number[] | null
  /** Seconds into the lap, and m/s. */
  t: number[]; speed: number[]
  ink: string
}
/** The line drawn on a map, px of the clip: samples `first` … of the laps' `of` + 1. */
export interface DuoMap { x: number[]; y: number[]; first: number; of: number; /** The line's width. */ w: number; /** The dots' radius. */ r: number }
export interface DuoPane extends Rect {
  lap: 0 | 1; crop: Crop; /** Over what is there already. */ alpha: number
  /** As much of it as is shown: a wipe's half (WEB-255). Absent: all. */ cut?: Rect
  /** Its corners' radius: the small picture in the large one. */ round?: number
  /** Laid on the first lap's picture, as the two were lined up (compare/pictureAlign.ts); the crop is then that one's. */ align?: Align
}
/** Words that move: where they stand, their size, and which edge that is. */
export interface DuoWord { x: number; y: number; px: number; side: 'left' | 'right' }
export interface Duo {
  w: number; h: number
  laps: Pair<DuoLap>
  /** The videos, the first under the others. */
  panes: DuoPane[]
  maps: DuoMap[]
  speeds: Pair<DuoWord>
  /** The gap's plate: its middle, its size. */
  gap: { x: number; y: number; px: number }
  /** The same on the card at the end, and where on the lap that is: "after C4". */
  last: { x: number; y: number; px: number; where: string }
  /** From and to, 0..1 of the lap; `slow`: the stretch shown at half speed. */
  from: number; to: number; slow: readonly [number, number] | null
  /** Seconds under which two laps are level: 0 within one recording. */
  level: number
  gain: string; loss: string
}

export const DUO_SLOW = 0.5, DUO_FPS = 30
/** The card at the end stays so long, s, and takes so long to come. */
const END_S = 2.8, FADE_S = 0.35
/** No words come nearer to the side, px. */
const EDGE = 48
const PLATE = 'rgba(11, 11, 13, 0.86)', TAIL_S = 1.4, TAIL = 16

export const slowAt = (d: Pick<Duo, 'slow'>, f: number): boolean => !!d.slow && f >= d.slow[0] && f < d.slow[1]
/** The place of each frame, at the first lap's pace. The last that moves is at `to` itself, and the card stands on it. */
export function duoFrames(d: Pick<Duo, 'laps' | 'from' | 'to' | 'slow'>, fps: number): { at: number[]; live: number } {
  const { t } = d.laps[0], end = atFraction(t, d.to), at: number[] = []
  for (let s = atFraction(t, d.from), f = d.from; s < end - 1e-6; f = fractionAt(t, s)) { at.push(f); s += (slowAt(d, f) ? DUO_SLOW : 1) / fps }
  at.push(d.to)
  const live = at.length
  for (let k = Math.round(END_S * fps); k > 0; k--) at.push(d.to)
  return { at, live }
}
export const duoSeconds = (d: Pick<Duo, 'laps' | 'from' | 'to' | 'slow'>): number => duoFrames(d, DUO_FPS).at.length / DUO_FPS
/** How much of the card shows at frame `k`, 0..1. */
export const cardAt = (k: number, live: number, fps: number): number => Math.min(1, Math.max(0, (k - live + 1) / (FADE_S * fps)))
/** Seconds into a lap's video at a place. */
export const filmAt = (l: DuoLap, f: number): number | null => l.at && atFraction(l.at, f)
export const duoGap = (d: Duo, f: number): Told => gapTold(d.laps[0].t, d.laps[1].t, f, 1, d.level)

const spot = (m: DuoMap, f: number): [number, number] => { const p = Math.min(m.x.length - 1, Math.max(0, f * m.of - m.first)) / (m.x.length - 1); return [atFraction(m.x, p), atFraction(m.y, p)] }

function gapPlate(c: Ctx, d: Duo, f: number, p: Duo['gap'], bare: string | null): void {
  const g = duoGap(d, f), who = g.first === null ? 'Level' : `${d.laps[g.first].name} ahead`, sub = Math.max(36, Math.round(p.px * 0.5)), said = bare === null ? who : `${who} ${bare}`
  // A long name is written smaller: it keeps off the picture's edges (the plate has its own margin inside).
  const room = 2 * Math.min(p.x, d.w - p.x) - 2 * EDGE - (bare === null ? p.px : 0)
  c.font = font(sub, 650)
  const small = Math.min(sub, (sub * room) / c.measureText(said).width)
  if (bare === null) {
    c.font = font(small, 650)
    const words = c.measureText(said).width
    c.font = font(p.px, 800)
    const w = Math.max(words, c.measureText(g.text).width) + p.px, h = p.px * 1.1 + sub * 1.3 + 22
    c.fillStyle = PLATE
    c.beginPath()
    c.roundRect(p.x - w / 2, p.y - h / 2, w, h, 28)
    c.fill()
  }
  const top = p.y - (p.px * 1.1 + sub * 1.3) / 2
  c.font = font(p.px, 800)
  drawTabular(c, g.text, p.x, top + p.px * 0.92, g.is === 'level' ? '#fff' : g.is === 'ahead' ? d.gain : d.loss, 0.01, 'center')
  c.font = font(small, 650)
  c.textAlign = 'center'
  c.textBaseline = 'alphabetic'
  c.fillStyle = '#fff'
  c.fillText(said, p.x, top + p.px * 1.1 + sub * 0.95)
}

/** Both karts on a map, a second of their way behind them: the second lap's where it was at the first one's clock, so the gap is seen. */
function karts(c: Ctx, d: Duo, m: DuoMap, f: number): void {
  const s = atFraction(d.laps[0].t, f)
  c.lineCap = 'round'
  const clock = (i: 0 | 1) => Math.min(s, d.laps[i].t[d.laps[i].t.length - 1]!), place = (i: 0 | 1) => (i ? fractionAt(d.laps[1].t, clock(1)) : f)
  for (const i of [1, 0] as const) {
    const l = d.laps[i], at = clock(i)
    let was = spot(m, place(i))
    c.strokeStyle = l.ink
    for (let k = 1; k <= TAIL; k++) {
      const back = at - (TAIL_S * k) / TAIL
      if (back < 0) break
      const to = spot(m, fractionAt(l.t, back))
      c.globalAlpha = 0.8 * (1 - k / TAIL)
      c.lineWidth = m.w * (2.2 - (1.2 * k) / TAIL)
      c.beginPath()
      c.moveTo(...was)
      c.lineTo(...to)
      c.stroke()
      was = to
    }
    c.globalAlpha = 1
  }
  for (const i of [1, 0] as const) {
    const [x, y] = spot(m, place(i))
    c.fillStyle = d.laps[i].ink
    c.strokeStyle = '#0b0b0d'
    c.lineWidth = m.r * 0.25
    c.beginPath()
    c.arc(x, y, m.r, 0, 2 * Math.PI)
    c.fill()
    c.stroke()
    c.fillStyle = '#0b0b0d'
    c.font = font(m.r * 1.35, 800)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(String(i + 1), x, y + m.r * 0.06)
  }
}

/** A picture's width and height as it is shown. */
const shape = (p: Picture): [number, number] => ((p.turn ?? 0) % 180 !== 0 ? [p.h, p.w] : [p.w, p.h])

/** One frame: both laps at the place `f`; `card`: how much of the card at the end shows over it. */
export function paintDuo(c: Ctx, d: Duo, still: CanvasImageSource, end: CanvasImageSource, pics: Pair<Picture | null>, f: number, card: number): void {
  c.fillStyle = '#0b0b0d'
  c.fillRect(0, 0, d.w, d.h)
  for (const p of d.panes) {
    const pic = pics[p.lap]
    if (!pic?.w) continue
    const [w, h] = shape(pic), { k, x, y } = cropped(w, h, p.w, p.h, p.crop), cut = p.cut ?? p, under = p.align && pics[0]?.w ? pics[0] : null
    c.save()
    c.beginPath()
    if (p.round) c.roundRect(cut.x, cut.y, cut.w, cut.h, p.round)
    else c.rect(cut.x, cut.y, cut.w, cut.h)
    c.clip()
    c.globalAlpha = p.alpha
    if (under) {
      const [uw, uh] = shape(under), u = cropped(uw, uh, p.w, p.h, p.crop)
      alignedOn(c, { x: p.x + u.x, y: p.y + u.y, w: uw * u.k, h: uh * u.k }, p.align!, w, h, (_x, _y, ww) => { c.rotate(((pic.turn ?? 0) * Math.PI) / 180); c.drawImage(pic.src, (-pic.w * ww) / w / 2, (-pic.h * ww) / w / 2, (pic.w * ww) / w, (pic.h * ww) / w) })
      c.restore()
      continue
    }
    c.translate(p.x + x + (w * k) / 2, p.y + y + (h * k) / 2)
    c.rotate(((pic.turn ?? 0) * Math.PI) / 180)
    c.drawImage(pic.src, (-pic.w * k) / 2, (-pic.h * k) / 2, pic.w * k, pic.h * k)
    c.restore()
  }
  c.save()
  c.drawImage(still, 0, 0)
  for (const m of d.maps) karts(c, d, m, f)
  d.laps.forEach((l, i) => {
    const p = d.speeds[i as 0 | 1], v = String(Math.round(atFraction(l.speed, f) * U.kmh)), unit = Math.max(36, p.px * 0.42), gap = p.px * 0.14
    if (p.side === 'left') {
      c.font = font(p.px, 750)
      const w = drawTabular(c, v, p.x, p.y, '#fff', p.px * 0.045)
      c.font = font(unit)
      drawTabular(c, U.speed, p.x + w + gap, p.y, '#fff', unit * 0.06)
    } else {
      c.font = font(unit)
      const w = drawTabular(c, U.speed, p.x, p.y, '#fff', unit * 0.06, 'right')
      c.font = font(p.px, 750)
      drawTabular(c, v, p.x - w - gap, p.y, '#fff', p.px * 0.045, 'right')
    }
  })
  gapPlate(c, d, f, d.gap, null)
  if (slowAt(d, f)) {
    c.font = font(36, 700)
    c.fillStyle = PLATE
    c.beginPath()
    c.roundRect(d.gap.x - 48, d.gap.y - d.gap.px * 1.1 - 86, 96, 56, 28)
    c.fill()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff'
    c.fillText('½×', d.gap.x, d.gap.y - d.gap.px * 1.1 - 57)
  }
  if (card > 0) {
    c.globalAlpha = card
    c.drawImage(end, 0, 0)
    gapPlate(c, d, f, d.last, d.last.where)
  }
  c.restore()
}
