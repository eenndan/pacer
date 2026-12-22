// The comparison video's burned-in overlay (WEB-97): export_compare.ComparePainter's stacked
// composition — each pane's lap and its own running clock top-left, its speed bottom-left, the gap
// pill ON the seam (it belongs to neither pane), and one track-position bar along the bottom edge.
// Every size is the desktop's fraction of the PANE's short side; every pill is sized once, from the
// strings this render will draw, so none breathes as the numbers change. The glyphs are the web
// export's (overlay.ts: the system face, tabular digits, a dark halo), as WEB-4 has them.
import { U } from '../app/format'
import { ACCENT, AHEAD, BEHIND, drawTabular, font, HALO, TEXT } from './overlay'
import type { CompareFrame, CompareGeometry, ComparePlan } from './comparePlan'

const TEXT_DIM = '#E6EAF0' // EXPORT.text_dim
const TONE = { level: TEXT, ahead: AHEAD, behind: BEHIND }
type Ctx = OffscreenCanvasRenderingContext2D

/** The painter of one render: `paint(frame)` draws over the two composited panes. */
export function comparePainter(ctx: Ctx, geo: CompareGeometry, plan: ComparePlan): (f: CompareFrame) => void {
  const { outW, outH, paneW, paneH } = geo
  const unit = Math.min(paneW, paneH)
  const margin = unit * 0.024, capH = unit * 0.042, readH = unit * 0.04, deltaH = unit * 0.062
  const barH = Math.max(1, unit * 0.009)
  const PAD = 0.34, READ_PAD = 0.26
  const capFont = font(capH * 0.54), bigFont = font(readH * 0.74), unitFont = font(readH * 0.34)
  const prefixFont = font(deltaH * 0.34), deltaFont = font(deltaH * 0.56)

  // Widths as drawTabular lays them out, each character measured once per font.
  const widest = (f: string, texts: Iterable<string>): number => {
    ctx.font = f
    const seen = new Map<string, number>()
    let cell = 0, max = 0
    for (let d = 0; d <= 9; d++) cell = Math.max(cell, ctx.measureText(String(d)).width)
    for (const t of new Set(texts)) {
      let w = 0
      for (const ch of t) {
        if (!seen.has(ch)) seen.set(ch, ch >= '0' && ch <= '9' ? cell : ctx.measureText(ch).width)
        w += seen.get(ch)!
      }
      max = Math.max(max, w)
    }
    return max
  }
  const all = (pick: (f: CompareFrame) => string[]) => plan.frames.flatMap(pick)
  const capW = 2 * capH * PAD + widest(capFont, all((f) => [f.captionA, f.captionB]))
  const readGap = (4 * readH) / 44
  const readW = 2 * readH * READ_PAD + widest(bigFont, all((f) => [f.speedA, f.speedB])) + readGap + widest(unitFont, [U.speed])
  const prefixW = widest(prefixFont, [plan.prefix]), deltaGap = (10 * deltaH) / 44
  const deltaW = 2 * deltaH * PAD + prefixW + deltaGap + widest(deltaFont, all((f) => [f.delta]))

  const pill = (x: number, y: number, w: number, h: number, r: number): void => {
    const k = h / 44
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r * k)
    ctx.globalAlpha = 165 / 255
    ctx.fillStyle = HALO
    ctx.fill()
    ctx.globalAlpha = 55 / 255
    ctx.strokeStyle = TEXT
    ctx.lineWidth = k
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  /** One run, vertically centred on `cy` (Inter's ascent − descent over two, 0.365 em). */
  const run = (f: string, em: number, text: string, x: number, cy: number, color: string, halo: number): number => {
    ctx.font = f
    return drawTabular(ctx, text, x, cy + 0.365 * em, color, halo)
  }

  const pane = (y0: number, caption: string, speed: string): void => {
    const y = y0 + margin
    pill(margin, y, capW, capH, 8)
    run(capFont, capH * 0.54, caption, margin + capH * PAD, y + capH / 2, TEXT, (2.2 * capH) / 44)
    const ry = y0 + paneH - margin - readH
    pill(margin, ry, readW, readH, 9)
    const x = margin + readH * READ_PAD
    const w = run(bigFont, readH * 0.74, speed, x, ry + readH / 2, TEXT, (2.4 * readH) / 44)
    run(unitFont, readH * 0.34, U.speed, x + w + readGap, ry + readH * 0.62, TEXT_DIM, (1.8 * readH) / 44)
  }

  return (f) => {
    ctx.save()
    // the seam: a bright hairline over a wider dark one
    const line = Math.max(1, unit * 0.0022)
    ctx.globalAlpha = 200 / 255
    ctx.fillStyle = HALO
    ctx.fillRect(0, paneH - line * 1.5, outW, line * 3)
    ctx.globalAlpha = 190 / 255
    ctx.fillStyle = TEXT
    ctx.fillRect(0, paneH - line / 2, outW, line)
    ctx.globalAlpha = 1
    pane(0, f.captionA, f.speedA)
    pane(paneH, f.captionB, f.speedB)
    // the gap, on the seam; the prefix names whose sign it is
    const x = (outW - deltaW) / 2
    pill(x, paneH - deltaH / 2, deltaW, deltaH, 8)
    run(prefixFont, deltaH * 0.34, plan.prefix, x + deltaH * PAD, paneH, TEXT_DIM, (1.8 * deltaH) / 44)
    run(deltaFont, deltaH * 0.56, f.delta, x + deltaH * PAD + prefixW + deltaGap, paneH, TONE[f.tone], (2.6 * deltaH) / 44)
    // how far round the lap BOTH panes are: one bar, because under the lock there is one position
    ctx.globalAlpha = 170 / 255
    ctx.fillStyle = HALO
    ctx.fillRect(0, outH - barH, outW, barH)
    ctx.globalAlpha = 225 / 255
    ctx.fillStyle = ACCENT
    ctx.fillRect(0, outH - barH, outW * Math.min(Math.max(f.fraction, 0), 1), barH)
    ctx.restore()
  }
}
