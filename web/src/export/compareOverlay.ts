// The comparison video's burned-in overlay (WEB-97): export_compare.ComparePainter's composition
// (comparePlan.ts compareBoxes) — each pane's lap and its own running clock at the top, its speed at
// the bottom, the gap pill, and one track-position bar along the bottom edge.
// Every size is the desktop's fraction of the PANE's short side; every pill is sized once, from the
// strings this render will draw, so none breathes as the numbers change. The glyphs are the web
// export's (overlay.ts: the system face, tabular digits, a dark halo), as WEB-4 has them.
import { U } from '../app/format'
import { ACCENT, burnt, drawTabular, font, HALO, TEXT } from './overlay'
import { compareBoxes, type Box, type CompareFrame, type CompareGeometry, type ComparePlan } from './comparePlan'

const TEXT_DIM = '#E6EAF0' // EXPORT.text_dim
const tone = (t: 'level' | 'ahead' | 'behind') => (t === 'level' ? TEXT : burnt()[t === 'ahead' ? 0 : 1])
type Ctx = OffscreenCanvasRenderingContext2D

/** The painter of one render: `paint(frame)` draws over the two composited panes. */
export function comparePainter(ctx: Ctx, geo: CompareGeometry, plan: ComparePlan): (f: CompareFrame) => void {
  const sized = compareBoxes(geo, 0, 0, 0) // the heights, before the widths are measured
  const capH = sized.captions[0][3], readH = sized.speeds[0][3], deltaH = sized.delta[3]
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

  const at = compareBoxes(geo, capW, readW, deltaW)

  const pill = ([x, y, w, h]: Box, r: number): void => {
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

  const pane = (k: 0 | 1, caption: string, speed: string): void => {
    const cap = at.captions[k], read = at.speeds[k]
    pill(cap, 8)
    run(capFont, capH * 0.54, caption, cap[0] + capH * PAD, cap[1] + capH / 2, TEXT, (2.2 * capH) / 44)
    pill(read, 9)
    const x = read[0] + readH * READ_PAD
    const w = run(bigFont, readH * 0.74, speed, x, read[1] + readH / 2, TEXT, (2.4 * readH) / 44)
    run(unitFont, readH * 0.34, U.speed, x + w + readGap, read[1] + readH * 0.62, TEXT_DIM, (1.8 * readH) / 44)
  }
  const fill = (color: string, alpha: number, [x, y, w, h]: Box): void => {
    ctx.globalAlpha = alpha / 255
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
    ctx.globalAlpha = 1
  }
  const [sx, sy, sw, sh] = at.seam, [bx, by, bw, bh] = at.bar

  return (f) => {
    ctx.save()
    // the seam: a bright hairline over a wider dark one
    fill(HALO, 200, geo.side ? [sx - sw, sy, sw * 3, sh] : [sx, sy - sh, sw, sh * 3])
    fill(TEXT, 190, at.seam)
    pane(0, f.captionA, f.speedA)
    pane(1, f.captionB, f.speedB)
    // the gap; the prefix names whose sign it is
    pill(at.delta, 8)
    const x = at.delta[0] + deltaH * PAD, cy = at.delta[1] + deltaH / 2
    run(prefixFont, deltaH * 0.34, plan.prefix, x, cy, TEXT_DIM, (1.8 * deltaH) / 44)
    run(deltaFont, deltaH * 0.56, f.delta, x + prefixW + deltaGap, cy, tone(f.tone), (2.6 * deltaH) / 44)
    // how far round the lap BOTH panes are: one bar, because under the lock there is one position (at a pass there is none)
    if (!Number.isNaN(f.fraction)) {
      fill(HALO, 170, at.bar)
      fill(ACCENT, 225, [bx, by, bw * Math.min(Math.max(f.fraction, 0), 1), bh])
    }
    ctx.restore()
  }
}
