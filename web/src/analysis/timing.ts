// WEB-68: the desktop's GPS timing QUALITY (studio/data_quality.py TimingQuality, judged by
// studio/load.py load_recording and Session.timing_quality): the share of MOVING raw fixes the
// quality gate rejected (signal.qualityOk: no 3D lock, DOP > 10, a non-finite position or speed),
// re-judged over the timed laps (first crossing to last) unless a rejected fix sits within the
// smoother's reach of either edge, and the laps' own vote (strictly more than half of the valid laps
// wearing the GPS-dropout ⚠ makes it low too). Computed in the worker from the raw fixes the scan
// already holds — one pass over them, no second read of the file — and posted on the Session.
//
// The words are TimingQuality's own (detail, cost_parts, the lap vote's), for the surfaces that
// print them: DATA TRUST's Timing row, the MOMENTS caveat, the IDEAL LAP tiles' mute, the Stats
// page's no-laps prose. DOM-free.

import type { TimingQuality } from '../contracts'
import { median } from './np'
import { pyRound } from './statsTables'
import { SMOOTH_REACH_FIXES } from './laps'
import { MIN_START_SPEED, qualityOk, type Fixes } from './signal'

export const DROPPED_FIX_CONCERN_FRAC = 0.08
export const EDGE_GUARD_FIXES = SMOOTH_REACH_FIXES + 1
export const LINE_DROPOUT_MAJORITY = 0.5
export const MEDIA_CLOCK_LAP_ERROR = 'up to ~0.15 s'
/** WEB-285: nothing was measured on another logger's files, so nothing is said to have been. */
export const LOGGER_LAP_ERROR = 'how far a lap time may be off was never measured'
const LOGGER_CLOCK = `This recording is from another logger, not a GoPro: ${LOGGER_LAP_ERROR}. Laps under 0.15 s apart are called level here, ` +
  'and the absolute times are approximate.'

/** The raw fixes' census before the gate: which moving fixes it rejects (load._gate_quality's
 *  "moving" — speed3d finite and over MIN_START_SPEED), the naive clock, the receiver's spacing. */
export interface Census { naive: Float64Array; rejected: Uint8Array; spacingS: number }

export function censusOf(f: Fixes): Census {
  const n = f.lat.length
  let m = 0
  const mv = new Uint8Array(n)
  for (let i = 0; i < n; i++) { const v = f.speed3d[i]; if (Number.isFinite(v) && v > MIN_START_SPEED) { mv[i] = 1; m++ } }
  const naive = new Float64Array(m), rejected = new Uint8Array(m)
  for (let i = 0, k = 0; i < n; i++) if (mv[i]) { naive[k] = f.naive[i]; rejected[k++] = qualityOk(f, i) ? 0 : 1 }
  // float(np.median(np.diff(raw_naive))) over EVERY raw fix, else 0.1
  let spacingS = 0.1
  if (n > 1) {
    const d = new Float64Array(n - 1)
    for (let i = 0; i + 1 < n; i++) d[i] = f.naive[i + 1] - f.naive[i]
    spacingS = median(d)
  }
  return { naive, rejected, spacingS }
}

/** np.interp(x, xp, fp): xp increasing, clamped at both ends; the segment found by a walk that
 *  carries on from the last one while `x` rises (the raw fixes are in time order), else afresh. */
export function interp(x: Float64Array, xp: Float64Array, fp: Float64Array): Float64Array {
  const out = new Float64Array(x.length), n = xp.length
  let lo = 0, prev = -Infinity
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    if (!(n > 0)) { out[i] = NaN; continue }
    if (v <= xp[0]) { out[i] = fp[0]; continue }
    if (v >= xp[n - 1]) { out[i] = fp[n - 1]; continue }
    if (!(v >= prev)) lo = 0
    prev = v
    while (xp[lo + 1] <= v) lo++
    const s = (fp[lo + 1] - fp[lo]) / (xp[lo + 1] - xp[lo])
    out[i] = s * (v - xp[lo]) + fp[lo]
  }
  return out
}

/** load_recording's verdict: the census placed on the telemetry axis (`keptNaive` → `times`), the
 *  whole-drive share, then TimingQuality.over_laps over `window` (or None below two crossings),
 *  then Session.timing_quality's lap vote. */
export function judge(c: Census, keptNaive: Float64Array, times: Float64Array, window: [number, number] | null,
  media: boolean, vote: { flagged: number; laps: number; atLine: number; inside: number }): TimingQuality {
  const t = interp(c.naive, keptNaive, times)
  const nAll = t.length
  let rejAll = 0
  for (let i = 0; i < nAll; i++) rejAll += c.rejected[i]
  const whole = nAll ? rejAll / nAll : 0
  const base = { media, moving: nAll, rejected: rejAll, spacingS: c.spacingS,
    lapDropouts: [vote.flagged, vote.laps] as [number, number], dropoutWhere: [vote.atLine, vote.inside] as [number, number] }
  const wholeDrive = { ...base, droppedFraction: whole, inLaps: null, movingFraction: whole, outsideS: 0 }
  if (!window) return wholeDrive
  const [lo, hi] = window
  const band = EDGE_GUARD_FIXES * c.spacingS
  let nIn = 0, rejIn = 0
  for (let i = 0; i < nAll; i++) {
    const v = t[i], r = c.rejected[i]
    if (r && ((v >= lo - band && v < lo) || (v > hi && v <= hi + band))) return wholeDrive
    if (v >= lo && v <= hi) { nIn++; rejIn += r }
  }
  return { ...base, droppedFraction: nIn ? rejIn / nIn : 0, inLaps: [nIn, rejIn], movingFraction: whole,
    outsideS: (rejAll - rejIn) * c.spacingS }
}

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`
const shareLow = (q: TimingQuality) => q.droppedFraction >= DROPPED_FIX_CONCERN_FRAC
/** TimingQuality.line_dropouts */
export const lineDropouts = (q: TimingQuality): boolean => {
  const [flagged, laps] = q.lapDropouts
  return laps > 0 && flagged > LINE_DROPOUT_MAJORITY * laps
}
export const lowGps = (q: TimingQuality): boolean => shareLow(q) || lineDropouts(q)
export const degraded = (q: TimingQuality): boolean => q.media || lowGps(q)
export const lowByLapVote = (q: TimingQuality): boolean => lineDropouts(q) && !shareLow(q)
export const droppedPct = (q: TimingQuality): number => pyRound(q.droppedFraction * 100, 0)

function lineWords(q: TimingQuality, short = false): string {
  const [flagged, laps] = q.lapDropouts
  const [atLine, inside] = q.dropoutWhere
  const count = `${flagged} of ${plural(laps, 'lap')}`
  if (!inside) return `GPS fixes ${short ? '' : 'are '}missing at the line on ${count}`
  if (!atLine) return `GPS dropped out inside ${count}`
  return `GPS dropped out in ${count}, at the line on ${atLine} of them`
}

export const lineSentence = (q: TimingQuality): string =>
  lineDropouts(q) ? `${lineWords(q)}, so lap times can't be trusted enough to judge a PB.` : ''

export function share(q: TimingQuality, were = false): string {
  const verb = were ? 'were rejected' : 'rejected'
  return q.inLaps ? `${droppedPct(q)}% of fixes inside your laps ${verb}` : `${droppedPct(q)}% of fixes ${verb}`
}

/** TimingQuality.untrusted() */
export const untrusted = (q: TimingQuality): string => [q.logger ? 'timed by another logger, whose clock was not measured' : q.media ? 'timing estimated from the video clock' : '',
  shareLow(q) ? `GPS quality low (${share(q)})` : lowGps(q) ? lineWords(q, true) : ''].filter(Boolean).join(' and ')

/** TimingQuality.detail() */
export function detail(q: TimingQuality): string {
  const low = lowGps(q)
  if (q.media) {
    let base = q.logger ? LOGGER_CLOCK : 'Lap times are estimated from the video clock (an older GoPro without GPS9), which places each GPS fix ' +
      `only to about ±0.05 s, a few further, so a lap can read ${MEDIA_CLOCK_LAP_ERROR} off. Not yet checked against ` +
      'official timing on such a camera — treat the absolute times as approximate.'
    if (low && !shareLow(q)) base += ` ${lineSentence(q)}`
    else if (low) base += ` GPS quality is also low: ${share(q, true)}, so the positions are less accurate too.`
    return base + ' See the note over the map.'
  }
  if (low && !shareLow(q)) return `${lineSentence(q)} See the note over the map.`
  if (low) {
    return `GPS quality low for this recording — ${share(q, true)}, so the positions (and the times derived from ` +
      'them) may be less accurate. See the note over the map.'
  }
  return ''
}

/** TimingQuality.cost_parts() */
export function costParts(q: TimingQuality): [string, string] {
  const media = q.media, low = lowGps(q)
  if (q.logger) return ['', `${LOGGER_LAP_ERROR}${low ? ', and GPS quality is low, so the positions are less accurate too' : ', so treat the absolute times as approximate'}`]
  if (low && !shareLow(q)) {
    const line = lineWords(q, true)
    if (!media) return [line, ", so lap times can't be trusted enough to judge a PB"]
    return ['', `a lap may read ${MEDIA_CLOCK_LAP_ERROR} off, and ${line}, so lap times can't be trusted enough to judge a PB`]
  }
  if (media && low) return ['', `a lap may read ${MEDIA_CLOCK_LAP_ERROR} off, and GPS quality is low, so the positions are less accurate too`]
  if (media) return ['', `a lap may read ${MEDIA_CLOCK_LAP_ERROR} off, so treat the absolute times as approximate`]
  if (low) return ['GPS quality low', ', so the positions and the times derived from them may be less accurate']
  return ['', '']
}

/** stats_trust's Timing row (term, value, caveat; words/tone/lead as statsPace's rows carry them). */
export function timingRow(q: TimingQuality): { caveat: boolean; words: string; tone: 'caution' | 'neutral' | ''; rest: string; lead: string } {
  const clock = q.logger ? "another logger's clock (not measured)" : q.media ? 'video clock (estimated)' : 'GPS9 true clock'
  const rest = ` · ${droppedPct(q)}% of ${q.inLaps ? 'fixes inside your laps' : 'moving fixes'} rejected`
  const [reason, costRest] = costParts(q)
  const cost = reason + costRest
  const join = lowByLapVote(q) && !q.media ? ', but ' : ' — '
  const tail = cost ? `${rest}${join}${cost}` : rest
  if (q.media) return { caveat: true, words: clock, tone: 'caution', rest: tail, lead: '' }
  if (degraded(q) && reason) return { caveat: true, words: reason, tone: 'caution', rest: costRest, lead: `${clock}${rest}${join}` }
  if (degraded(q)) return { caveat: true, words: '', tone: '', rest: `${clock}${tail}`, lead: '' }
  return { caveat: false, words: clock, tone: 'neutral', rest: tail, lead: '' }
}

// --- data_quality.no_laps_body_for, the web's branches: a Session always has a GPS trace (the
// worker refuses one without), and no start/finish line the user placed (timing_user_confirmed).
const NO_LAPS_REASON = 'The GPS may not have locked, or the recording is too short to cross the start/finish line.'
const NO_LAPS_ONE_CROSSING_REASON = 'The GPS trace crosses the start/finish line only once, and a lap needs two crossings.'
const NO_LAPS_NEXT_ACTION = 'If this is the right track, drag the start/finish line on the map to set where a lap begins.'
const NO_LAPS_ALT_ACTION = 'If it is the wrong recording, open another with ⌘O.'
const NO_LAPS_LAYOUT_ACTION = 'If this is another layout of the same venue, drag the start/finish line on the map to set where a lap begins.'

/** no_laps_body_for(session): `crossings` = lap_count(), `why` = exclusion_summary of the excluded
 *  laps' reasons ('' for none), `open` = one of them does not end where it started. */
export function noLapsBody(q: TimingQuality | undefined, verified: boolean, crossings: number, why: string, open: boolean, placed = false): string {
  const plain = (n?: number) => `${n === 1 ? NO_LAPS_ONE_CROSSING_REASON : NO_LAPS_REASON} ${NO_LAPS_NEXT_ACTION} ${NO_LAPS_ALT_ACTION}`
  if (!q || lowGps(q)) return plain()          // _crossings_trusted: the GPS held
  const movable = !verified || placed   // the user's own line is theirs to move
  const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
  let sentence: string, drag: boolean, action = NO_LAPS_NEXT_ACTION
  if (crossings === 0) {
    sentence = 'The GPS trace never crosses the start/finish line, so it holds no lap.'
    drag = true
    action = movable ? NO_LAPS_NEXT_ACTION : NO_LAPS_LAYOUT_ACTION
  } else if (crossings === 1) {
    if (!verified) return plain(1)
    sentence = 'The GPS trace ends before a second pass of the start/finish line, so it holds no complete lap.'
    drag = movable
  } else {
    const times = plural(crossings, 'time')
    if (why) {
      sentence = cap(`the GPS trace crosses the start/finish line ${times}, but every lap between them was left out: ${why}`) + '.'
      drag = movable || open
    } else {
      sentence = cap(`the GPS trace crosses the start/finish line ${times}, but every stretch between two crossings is too short to be a lap`) + '.'
      drag = movable
    }
  }
  return `${sentence}${drag ? ` ${action}` : ''} ${NO_LAPS_ALT_ACTION}`
}
