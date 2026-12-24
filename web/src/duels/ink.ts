// Pieces of the pictures made of duels and recaps (WEB-221): 1080 px wide, always dark, times as on the pages.
import { FONT, HEAT, HEAT_N } from '../kit/theme'
import type { LapTrace } from '../social/contracts'
import { HELMET_H, HELMET_W, SHELL, SHINE, stripeOf, VENTS, VISOR } from './helmetPaths'

export type Ctx = CanvasRenderingContext2D
export const W = 1080, ME = '#ff7a1a', RIVAL = '#35c8ff', BG = '#0b0b0d', FG = '#f5f5f7', FG2 = '#b4b4bd'
export const SIDES = [ME, RIVAL] as const

export interface Say { px: number; ink?: string; weight?: number; align?: CanvasTextAlign; most?: number; track?: number }
/** One line on the baseline y, made smaller to fit. Its width. */
export function say(c: Ctx, text: string, x: number, y: number, o: Say): number {
  let px = o.px
  const set = () => { c.font = `${o.weight ?? 700} ${px}px ${FONT}`; c.letterSpacing = `${(o.track ?? -0.02) * px}px` }
  c.textBaseline = 'alphabetic'
  set()
  while (o.most && px > 22 && c.measureText(text).width > o.most) { px -= 2; set() }
  c.fillStyle = o.ink ?? FG
  c.textAlign = o.align ?? 'left'
  c.fillText(text, x, y)
  const w = c.measureText(text).width
  c.letterSpacing = '0px'
  return w
}
/** A time with small thousandths. */
export function time(c: Ctx, text: string, x: number, y: number, o: Say): void {
  const cut = text.lastIndexOf('.') + 1, big = cut ? text.slice(0, cut) : text, small = cut ? text.slice(cut) : ''
  let px = o.px
  const width = (t: string, p: number) => { c.font = `800 ${p}px ${FONT}`; c.letterSpacing = `${-0.035 * p}px`; return c.measureText(t).width }
  while (o.most && width(big, px) + width(small, px * 0.62) > o.most) px -= 2
  const a = width(big, px), b = width(small, px * 0.62), at = o.align === 'center' ? x - (a + b) / 2 : o.align === 'right' ? x - a - b : x
  say(c, big, at, y, { ...o, px, weight: 800, track: -0.035, align: 'left', most: undefined })
  if (small) { c.globalAlpha = 0.78; say(c, small, at + a, y, { ...o, px: px * 0.62, weight: 800, track: -0.035, align: 'left', most: undefined }); c.globalAlpha = 1 }
}
export function mark(c: Ctx, x: number, y: number): void {
  c.save()
  c.translate(x, y - 34)
  c.scale(1.5, 1.5)
  c.lineWidth = 3
  c.lineCap = 'round'
  for (const [d, ink] of [['M7 23a10 10 0 1 1 18 0', '#ff5a1f'], ['M16 19l5-7', FG]] as const) { c.strokeStyle = ink; c.stroke(new Path2D(d)) }
  c.restore()
  say(c, 'Pacer', x + 56, y, { px: 40, weight: 750 })
}
export function floodlight(c: Ctx, h: number, y: number, ink = '#2a1408'): void {
  c.fillStyle = BG
  c.fillRect(0, 0, W, h)
  const g = c.createRadialGradient(W / 2, y, 0, W / 2, y, 900)
  g.addColorStop(0, ink)
  g.addColorStop(1, '#0b0b0d00')
  c.fillStyle = g
  c.fillRect(0, 0, W, h)
}
export function helmet(c: Ctx, x: number, y: number, w: number, seed: number, ink: string, left: boolean): void {
  const k = w / HELMET_W
  c.save()
  c.translate(x, y)
  if (left) { c.translate(w, 0); c.scale(-1, 1) }
  c.scale(k, k)
  const shell = new Path2D(SHELL)
  c.shadowColor = ink; c.shadowBlur = 60
  c.fillStyle = ink; c.fill(shell)
  c.shadowBlur = 0
  c.save(); c.clip(shell); c.fillStyle = '#f5f5f7'; c.globalAlpha = 0.92; c.fill(new Path2D(stripeOf(seed)))
  const g = c.createLinearGradient(0, 0, 0, HELMET_H); g.addColorStop(0, '#ffffff3a'); g.addColorStop(0.45, '#0000'); g.addColorStop(1, '#0009')
  c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, HELMET_W, HELMET_H); c.restore()
  c.fillStyle = '#0d0d10'; c.fill(new Path2D(VISOR))
  c.fillStyle = '#ffffff33'; c.fill(new Path2D(SHINE))
  c.strokeStyle = '#0008'; c.lineWidth = 2.5; c.lineCap = 'round'; c.stroke(new Path2D(VENTS))
  c.fillStyle = '#0d0d10'; c.beginPath(); c.arc(57, 64, 4.5, 0, 7); c.fill()
  c.restore()
}
/** The line in the box, with its glow; `inkAt`: its colour by the part of the lap, else the heat of its speed. */
export function track(c: Ctx, l: Pick<LapTrace, 'x' | 'y' | 'speed' | 'minSpeed' | 'maxSpeed'>, b: { x: number; y: number; w: number; h: number }, inkAt?: (f: number) => string, width = 13): (f: number) => [number, number] {
  const x0 = Math.min(...l.x), x1 = Math.max(...l.x), y0 = Math.min(...l.y), y1 = Math.max(...l.y), k = Math.min(b.w / (x1 - x0), b.h / (y1 - y0)), n = l.x.length - 1
  const px = (i: number) => b.x + b.w / 2 + (l.x[i]! - (x0 + x1) / 2) * k, py = (i: number) => b.y + b.h / 2 - (l.y[i]! - (y0 + y1) / 2) * k
  c.save()
  c.lineCap = c.lineJoin = 'round'
  for (const [w, blur, alpha] of [[width * 1.1, 46, 0.55], [width, 0, 1]] as const) {
    c.lineWidth = w
    c.globalAlpha = alpha
    let i = 0
    while (i < n) {
      const ink = (j: number) => (inkAt ? inkAt((j + 0.5) / n) : HEAT[Math.round(((l.speed[j]! - l.minSpeed) / (l.maxSpeed - l.minSpeed || 1)) * (HEAT_N - 1))]!), of = ink(i)
      c.strokeStyle = c.shadowColor = of
      c.shadowBlur = blur
      c.beginPath()
      c.moveTo(px(i), py(i))
      do c.lineTo(px(++i), py(i)); while (i < n && ink(i) === of)
      c.stroke()
    }
  }
  c.restore()
  return (f) => { const i = Math.round(f * n); return [px(i), py(i)] }
}
/** A kerb-cut chip; its width. */
export function chip(c: Ctx, text: string, x: number, y: number, ink: string, on = '#140c06', px = 34, align: 'left' | 'center' = 'left'): number {
  c.font = `800 ${px}px ${FONT}`
  const w = c.measureText(text).width + px * 1.4, h = px * 1.7, at = align === 'center' ? x - w / 2 : x
  c.save()
  c.translate(at, y)
  c.transform(1, 0, -0.2126, 1, 0, 0)
  c.fillStyle = ink
  c.beginPath(); c.roundRect(0, 0, w, h, 8); c.fill()
  c.restore()
  say(c, text, at + w / 2 - h * 0.1, y + h * 0.69, { px, ink: on, weight: 800, align: 'center', track: 0 })
  return w
}
