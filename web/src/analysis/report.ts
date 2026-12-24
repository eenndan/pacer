// WEB-88: the desktop's "Copy stats summary" (File ▸ Export, export_controller.copy_stats_summary)
// — `export_data.stats_summary_text`, the plain-text block the desktop puts on the clipboard, built
// here string-equal for the same session. Its header (the app's title line; the recording label and
// "track · date"; `Timing:` off `_timing_meta`; `Not read:` off `data_quality.unread_line`), then
// `stats_summary`'s groups in its order — SESSION, PACE, IDEAL LAP, SPEED · G, DRIVING — each its
// title, its rows aligned at one offset, and its note. A group the desktop omits is omitted.
//
// Built from what the page already holds: the Stats tiles (statsTiles.ts), the PACE tile row for the
// best rolling loop (statsPace.ts), the IDEAL LAP section (statsIdeal.ts), the laps, the timing
// quality (timing.ts) and the unread chapters (unread.ts); the worker adds only `stats.report` (the
// valid / excluded counts, the excluded laps' reasons in words, the first kept fix's wall clock).
// The rest of PACE — median − best, σ/median, within 1 %, the middle half, every "needs …" sentence
// — is computed here from the clean laps, as stats.pace_figures does. The HTML session report's
// text sections are built from these in ./reportHtml.ts (WEB-91). DOM-free: the Stats page's lazy `report` chunk.

import type { Lap, Session, TimingQuality } from '../contracts'
import type { TileGroup } from './statsTiles'
import { pyFixed } from './ideal'
import { unreadParts, type Skip } from './unread'
import { parseGoProName } from '../demux/chapters'

export const DASH = '—'
const MINUS = '\u2212'
// driving.py's constants (./channels.ts holds them too): copied, not imported, so this chunk shares
// no module with the map line's chunk and the build splits no third chunk off the two.
const RELEASE_RATIO = 0.35, COAST_DRAG_MIN = 0.03, COAST_SMOOTH_S = 0.50, MIN_COAST_S = 0.25
/** _signal.fmt_time (statsTables.fmtTime, copied for the same reason). */
export function fmtTime(sec: number): string {
  if (!Number.isFinite(sec)) return DASH
  const m = Math.floor(sec / 60), s = sec - 60 * m
  const text = s.toFixed(3).padStart(6, '0')
  return text[0] === '6' ? `${m + 1}:00.000` : `${m}:${text}`
}
/** _signal.fmt_signed (statsTables.fmtSigned). */
function fmtSigned(v: number, d = 2): string {
  const text = pyFixed(Math.abs(v), d)
  return Number(pyFixed(v, d)) !== 0 ? (v > 0 ? '+' : MINUS) + text : text
}
/** studio.APP_NAME: the desktop's words, kept so the block is the desktop's (WEB-88.k). */
export const APP_NAME = 'Pacer Studio'
const MIDDLE_HALF_ROW = 'middle half · span'
export const ODOMETER_NOTE = 'Distance is measured along the GPS trace as smoothed at load, which rounds every corner off, ' +
  'so it reads about 1-3% short of the distance actually driven (more across a GPS dropout, which it bridges with a ' +
  'straight line); an average speed, being that distance over the time, reads low by the same share.'

// --- copies, not imports, of np.ts's reducers and statsPace.ts's PACE helpers (same semantics,
// pinned by check.mjs): importing those modules made the build split them into chunks of their own
// shared with boot.js and the Stats chunks, which would change boot.js and the critical path.
const RACE_PACE_N = 3, ROLLING_RUN_N = 2, TREND_MIN_LAPS = 6, TREND_STEADY_BAND = 0.02
const MIN_SPREAD_LAPS = 3, MIN_MIDDLE_HALF_N = 5, PB_PRECISION_S = 0.07
const RACE_PACE_CAPTION = `race pace · best ${RACE_PACE_N}-lap mean`
const sorted = (a: number[]) => Float64Array.from(a).sort()
/** np.median */
function median(a: number[]): number {
  const s = sorted(a), m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
/** np.percentile, 'linear' with numpy's two-sided lerp */
function percentile(a: number[], p: number): number {
  const s = sorted(a), pos = (p / 100) * (s.length - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, s.length - 1)
  const t = pos - lo, x = s[lo]!, y = s[hi]!, d = y - x
  return t >= 0.5 ? y - d * (1 - t) : x + d * t
}
/** consistency.sigma: ddof=1, null below two values */
function sigma(f: number[]): number | null {
  if (f.length < 2) return null
  let m = 0
  for (const v of f) m += v
  m /= f.length
  let ss = 0
  for (const v of f) ss += (v - m) ** 2
  return Math.sqrt(ss / (f.length - 1))
}
/** stats.consecutive_runs */
function runs(ids: number[]): number[][] {
  const out: number[][] = []
  for (const i of ids) {
    const last = out[out.length - 1]
    if (last && i === last[last.length - 1]! + 1) last.push(i)
    else out.push([i])
  }
  return out
}
/** stats.best_consecutive_mean: np.convolve's window means, never across an id gap */
function bestConsecutiveMean(values: number[], ids: number[], n = RACE_PACE_N): number | null {
  if (values.length < n) return null
  const pos = new Map(ids.map((i, k) => [i, k]))
  let best: number | null = null
  for (const run of runs(ids)) {
    if (run.length < n) continue
    const w = run.map((i) => values[pos.get(i)!]!)
    for (let k = 0; k + n <= w.length; k++) {
      let m = 0
      for (let j = 0; j < n; j++) m += w[k + j]! * (1 / n)
      if (Number.isFinite(m)) best = best === null ? m : Math.min(best, m)
    }
  }
  return best
}
/** stats.theil_sen_slope */
function theilSen(a: number[], x: number[]): number | null {
  if (a.length < 2) return null
  const s: number[] = []
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const dx = x[j]! - x[i]!
    if (dx !== 0) s.push((a[j]! - a[i]!) / dx)
  }
  return s.length ? median(s) : null
}
/** stats.fmt_middle_half at the lap floor */
const fmtMiddleHalf = (w: number): string => (w < PB_PRECISION_S ? `< ${pyFixed(PB_PRECISION_S, 2)} s` : `${pyFixed(w, 2)} s`)

// timing.ts's TimingQuality wording (copied: timing.ts reaches statsTables.ts, which the build would
// then split into a chunk shared with the Stats page's).
const DROPPED_FIX_CONCERN_FRAC = 0.08, LINE_DROPOUT_MAJORITY = 0.5, MEDIA_CLOCK_LAP_ERROR = 'up to ~0.15 s'
const lineDropouts = (q: TimingQuality) => { const [f, n] = q.lapDropouts; return n > 0 && f > LINE_DROPOUT_MAJORITY * n }
/** TimingQuality._share(were=True) */
const share = (q: TimingQuality) => `${pyFixed(q.droppedFraction * 100, 0)}% of fixes ${q.inLaps ? 'inside your laps ' : ''}were rejected`
/** TimingQuality.line_sentence() */
function lineSentence(q: TimingQuality): string {
  const [flagged, laps] = q.lapDropouts, [atLine, inside] = q.dropoutWhere
  const count = `${flagged} of ${laps} lap${laps === 1 ? '' : 's'}`
  const words = !inside ? `GPS fixes are missing at the line on ${count}` : !atLine ? `GPS dropped out inside ${count}`
    : `GPS dropped out in ${count}, at the line on ${atLine} of them`
  return `${words}, so lap times can't be trusted enough to judge a PB.`
}

/** Everything the block is built from: `reportInput` reads it off a Session, check.mjs seeds it. */
export interface ReportInput {
  /** chapters.loaded_label: the chained chapters' names (or the one file's). */
  chapters: string[]
  track: string | null
  /** The first kept fix's wall clock (epoch ms, 0: none); null on the demo, which has no day. */
  wall: number | null
  verified: boolean
  timing?: TimingQuality
  skipped: [string, Skip][]
  /** The SESSION / SPEED · G / DRIVING tile groups and the distance's kept share. */
  tiles: { session: TileGroup; speed: TileGroup | null; driving: TileGroup | null; kept: number | null }
  valid: number
  excluded: number
  /** _signal.exclusion_summary of the excluded laps' reasons ('' with none). */
  why: string
  /** The ⚠ laps by their one kind (data_quality.laps_by_kind). */
  kinds: { dropout: number; offLine: number; gap: number }
  /** The clean laps' times, in lap order, and their 0-based ids. */
  clean: { id: number; t: number }[]
  /** The PACE tile row for the best rolling loop (caption, value), as the page prints it. */
  rolling: { caption: string; value: string }
  ideal: { tiles: { caption: string; value: string }[]; sample: string } | null
  /** driving_channels.thresholds().theta_b; absent with no g signal. */
  thetaB?: number
  demo: boolean
}

/** The block's input off a Session that has its late message; null where the desktop greys the
 *  action out (no valid lap) or the stats have not arrived. */
export function reportInput(s: Session, demo: boolean): ReportInput | null {
  const st = s.stats, tiles = st?.tiles, rep = st?.report
  if (!tiles || !rep || !st.pace || !rep.v) return null
  const kind = (k: NonNullable<Lap['excludedBy']>) => s.laps.filter((l) => l.valid && l.excludedBy === k).length
  return {
    chapters: s.raw.chapterNames?.length ? s.raw.chapterNames : [s.name],
    track: s.track.name, wall: demo ? null : rep.wall, verified: !s.track.provisional, timing: s.timing,
    skipped: s.raw.unreadChapters ?? [],
    tiles: { session: tiles.session, speed: tiles.speed, driving: tiles.driving, kept: tiles.tip?.kept ?? null },
    valid: rep.v, excluded: rep.x, why: rep.why,
    kinds: { dropout: kind('dropout'), offLine: kind('off-line'), gap: kind('missing-chapter') },
    clean: s.laps.filter((l) => l.clean).map((l) => ({ id: l.n - 1, t: l.timeS })),
    rolling: st.pace.rows[3]!, ideal: st.idealLap ? { tiles: st.idealLap.tiles, sample: st.idealLap.sample } : null,
    ...(s.thetaB !== undefined ? { thetaB: s.thetaB } : {}), demo,
  }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** chapters.recording_label */
export function recordingLabel(paths: string[]): string {
  if (!paths.length) return ''
  const info = parseGoProName(paths[0]!)
  if (!info) return paths[0]!.slice(paths[0]!.lastIndexOf('/') + 1)
  const rec = `recording ${String(info.recording).padStart(4, '0')}`
  return paths.length > 1 ? `${rec} · ${paths.length} chapters` : rec
}

/** Session.session_date: the first kept fix's LOCAL calendar day. */
export function sessionDate(ms: number | null): string {
  const v = ms === null ? 0 : Math.trunc(ms)
  if (!(v > 0)) return ''
  const d = new Date(v), p2 = (x: number) => String(x).padStart(2, '0')
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
}

/** export_data._timing_meta (the web always has a GPS trace: no NO GPS branch); `where` keeps the
 *  provisional sentence true where it stands ("on this page" under a report section). */
export function timingMeta(i: Pick<ReportInput, 'verified' | 'timing'>, where = 'below'): string {
  const bits: string[] = []
  if (!i.verified) {
    bits.push('PROVISIONAL — the start/finish line was auto-fitted and not confirmed, so every lap time and split ' +
      `${where} is measured from an arbitrary point.`)
  }
  const q = i.timing
  if (q) {
    // TimingQuality.concerns(), behind data_quality.timing_word (a concern implies a degraded clock)
    const concerns: string[] = []
    if (q.logger) concerns.push('Timed by another logger: how far a lap time may be off was never measured.')
    else if (q.media) concerns.push(`Timing estimated from the video clock (older GoPro without GPS9) — a lap may read ${MEDIA_CLOCK_LAP_ERROR} off.`)
    if (q.droppedFraction >= DROPPED_FIX_CONCERN_FRAC) concerns.push(`GPS quality low — ${share(q)}; times may be less accurate.`)
    else if (lineDropouts(q)) concerns.push(lineSentence(q))
    if (concerns.length) bits.push(`${q.media ? 'ESTIMATED' : 'GPS LOW'} — ${concerns.join(' ')}`)
  }
  if (!bits.length) bits.push('verified start line · GPS9 true clock')
  return bits.join(' · ')
}
/** stats.Shortfall */
interface Shortfall { need: number; have: number; inARow?: boolean; of?: number }
const shortCaption = (w: Shortfall) => `needs ${plural(w.need, 'clean lap')}${w.inARow ? ' in a row' : ''}`
function sentence(w: Shortfall, figure: string): string {
  if (w.inARow) {
    const has = w.of === undefined || w.of === w.have ? String(w.have) : `${plural(w.of, 'clean lap')}, at most ${w.have} in a row`
    return `${figure} needs ${plural(w.need, 'clean lap')} in a row; this session has ${has}.`
  }
  return `${figure} needs ${plural(w.need, 'clean lap')}; this session has ${w.have}.`
}
const figureName = (c: string) => (c === 'consistency · σ/median' ? c : c.split(' · ')[0]!)
const blankCaption = (c: string, w: Shortfall) => `${figureName(c)} · ${shortCaption(w)}`
function shortfallSentence(c: string, w: Shortfall): string {
  const name = figureName(c).replaceAll(' · ', ' ')
  return sentence(w, /^[\x00-\x7f]/.test(name) ? name[0]!.toUpperCase() + name.slice(1) : name)
}

export type Row = [string, string]

/** stats_summary's SESSION group. */
function sessionGroup(i: ReportInput): { rows: Row[]; note: string } {
  const bits = [`${i.valid} valid`]
  if (i.excluded) bits.push(i.why ? `${i.excluded} excluded (${i.why})` : `${i.excluded} excluded`)
  if (i.kinds.dropout) bits.push(`${i.kinds.dropout} with a GPS dropout`)
  if (i.kinds.offLine) bits.push(`${i.kinds.offLine} off the line`)
  if (i.kinds.gap) bits.push(`${i.kinds.gap} across a missing chapter`)
  const rows: Row[] = [['laps', i.valid ? bits.join(' · ') : '']]
  const tile = (c: string) => i.tiles.session.tiles.find((t) => t.caption === c)?.value
  const trace = i.tiles.session.tiles.find((t) => t.caption.startsWith('GPS trace'))!
  const undash = (v: string | undefined) => (v === undefined || v === DASH ? '' : v)
  if (trace.value === DASH) {
    for (const c of ['GPS trace', 'moving', 'distance', 'on track']) rows.push([c, ''])
    return { rows, note: '' }
  }
  const dist = undash(tile('distance'))
  rows.push(['GPS trace', trace.value], ['moving', tile('moving') ?? trace.value], ['distance', dist])
  const clock = tile('on track')
  if (clock && !i.demo) rows.push(['on track', clock])
  const kept = i.tiles.kept ?? 1
  const note = !dist
    ? `Distance not shown: only ${pyFixed(kept * 100, 0)}% of this trace's GPS steps are physically possible at the ` +
      'speed the same trace reports — the rest are dropped fixes, so a path length would be a fiction. The recorded ' +
      'time and the lap statistics are unaffected.'
    : kept >= 0.99 ? ODOMETER_NOTE
      : `Distance: ${pyFixed((1 - kept) * 100, 0)}% of the raw GPS steps were rejected as impossible at the speed the ` +
        `same trace reports (dropped fixes) and are not counted. ${ODOMETER_NOTE}`
  return { rows, note }
}

/** stats_summary's PACE group (stats.pace_figures over the clean laps). */
function paceGroup(i: ReportInput): { rows: Row[]; note: string } {
  const times = i.clean.map((c) => c.t), ids = i.clean.map((c) => c.id), n = times.length
  const keyed: [string, string, string][] = [['best', 'best lap', ''], ['median', 'median lap', ''],
    ['race', RACE_PACE_CAPTION, ''], ['sigma', 'σ lap', ''], ['spread', 'median − best', ''],
    ['cov', 'consistency · σ/median', ''], ['within', 'within 1% of best', ''], ['trend', 'trend', '']]
  const why = new Map<string, Shortfall>()
  let mh: string | null = null
  if (!n) {
    for (const [k] of keyed) why.set(k, { need: 1, have: 0 })
  } else {
    const best = Math.min(...times), med = median(times), sig = sigma(times)
    const run = Math.max(0, ...runs(ids).map((r) => r.length))
    const spread = (k: string, v: string) => { if (n < MIN_SPREAD_LAPS) { why.set(k, { need: MIN_SPREAD_LAPS, have: n }); return '' } return v }
    const race = bestConsecutiveMean(times, ids)
    if (race === null) why.set('race', { need: RACE_PACE_N, have: run, inARow: true, of: n })
    if (run < ROLLING_RUN_N) why.set('rolling', { need: ROLLING_RUN_N, have: run, inARow: true, of: n })
    const trend = n >= TREND_MIN_LAPS ? theilSen(times, ids) : null
    if (trend === null) why.set('trend', { need: TREND_MIN_LAPS, have: n })
    const verdict = trend === null ? null : trend <= -TREND_STEADY_BAND ? 'improving' : trend >= TREND_STEADY_BAND ? 'fading' : 'steady'
    const cov = sig === null || med <= 0 ? null : (sig / med) * 100
    const within = times.filter((t) => t <= best * (1.0 + 1.0 / 100.0)).length
    keyed.splice(0, keyed.length,
      ['best', 'best lap', fmtTime(best)],
      ['median', `median lap · ${n} clean lap${n === 1 ? '' : 's'}`, fmtTime(med)],
      ['race', RACE_PACE_CAPTION, race === null ? '' : fmtTime(race)],
      ['sigma', 'σ lap', spread('sigma', sig === null ? '' : `${pyFixed(sig, 2)} s`)],
      ['spread', 'median − best', spread('spread', `${fmtSigned(med - best, 2)} s`)],
      ['cov', 'consistency · σ/median', spread('cov', cov === null ? '' : `${pyFixed(cov, 1)} %`)],
      ['within', 'within 1% of best', spread('within', `${within} / ${n}`)],
      ['trend', verdict === null ? 'trend' : `trend · ${verdict}`, trend === null ? '' : `${fmtSigned(trend, 2)} s/lap`])
    mh = n >= MIN_MIDDLE_HALF_N ? fmtMiddleHalf(percentile(times, 75) - percentile(times, 25)) : null
  }
  const whole = why.get('best')
  const rows: Row[] = keyed.map(([k, label, value]) => [!why.has(k) || whole ? label : blankCaption(label, why.get(k)!), value])
  const note = whole ? [sentence(whole, 'PACE')] : keyed.filter(([k]) => why.has(k)).map(([k, label]) => shortfallSentence(label, why.get(k)!))
  if (mh !== null) rows.splice(4, 0, [MIDDLE_HALF_ROW, mh])
  const short = why.get('rolling')
  if (short) note.splice(why.has('race') ? 1 : 0, 0, shortfallSentence('best rolling', short))
  rows.splice(3, 0, [i.rolling.caption, i.rolling.value === DASH ? '' : i.rolling.value])
  return { rows, note: note.join(' ') }
}

/** export_data.stats_summary_text; null where the desktop copies nothing (no valid lap:
 *  export_controller._no_laps_to_export). */
export function summaryText(i: ReportInput): string | null {
  if (!i.valid) return null
  const head = [`${APP_NAME} — session summary`]
  const td = [i.track?.trim() ?? '', sessionDate(i.wall)].filter((b) => b).join(' · ')
  const bits = [recordingLabel(i.chapters), td].filter((b) => b)
  if (bits.length) head.push(bits.join(' · '))
  head.push(`Timing: ${timingMeta(i)}`)
  const skipped = i.skipped.map(([n]) => n)
  const parts = unreadParts(skipped, new Map(i.skipped), i.chapters)
  if (parts) { const t = parts[0] + parts[1]; head.push(`Not read: ${t[0]!.toUpperCase()}${t.slice(1)}.`) }
  const out = [head.join('\n')]
  for (const g of summaryGroups(i)) {
    const width = Math.max(0, ...g.rows.map(([l]) => [...l].length))
    const block = [g.title, ...g.rows.map(([l, v]) => `  ${l}${' '.repeat(width - [...l].length)}   ${v || DASH}`)]
    if (g.note) block.push(`  ${g.note}`)
    out.push(block.join('\n'))
  }
  return out.join('\n\n') + '\n'
}

/** export_data.stats_summary's groups, in its order (the summary's and the HTML report's). */
export function summaryGroups(i: ReportInput): { title: string; rows: Row[]; note: string }[] {
  const groups: { title: string; rows: Row[]; note: string }[] = [{ title: 'SESSION', ...sessionGroup(i) }]
  if (i.valid) groups.push({ title: 'PACE', ...paceGroup(i) })
  if (i.ideal) groups.push({ title: 'IDEAL LAP', rows: i.ideal.tiles.map((t) => [t.caption, t.value]), note: i.ideal.sample })
  const undash = (v: string) => (v === DASH ? '' : v)
  if (i.tiles.speed) groups.push({ title: 'SPEED · G', rows: i.tiles.speed.tiles.map((t) => [t.caption, undash(t.value)]), note: '' })
  if (i.tiles.driving) {
    const th = i.thetaB
    const inst = th === undefined ? [] : [
      `Braking time: the part of each detected brake event where the GPS longitudinal g — smoothed over ${pyFixed(COAST_SMOOTH_S, 2)} s, ` +
      `the coasting band's own window — is at or past this session's brake threshold ${pyFixed(th, 3)} g. The light lead-in and the ` +
      `lift-off tail the event is held open through (down to ${RELEASE_RATIO} × that threshold) are not counted.`,
      `Coasting: off-power spans of at least ${pyFixed(MIN_COAST_S, 2)} s where the GPS longitudinal g — smoothed over ` +
      `${pyFixed(COAST_SMOOTH_S, 2)} s — decelerates between ${pyFixed(COAST_DRAG_MIN, 2)} g and this session's own brake threshold ` +
      `${pyFixed(th, 3)} g. That window is wider than the brake detector's on purpose: a coast is sustained membership of a band, ` +
      'a brake onset is a step.']
    const lack = i.tiles.driving.heading !== 'DRIVING'
    const note = [...(lack ? [sentence({ need: 1, have: 0 }, 'DRIVING')] : []), ...inst].join(' ')
    groups.push({ title: 'DRIVING', rows: i.tiles.driving.tiles.map((t) => [t.caption, undash(t.value)]), note })
  }
  return groups
}
