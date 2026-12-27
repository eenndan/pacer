// Where the time is (WEB-32): the TypeScript port of the evidence-gated half of studio/coaching.py
// — the per-corner losses (summarize, corner_evidence), their ranking, the headline, the theme
// sentence (session_theme / theme_sentence, RUL-8: it names the corner that decides it) and its
// "Start with C…" line (theme_actions), with every refusal the desktop makes. The text is the
// desktop's, verbatim: it was ruled on.
//
// WEB-33 added what that needed the brake and coasting channels for (./channels.ts, ./levers.ts):
// the measured REASON per corner (apex speed / braking / coasting / line / consistency, and the
// level fallback), the Entry·Apex·Exit thirds behind its phase clause, the theme's cause and its
// "… is the common thread" / "No single cause dominates" line. WEB-34 added the braking-direction
// line under a row (./brakePoints.ts: the permutation test on numpy's own stream, ./pcg64.ts).
// NOT PORTED: the focus loop (RUL-6); anything over other sessions.

import type { Coaching, Ideal } from '../contracts'
import type { SessionCorners } from './corners'
import type { SessionChannels } from './channels'
import { brakeDirectionLine, type BrakeDirection } from './brakePoints'
import { MPH } from './mph'
import { cornerSigmas, lapCells, phaseReport } from './levers'
import { donorIds, idealGapMs, msText, pyFixed, segmentBests, type SegmentBests } from './ideal'

export const MIN_LAPS = 3
export const MIN_CORNER_LAPS = 3
export const MIN_REACH_LAPS = 2
export const REACH_REPEAT_FRAC = 0.10
export const SPREAD_MARGIN = 0.5
export const SE_MEDIAN_K = 1.2533 / 1.349
export const TIE_SE_K = 1.5
/** coaching.LOSS_STEP_S = stats.PB_PRECISION_S (library.PB_PRECISION_S). */
export const LOSS_STEP_S = 0.07
/** coaching.SECOND_PASS_STEP_S (RUL-8 amendment (1), PR #750). */
export const SECOND_PASS_STEP_S = LOSS_STEP_S
export const THEME_SHARE = 0.60
export const DISPLAY_MIN_LOST_S = 0.005
export const PANEL_TOP_N = 3
export const SCOPE_PREFIX = 'Whole session'
export const LOSS_BASELINE = 'vs your best lap'
export const SIZED_LOSS_BASELINE = 'vs best passes'
export const NOTHING_STANDS_OUT = `no corner stands out ${LOSS_BASELINE}`
export const FEW_LAPS_HEADLINE = 'too few laps matched on track to call a corner'
export const FEW_LAPS_TITLE = 'Not enough clean laps yet.'
const CLEAN_LAP_TERMS = 'no GPS dropout, not off the line, not timed across a missing chapter'

export type Reach = 'repeat' | 'rare' | 'never' | 'unknown'
export type Abstain = '' | 'few_laps' | 'one_off' | 'spread' | 'level'

export interface Evidence {
  nLaps: number; reachLaps: number; reach: Reach; iqr: number; abstain: Abstain; oneOffS: number
}
export type ReasonKind = 'apex' | 'braking' | 'coasting' | 'line' | 'consistency' | 'none' | 'level'
/** coaching.Reason: the dominant measured reason and the numbers behind it (km/h, s). */
export interface Reason {
  kind: ReasonKind; contribution: number; apexDeficit: number; brakeExtra: number; coastExtra: number
  sigma: number; apexGain: number; exitGain: number
}
export interface Opportunity {
  cid: number; timeLost: number; entryDist: number; evidence: Evidence
  reason?: Reason; phases?: [number, number, number]   // WEB-33; absent where summarize had no levers
}
/** summarize's lever inputs (Session.coaching_opportunities): per candidate lap and for the best
 *  lap, the four ./levers.ts rows; the σ per cid; the thirds per cid. */
export interface Levers {
  byLap: { brake: number[]; coast: number[]; apex: number[]; exit: number[] }[]
  best: { brake: number[]; coast: number[]; apex: number[]; exit: number[] }
  sigmas: Map<number, number>; phases: Map<number, [number, number, number]>
}
export interface Opportunities { enough: boolean; nLaps: number; rows: Opportunity[] }
type ThemeKind = 'execution' | 'pace' | 'split' | 'none'
export interface Theme {
  kind: ThemeKind; share: number; executionS: number; paceS: number; nRanked: number
  nAbstained: number; leadCid: number | null
  cause: ReasonKind; causeShare: number; causeCids: number[]
}

const ranked = (e: Evidence) => !e.abstain
const plural = (n: number, noun: string) => (n === 1 ? `${n} ${noun}` : `${n} ${noun}s`)
const f2 = (x: number) => pyFixed(x, 2)
const pct = (x: number) => `${pyFixed(x * 100, 0)}%`   // f"{x:.0%}" multiplies, then rounds
const round2 = (x: number) => Number(pyFixed(x, 2))  // Python round(x, 2)

// --- numpy, as the desktop calls it ---------------------------------------------------------
function median(v: number[]): number {
  const a = v.filter(Number.isFinite).sort((p, q) => p - q)
  if (!a.length) return NaN
  const m = a.length >> 1
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
}
/** np.percentile(a, q), 'linear', with numpy's _lerp (the far end when the fraction is ≥ 0.5). */
function percentile(sorted: number[], q: number): number {
  const v = (q / 100) * (sorted.length - 1)
  const lo = Math.floor(v), hi = Math.min(lo + 1, sorted.length - 1)
  const t = v - lo, a = sorted[lo], b = sorted[hi], d = b - a
  return t >= 0.5 ? b - d * (1 - t) : a + d * t
}

// --- the evidence gate (corner_evidence) ----------------------------------------------------
export const reachLine = (n: number) => Math.max(MIN_REACH_LAPS, Math.ceil(REACH_REPEAT_FRAC * n))
export const lossIsLevel = (t: number) => round2(t) < LOSS_STEP_S

function lossToNextIsLevel(sorted: number[], target: number, lost: number): boolean {
  const gap = Math.max(0, sorted[1] - target)
  return Number(pyFixed(lost - gap, 2)) < SECOND_PASS_STEP_S
}

export function cornerEvidence(times: number[], target: number, lost: number): Evidence {
  const t = times.filter(Number.isFinite)
  const n = t.length
  if (n === 0) return { nLaps: 0, reachLaps: 0, reach: 'never', iqr: 0, abstain: 'few_laps', oneOffS: 0 }
  const reachLaps = t.filter((v) => v <= target + 1e-9).length
  const s = [...t].sort((p, q) => p - q)
  const iqr = n >= 2 ? percentile(s, 75) - percentile(s, 25) : 0
  const reach: Reach = reachLaps === 0 ? 'never' : reachLaps >= reachLine(n) ? 'repeat' : 'rare'
  let abstain: Abstain
  if (n < MIN_CORNER_LAPS) abstain = 'few_laps'
  else if (lossIsLevel(lost)) abstain = 'level'
  else if (reachLaps < MIN_REACH_LAPS && (reachLaps === 0 || !Number.isFinite(lost) || lossToNextIsLevel(s, target, lost))) abstain = 'one_off'
  else if (lost < SPREAD_MARGIN * iqr) abstain = 'spread'
  else abstain = ''
  const oneOffS = abstain === '' && reachLaps === 1 ? Math.max(0, s[1] - target) : 0
  return { nLaps: n, reachLaps, reach, iqr, abstain, oneOffS }
}

/** coaching.summarize's ranking (Session.coaching_opportunities' inputs): per corner, the MEDIAN
 *  time lost vs the best lap over the candidate laps, a cell counting only where it and the best
 *  lap's were matched on track at both edges; rows ranked first, biggest loss first. */
export function summarize(corners: { cid: number; enter: number }[], nCandidates: number,
  timesByLap: number[][], resolvedByLap: boolean[][], best: number[], bestResolved: boolean[],
  minLaps = MIN_LAPS, levers?: Levers): Opportunities {
  if (nCandidates < minLaps || !corners.length) return { enough: false, nLaps: nCandidates, rows: [] }
  const times = timesByLap.map((row, i) => row.map((v, j) => (resolvedByLap[i][j] && bestResolved[j] ? v : NaN)))
  const col = (j: number) => times.map((r) => r[j])
  const losses = corners.map((_, j) => median(col(j).map((v) => v - best[j])))
  const order = losses.map((_, i) => i).sort((a, b) => {
    // np.argsort(-losses, kind="stable"): NaN last, ties in corner order.
    const x = -losses[a], y = -losses[b]
    if (Number.isNaN(x) || Number.isNaN(y)) return Number.isNaN(x) ? (Number.isNaN(y) ? 0 : 1) : -1
    return x - y
  }).filter((i) => losses[i] > 1e-9)
  // _signed_habit: per corner the median, over exactly the counted cells, of sign·(lap − best).
  const habit = (key: 'brake' | 'coast' | 'apex' | 'exit', sign: number, floor: boolean) => corners.map((_, j) => {
    if (!levers) return 0
    const d: number[] = []
    levers.byLap.forEach((r, i) => { if (Number.isFinite(times[i][j])) d.push(sign * (r[key][j] - levers.best[key][j])) })
    const fin = d.filter(Number.isFinite)
    const m = fin.length ? median(fin) + 0.0 : 0.0
    return floor ? (m > 0 ? m : 0.0) : m
  })
  const brakeX = habit('brake', 1, true), coastX = habit('coast', 1, true)
  const apexG = habit('apex', -1, false), exitG = habit('exit', -1, false)
  const rows: Opportunity[] = order.map((i) => {
    const evidence = cornerEvidence(col(i), best[i], losses[i])
    const lost = losses[i] - evidence.oneOffS
    const row: Opportunity = { cid: corners[i].cid, timeLost: lost, entryDist: corners[i].enter, evidence }
    if (levers) {
      let r = pickReason(lost, apexG[i], brakeX[i], coastX[i], levers.sigmas.get(corners[i].cid) ?? 0, exitG[i])
      const half = middleHalf(col(i))
      if (r.kind === 'consistency' && half !== null && !(half >= LEVEL_STEP_S)) r = reasonWhenLevel(r, lost)
      row.reason = r
      row.phases = levers.phases.get(corners[i].cid) ?? [0, 0, 0]
    }
    return row
  })
  const key = (r: Opportunity) => (ranked(r.evidence) ? -r.timeLost : 0)
  rows.sort((a, b) => Number(!ranked(a.evidence)) - Number(!ranked(b.evidence)) || key(a) - key(b))
  return { enough: true, nLaps: nCandidates, rows }
}

// --- the reasons (WEB-33: coaching._pick_reason, _reason_when_level) ---------------------------
const APEX_HALF_KMH = 3.0, BRAKE_HALF_S = 0.30, COAST_HALF_S = 0.30, SIGMA_HALF_S = 0.15
export const LINE_APEX_DELTA_KMH = 1.0, LINE_EXIT_DELTA_KMH = 1.0
const BRAKE_RIPPLE_S = 0.10
/** coaching.LEVEL_STEP_S = stats.MARK_MIN_MIDDLE_HALF_S = MIDDLE_HALF_FLOOR_S = PB_PRECISION_S. */
export const LEVEL_STEP_S = LOSS_STEP_S
const CORNER_MIDDLE_HALF_FLOOR_S = 0.01
const MIN_MIDDLE_HALF_N = 5
const REASON_PRIORITY: ReasonKind[] = ['apex', 'braking', 'coasting', 'line', 'consistency', 'none']

const saturate = (e: number, half: number) => { const x = Math.max(e, 0.0); return x > 0 ? x / (x + half) : 0.0 }

/** stats.middle_half: Q3 − Q1 of the finite values, null under MIN_MIDDLE_HALF_N. */
function middleHalf(values: number[]): number | null {
  const a = values.filter(Number.isFinite).sort((p, q) => p - q)
  return a.length < MIN_MIDDLE_HALF_N ? null : percentile(a, 75) - percentile(a, 25)
}

function strongest(st: Partial<Record<ReasonKind, number>>, dflt: ReasonKind): [ReasonKind, number] {
  let kind = dflt, best = 0.0
  for (const k of REASON_PRIORITY) { const v = st[k] ?? 0.0; if (v > best + 1e-12) { kind = k; best = v } }
  return [kind, best]
}

function pickReason(lost: number, apexGain: number, brakeExtra: number, coastExtra: number, sigma: number,
  exitGain: number): Reason {
  const apexDeficit = apexGain > 0 ? apexGain : 0.0
  const brake = Math.max(brakeExtra, 0.0), coast = Math.max(coastExtra, 0.0), sig = Math.max(sigma, 0.0)
  const lineShaped = apexGain <= -LINE_APEX_DELTA_KMH && exitGain >= LINE_EXIT_DELTA_KMH
  const lossy = lost > 1e-9
  const [kind, st] = strongest({
    apex: lossy ? saturate(apexDeficit, APEX_HALF_KMH) : 0.0,
    braking: lossy ? saturate(brake, BRAKE_HALF_S) : 0.0,
    coasting: lossy ? saturate(coast, COAST_HALF_S) : 0.0,
    line: lossy && lineShaped ? saturate(exitGain, LINE_EXIT_DELTA_KMH) : 0.0,
    consistency: lossy ? saturate(sig, SIGMA_HALF_S) : 0.0,
  }, 'none')
  return { kind, contribution: lost * st, apexDeficit, brakeExtra: brake, coastExtra: coast, sigma: sig,
    apexGain, exitGain }
}

function reasonWhenLevel(r: Reason, lost: number): Reason {
  const lineShaped = r.apexGain <= -LINE_APEX_DELTA_KMH && r.exitGain >= LINE_EXIT_DELTA_KMH
  const [kind, st] = strongest({
    apex: r.apexDeficit >= LINE_APEX_DELTA_KMH ? saturate(r.apexDeficit, APEX_HALF_KMH) : 0.0,
    braking: r.brakeExtra >= BRAKE_RIPPLE_S ? saturate(r.brakeExtra, BRAKE_HALF_S) : 0.0,
    coasting: r.coastExtra >= COAST_HALF_S ? saturate(r.coastExtra, COAST_HALF_S) : 0.0,
    line: lineShaped ? saturate(r.exitGain, LINE_EXIT_DELTA_KMH) : 0.0,
  }, 'level')
  return { ...r, kind, contribution: lost * st }
}

// --- the row's sentence (coaching.reason_sentence, reach=False, one_off=False) -----------------
type Phase = 'entry' | 'apex' | 'exit'
const PHASE_WORD: Record<Phase, string> = { entry: 'entry', apex: 'the apex', exit: 'exit' }
const REASON_PHASES: Record<ReasonKind, Phase[]> = {
  apex: ['apex'], braking: ['entry'], coasting: ['apex', 'exit'], line: ['apex', 'exit'],
  consistency: ['entry', 'apex', 'exit'], none: ['entry', 'apex', 'exit'], level: ['entry', 'apex', 'exit'],
}

/** coaching.dominant_phase_clause. */
export function dominantPhaseClause(o: Opportunity): string {
  const r = o.reason
  if (!r || r.kind === 'level' || !o.phases) return ''
  const [e, a, x] = o.phases
  const total = e + a + x
  if (total <= 1e-6) return ''
  // max(PHASES, key=…): the first of the largest, in track order.
  const worst: Phase = a > e ? (x > a ? 'exit' : 'apex') : (x > e ? 'exit' : 'entry')
  const dt = worst === 'entry' ? e : worst === 'apex' ? a : x
  if (dt < LEVEL_STEP_S || dt < 0.5 * total) return ''
  return REASON_PHASES[r.kind].includes(worst) ? ` — most of it on ${PHASE_WORD[worst]}` : `, and it carries to ${PHASE_WORD[worst]}`
}

/** stats.fmt_middle_half. */
function fmtMiddleHalf(w: number, floor: number): string {
  if (w < floor) return `< ${pyFixed(floor, 2)} s`
  if (w < LEVEL_STEP_S && LEVEL_STEP_S <= round2(w)) return `${pyFixed(w, 3)} s`
  return `${f2(w)} s`
}

/** The lever a ranked row states (coaching.reason_sentence(opp, reach=False, one_off=False):
 *  the count is the row's "Done it?" cell), in km/h or mph; '' with no reason measured. */
export function reasonSentence(o: Opportunity, mph = false): string {
  const r = o.reason
  if (!r || !ranked(o.evidence)) return ''
  let base: string
  const v = (kmh: number) => pyFixed(kmh * (mph ? MPH : 1), 1), unit = mph ? 'mph' : 'km/h'
  if (r.kind === 'apex') base = `carry more apex speed (−${v(r.apexDeficit)} ${unit})`
  else if (r.kind === 'braking') base = `brake later / shorter (~${f2(r.brakeExtra)} s longer on the brakes)`
  else if (r.kind === 'coasting') base = `back to throttle sooner (~${f2(r.coastExtra)} s longer coasting)`
  else if (r.kind === 'line') base = `take your best lap's line (its apex −${v(-r.apexGain)}, exit +${v(r.exitGain)} ${unit})`
  else if (r.kind === 'consistency') base = o.evidence.nLaps === 0 ? 'consistency' : `consistency: middle half of laps spans ${f2(o.evidence.iqr)} s`
  else if (r.kind === 'level') base = 'no one habit explains it: your passes here are level with each other '
    + `(middle half spans ${fmtMiddleHalf(o.evidence.iqr, CORNER_MIDDLE_HALF_FLOOR_S)}, under ${f2(LEVEL_STEP_S)} s)`
  else base = 'find time here'
  return base + dominantPhaseClause(o)
}

const CAUSE_WORD: Partial<Record<ReasonKind, string>> = {
  apex: 'Apex speed', braking: 'Braking', coasting: 'Coasting', line: 'Line', consistency: 'Consistency' }

/** coaching._printed_cause_share. */
function printedCauseShare(th: Theme, rows: Opportunity[]): number {
  if (!rows.length) return th.causeShare
  const [rk] = sideRows(rows)
  const cause = rk.filter((r) => th.causeCids.includes(r.cid))
  const share = printedShare(cause, rk, th.causeShare, THEME_SHARE)
  if (pct(share) === '100%' && cause.length < rk.length) return th.causeShare
  return share
}

/** theme_actions' first line: the cause the ranked time shares, or that none dominates; '' where
 *  the theme names none, or (a pace theme's consistency) the desktop prints neither. Needs reasons. */
export function causeLine(th: Theme, rows: Opportunity[]): string {
  if (th.kind === 'none' || !rows.some((r) => r.reason)) return ''
  if (th.cause !== 'none' && th.causeCids.length) {
    if (th.kind === 'pace' && th.cause === 'consistency') return ''
    return `${CAUSE_WORD[th.cause]} is the common thread — ${pct(printedCauseShare(th, rows))} of that time is in `
      + `${th.causeCids.map((c) => `C${c}`).join(', ')}.`
  }
  return 'No single cause dominates these corners — work them one at a time.'
}

// --- the theme --------------------------------------------------------------------------------
const NO_THEME: Theme = { kind: 'none', share: 0, executionS: 0, paceS: 0, nRanked: 0, nAbstained: 0, leadCid: null,
  cause: 'none', causeShare: 0, causeCids: [] }

export function sessionTheme(rows: Opportunity[]): Theme {
  const rk = rows.filter((r) => ranked(r.evidence))
  const abst = rows.length - rk.length
  let total = 0
  for (const r of rk) total += r.timeLost
  if (!rk.length || total <= 0) return { ...NO_THEME, nAbstained: abst }
  let ex = 0, pa = 0
  for (const r of rk) if (r.evidence.reach === 'repeat') ex += r.timeLost
  for (const r of rk) if (r.evidence.reach === 'rare' || r.evidence.reach === 'never') pa += r.timeLost
  let kind: ThemeKind, share: number
  if (ex >= THEME_SHARE * total) { kind = 'execution'; share = ex / total }
  else if (pa >= THEME_SHARE * total) { kind = 'pace'; share = pa / total }
  else { kind = 'split'; share = Math.max(ex, pa) / total }
  // The cause: the reason holding the most ranked time (ties to the earlier), kept at THEME_SHARE.
  let cause: ReasonKind = 'none', causeS = -Infinity
  for (const k of REASON_PRIORITY) {
    let v = 0
    for (const r of rk) if ((r.reason?.kind ?? 'none') === k) v += r.timeLost
    if (v > causeS) { cause = k; causeS = v }
  }
  let causeShare = causeS / total, causeCids = rk.filter((r) => (r.reason?.kind ?? 'none') === cause).map((r) => r.cid)
  if (cause === 'none' || causeShare < THEME_SHARE) { cause = 'none'; causeShare = 0; causeCids = [] }
  return { kind, share, executionS: ex, paceS: pa, nRanked: rk.length, nAbstained: abst, leadCid: rk[0].cid,
    cause, causeShare, causeCids }
}

export const shortlistOf = (rows: Opportunity[]) =>
  rows.filter((r) => r.timeLost >= DISPLAY_MIN_LOST_S && ranked(r.evidence)).slice(0, PANEL_TOP_N)

export function headlineTheme(rows: Opportunity[]): Theme {
  return { ...sessionTheme(shortlistOf(rows)), nAbstained: rows.filter((r) => !ranked(r.evidence)).length }
}

function oneLapOver(ev: Evidence): Evidence | null {
  if (!ranked(ev)) return null
  const line = reachLine(ev.nLaps)
  if (ev.reach === 'repeat' && ev.reachLaps === line) return { ...ev, reachLaps: ev.reachLaps - 1, reach: 'rare' }
  if (ev.reach === 'rare' && ev.reachLaps === line - 1 && line - 1 >= MIN_REACH_LAPS) return { ...ev, reachLaps: line, reach: 'repeat' }
  return null
}

const shownTotal = (rows: Opportunity[]) => { let s = 0; for (const r of rows) s += round2(r.timeLost); return s }

function printedShare(part: Opportunity[], whole: Opportunity[], unrounded: number, lo = 0, hi = Infinity): number {
  const tot = shownTotal(whole)
  if (tot <= 0) return unrounded
  const share = shownTotal(part) / tot
  return lo <= share && share < hi ? share : unrounded
}

function sideRows(rows: Opportunity[]): [Opportunity[], Opportunity[], Opportunity[]] {
  const rk = shortlistOf(rows)
  return [rk, rk.filter((r) => r.evidence.reach === 'repeat'),
    rk.filter((r) => r.evidence.reach === 'rare' || r.evidence.reach === 'never')]
}

function printedExecPct(th: Theme, rows: Opportunity[] | null): number {
  const total = th.executionS + th.paceS
  const exec = total > 0 ? th.executionS / total : 0
  if (!rows || !rows.length) return exec
  const [, ex, pa] = sideRows(rows)
  const printed = printedShare(ex, [...ex, ...pa], exec)
  const clears = (p: number) => Math.max(p, 1 - p) >= THEME_SHARE
  return clears(printed) === clears(exec) ? printed : exec
}

function printedSideShare(th: Theme, rows: Opportunity[] | null): number {
  if (!rows || !rows.length) return th.share
  const [rk, ex, pa] = sideRows(rows)
  const share = printedShare(th.kind === 'execution' ? ex : pa, rk, th.share, THEME_SHARE)
  return pct(share) === '100%' ? th.share : share
}

function themeTippingRow(th: Theme, rows: Opportunity[]): Opportunity | null {
  if (th.kind !== 'execution' && th.kind !== 'pace') return null
  const p = Number(pct(printedExecPct(th, rows)).slice(0, -1))
  if (p === 0 || p === 100) return null
  let best: Opportunity | null = null
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], moved = oneLapOver(r.evidence)
    if (!moved) continue
    const flipped = [...rows.slice(0, i), { ...r, evidence: moved }, ...rows.slice(i + 1)]
    if (headlineTheme(flipped).kind !== th.kind && (best === null || r.timeLost > best.timeLost)) best = r
  }
  return best
}

function offerWords(rows: Opportunity[] | null): string {
  if (!rows || !rows.length) return 'the time on offer'
  const top = shortlistOf(rows)
  const n = rows.filter((r) => r.timeLost >= DISPLAY_MIN_LOST_S && ranked(r.evidence)).length
  if (n <= top.length) return 'the time on offer'
  return top.length === 1 ? 'the time in your worst corner' : `the time in your top ${top.length} corners`
}

function splitSentence(th: Theme, tipping: Opportunity | null, rows: Opportunity[] | null): string {
  const first = Number(pct(printedExecPct(th, rows)).slice(0, -1))
  const out = `No single theme: ${first}% of ${offerWords(rows)} is in corners you have ` +
    `already driven at this pace, ${100 - first}% in corners you have rarely reached`
  if (!tipping) return out + '.'
  const label = `C${tipping.cid}`
  const moved = oneLapOver(tipping.evidence)
  if (moved && !ranked(moved)) return out + ` — ${label} sits on the line: one lap fewer at its target and it would not count.`
  return out + ` — ${label} sits on the line between the two.`
}

export function themeSentence(th: Theme, rows: Opportunity[] | null): string {
  if (th.kind === 'none') return ''
  const tipping = rows && rows.length ? themeTippingRow(th, rows) : null
  if (tipping) return splitSentence(th, tipping, rows)
  const whole = round2(th.share) >= 1.0
  const share = printedSideShare(th, rows)
  const base = offerWords(rows)
  if (th.kind === 'execution') {
    if (whole) return `All of ${base} is in corners you have already driven at this pace: repeat it, no new speed needed.`
    return `Most of ${base} is execution, not pace — ${pct(share)} of it is in corners you have already driven at this pace.`
  }
  if (th.kind === 'pace') {
    if (whole) return `All of ${base} is in corners you have rarely been quick through: it needs new speed, not repetition.`
    return `Most of ${base} is pace, not execution — ${pct(share)} of it is in corners you have rarely been quick through.`
  }
  return splitSentence(th, null, rows)
}

// --- the Start line (theme_actions' second line) ---------------------------------------------
const medianSe = (e: Evidence) => (e.nLaps > 0 ? (SE_MEDIAN_K * e.iqr) / Math.sqrt(e.nLaps) : 0)

function tieMargin(a: Opportunity, b: Opportunity): number {
  const ea = a.evidence, eb = b.evidence
  if (ea.nLaps <= 0 || eb.nLaps <= 0) return 0
  const spread = SPREAD_MARGIN * Math.min(ea.iqr, eb.iqr)
  const se = TIE_SE_K * Math.hypot(medianSe(ea), medianSe(eb))
  return Math.max(spread, Math.min(se, Math.max(ea.iqr, eb.iqr)))
}

export function leadTies(rows: Opportunity[], leadCid: number | null): Opportunity[] {
  const rk = rows.filter((r) => ranked(r.evidence)).sort((a, b) => b.timeLost - a.timeLost)
  const lead = rk.find((r) => r.cid === leadCid)
  if (!lead) return []
  return [lead, ...rk.filter((r) => r !== lead && r.timeLost >= DISPLAY_MIN_LOST_S &&
    Math.abs(lead.timeLost - r.timeLost) < tieMargin(lead, r))]
}

export function cornerNames(cids: number[]): string {
  const n = cids.map((c) => `C${c}`)
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}` : n.join('')
}

export function startLine(th: Theme, rows: Opportunity[]): string {
  if (th.kind === 'none') return ''
  const lead = rows.find((r) => r.cid === th.leadCid && ranked(r.evidence))
  if (!lead) return ''
  const tied = leadTies(rows, th.leadCid)
  if (tied.length > 1) {
    const hi = `+${f2(tied[0].timeLost)}`, lo = `+${f2(tied[tied.length - 1].timeLost)}`
    const nums = hi === lo ? `at ${hi} s each they` : tied.length === 2 ? `${hi} s and ${lo} s` : `${hi} s down to ${lo} s`
    const tail = tied.length === 2 ? 'so either is the same call.' : 'so this cannot rank them.'
    return `Start with ${cornerNames(tied.map((r) => r.cid))}: ${nums} sit closer together than your own lap-to-lap spread, ${tail}`
  }
  const ev = lead.evidence
  const had = ev.reach === 'repeat' ? `you have matched it on ${ev.reachLaps} of ${ev.nLaps} laps`
    : ev.reach === 'rare' ? `only ${ev.reachLaps} of ${ev.nLaps} laps ${ev.reachLaps === 1 ? 'has' : 'have'} matched it` : ''
  return `Start with C${lead.cid}: +${f2(lead.timeLost)} s` + (had ? `, and ${had}.` : '.')
}

// --- the headline and the refusals -------------------------------------------------------------
export const lostText = (o: Opportunity) => `+${f2(o.timeLost)} s`
const shownRows = (o: Opportunities) => o.rows.filter((r) => r.timeLost >= DISPLAY_MIN_LOST_S)

function heldBackOneOff(o: Opportunities): Opportunity | null {
  const shown = o.enough ? shownRows(o) : []
  if (!shown.length || shown.some((r) => ranked(r.evidence))) return null
  let best: Opportunity | null = null
  for (const r of shown) if (r.evidence.abstain === 'one_off' && !lossIsLevel(r.timeLost) && (!best || r.timeLost > best.timeLost)) best = r
  return best
}

function nothingStandsOut(o: Opportunities): boolean {
  const shown = o.enough ? shownRows(o) : []
  return shown.length > 0 && shown.every((r) => r.evidence.abstain === 'level')
}

export function headline(o: Opportunities): string {
  if (!o.enough || !shownRows(o).length) return ''
  const rows = shortlistOf(o.rows)
  const held = rows.length ? null : heldBackOneOff(o)
  let gains: string
  if (held) gains = `C${held.cid} ${lostText(held)}: only your best lap was that quick`
  else if (!rows.length && nothingStandsOut(o)) gains = NOTHING_STANDS_OUT
  else if (!rows.length && shownRows(o).some((r) => r.evidence.abstain === 'spread')) gains = 'no corner clears its own lap-to-lap spread'
  else if (!rows.length) gains = FEW_LAPS_HEADLINE
  else {
    const total = shownTotal(rows)
    gains = rows.length === 1 ? `${f2(total)} s in your worst corner` : `${f2(total)} s across your top ${rows.length} corners`
    gains += ` ${rows.some((r) => r.evidence.oneOffS > 0) ? SIZED_LOSS_BASELINE : LOSS_BASELINE}`
  }
  return `${SCOPE_PREFIX} · ${gains} (median of ${o.nLaps} clean lap${o.nLaps === 1 ? '' : 's'})`
}

export function noFocusSentence(o: Opportunities): string {
  const held = heldBackOneOff(o)
  if (held) {
    return `No corner is ranked: C${held.cid}'s typical pass is ${lostText(held)} off your ` +
      'best lap\'s, but no other lap has been as quick there, so there is no repeatable ' +
      'target yet. Look at your consistency and your ideal lap instead.'
  }
  if (!nothingStandsOut(o)) return ''
  return `No corner is ranked: each is within timing precision (${f2(LOSS_STEP_S)} s) of your ` +
    'best lap, or its row says why. Look at your consistency and your ideal lap instead.'
}

/** coaching.empty_state_copy, for a session with valid laps (the web shows no panel without). */
export function emptyState(o: Opportunities, valid: number, dropouts: number): [string, string] {
  if (!o.enough) {
    const needs = `Coaching needs ${MIN_LAPS} clean laps (valid; ${CLEAN_LAP_TERMS}); this session has ${o.nLaps}`
    const lost = dropouts ? `${dropouts} of its ${plural(valid, 'lap')} had a GPS dropout` : ''
    if (lost && valid >= MIN_LAPS) {
      return ['Not enough clean laps.', `${needs}: ${lost} (flagged in the Laps tab), which leaves too few to compare ` +
        'corner by corner. You drove the laps — the GPS lost its fix during them.']
    }
    return [FEW_LAPS_TITLE, `${needs}${lost ? ` (${lost})` : ''}. Drive a few more laps in your next session.`]
  }
  return ['No corner is losing time.', 'Your typical lap matches your best lap all the way round — your best-lap pace is ' +
    'consistent. Nice driving.']
}

/** coaching.done_it_text */
export function doneItText(o: Opportunity): string {
  const ev = o.evidence
  if (ev.abstain === 'level') return 'level'
  return ev.reach === 'repeat' || ev.reach === 'rare' || ev.reach === 'never' ? `${ev.reachLaps} of ${plural(ev.nLaps, 'lap')}` : '—'
}

/** coaching.theme_lines' sentence: the theme, or why no corner is ranked. */
export function themeLine(o: Opportunities): string {
  const th = headlineTheme(o.rows)
  return th.kind === 'none' ? noFocusSentence(o) : themeSentence(th, o.rows)
}

// --- the Stats CORNERS note's coaching sentences (WEB-51) ---------------------------------------

/** coaching.BASELINES_SENTENCE: the CORNERS note's last sentence. */
export const BASELINES_SENTENCE = 'Different baselines, different questions — not three estimates of one.'

/** coaching.ideal_gap_sentence over the printed gap (Session.ideal_gap of the best lap, in ms). */
export const idealGapSentence = (gapMs: number) => `Your ideal lap is ${msText(gapMs, 2)} s under your best.`

/** coaching.corners_reconciliation (page wording): what the Coaching tab totals over the SAME
 *  corners against your best lap, every shown row accounted for; '' when nothing is ranked.
 *  `leftOut`: the lap × corner times the CORNERS table left out (interpolated). */
export function cornersReconciliation(o: Opportunities | null, leftOut: number): string {
  const rows = o && o.enough ? shownRows(o).filter((r) => ranked(r.evidence)) : []
  if (!rows.length || !o) return ''
  const top = shortlistOf(o.rows)
  const same = leftOut ? ', leaving out the same interpolated times' : ''
  const more = rows.slice(top.length)
  const unranked = shownRows(o).filter((r) => !rows.includes(r))
  const sum = (rs: Opportunity[]) => `${f2(shownTotal(rs))} s`
  const sized = rows.some((r) => r.evidence.oneOffS > 0)
  let coach = `The Coaching tab measures the SAME corners against your best ${sized ? 'passes' : 'lap'}${same}: ` +
    `its headline totals ${sum(top)} over ${plural(top.length, 'corner')}`
  if (more.length) coach += `, ${more.length} more ranked ${more.length === 1 ? 'corner adds' : 'corners add'} ${sum(more)}`
  if (unranked.length) coach += `; ${unranked.length} more ${unranked.length === 1 ? 'is' : 'are'} listed there but not ranked (${sum(unranked)})`
  return coach + '.'
}

// --- the Session's two fields (Session.coaching_opportunities, Session.ideal_*) -----------------

/** CornerModel.segment_bests over `_clean_lap_ids` (the consistency laps, the best appended). */
export function idealOf(sc: SessionCorners): SegmentBests | null {
  const ca = sc.corners
  if (!ca || sc.best === null || !ca.list.length) return null
  const ids = sc.clean.includes(sc.best) ? sc.clean : [...sc.clean, sc.best]
  const refEdges = [0, ...ca.list.flatMap((c) => [c.enter, c.exit]), ca.totalRef]
  return segmentBests(ca.list.map((c) => c.cid), refEdges, ca.totalRef, ids, (id) => ca.segs.get(id))
}

/** The ideal as the page states it: hidden where one lap won every segment (the ideal IS that
 *  lap: Session.ideal_donor_lap_id) or no composite exists (stats_ideal.IdealSection.refresh). */
export function idealField(sb: SegmentBests | null, bestLapS: number): Ideal | undefined {
  if (!sb) return undefined
  const donors = donorIds(sb)
  if (donors.length === 1) return undefined
  return { totalS: sb.total, gapMs: idealGapMs(bestLapS, sb.total), laps: sb.lapIds.length,
    donors: donors.length, corners: sb.cids.length }
}

/** Session.coaching_opportunities' inputs off the corners: the consistency laps whose stats cover
 *  every corner, each cell counted only where both its edges and the best lap's were matched. */
export function opportunitiesOf(sc: SessionCorners, ch?: SessionChannels | null): Opportunities | null {
  const ca = sc.corners
  if (!ca || sc.best === null) return null
  if (!ca.list.length) return { enough: false, nLaps: sc.clean.length, rows: [] }
  const n = ca.list.length
  const pairs = (id: number) => {
    const e = ca.segs.get(id)?.edgeOk ?? []
    return ca.list.map((_, i) => Boolean(e[2 * i] && e[2 * i + 1]))
  }
  const cand = sc.clean.filter((id) => (ca.stats.get(id)?.length ?? 0) === n)
  const best = ca.stats.get(sc.best) ?? []
  if (best.length !== n) return { enough: false, nLaps: cand.length, rows: [] }
  // WEB-33: the levers (Session._coaching_lap_inputs, corner_consistency, phase_report).
  const zero = () => ({ brake: ca.list.map(() => 0), coast: ca.list.map(() => 0), apex: ca.list.map(() => 0), exit: ca.list.map(() => 0) })
  const cells = (id: number) => lapCells(ca, id, sc.arrays(id), ch?.laps.get(id)) ?? zero()
  const own = (id: number) => { const e = ca.segs.get(id)?.edgeOk ?? []; return ca.list.map((_, i) => Boolean(e[2 * i] && e[2 * i + 1])) }
  const sigTimes = sc.clean.filter((id) => (ca.stats.get(id)?.length ?? 0) === n)
    .map((id) => { const r = own(id); return ca.stats.get(id)!.map((s, k) => (r[k] ? s.timeS : NaN)) })
  const levers: Levers = { byLap: cand.map(cells), best: cells(sc.best),
    sigmas: cornerSigmas(ca.list.map((c) => c.cid), sigTimes), phases: phaseReport(ca, sc.best, sc.clean, sc.arrays, own) }
  return summarize(ca.list.map((c) => ({ cid: c.cid, enter: c.enter })), cand.length,
    cand.map((id) => ca.stats.get(id)!.map((s) => s.timeS)), cand.map(pairs), best.map((s) => s.timeS), pairs(sc.best),
    MIN_LAPS, levers)
}

const brakeLineOf = (d: BrakeDirection | undefined) => {
  const line = brakeDirectionLine(d)
  return line ? { brakeLine: line } : {}
}

/** coaching.abstain_sentence: why a shown row is not ranked (SECOND_PASS_STEP_S = LOSS_STEP_S). */
function abstainSentence(o: Opportunity): string {
  const ev = o.evidence
  if (ev.abstain === 'few_laps') return `Not ranked: only ${plural(ev.nLaps, 'clean lap')} could be matched on track through this corner — too few to call.`
  if (ev.abstain === 'one_off') return 'Not ranked: only your best lap has been this quick here, and your typical pass is within ' +
    `${f2(LOSS_STEP_S)} s of your next-quickest, so there is no repeatable target to aim at.`
  if (ev.abstain === 'spread') return `Not ranked: the ${f2(o.timeLost)} s on offer is inside your own lap-to-lap spread here — the middle half of your laps spans ${f2(ev.iqr)} s.`
  if (ev.abstain === 'level') return `Not ranked: your typical pass here is level with your best lap — ${f2(o.timeLost)} s, within timing precision (under ${f2(LOSS_STEP_S)} s).`
  return ''
}
/** coaching.one_off_clause: a row ranked through the next-pass step says what it is measured from. */
function oneOffClause(o: Opportunity): string {
  const gap = o.evidence.oneOffS
  if (!gap || gap <= 0) return ''
  if (Number(f2(gap)) < LOSS_STEP_S) return ` It is to your second-quickest pass here, level with your best lap (within ${f2(LOSS_STEP_S)} s).`
  return ` It is to your second-quickest pass here: your best lap was a one-off, ${f2(gap)} s quicker still.`
}

/** The panel's text (coaching.page_text, the parts ported): `valid`/`dropouts` for its refusal;
 *  `directions` (Session.coaching_brake_direction) puts each row's braking line under it. */
export function coachingField(o: Opportunities, valid: number, dropouts: number,
  directions?: Map<number, BrakeDirection>): Coaching {
  const th = headlineTheme(o.rows)
  const shown = o.enough ? shownRows(o) : []
  const out: Coaching = { headline: headline(o), sentence: themeLine(o), start: startLine(th, o.rows),
    rows: (shown.length ? shortlistOf(o.rows) : []).map((r) => ({ n: r.cid, lostS: r.timeLost, lost: lostText(r),
      doneIt: doneItText(r), entryDist: r.entryDist, ...(r.reason ? { reason: reasonSentence(r), mph: { reason: reasonSentence(r, true) } } : {}),
      ...brakeLineOf(directions?.get(r.cid)) })) }
  const cause = causeLine(th, o.rows)
  if (cause) out.cause = cause
  // WEB-91: every shown row as the page prints it (coaching.page_text's rows), for the HTML report
  if (shown.length) {
    const top = shortlistOf(o.rows)
    const rows = (mph: boolean): NonNullable<Coaching['page']>['rows'] => shown.map((r) => {
      const why = ranked(r.evidence) ? reasonSentence(r, mph) : abstainSentence(r)
      const off = ranked(r.evidence) ? oneOffClause(r) : '', line = ranked(r.evidence) ? brakeDirectionLine(directions?.get(r.cid)) : ''
      return [r.cid, lostText(r), doneItText(r), (off ? `${why}.${off}` : why) + (line ? `\n${line}` : ''), ranked(r.evidence) ? 1 : 0]
    })
    out.page = { rows: rows(false), mph: { rows: rows(true) }, top: top.map((r) => r.cid), total: shownTotal(top),
      habits: Object.fromEntries(shown.flatMap((r) => ranked(r.evidence) && r.reason ? [[r.cid, [r.reason.apexDeficit, r.reason.brakeExtra, r.reason.coastExtra]]] : [])) }
  }
  // WEB-92: share_card._top_opportunity — the lap card's row: the shortlist's lead, or the corners
  // tied with it (the first three named, the rest counted; a lone fourth is named)
  const lead = o.enough ? shortlistOf(o.rows)[0] : undefined
  if (lead) {
    const tied = leadTies(o.rows, lead.cid), sized = (r: Opportunity) => r.evidence.oneOffS > 0
    if (tied.length > 1) {
      const named = tied.length <= 4 ? tied : tied.slice(0, 3), extra = tied.length - named.length
      out.card = [named.map((r) => `C${r.cid}`).join(' · ') + (extra ? ` · ${extra} more` : ''), tied[0]!.timeLost,
        tied[tied.length - 1]!.timeLost, named.map((r) => r.cid), '', tied.some(sized) ? 1 : 0]
    } else {
      const card = (mph: boolean): NonNullable<Coaching['card']> => [`C${lead.cid}`, lead.timeLost, null, [lead.cid], reasonSentence(lead, mph), sized(lead) ? 1 : 0]
      out.card = card(false)
      out.mph = { card: card(true) }
    }
  }
  if (!o.enough || !shown.length) {
    const [title, body] = emptyState(o, valid, dropouts)
    out.empty = { title, body }
  }
  return out
}

