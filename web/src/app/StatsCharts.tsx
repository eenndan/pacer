// WEB-67: the desktop Stats page's three charts on Canvas 2D, a lazy chunk the Stats panel loads
// when the Pace or Session tab shows: the PACE trend sparkline (under the PACE table), and on the
// Session tab, between SPEED · G and DRIVING as on the desktop page, the DISTRIBUTIONS band charts
// and the g-g friction circle. Every value drawn comes from analysis/statsCharts.ts (proven equal
// to the desktop by check.mjs); this module only lays it out, in the desktop's proportions
// (stats_panel.SPARK_HEIGHT / SPARK_AXIS_W, BAND_HEIGHT / BAND_AXIS_W / BAND_PX_PER_BAND, GG_HEIGHT)
// and colours (theme: the dim curve, the best-lap hue, the identity amber at alpha 90, the
// border-hued rings), crisp at any devicePixelRatio. Each canvas is role="img" with an aria-label
// that says what it shows in words and numbers.
//
// The data is built on the main thread, once per Session object (the late message brings a new
// one), and drawn on open and on resize only: none of the three reads the selected lap, so a lap
// click redraws nothing. window.__pacerStatsCharts counts builds and draws and their milliseconds
// for scripts/edge-cases.mjs.

import { TEXT } from '../kit/textSize'
import { Heading } from './statsParts'
import { useEffect, useMemo, useRef } from 'preact/hooks'
import type { Session } from '../contracts'
import { observeCanvasSize, type CanvasSize } from './canvas'
import { HUE } from './format'
import { bandsChart, BAND_BAR_FRAC, chartsInput, ggChart, sparkChart, GG_AXIS_X, GG_AXIS_Y,
  type BandChart, type ChartsInput, type GG, type Spark } from '../analysis/statsCharts'

type Stat = { n: number; ms: number; last: number }
declare global {
  interface Window { __pacerStatsCharts?: Record<string, Stat> }
}

function tally(name: string, ms: number) {
  const all = (window.__pacerStatsCharts ??= {})
  const s = (all[name] ??= { n: 0, ms: 0, last: 0 })
  s.n++; s.ms += ms; s.last = ms
}

/** Time a pure build: the input once per Session, each chart's data once per Session (and `unit`). */
const inputs = new WeakMap<Session['laps'], ChartsInput>()
function useData<T>(s: Session, name: string, f: (p: ChartsInput) => T, unit?: boolean): T {
  return useMemo(() => {
    const t0 = performance.now()
    let p = inputs.get(s.laps)
    if (!p) { p = chartsInput(s); inputs.set(s.laps, p) }
    const out = f(p)
    tally(`${name}-build`, performance.now() - t0)
    return out
  }, [s.laps, unit])
}

interface Ink { fg: string; dim: string; muted: string; line: string; acc: string; bg: string; faster: string; slower: string }
function ink(el: Element): Ink {
  const cs = getComputedStyle(el)
  const v = (k: string, d: string) => cs.getPropertyValue(k).trim() || d
  return { fg: v('--fg', '#dde1e8'), dim: v('--dim', '#9aa1ad'), muted: '#6b7280', line: v('--line', '#2d323c'),
    acc: v('--acc', '#ffb21e'), bg: v('--bg', '#15181e'), faster: v('--faster', '#26e07a'), slower: v('--slower', '#ff4d4d') }
}

const FONT = `${10 * TEXT}px ui-monospace, SFMono-Regular, Menlo, monospace`
const px = (v: number) => Math.round(v) + 0.5       // a 1 px line on the device grid at dpr 1

/** A canvas kept at its CSS size × dpr, `draw` re-run on a size or data change and timed. */
function useCanvas(name: string, data: unknown, draw: (ctx: CanvasRenderingContext2D, z: CanvasSize, k: Ink) => void) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv || !data) return
    return observeCanvasSize(cv, (z) => {
      const t0 = performance.now()
      const ctx = cv.getContext('2d')
      if (!ctx || !z.w || !z.h) return
      ctx.setTransform(z.dpr, 0, 0, z.dpr, 0, 0)
      ctx.clearRect(0, 0, z.w, z.h)
      ctx.font = FONT
      draw(ctx, z, ink(cv))
      tally(name, performance.now() - t0)
    })
  }, [data, HUE.cb])
  return ref
}

/** Linear map of [a, b] onto [p, q]. */
const lin = (a: number, b: number, p: number, q: number) => (v: number) => p + ((v - a) / (b - a || 1)) * (q - p)

function axes(ctx: CanvasRenderingContext2D, k: Ink, left: number, bottom: number, right: number, top: number) {
  ctx.strokeStyle = k.line
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(px(left), top); ctx.lineTo(px(left), px(bottom)); ctx.lineTo(right, px(bottom))
  ctx.stroke()
}

function ticksY(ctx: CanvasRenderingContext2D, k: Ink, ticks: [number, string][], left: number, Y: (v: number) => number) {
  ctx.fillStyle = k.dim; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'
  ctx.strokeStyle = k.line
  for (const [v, s] of ticks) {
    const y = px(Y(v))
    ctx.beginPath(); ctx.moveTo(left - 3, y); ctx.lineTo(left, y); ctx.stroke()
    ctx.fillText(s, left - 5, y)
  }
}

function ticksX(ctx: CanvasRenderingContext2D, k: Ink, ticks: [number, string][], bottom: number, X: (v: number) => number, w: number) {
  ctx.fillStyle = k.dim; ctx.textBaseline = 'top'; ctx.strokeStyle = k.line
  for (const [v, s] of ticks) {
    const x = px(X(v))
    ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x, bottom + 3); ctx.stroke()
    const half = ctx.measureText(s).width / 2
    ctx.textAlign = 'center'
    ctx.fillText(s, Math.min(Math.max(x, half), w - half), bottom + 5)
  }
}

// ------------------------------------------------------------------ PACE sparkline
const SPARK_H = 73 + 23 * TEXT, SPARK_AXIS_W = 58 * TEXT, SPARK_AXIS_H = 23 * TEXT, SPARK_PX_PER_LAP = 24, MEASURE = 440

function drawSpark(sp: Spark) {
  return (ctx: CanvasRenderingContext2D, z: CanvasSize, k: Ink) => {
    const left = SPARK_AXIS_W, bottom = z.h - SPARK_AXIS_H, right = z.w - 6, top = 4
    const X = lin(sp.x[0], sp.x[1], left, right), Y = lin(sp.y[0], sp.y[1], bottom, top)
    axes(ctx, k, left, bottom, right, top)
    ticksY(ctx, k, sp.yTicks, left, Y)
    ticksX(ctx, k, sp.xTicks, bottom, X, z.w)
    ctx.save(); ctx.beginPath(); ctx.rect(left, 0, right - left, bottom); ctx.clip()
    ctx.strokeStyle = k.faster; ctx.setLineDash([4, 3])       // the session best, the floor
    ctx.beginPath(); ctx.moveTo(left, px(Y(sp.lo))); ctx.lineTo(right, px(Y(sp.lo))); ctx.stroke()
    ctx.setLineDash([])
    ctx.strokeStyle = k.dim; ctx.lineJoin = 'round'
    ctx.beginPath()
    sp.laps.forEach((n, i) => (i ? ctx.lineTo(X(n), Y(sp.times[i]!)) : ctx.moveTo(X(n), Y(sp.times[i]!))))
    ctx.stroke()
    ctx.fillStyle = k.muted
    sp.laps.forEach((n, i) => { if (!sp.pb[i]) { ctx.beginPath(); ctx.arc(X(n), Y(sp.times[i]!), 2, 0, 2 * Math.PI); ctx.fill() } })
    ctx.fillStyle = k.faster; ctx.strokeStyle = k.bg
    sp.laps.forEach((n, i) => { if (sp.pb[i]) { ctx.beginPath(); ctx.arc(X(n), Y(sp.times[i]!), 3.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke() } })
    ctx.fillStyle = k.muted                                    // the fenced laps: up-triangles at the top
    for (const n of sp.over) {
      const x = X(n), y = Y(sp.overY)
      ctx.beginPath(); ctx.moveTo(x, y - 3.5); ctx.lineTo(x + 3.5, y + 3); ctx.lineTo(x - 3.5, y + 3); ctx.closePath(); ctx.fill()
    }
    ctx.restore()
  }
}

export function PaceSpark(props: { session: Session }) {
  const sp = useData(props.session, 'spark', sparkChart)
  const ref = useCanvas('spark', sp, sp ? drawSpark(sp) : () => {})
  if (!sp) return null
  return (
    <canvas ref={ref} class="stats-chart" role="img" aria-label={sp.label} title={sp.tip}
      style={{ display: 'block', width: '100%', height: `${SPARK_H}px`, maxWidth: `${Math.max(MEASURE, SPARK_AXIS_W + sp.laps.length * SPARK_PX_PER_LAP)}px` }} />
  )
}

// ------------------------------------------------------------------ DISTRIBUTIONS
const BAND_H = 98 + 46 * TEXT, BAND_AXIS_W = 34 * TEXT, BAND_PX_PER_BAND = 32, LINE_H = 13 * TEXT

function drawBand(b: BandChart) {
  return (ctx: CanvasRenderingContext2D, z: CanvasSize, k: Ink) => {
    const label = b.xLabel.split('<br>')
    const left = BAND_AXIS_W, bottom = z.h - 20 * TEXT - label.length * LINE_H, right = z.w - 6, top = 4
    const X = lin(b.x[0], b.x[1], left, right), Y = lin(b.y[0], b.y[1], bottom, top)
    const bw = (b.edges[1]! - b.edges[0]!) * BAND_BAR_FRAC
    ctx.globalAlpha = 90 / 255; ctx.fillStyle = k.acc
    b.all.seconds.forEach((s, i) => {
      const c = 0.5 * (b.edges[i]! + b.edges[i + 1]!), x0 = X(c - bw / 2), x1 = X(c + bw / 2)
      ctx.fillRect(x0, Y(s), x1 - x0, bottom - Y(s))
    })
    ctx.globalAlpha = 1
    // the outlines: stepMode "center" with no fill level — no drop to zero at either end
    const step = (sec: number[], colour: string, dash: number[]) => {
      ctx.strokeStyle = colour; ctx.setLineDash(dash); ctx.beginPath()
      sec.forEach((s, i) => { const y = Y(s); if (i) ctx.lineTo(X(b.edges[i]!), y); else ctx.moveTo(X(b.edges[0]!), y); ctx.lineTo(X(b.edges[i + 1]!), y) })
      ctx.stroke(); ctx.setLineDash([])
    }
    if (b.fast && b.slow) { step(b.fast.seconds, k.faster, []); step(b.slow.seconds, k.slower, [4, 3]) }
    axes(ctx, k, left, bottom, right, top)
    ticksY(ctx, k, b.yTicks, left, Y)
    ticksX(ctx, k, b.xTicks, bottom, X, z.w)
    ctx.fillStyle = k.dim; ctx.textAlign = 'center'; ctx.textBaseline = 'top'
    label.forEach((t, i) => ctx.fillText(t, (left + right) / 2, bottom + 18 * TEXT + i * LINE_H))
  }
}

function BandCanvas(props: { b: BandChart; name: string; width: number }) {
  const ref = useCanvas(props.name, props.b, drawBand(props.b))
  return <canvas ref={ref} class="stats-chart" role="img" aria-label={props.b.label} data-hover="bands" tabIndex={0}
    style={{ display: 'block', width: '100%', height: `${BAND_H}px`, maxWidth: `${props.width}px` }} />
}

export function Distributions(props: { session: Session; mph?: boolean }) {
  const d = useData(props.session, 'bands', (p) => bandsChart(p, props.mph), props.mph)
  if (!d) return null
  // one width for the pair, from the chart with the most bands (StatsView's packer)
  const width = BAND_AXIS_W + Math.max(d.speed ? d.speed.edges.length - 1 : 1, d.lat ? d.lat.edges.length - 1 : 1) * BAND_PX_PER_BAND
  return (
    <div class="stats-charts">
      <h3 class="stats-h" data-hover="bands" tabIndex={0}><Heading text={d.heading} /></h3>
      {d.speed ? <BandCanvas b={d.speed} name="speed-bands" width={width} /> : null}
      {d.lat ? <BandCanvas b={d.lat} name="lat-bands" width={width} /> : null}
      <p class="note stats-cap" data-hover={`bandNote:${+!!d.speed}${+!!d.lat}`} tabIndex={0}>{d.note}</p>
    </div>
  )
}

// ------------------------------------------------------------------ the friction circle
const GG_H = 168 + 52 * TEXT, GG_LEFT = 76 * TEXT, GG_BOTTOM = 52 * TEXT

function drawGG(g: GG) {
  return (ctx: CanvasRenderingContext2D, z: CanvasSize, k: Ink) => {
    const side = Math.max(40, Math.min(z.w - GG_LEFT - 6, z.h - GG_BOTTOM - 6))
    const left = GG_LEFT, top = 6, right = left + side, bottom = top + side
    const X = lin(g.range[0], g.range[1], left, right), Y = lin(g.range[0], g.range[1], bottom, top)
    ctx.strokeStyle = k.line; ctx.lineWidth = 1
    for (const r of g.rings) { ctx.beginPath(); ctx.arc(X(0), Y(0), X(r) - X(0), 0, 2 * Math.PI); ctx.stroke() }
    ctx.beginPath(); ctx.moveTo(px(X(0)), top); ctx.lineTo(px(X(0)), bottom); ctx.moveTo(left, px(Y(0))); ctx.lineTo(right, px(Y(0))); ctx.stroke()
    ctx.globalAlpha = 90 / 255; ctx.fillStyle = k.acc        // the cloud: 3 px dots, one fill
    ctx.beginPath()
    for (let i = 0; i < g.lat.length; i++) ctx.rect(X(g.lat[i]!) - 1.5, Y(g.lon[i]!) - 1.5, 3, 3)
    ctx.fill()
    ctx.globalAlpha = 1
    if (g.env) {
      ctx.strokeStyle = k.acc; ctx.setLineDash([4, 3])
      ctx.beginPath(); ctx.arc(X(0), Y(0), X(g.env) - X(0), 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([])
    }
    axes(ctx, k, left, bottom, right, top)
    ticksY(ctx, k, g.ticks, left, Y)
    ticksX(ctx, k, g.ticks, bottom, X, z.w)
    ctx.fillStyle = k.dim; ctx.textAlign = 'center'; ctx.textBaseline = 'top'
    GG_AXIS_X.split('<br>').forEach((t, i) => ctx.fillText(t, (left + right) / 2, bottom + 18 * TEXT + i * LINE_H))
    ctx.save(); ctx.translate(4, (top + bottom) / 2); ctx.rotate(-Math.PI / 2)
    GG_AXIS_Y.split('<br>').forEach((t, i) => ctx.fillText(t, 0, i * LINE_H))
    ctx.restore()
  }
}

export function FrictionCircle(props: { session: Session }) {
  const g = useData(props.session, 'gg', ggChart)
  const ref = useCanvas('gg', g, g ? drawGG(g) : () => {})
  if (!g) return null
  return (
    <div class="stats-charts">
      <canvas ref={ref} class="stats-chart" role="img" aria-label={g.label} data-hover="gg" tabIndex={0}
        style={{ display: 'block', width: '100%', height: `${GG_H + GG_BOTTOM - 20}px`, maxWidth: `${GG_LEFT + GG_H + 6}px` }} />
      <p class="note stats-cap">{g.key}</p>
    </div>
  )
}
