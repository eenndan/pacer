// WEB-170: the overlay's two options, off until asked for, in the desktop's look: the Δ bar of its Broadcast style
// (studio/overlay/broadcast.py _bar_image, layout.py) and its export g-dial (gmeter_overlay._paint_dial_export).
import { dialGeom, onDial } from '../analysis/readout'
import { ACCENT, deltaName, deltaTone, drawTabular, font, HALO, TEXT, type OverlayFrame } from './overlay'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Box = [number, number, number, number]
const TEXT_DIM = '#E6EAF0', GLOW = '#FFD34D' // EXPORT.text_dim, accent_bright
const MARGIN = 0.022, GAP = 0.014, BAR_W = 0.36, BAR_H = 0.05, DIAL = 0.26 // of the short side: layout.py, OverlayConfig.gmeter_frac
const LEVEL_S = 0.07
const STRIP_W = 580 / 1080, STRIP_H = 196 / 1080 // what the web's lap strip takes, its Δ line included

const hex = (a: number): string => Math.round(a).toString(16).padStart(2, '0')

/** Where the two sit: the dial top right; the bar top centre or, where the lap strip is in the way (a picture that is
 *  tall, or 4:3), under it, as far as the dial. */
export function moreBoxes(w: number, h: number, dial: boolean): { bar: Box; dial: Box } {
  const u = Math.min(w, h), m = MARGIN * u, gap = GAP * u, d = DIAL * u, bw = BAR_W * u
  const under = (w - bw) / 2 - gap < STRIP_W * u
  return {
    dial: [w - m - d, m, d, d],
    bar: under ? [48 / 1080 * u, STRIP_H * u, w - 48 / 1080 * u - (dial ? m + d + gap : 48 / 1080 * u), BAR_H * u] : [(w - bw) / 2, m, bw, BAR_H * u],
  }
}

/** `lower` (WEB-208): the track and date line stands where the bar would be under the strip. */
export function paintMore(ctx: Ctx, w: number, h: number, frame: OverlayFrame, lower = 0): void {
  const at = moreBoxes(w, h, !!frame.dial), k = Math.min(w, h) / 1080
  if (at.bar[1] > 100 * k) at.bar[1] += lower
  if (frame.bar) paintBar(ctx, at.bar, k, frame, frame.bar)
  if (frame.dial) paintDial(ctx, at.dial, Math.max(0.5, k), frame.dial)
  ctx.globalAlpha = 1
}

export function paintBar(ctx: Ctx, [x, y, w, h]: Box, k: number, frame: OverlayFrame, scale: number): void {
  const lab = h * 0.42, cx = x + w / 2, by = y + lab, bh = h - lab, side = 8 * k
  const box = (X: number, Y: number, W: number, H: number, r: number): void => { ctx.beginPath(); ctx.roundRect(X, Y, W, H, r) }
  box(x - side, y, w + 2 * side, h, 7 * k)
  ctx.fillStyle = HALO + hex(230)
  ctx.fill()
  ctx.strokeStyle = TEXT + hex(55)
  ctx.lineWidth = k
  ctx.stroke()
  box(x + 2 * k, by + k, w - 4 * k, bh - 3 * k, 4 * k)
  ctx.stroke()
  // inside this band the timing cannot tell the Δ from none
  const band = (w / 2) * LEVEL_S / scale
  ctx.fillStyle = TEXT + hex(46)
  ctx.fillRect(cx - band, by + 2 * k, 2 * band, bh - 4 * k)
  ctx.font = font(lab * 0.86)
  const base = by - 0.2 * lab
  drawTabular(ctx, `−${scale} s`, x + 4 * k, base, TEXT_DIM, 1.6 * k)
  drawTabular(ctx, `+${scale} s`, x + w - 4 * k, base, TEXT_DIM, 1.6 * k, 'right')
  drawTabular(ctx, deltaName(frame), cx, base, TEXT, 1.6 * k, 'center')
  const d = Math.round(frame.deltaS! * 100) / 100, long = (w / 2) * Math.max(-1, Math.min(1, d / scale))
  ctx.fillStyle = deltaTone(frame) + hex(235)
  ctx.fillRect(Math.min(cx, cx + long), by + 3 * k, Math.abs(long), bh - 6 * k)
  ctx.fillStyle = TEXT
  ctx.fillRect(cx - 1.2 * k, by + k, 2.4 * k, bh - 2 * k)
}

export function paintDial(ctx: Ctx, [x0, y0, w, h]: Box, k: number, d: NonNullable<OverlayFrame['dial']>): void {
  const [gx, gy, r, band] = dialGeom(w, h), cx = x0 + gx, cy = y0 + gy
  const at = (p: [number, number]): [number, number] => { const [x, y] = onDial(r, p); return [cx + x, cy + y] }
  const pen = (ink: string, a: number, lw: number): void => { ctx.strokeStyle = ink + hex(a); ctx.lineWidth = lw; ctx.stroke() }
  const ring = (R: number): void => { ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7) }
  ring(r / 1.6)
  pen(HALO, 150, 3 * k)
  pen(TEXT, 150, 1.4 * k)
  ring(r)
  pen(HALO, 170, 4.2 * k)
  pen(TEXT, 235, 2.2 * k)
  ctx.beginPath()
  ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r)
  pen(HALO, 130, 2.6 * k)
  pen(TEXT, 130, 1.1 * k)
  if (d.hull.length > 2) { // the grip used on this lap
    ctx.beginPath()
    for (const p of d.hull) ctx.lineTo(...at(p))
    ctx.closePath()
    pen(HALO, 150, 3.4 * k)
    ctx.fillStyle = ACCENT + hex(70)
    ctx.fill()
    pen(ACCENT, 235, 2 * k)
  }
  const n = d.have ? d.trail.length - 1 : 0, wide = Math.max(2, r * 0.028)
  ctx.lineCap = 'round'
  for (const halo of [true, false]) for (let i = 0; i < n; i++) {
    const f = (i + 1) / n, ink = Math.trunc(60 + 175 * f), lw = wide * (0.3 + 0.7 * f)
    ctx.beginPath()
    ctx.moveTo(...at(d.trail[i]!)); ctx.lineTo(...at(d.trail[i + 1]!))
    if (halo) pen(HALO, ink * 0.55, lw * 1.55)
    else pen(TEXT, ink, lw)
  }
  // the inner ring's scale, between the rings on the diagonal
  const mid = (r + r / 1.6) / 2 * Math.SQRT1_2, px = Math.max(8, r * 0.1), big = Math.max(12, r * 0.22)
  ctx.font = font(px, 400)
  drawTabular(ctx, '1.0', cx + mid, cy - mid + 0.365 * px, TEXT, 1.5 * k, 'center')
  if (d.have) {
    const [x, y] = at([d.x, d.y]), g = ctx.createRadialGradient(x, y, 0, x, y, 13 * k)
    g.addColorStop(0, GLOW + hex(235))
    g.addColorStop(0.6, ACCENT + hex(150))
    g.addColorStop(1, ACCENT + '00')
    const dot = (R: number, fill: string | CanvasGradient): void => { ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fillStyle = fill; ctx.fill() }
    dot(13 * k, g)
    dot(4.6 * k, TEXT + hex(250))
    pen(HALO, 220, 1.8 * k)
  }
  ctx.font = font(big)
  drawTabular(ctx, d.text, x0 + w / 2, y0 + h - band / 2 + 0.365 * big, TEXT, 2.2 * k, 'center')
}
