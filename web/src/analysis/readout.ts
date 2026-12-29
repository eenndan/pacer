// WEB-155: what a video that fills the screen says over the picture — the desktop's live readout (player_pane.LiveReadout,
// fed by CentralView._push_live_lap and the hero's _update_diff_box) and its g dial (gmeter_overlay.DialFilter, dial_geom).
// DOM-free: app/fullscreen.ts paints it; check.mjs holds every text and number here to the real desktop code
// (dump_fullscreen.py, fixtures/fullscreen.json).
//
//   lap    "LAP 7   0:23.415", the lap the playhead is in and the time since its line, or "No lap"; dim on provisional
//          timing or a degraded clock (lap_table.durations_muted)
//   delta  "Δideal +0.53 s": the gap to the ideal lap where two laps or more donate to it, never below zero, else to the
//          best lap ("Δbest −0.31 s ▲"). From the lap's flag on it is the difference of the printed times
//   tone   ahead / behind; none, and no arrow, inside the 0.07 s timing step or on a lap kept out of the bests
//   tail   the speed at the nearest fix; "whole lap" while the playhead has not moved since the page showed the lap
//          The driver may ask for the second in place of the first (`Lead.best`, the desktop's "vs ideal"); with a lap of another
//          recording for a reference it is to that lap, "Δref" (Session.lap_delta_shown)

import type { Lap, Session } from '../contracts'
import { DELTA_S_GRID, lapColumnsOf } from './delta'
import { idealLapElapsed } from './idealCurve'
import { msText, printedMs, pyFixed } from './ideal'
import { interpAt } from './lag'
import { label, lapAt } from './pass'
import { degraded } from './timing'

const EVEN_S = 0.005, LEVEL_S = 0.07, END_INSIDE_S = 1e-6 // theme.DELTA_EVEN_EPS_S, library.PB_PRECISION_S, timeline.LAP_END_INSIDE_S
const MINUS = '−', DASH = '—'

export interface Lines { lap: string; dim: boolean; delta: string; tone: '' | 'ahead' | 'behind'; tail: string }

type Cols = NonNullable<ReturnType<typeof lapColumnsOf>>
interface Base { segs: unknown; of: Lap[]; best: Lap | undefined; bc: Cols | null; ideal: Float64Array | null; idealS: number; laps: Map<number, Cols | null> }
const memo = new WeakMap<Session, Base>()
/** The best lap's columns and the ideal's curve, once per session (again when the late message brings the ideal, or another start line other laps). */
function baseOf(s: Session): Base {
  const segs = s.stats?.idealSegs
  let b = memo.get(s)
  if (b && b.segs === segs && b.of === s.laps) return b
  const best = s.laps.find((l) => l.n === (s.corners?.refLapN ?? s.summary.fastestN))
  // one lap that donates every piece is that lap, not an ideal one (SegmentBests.single_donor_id)
  const stitched = !!segs && new Set(segs.flatMap((g) => (g[1] === null ? [] : [g[1]]))).size !== 1
  b = { segs, of: s.laps, best, bc: best ? lapColumnsOf(s, best) : null, ideal: stitched ? idealLapElapsed(s) : null,
    idealS: (segs ?? []).reduce((a, g) => a + g[0], 0), laps: new Map() }
  memo.set(s, b)
  return b
}

/** _signal.fmt_time. */
export function clock(s: number): string {
  const ms = printedMs(s), m = Math.floor(ms / 60000)
  return `${m}:${((ms - m * 60000) / 1000).toFixed(3).padStart(6, '0')}`
}

/** What the gap leads with: the best lap though there is an ideal, and the reference loaded (app/reference.tsx). */
export interface Lead { best?: boolean; ref?: { gap(lapN: number, tIn: number): number | null } | null }
/** Whether this recording has an ideal lap to lead with (CentralView._ideal_state "stitched"). */
export const hasIdeal = (s: Session): boolean => baseOf(s).ideal !== null

/** The switch between the two (central_view._IDEAL_CHIP_TIP less its last sentence: this readout has no hover), and why it is off. */
export const LEAD_TIP = 'Hero readout reference: ON = Δ to your IDEAL LAP — your quickest time through each corner and each straight, stitched together ' +
  'into one synthetic lap (not a single lap you have driven); OFF = Δ to your best single lap'
const LEAD_ONE = 'Unavailable on this recording: one lap was quickest through every corner and every straight, so your ideal lap IS that lap and a Δ ' +
  'against it would read zero the whole way round. The readout is measured against your best lap instead. It comes back as soon as a different lap is quickest somewhere.'
const LEAD_NONE = 'Unavailable on this recording: Pacer found no corners here, so there is no corner/straight partition to stitch an ideal lap from. ' +
  'The readout is measured against your best lap instead.'
export function leadTip(s: Session, ref: boolean): string {
  const no = hasIdeal(s) ? '' : s.stats?.idealSegs ? LEAD_ONE : LEAD_NONE
  const of = (x: string): string => (ref ? x.replace('your best single lap', "the reference recording's lap").replace('against your best lap instead', "against the reference recording's lap instead") : x)
  return of(LEAD_TIP) + (no && `\n\n${of(no)}`)
}

/** theme.format_delta_run or format_ideal_run, through central_view._level_readout: no colour and no arrow on a `flagged`
 *  lap or inside the timing step. `ms`: a finished lap's printed gap, which has no dead band. */
export function gapRun(ideal: boolean, d: number | null, ms: number | null, flagged: boolean, best = 'Δbest'): Pick<Lines, 'delta' | 'tone'> {
  const name = ideal ? 'Δideal' : best
  if (d === null) return { delta: `${name} ${DASH}`, tone: '' }
  let v = ms ?? (Math.abs(d) <= EVEN_S ? 0 : d)
  if (ideal) v = Math.max(v, 0)
  const text = ms !== null ? msText(Math.abs(v), 2) : pyFixed(Math.abs(v), 2), zero = Number(text) === 0
  const tone = flagged || Number(text) < LEVEL_S ? '' : v < 0 ? 'ahead' : 'behind'
  // the arrow goes with the colour; the ideal's run never had one
  return { delta: `${name} ${zero ? '' : v < 0 ? MINUS : '+'}${text} s${ideal || !tone ? '' : v < 0 ? ' ▲' : ' ▼'}`, tone }
}

/** The readout at chained media second `media`; `rest`: the page has shown the lap and the playhead has not moved. */
export const linesAt = (s: Session, media: number, mph: boolean, rest = false, lead: Lead = {}): Lines => figuresAt(s, media, mph, rest, lead).lines
/** WEB-263: with them the gap as a number, what it is the gap of, and the same words for another number: what a count to it goes through. */
export interface Figures { lines: Lines; gap: number | null; base: string; run: (v: number) => Pick<Lines, 'delta' | 'tone'> }
export function figuresAt(s: Session, media: number, mph: boolean, rest = false, lead: Lead = {}): Figures {
  const g = { j: 0 }, t = interpAt(media, s.mediaT, s.t, g)
  const n = lapAt(s, media), lap = s.laps.find((l) => l.n === n)
  const unit = mph ? 'mph' : 'km/h', b = baseOf(s), ideal = lead.best ? null : b.ideal, plain = lead.ref ? 'Δref' : 'Δbest', named = ideal ? 'Δideal' : plain
  const dim = s.track.provisional || (!!s.timing && degraded(s.timing))
  if (!lap) return { lines: { lap: 'No lap', dim, delta: `${named} ${DASH}`, tone: '', tail: `${DASH} ${unit}` }, gap: null, base: '', run: () => ({ delta: '', tone: '' }) }
  const time = lap.endT - lap.startT, into = Math.min(Math.max(t - lap.startT, 0), time)
  // the fix nearest in time, the later of two as near (timeline.nearest_sample)
  const k = Math.min(g.j + 1, s.t.length - 1), i = t - s.t[g.j]! < s.t[k]! - t ? g.j : k
  const kmh = s.speed[i]! * 3.6
  const head = { lap: `LAP ${lap.label ?? lap.n}   ${clock(into)}`, dim, tail: rest ? 'whole lap' : `${pyFixed(mph ? kmh * 0.621371 : kmh, 0)} ${unit}` }

  const at = rest ? time : into, flag = at >= time - END_INSIDE_S
  if (!b.laps.has(lap.n)) b.laps.set(lap.n, lapColumnsOf(s, lap))
  const c = b.laps.get(lap.n), { best, bc } = b
  let d: number | null = null
  if (!s.estimate && c && bc && best && c.dist[c.dist.length - 1]! > 0) {
    const w = lap === best || (lap.warpToBest?.best.length ?? 0) <= 2 ? null : lap.warpToBest!
    const dist = interpAt(at, c.elapsed, c.dist, { j: 0 }), total = c.dist[c.dist.length - 1]!, bt = bc.dist[bc.dist.length - 1]!
    const place = w ? interpAt(dist, w.lap, w.best, { j: 0 }) : null // on the best lap's odometer
    const base = ideal ? interpAt(place === null ? dist / total : place / w!.best[w!.best.length - 1]!, DELTA_S_GRID, ideal, { j: 0 })
      : interpAt(place ?? (dist / total) * bt, bc.dist, bc.elapsed, { j: 0 })
    d = at - base
  }
  if (!ideal && lead.ref) d = lead.ref.gap(lap.n, at)
  // the best lap of a session with nothing else to compare it with: no gap at all, not a zero (Session.has_delta_baseline)
  else if (!ideal && lap === best && s.laps.filter((l) => l.valid).length < 2) d = null
  const ms = d === null || !flag || !best ? null : !ideal && lead.ref ? Math.round(d * 1000) : printedMs(lap.timeS) - printedMs(ideal ? b.idealS : best.timeS)
  const off = lap.valid && !lap.clean
  return { lines: { ...head, ...gapRun(!!ideal, d, ms, off, plain) }, gap: ms === null ? d : ms / 1000, base: `${named} ${lap.n} ${rest}`, run: (v) => gapRun(!!ideal, v, null, off, plain) }
}

/** SRV-103: what a corner that is looked at cost against the best lap, as the corners' table has it. The gap that ran along was against the ideal lap and since the start: "+0.268" stood beside the table's +0.40 (four of
 *  four asked which is true). Null for the best lap itself, a sector, and where a corner is not timed. */
export function cornerGap(s: Session, p: { lapN: number; key: number } | null): (Pick<Lines, 'delta' | 'tone'> & { gap: number }) | null {
  const k = p ? s.corners?.list.findIndex((c) => c.n === p.key) ?? -1 : -1, at = (n: number | null | undefined) => s.laps.find((l) => l.n === n), lap = at(p?.lapN), of = at(s.corners?.refLapN), a = lap?.corners?.[k]?.timeS, b = of?.corners?.[k]?.timeS
  if (!lap || lap === of || a === undefined || b === undefined || !Number.isFinite(a - b)) return null
  const gap = Number(pyFixed(a - b, 2))
  return { ...gapRun(false, gap, Math.round(gap * 1000), !lap.clean), gap }
}

/** CentralView._live_pass_line: the pass being studied, with that lap's own time through it. */
export function passLine(s: Session, p: { lapN: number; key: number; loop: boolean } | null): string {
  if (!p) return ''
  const lap = s.laps.find((l) => l.n === p.lapN), k = s.corners?.list.findIndex((c) => c.n === p.key) ?? -1
  // a sector's time is the lap's SPLITS cell: none for a lap that grid leaves out
  const v = p.key > 0 ? lap?.corners?.[k]?.timeS : s.stats?.splits?.rows.some((r) => r.n === p.lapN) ? s.stats.lapS?.raw?.[p.lapN]?.[-p.key - 1] : null
  return `${label(p.key)} · lap ${p.lapN}${v == null || !Number.isFinite(v) ? '' : ` (${pyFixed(v, 2)})`}${p.loop ? ' · looping' : ''}`
}

// ---- the g dial ------------------------------------------------------------------------------------------------------

/** Session.g_at_time: [lateral, longitudinal] at the frame, each axis on the clock its content is stamped with. */
export function gAt(s: Session, media: number): [number, number] | null {
  const g = s.g
  if (!g?.t.length) return null
  const t = interpAt(media, s.mediaT, s.t, { j: 0 }), near = (x: number): number => {
    let lo = 0, hi = g.t.length - 1
    if (x <= g.t[0]!) return 0
    if (x >= g.t[hi]!) return hi
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.t[m]! < x) lo = m; else hi = m }
    return x - g.t[lo]! < g.t[hi]! - x ? lo : hi
  }
  const j = near(t)
  return [g.lat[g.source === 'accl' ? near(media + (s.gpsLagS ?? 0)) : j]!, g.long[j]!]
}

type P2 = [number, number]
const EMA = 0.3, TRAIL_PTS = 30, TRAIL_EVERY = 3, PEAK_Q = 0.9, PEAK_WINDOW = 90, HULL_PTS = 240

function pct(v: number[]): number {
  if (!v.length) return 0
  v.sort((a, b) => a - b)
  const pos = PEAK_Q * (v.length - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, v.length - 1)
  return v[lo]! + (v[hi]! - v[lo]!) * (pos - lo)
}

/** gmeter_overlay.DialFilter: the smoothed dot, its trail and the lap's grip envelope. One `feed` per 30 Hz tick. */
export class Dial {
  x = 0; y = 0
  /** ever fed (the number shows); `have`: the last sample was one (the dot and its trail show) */
  seen = false
  have = false
  trail: P2[] = []
  hull: P2[] = []
  /** right, left, back (accelerating), forward (braking) */
  peaks: [number, number, number, number] = [0, 0, 0, 0]
  private live = false
  private tick = 0
  private recent: P2[] = []
  private lap: number | null = null
  /** `settle`: the video is not playing, so the dot is the playhead's own value. */
  feed(g: P2 | null, settle: boolean): void {
    this.have = !!g && Number.isFinite(g[0]) && Number.isFinite(g[1])
    if (!this.have) return
    const [x, y] = g!
    if (!this.live || settle) { this.x = x; this.y = y; this.live = true }
    else { this.x += EMA * (x - this.x); this.y += EMA * (y - this.y) }
    this.seen = true
    const p: P2 = [this.x, this.y], { trail, recent, hull, peaks } = this
    this.tick = (this.tick + 1) % TRAIL_EVERY
    if (trail.length && this.tick) trail[trail.length - 1] = p
    else if (trail.push(p) > TRAIL_PTS) trail.shift()
    if (recent.push(p) > PEAK_WINDOW) recent.shift()
    const side = [[0, 1], [0, -1], [1, 1], [1, -1]] as const
    side.forEach(([axis, sign], k) => { peaks[k] = Math.max(peaks[k]!, pct(recent.map((q) => q[axis] * sign).filter((v) => v > 0))) })
    if (hull.push([p[0] >= 0 ? Math.min(p[0], peaks[0]) : Math.max(p[0], -peaks[1]), p[1] >= 0 ? Math.min(p[1], peaks[2]) : Math.max(p[1], -peaks[3])]) > HULL_PTS) hull.shift()
  }
  /** Another lap starts its own envelope; between laps the last one stays. */
  setLap(n: number | null): void {
    if (n === null || n === this.lap) return
    if (this.lap !== null) {
      this.trail = []; this.hull = []; this.recent = []
      this.peaks = [0, 0, 0, 0]
      this.tick = this.x = this.y = 0
      this.live = false
    }
    this.lap = n
  }
  get text(): string { return this.seen ? `${pyFixed(Math.hypot(this.x, this.y), 1)} g` : DASH }
}

/** gmeter_overlay._convex_hull (Andrew's monotone chain). */
export function convexHull(points: P2[]): P2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((q, i, a) => !i || q[0] !== a[i - 1]![0] || q[1] !== a[i - 1]![1])
  if (p.length <= 2) return p
  const half = (pts: P2[]): P2[] => {
    const out: P2[] = []
    for (const q of pts) {
      while (out.length > 1) {
        const o = out[out.length - 2]!, a = out[out.length - 1]!
        if ((a[0] - o[0]) * (q[1] - o[1]) - (a[1] - o[1]) * (q[0] - o[0]) > 0) break
        out.pop()
      }
      out.push(q)
    }
    return out.slice(0, -1)
  }
  return [...half(p), ...half([...p].reverse())]
}

/** PlayerPane._gmeter_target_rect: the dial's size over a picture `w` CSS px wide. */
export const dialSize = (w: number): P2 => {
  const d = Math.trunc(Math.min(Math.max(w * 0.22, 120), 240))
  return [d, Math.max(140, Math.trunc(d * 1.12))]
}
/** gmeter_overlay.dial_geom: [centre x, centre y, radius, the readout band's height]. */
export function dialGeom(w: number, h: number): [number, number, number, number] {
  const band = Math.max(16, 0.15 * h), margin = Math.max(8, 0.06 * Math.min(w, h))
  return [w / 2, (h - band) / 2, Math.max((Math.min(w, h - band) - 2 * margin) / 2, 8), band]
}
/** gmeter_overlay.dial_to_screen, from the centre: braking up, a right-hand corner left; held to the rim. */
export function onDial(r: number, [x, y]: P2): P2 {
  const k = r / 1.6, d = Math.hypot(x * k, y * k), f = d > r ? r / d : 1
  return [x * k * f, y * k * f]
}
