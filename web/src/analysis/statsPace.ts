// WEB-47: the Stats page's PACE tiles and its DATA TRUST card, as the desktop prints them.
//
// PACE (stats_panel.StatsView.refresh, stats.pace_figures, bests.best_rolling_lap): six tiles —
// best lap, median lap, race pace, best rolling, σ lap, trend — each a (caption, value) pair, the
// caption saying what a dashed figure needs ("race pace · needs 3 clean laps in a row"). The
// sparkline under the desktop's tiles is not ported (a chart, not a cell).
//
// DATA TRUST (stats_trust.TrustSection.refresh): the rows the browser can state from what it has —
// the start/finish line, the track, the laps left out, the ⚠ kinds, the brief crossings, the
// g-meter's source, and (WEB-68) Timing: the clock and the quality gate's rejected-fix share
// (./timing.ts), and (WEB-71) Video sync (the fit's drift reading beside the GPS lag applied) and GPS
// quality over time (the per-second quality strip, ./quality.ts), (WEB-74) Break in series and
// Chapter not read (skipped / desynced chapters, ./unread.ts) and (WEB-73) the Rotation cross-check
// (./rotation.ts): every row of the card. WEB-50 ports the IMU↔GPS cross-check row, off the
// g-meter's own CrossCheck; WEB-71 its PARTIAL-GPS clauses (gmeter.ts GpsCoverage). DOM-free: the
// view only lays the rows out.

import { chapterTrustRows, type ChapterTrust } from './unread'
import type { Lap, TimingQuality } from '../contracts'
import { degraded as timingDegraded, detail as timingDetail, timingRow } from './timing'
import { median, percentile, sigma } from './np'
import { fmtSigned, fmtTime, pyRound } from './statsTables'
import { pyFixed } from './ideal'
import type { AxisCheck, CrossCheck, GpsCoverage } from './gmeter'
import { GAIN_MIN_LAT_RMS, axisRefusal, axisSummary, checkedOver, coverageRefusal, coverageSummary, crossSummary, notChecked } from './gmeter'
import type { StripRow } from './quality'
import { lagClause, rotationMeasured, rotationRow, type RotationCheck } from './rotation'

const DASH = '—'
export const RACE_PACE_N = 3, ROLLING_RUN_N = 2, TREND_MIN_LAPS = 6, TREND_STEADY_BAND = 0.02
export const MIN_SPREAD_LAPS = 3, MIN_MIDDLE_HALF_N = 5
const PB_PRECISION_S = 0.07, ESTIMATED_CLOCK_TIE_S = 0.15   // library / lap_race
export const RACE_PACE_CAPTION = `race pace · best ${RACE_PACE_N}-lap mean`
const SIGMA_CAPTION = 'σ lap', ROLLING_CAPTION = 'best rolling'
const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

/** stats.Shortfall */
interface Shortfall { need: number; have: number; inARow?: boolean }
const shortCaption = (w: Shortfall) => `needs ${plural(w.need, 'clean lap')}${w.inARow ? ' in a row' : ''}`
/** stats.blank_caption: the figure's name (up to its first " · ") and what it needs. */
const blank = (caption: string, w: Shortfall) => `${caption.split(' · ')[0]} · ${shortCaption(w)}`

/** stats.consecutive_runs */
export function runs(ids: number[]): number[][] {
  const out: number[][] = []
  for (const i of ids) {
    const last = out[out.length - 1]
    if (last && i === last[last.length - 1]! + 1) last.push(i)
    else out.push([i])
  }
  return out
}

/** stats.best_consecutive_mean(values, n, ids): np.convolve's window means, never across an id gap. */
export function bestConsecutiveMean(values: number[], ids: number[], n = RACE_PACE_N): number | null {
  if (values.length < n) return null
  const pos = new Map(ids.map((i, k) => [i, k]))
  let best: number | null = null
  for (const run of runs(ids)) {
    if (run.length < n) continue
    const w = run.map((i) => values[pos.get(i)!]!)
    for (let k = 0; k + n <= w.length; k++) {
      // np.convolve(w, ones(n)/n, 'valid'): Σ w[k+j]·(1/n)
      let m = 0
      for (let j = 0; j < n; j++) m += w[k + j]! * (1 / n)
      if (Number.isFinite(m)) best = best === null ? m : Math.min(best, m)
    }
  }
  return best
}

/** stats.theil_sen_slope(values, x) */
export function theilSen(a: number[], x: number[]): number | null {
  if (a.length < 2) return null
  const s: number[] = []
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const dx = x[j]! - x[i]!
    if (dx !== 0) s.push((a[j]! - a[i]!) / dx)
  }
  return s.length ? median(s) : null
}

/** stats.fmt_middle_half (the lap floor) */
export function fmtMiddleHalf(w: number | null): string | null {
  if (w === null) return null
  // (its third-decimal branch, a width under MARK_MIN_MIDDLE_HALF_S, is unreachable at the lap floor)
  if (w < PB_PRECISION_S) return `< ${PB_PRECISION_S.toFixed(2)} s`
  return `${w.toFixed(2)} s`
}

/** One lap's columns, as the core's lapColumns hands them (telemetry seconds, local metres). */
export interface RollingCols { t: ArrayLike<number>; x: ArrayLike<number>; y: ArrayLike<number>; dist: ArrayLike<number> }

/** np.gradient (edge_order 1), normalized to unit length; a zero step keeps a zero vector. */
function tangents(x: ArrayLike<number>, y: ArrayLike<number>): [Float64Array, Float64Array] {
  const n = x.length, tx = new Float64Array(n), ty = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? 0 : i - 1, b = i === n - 1 ? n - 1 : i + 1, h = i === 0 || i === n - 1 ? 1 : 2
    const gx = (x[b]! - x[a]!) / h, gy = (y[b]! - y[a]!) / h
    const nn = Math.hypot(gx, gy) || 1
    tx[i] = gx / nn; ty[i] = gy / nn
  }
  return [tx, ty]
}

/** bests.Bests.best_rolling_lap: the fastest complete loop from any track position — each anchor
 *  on lap a, to lap a+1's same-direction closest approach (sub-sample refined, ≤ 3 m) — never
 *  slower than the best candidate lap. `valid`: valid lap ids; `out(i)`: lap_out_of_bests. */
export function bestRollingLap(valid: number[], candidates: number[], lapTime: (i: number) => number,
  out: (i: number) => boolean, cols: (i: number) => RollingCols): number | null {
  if (!valid.length || !candidates.length) return null
  let best = Math.min(...candidates.map(lapTime))
  const vs = new Set(valid)
  for (const a of valid) {
    const b = a + 1
    if (!vs.has(b) || out(a) || out(b)) continue
    const A = cols(a), B = cols(b)
    const na = A.t.length, nb = B.t.length
    if (na < 2 || nb < 2) continue
    const totA = A.dist[na - 1]!, totB = B.dist[nb - 1]!
    if (totA <= 0 || totB <= 0) continue
    if (Math.abs(B.t[0]! - A.t[na - 1]!) > 1e-3) continue
    const k = Math.max(5, Math.trunc(0.02 * nb))
    const sb = new Float64Array(nb)
    for (let j = 0; j < nb; j++) sb[j] = B.dist[j]! / totB
    const [tax, tay] = tangents(A.x, A.y), [tbx, tby] = tangents(B.x, B.y)
    const proj = (j0: number, j1: number, i: number): [number, number] => {
      const vx = B.x[j1]! - B.x[j0]!, vy = B.y[j1]! - B.y[j0]!
      const len2 = vx * vx + vy * vy
      let u = len2 > 0 ? ((A.x[i]! - B.x[j0]!) * vx + (A.y[i]! - B.y[j0]!) * vy) / len2 : 0
      u = Math.min(1, Math.max(0, u))
      const qx = B.x[j0]! + u * vx, qy = B.y[j0]! + u * vy
      return [(qx - A.x[i]!) ** 2 + (qy - A.y[i]!) ** 2, B.t[j0]! + u * (B.t[j1]! - B.t[j0]!)]
    }
    for (let i = 0; i < na; i++) {
      const s = A.dist[i]! / totA
      let lo = 0, hi = nb                       // np.searchsorted(sb, s), side 'left'
      while (lo < hi) { const m = (lo + hi) >> 1; if (sb[m]! < s) lo = m + 1; else hi = m }
      const c = Math.min(nb - 1, lo)
      let bestD = Infinity, j = Math.min(nb - 1, Math.max(0, c - k))
      for (let o = -k; o <= k; o++) {
        const q = Math.min(nb - 1, Math.max(0, c + o))
        const d2 = tax[i]! * tbx[q]! + tay[i]! * tby[q]! >= 0.5 ? (B.x[q]! - A.x[i]!) ** 2 + (B.y[q]! - A.y[i]!) ** 2 : Infinity
        if (d2 < bestD) { bestD = d2; j = q }
      }
      if (!Number.isFinite(bestD)) continue
      const [d2lo, tlo] = proj(Math.max(j - 1, 0), j, i)
      const [d2hi, thi] = proj(j, Math.min(j + 1, nb - 1), i)
      if (Math.min(d2lo, d2hi) > 9) continue      // _ROLLING_MATCH_MAX_M ** 2
      const w = (d2lo <= d2hi ? tlo : thi) - A.t[i]!
      if (w < best) best = w
    }
  }
  return best
}

export interface PaceTable { heading: string; rows: { caption: string; value: string }[] }

/** The PACE tiles, in the desktop's grid order. `laps`: the closed laps; `rolling`: best_rolling_lap
 *  (null with no valid lap); `estimated`: the media-clock fallback (TimingQuality.media_clock). */
export function paceTable(laps: readonly Lap[], rolling: number | null, estimated: boolean): PaceTable {
  const clean = laps.filter((l) => l.clean)
  const times = clean.map((l) => l.timeS), ids = clean.map((l) => l.n - 1)
  const n = times.length
  if (!n) {
    return { heading: `PACE · ${shortCaption({ need: 1, have: 0 })}`, rows: [
      { caption: 'best lap', value: DASH }, { caption: 'median lap', value: DASH },
      { caption: RACE_PACE_CAPTION, value: DASH }, { caption: ROLLING_CAPTION, value: DASH },
      { caption: SIGMA_CAPTION, value: DASH }, { caption: 'trend', value: DASH }] }
  }
  const best = Math.min(...times)
  const run = Math.max(0, ...runs(ids).map((r) => r.length))
  const race = bestConsecutiveMean(times, ids)
  const trend = n >= TREND_MIN_LAPS ? theilSen(times, ids) : null
  const sig = n >= MIN_SPREAD_LAPS ? sigma(times) : null
  const mh = n >= MIN_MIDDLE_HALF_N ? percentile(times, 75) - percentile(times, 25) : null
  const mhText = fmtMiddleHalf(mh)
  let sigCap = mhText === null ? SIGMA_CAPTION : `${SIGMA_CAPTION} · middle half spans ${mhText}`
  if (n < MIN_SPREAD_LAPS) sigCap = blank(sigCap, { need: MIN_SPREAD_LAPS, have: n })
  const verdict = trend === null ? null : trend <= -TREND_STEADY_BAND ? 'improving' : trend >= TREND_STEADY_BAND ? 'fading' : 'steady'
  // stats.rolling_shown / rolling_caption: dashed under ROLLING_RUN_N clean laps in a row; "level"
  // with the best lap under the timing step.
  const short = run < ROLLING_RUN_N
  const shown = short ? null : rolling
  const floor = estimated ? ESTIMATED_CLOCK_TIE_S : PB_PRECISION_S
  const level = shown !== null && Number.isFinite(shown) && Number.isFinite(best) && Math.abs(best - shown) < floor
  return { heading: 'PACE', rows: [
    { caption: 'best lap', value: fmtTime(best) },
    { caption: `median · ${n} clean lap${n === 1 ? '' : 's'}`, value: fmtTime(median(times)) },
    { caption: race === null ? blank(RACE_PACE_CAPTION, { need: RACE_PACE_N, have: run, inARow: true }) : RACE_PACE_CAPTION,
      value: race === null ? DASH : fmtTime(race) },
    { caption: short ? blank(ROLLING_CAPTION, { need: ROLLING_RUN_N, have: run, inARow: true })
      : level ? `${ROLLING_CAPTION} · level` : ROLLING_CAPTION, value: shown === null ? DASH : fmtTime(shown) },
    { caption: sigCap, value: sig === null ? DASH : `${sig.toFixed(2)} s` },
    { caption: verdict === null ? blank('trend', { need: TREND_MIN_LAPS, have: n }) : `trend · ${verdict}`,
      value: verdict === null ? DASH : `${fmtSigned(trend!, 2)} s/lap` },
  ] }
}

// ---- DATA TRUST

/** stats_trust._plus_minus: "28 ± 3", the ± rounded up to one significant figure (two from a 1). */
function plusMinus(value: number, sigma: number): string {
  let place = 1
  if (sigma > 0) {
    place = -Math.floor(Math.log10(sigma))
    if (sigma * 10 ** place < 2) place += 1
    place = Math.min(1, place)
  }
  const unit = 10 ** -place
  const s = Math.max(Math.ceil(sigma / unit - 1e-9) * unit, unit)
  const v = pyRound(value / unit, 0) * unit
  const d = Math.max(place, 0)
  let text = pyFixed(v, d)
  if (Number(text) === 0) text = pyFixed(0, d)
  return `${text.replace('-', '−')} ± ${pyFixed(s, d)}`
}

/** stats_trust._video_sync (the web's clock always comes from media_clock.fit, so a fitted map
 *  has its drift reading): [caveat, lead, words, rest, tone]; no tone on the plain description. */
export function videoSync(p: NonNullable<TrustInput['sync']>): { caveat: boolean; lead: string; words: string; rest: string; tone?: Tone } {
  const c = p.clock, span = p.span !== null && p.span > 0 ? p.span : null
  const fitted = c.rate !== 1 || c.offset !== 0
  const reading = c.rateFitted !== undefined && c.rateSigma !== undefined
    ? { estimate: c.rateFitted * 1e6, uncertainty: Math.abs(c.rateSigma) * 1e6, applied: (c.rate - 1) * 1e6 } : null
  let rate: string | null = null, secs: string | null = null, measured = true, removedAll = true, removed: string | null = null
  let removedOf = '', blurred = ''
  if (reading === null) {
    const ppm = Math.abs(c.rate - 1) * 1e6
    rate = `${pyFixed(ppm, 1)} ppm`
    secs = span ? `${pyFixed(ppm * 1e-6 * span, 2)} s` : null
    removed = secs
  } else {
    const sigma = reading.uncertainty, known = Number.isFinite(sigma) && Number.isFinite(reading.estimate)
    if (known) rate = `${plusMinus(reading.estimate, sigma)} ppm`
    measured = known && Number.isFinite(sigma) && Math.abs(reading.estimate) >= 3 * sigma   // DRIFT_RATE_MIN_SIGMAS
    let small: boolean
    if (span) {
      secs = `${pyFixed(Math.abs(reading.estimate) * 1e-6 * span, 2)} s`
      removed = `${pyFixed(Math.abs(reading.applied) * 1e-6 * span, 2)} s`
      small = removed === '0.00 s'
    } else {
      removed = `${pyFixed(Math.abs(reading.applied), 1)} ppm`
      small = removed === '0.0 ppm'
    }
    removedAll = measured && secs !== null && removed === secs
    removedOf = small && span ? 'less than 0.01 s of it' : small ? 'less than 0.1 ppm of it' : `${removed} of it`
    blurred = 'its clock drift cannot be told from zero over this length' + (rate ? ` (${rate})` : '')
  }
  if (p.applied) {
    let tail: string
    if (!fitted) tail = '; that is removed'
    else if (measured) {
      const drifted = rate + (secs ? ` (${secs} across this recording)` : '')
      tail = removedAll || reading === null ? ` and its clock drifted ${drifted}; both are removed`
        : ` and its clock drifted ${drifted}; the lag is removed, and ${removed} of the drift`
    } else tail = `, which is removed; ${blurred}, so ${removedOf} is removed`
    return { caveat: false, lead: '', words: 'corrected', tone: 'neutral',
      rest: ` — telemetry is lined up to the frame, in the app and in exports: the GPS ran ${pyFixed(Math.abs(p.applied), 2)} s late${tail}` }
  }
  if (fitted) {
    const taken = !measured ? blurred.replace('its clock drift', "the two clocks' drift") + `, so ${removedOf} is taken out`
      : removedAll || reading === null ? `the two clocks' ${rate} drift is taken out` + (secs ? `, ${secs} across this recording` : '')
      : `the two clocks' ${rate} drift` + (secs ? ` (${secs} across this recording)` : '') + ` is measured, and ${removed} of it is taken out`
    return { caveat: true, lead: `${taken}, but this recording's `, words: 'GPS-timestamp lag could not be measured', tone: 'caution',
      rest: ' — so the speed, Δ and map dot drawn over the video may trail the picture by the receiver\'s own fix latency, which ' +
        'measures around half a second on the recordings where it can be measured. Lap times are differences taken on one clock and are unaffected.' }
  }
  if (p.media) {
    return { caveat: false, lead: '', words: '', rest: 'this camera writes no GPS clock of its own, so the telemetry and the picture are ' +
      'already on one clock — there is nothing to convert, and nothing is shifted.' }
  }
  return { caveat: true, lead: '', words: 'the picture↔telemetry map could not be fitted on this recording', tone: 'caution',
    rest: ', so everything drawn over the video keeps the uncorrected mapping — which drifts from the picture by up to about 0.2 s by ' +
      'the end of a long session. Lap times are differences taken on one clock and are unaffected.' }
}

export type Tone = 'good' | 'caution' | 'bad' | 'neutral'
/** One card row: `value` = lead + words + the rest; `words` (with its `tone`) is the verdict the
 *  desktop sets apart (stats_trust.VERDICT_FIRST); absent on a plain description. */
export interface TrustRow { term: string; value: string; caveat: boolean; lead?: string; words?: string; tone?: Tone }

const AGREE_MIN_CORR = 0.7   // gmeter.AGREE_MIN_CORR: under it (printed r) an agreement is a "loose fit"
/** f"{n:,}" */
const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

const LEFT_OUT = 'left out of bests, σ, pace, g peaks, braking, coasting and grip envelope'
const PHRASE: Record<string, [string, string]> = {
  open: ["doesn't end where it started", "don't end where they started"],
  band: ['off the session median', 'off the session median'],
  stopped: ['with a stop', 'with a stop'],
  hand: ['left out by you', 'left out by you'],
  way: ['driven the other way round', 'driven the other way round'],
}

/** _signal.too_brief_note */
function tooBriefNote(n: number): string {
  if (n <= 0) return ''
  return `${n} other start/finish crossing${n === 1 ? '' : 's'} ${n === 1 ? 'was' : 'were'} too brief to count as a lap.`
}

export interface TrustInput {
  laps: readonly Lap[]
  /** The segmenter's closed pieces (lap_count − 1), slivers included. */
  closed: number
  /** Why each excluded (⊘) lap was left out, by 0-based id: 'open' | 'band' | 'stopped'. */
  excluded: Map<number, string>
  trackName: string | null
  provisional: boolean
  /** `own`: its sideways g is another logger's own sensor's (WEB-285). */
  g: { source: 'accl' | 'gps'; own?: true; refusal?: string } | null
  /** The g-meter's IMU↔GPS cross-check (gmeter.CrossCheck), or null: no IMU, a refused one, or no
   *  GPS trajectory to check it against. */
  cross?: CrossCheck | null
  /** WEB-68: the GPS timing quality (Session.timing); absent: no Timing row. */
  quality?: TimingQuality
  /** WEB-71: the Video sync row's inputs (stats_trust._video_sync): the fitted map without the GPS
   *  lag, the lag applied (0: none), the recording's video length, the media-clock fallback. */
  sync?: { clock: { rate: number; offset: number; rateFitted?: number; rateSigma?: number }; applied: number; span: number | null; media: boolean }
  /** WEB-71: the partial-GPS coverage (gmeter.GpsCoverage), or null / absent on any other recording. */
  coverage?: GpsCoverage | null
  /** WEB-71: the quality strip's verdict and the valid laps it grades (./quality.ts); absent: no row. */
  strip?: StripRow | null
  /** WEB-73: Session.rotation_cross (./rotation.ts); null / absent: no row. */
  rotation?: RotationCheck | null
  /** WEB-74: the skipped and desynced chapters (./unread.ts); absent: neither row. */
  chapters?: ChapterTrust | null
}

/** _signal.exclusion_summary: "2 don't end where they started, 1 off the session median". */
export function exclusionSummary(excluded: ReadonlyMap<number, string>): string {
  const counts = new Map<string, number>()
  for (const why of excluded.values()) counts.set(why, (counts.get(why) ?? 0) + 1)
  const order = ['open', 'band', 'stopped', 'hand', 'way', ...[...counts.keys()].filter((k) => !(k in PHRASE)).sort()]
  return order.filter((k) => counts.has(k)).map((k) => {
    const c = counts.get(k)!, ph = PHRASE[k] ?? [k, k]
    return `${c} ${c === 1 ? ph[0] : ph[1]}`
  }).join(', ')
}

/** CrossCheck.lat_gain, .gain_measurable, .loose_fit and stats_trust's `measured` figures. */
function crossFigures(c: CrossCheck) {
  const gain = c.latRmsAccl / Math.max(c.latRmsGps, 1e-9)
  const weighed = c.latRmsGps >= GAIN_MIN_LAT_RMS
  const loose = c.ok && pyRound(c.latCorr, 2) < AGREE_MIN_CORR    // on the printed r
  const measured = `lateral r=${fmtSigned(c.latCorr, 2)} · lateral gain ×${gain.toFixed(2)} · longitudinal ` +
    `r=${fmtSigned(c.longCorr, 2)} · ${grouped(c.n)} samples`
  return { gain, weighed, loose, measured }
}

/** WEB-76: one paragraph of the DATA TRUST card's hover — a sentence computed here, or
 *  [code, ...figures] for a fixed paragraph the Stats page's lazy statsHovers.ts holds, so the
 *  worker carries the figures and never the prose (TRUST_TIP there, in this order). */
export type TrustTip = string | [number, ...string[]]
export type TipInput = Pick<TrustInput, 'quality' | 'sync' | 'strip' | 'coverage' | 'cross' | 'rotation'> & {
  /** gmeter.AxisCheck: its summary joins the hover only when it refused the accelerometer. */
  axis?: AxisCheck | null
  /** Session.rotation_device(): the camera's DVNM ("" → "camera"). */
  device?: string
}
/** stats_trust.TrustSection.refresh's `tips`, in its order ("\n\n".join, statsHovers.trustHover). */
export function trustTips(p: TipInput): TrustTip[] {
  const tips: TrustTip[] = []
  const q = p.quality
  if (q) {
    tips.push([q.inLaps ? 0 : 1])
    if (timingDegraded(q)) tips.push(timingDetail(q))
  }
  if (p.sync) tips.push([2])
  if (p.strip) tips.push([3])
  if (p.axis && axisRefusal(p.axis)) tips.push(axisSummary(p.axis))
  if (p.coverage) tips.push(coverageSummary(p.coverage))
  const c = p.cross
  if (c) {
    const f = crossFigures(c)
    tips.push(`IMU↔GPS, measured: ${f.measured}.`, crossSummary(c, f.gain, f.weighed, f.loose), [4])
  }
  const r = p.rotation
  if (r) {
    tips.push(`Rotation, measured (${rotationRow(r).words}): ${rotationMeasured(r)}.`, [5])
    const lag = lagClause(r)
    if (lag) tips.push([6, lag, fmtSigned(r.lagCorr, 2), fmtSigned(r.lagCorrAtZero, 2)])
    tips.push([7, p.device || 'camera', grouped(r.n)])
  }
  return tips
}

/** stats_trust.TrustSection.refresh, the ported rows in its order. */
export function trustRows(p: TrustInput): TrustRow[] {
  const rows: TrustRow[] = []
  const say = (term: string, caveat: boolean, words: string, tone: Tone, rest: string, lead = '') =>
    rows.push({ term, value: lead + words + rest, caveat, words, tone, ...(lead ? { lead } : {}) })
  const valid = p.laps.filter((l) => l.valid)
  if (valid.length && p.provisional) {
    say('Start/finish line', true, 'auto-fitted, not confirmed', 'caution',
      ' — every lap time and split below is measured from an arbitrary point. Drag it on the map.')
  }
  if (p.trackName === null) {
    say('Track', true, 'unknown', 'caution', ' — not in the track database, so the start/finish line could not be placed for you.')
  }
  const nx = p.excluded.size
  const brief = Math.max(0, p.closed - (valid.length + nx))
  if (nx) {
    const why = exclusionSummary(p.excluded)
    say('Statistics use', true, `${valid.length} of the ${plural(valid.length + nx, 'lap')} found`, 'caution',
      ` — ${nx} ⊘ excluded${why ? `: ${why}` : ''} (see the Laps tab).${brief ? ` ${tooBriefNote(brief)}` : ''}`)
  }
  const kind = (k: Lap['excludedBy']) => valid.filter((l) => l.excludedBy === k).map((l) => l.n).sort((a, b) => a - b)
  const dropouts = kind('dropout'), offLine = kind('off-line'), gap = kind('missing-chapter')
  const named = (ns: number[]) => ns.length === 1 ? `lap ${ns[0]}` : `laps ${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`
  if (dropouts.length) say('GPS dropout', true, `at ${dropouts.length} of ${plural(valid.length, 'lap')}`, 'caution', ` — flagged ⚠ and ${LEFT_OUT}`)
  if (offLine.length) say('Off the line', true, named(offLine), 'caution', ` left the line the other laps drive — flagged ⚠ and ${LEFT_OUT}`)
  if (gap.length) say('Missing chapter', true, named(gap), 'caution', ` ${gap.length === 1 ? 'was' : 'were'} timed across a missing chapter — flagged ⚠ and ${LEFT_OUT}`)
  // WEB-74: Break in series, then Chapter not read (data_quality.break_in_series_parts / unread_end_parts)
  if (p.chapters) for (const [term, count, rest] of chapterTrustRows(p.chapters)) say(term, true, count, 'caution', rest)
  if (brief && !nx) {
    const note = tooBriefNote(brief)
    const count = note.slice(0, note.indexOf(brief === 1 ? ' was ' : ' were '))
    say('Crossings', false, count, 'neutral', note.slice(count.length))
  }
  // WEB-68: the timing clock and the GPS quality gate's rejected share (TimingQuality, ./timing.ts)
  if (p.quality) {
    const r = timingRow(p.quality)
    if (r.tone) say('Timing', r.caveat, r.words, r.tone, r.rest, r.lead)
    else rows.push({ term: 'Timing', value: r.rest, caveat: r.caveat })
  }
  // WEB-71: Video sync — what the picture↔telemetry map corrected
  if (p.sync) {
    const r = videoSync(p.sync)
    if (r.tone) say('Video sync', r.caveat, r.words, r.tone, r.rest, r.lead)
    else rows.push({ term: 'Video sync', value: r.rest, caveat: r.caveat })
  }
  // WEB-71: GPS quality over time — the strip's verdict, the laps it degrades, and the tone rules
  const st = p.strip
  if (st) {
    const what = st.holes ? 'a dropout or a second below good' : 'a second below good'
    const note = st.degraded && valid.length
      ? ` · ${st.degraded} of ${plural(valid.length, 'lap')} contain${st.degraded === 1 ? 's' : ''} ${what}` : ''
    let { lead, words, rest: said, tone } = st
    const lapProblem = !!(st.degraded || dropouts.length)
    if (tone === 'good' && (dropouts.length || (p.quality && timingDegraded(p.quality)))) { said = lead + words + said; lead = ''; words = '' }
    else if (tone === 'caution' && !lapProblem) tone = 'neutral'
    const rest = `${said}${note} — the bar under the scrubber shows where`
    if (words) say('GPS quality over time', st.holed > 0, words, tone, rest, lead)
    else rows.push({ term: 'GPS quality over time', value: lead + rest, caveat: st.holed > 0 })
  }
  if (p.g) {
    const value = `${p.g.source === 'accl' ? 'IMU' : p.g.own ? "The logger's own sensor:" : 'GPS'} lateral · GPS-derived longitudinal`
    const notShown = coverageRefusal(p.coverage)
    if (p.g.refusal) say('g-meter', true, 'the accelerometer was not used', 'caution', `: ${p.g.refusal}`, `${value} — `)
    else if (notShown) rows.push({ term: 'g-meter', value: `${value} — the accelerometer is not shown: ${notShown}`, caveat: false })
    else rows.push({ term: 'g-meter', value, caveat: false })
  } else {
    say('g-meter', true, 'no accelerometer in this recording', 'caution', ' — lateral g, braking g and grip are unavailable.')
  }
  const c = p.cross
  if (c) {
    // stats_trust: the verdict in words, the figures only when the two DISAGREE; a loose fit or an
    // unweighed agreement is neutral, never green.
    const { gain, weighed, loose, measured } = crossFigures(c)
    const tone: Tone = !c.ok ? 'bad' : weighed && !loose ? 'good' : 'neutral'
    const words = !c.ok ? 'DISAGREE' : loose ? 'loose fit' : 'agree'
    let rest = !c.ok ? ` · ${measured}`
      : loose ? ` · the g-meter's cornering follows the GPS path's only loosely (r = ${c.latCorr.toFixed(2)}), so their sizes were not compared`
      : weighed ? ` · the g-meter's cornering force matches the GPS path's within ${Math.max(Math.abs(gain - 1) * 100, 1).toFixed(0)} %`
      : " · the g-meter's cornering follows the GPS path's (its scale could not be weighed: too little cornering)"
    // WEB-71: checked only where GPS exists — about the ACCELEROMETER, and over how much
    if (p.coverage) rest = rest.replaceAll("the g-meter's cornering", "the accelerometer's cornering") + ` (${checkedOver(p.coverage)})`
    say('IMU↔GPS cross-check', !c.ok, words, tone, rest)
  } else if (p.coverage) {
    say('IMU↔GPS cross-check', true, 'not checked', 'caution', ` · ${notChecked(p.coverage)}`)
  }
  if (p.rotation) { const r = rotationRow(p.rotation); say('Rotation cross-check', r.caveat, r.words, r.tone, r.rest) }
  return rows
}
