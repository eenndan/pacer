// An upright clip's frame (WEB-128): the video through its crop, what stands still over it (one picture the page has drawn:
// the names, the map), and what moves: the lap's clock, the speed, the dot on the map. The page's preview and
// the export worker paint with this one function, so what is seen is what is saved. No DOM.

import { U } from '../app/format'
import { atFraction, fractionAt } from '../social/maths'
import { ACCENT, HALO, MARKER, TEXT, drawTabular, fmtLapTime, font } from './overlay'

export const CLIP_W = 1080, CLIP_H = 1920
/** The rate of a clip with no video in it. */
export const REPLAY_FPS = 30

/** Which part of the picture shows: how far across and down of what there is to choose, 0..1, and how near, 1 and up. */
export interface Crop { x: number; y: number; zoom: number }
/** A figure's left edge, its baseline and its size, px of the clip. */
export interface Place { x: number; y: number; px: number }
export interface Look {
  /** Where the video is, from this line down so far, the clip's whole width; null: there is none. */
  box: { y: number; h: number } | null
  crop: Crop
  clock: Place
  speed: Place | null
  /** The map's place of each sample of the lap, and the dot's radius; null: no map. */
  dot: { x: number[]; y: number[]; r: number } | null
}
/** The lap by its samples, at equal steps of its distance: seconds on the film's clock (the lap's own with no film), into the lap, m/s. */
export interface Course { at: number[]; t: number[]; speed: number[] }

/** A picture as it is stored: its size, and the clockwise turn it is to be shown at. */
export interface Picture { src: CanvasImageSource; w: number; h: number; turn?: number }
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** How large the picture (`w` × `h` as shown) is drawn in a box, and its left and top edge there. */
export function cropped(w: number, h: number, bw: number, bh: number, c: Crop): { k: number; x: number; y: number } {
  const k = Math.max(bw / w, bh / h) * Math.max(1, c.zoom)
  return { k, x: (bw - w * k) * c.x, y: (bh - h * k) * c.y }
}

export interface Moment { f: number; elapsedS: number; over: boolean }
/** The lap at `s` on the film's clock. `last`: the frame the finish falls into, which shows the lap's own time. */
export function momentAt(c: Course, s: number, last = false): Moment {
  const f = last ? 1 : fractionAt(c.at, s), t = atFraction(c.t, f)
  return { f, elapsedS: t, over: last }
}

export function paintVertical(ctx: Ctx, look: Look, course: Course, still: CanvasImageSource, pic: Picture | null, m: Moment): void {
  const { box } = look
  if (box) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, box.y, CLIP_W, box.h)
    ctx.clip()
    ctx.fillStyle = '#000'
    ctx.fillRect(0, box.y, CLIP_W, box.h)
    if (pic) {
      const side = (pic.turn ?? 0) % 180 !== 0, w = side ? pic.h : pic.w, h = side ? pic.w : pic.h
      const { k, x, y } = cropped(w, h, CLIP_W, box.h, look.crop)
      ctx.translate(x + (w * k) / 2, box.y + y + (h * k) / 2)
      ctx.rotate(((pic.turn ?? 0) * Math.PI) / 180)
      ctx.drawImage(pic.src, (-pic.w * k) / 2, (-pic.h * k) / 2, pic.w * k, pic.h * k)
    }
    ctx.restore()
  }
  ctx.drawImage(still, 0, 0)
  ctx.save()
  const figure = (p: Place, text: string, color: string): number => {
    ctx.font = font(p.px)
    return drawTabular(ctx, text, p.x, p.y, color, p.px * 0.045)
  }
  figure(look.clock, fmtLapTime(m.elapsedS), m.over ? ACCENT : TEXT)
  if (look.speed) {
    const w = figure(look.speed, String(Math.round(atFraction(course.speed, m.f) * U.kmh)), TEXT)
    figure({ ...look.speed, x: look.speed.x + w + look.speed.px * 0.14, px: look.speed.px * 0.42 }, U.speed, TEXT)
  }
  if (look.dot) {
    ctx.beginPath()
    ctx.arc(atFraction(look.dot.x, m.f), atFraction(look.dot.y, m.f), look.dot.r, 0, 2 * Math.PI)
    ctx.fillStyle = MARKER
    ctx.strokeStyle = HALO
    ctx.lineWidth = look.dot.r * 0.4
    ctx.stroke()
    ctx.fill()
  }
  ctx.restore()
}
