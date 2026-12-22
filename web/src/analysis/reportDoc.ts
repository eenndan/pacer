// WEB-93: the HTML session report as one document — the desktop's export_data.write_report_html
// (studio/export_data.py:1693) with its four figures. This module is DOM-free: the two pinned
// figures' MODELS (what the desktop's app._grab_report_map, :5063, and _grab_report_chart, :5126,
// draw: the subject laps, the Δ baseline, the view ranges, every legend row, axis title and
// caption) and the page assembled from ./reportHtml.ts's text blocks and the figures' PNGs in the
// desktop's order. ./reportPaint.ts draws the models on Canvas 2D and saves the page.
//
// The map and the chart are the web's OWN rendering of those models (WEB-91.2): the desktop grabs
// its Qt widgets' pixels, which a browser cannot reproduce. The models are compared with what the
// desktop's copies drew (dump_report_doc.py → fixtures/report_doc.json → check.mjs's last block).

import type { Lap, Session } from '../contracts'
import { DELTA_S_GRID, lapColumnsOf, lapDelta } from './delta'
import { deltaToIdeal } from './idealCurve'
import { interp } from './lag'
import { lapLine, speedColour, type LapLine, type LineColour } from './mapLine'
import { deltaRate, RATE_FLAT_EPS_SS } from './mapLineModes'
import { unitOf } from './mph'
import { fmtTime } from './report'
import { startCrossing } from './reportFigures'
import { cornersBlock, coachingBlock, esc, groupsBlock, headBlock, lapsBlock, metaBlock, slowLapsBlock, type ReportHtmlInput } from './reportHtml'

/** app.REPORT_CHART_SIZE / REPORT_MAP_SIZE, and the cards' layout widths (export_data.CARD_LAYOUT_PX
 *  / LAPSTRIP_LAYOUT_PX). */
export const CHART_W = 960, CHART_H = 480, MAP_W = 960, MAP_H = 600
const CARD_LAYOUT_PX = 360, LAPSTRIP_LAYOUT_PX = 540
/** data_quality.STAMP_PROVISIONAL */
const STAMP_PROVISIONAL = 'PROVISIONAL — lap timing from a start/finish line that was never confirmed'
/** chart_stats.GAIN_GATE_KMH: the speed gap under which the pair's shading says nothing. */
const GAIN_GATE_KMH = 1.75
/** pyqtgraph pads a fitted range by 1/√(the pane's px): the panes' px the desktop's fit ran at (its
 *  layout before the copy is sized), so the web's ranges are the desktop's. */
const FIT_PX = { x: 530.58, speedY: 173.72, deltaY: 172.7 }

type Range = [number, number]
const pad = (lo: number, hi: number, px: number): Range => { const p = (hi - lo) / Math.sqrt(px); return [lo - p, hi + p] }
const extent = (as: ArrayLike<number>[]): Range => {
  let lo = Infinity, hi = -Infinity
  for (const a of as) for (let i = 0; i < a.length; i++) { const v = a[i]!; if (v < lo) lo = v; if (v > hi) hi = v }
  return [lo, hi]
}

export interface Curve { n: number; best: boolean; label: string; x: Float64Array; v: Float64Array; dy: Float64Array | null }
export interface ChartModel {
  title: string; caption: string
  /** plots_view's Δ baseline kind; `delta` false: no Δ pane (one lap). */
  kind: 'ideal' | 'best'; delta: boolean
  /** The selected laps (1-based) and every curve drawn: those, then the best lap when not among them. */
  laps: number[]; curves: Curve[]
  speedLegend: string[]; deltaLegend: string[]
  axes: { speed: string; delta: string; x: string }
  xr: Range; yr: Range; dr: Range | null
  /** The two laps the shading compares (1-based) and its sign per sample (+1 quicker, −1 slower). */
  gain: { pair: [number, number]; sign: Int8Array } | null
  corners: [string, number][]
  sectors: [string, number][]
  brakes: { n: number; x: number[] }[]
  coasts: [number, number][]
}

const ends = (on: Uint8Array | undefined, lap: Lap): [number, number][] => {
  const out: [number, number][] = []
  if (on) for (let i = lap.startIdx; i < lap.endIdx; i++) {
    if (!on[i]) continue
    let j = i
    while (j + 1 < lap.endIdx && on[j + 1]) j++
    out.push([i, j])
    i = j
  }
  return out
}

/** A sample's place on the best lap's odometer (driving_channels._baseline_x): through the lap's
 *  warp, else its own fraction. */
function onBest(s: Session, lap: Lap, idx: number[], bestTotal: number): number[] {
  const k = s.laps.indexOf(lap), cap0 = s.lapEdges![4 * k]!
  const d = idx.map((i) => cap0 + s.dist[i]! - s.dist[lap.startIdx]!)
  const w = lap.warpToBest && lap.warpToBest.best.length > 2 && lap.n !== s.corners?.refLapN ? lap.warpToBest : null
  if (w) return Array.from(interp(d, w.lap, w.best))
  const c = lapColumnsOf(s, lap)!
  return d.map((v) => (v / c.dist[c.dist.length - 1]!) * bestTotal)
}

/** plots_view.gain_signs over the pair, on the best lap's grid. */
function gainSigns(tThis: Float64Array, a: Curve, b: Curve): Int8Array {
  const rate = deltaRate(tThis, a.dy!.map((v, i) => v - b.dy![i]!))
  return Int8Array.from(rate, (r, i) => {
    const sign = r < -RATE_FLAT_EPS_SS ? 1 : r > RATE_FLAT_EPS_SS ? -1 : 0, dv = a.v[i]! - b.v[i]!
    return Math.abs(dv) > GAIN_GATE_KMH && Math.sign(dv) === sign ? sign : 0
  })
}

/** app._grab_report_chart's subject: the best lap alone against the synthetic ideal; with no
 *  stitched ideal the two fastest laps against the best; with one lap, its speed and no Δ chart. */
export function chartModel(s: Session): ChartModel | null {
  const best = s.laps.find((l) => l.n === s.summary.fastestN), named = !s.track.provisional
  if (!best || !s.lapEdges) return null
  const name = (n: number) => (!named && n === best.n ? 'best lap' : `lap ${n}`)
  const label = (l: Lap, baseline: boolean) => `${name(l.n)} ${fmtTime(l.timeS)}${baseline && name(l.n) !== 'best lap' ? ' · best' : ''}`
  const ideal = s.ideal ? deltaToIdeal(s, best.n) : null
  let picked = [best], delta = true
  if (!ideal) {
    const fastest = s.laps.filter((l) => l.valid).sort((a, b) => a.timeS - b.timeS)
    if (fastest.length >= 2) picked = fastest.slice(0, 2)
    else delta = false
  }
  const drawn = picked.includes(best) ? picked : [...picked, best]
  const curves: Curve[] = []
  for (const l of drawn) {
    const d = lapDelta(s, l.n, best.n)
    if (!d) return null
    curves.push({ n: l.n, best: l === best, label: label(l, l === best), x: d.dist, v: d.speed.map((v) => v * 3.6), dy: !delta ? null : ideal ? ideal.dy : d.deltaS })
  }
  const total = curves[0]!.x[curves[0]!.x.length - 1]!
  // the gain shading: the selected pair, else the two curves drawn
  let gain: ChartModel['gain'] = null
  if (curves.length >= 2 && picked.length === 2) {
    const [a, b] = curves as [Curve, Curve]
    const bc = lapColumnsOf(s, best)!, bt = interp(DELTA_S_GRID, bc.dist.map((v) => v / bc.dist[bc.dist.length - 1]!), bc.elapsed)
    const sign = gainSigns(bt.map((v, i) => v + a.dy![i]!), a, b)
    if (sign.some((v) => v !== 0)) gain = { pair: [a.n, b.n], sign }
  }
  // plots_view: the shading's gate is judged in km/h, the curves drawn in the chart's unit
  const [unit, k] = unitOf(s)
  if (k !== 1) for (const c of curves) c.v = c.v.map((v) => v * k)
  const coasts = ends(s.coast, picked[0]!).map(([i, j]) => onBest(s, picked[0]!, [i, j], total) as [number, number])
  const speedLegend = curves.map((c) => c.label)
  const legendNames = [...speedLegend, ...(coasts.length ? ['coasting'] : [])]   // the caption's lap list reads every legend row but the shading's
  const where: string[] = []
  if (gain) for (const [v, w] of [[1, 'quicker'], [-1, 'slower']] as const) {
    if (!gain.sign.includes(v)) continue
    where.push(w)
    speedLegend.push(`${name(gain.pair[0])} ${w} here`)
  }
  if (coasts.length) speedLegend.push('coasting')
  const kind = ideal ? 'ideal' : 'best'
  let caption = `Speed of ${legendNames.join('; ')}.`
  if (gain) caption += ` The shading between the two traces marks where ${label(picked[0]!, false)} is ${where.join(' and where it is ')} than ${label(picked[1]!, false)}.`
  caption += !delta ? ' No Δ chart: with one lap there is nothing to compare it against.'
    : ` Lower chart: ${ideal ? 'Δ against the SYNTHETIC ideal lap — your quickest corners and straights stitched together, shown because the best lap alone would be a flat zero line against itself.'
      : "Δ against this session's best lap (seconds; − is ahead)."}`
  if (!named) caption += ` ${STAMP_PROVISIONAL}.`
  const dys = curves.flatMap((c) => (c.dy ? [c.dy] : []))
  const yr = extent(curves.map((c) => c.v)), dr = delta ? extent([...dys, [0]]) : null
  const g = s.stats?.sectorGuides
  return {
    title: !delta ? 'Speed' : ideal ? 'Speed · Δ to ideal' : 'Speed · Δ to best', caption, kind, delta,
    laps: picked.map((l) => l.n), curves, speedLegend, deltaLegend: ideal ? [`${label(best, false)} · Δ to ideal lap`] : [],
    axes: { speed: `speed (${unit})`, delta: ideal ? 'Δ to ideal (s)' : 'Δ to best (s)', x: 'distance (m)' },
    xr: pad(0, total, FIT_PX.x), yr: pad(yr[0], yr[1], FIT_PX.speedY), dr: dr && pad(dr[0], dr[1], FIT_PX.deltaY),
    gain, corners: (s.corners?.list ?? []).map((c) => [`C${c.n}`, c.apexDist]),
    sectors: g ? [['S/F', 0], ...g.d.map((d, k) => [`S${k + 1}`, d] as [string, number])] : [],
    brakes: picked.map((l) => ({ n: l.n, x: onBest(s, l, ends(s.brake, l).map((e) => e[0]), total) })), coasts,
  }
}

export interface MapModel {
  caption: string; lap: number; line: LapLine; colour: LineColour | null
  /** The colour bar's two ends; '' with no gradient. */
  lo: string; hi: string
  /** The content the whole track is framed on, local metres [x0, x1, y0, y1]. */
  box: [number, number, number, number]
  brakes: [number, number][]
  /** WEB-113.15: the start/finish mark, map_view._FinishMark.at: where the drive crosses the start line and the
   *  unit direction it runs there; null where it never does. */
  finish: [number, number, number, number] | null
  /** The key's rows for what is drawn (app._report_key_drops). */
  key: string[]
}
/** map_view.FIT_CIRCUIT_SHARE: the drive's share inside the valid laps' extent that frames on them. */
const FIT_CIRCUIT_SHARE = 0.9

/** app._grab_report_map's subject: the best lap's line coloured by speed over the whole drive. */
export function mapModel(s: Session, tieLast = false): MapModel | null {
  const best = s.laps.find((l) => l.n === s.summary.fastestN), line = best ? lapLine(s, best) : null
  if (!best || !line) return null
  const colour = speedColour(line, ...unitOf(s)), lit = colour?.kind === 'painted' ? colour : null
  const laps = s.laps.filter((l) => l.valid).flatMap((l) => { const q = lapLine(s, l); return q ? [q] : [] })
  const lapBox: MapModel['box'] = [...extent(laps.map((l) => l.x)), ...extent(laps.map((l) => l.y))]
  let inside = 0
  for (let i = 0; i < s.x.length; i++) if (s.x[i]! >= lapBox[0] && s.x[i]! <= lapBox[1] && s.y[i]! >= lapBox[2] && s.y[i]! <= lapBox[3]) inside++
  const box = inside < FIT_CIRCUIT_SHARE * s.x.length ? [...extent([s.x]), ...extent([s.y])] as MapModel['box'] : lapBox
  const when = fmtTime(best.timeS), named = !s.track.provisional
  let caption = named ? `Lap ${best.n} ${when} · best` : `The best lap, ${when}`
  caption += `, its line coloured by speed${lit ? `: the bar under the map runs from ${lit.loText} to ${lit.hiText}` : ''}. Under it in ` +
    "faint grey, the whole recording's driven trace — every lap, out- and in-laps too; the whole track framed, corners labelled."
  if (!named) caption += ` ${STAMP_PROVISIONAL}.`
  const brakes = ends(s.brake, best).map(([i]) => [s.x[i]!, s.y[i]!] as [number, number])
  return { caption, lap: best.n, line, colour, lo: lit?.loText ?? '', hi: lit?.hiText ?? '', box, brakes, finish: startCrossing(s.x, s.y, s.track.line, tieLast),
    key: [...(brakes.length ? ['Brake point'] : []), 'Corner apex (C#)'] }
}

/** One figure of the page: its PNG as base64 (null: it could not be drawn), title and caption. */
export interface Figure { png: string | null; title: string; caption: string; width: number }
/** ExportController.FIGURE_FAILED_NOTE */
export const FIGURE_FAILED_NOTE = 'This figure could not be drawn (the session log has the reason); the rest of the report is complete.'
/** The web's generator <meta> (WEB-91.4): it is not the desktop's build. */
export const GENERATOR = 'Pacer Studio (web)'

const img = (alt: string, png: string, width: number, cls = '') =>
  `<img alt="${esc(alt)}" width="${width}"${cls ? ` class="${cls}"` : ''} src="data:image/png;base64,${png}"/>`

/** write_report_html's page: `card` and `strip` are null where their own gates say so (provisional
 *  timing; under two clean laps for the strip), and the page then opens on COACHING. */
export function reportPage(h: ReportHtmlInput, card: string | null, figures: Figure[], strip: string | null): string {
  const coaching = coachingBlock(h)
  return [...headBlock(h.summary, GENERATOR), ...metaBlock(h),
    ...(card ? ['<div class="front with-card">', `<figure class="hero">${img('Lap card', card, CARD_LAYOUT_PX, 'card')}</figure>`, ...coaching, '</div>'] : coaching),
    ...figures.flatMap((f) => ['<section class="figure">', `<h2>${esc(f.title)}</h2>`, ...(f.png ? [img(f.title, f.png, f.width)] : []),
      `<p class="note">${esc(f.caption)}</p>`, '</section>']),
    ...groupsBlock(h), ...cornersBlock(h), ...slowLapsBlock(h),
    ...(strip ? ['<section>', '<h2>LAP STRIP</h2>', img('Lap strip', strip, LAPSTRIP_LAYOUT_PX, 'card'), '</section>'] : []),
    ...lapsBlock(h), '</main></body></html>'].join('\n')
}
