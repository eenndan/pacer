// WEB-93: the HTML report drawn and saved (the page half of ./reportDoc.ts): the track map
// (960 × 600) and the Speed · Δ chart (960 × 480) on Canvas 2D from their models, the lap card and
// the lap strip through ./reportFigures.ts's layouts, every figure a PNG inside the page, and the
// page written where the user said. Nothing leaves the machine.
//
// One figure per task, the PNG encoded by toBlob and turned into base64 by FileReader, so the page
// is never held for long. A figure whose drawing throws keeps its section with the desktop's note;
// a card or strip that throws is left out (report_lapstrip_png's rule).
//
// A lazy chunk of its own, fetched on the first click of Save session report…

import type { Session } from '../contracts'
import { interp } from './lag'
import { rainbowColors } from './mapLine'
import { pyFixed } from './ideal'
import { reportInput, type ReportInput } from './report'
import { reportHtmlInput } from './reportHtml'
import { pbMark } from '../store/pbMark'
import { canvasMetrics, CARD_H, CARD_W, cardData, cardOps, finishGeometry, FIGURE_COLOURS as C, paintOps, stripData, stripOffered, stripOps, thumbOps } from './reportFigures'
import { CHART_H, CHART_W, chartModel, FIGURE_FAILED_NOTE, MAP_H, MAP_W, mapModel, reportPage, type ChartModel, type Figure, type MapModel } from './reportDoc'

type Ctx = CanvasRenderingContext2D
const FONT = 'Inter, -apple-system, "Segoe UI", system-ui, sans-serif'
/** theme.CHART_SERIES with the dash of each identity slot; the best lap is C.best, solid. */
const SERIES: [string, number[]][] = [[C.accent, []], ['#5BC8E0', [5, 3]], ['#B794F6', [1, 2]], ['#7FA8F5', [5, 2, 1, 2]], ['#E89B6B', []], ['#9FD66B', [5, 3]]]
/** theme.MAP_BRAKE_COLOR; map_view.CORNER_LEFT_COLOR / CORNER_RIGHT_COLOR at CORNER_DOT_ALPHA */
const BRAKE = '#8A5CFF', LEFT = '#5BC8E0AA', RIGHT = '#E89B6BAA'

/** map_view.FINISH_CLEAR_PX */
const FINISH_CLEAR_PX = 20

const surface = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  // Drawn in memory, not on the GPU: every canvas here is read straight back, and the first readback
  // in a fresh browser held the page while the GPU process warmed up.
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2D canvas')
  return [c, ctx]
}
const poly = (ctx: Ctx, x: ArrayLike<number>, y: ArrayLike<number>, a = 0, b = x.length - 1) => {
  ctx.beginPath()
  for (let i = a; i <= b; i++) ctx.lineTo(x[i]!, y[i]!)
}
const brakeGlyph = (ctx: Ctx, x: number, y: number, r: number) => {
  ctx.beginPath(); ctx.moveTo(x - r, y - r * 0.8); ctx.lineTo(x + r, y - r * 0.8); ctx.lineTo(x, y + r); ctx.closePath()
  ctx.fillStyle = BRAKE; ctx.fill(); ctx.setLineDash([]); ctx.strokeStyle = C.canvas; ctx.lineWidth = 1; ctx.stroke()
}
/** Ticks at 1, 2 or 5 × 10^k inside [lo, hi], about `n` of them. */
const ticks = (lo: number, hi: number, n: number): [number[], number] => {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((v) => v >= raw)!
  const out: number[] = []
  for (let k = Math.ceil(lo / step); k * step <= hi; k++) out.push(k * step || 0)
  return [out, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))]
}

export function paintChart(ctx: Ctx, m: ChartModel) {
  const L = 66, R = CHART_W - 14, B = CHART_H - 42
  ctx.fillStyle = C.canvas; ctx.fillRect(0, 0, CHART_W, CHART_H)
  ctx.font = `12px ${FONT}`; ctx.textBaseline = 'middle'
  const colour = m.curves.map((c, i): [string, number[]] => (c.best ? [C.best, []] : SERIES[i % SERIES.length]!))
  // the legend in rows of its own above the plot: the desktop's sits inside it and widens the range
  let lx = L, ly = 16
  const entry = (name: string, swatch: (x: number, y: number) => void) => {
    const w = 26 + ctx.measureText(name).width
    if (lx > L && lx + w > R) { lx = L; ly += 18 }
    swatch(lx, ly)
    ctx.fillStyle = C.text_dim; ctx.textAlign = 'left'; ctx.fillText(name, lx + 26, ly)
    lx += w + 20
  }
  m.speedLegend.forEach((name, i) => entry(name, (x, y) => {
    if (i < m.curves.length) { ctx.strokeStyle = colour[i]![0]; ctx.setLineDash(colour[i]![1]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 20, y); ctx.stroke(); ctx.setLineDash([]) }
    else { ctx.fillStyle = name === 'coasting' ? C.text_muted + '80' : (name.endsWith('quicker here') ? C.ahead : C.behind) + 'A0'; ctx.fillRect(x + 4, y - 5, 12, 10) }
  }))
  if (m.brakes.some((b) => b.x.length)) entry('brake point', (x, y) => brakeGlyph(ctx, x + 10, y, 5))
  const T = ly + 30, mid = m.dr ? T + (B - T - 26) * 0.6 : B
  const X = (v: number) => L + ((v - m.xr[0]) / (m.xr[1] - m.xr[0])) * (R - L)
  const pane = (t: number, b: number, [lo, hi]: [number, number], title: string, n: number) => {
    const Y = (v: number) => b - ((v - lo) / (hi - lo)) * (b - t), [ys, d] = ticks(lo, hi, n)
    ctx.lineWidth = 1; ctx.setLineDash([]); ctx.strokeStyle = C.border
    ctx.textAlign = 'right'; ctx.fillStyle = C.text_muted
    for (const v of ys) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(R, Y(v)); ctx.stroke(); ctx.fillText(pyFixed(v, d), L - 6, Y(v)) }
    ctx.save(); ctx.translate(14, (t + b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.fillStyle = C.text_dim; ctx.fillText(title, 0, 0); ctx.restore()
    ctx.setLineDash([2, 4])
    for (const [, x] of m.corners) { ctx.beginPath(); ctx.moveTo(X(x), t); ctx.lineTo(X(x), b); ctx.stroke() }
    ctx.setLineDash([6, 4]); ctx.strokeStyle = C.text_muted
    for (const [, x] of m.sectors) { ctx.beginPath(); ctx.moveTo(X(x), t); ctx.lineTo(X(x), b); ctx.stroke() }
    ctx.setLineDash([])
    return Y
  }
  const inside = (t: number, b: number, draw: () => void) => { ctx.save(); ctx.beginPath(); ctx.rect(L, t, R - L, b - t); ctx.clip(); draw(); ctx.restore() }
  const line = (k: number, y: Float64Array, Y: (v: number) => number) => {
    ctx.strokeStyle = colour[k]![0]; ctx.setLineDash(colour[k]![1]); ctx.lineWidth = 2; ctx.lineJoin = 'round'
    poly(ctx, m.curves[k]!.x.map(X), y.map(Y)); ctx.stroke(); ctx.setLineDash([])
  }
  const Y = pane(T, mid, m.yr, m.axes.speed, 5)
  ctx.textAlign = 'center'; ctx.fillStyle = C.text_dim
  for (const [name, x] of m.corners) ctx.fillText(name, X(x), T - 8)
  ctx.fillStyle = C.text_muted
  for (const [name, x] of m.sectors) ctx.fillText(name, X(x), T - 8)
  inside(T, mid, () => {
    ctx.fillStyle = C.text_muted + '26'
    for (const [a, b] of m.coasts) ctx.fillRect(X(a), T, X(b) - X(a), mid - T)
    if (m.gain) {
      const { sign } = m.gain, [a, b] = m.curves as [ChartModel['curves'][0], ChartModel['curves'][0]]
      for (let i = 0; i < sign.length; i++) {
        if (!sign[i]) continue
        let j = i
        while (j + 1 < sign.length && sign[j + 1] === sign[i]) j++
        ctx.beginPath()
        for (let k = i; k <= j; k++) ctx.lineTo(X(a.x[k]!), Y(a.v[k]!))
        for (let k = j; k >= i; k--) ctx.lineTo(X(b.x[k]!), Y(b.v[k]!))
        ctx.closePath(); ctx.fillStyle = (sign[i]! > 0 ? C.ahead : C.behind) + '6E'; ctx.fill()
        i = j
      }
    }
    for (let k = m.curves.length - 1; k >= 0; k--) line(k, m.curves[k]!.v, Y)
    for (const b of m.brakes) {
      const c = m.curves.find((q) => q.n === b.n)!, v = interp(b.x, c.x, c.v)
      b.x.forEach((x, i) => brakeGlyph(ctx, X(x), Y(v[i]!), 5))
    }
  })
  if (m.dr) {
    const top = mid + 26, D = pane(top, B, m.dr, m.axes.delta, 4)
    ctx.strokeStyle = C.text_muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, D(0)); ctx.lineTo(R, D(0)); ctx.stroke()
    inside(top, B, () => { for (let k = m.curves.length - 1; k >= 0; k--) if (m.curves[k]!.dy) line(k, m.curves[k]!.dy!, D) })
    ctx.textAlign = 'left'; ctx.fillStyle = C.text_dim
    if (m.deltaLegend[0]) ctx.fillText(m.deltaLegend[0], L, top - 12)
  }
  ctx.textAlign = 'center'; ctx.fillStyle = C.text_muted
  for (const v of ticks(m.xr[0], m.xr[1], 10)[0]) ctx.fillText(pyFixed(v, 0), X(v), B + 12)
  ctx.fillStyle = C.text_dim; ctx.fillText(m.axes.x, (L + R) / 2, CHART_H - 12)
}

export function paintMap(ctx: Ctx, m: MapModel, s: Session) {
  ctx.fillStyle = C.canvas; ctx.fillRect(0, 0, MAP_W, MAP_H)
  ctx.lineJoin = ctx.lineCap = 'round'; ctx.textBaseline = 'middle'
  // map_view._fit_view: 2% and 12 px round the content; the key and the colour bar get a row below it
  const foot = 40, [x0, x1, y0, y1] = m.box, dx = Math.max(x1 - x0, 1), dy = Math.max(y1 - y0, 1)
  const k = Math.min((MAP_W - 24) / (dx * 1.04), (MAP_H - foot - 24) / (dy * 1.04))
  const X = (v: number) => MAP_W / 2 + (v - (x0 + x1) / 2) * k, Y = (v: number) => (MAP_H - foot) / 2 - (v - (y0 + y1) / 2) * k
  ctx.strokeStyle = C.text_muted; ctx.lineWidth = 1
  poly(ctx, s.x.map(X), s.y.map(Y)); ctx.stroke()
  const px = m.line.x.map(X), py = m.line.y.map(Y), n = px.length, lit = m.colour?.kind === 'painted' ? m.colour : null, ramp = rainbowColors()
  ctx.strokeStyle = C.canvas; ctx.lineWidth = 9; poly(ctx, px, py); ctx.stroke()
  ctx.strokeStyle = C.accent; ctx.lineWidth = 6
  if (!lit) { poly(ctx, px, py); ctx.stroke() }
  else for (let i = 0; i < n - 1; i++) {
    const id = lit.ids[i]!
    if (id < 0) continue
    let j = i
    while (j + 1 < n - 1 && lit.ids[j + 1] === id) j++
    ctx.strokeStyle = ramp[id]!; poly(ctx, px, py, i, j + 1); ctx.stroke()
    i = j
  }
  ctx.lineCap = 'butt'
  const taken: [number, number][] = []
  for (const [bx1, by1] of m.brakes) { brakeGlyph(ctx, X(bx1), Y(by1), 7); taken.push([X(bx1), Y(by1)]) }
  // the start/finish mark: the chequered bar across the line and the arrow the way the laps run, over
  // the brake glyphs and under the labels, which keep FINISH_CLEAR_PX off it (map_view._FinishMark)
  const fin = m.finish && [X(m.finish[0]), Y(m.finish[1])] as const
  if (m.finish && fin) {
    const g = finishGeometry(m.finish[2], m.finish[3])
    const shape = (q: [number, number][], c: string) => {
      ctx.beginPath(); for (const [x, y] of q) ctx.lineTo(fin[0] + x, fin[1] + y)
      ctx.closePath(); ctx.fillStyle = c; ctx.fill()
    }
    shape(g.backing, C.canvas)
    for (const q of g.squares) shape(q, C.text)
    shape(g.arrow, C.text); ctx.strokeStyle = C.canvas; ctx.lineWidth = 1; ctx.stroke()
  }
  const list = s.corners?.list ?? []
  for (const c of list) {
    ctx.beginPath(); ctx.arc(X(c.x), Y(c.y), 3.5, 0, 7); ctx.fillStyle = c.direction === 'left' ? LEFT : RIGHT; ctx.fill()
    ctx.strokeStyle = C.canvas; ctx.lineWidth = 1; ctx.stroke()
  }
  ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'center'
  for (const c of list) {
    // the nearest of 16 directions × 4 distances clear of the line, the glyphs and the other labels
    const cx = X(c.x), cy = Y(c.y)
    let at = [cx, cy - 20], cost = Infinity
    for (const r of [20, 26, 34, 44]) for (let q = 0; q < 16; q++) {
      const tx = cx + r * Math.cos((q * Math.PI) / 8), ty = cy + r * Math.sin((q * Math.PI) / 8)
      if (tx < 14 || tx > MAP_W - 14 || ty < 12 || ty > MAP_H - foot - 8) continue
      let v = r / 20
      for (let i = 0; i < n; i++) if (Math.abs(px[i]! - tx) < 17 && Math.abs(py[i]! - ty) < 14) v += 1
      for (const [ox, oy] of taken) if (Math.abs(ox - tx) < 28 && Math.abs(oy - ty) < 20) v += 20
      if (fin && Math.abs(fin[0] - tx) < 14 + FINISH_CLEAR_PX && Math.abs(fin[1] - ty) < 9 + FINISH_CLEAR_PX) v += 20
      if (v < cost) { cost = v; at = [tx, ty] }
    }
    taken.push(at as [number, number])
    const w = ctx.measureText(`C${c.n}`).width + 8
    ctx.fillStyle = C.surface + 'BE'; ctx.fillRect(at[0]! - w / 2, at[1]! - 9, w, 18)
    ctx.fillStyle = C.text; ctx.fillText(`C${c.n}`, at[0]!, at[1]!)
  }
  ctx.font = `12px ${FONT}`; ctx.textAlign = 'left'
  const y = MAP_H - 20
  let x = 16
  ctx.fillStyle = C.text; ctx.fillText('Map key', x, y); x += ctx.measureText('Map key').width + 16
  for (const row of m.key) {
    if (row === 'Brake point') brakeGlyph(ctx, x + 6, y, 5)
    else for (const [q, c] of [LEFT, RIGHT].entries()) { ctx.beginPath(); ctx.arc(x + 2 + q * 9, y, 3.5, 0, 7); ctx.fillStyle = c; ctx.fill() }
    ctx.fillStyle = C.text_dim; ctx.fillText(row, x + 18, y); x += 18 + ctx.measureText(row).width + 16
  }
  if (lit) {
    const w = 180, hi = MAP_W - 16 - ctx.measureText(m.hi).width, bar = hi - 10 - w, g = ctx.createLinearGradient(bar, 0, bar + w, 0)
    ramp.forEach((c, i) => g.addColorStop(i / (ramp.length - 1), c))
    ctx.fillStyle = g; ctx.fillRect(bar, y - 4, w, 8)
    ctx.fillStyle = C.text_dim; ctx.fillText(m.hi, hi, y); ctx.textAlign = 'right'; ctx.fillText(m.lo, bar - 10, y)
  }
}

const base64 = (canvas: HTMLCanvasElement) => new Promise<string>((ok, no) => canvas.toBlob((b) => {
  if (!b) { no(new Error('no PNG')); return }
  const r = new FileReader()
  r.onload = () => ok((r.result as string).slice((r.result as string).indexOf(',') + 1))
  r.onerror = () => no(r.error)
  r.readAsDataURL(b)
}, 'image/png'))
/** Lets the page paint and answer input between two figures. */
const breathe = () => new Promise((r) => setTimeout(r))

async function draw(w: number, h: number, paint: (ctx: Ctx) => void): Promise<string> {
  await breathe()
  const [c, ctx] = surface(w, h)
  paint(ctx)
  return base64(c)
}
async function figure(title: string, make: () => { title: string; caption: string; w: number; h: number; paint: (ctx: Ctx) => void } | null): Promise<Figure> {
  try {
    await breathe()
    const f = make()
    if (!f) throw new Error('no model')
    return { title: f.title, caption: f.caption, width: f.w, png: await draw(f.w, f.h, f.paint) }
  } catch (e) {
    console.warn(`report figure "${title}" could not be drawn; the report goes without it`, e)
    return { title, caption: FIGURE_FAILED_NOTE, width: 0, png: null }
  }
}
const optional = async (what: string, make: () => Promise<string | null>) => {
  try { return await make() } catch (e) { console.warn(`the report goes without its ${what}`, e); return null }
}

function thumb(s: Session, i: ReportInput, ctx: Ctx): HTMLCanvasElement | null {
  const d = cardData(s, i), t = thumbOps(s, d, canvasMetrics(ctx))
  if (!t) return null
  // paintOps clears to the card's canvas colour first, but the desktop's thumbnail is transparent
  // over the plate: replay it on the plate's own colour
  const [c, g] = surface(t.w, t.h)
  paintOps(g, [{ op: 'rect', g: [0, 0, t.w, t.h], pen: null, brush: [C.surface, 1, 'solid'] }, ...t.ops])
  return c
}

/** The last report's PB mark, beside its other facts for the edge cases. */
let pbShown = ''
/** The whole page. Null where the desktop greys the action out (no valid lap). */
export async function buildReport(s: Session, demo: boolean): Promise<string | null> {
  const i = reportInput(s, demo), h = reportHtmlInput(s, i)
  if (!i || !h) return null
  await document.fonts?.ready
  pbShown = demo ? '' : await pbMark(s)
  const d = cardData(s, i, pbShown)
  const card = s.track.provisional ? null : await optional('lap card', () => draw(CARD_W, CARD_H, (ctx) => {
    const map = thumb(s, i, ctx)
    paintOps(ctx, cardOps(d, map && [map.width, map.height], canvasMetrics(ctx)), map ?? undefined)
  }))
  const figures = [
    await figure('Track map', () => { const m = mapModel(s); return m && { title: 'Track map', caption: m.caption, w: MAP_W, h: MAP_H, paint: (c) => paintMap(c, m, s) } }),
    await figure('Speed · Δ', () => { const m = chartModel(s); return m && { title: m.title, caption: m.caption, w: CHART_W, h: CHART_H, paint: (c) => paintChart(c, m) } }),
  ]
  const strip = await optional('lap strip', async () => {
    const sd = stripData(s, d)
    return stripOffered(sd) ? draw(CARD_W, CARD_H, (ctx) => paintOps(ctx, stripOps(sd, canvasMetrics(ctx)))) : null
  })
  await breathe()
  return reportPage(h, card, figures, strip)
}

/** Builds the page and writes it to `to` (or downloads it as `name`); the status line's words. */
export async function saveReport(s: Session, demo: boolean, name: string, to: FileSystemFileHandle | null): Promise<string> {
  const t0 = performance.now()
  // A picked new file exists, empty, before anything is written: a report that fails takes it away.
  const undo = async () => {
    const h = to as (FileSystemFileHandle & { remove?: () => Promise<void> }) | null
    try { if (h?.remove && (await h.getFile()).size === 0) await h.remove() } catch { /* it stays, empty */ }
  }
  let page: string | null = null
  try {
    page = await buildReport(s, demo)
    if (!page) throw new Error('no valid lap')
  } catch (e) {
    console.warn('the session report could not be built', e)
    await undo()
    return `export failed: ${(e as Error).name}`
  }
  const blob = new Blob([page], { type: 'text/html' }), file = to?.name ?? name
  if (to) {
    try {
      const w = await to.createWritable()
      try { await w.write(blob); await w.close() } catch (e) { await w.abort().catch(() => {}); throw e }
    } catch (e) {
      await undo()
      return `export failed: ${file} — ${(e as Error).message}`
    }
  } else {
    const a = document.createElement('a'), url = URL.createObjectURL(blob)
    a.href = url; a.download = name
    document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  ;(window as { __pacerReportDoc?: object }).__pacerReportDoc = { ms: performance.now() - t0, bytes: blob.size, pb: pbShown }
  return `exported ${file}`
}
