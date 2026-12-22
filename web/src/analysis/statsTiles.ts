// WEB-64: the Stats page's three TILE groups as the desktop prints them — SESSION, SPEED · G and
// DRIVING (stats_panel.StatsView.refresh, _set_distance, _refresh_driving; stats.SessionStats'
// totals / stint_count / session_vmax / top_speed_laps / slowest_corner / session_peak_g /
// driving_medians / longest_coast_s / gg_envelope). Each group is a heading and its tiles, a tile a
// (caption, value) pair in the grid's order; a tile the desktop HIDES is left out of the list
// (`moving` when it equals the trace's span, `on track` with no wall clock), a section it hides is
// null (SPEED · G with no valid lap, DRIVING with no driving signal). Every tooltip, the trend
// sparkline's neighbours and the friction circle are not ported (hovers and charts, not cells).
//
// Per lap the reductions are stats.lap_stats' (the PER LAP grid's, statsTables.perLapRows), over
// the same PerLapInput, cut by Session.lap_window's TELEMETRY clock as the desktop cuts them (the
// envelope's p98 moved, 1.455 against 1.4549, on the media window perLapRows used before WEB-66,
// which now cuts by the same telemetry window). DOM-free: the view
// only lays the tiles out.

import { median, percentile } from './np'
import { pyFixed } from './ideal'
import { pyRound, type PerLapInput } from './statsTables'
import { stints } from './statsStints'
import { MPH } from './mph'

/** f"{x:.{d}f}": ideal.pyFixed, the one exact formatter every Python-rounded cell shares (WEB-66). */
export const fx = pyFixed

/** Session.lap_window: (start_timestamp, + lap time) on the TELEMETRY clock, which lap_stats' g
 *  peaks, the stints and the envelope's cloud are cut by (perLapRows builds the same, WEB-66). */
const lapWindow = (p: TilesInput, i: number): [number, number] => [p.start(i), p.start(i) + p.lapTime(i)]

const DASH = '—'
const MOVING_MS = 4.0, MAX_SAMPLE_GAP_S = 1.0, CHORD_SPEED_TOL = 1.5, MIN_KEPT_FRAC = 0.5   // stats.py
const ENVELOPE_PCT = 98.0, CLOUD_MAX = 4000
export const DURATION_CAPTION = 'GPS trace'
export const VMIN_CAPTION = 'slowest point · typical lap'
const BRAKE_TILE_CAPTION = 'on the brakes / lap · median', BRAKE_N_CAPTION = 'brake events / lap'
const COAST_CAPTION = 'coasting / lap · median', LONGEST_COAST_CAPTION = 'longest coast'
const GRIP_CAPTION = 'grip envelope · p98'
/** stats_common.NO_GMETER_NOTE: under the SPEED · G tiles when the recording has no g signal. */
export const NO_GMETER_NOTE = 'g-meter: no accelerometer in this recording — lateral g, braking g and grip are unavailable.'

export interface Tile { caption: string; value: string
  /** WEB-106: the tile in mph, where it differs (a tie at the printed 0.1 can come or go with the unit). */
  mph?: { caption: string; value: string } }
export interface TileGroup { heading: string; tiles: Tile[]; note?: string }
export interface StatsTiles { session: TileGroup; speed: TileGroup | null; driving: TileGroup | null
  /** WEB-67: the grip envelope unprinted (gg_envelope), the friction circle's dashed ring. */
  env: number | null
  /** WEB-77: what the tiles' hovers need that only the worker has — the distance's kept share
   *  (null with no trace span), the slowest point's [clean laps, slowest km/h, its lap id] and,
   *  set by the caller, the degraded clock's sentence the stitched targets lead with. */
  tip: { kept: number | null; slow: [number, number, number] | null; mute?: string } }

/** _signal.fmt_hms: m:ss, or h:mm:ss from an hour up (Python's round: half to even). */
export function fmtHms(seconds: number): string {
  const s = Math.max(pyRound(seconds, 0), 0)
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  const p2 = (v: number) => String(v).padStart(2, '0')
  return h ? `${h}:${p2(m)}:${p2(sec)}` : `${m}:${p2(sec)}`
}

/** library.clock_hhmm: LOCAL "HH:MM" of an epoch-ms stamp; null for the no-wall-clock sentinel. */
function clockHhmm(ms: number): string | null {
  const v = Math.trunc(ms)
  if (!(v > 0)) return null
  const d = new Date(v)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** stats.moving_time_s over the trace (m/s): each interval at its leading sample's speed. */
function movingTimeS(t: ArrayLike<number>, v: ArrayLike<number>): number {
  const n = Math.min(t.length, v.length)
  let s = 0
  for (let i = 0; i + 1 < n; i++) {
    const dt = t[i + 1]! - t[i]!
    if (dt > 0 && dt <= MAX_SAMPLE_GAP_S && v[i]! >= MOVING_MS) s += dt
  }
  return s
}

/** stats.path_distance with the speed gate: [kept metres, kept fraction]. */
function pathDistance(x: ArrayLike<number>, y: ArrayLike<number>, t: ArrayLike<number>, v: ArrayLike<number>): [number, number] {
  const n = Math.min(x.length, y.length)
  if (n < 2) return [0, 1]
  let raw = 0, kept = 0
  const gate = t.length >= n && v.length >= n
  for (let i = 0; i + 1 < n; i++) {
    const d = Math.hypot(x[i + 1]! - x[i]!, y[i + 1]! - y[i]!)
    if (!Number.isFinite(d)) continue
    raw += d
    if (gate) {
      const dt = t[i + 1]! - t[i]!, vh = Math.max(v[i]!, v[i + 1]!)
      if (!(Number.isFinite(dt) && Number.isFinite(vh) && d <= CHORD_SPEED_TOL * Math.abs(vh) * Math.abs(dt))) continue
    }
    kept += d
  }
  return [kept, raw > 0 ? kept / raw : 1]
}

/** One valid lap's stats.LapStat fields the tiles read (null = no signal, never 0). */
interface LapStat { idx: number; vmax: number | null; vmin: number | null; lat: number | null; brk: number | null
  brakeS: number | null; brakeN: number | null; coastS: number | null }

/** stats.SessionStats.lap_stats, as statsTables.perLapRows reduces it for the PER LAP grid. */
function lapStats(p: TilesInput): LapStat[] {
  return p.valid.map((i) => {
    const { v } = p.arrays(i)
    let vmax: number | null = null, vmin: number | null = null
    if (v.length) { vmax = -Infinity; vmin = Infinity; for (const x of v) { if (x > vmax) vmax = x; if (x < vmin) vmin = x } }
    let lat: number | null = null, brk: number | null = null, brakeS: number | null = null, brakeN: number | null = null, coastS: number | null = null
    if (p.g) {
      const [t0, t1] = lapWindow(p, i)
      let la = -Infinity, lo = Infinity, nla = 0, nlo = 0
      for (let k = 0; k < p.g.t.length; k++) {
        const t = p.g.t[k]!
        if (!(t >= t0 && t < t1)) continue
        const a = p.g.lat[k]!, b = p.g.long[k]!
        if (Number.isFinite(a)) { nla++; if (Math.abs(a) > la) la = Math.abs(a) }
        if (Number.isFinite(b)) { nlo++; if (b < lo) lo = b }
      }
      if (nla && nlo) { lat = la; brk = Math.max(0.0, -lo) }
      const ch = p.channel(i)
      brakeS = ch ? p.brakeTime(i) : 0.0
      brakeN = ch ? ch.events.length : 0
      coastS = ch ? ch.coasts.reduce((s, c) => s + c.duration, 0) : 0.0
    }
    return { idx: i, vmax, vmin, lat, brk, brakeS, brakeN, coastS }
  })
}

/** stats.top_speed_caption (0-based ids, shown 1-based). */
function topSpeedCaption(laps: number[]): string {
  const s = [...laps].sort((a, b) => a - b).map((i) => String(i + 1))
  if (!s.length) return 'top speed'
  if (s.length === 1) return `top speed · lap ${s[0]}`
  if (s.length === 2) return `top speed · laps ${s[0]} and ${s[1]}`
  return `top speed · laps ${s[0]}, ${s[1]} and ${s.length - 2} more`
}

export interface TilesInput extends PerLapInput {
  /** The trace the totals read: telemetry seconds, local metres, the 3D speed in m/s. */
  trace: { t: ArrayLike<number>; x: ArrayLike<number>; y: ArrayLike<number>; speed: ArrayLike<number> }
  /** The (first, last) kept fix's epoch ms, 0 where unstamped (Session._stats_wall_clock_ms). */
  wallMs: [number, number]
  /** Session.excluded_lap_ids (⊘, closed), and the clean laps (consistency_lap_ids) in order. */
  excluded: number
  clean: number[]
}

/** StatsView.refresh's SESSION, SPEED · G and DRIVING groups. */
export function statsTiles(p: TilesInput): StatsTiles {
  const valid = p.valid
  const rows = lapStats(p)
  const cleanSet = new Set(p.clean)
  const cleanRows = rows.filter((r) => cleanSet.has(r.idx))
  // --- SESSION
  const session: Tile[] = []
  const bits = [String(valid.length)]
  if (p.excluded) bits.push(`${p.excluded} ⊘`)
  if (p.warned.size) bits.push(`${p.warned.size} ⚠`)
  session.push({ caption: 'laps', value: valid.length ? bits.join(' · ') : DASH })
  const { t, x, y, speed } = p.trace
  const dur = t.length >= 2 ? t[t.length - 1]! - t[0]! : 0
  let keptShare: number | null = null
  if (dur > 0) {
    // the desktop hands the trace as Session.tv (km/h) and divides it back
    const v = Float64Array.from(speed, (s) => (s * 3.6) / 3.6)
    const recorded = fmtHms(dur), moving = fmtHms(movingTimeS(t, v))
    const same = recorded === moving
    session.push({ caption: same ? `${DURATION_CAPTION} · all moving` : DURATION_CAPTION, value: recorded })
    if (!same) session.push({ caption: 'moving', value: moving })
    const [m, kept] = pathDistance(x, y, t, v)
    keptShare = kept
    session.push({ caption: 'distance', value: kept >= MIN_KEPT_FRAC ? `${fx(m / 1000, 1)} km` : DASH })
    const a = clockHhmm(p.wallMs[0]), b = clockHhmm(p.wallMs[1])
    if (a && b) session.push({ caption: 'on track', value: `${a}–${b}` })
  } else {
    for (const c of [DURATION_CAPTION, 'moving', 'distance', 'on track']) session.push({ caption: c, value: DASH })
  }
  // stats.stint_count: WEB-65's stints() (statsStints.ts), the STINTS table's own split
  const lw = (i: number) => lapWindow(p, i)
  const runs = stints({ ids: p.clean, times: p.clean.map(p.lapTime), starts: p.clean.map((i) => lw(i)[0]),
    ends: p.clean.map((i) => lw(i)[1]), vmins: p.clean.map(() => null) }).length
  session.push({ caption: runs !== 1 ? 'runs' : 'runs · one continuous', value: runs ? String(runs) : DASH })

  // --- SPEED · G (hidden, heading and tiles, with no valid lap)
  let speedG: TileGroup | null = null
  // stats.slowest_corner's (laps, lowest, its lap): min() over (vmin, id) pairs
  let slow: [number, number, number] | null = null
  for (const r of cleanRows) if (r.vmin !== null) slow = slow === null ? [1, r.vmin, r.idx]
    : [slow[0] + 1, ...(r.vmin < slow[1] || (r.vmin === slow[1] && r.idx < slow[2]) ? [r.vmin, r.idx] : [slow[1], slow[2]])] as [number, number, number]
  if (valid.length) {
    let top: [number, number] | null = null
    for (const r of rows) if (r.vmax !== null && (top === null || r.vmax > top[0])) top = [r.vmax, r.idx]
    const tiles: Tile[] = []
    if (top) {
      const [best, lap] = top
      const tile = (k: number, unit: string): Tile => {
        const shown = fx(best * k, 1)
        const laps = rows.filter((r) => r.vmax !== null && fx(r.vmax * k, 1) === shown).map((r) => r.idx)
        return { caption: topSpeedCaption(laps.length ? laps : [lap]), value: `${shown} ${unit}` }
      }
      tiles.push({ ...tile(1, 'km/h'), mph: tile(MPH, 'mph') })
    } else tiles.push({ caption: 'top speed', value: DASH })
    const vmins = cleanRows.flatMap((r) => (r.vmin === null ? [] : [r.vmin]))
    const vmin = (k: number, unit: string): Tile => ({ caption: VMIN_CAPTION, value: vmins.length ? `${fx(median(vmins) * k, 1)} ${unit}` : DASH })
    tiles.push({ ...vmin(1, 'km/h'), mph: vmin(MPH, 'mph') })
    const lat = cleanRows.flatMap((r) => (r.lat === null ? [] : [r.lat]))
    const brk = cleanRows.flatMap((r) => (r.brk === null ? [] : [r.brk]))
    tiles.push({ caption: 'peak lateral g', value: lat.length ? `${fx(Math.max(...lat), 2)} g` : DASH })
    tiles.push({ caption: 'peak braking g', value: brk.length ? `${fx(Math.max(...brk), 2)} g` : DASH })
    speedG = { heading: 'SPEED · G', tiles, ...(p.g ? {} : { note: NO_GMETER_NOTE }) }
  }

  // --- DRIVING (hidden without a driving signal on a valid lap)
  let driving: TileGroup | null = null
  const env = gripEnvelope(p)
  if (rows.some((r) => r.brakeS !== null || r.brakeN !== null || r.coastS !== null)) {
    const pick = (k: 'brakeS' | 'brakeN' | 'coastS') => cleanRows.flatMap((r) => (r[k] === null ? [] : [r[k]!]))
    const brake = pick('brakeS'), counts = pick('brakeN'), coast = pick('coastS')
    const lack = !(brake.length || counts.length || coast.length)
    let longest: number | null = null
    if (p.g && p.clean.length) {
      longest = 0
      for (const i of p.clean) for (const c of p.channel(i)?.coasts ?? []) longest = Math.max(longest, c.duration)
    }
    driving = { heading: lack ? `DRIVING · needs 1 clean lap` : 'DRIVING', tiles: [
      { caption: BRAKE_TILE_CAPTION, value: brake.length ? `${fx(median(brake), 1)} s` : DASH },
      { caption: BRAKE_N_CAPTION, value: counts.length ? fx(median(counts), 0) : DASH },
      { caption: COAST_CAPTION, value: coast.length ? `${fx(median(coast), 1)} s` : DASH },
      { caption: LONGEST_COAST_CAPTION, value: longest === null ? DASH : `${fx(longest, 1)} s` },
      { caption: GRIP_CAPTION, value: env === null ? DASH : `${fx(env, 2)} g` },
    ] }
  }
  return { session: { heading: 'SESSION', tiles: session }, speed: speedG, driving, env, tip: { kept: keptShare, slow } }
}

/** stats.SessionStats.gg_envelope: p98 of the combined g over the clean laps' windows, the cloud
 *  strided to ≤ 4000 points first (_cloud_over). WEB-67: the friction circle's dashed ring too. */
export function gripEnvelope(p: TilesInput): number | null {
  const g = p.g
  if (!g || !p.clean.length) return null
  const ws = p.clean.map((i) => lapWindow(p, i))
  const lat: number[] = [], lon: number[] = []
  for (let k = 0; k < g.t.length; k++) {
    const t = g.t[k]!
    if (ws.some(([a, b]) => t >= a && t < b)) { lat.push(g.lat[k]!); lon.push(g.long[k]!) }
  }
  if (!lat.length) return null
  const stride = Math.max(1, Math.ceil(lat.length / CLOUD_MAX))
  const c: number[] = []
  for (let k = 0; k < lat.length; k += stride) { const h = Math.hypot(lat[k]!, lon[k]!); if (Number.isFinite(h)) c.push(h) }
  return c.length ? percentile(c, ENVELOPE_PCT) : null
}
