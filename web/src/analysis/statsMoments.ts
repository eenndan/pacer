// WEB-65: the Stats page's MOMENTS section (stats_moments.MomentsSection over
// Session.session_moments → story.session_moments / shown_moments / moment_row / moments_note):
// the best lap with the laps level with it, the biggest single-corner loss (the CORNERS BY LAP ▼
// cell furthest over its corner's typical pass) and the best 5-lap run (the best median of five
// consecutive clean laps, its level stretches named), each row worded as the desktop words it.
//
// A lone untied best lap is no section (it repeats PACE's best tile); provisional timing drops the
// best-lap row; the estimated clock widens "level" from 0.07 s to 0.15 s. The caveat lines under the
// rows are the desktop's own timing wording: PROVISIONAL_TOOLTIP and, on the media clock,
// TimingQuality.detail()'s media-clock paragraph — with its low-GPS clause since WEB-68 (the
// worker passes timing.ts detail(); MEDIA_CLOCK_DETAIL is that paragraph with GPS quality not low).
// The heading's hover (moments_note) is the web's caption. A row's target: the lap (1-based) and,
// for the corner moment, the corner. DOM-free.

import { median, percentile } from './np'
import { fmtSigned, fmtTime, pyRound } from './statsTables'
import { printedMs } from './ideal'

const PB_PRECISION_S = 0.07, ESTIMATED_CLOCK_TIE_S = 0.15
const RUN_WINDOW = 5, MIN_RUN_WINDOWS = 2, MAX_WINDOW_SPANS = 2, SPANS_NAMED = 3
const MATRIX_MIN_LAPS = 5, MATRIX_SCALE_MIN_S = 0.30, MATRIX_SCALE_PCT = 90.0
const BEHIND = '▼', TYPICAL_PASS = 'typical pass'
export const PROVISIONAL_TOOLTIP = 'Provisional timing — see the map to set the start/finish line.'
/** data_quality.TimingQuality.detail() on the media clock, GPS quality not low. */
export const MEDIA_CLOCK_DETAIL = 'Lap times are estimated from the video clock (an older GoPro without GPS9), which ' +
  'places each GPS fix only to about ±0.05 s, a few further, so a lap can read up to ~0.15 s off. Not yet checked ' +
  'against official timing on such a camera — treat the absolute times as approximate. See the note over the map.'

/** stats.CornerMatrix: cells over the consistency laps, with each column's typical pass and ▼ step. */
export interface MomentMatrix { ids: number[]; cids: number[]; cells: (number | null)[][]; resolved: boolean[][]
  medians: (number | null)[]; scales: (number | null)[] }

/** stats.corner_matrix's medians and scales over a matrix's resolved cells. */
export function withScales(m: { ids: number[]; cells: (number | null)[][]; resolved: boolean[][] }, cids: number[]): MomentMatrix {
  const medians: (number | null)[] = [], scales: (number | null)[] = []
  for (let c = 0; c < cids.length; c++) {
    const col: number[] = []
    m.ids.forEach((_, r) => { const v = m.cells[r]![c]; if (v != null && m.resolved[r]![c]) col.push(v) })
    if (col.length < MATRIX_MIN_LAPS) { medians.push(null); scales.push(null); continue }
    const md = median(col)
    medians.push(md)
    scales.push(Math.max(MATRIX_SCALE_MIN_S, percentile(col.map((v) => v - md), MATRIX_SCALE_PCT)))
  }
  return { ...m, cids, medians, scales }
}

export interface MomentRowView { label: string; value: string; lapN: number | null; cid: number | null }
export interface MomentsView { note: string; rows: MomentRowView[]; caveat: string[] }

interface Mention { laps: number[]; cid: number | null; value: number }
interface Moment { kind: 'best_lap' | 'biggest_loss' | 'best_window'; laps: number[]; cid: number | null; value: number
  tie: Mention[] }

const printedGap = (a: number, b: number) => pyRound(pyRound(a, 2) - pyRound(b, 2), 2)
/** stats.is_level */
const isLevel = (gap: number, floor: number) => floor === PB_PRECISION_S ? Math.abs(gap) < PB_PRECISION_S
  : Math.abs(pyRound(gap, 3)) < floor
const lapsText = (ids: number[]) => ids.length === 1 ? `Lap ${ids[0]! + 1}` : `Laps ${ids[0]! + 1}–${ids[ids.length - 1]! + 1}`
const passText = (g: number) => `${fmtSigned(g, 2)} s`

function bestLap(times: Map<number, number>, best: number | null, provisional: boolean, floor: number): Moment | null {
  if (provisional || best === null || !times.has(best)) return null
  const bms = printedMs(times.get(best)!)
  const tie = [...times.entries()].sort((a, b) => a[0] - b[0])
    .filter(([lap, t]) => lap !== best && isLevel((printedMs(t) - bms) / 1000, floor))
    .map(([lap, t]) => ({ laps: [lap], cid: null, value: t }))
  return { kind: 'best_lap', laps: [best], cid: null, value: times.get(best)!, tie }
}

function biggestLoss(m: MomentMatrix, floor: number): Moment | null {
  const cells: [number, number, number][] = []
  m.ids.forEach((lap, r) => m.cids.forEach((cid, c) => {
    const v = m.cells[r]![c], md = m.medians[c], sc = m.scales[c]
    if (v == null || md == null || sc == null || !m.resolved[r]![c]) return
    const g = printedGap(v, md)
    if (g >= pyRound(sc, 2)) cells.push([g, lap, cid])
  }))
  if (!cells.length) return null
  cells.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2])
  const [top, lap, cid] = cells[0]!
  const tie = cells.slice(1).filter(([v]) => pyRound(top - v, 2) < floor).map(([v, lp, cd]) => ({ laps: [lp], cid: cd, value: v }))
  return { kind: 'biggest_loss', laps: [lap], cid, value: top, tie }
}

function runsOf(ids: number[]): number[][] {
  const out: number[][] = []
  for (const lap of [...ids].sort((a, b) => a - b)) {
    const last = out[out.length - 1]
    if (last && lap === last[last.length - 1]! + 1) last.push(lap)
    else out.push([lap])
  }
  return out
}

function bestWindow(times: Map<number, number>, floor: number): Moment | null {
  const windows: number[][] = []
  for (const run of runsOf([...times.keys()])) for (let k = 0; k + RUN_WINDOW <= run.length; k++) windows.push(run.slice(k, k + RUN_WINDOW))
  if (windows.length < MIN_RUN_WINDOWS) return null
  const meds = windows.map((w) => median(w.map((i) => printedMs(times.get(i)!))) / 1000)
  let k = 0
  meds.forEach((v, j) => { if (v < meds[k]!) k = j })
  const best = windows[k]!, med = meds[k]!
  const spans: number[][] = []
  windows.forEach((w, j) => {
    if (!(j === k || isLevel(meds[j]! - med, floor))) return
    const last = spans[spans.length - 1]
    if (last && windows[last[last.length - 1]!]![0]! + 1 === w[0]) last.push(j)
    else spans.push([j])
  })
  const asMention = spans.map((s) => {
    const a = windows[s[0]!]![0]!, b = windows[s[s.length - 1]!]![RUN_WINDOW - 1]!
    return { laps: Array.from({ length: b - a + 1 }, (_, i) => a + i), cid: null, value: Math.min(...s.map((j) => meds[j]!)) }
  })
  if (spans.length > MAX_WINDOW_SPANS) return { kind: 'best_window', laps: best, cid: null, value: med, tie: asMention }
  const own = spans.findIndex((s) => s.includes(k))
  const tie = [...(spans[own]!.length > 1 ? [asMention[own]!] : []), ...asMention.filter((_, i) => i !== own)]
  return { kind: 'best_window', laps: best, cid: null, value: med, tie }
}

const holds = (outer: number[], inner: number[]) => inner.every((x) => outer.includes(x))

/** story.moment_row */
function rowOf(m: Moment, floor: number): MomentRowView {
  const jump = m.laps.length ? m.laps[0]! + 1 : null
  if (m.kind === 'best_lap') {
    let value = `${lapsText(m.laps)} · ${fmtTime(m.value)}`
    if (m.tie.length) {
      const bms = printedMs(m.value)
      const gaps = m.tie.map((t) => (printedMs(t.value) - bms) / 1000).sort((a, b) => a - b)
      const who = m.tie.length === 1 ? `Lap ${m.tie[0]!.laps[0]! + 1} is` : `Laps ${m.tie.map((t) => t.laps[0]! + 1).join(', ')} are`
      const span = gaps[0] === gaps[gaps.length - 1] ? `${gaps[0]!.toFixed(3)} s` : `${gaps[0]!.toFixed(3)}–${gaps[gaps.length - 1]!.toFixed(3)} s`
      const bound = floor === PB_PRECISION_S ? `the ${floor.toFixed(2)} s timing precision` : `this clock's ${floor.toFixed(2)} s bound`
      value += ` · ${who} level (${span}, under ${bound})`
    }
    return { label: 'Best lap', value, lapN: jump, cid: null }
  }
  if (m.kind === 'biggest_loss') {
    const value = `${lapsText(m.laps)} · C${m.cid} ${passText(m.value)} over your ${TYPICAL_PASS} (${BEHIND})` +
      m.tie.map((t) => ` · ≈ Lap ${t.laps[0]! + 1} C${t.cid} ${passText(t.value)}`).join('')
    return { label: 'Biggest single-corner loss', value, lapN: jump, cid: m.cid }
  }
  const level = `within ${floor.toFixed(2)} s`, each = `every ${RUN_WINDOW}-lap median in`
  if (m.tie.length > MAX_WINDOW_SPANS) {
    const own = m.tie.find((t) => holds(t.laps, m.laps))!
    const spans = [own, ...m.tie.filter((t) => t !== own)]
    const named = spans.slice(0, SPANS_NAMED).map((t) => `${t.laps[0]! + 1}–${t.laps[t.laps.length - 1]! + 1}`).join(', ')
    const more = spans.length > SPANS_NAMED ? `, +${spans.length - SPANS_NAMED} more` : ''
    return { label: `No single best ${RUN_WINDOW}-lap run`,
      value: `${m.tie.length} ${m.tie.length === 1 ? 'stretch' : 'stretches'} of level ${RUN_WINDOW}-lap medians (${level}): Laps ${named}${more}`,
      lapN: own.laps[0]! + 1, cid: null }
  }
  let value = `${lapsText(m.laps)} · median ${fmtTime(m.value)}`
  for (const t of m.tie) {
    value += holds(t.laps, m.laps) ? ` · ${each} ${lapsText(t.laps)} is level (${level})`
      : ` · also level (${level}): ${each} ${lapsText(t.laps)}`
  }
  return { label: `Best ${RUN_WINDOW}-lap run`, value, lapN: jump, cid: null }
}

const LEVEL_RULE = `figures within ${PB_PRECISION_S.toFixed(2)} s of each other, the timing precision (wider on an ` +
  'estimated clock), are named as level rather than ranked.'
const RUN_SENTENCE = 'The 5-lap run is the best median of 5 consecutive clean laps, not the PACE row\'s race pace, ' +
  'which is the best mean of 3.'
const COUNT = ['', 'One measurement', 'Two measurements', 'Three measurements']

/** MomentsSection.refresh's texts; null where the section is hidden (no moment, or a lone untied best lap).
 *  `times`: the clean laps' times by 0-based id; `matrix`: CORNERS BY LAP's (null without it). */
export function momentsView(times: Map<number, number>, matrix: MomentMatrix | null, best: number | null,
  provisional: boolean, estimated: boolean, estimatedDetail = MEDIA_CLOCK_DETAIL): MomentsView | null {
  const floor = estimated ? ESTIMATED_CLOCK_TIE_S : PB_PRECISION_S
  const ms = [bestLap(times, best, provisional, floor), matrix ? biggestLoss(matrix, floor) : null, bestWindow(times, floor)]
    .filter((m): m is Moment => m !== null)
  if (!ms.length || (ms.length === 1 && ms[0]!.kind === 'best_lap' && !ms[0]!.tie.length)) return null
  const what = `${COUNT[ms.length] ?? 'Measurements'} from this session's clean laps, ${ms.length > 1 ? 'each with a' : 'with a'} ` +
    'Jump to where it happened'
  const note = `${what}; ${LEVEL_RULE}` + (ms.some((m) => m.kind === 'best_window') ? ` ${RUN_SENTENCE}` : '')
  const caveat = [...(provisional ? [PROVISIONAL_TOOLTIP] : []), ...(estimated ? [estimatedDetail] : [])]
  return { note, rows: ms.map((m) => rowOf(m, floor)), caveat }
}
