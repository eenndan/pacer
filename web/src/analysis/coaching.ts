// Where the time is (WEB-32): the TypeScript port of the evidence-gated half of studio/coaching.py
// — the per-corner losses (summarize, corner_evidence), their ranking, the headline, the theme
// sentence (session_theme / theme_sentence, RUL-8: it names the corner that decides it) and its
// "Start with C…" line (theme_actions), with every refusal the desktop makes. The text is the
// desktop's, verbatim: it was ruled on.
//
// NOT PORTED (the web has no data for them, or they were refused): the measured REASON per corner
// (apex speed / braking / coasting / line / consistency) and the cause line built from it, which
// need the desktop's brake and coasting channels (driving.py) — so the theme's "… is the common
// thread" line is never printed; the Entry·Apex·Exit phase thirds; the braking-direction test; the
// focus loop (RUL-6); anything over other sessions. None of these moves the ranking, the headline,
// the theme or the Start line: summarize orders rows by evidence and loss alone.

import type { Coaching, Ideal } from '../contracts'
import type { SessionCorners } from './corners'
import { donorIds, idealGapMs, pyFixed, segmentBests, type SegmentBests } from './ideal'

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
export interface Opportunity { cid: number; timeLost: number; entryDist: number; evidence: Evidence }
export interface Opportunities { enough: boolean; nLaps: number; rows: Opportunity[] }
type ThemeKind = 'execution' | 'pace' | 'split' | 'none'
export interface Theme {
  kind: ThemeKind; share: number; executionS: number; paceS: number; nRanked: number
  nAbstained: number; leadCid: number | null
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
  minLaps = MIN_LAPS): Opportunities {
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
  const rows: Opportunity[] = order.map((i) => {
    const evidence = cornerEvidence(col(i), best[i], losses[i])
    return { cid: corners[i].cid, timeLost: losses[i] - evidence.oneOffS, entryDist: corners[i].enter, evidence }
  })
  const key = (r: Opportunity) => (ranked(r.evidence) ? -r.timeLost : 0)
  rows.sort((a, b) => Number(!ranked(a.evidence)) - Number(!ranked(b.evidence)) || key(a) - key(b))
  return { enough: true, nLaps: nCandidates, rows }
}

// --- the theme --------------------------------------------------------------------------------
const NO_THEME: Theme = { kind: 'none', share: 0, executionS: 0, paceS: 0, nRanked: 0, nAbstained: 0, leadCid: null }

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
  return { kind, share, executionS: ex, paceS: pa, nRanked: rk.length, nAbstained: abst, leadCid: rk[0].cid }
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

function leadTies(rows: Opportunity[], leadCid: number | null): Opportunity[] {
  const rk = rows.filter((r) => ranked(r.evidence)).sort((a, b) => b.timeLost - a.timeLost)
  const lead = rk.find((r) => r.cid === leadCid)
  if (!lead) return []
  return [lead, ...rk.filter((r) => r !== lead && r.timeLost >= DISPLAY_MIN_LOST_S &&
    Math.abs(lead.timeLost - r.timeLost) < tieMargin(lead, r))]
}

function cornerNames(cids: number[]): string {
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
export function opportunitiesOf(sc: SessionCorners): Opportunities | null {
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
  return summarize(ca.list.map((c) => ({ cid: c.cid, enter: c.enter })), cand.length,
    cand.map((id) => ca.stats.get(id)!.map((s) => s.timeS)), cand.map(pairs), best.map((s) => s.timeS), pairs(sc.best))
}

/** The panel's text (coaching.page_text, the parts ported): `valid`/`dropouts` for its refusal. */
export function coachingField(o: Opportunities, valid: number, dropouts: number): Coaching {
  const th = headlineTheme(o.rows)
  const shown = o.enough ? shownRows(o) : []
  const out: Coaching = { headline: headline(o), sentence: themeLine(o), start: startLine(th, o.rows),
    rows: (shown.length ? shortlistOf(o.rows) : []).map((r) => ({ n: r.cid, lostS: r.timeLost, lost: lostText(r),
      doneIt: doneItText(r), entryDist: r.entryDist })) }
  if (!o.enough || !shown.length) {
    const [title, body] = emptyState(o, valid, dropouts)
    out.empty = { title, body }
  }
  return out
}

