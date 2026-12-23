// WEB-82: the desktop's GPS quality strip under the scrub bar (studio/video_view.py _QualityStrip),
// drawn under the seek bar (seekBar.ts) on a canvas the width of the bar's travel.
//
//   * runs(): `_QualityStrip.runs` — one column per CSS pixel of travel, the column's start second
//     t0 + (t1 - t0) * px / span, each folded WORST-FIRST over the cells it covers (numpy's
//     minimum.reduceat over the per-column start cell, the slice cut at the span's end cell),
//     columns past the strip left empty, equal neighbours merged. The bar's seconds are the
//     picture's (chained media) clock, the clock the cells were graded on (WEB-82.2).
//   * shapes (paintEvent, _hatch): good the full band, moderate its lower half, poor the full band
//     broken by a 3 px diagonal hatch anchored at the canvas origin, not reported a neutral band,
//     no fix a gap. Always drawn when the strip has cells (an all-good recording: a full band).
//   * drawn on a resize or a new strip only — never per frame. Hover: ./qualityTip.ts, lazy.

import type { QualityBar } from '../analysis/quality'
import { HUE } from '../app/format'

export const INK_H = 4 // theme.SPACE_XS
const HATCH_PX = 3

/** `_QualityStrip.runs` with x0 = 0: [x, width, class] per run, in CSS px of travel. */
export function runs(cls: ArrayLike<number>, cellS: number, t0: number, t1: number, span: number): [number, number, number][] {
  const n = cls.length
  if (n === 0 || span <= 0 || t1 <= t0) return []
  const spanS = n * cellS
  const starts = new Float64Array(span), lo = new Int32Array(span)
  for (let i = 0; i < span; i++) {
    starts[i] = t0 + ((t1 - t0) * i) / span
    lo[i] = Math.min(Math.max(Math.trunc(starts[i] / cellS), 0), n - 1)
  }
  const hi = Math.min(Math.max(Math.ceil(t1 / cellS), lo[span - 1] + 1), n)
  const worst = new Int32Array(span)
  for (let i = 0; i < span; i++) {
    const a = lo[i], b = i + 1 < span ? lo[i + 1] : hi
    let w = cls[a]
    for (let k = a + 1; k < b; k++) if (cls[k] < w) w = cls[k]
    worst[i] = starts[i] < 0 || starts[i] >= spanS ? -1 : w
  }
  const out: [number, number, number][] = []
  for (let a = 0; a < span;) {
    let b = a + 1
    while (b < span && worst[b] === worst[a]) b++
    if (worst[a] >= 0) out.push([a, b - a, worst[a]])
    a = b
  }
  return out
}

/** class_colour on the web's tokens (theme ahead / ramp mid / behind / text_dim); null: a gap. */
function colour(cls: number, css: CSSStyleDeclaration): string | null {
  return cls === 3 ? css.getPropertyValue('--faster').trim() || '#26e07a'
    : cls === 2 ? HUE.ramp[1]! // theme.ramp_mid_colour
      : cls === 1 ? css.getPropertyValue('--slower').trim() || '#ff4d4d'
        : cls === 4 ? css.getPropertyValue('--dim').trim() || '#9aa1ad' : null
}

/** WEB-161: the strip on the page, drawn again when the palette is changed. */
let last: Parameters<typeof draw> | null = null
globalThis.addEventListener?.('pacer-units', () => { if (last?.[0].isConnected) draw(...last) })

/** Draw `bar` over [t0, t1] on `cv` (its CSS width = the bar's travel). Returns the runs drawn. */
export function draw(cv: HTMLCanvasElement, bar: QualityBar | null, t0: number, t1: number, width: number): [number, number, number][] {
  last = [cv, bar, t0, t1, width]
  const span = Math.round(width)
  const r = bar ? runs(bar.cls, bar.cellS, t0, t1, span) : []
  cv.hidden = !bar || !bar.cls.length
  const dpr = window.devicePixelRatio || 1
  const W = Math.max(1, Math.round(span * dpr)), H = Math.round(INK_H * dpr)
  if (cv.width !== W) cv.width = W
  if (cv.height !== H) cv.height = H
  const g = cv.getContext('2d')
  if (!g) return r
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, span, INK_H)
  const css = getComputedStyle(cv)
  for (const [x, w, c] of r) {
    const ink = colour(c, css)
    if (!ink) continue
    if (c === 2) {
      const low = INK_H >> 1
      g.fillStyle = ink
      g.fillRect(x, INK_H - low, w, low)
    } else if (c === 1) {
      // the hatch: pixel (i, j) inked unless (i + j) % 3 == 0, anchored at the canvas origin
      g.fillStyle = ink
      for (let j = 0; j < INK_H; j++)
        for (let i = x; i < x + w; i++) if ((i + j) % HATCH_PX) g.fillRect(i, j, 1, 1)
    } else {
      g.fillStyle = ink
      g.fillRect(x, 0, w, INK_H)
    }
  }
  return r
}
