// What every canvas of the app is painted with (WEB-211): the theme's tokens as colours, the plate under a word, the light under a
// line, the Δ's two fills, figures of one width. Read from the page's CSS variables, with the design's own as the fallback.

import { SLOTS } from '../compare/types'
import { HUE } from './format'

/** The theme's tokens as a canvas needs them: resolved colours. */
export interface Ink {
  dark: boolean; bg: string; sf1: string; sf2: string; sf3: string; hair: string; hair2: string; fg: string; fg2: string; fg3: string
  gain: string; loss: string
  /** By slot: SLOTS' ink. */ slots: string[]
  /** Slow to quick. */ speed: string[]
}
const DARK: Record<string, string> = { '--bg': '#0b0b0d', '--sf1': '#141417', '--sf2': '#1d1d21', '--sf3': '#28282e', '--hair': '#ffffff14', '--hair-2': '#ffffff29',
  '--fg': '#f5f5f7', '--fg-2': '#b4b4bd', '--fg-3': '#8b8b96', '--gain': '#2ee27d', '--loss': '#ff5c5c', '--me': '#ff7a1a', '--rival': '#35c8ff', '--third': '#f5f5f7',
  '--fourth': '#ff8ad8', '--v0': '#a83214', '--v1': '#ff5a1f', '--v2': '#ffb45e', '--v3': '#fff3d6' }
const LIGHT: Record<string, string> = { ...DARK, '--bg': '#ffffff', '--sf1': '#f6f6f8', '--sf2': '#ececf0', '--sf3': '#e0e0e6', '--hair': '#0000001a', '--hair-2': '#00000033',
  '--fg': '#111114', '--fg-2': '#55555f', '--fg-3': '#6a6a75', '--gain': '#0a7a3f', '--loss': '#c9201f', '--me': '#b34600', '--rival': '#0070a8', '--third': '#111114',
  '--fourth': '#a3247c', '--v0': '#7a2410', '--v1': '#c2410c', '--v2': '#e08a1e', '--v3': '#f2b84b' }

/** Read once for a still layer, not once a frame. */
export function inkOf(el: Element): Ink {
  const css = getComputedStyle(el), dark = !css.colorScheme.startsWith('light'), own = dark ? DARK : LIGHT
  const v = (name: string): string => css.getPropertyValue(name).trim() || own[name]!
  return {
    dark, bg: v('--bg'), sf1: v('--sf1'), sf2: v('--sf2'), sf3: v('--sf3'), hair: v('--hair'), hair2: v('--hair-2'), fg: v('--fg'), fg2: v('--fg-2'), fg3: v('--fg-3'),
    gain: HUE.cb ? HUE.ahead : v('--gain'), loss: HUE.cb ? HUE.behind : v('--loss'), slots: SLOTS.map((s) => v(s.ink)),
    // On white the ramp's quick end has to be darker than the token, which is near white.
    speed: dark ? ['--v0', '--v1', '--v2', '--v3'].map(v) : ['--v0', '--v1', '--v2', '--v3'].map((k) => LIGHT[k]!),
  }
}

export const FONT = '500 11px ui-sans-serif, -apple-system, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, sans-serif'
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

/** Told when the reader's theme changes. Returns the way to stop. */
export function onTheme(f: () => void): () => void {
  const seen = new MutationObserver(f), mq = matchMedia('(prefers-color-scheme: light)')
  seen.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  mq.addEventListener('change', f)
  return () => { seen.disconnect(); mq.removeEventListener('change', f) }
}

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
/** Over the zero line the lap is slower, under it quicker. */
export function fillDelta(ctx: CanvasRenderingContext2D, l: { x0: number; x1: number }, r: { y: number; h: number }, ink: Pick<Ink, 'gain' | 'loss'>, xy: Float32Array, zero: number): void {
  if (xy.length < 4) return
  const area = under(xy, zero)
  for (const [c, y0, y1] of [[ink.loss, r.y - 3, zero], [ink.gain, r.y + r.h + 3, zero]] as const) {
    ctx.save()
    ctx.beginPath(); ctx.rect(l.x0, Math.min(y0, y1), l.x1 - l.x0, Math.abs(y1 - y0)); ctx.clip()
    shade(ctx, c, y0, y1, 0.5, 0.12, area)
    ctx.restore()
  }
}
