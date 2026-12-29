// Two laps in one clip, locked to the same place on the track (WEB-238). The page's preview and the export worker paint with `paintDuo`,
// so what is seen is what is saved; the pairing and the gap are the comparison's own (compare/work.ts, compare/gapTold.ts). No DOM.
// What does not move (faces, names, lap times, the maps) is one picture the page has drawn, clear where a video shows; the card at the
// end is another (cards/duoStill.ts).

import { U } from '../app/format'
import { type Told, gapTold } from '../compare/gapTold'
import type { Align } from '../compare/types'
import { type Drive, followIn, paintDrive } from '../compare/driveDraw'
import type { Shape } from '../compare/drawing'
import { paintShapes } from '../compare/ink'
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
/** Both pictures stand at a place of the lap for `s` seconds (WEB-271): "C4 · Apex", what was measured there of either lap, and what is drawn on each. */
export interface DuoHold { at: number; s: number; name: string; says: Pair<string>; drawn: Pair<readonly Shape[]> }
/** Words that move: where they stand, their size, and which edge that is. */
export interface DuoWord { x: number; y: number; px: number; side: 'left' | 'right' }
export interface Duo {
  w: number; h: number
  laps: Pair<DuoLap>
  /** The videos, the first under the others. */
  panes: DuoPane[]
  maps: DuoMap[]
  /** Where a lap has no video: both driven on the map, under the still picture, which is clear there (WEB-290). */
  drives?: (Rect & { drive: Drive; head: number; foot: number; inset: Rect | null })[]
  speeds: Pair<DuoWord>
  /** The gap's plate: its middle, its size. */
  gap: { x: number; y: number; px: number }
  /** The same on the card at the end, and where on the lap that is: "after C4". `told`: of a clip of a part, the part's own gap instead: "Mika quicker in C1". */
  last: { x: number; y: number; px: number; where: string; told?: Told }
  /** From and to, 0..1 of the lap; `slow`: the stretch shown at half speed. */
  from: number; to: number; slow: readonly [number, number] | null
  /** Where both stop, in the lap's order. */
  holds?: readonly DuoHold[]
  /** Seconds under which two laps are level (compare/level.ts slotLevel): of one recording too (SRV-63), or a clip says "ahead" where Compare says "level". */
  level: number
  gain: string; loss: string
  /** The second film was lined up by hand and knows no speed, and between two marks no gap: neither is drawn (SRV-104.44). `turn`: as its picture was turned by hand, degrees. */
  hand?: { turn: number }
}

export const DUO_SLOW = 0.5, DUO_FPS = 30
/** The card at the end stays so long, s, and takes so long to come. */
const END_S = 2.8, FADE_S = 0.35
/** No words come nearer to the side, px. */
const EDGE = 48
const PLATE = 'rgba(11, 11, 13, 0.86)', TAIL_S = 1.4, TAIL = 16

export const slowAt = (d: Pick<Duo, 'slow'>, f: number): boolean => !!d.slow && f >= d.slow[0] && f < d.slow[1]
/** The place of each frame, at the first lap's pace, and at which the two are held. The last that moves is at `to` itself, and the card stands on it. */
export function duoFrames(d: Pick<Duo, 'laps' | 'from' | 'to' | 'slow' | 'holds'>, fps: number): { at: number[]; live: number; held: (DuoHold | null)[] } {
  const { t } = d.laps[0], end = atFraction(t, d.to), at: number[] = [], held: (DuoHold | null)[] = [], left = holdsIn(d)
  const put = (f: number, n = 1, h: DuoHold | null = null) => { for (; n > 0; n--) { at.push(f); held.push(h) } }, stand = (h: DuoHold) => put(h.at, Math.round(h.s * fps), h)
  for (let s = atFraction(t, d.from), f = d.from; s < end - 1e-6; f = fractionAt(t, s)) {
    while (left[0] && left[0].at <= f) stand(left.shift()!)
    put(f)
    s += (slowAt(d, f) ? DUO_SLOW : 1) / fps
  }
  left.forEach(stand)
  put(d.to)
  const live = at.length
  put(d.to, Math.round(END_S * fps))
  return { at, live, held }
}
/** Those the clip comes by. */
export const holdsIn = (d: Pick<Duo, 'from' | 'to' | 'holds'>): DuoHold[] => (d.holds ?? []).filter((h) => h.s > 0 && h.at >= d.from && h.at <= d.to).sort((a, b) => a.at - b.at)
export const duoSeconds = (d: Pick<Duo, 'laps' | 'from' | 'to' | 'slow' | 'holds'>): number => duoFrames(d, DUO_FPS).at.length / DUO_FPS
/** Pictures a second of the clip, of the films' own `rates`: up to 60 where that is asked for and all have it, else up to 30. */
export const duoFps = (rates: readonly number[], smooth: boolean): number => {
  const most = smooth && rates.every((r) => r > 45) ? 60 : DUO_FPS
  return rates.length ? Math.max(...rates.map((r) => r / Math.max(1, Math.ceil(r / most - 1e-9)))) : DUO_FPS
}
/** What the encoder is asked for, bits a second. */
export const duoBits = (w: number, h: number, fps: number): number => Math.min(12e6, Math.round(w * h * fps * 0.13))
/** What it will come to, bytes: the card at the end takes about a third of what is asked for, a picture that is held nearly all of it (measured in Chrome on an M3, WEB-271). */
export function duoBytes(d: Duo, fps: number): number {
  const { at, live } = duoFrames(d, DUO_FPS)
  return ((at.length - 0.7 * (at.length - live)) / DUO_FPS) * duoBits(d.w, d.h, fps) / 8
}
/** How much of the card shows at frame `k`, 0..1. */
export const cardAt = (k: number, live: number, fps: number): number => Math.min(1, Math.max(0, (k - live + 1) / (FADE_S * fps)))
/** Seconds into a lap's video at a place. */
export const filmAt = (l: DuoLap, f: number): number | null => l.at && atFraction(l.at, f)
export const duoGap = (d: Duo, f: number): Told => gapTold(d.laps[0].t, d.laps[1].t, f, 1, d.level)

const spot = (m: DuoMap, f: number): [number, number] => { const p = Math.min(m.x.length - 1, Math.max(0, f * m.of - m.first)) / (m.x.length - 1); return [atFraction(m.x, p), atFraction(m.y, p)] }

function gapPlate(c: Ctx, d: Duo, f: number, p: Duo['gap'], bare: string | null, part?: Told): void {
  const g = part ?? duoGap(d, f), who = g.first === null ? (part || f >= 0.999 ? 'Level' : 'Level so far') : `${d.laps[g.first].name} ${part || f >= 0.999 ? 'quicker' : 'ahead so far'}`, fig = `${g.text.replace(/^[+−]/, '')} s`   /* a name and no sign, as in the player (SRV-97.7) */, sub = Math.max(36, Math.round(p.px * 0.5)), said = bare === null ? who : `${who} ${bare}`
  // A long name is written smaller: it keeps off the picture's edges (the plate has its own margin inside).
  const room = 2 * Math.min(p.x, d.w - p.x) - 2 * EDGE - (bare === null ? p.px : 0)
  c.font = font(sub, 650)
  const small = Math.min(sub, (sub * room) / c.measureText(said).width)
  if (bare === null) {
    c.font = font(small, 650)
    const words = c.measureText(said).width
    c.font = font(p.px, 800)
    const w = Math.max(words, c.measureText(fig).width) + p.px, h = p.px * 1.1 + sub * 1.3 + 22
    c.fillStyle = PLATE
    c.beginPath()
    c.roundRect(p.x - w / 2, p.y - h / 2, w, h, 28)
    c.fill()
  }
  const top = p.y - (p.px * 1.1 + sub * 1.3) / 2
  c.font = font(p.px, 800)
  drawTabular(c, fig, p.x, top + p.px * 0.92, g.is === 'level' ? '#fff' : g.is === 'ahead' ? d.gain : d.loss, 0.01, 'center')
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
  for (const i of (d.hand ? [0] : [1, 0]) as (0 | 1)[]) {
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
  for (const i of (d.hand ? [0] : [1, 0]) as (0 | 1)[]) {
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

/** Gives `draw` the picture as it lies in its pane: the origin is its middle, w × h its size there. */
function onPane(c: Ctx, p: DuoPane, pic: Picture, first: Picture | null, draw: (w: number, h: number) => void): void {
  const [w, h] = shape(pic), { k, x, y } = cropped(w, h, p.w, p.h, p.crop), cut = p.cut ?? p
  c.save()
  c.beginPath()
  if (p.round) c.roundRect(cut.x, cut.y, cut.w, cut.h, p.round)
  else c.rect(cut.x, cut.y, cut.w, cut.h)
  c.clip()
  if (p.align && first?.w) {
    const [uw, uh] = shape(first), u = cropped(uw, uh, p.w, p.h, p.crop)
    alignedOn(c, { x: p.x + u.x, y: p.y + u.y, w: uw * u.k, h: uh * u.k }, p.align, w, h, (_x, _y, ww, hh) => draw(ww, hh))
  } else {
    c.translate(p.x + x + (w * k) / 2, p.y + y + (h * k) / 2)
    draw(w * k, h * k)
  }
  c.restore()
}
/** A few words over the gap's plate. */
function chip(c: Ctx, d: Duo, text: string): void {
  c.font = font(36, 700)
  const w = c.measureText(text).width + 40, x = Math.min(d.w - 24 - w / 2, d.gap.x), y = d.gap.y - d.gap.px * 1.1 - 58
  c.fillStyle = PLATE
  c.beginPath()
  c.roundRect(x - w / 2, y - 28, w, 56, 28)
  c.fill()
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#fff'
  c.fillText(text, x, y + 1)
}
/** What was measured where the two stand, over each one's speed. */
function measured(c: Ctx, d: Duo, says: Pair<string>): void {
  const beside = d.speeds[0].y === d.speeds[1].y, wide = d.panes[0]?.w ?? d.w, room = (beside && d.panes[0]?.x === (d.panes[1] ?? d.panes[0])?.x ? wide / 2 : wide) - 56
  c.textBaseline = 'alphabetic'
  c.fillStyle = '#fff'
  c.shadowColor = '#000'
  c.shadowBlur = 12
  says.forEach((text, i) => {
    const p = d.speeds[i as 0 | 1]
    c.font = font(38, 650)
    c.font = font(Math.min(38, (38 * room) / Math.max(1, c.measureText(text).width)), 650)
    c.textAlign = p.side
    c.fillText(text, p.x, p.y - p.px * 0.95)
  })
  c.shadowBlur = 0
}

/** One frame: both laps at the place `f`; `card`: how much of the card at the end shows over it; `hold`: the two stand there. */
export function paintDuo(c: Ctx, d: Duo, still: CanvasImageSource, end: CanvasImageSource, pics: Pair<Picture | null>, f: number, card: number, hold: DuoHold | null = null): void {
  if (d.hand?.turn && pics[1]) pics = [pics[0], { ...pics[1], turn: ((pics[1].turn ?? 0) + d.hand.turn) % 360 }]
  c.fillStyle = '#0b0b0d'
  c.fillRect(0, 0, d.w, d.h)
  for (const v of d.drives ?? []) paintDrive(c, v, v.drive, f, { follow: followIn(d.laps[0].t, f, d.from, d.to), u: d.w < d.h ? 2.6 : 2.3, head: v.head, foot: v.foot, inset: v.inset, near: Math.min(1.9, Math.max(1, v.h / ((v.w * 9) / 16))) })
  for (const p of d.panes) {
    const pic = pics[p.lap]
    if (pic?.w) onPane(c, p, pic, pics[0], (w, h) => {
      const [pw, ph] = (pic.turn ?? 0) % 180 !== 0 ? [h, w] : [w, h]
      c.globalAlpha = p.alpha
      c.rotate(((pic.turn ?? 0) * Math.PI) / 180)
      c.drawImage(pic.src, -pw / 2, -ph / 2, pw, ph)
    })
  }
  // Over both pictures: a ghost must not lie on what is drawn on the one under it.
  if (hold) for (const p of d.panes) {
    const pic = pics[p.lap], drawn = hold.drawn[p.lap]
    if (pic?.w && drawn.length) onPane(c, p, pic, pics[0], (w, h) => { c.translate(-w / 2, -h / 2); paintShapes(c, drawn, w, h, { a: d.laps[0].ink, b: d.laps[1].ink, white: '#fff' }) })
  }
  c.save()
  c.drawImage(still, 0, 0)
  for (const m of d.maps) karts(c, d, m, f)
  d.laps.forEach((l, i) => {
    if (d.hand && i) return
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
  if (!d.hand) gapPlate(c, d, f, d.gap, null)
  if (hold) { chip(c, d, hold.name); measured(c, d, hold.says) } else if (slowAt(d, f)) chip(c, d, '½×')
  if (card > 0) {
    c.globalAlpha = card
    c.drawImage(end, 0, 0)
    gapPlate(c, d, f, d.last, d.last.where, d.last.told)
  }
  c.restore()
}
