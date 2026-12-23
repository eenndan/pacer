// WEB-113: a played pass — one lap through one corner or sector — as the desktop frames and names it.
// DOM-free: app/pass.ts puts it on the player, the chart and the map; check.mjs holds every figure and
// string here to the real desktop code (dump_pass.py, fixtures/pass.json).
//   window()    Session.stretch_plot_window, on the best lap's odometer
//   framed()    PlotsView.frame_span: the window and its own width (a sector: a tenth) either side
//   box()       MapView.zoom_to_pass: the square around the clip's stretch of the trace
//   losses()    chart_stats.steepest_losses, the N walk's stops on the drawn Δ curve
//   *Status()   lap_table.quickest_status, CentralView.play_lap_pass's line, the N readout's head

import type { Session } from '../contracts'
import { pyFixed } from './ideal'
import { interpAt } from './lag'
import type { QuickestRow } from './quickest'

const PASS_MIN_SIDE_M = 60, PASS_MARGIN = 0.2 // map_view.MapView
const SECTOR_CONTEXT = 0.1 // CentralView._SECTOR_FRAME_CONTEXT
const LOSS_WINDOW = 0.03, LOSS_COUNT = 5, LOSS_SEPARATION = 0.05 // chart_stats.DEFAULT_LOSS_*

/** A stretch key (a corner's number, −1 for S1) as the rows name it. */
export const label = (key: number): string => (key > 0 ? `C${key}` : `S${-key}`)

/** Telemetry → media, off the track's own pairs (one affine map per recording). */
export const mediaAt = (s: Session, t: number): number => interpAt(t, s.t, s.mediaT, { j: 0 })

/** The stretch on the best lap's odometer, metres; null when this session has none by that key. */
export function window(s: Session, key: number): [number, number] | null {
  if (key > 0) {
    const c = s.corners?.list.find((x) => x.n === key)
    return c ? [c.startDist, c.endDist] : null
  }
  const g = s.stats?.sectorGuides
  const edges = g ? [0, ...g.d, g.refDistM] : []
  return -key < edges.length ? [edges[-key - 1]!, edges[-key]!] : null
}

export function framed([a, b]: readonly [number, number], key = 1): [number, number] {
  const pad = (b - a) * (key > 0 ? 1 : SECTOR_CONTEXT)
  return [a - pad, b + pad]
}

/** np.searchsorted(a, v), side left. */
function left(a: Float64Array, v: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m]! < v) lo = m + 1; else hi = m }
  return lo
}

/** [centre x, centre y, half side] in local metres of the trace between telemetry `t0` and `t1`. */
export function box(s: Pick<Session, 't' | 'x' | 'y'>, t0: number, t1: number): [number, number, number] | null {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0
  for (let i = left(s.t, t0), end = Math.min(left(s.t, t1), s.t.length - 1); i <= end; i++) {
    const x = s.x[i]!, y = s.y[i]!
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    n++
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  return n < 2 ? null : [(x0 + x1) / 2, (y0 + y1) / 2, Math.max(x1 - x0, y1 - y0, PASS_MIN_SIDE_M) * (0.5 + PASS_MARGIN)]
}

/** map_view._nice_length: the longest 1, 2 or 5 × 10^k not over `max`. */
export function niceLength(max: number): number {
  const k = 10 ** Math.floor(Math.log10(max))
  return [5, 2, 1].map((m) => m * k).find((v) => v <= max) ?? k
}

/** The biggest local losses of one Δ curve on an even grid, worst first: [from, to] as grid
 *  indices, and the seconds lost. A flat curve (the lap against itself) has none. */
export function losses(dy: ArrayLike<number>): [number, number, number][] {
  const n = dy.length, w = Math.max(2, Math.round(LOSS_WINDOW * n)), out: [number, number, number][] = []
  if (n < 3 || w >= n) return out
  const order = Array.from({ length: n - w }, (_, i) => i).sort((a, b) => (dy[b + w]! - dy[b]!) - (dy[a + w]! - dy[a]!) || a - b)
  for (const i of order) {
    const g = dy[i + w]! - dy[i]!
    if (!(g > 0) || out.length === LOSS_COUNT) break
    if (out.every(([a]) => Math.abs(a - i) >= LOSS_SEPARATION * (n - 1))) out.push([i, i + w, g])
  }
  return out
}

/** The row's own time for play-order step `k`: the printed quickest, or the cycled text's. */
const timeOf = (r: QuickestRow, k: number): string => (r.laps.length > 1 ? /\((.*?)\)/.exec(r.cycle[k]!)![1]! : /[\d.]+/.exec(r.cells[1]!)![0])

export function quickestStatus(r: QuickestRow, k: number): string {
  const c = label(r.key), n = r.laps.length, lap = `Playing lap ${r.laps[k]} (${timeOf(r, k)}) through ${c}`
  if (n === 1) {
    const gap = /\+([\d.]+)$/.exec(r.cells[3]!)
    return `${lap}: your quickest pass here${gap ? `, ${gap[1]} s clear of the next` : ''}`
  }
  if (!k) return `${lap} — ${n - 1} more lap${n === 2 ? ' is' : 's are'} level here: click ${c} again for the next`
  return `${lap}, level pass ${k + 1} of ${n}: click ${c} again ${k === n - 1 ? 'to start over' : 'for the next'}`
}

/** central_view.lap_pass_refusal: why lap `lapN`'s pass through corner `cid` is not played as a measured one (the CORNERS BY LAP
 *  grid's rule), or null. A lap that is no row of the grid is named without the desktop's reason, which the Laps table gives. */
export function lapRefusal(s: Session, lapN: number, cid: number): string | null {
  const c = s.corners?.list.findIndex((x) => x.n === cid) ?? -1, row = s.stats?.byLap?.rows.find((r) => r.n === lapN)
  if (!s.stats?.byLap || c < 0) return `No corner times to play here: ${label(cid)} needs a few clean laps first`
  if (!row) return `Lap ${lapN} is not counted in the corner times, so its passes are not played`
  if (s.laps.find((l) => l.n === lapN)?.corners?.[c]?.timeS == null) return `Lap ${lapN} has no time through ${label(cid)}`
  return row.muted[c] ? `Lap ${lapN}'s pass through ${label(cid)} was not matched on track at both edges, so its time is not precise enough to play as a pass` : null
}

export const lapStatus = (lapN: number, key: number, timeS: number): string => `Playing lap ${lapN} through ${label(key)} (${pyFixed(timeS, 2)})`

/** plots_view's N readout, less its datum figures; a loss is always above zero. */
export const lossStatus = (k: number, n: number, lapN: number, loss: number): string => `Δ loss ${k + 1} of ${n} · lap ${lapN} · +${pyFixed(loss, 3)} s`
