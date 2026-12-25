// What every canvas of the app is painted with (WEB-211): the theme's tokens as colours, the plate under a word, the light under a
// line, the Δ's two fills, figures of one width, on kit/theme.ts's colours.

import { SLOTS } from '../compare/types'
import { TEXT } from '../kit/textSize'
import { colours, FONT as FAMILY } from '../kit/theme'

export { onTheme } from '../kit/theme'

/** The theme's tokens as a canvas needs them: resolved colours. */
export interface Ink {
  dark: boolean; bg: string; sf1: string; sf2: string; sf3: string; hair: string; hair2: string; fg: string; fg2: string; fg3: string
  gain: string; loss: string
  /** By slot: SLOTS' ink. */ slots: string[]
  /** Slow to quick. */ speed: string[]
}
/** Slow to quick. On white the tokens' quick end, near white, would not be seen: every step of either stands out 3 to 1 from its ground. */
const HEAT = { dark: ['#b83a18', '#ff5a1f', '#ffb45e', '#fff3d6'], light: ['#5c1a0b', '#9c2f0a', '#c2560c', '#d07510'] }
/** Read for a still layer, not once a frame. A part of the page that is dark in both themes (data-theme on it) is painted so. */
export function inkOf(el: Element): Ink {
  const of = el.closest<HTMLElement>('[data-theme]')?.dataset.theme === 'light' ? 'light' : 'dark', c = colours(of)
  return {
    dark: of === 'dark', bg: c.bg, sf1: c.sf1, sf2: c.sf2, sf3: c.sf3, hair: c.hair, hair2: c.hair2, fg: c.fg, fg2: c.fg2, fg3: c.fg3,
    gain: c.gain, loss: c.loss, slots: SLOTS.map((s) => c[s.ink.slice(2) as 'me' | 'rival' | 'third' | 'fourth']), speed: HEAT[of],
  }
}

/** `n` steps of the speed ramp, slow to quick. */
export const heatOf = (ink: Ink, n: number): string[] => {
  const a = ink.speed.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)))
  return Array.from({ length: n }, (_, i) => { const t = (i / (n - 1)) * (a.length - 1), k = Math.min(Math.floor(t), a.length - 2); return `rgb(${a[k]!.map((v, c) => Math.round(v + (a[k + 1]![c]! - v) * (t - k))).join(',')})` })
}

export const FONT = `500 ${11 * TEXT}px ${FAMILY}`
export const BOLD = FONT.replace('500', '700')
/** Figures of one width: a canvas has no font-variant-numeric in every browser, so each digit is set in the widest one's room. */
export function figures(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: 'left' | 'right' = 'left'): number {
  const one = Math.max(ctx.measureText('0').width, ctx.measureText('4').width), wide = (c: string): number => (c >= '0' && c <= '9' ? one : ctx.measureText(c).width)
  const total = [...text].reduce((a, c) => a + wide(c), 0)
  let at = align === 'right' ? x - total : x
  const was = ctx.textAlign
  ctx.textAlign = 'center'
  for (const c of text) { const w = wide(c); ctx.fillText(c, at + w / 2, y); at += w }
  ctx.textAlign = was
  return total
}
/** A colour at a part of its strength, whatever way the token was written. */
export function faint(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void): void {
  const was = ctx.globalAlpha
  ctx.globalAlpha = was * alpha
  draw()
  ctx.globalAlpha = was
}
export const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

export function plate(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, w: number, h: number, r = h / 2, alpha = 0.86): void {
  ctx.fillStyle = ink.sf1
  faint(ctx, alpha, () => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill() })
}
/** The area between a line and a level. */
export const under = (xy: Float32Array, y: number): Path2D => {
  const p = new Path2D(), n = xy.length
  p.moveTo(xy[0]!, y)
  for (let i = 0; i < n; i += 2) p.lineTo(xy[i]!, xy[i + 1]!)
  p.lineTo(xy[n - 2]!, y)
  p.closePath()
  return p
}
export function shade(ctx: CanvasRenderingContext2D, colour: string, y0: number, y1: number, a0: number, a1: number, area: Path2D): void {
  // A gradient whose colour is the token's: painted through its own alpha, since a token may be written any way.
  const g = ctx.createLinearGradient(0, y0, 0, y1), with_ = (a: number): string => `color-mix(in srgb, ${colour} ${Math.round(a * 100)}%, transparent)`
  try { g.addColorStop(0, with_(a0)); g.addColorStop(1, with_(a1)); ctx.fillStyle = g; ctx.fill(area) } catch { ctx.fillStyle = colour; faint(ctx, (a0 + a1) / 2, () => ctx.fill(area)) }
}
/** The soft light under the lap that matters. */
export function glow(ctx: CanvasRenderingContext2D, r: { y: number; h: number }, colour: string, xy: Float32Array): void {
  if (xy.length >= 4) shade(ctx, colour, r.y, r.y + r.h, 0.2, 0, under(xy, r.y + r.h))
}
/** Over the zero line the lap is slower, under it quicker. `level`, px: no further from it than this the two are level, and it is filled in neither colour. */
export function fillDelta(ctx: CanvasRenderingContext2D, l: { x0: number; x1: number }, r: { y: number; h: number }, ink: Pick<Ink, 'gain' | 'loss'>, xy: Float32Array, zero: number, level = 0): void {
  if (xy.length < 4) return
  const area = under(xy, zero)
  for (const [c, y0, y1] of [[ink.loss, r.y - 3, zero], [ink.gain, r.y + r.h + 3, zero]] as const) {
    ctx.save()
    ctx.beginPath(); ctx.rect(l.x0, y0 < y1 ? y0 : zero + level, l.x1 - l.x0, Math.max(0, Math.abs(y1 - y0) - level)); ctx.clip()
    shade(ctx, c, y0, y1, 0.5, 0.12, area)
    ctx.restore()
  }
}
