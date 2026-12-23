// WEB-90: the desktop's slow-lap notes (studio/story.py `slow_lap_notes`, read through
// Session.slow_lap_notes / Session._story): one note per slow CLEAN lap that is a row of CORNERS BY
// LAP's grid — "slow" being more than max(the clean laps' IQR, 0.50 s) over their median lap — saying
// where its time went: the ▼ corner(s) holding more than half the excess, every ▼ corner when none
// does, or "spread across the lap". Its pieces, for the surfaces that read them: `row_text` (the Laps
// table's and the lap ruler's hover), `culprit_cue` (the "▼ C5" the Lap cell and the ruler wear),
// `text` (the HTML report's SLOW LAPS line) and the rule as a sentence. Built in the worker with the
// late message (beside MOMENTS, over the same matrix); DOM-free. Numbers print through pyFixed.

import { percentile } from './np'
import { pyFixed } from './ideal'
import { fmtSigned, fmtTime, pyRound } from './statsTables'
import { PROVISIONAL_TOOLTIP, type MomentMatrix } from './statsMoments'
import { interp } from './lag'
import type { CornerAnalysis } from './corners'

const SLOW_MIN_MARGIN_S = 0.5, ATYPICAL_IQR_S = 2 * SLOW_MIN_MARGIN_S, CULPRIT_SHARE = 0.5, ALSO_NAMED = 2
const BEHIND = '▼', TYPICAL_PASS = 'typical pass'
export const AFTER_LEFT_OUT = 'left out', AFTER_TOO_BRIEF = 'too brief'
type Category = 'over_lap' | 'one' | 'two' | 'partial' | 'spread'
type Loss = [cid: number, loss: number]

/** One slow lap: [lap n (1-based), its culprit cue ("▼ C5" or ""), row_text, text, and WEB-96, on a
 *  lap with a cue, the clip of its worst corner's pass (passClip) on the chained media clock]. */
export type SlowNote = [number, string, string, string, [number, number]?]
/** What the Session carries: the rule as a sentence, the notes in session order and WEB-96 the
 *  trust lines under each note's hover (trustLines), absent when the timing is trusted. */
export interface SlowLaps { rule: string; notes: SlowNote[]; trust?: string }

/** WEB-96: lap_table.note_trust_lines over story.note_trust_states: provisional while the start line
 *  is unconfirmed, then the estimated-timing sentence (TimingQuality.detail()) on any degraded
 *  timing — a note's own media-clock caveat is one of its causes — each once; '' when trusted. */
export const trustLines = (provisional: boolean, degradedDetail: string): string =>
  [provisional ? PROVISIONAL_TOOLTIP : '', degradedDetail].filter(Boolean).join('\n\n')

export const PASS_LEAD_S = 2, PASS_TAIL_S = 1
/** CornerModel.corner_edge_media_time: when `lap` is at `d` metres of the best lap, read through its warp; null for a
 *  lap with no length. */
export function edgeAt(ca: Pick<CornerAnalysis, 'totalRef' | 'aligns'>, cols: (id: number) => { t: Float64Array; dist: Float64Array }, lap: number, d: number): number | null {
  const { t, dist } = cols(lap), total = dist[dist.length - 1]!
  if (dist.length < 2 || !(total > 0)) return null
  const w = ca.aligns.get(lap)
  return interp([w ? interp([d], w[0], w[1])[0]! : d * (total / ca.totalRef)], dist, t)[0]!
}

/** WEB-96: CornerModel.pass_clip — the telemetry-clock [start, end] showing lap `lap`'s pass through
 *  corner `cid`: PASS_LEAD_S before its entry, or the previous corner's exit when that is later (the
 *  first corner's previous is the last corner of the lap before), to PASS_TAIL_S after its exit.
 *  Both edges are read off the lap's one warp. null when the pass has no entry or exit. */
export function passClip(ca: Pick<CornerAnalysis, 'list' | 'totalRef' | 'aligns'>,
  cols: (id: number) => { t: Float64Array; dist: Float64Array }, lap: number, cid: number): [number, number] | null {
  const at = (id: number, d: number) => edgeAt(ca, cols, id, d)
  const k = ca.list.findIndex((c) => c.cid === cid)
  if (k < 0) return null
  const enter = at(lap, ca.list[k]!.enter), leave = at(lap, ca.list[k]!.exit)
  if (enter === null || leave === null || leave <= enter) return null
  const prev = k > 0 ? at(lap, ca.list[k - 1]!.exit) : lap > 0 ? at(lap - 1, ca.list[ca.list.length - 1]!.exit) : null
  const start = enter - PASS_LEAD_S
  return [prev !== null && start < prev && prev < enter ? prev : start, leave + PASS_TAIL_S]
}

/** story.slow_threshold: (median lap, IQR, margin) over the clean laps; null with none. */
function threshold(times: number[]): [number, number, number] | null {
  const v = times.filter(Number.isFinite)
  if (!v.length) return null
  const q1 = percentile(v, 25), med = percentile(v, 50), q3 = percentile(v, 75)
  return [med, q3 - q1, Math.max(q3 - q1, SLOW_MIN_MARGIN_S)]
}

/** story.slow_rule_text */
export function ruleText(median: number, iqr: number, margin: number): string {
  let text = `Slow: more than ${pyFixed(margin, 2)} s over your typical lap, the median clean lap ` +
    `(${fmtTime(median)}); the margin is the larger of the clean laps' middle half ` +
    `(${pyFixed(iqr, 2)} s) and ${pyFixed(SLOW_MIN_MARGIN_S, 2)} s. A default chosen on few sessions.`
  if (iqr > ATYPICAL_IQR_S)
    text += ' Your laps are not typical in this session (their middle half spans over ' +
      `${pyFixed(ATYPICAL_IQR_S, 2)} s): the median is not a racing lap here, and the notes compare to it anyway.`
  return text
}

const pass = ([cid, g]: Loss) => `C${cid} ${fmtSigned(g, 2)} s`
const marked = ([cid, g]: Loss) => `C${cid} ${BEHIND} ${fmtSigned(g, 2)} s`
const also = (rest: Loss[]) => !rest.length ? ''
  : `; also ${rest.slice(0, ALSO_NAMED).map(marked).join(', ')}${rest.length > ALSO_NAMED ? `, +${rest.length - ALSO_NAMED} more` : ''}`

/** story._body */
function body(cat: Category, named: Loss[], rest: Loss[], unmeasured: number[]): string {
  if (cat === 'over_lap') return `${marked(named[0]!)}, more than the whole lap: time was gained back elsewhere${also(rest)}`
  if (cat === 'one') return `${pass(named[0]!)} of it, over your ${TYPICAL_PASS} (${BEHIND})${also(rest)}`
  if (cat === 'two') return `${pass(named[0]!)} and ${pass(named[1]!)} of it, over your ${TYPICAL_PASS}es (${BEHIND})${also(rest)}`
  if (cat === 'partial') return `${named.map(marked).join(', ')}; the rest is spread across the lap`
  const tail = unmeasured.length ? ` (${unmeasured.map((c) => `C${c}`).join(', ')} not matched on track)` : ''
  return `Spread across the lap: no corner beyond its ${BEHIND} step${tail}`
}

/** story.slow_lap_notes, with row_text and culprit_cue per note. `times`: the clean laps' times by
 *  0-based id; `firstLapId`: the session's first timed lap; `leftOut`: every crossing that is no lap
 *  of the Laps table → AFTER_LEFT_OUT (a ⊘ lap) / AFTER_TOO_BRIEF. null where the desktop has none. */
export function slowLapNotes(times: Map<number, number>, m: MomentMatrix | null, firstLapId: number | null,
  leftOut: Map<number, string>): SlowLaps | null {
  const th = threshold([...times.values()])
  if (!m || !th) return null
  const [median, iqr, margin] = th
  const notes: SlowNote[] = []
  m.ids.forEach((lap, r) => {
    const t = times.get(lap), row = m.cells[r]!
    if (t === undefined || !(t - median > margin) || row.every((c) => c == null)) return
    const excess = pyRound(t - median, 2)
    // CornerMatrix.is_behind and pass_vs_typical_s, at print resolution (statsMoments' biggestLoss)
    const behind: Loss[] = []
    m.cids.forEach((cid, c) => {
      const v = row[c], md = m.medians[c], sc = m.scales[c]
      if (v == null || md == null || sc == null || !m.resolved[r]![c]) return
      const g = pyRound(pyRound(v, 2) - pyRound(md, 2), 2)
      if (g >= pyRound(sc, 2)) behind.push([cid, g])
    })
    behind.sort((a, b) => b[1] - a[1])   // stable: a tie keeps the grid's column order, as sorted()
    let cat: Category, n = 0
    if (!behind.length) cat = 'spread'
    else if (behind[0]![1] > excess) { cat = 'over_lap'; n = 1 }
    else if (behind[0]![1] / excess > CULPRIT_SHARE) { cat = 'one'; n = 1 }
    else if (behind.length >= 2 && (behind[0]![1] + behind[1]![1]) / excess > CULPRIT_SHARE) { cat = 'two'; n = 2 }
    else { cat = 'partial'; n = behind.length }
    const named = behind.slice(0, n), rest = behind.slice(n)
    const unmeasured = m.cids.filter((_, c) => !m.resolved[r]![c])
    const first = lap === firstLapId
    const reason = first ? undefined : leftOut.get(lap - 1)
    const tag = first ? ' (first lap)' : reason === undefined ? '' : reason === AFTER_TOO_BRIEF
      ? ' (after a too-brief crossing)' : ` (after Lap ${lap}, ${reason})`
    const rowHead = first ? 'First lap · ' : reason === undefined ? '' : reason === AFTER_TOO_BRIEF
      ? 'After a too-brief crossing · ' : 'After a left-out lap · '
    const tail = `${pyFixed(excess, 2)} s over your typical lap · ${body(cat, named, rest, unmeasured)}`
    const cue = cat === 'over_lap' || cat === 'one' || cat === 'two' ? `${BEHIND} ${named.map(([c]) => `C${c}`).join(' ')}` : ''
    notes.push([lap + 1, cue, `${rowHead}${tail}`, `Lap ${lap + 1}${tag} · ${tail}`])
  })
  return { rule: ruleText(median, iqr, margin), notes }
}
