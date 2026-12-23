/**
 * WEB-92: the HTML report's two drawn figures — the lap card (studio/share_card.py `card_data` +
 * `_paint`, :401 / :618) and the lap strip (studio/share_lapstrip.py `lapstrip_data` + `legend_plan`
 * + `_paint`, :199 / :371 / :444) — at the desktop's 1080 × 1350 px.
 *
 * Each painter is split in two: a pure LAYOUT (`cardOps`, `stripOps`) that turns the card's data
 * into the draw calls the desktop painter makes, in its order and geometry, and `paintOps`, which
 * replays them on a Canvas 2D context. The layout asks a `Metrics` for every text advance and
 * elision, as the desktop asks QFontMetrics: check.mjs hands it the desktop's own recorded advances
 * (fixtures/report_figures.json), so the two layouts are compared on one set of metrics, call for
 * call within 0.5 px; the page hands it the browser's `measureText`, so the drawn figure's text
 * metrics are the browser's (WEB-91.2), not Inter's.
 *
 * Imported only by the report's lazy chunk: nothing here is on the boot path.
 */
import type { Session } from '../contracts'
import { HUE } from '../app/format'
import { msText, printedMs, pyFixed } from './ideal'
import { unitOf } from './mph'
import { lapLine, rainbowColors, RAINBOW_N, speedColour } from './mapLine'
import { fmtTime, sessionDate, timingMeta, type ReportInput } from './report'

export const CARD_W = 1080, CARD_H = 1350
const PAD = 72, RIGHT = CARD_W - PAD
const SEMI = 600, REG = 400
type W = typeof SEMI | typeof REG

/** theme.C's dark tokens and the semantic hues the cards read (theme.best_lap_colour, …). */
export const FIGURE_COLOURS = {
  canvas: '#15181E', surface: '#21252E', border: '#2D323C', text: '#DDE1E8', text_dim: '#9AA1AD',
  text_muted: '#6B7280', accent: '#F5A623',
  get best() { return HUE.ramp[2]! }, get behind() { return HUE.ramp[0]! }, get ahead() { return HUE.ramp[2]! },
}

export interface Metrics {
  adv(text: string, px: number, weight: W): number
  elide(text: string, px: number, weight: W, width: number): string
  /** QFontMetrics.ascent() and .height() */
  ascent(px: number, weight: W): number
  height(px: number, weight: W): number
}
/** [colour, alpha, width, dashed, round cap] */
export type Pen = [string, number, number, 0 | 1, 0 | 1] | null
/** [colour, alpha, 'solid' | 'hatch'] */
export type Brush = [string, number, 'solid' | 'hatch' | 'gradient'] | null
export type Op =
  | { op: 'text'; text: string; x: number; y: number; right: number | null; font: string; color: string }
  | { op: 'line'; g: number[]; pen: Pen }
  | { op: 'rect' | 'rrect' | 'ellipse'; g: number[]; pen: Pen; brush: Brush }
  | { op: 'image'; g: number[] }
  | { op: 'polygon'; g: number[]; pen: Pen; brush: Brush }
  | { op: 'textbox'; g: number[]; text: string; font: string; color: string }

const C = FIGURE_COLOURS
const text = (ops: Op[], x: number, y: number, t: string, px: number, w: W, color: string, right: number | null = null) =>
  ops.push({ op: 'text', text: t, x, y, right, font: `${px}|${w}`, color })
const pen = (c: string, width: number, dash: 0 | 1 = 0, round: 0 | 1 = 0, a = 1): Pen => [c, a, width, dash, round]
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const MINUS = '−'
/** _signal.fmt_signed for a float */
const fmtSigned = (v: number, d: number, unit: string) => {
  const t = pyFixed(Math.abs(v), d)
  return `${Number(pyFixed(v, d)) !== 0 ? (v > 0 ? '+' : MINUS) + t : t} ${unit}`
}
/** _signal.fmt_signed_ms (a PrintedGap) */
const fmtSignedMs = (ms: number, d: number, unit: string) => {
  const t = msText(ms, d)
  return `${ms && t.replace(/^[0.]+|[0.]+$/g, '') !== '' ? (ms > 0 ? '+' : MINUS) + t : t} ${unit}`
}
/** Python's `{x:g}` for the strip's gridline steps (no exponent forms at these magnitudes). */
const pyG = (x: number) => String(Number(x.toPrecision(6)))

/** share_card._fit_line: the first step that holds the whole line, else elided at the smallest. */
function fit(m: Metrics, t: string, avail: number, steps: readonly number[], w: W = REG): [string, number] {
  if (avail <= 0) avail = 1
  for (const px of steps) if (m.adv(t, px, w) <= avail) return [t, px]
  const px = steps[steps.length - 1]!
  return [m.elide(t, px, w, Math.trunc(avail)), px]
}

// ------------------------------------------------------------------------------ the lap card
export interface TopOpp {
  corner_label: string; time_lost_s: number; reason: string; tied_low_s: number | null; cids: number[]; sized: boolean
}
export interface CardData {
  track: string; date: string; best_time: string; best_lap_id: number | null
  delta_to_ideal_s: number | null; ideal_laps: number | null; top_opp: TopOpp | null
  blocked: boolean; stamp: string; pb: string; provenance: string; no_opp: string; best_warn: string; synthetic: boolean
}

const NO_OPP_FEW_LAPS = 'Drive a few more clean laps for coaching tips.'
const FEW_LAPS_TITLE = 'Not enough clean laps yet.'
const TIE_HEADING = 'TOP OPPORTUNITIES · too close to rank'
const WARN_REASON = { dropout: 'GPS dropout', 'off-line': 'left the line the other laps drive', 'missing-chapter': 'timed across a missing chapter' } as const

/** TimingQuality.degraded (the web always has GPS). */
export function timingDegraded(i: Pick<ReportInput, 'timing'>): boolean {
  const q = i.timing
  if (!q) return false
  const [f, n] = q.lapDropouts
  return q.media || q.droppedFraction >= 0.08 || (n > 0 && f > 0.5 * n)
}

/** share_card.card_data off the web Session; `pb` is the mark store/pbMark.ts decided (WEB-113.17). */
export function cardData(s: Session, i: ReportInput, pb = ''): CardData {
  const n = s.summary.fastestN, best = n === null ? undefined : s.laps.find((l) => l.n === n)
  const bestId = best ? best.n - 1 : null
  const verified = !s.track.provisional, degraded = timingDegraded(i)
  const c = s.coaching, k = c?.card
  const top: TopOpp | null = k ? { corner_label: k[0], time_lost_s: k[1], tied_low_s: k[2], cids: k[3], reason: k[4], sized: k[5] === 1 } : null
  let noOpp = ''
  if (!top && c) noOpp = c.page ? c.headline : c.empty?.title === FEW_LAPS_TITLE ? NO_OPP_FEW_LAPS : c.empty?.title ?? ''
  const ideal = bestId !== null ? s.ideal : undefined
  return {
    track: s.track.name || 'Unknown track', date: sessionDate(s.stats?.report?.wall ?? null),
    best_time: best ? fmtTime(best.timeS) : '—', best_lap_id: bestId,
    delta_to_ideal_s: ideal ? Math.max(ideal.gapMs, 0) / 1000 : null, ideal_laps: ideal ? ideal.laps : null,
    top_opp: top, no_opp: noOpp, blocked: !verified || bestId === null, stamp: degraded ? 'estimated timing' : '',
    pb, provenance: verified && !degraded ? timingMeta(i) : '',
    best_warn: best?.excludedBy ? `⚠ ${WARN_REASON[best.excludedBy]} — not counted in your bests` : '', synthetic: i.demo,
  }
}

const MAP_PLATE_W = 936, MAP_PLATE_H_MAX = 512, MAP_PLATE_H_MIN = 300, MAP_PLATE_INNER = 24, MAP_TOP = 512
/** share_card.map_room: (plate top, the plate's most height) — an absent row's room goes to the map. */
export function mapRoom(d: CardData): [number, number] {
  const top = d.delta_to_ideal_s !== null ? MAP_TOP : MAP_TOP - 74
  return [top, MAP_PLATE_H_MAX + (MAP_TOP - top) + (d.top_opp !== null ? 0 : 110)]
}
/** share_card.map_plate_height */
function mapPlateHeight(w: number, h: number, hMax: number): number {
  if (w <= 0 || h <= 0) return hMax
  const scaled = Math.min(h * ((MAP_PLATE_W - MAP_PLATE_INNER) / w), hMax - MAP_PLATE_INNER)
  return Math.trunc(Math.min(hMax, Math.max(MAP_PLATE_H_MIN, scaled + MAP_PLATE_INNER)))
}
/** QSize::scaled(…, Qt::KeepAspectRatio) — integer, truncating. */
function keepAspect(w: number, h: number, tw: number, th: number): [number, number] {
  const rw = Math.trunc((th * w) / h)
  return rw <= tw ? [rw, th] : [tw, Math.trunc((tw * h) / w)]
}
const cardFooter = (prov: string, synthetic: boolean) => !prov ? 'race telemetry'
  : prov.replace('GPS9 true clock', synthetic ? 'synthetic demo · timed on its generated GPS track' : "timed on the camera's GPS clock")
function heroDeltaLine(s: number): string {
  const ms = Math.round(s * 1000)
  return ms > 0 && Math.abs(ms) >= 5 ? `+${msText(ms, 2)} s vs your ideal lap` : 'level with your ideal lap'
}
const idealSublabel = (laps: number | null) => laps === null ? 'your best corners and straights — not a single drivable lap'
  : `your best corners and straights over ${laps} laps — not a single drivable lap`
const oppLoss = (o: TopOpp) => {
  const hi = `+${pyFixed(o.time_lost_s, 2)}`
  if (o.tied_low_s === null) return `${hi} s`
  const lo = `+${pyFixed(o.tied_low_s, 2)}`
  return lo === hi ? `${hi} s each` : `${hi} to ${lo} s`
}
const oppBaseline = (o: TopOpp) => o.sized ? (o.tied_low_s !== null ? 'typical pass vs your best passes' : 'typical pass vs your second-quickest pass')
  : "typical pass vs your best lap's"

function footer(ops: Op[], m: Metrics, line: string, gap: number) {
  text(ops, PAD, CARD_H - 56, 'pacer', 40, SEMI, C.accent)
  const [foot, px] = fit(m, line, RIGHT - PAD - m.adv('pacer', 40, SEMI) - gap, [28, 24, 22])
  text(ops, 0, CARD_H - 56, foot, px, REG, C.text_muted, RIGHT)
}
function header(ops: Op[], m: Metrics, d: { stamp: string; track: string }) {
  let stampW = 0
  if (d.stamp) {
    const t = `${d.stamp} (est)`
    stampW = m.adv(t, 26, SEMI)
    text(ops, 0, 128, t, 26, SEMI, C.accent, RIGHT)
  }
  const [title, px] = fit(m, d.track, (d.stamp ? RIGHT - (stampW + 24) : RIGHT) - PAD, [58, 50, 44], SEMI)
  text(ops, PAD, 128, title, px, SEMI, C.text)
}

/** share_card._paint's draw calls. `map` is the thumbnail's native size (None: no map drawn). */
export function cardOps(d: CardData, map: [number, number] | null, m: Metrics): Op[] {
  const ops: Op[] = []
  header(ops, m, d)
  if (d.date) text(ops, PAD, 176, d.date, 30, REG, C.text_dim)
  text(ops, PAD, 240, 'BEST LAP', 28, SEMI, C.text_muted)
  if (d.best_warn) {
    const x = PAD + m.adv('BEST LAP', 28, SEMI) + 20
    const [w, px] = fit(m, d.best_warn, RIGHT - x, [28, 24, 21], SEMI)
    text(ops, x, 240, w, px, SEMI, C.accent)
  }
  if (d.pb) text(ops, 0, 240, d.pb, 28, SEMI, C.ahead, RIGHT)
  text(ops, PAD, 360, d.best_time, 132, SEMI, C.text)
  if (d.best_lap_id !== null) {
    const x = PAD + m.adv(d.best_time, 132, SEMI) + 24
    const [tag, px] = fit(m, `★ lap ${d.best_lap_id + 1}`, RIGHT - x, [38, 28], SEMI)
    text(ops, x, 360, tag, px, SEMI, C.best)
  }
  if (d.delta_to_ideal_s !== null) {
    text(ops, PAD, 424, heroDeltaLine(d.delta_to_ideal_s), 38, SEMI, C.text)
    text(ops, PAD, 460, idealSublabel(d.ideal_laps), 24, REG, C.text_muted)
  }
  let [mapTop, mapH] = mapRoom(d)
  const plateMax = mapH
  let scaled: [number, number] | null = null
  if (map) {
    mapH = mapPlateHeight(map[0], map[1], plateMax)
    scaled = keepAspect(map[0], map[1], MAP_PLATE_W - MAP_PLATE_INNER, mapH - MAP_PLATE_INNER)
  }
  mapTop += Math.floor(Math.min(plateMax - mapH, plateMax - MAP_PLATE_H_MAX) / 2)
  ops.push({ op: 'rrect', g: [PAD, mapTop, MAP_PLATE_W, mapH, 20], pen: pen(C.border, 1), brush: [C.surface, 1, 'solid'] })
  if (scaled) ops.push({ op: 'image', g: [Math.trunc(PAD + (MAP_PLATE_W - scaled[0]) / 2), Math.trunc(mapTop + (mapH - scaled[1]) / 2), scaled[0], scaled[1]] })
  const oppTop = mapTop + mapH + 56
  const o = d.top_opp
  if (o) {
    const heading = o.tied_low_s === null ? 'BIGGEST OPPORTUNITY' : TIE_HEADING
    text(ops, PAD, oppTop, heading, 28, SEMI, C.text_muted)
    const [base, bpx] = fit(m, oppBaseline(o), RIGHT - PAD - m.adv(heading, 28, SEMI) - 24, [28, 24, 22, 20])
    text(ops, 0, oppTop, base, bpx, REG, C.text_muted, RIGHT)
    const loss = oppLoss(o)
    const [names, npx] = fit(m, o.corner_label, RIGHT - PAD - m.adv(loss, 46, SEMI) - 24, [46, 40, 34], SEMI)
    text(ops, PAD, oppTop + 60, names, npx, SEMI, C.text)
    text(ops, 0, oppTop + 60, loss, 46, SEMI, C.behind, RIGHT)
    if (o.reason) {
      const [r, rpx] = fit(m, o.reason, RIGHT - PAD, [30, 27, 24])
      text(ops, PAD, oppTop + 110, r, rpx, REG, C.text_dim)
    }
  } else if (d.no_opp) {
    const [line, px] = fit(m, d.no_opp, RIGHT - PAD, [28, 24, 22])
    text(ops, PAD, oppTop, line, px, REG, C.text_muted)
  }
  footer(ops, m, cardFooter(d.provenance, d.synthetic), 24)
  return ops
}

// ------------------------------------------------------------------------------ the lap strip
type Kind = 'lap' | 'dropout' | 'off_line' | 'chapter_gap' | 'excluded'
type Tone = 'best' | 'level' | 'behind' | 'quicker' | ''
export interface StripBar { lap_id: number; label: string; kind: Kind; gap_s: number | null; tone: Tone; height: number; clipped: boolean }
export interface StripData {
  track: string; date: string; best_time: string; best_lap_id: number | null; bars: StripBar[]
  scale_s: number | null; median_gap_s: number | null; clean_laps: number; excluded_note: string; too_brief: string
  stamp: string; provenance: string; blocked: boolean; best_warning: string; synthetic: boolean
  /** Not the desktop's: whether `median_gap_s` is one lap's printed gap (an odd count, a
   *  PrintedGap that prints by ms_text) or the mean of the middle two (a float). */
  median_ms?: boolean
}
const KIND_OF = { dropout: 'dropout', 'off-line': 'off_line', 'missing-chapter': 'chapter_gap' } as const
const PB_PRECISION_S = 0.07
const within = (g: number) => Math.abs(g) < PB_PRECISION_S

/** lap_table.delta_bar_scale over whole-ms gaps; the result in ms. */
function deltaBarScaleMs(gaps: number[]): number | null {
  const pos = gaps.filter((g) => g >= 0).sort((a, b) => a - b)
  if (!pos.length || pos[pos.length - 1]! <= 0) return null
  if (pos.length < 4) return pos[pos.length - 1]!
  // statistics.quantiles(n=4, method="inclusive")
  const m = pos.length - 1
  const q = (i: number) => { const j = Math.floor((i * m) / 4), dl = i * m - j * 4; return (pos[j]! * (4 - dl) + pos[j + 1]! * dl) / 4 }
  const q1 = q(1), q3 = q(3), fence = q3 + 1.5 * (q3 - q1)
  const inside = pos.filter((g) => g <= fence)
  return inside.length && inside[inside.length - 1]! > 0 ? inside[inside.length - 1]! : pos[pos.length - 1]!
}

/** share_lapstrip.lapstrip_data off the web Session (the card's header and verdict). */
export function stripData(s: Session, card: CardData): StripData {
  const valid = s.laps.filter((l) => l.valid)
  const times = new Map(valid.map((l) => [l.n - 1, l.timeS]))
  const kinds = new Map(valid.flatMap((l) => (l.excludedBy ? [[l.n - 1, KIND_OF[l.excludedBy]] as [number, Kind]] : [])))
  const excluded = (s.stats?.lapsTbl?.excl ?? []).map((r) => r[0] - 1)
  const bestId = card.best_lap_id !== null && times.has(card.best_lap_id) ? card.best_lap_id : null
  const gaps = new Map<number, number>()   // whole ms
  if (bestId !== null) { const b = printedMs(times.get(bestId)!); for (const [id, t] of times) gaps.set(id, printedMs(t) - b) }
  let clean = [...gaps].filter(([id]) => !kinds.has(id)).map(([, g]) => g)
  if (!clean.length) clean = [...gaps.values()]
  const fence = gaps.size ? deltaBarScaleMs(clean) : null
  const scale = fence ? Math.max(fence / 1000, 0.5) : null
  const bars: StripBar[] = []
  for (const id of [...new Set([...times.keys(), ...excluded])].sort((a, b) => a - b)) {
    const label = String(id + 1)
    if (!times.has(id)) { bars.push({ lap_id: id, label, kind: 'excluded', gap_s: null, tone: '', height: 0, clipped: false }); continue }
    const kind: Kind = kinds.get(id) ?? 'lap', ms = gaps.get(id)
    if (ms === undefined) { bars.push({ lap_id: id, label, kind, gap_s: null, tone: 'behind', height: 0, clipped: false }); continue }
    const gap = ms / 1000
    const clipped = Boolean(scale) && gap > scale! * (1 + 1e-9)
    const frac = scale ? Math.min(Math.max(gap, 0) / scale, 1) : 0
    const flagged = id !== bestId && kinds.has(id)
    const tone: Tone = id === bestId ? 'best' : gap < 0 && !within(gap) ? 'quicker' : flagged ? 'behind' : within(gap) ? 'level' : 'behind'
    bars.push({ lap_id: id, label, kind, gap_s: gap, tone, height: frac, clipped })
  }
  const cg = [...gaps].filter(([id]) => !kinds.has(id)).map(([, g]) => g).sort((a, b) => a - b)
  let median: number | null = null
  if (cg.length >= 5) median = cg.length % 2 ? cg[(cg.length - 1) / 2]! / 1000 : (cg[cg.length / 2 - 1]! / 1000 + cg[cg.length / 2]! / 1000) / 2
  const brief = Math.max(0, s.laps.length - 1 - (times.size + excluded.length))
  return {
    track: card.track, date: card.date, best_time: card.best_time, best_lap_id: bestId, bars, scale_s: scale,
    median_gap_s: median, median_ms: cg.length % 2 === 1, clean_laps: [...times.keys()].filter((id) => !kinds.has(id)).length,
    excluded_note: excluded.length ? s.stats?.report?.why || `${excluded.length} left out` : '',
    too_brief: brief ? `${brief} other start/finish crossing${brief === 1 ? '' : 's'} ${brief === 1 ? 'was' : 'were'} too brief to count as a lap.` : '',
    stamp: card.stamp, provenance: card.provenance, blocked: card.blocked, synthetic: card.synthetic, best_warning: card.best_warn,
  }
}
export const stripOffered = (d: StripData) => !d.blocked && d.clean_laps >= 2

const PLOT_TOP = 452, PLOT_BASE_MAX = 1060, PLOT_BASE_MIN = 992, SCALE_COL = 104, MAX_BAR_W = 64
const FOOTER_Y = CARD_H - 56, LEGEND_LIMIT = FOOTER_Y - 56, LEGEND_ROW = 34, LEGEND_GAP = 86
const SW = 18, SW_GAP = 10, ENTRY_GAP = 28
const PRIORITY: Record<string, number> = { behind: 0, level: 1, best: 2, dropout: 3, off_line: 3, chapter_gap: 3, quicker: 4, clipped: 5, excluded: 6 }
const isHatched = (k: Kind) => k === 'dropout' || k === 'off_line' || k === 'chapter_gap'
const gapText = (b: StripBar) => fmtSignedMs(Math.round((b.gap_s ?? 0) * 1000), 2, 's')

function medianFigure(d: StripData): string {
  const g = d.median_gap_s!
  if (within(g)) return '≈ best'
  return d.median_ms ? fmtSignedMs(Math.round(g * 1000), 2, 's') : fmtSigned(g, 2, 's')
}

/** share_lapstrip.legend_entries */
function legendEntries(d: StripData, short: boolean): [string, string][] {
  const timed = d.bars.filter((b) => b.kind !== 'excluded')
  const out: [string, string][] = [['best', 'best lap']]
  if (timed.some((b) => b.tone === 'level')) out.push(['level', `level with the best (under ${PB_PRECISION_S.toFixed(2)} s)`])
  if (timed.some((b) => b.tone === 'behind' && b.kind === 'lap')) out.push(['behind', 'height = time off the best'])
  if (timed.some((b) => b.kind === 'dropout' && b.tone !== 'quicker')) out.push(['dropout', 'GPS dropout: time less reliable'])
  if (timed.some((b) => b.kind === 'off_line' && b.tone !== 'quicker')) out.push(['off_line', 'left the line the other laps drive: not counted'])
  if (timed.some((b) => b.kind === 'chapter_gap' && b.tone !== 'quicker')) out.push(['chapter_gap', 'timed across a missing chapter: not counted'])
  const quick = timed.filter((b) => b.tone === 'quicker')
  for (const [kind, why] of [['dropout', 'GPS dropout'], ['off_line', 'left the line'], ['chapter_gap', 'across a missing chapter']] as const) {
    const laps = quick.filter((b) => b.kind === kind)
    if (laps.length) {
      const who = laps.length <= 3 ? laps.map((b) => `lap ${b.label} ${gapText(b)}`).join(', ') : plural(laps.length, 'lap')
      out.push(['quicker', `${who}: quicker, ${why} (not counted)`])
    }
  }
  const clipped = timed.filter((b) => b.clipped)
  if (clipped.length && d.scale_s) {
    const who = clipped.length <= 3 ? clipped.map((b) => `lap ${b.label} ${gapText(b)}`).join(', ') : plural(clipped.length, 'lap')
    out.push(['clipped', `${who} clipped at the +${pyFixed(d.scale_s, 2)} s line`])
  }
  const nEx = d.bars.filter((b) => b.kind === 'excluded').length
  if (nEx) out.push(['excluded', short ? `${plural(nEx, 'lap')} left out` : `left out: ${d.excluded_note}`])
  return out
}

interface LegendItem { style: string; text: string; px: number; x: number; y: number; w: number }
/** share_lapstrip.legend_plan */
function legendPlan(d: StripData, m: Metrics): { base: number; items: LegendItem[] } {
  const width = RIGHT - PAD, textAvail = width - SW - SW_GAP
  const fitPx = (t: string, avail: number): [string, number, number] => {
    for (const px of [24, 22]) if (m.adv(t, px, REG) <= avail) return [t, px, m.adv(t, px, REG)]
    const e = m.elide(t, 22, REG, Math.trunc(avail))
    return [e, 22, m.adv(e, 22, REG)]
  }
  type E = [string, string, number, number]
  const entries = (short: boolean): E[] => legendEntries(d, short).map(([st, words]) => {
    const [t, px, tw] = fitPx(words, textAvail)
    return [st, t, px, SW + SW_GAP + tw]
  })
  let full = entries(false)
  if (full.some(([st, t]) => st === 'excluded' && t.endsWith('…'))) full = entries(true)
  const brief = d.too_brief ? fitPx(d.too_brief, width) : null
  const maxRows = 1 + Math.floor((LEGEND_LIMIT - (PLOT_BASE_MIN + LEGEND_GAP)) / LEGEND_ROW)
  const flow = (items: E[]) => {
    const rows: [number, E][][] = [[]]
    let x = 0
    for (const it of items) {
      if (rows[rows.length - 1]!.length && x + it[3] > width) { rows.push([]); x = 0 }
      rows[rows.length - 1]!.push([x, it])
      x += it[3] + ENTRY_GAP
    }
    return rows[0]!.length ? rows : []
  }
  const kept = [...full]
  let keepBrief = brief !== null, rows: [number, E][][], nRows: number
  for (;;) {
    rows = flow(kept)
    nRows = rows.length + (keepBrief ? 1 : 0)
    if (nRows <= maxRows) break
    if (kept.length) {
      let bi = 0
      kept.forEach(([st], i) => { if ((PRIORITY[st] ?? 0) < (PRIORITY[kept[bi]![0]] ?? 0)) bi = i })
      kept.splice(bi, 1)
    } else keepBrief = false
  }
  const base = Math.min(PLOT_BASE_MAX, LEGEND_LIMIT - LEGEND_GAP - (nRows - 1) * LEGEND_ROW)
  let y = base + LEGEND_GAP
  const items: LegendItem[] = []
  for (const r of rows) {
    for (const [x, [style, t, px, w]] of r) items.push({ style, text: t, px, x: PAD + x, y, w })
    y += LEGEND_ROW
  }
  if (keepBrief && brief) items.push({ style: 'too_brief', text: brief[0], px: brief[1], x: PAD, y, w: brief[2] })
  return { base, items }
}

function hatched(ops: Op[], g: number[], colour: string, alpha: number) {
  ops.push({ op: 'rect', g, pen: null, brush: [colour, 0.35, 'solid'] })
  ops.push({ op: 'rect', g: [g[0]! + 0.75, g[1]! + 0.75, g[2]! - 1.5, g[3]! - 1.5], pen: pen(colour, 1.5, 0, 0, alpha), brush: [colour, alpha, 'hatch'] })
}
function excludedMark(ops: Op[], cx: number, cy: number, dia: number) {
  const r = Math.max(4, dia / 2), k = r * Math.sqrt(0.5)
  ops.push({ op: 'ellipse', g: [cx, cy, r + 2], pen: null, brush: [C.canvas, 1, 'solid'] })
  ops.push({ op: 'ellipse', g: [cx, cy, r], pen: pen(C.text_dim, 2), brush: null })
  ops.push({ op: 'line', g: [cx - k, cy + k, cx + k, cy - k], pen: pen(C.text_dim, 2) })
}

/** share_lapstrip._paint's draw calls. */
export function stripOps(d: StripData, m: Metrics): Op[] {
  const ops: Op[] = [], plan = legendPlan(d, m), base = plan.base
  header(ops, m, d)
  const timed = d.bars.filter((b) => b.kind !== 'excluded').length
  const sub = `every lap, in the order driven · ${timed} timed`
  const [subT, subPx] = fit(m, d.date ? `${d.date} · ${sub}` : sub, RIGHT - PAD, [30, 26, 24])
  text(ops, PAD, 176, subT, subPx, REG, C.text_dim)
  text(ops, PAD, 248, 'BEST LAP', 28, SEMI, C.text_muted)
  const medLabel = `MEDIAN OF ${plural(d.clean_laps, 'clean lap').toUpperCase()}`
  if (d.best_warning) {
    const x = PAD + m.adv('BEST LAP', 28, SEMI) + 20
    let right = RIGHT
    if (d.median_gap_s !== null) right -= m.adv(medLabel, 28, SEMI) + 24
    const [w, px] = fit(m, d.best_warning, right - x, [28, 24, 21], SEMI)
    text(ops, x, 248, w, px, SEMI, C.accent)
  }
  text(ops, PAD, 348, d.best_time, 96, SEMI, C.text)
  const timeW = m.adv(d.best_time, 96, SEMI)
  if (d.best_lap_id !== null) text(ops, PAD + timeW + 24, 348, `★ lap ${d.best_lap_id + 1}`, 34, SEMI, C.best)
  if (d.median_gap_s !== null) {
    const fig = medianFigure(d)
    text(ops, 0, 248, medLabel, 28, SEMI, C.text_muted, RIGHT)
    text(ops, 0, 300, fig, 40, SEMI, C.text, RIGHT)
    if (fig !== '≈ best') text(ops, 0, 340, 'off the best', 26, REG, C.text_dim, RIGHT)
  }

  const n = Math.max(1, d.bars.length), plotL = PAD, plotR = RIGHT - SCALE_COL, plotH = base - PLOT_TOP
  let slot = (plotR - plotL) / n, barW = Math.max(2, slot * 0.72)
  if (barW > MAX_BAR_W) { barW = MAX_BAR_W; slot = MAX_BAR_W / 0.6 }
  const x0 = plotL + ((plotR - plotL) - slot * n) / 2
  const centres = d.bars.map((_, i) => x0 + slot * (i + 0.5))
  const yOf = (h: number) => base - h * plotH
  const gapY = (g: number) => (d.scale_s ? yOf(g / d.scale_s) : base)
  const labels: [number, string, number, W, string][] = []
  const clippedAny = d.bars.some((b) => b.clipped)
  let medianY: number | null = null
  if (d.median_gap_s !== null && d.scale_s) {
    medianY = gapY(Math.min(Math.max(d.median_gap_s, 0), d.scale_s))
    labels.push([medianY, 'median', 24, SEMI, C.text])
  }
  labels.push([base, 'best', 24, SEMI, C.best])
  const gridYs: number[] = []
  if (d.scale_s) {
    ops.push({ op: 'line', g: [plotL, yOf(1), plotR, yOf(1)], pen: pen(clippedAny ? C.text_muted : C.border, 1.5, clippedAny ? 1 : 0) })
    labels.push([yOf(1), `+${pyFixed(d.scale_s, 2)} s`, 24, REG, clippedAny ? C.text_dim : C.text_muted])
    const step = niceStep(d.scale_s)
    for (let k = 1; k * step < d.scale_s * 0.9; k++) {
      gridYs.push(gapY(k * step))
      labels.push([gridYs[gridYs.length - 1]!, `+${pyG(k * step)} s`, 24, REG, C.text_muted])
    }
  }
  for (const y of gridYs) ops.push({ op: 'line', g: [plotL, y, plotR, y], pen: pen(C.border, 1) })
  const taken: number[] = []
  for (const [y, t, px, w, col] of labels) {
    if (taken.some((v) => Math.abs(y - v) < 28)) continue
    taken.push(y)
    text(ops, 0, Math.trunc(y) + 8, t, px, w, col, RIGHT)
  }
  const fill = (t: Tone): [string, number] => (t === 'best' ? [C.best, 1] : t === 'level' ? [C.best, 0.5] : [C.text_muted, 1])
  d.bars.forEach((b, i) => {
    const cx = centres[i]!
    if (b.kind === 'excluded') { const r = Math.max(7, Math.min(barW / 2 + 2, 12)); excludedMark(ops, cx, base - r - 3, 2 * r); return }
    const [col, a] = fill(b.tone)
    if (b.tone === 'best') return
    if (b.tone === 'quicker') { hatched(ops, [cx - barW / 2, base + 2, barW, 12], col, a); return }
    const top = Math.min(yOf(b.height), base - 4)
    const g = [cx - barW / 2, top, barW, base - top]
    if (isHatched(b.kind)) hatched(ops, g, col, a)
    else { const r = Math.min(4, barW / 4, (base - top) / 2); ops.push({ op: 'rrect', g: [...g, r], pen: null, brush: [col, a, 'solid'] }) }
    if (b.clipped) for (const dy of [14, 22]) ops.push({ op: 'line', g: [cx - barW / 2 - 1, top + dy + 4, cx + barW / 2 + 1, top + dy - 4], pen: pen(C.canvas, 3) })
  })
  ops.push({ op: 'line', g: [plotL, base + 0.5, plotR, base + 0.5], pen: pen(C.border, 1) })

  const bestI = d.bars.findIndex((b) => b.tone === 'best')
  let callout: [number, number, number, number] | null = null   // left, top, right, bottom
  if (bestI >= 0) {
    const bx = centres[bestI]!, tickW = Math.max(barW + 8, 14)
    ops.push({ op: 'line', g: [bx - tickW / 2, base - 1, bx + tickW / 2, base - 1], pen: pen(C.best, 4, 0, 1) })
    const sw = m.adv('★', 26, SEMI), starBase = base - 10
    text(ops, Math.trunc(bx - sw / 2), Math.trunc(starBase), '★', 26, SEMI, C.best)
    const call = `★ ${d.best_time}`, cw = m.adv(call, 28, SEMI)
    const cx = Math.min(Math.max(bx, plotL + cw / 2), plotR - cw / 2)
    const under = d.bars.filter((_, j) => Math.abs(centres[j]! - cx) <= cw / 2 + slot / 2).map((b) => b.height)
    let yText = Math.min(yOf(Math.max(...under)) - 18, starBase - 64)
    if (yText < PLOT_TOP + 36) yText = PLOT_TOP - 16
    if (medianY !== null && yText - 28 <= medianY + 6 && yText + 8 >= medianY - 6) yText = medianY - 14
    callout = [cx - cw / 2 - 8, yText - 30, cx + cw / 2 + 8, yText + 10]
    if (starBase - 28 - yText > 20) ops.push({ op: 'line', g: [bx, yText + 8, bx, starBase - 28], pen: pen(C.best, 1.5) })
    text(ops, Math.trunc(cx - cw / 2), Math.trunc(yText), call, 28, SEMI, C.best)
  }
  if (medianY !== null) {
    let spans: [number, number][] = [[plotL, plotR]]
    if (callout && callout[1] <= medianY && medianY <= callout[3]) spans = [[plotL, callout[0]], [callout[2], plotR]]
    for (const [a, b] of spans) if (b > a) ops.push({ op: 'line', g: [a, medianY, b, medianY], pen: pen(C.text, 1.5, 1) })
  }

  const placed: [number, number][] = []
  for (const i of axisLabelIds(d.bars, d.best_lap_id)) {
    const b = d.bars[i]!, w = m.adv(b.label, 24, REG)
    const left = Math.min(Math.max(centres[i]! - w / 2, plotL), plotR - w)
    if (placed.some(([lo, hi]) => left < hi + 10 && left + w + 10 > lo)) continue
    placed.push([left, left + w])
    const best = b.tone === 'best'
    text(ops, Math.trunc(left), Math.trunc(base) + 38, b.label, 24, best ? SEMI : REG, best ? C.best : C.text_dim)
  }
  text(ops, 0, Math.trunc(base) + 38, 'lap', 24, REG, C.text_muted, RIGHT)

  for (const it of plan.items) {
    if (it.style === 'too_brief') { text(ops, Math.trunc(it.x), Math.trunc(it.y), it.text, it.px, REG, C.text_muted); continue }
    const bx = it.x, by = it.y - SW + 2, ccx = bx + SW / 2, ccy = by + SW / 2
    if (it.style === 'excluded') excludedMark(ops, ccx, ccy, SW * 0.9)
    else if (it.style === 'quicker' || isHatched(it.style as Kind)) hatched(ops, [bx, by, SW, SW], C.text_muted, 1)
    else if (it.style === 'clipped') {
      ops.push({ op: 'rect', g: [bx, by, SW, SW], pen: null, brush: [C.text_muted, 1, 'solid'] })
      ops.push({ op: 'line', g: [bx - 1, ccy + 4, bx + SW + 1, ccy - 4], pen: pen(C.canvas, 3) })
    } else if (it.style === 'best') {
      ops.push({ op: 'line', g: [bx + 1, by + SW - 2, bx + SW - 1, by + SW - 2], pen: pen(C.best, 4, 0, 1) })
      text(ops, Math.trunc(bx + 1), Math.trunc(by + SW - 6), '★', 16, REG, C.best)
    } else {
      const [col, a] = fill(it.style as Tone)
      ops.push({ op: 'rrect', g: [bx, by, SW, SW, 3], pen: null, brush: [col, a, 'solid'] })
    }
    text(ops, Math.trunc(it.x + SW + SW_GAP), Math.trunc(it.y), it.text, it.px, REG, C.text_dim)
  }
  footer(ops, m, cardFooter(d.provenance, d.synthetic), 24)
  return ops
}

function niceStep(scale: number): number {
  for (const step of [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 60]) if (scale / step <= 4) return step
  return scale / 4
}
function axisLabelIds(bars: StripBar[], bestId: number | null): number[] {
  const n = bars.length
  if (n <= 20) return bars.map((_, i) => i)
  const keep = [...new Set([0, n - 1, ...bars.flatMap((b, i) => (b.lap_id === bestId ? [i] : []))])].sort((a, b) => a - b)
  return [...keep, ...bars.flatMap((b, i) => (Number(b.label) % 10 === 0 && !keep.includes(i) ? [i] : []))]
}


// ------------------------------------------------------------------------------ the card's map
// share_card.lap_map_png (:816) + _paint_corners (:879) on trace_paint's painters: the best lap's own
// trace on the speed ramp, its start/finish mark, the speed key, the opportunity corner(s) ringed
// and labelled and every other corner named small — at the size the plate shows it.
const THUMB_PAD = 52, LINE_PX = 7, MARK_SCALE = 2, RING_PX = 13, RING_RIM_PX = 8, RING_W_PX = 4
const FOCUS_PX = 30, FOCUS_GAP = 34, SMALL_PX = 22, SMALL_GAP = 16, KEY_PX = 22, KEY_RAMP = 120, KEY_RAMP_H = 6, KEY_INSET = 24
const OUTWARD = 8, CLOSE_GAP_M = 3
const SQ = 4, COLS = 6, ROWS = 2, ARROW_GAP = 5, ARROW_LEN = 10, ARROW_HALF = 6
type Rect = [number, number, number, number]   // x, y, w, h
const area = (r: Rect) => Math.max(r[2], 0) * Math.max(r[3], 0)
const meet = (a: Rect, b: Rect): Rect => {
  const l = Math.max(a[0], b[0]), t = Math.max(a[1], b[1]), r = Math.min(a[0] + a[2], b[0] + b[2]), bo = Math.min(a[1] + a[3], b[1] + b[3])
  return r > l && bo > t ? [l, t, r - l, bo - t] : [0, 0, 0, 0]
}
const median = (a: number[]) => { const b = [...a].sort((p, q) => p - q), n = b.length; return n % 2 ? b[(n - 1) / 2]! : (b[n / 2 - 1]! + b[n / 2]!) / 2 }

/** map_render.start_crossing: (x, y, ux, uy) or null. */
export function startCrossing(xs: ArrayLike<number>, ys: ArrayLike<number>, seg: readonly number[], last = false): [number, number, number, number] | null {
  const n = xs.length
  if (n < 2) return null
  const [x1, y1, x2, y2] = seg as [number, number, number, number], ex = x2 - x1, ey = y2 - y1
  // An auto-fitted line runs through one of the drive's own fixes: rounding alone may put that fix at the
  // end of one step AND the start of the next, one crossing counted twice. It is the next step's.
  const EPS = 1e-9
  const hits: [number, number, number, number][] = []   // i, sign, hx, hy
  for (let i = 0; i < n - 1; i++) {
    const px = xs[i]!, py = ys[i]!, dx = xs[i + 1]! - px, dy = ys[i + 1]! - py, den = dx * ey - dy * ex
    const t = ((x1 - px) * ey - (y1 - py) * ex) / den, u = ((x1 - px) * dy - (y1 - py) * dx) / den
    if (Number.isFinite(t) && Number.isFinite(u) && t >= -EPS && t < 1 - EPS && u >= 0 && u <= 1) hits.push([i, Math.sign(den), px + t * dx, py + t * dy])
  }
  if (!hits.length) return null
  const pos = hits.filter((h) => h[1] > 0).length, neg = hits.filter((h) => h[1] < 0).length
  const kept = hits.filter((h) => h[1] === (pos >= neg ? 1 : -1))
  const cx = median(kept.map((h) => h[2])), cy = median(kept.map((h) => h[3]))
  let i = kept[0]![0], bestD = Infinity
  // Two crossings (a lap's start and its end) are equidistant from their median, so numpy's argmin
  // picks between them on rounding noise; a tie within a nanometre goes to the first (`last`: to the
  // other one — check.mjs tries it where the desktop's noise went that way, WEB-92.4).
  for (const h of kept) { const d = Math.hypot(h[2] - cx, h[3] - cy); if (last ? d <= bestD + 1e-9 : d < bestD - 1e-9) { bestD = d; i = h[0] } }
  const a = Math.max(i - 2, 0), b = Math.min(i + 3, n - 1)
  let vx = xs[b]! - xs[a]!, vy = ys[b]! - ys[a]!, norm = Math.hypot(vx, vy)
  if (!Number.isFinite(norm) || norm <= 0) { vx = xs[i + 1]! - xs[i]!; vy = ys[i + 1]! - ys[i]!; norm = Math.hypot(vx, vy) }
  return [cx, cy, vx / norm, vy / norm]
}

/** map_render.finish_mark_geometry, screen px about the crossing. */
export function finishGeometry(ux: number, uy: number) {
  const tx = ux, ty = -uy, nx = -ty, ny = tx
  const ha = (ROWS * SQ) / 2, hc = (COLS * SQ) / 2, base = ha + ARROW_GAP
  const pt = (al: number, ac: number): [number, number] => [al * tx + ac * nx, al * ty + ac * ny]
  const quad = (a0: number, a1: number, c0: number, c1: number) => [pt(a0, c0), pt(a1, c0), pt(a1, c1), pt(a0, c1)]
  const squares: [number, number][][] = []
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if ((r + c) % 2 === 0) { const a0 = -ha + r * SQ, c0 = -hc + c * SQ; squares.push(quad(a0, a0 + SQ, c0, c0 + SQ)) }
  return { backing: quad(-ha - 1, ha + 1, -hc - 1, hc + 1), squares, arrow: [pt(base, -ARROW_HALF), pt(base + ARROW_LEN, 0), pt(base, ARROW_HALF)],
    reach: Math.max(base + ARROW_LEN, hc + 1) }
}

/** trace_paint.label_rect with the drawn line priced in (the share card's call). The desktop takes the
 *  first side costing `<= 0`, else the cheapest; but its box term is a difference of two equal areas
 *  (±1e-12 by rounding) and the line's price comes in whole steps, so which of several equally cheap
 *  sides it takes can rest on that noise. Read here as the rule meant: the first side within 1e-6 of
 *  the least cost. `pass` skips that many of those equal sides: check.mjs only (WEB-94.1). */
function labelRect(cx: number, cy: number, ang: number, tw: number, th: number, placed: Rect[], box: Rect, gap: number,
  lx: number[], ly: number[], half: number, pass = 0): Rect {
  const sides: [Rect, number][] = []
  for (let k = 0; k < 8; k++) {
    const a = ang + Math.floor((k + 1) / 2) * (Math.PI / 4) * (k % 2 ? 1 : -1)
    const lcx = cx + Math.cos(a) * (gap + tw / 2 - 6), lcy = cy + Math.sin(a) * (gap + th / 2 - 4)
    const r: Rect = [lcx - tw / 2, lcy - th / 2, tw, th]
    let cost = placed.reduce((acc, p) => acc + area(meet(r, p)), 0) + area(r) - area(meet(r, box))
    let on = 0
    for (let j = 0; j < lx.length; j++) if (lx[j]! > r[0] - half && lx[j]! < r[0] + r[2] + half && ly[j]! > r[1] - half && ly[j]! < r[1] + r[3] + half) on++
    cost += 4 * half * half * on
    sides.push([r, cost])
  }
  const least = Math.min(...sides.map((c) => c[1])), equal = sides.filter((c) => c[1] <= least + 1e-6)
  return (equal[pass] ?? equal[0]!)[0]
}

/** The card's map thumbnail: its size and draw calls, or null where the desktop has no map. `tieLast`
 *  and `pass` (corner → equal sides skipped) are check.mjs's, for the desktop's rounding-noise picks. */
export function thumbOps(s: Session, d: CardData, m: Metrics, tieLast = false, pass?: ReadonlyMap<number, number>): { w: number; h: number; ops: Op[] } | null {
  const lap = d.best_lap_id === null ? undefined : s.laps.find((l) => l.n === d.best_lap_id! + 1)
  const line = lap ? lapLine(s, lap) : null
  if (!line) return null
  const xs = line.x, ys = line.y, n = xs.length
  const ok = Array.from(xs, (x, i) => Number.isFinite(x) && Number.isFinite(ys[i]!))
  if (ok.filter(Boolean).length < 2) return null
  const col = speedColour(line, ...unitOf(s))
  const seg = col?.kind === 'painted' ? Array.from(col.ids) : new Array<number>(n - 1).fill(RAINBOW_N >> 1)
  const lo = col?.kind === 'painted' ? col.loText : '', hi = col?.kind === 'painted' ? col.hiText : ''
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
  for (let i = 0; i < n; i++) if (ok[i]) { x0 = Math.min(x0, xs[i]!); x1 = Math.max(x1, xs[i]!); y0 = Math.min(y0, ys[i]!); y1 = Math.max(y1, ys[i]!) }
  const w = MAP_PLATE_W - MAP_PLATE_INNER, hMax = mapRoom(d)[1] - MAP_PLATE_INNER, hMin = MAP_PLATE_H_MIN - MAP_PLATE_INNER
  const scale = Math.min((w - 2 * THUMB_PAD) / ((x1 - x0) || 1), (hMax - 2 * THUMB_PAD) / ((y1 - y0) || 1))
  const h = Math.trunc(Math.min(hMax, Math.max(hMin, (y1 - y0) * scale + 2 * THUMB_PAD)))
  const cxF = w / 2, cyF = h / 2, xm = (x0 + x1) / 2, ym = (y0 + y1) / 2
  const P = (x: number, y: number): [number, number] => [cxF + scale * (x - xm), cyF - scale * (y - ym)]
  const px = Array.from(xs, (x) => cxF + scale * (x - xm)), py = Array.from(ys, (y) => cyF - scale * (y - ym))
  const ops: Op[] = [], colours = rainbowColors(RAINBOW_N)
  // trace_paint.paint_trace: one round-capped pen per segment, then the chord across the start line
  const closes = seg.length && ok[0] && ok[n - 1] && seg[seg.length - 1]! >= 0 && seg[0]! >= 0 && Math.hypot(xs[n - 1]! - xs[0]!, ys[n - 1]! - ys[0]!) <= CLOSE_GAP_M
  for (let i = 0; i < seg.length; i++) {
    if (seg[i]! < 0 || !(ok[i] && ok[i + 1])) continue
    ops.push({ op: 'line', g: [px[i]!, py[i]!, px[i + 1]!, py[i + 1]!], pen: pen(colours[seg[i]!]!, LINE_PX, 0, 1) })
  }
  if (closes) ops.push({ op: 'line', g: [px[n - 1]!, py[n - 1]!, px[0]!, py[0]!], pen: pen(colours[seg[seg.length - 1]!]!, LINE_PX, 0, 1) })
  const placed: Rect[] = []
  if (lo && hi) {
    const base = h - KEY_INSET, loW = m.adv(lo, KEY_PX, REG), asc = m.ascent(KEY_PX, REG), kx = KEY_INSET + loW + 12
    text(ops, KEY_INSET, base, lo, KEY_PX, REG, C.text_muted)
    ops.push({ op: 'rrect', g: [kx, base - asc / 2 - KEY_RAMP_H / 2, KEY_RAMP, KEY_RAMP_H, KEY_RAMP_H / 2], pen: null, brush: ['gradient', 1, 'gradient'] })
    text(ops, kx + KEY_RAMP + 12, base, hi, KEY_PX, REG, C.text_muted)
    placed.push([KEY_INSET, base - asc, loW + 12 + KEY_RAMP + 12 + m.adv(hi, KEY_PX, REG), m.height(KEY_PX, REG)])
  }
  // trace_paint.finish_at: the lap's own crossing (its approach in front), else the whole drive's
  let fx: ArrayLike<number> = xs, fy: ArrayLike<number> = ys
  if (n > 2 && Math.hypot(xs[n - 1]! - xs[0]!, ys[n - 1]! - ys[0]!) <= CLOSE_GAP_M) { fx = [xs[n - 2]!, ...xs]; fy = [ys[n - 2]!, ...ys] }
  const fin = startCrossing(fx, fy, s.track.line, tieLast) ?? startCrossing(s.x, s.y, s.track.line, tieLast)
  if (fin) {
    const [ax, ay] = P(fin[0], fin[1]), g = finishGeometry(fin[2], fin[3])
    const poly = (q: [number, number][]) => q.flatMap(([x, y]) => [ax + x * MARK_SCALE, ay + y * MARK_SCALE])
    ops.push({ op: 'polygon', g: poly(g.backing), pen: null, brush: [C.canvas, 1, 'solid'] })
    for (const q of g.squares) ops.push({ op: 'polygon', g: poly(q), pen: null, brush: [C.text, 1, 'solid'] })
    ops.push({ op: 'polygon', g: poly(g.arrow), pen: pen(C.canvas, MARK_SCALE), brush: [C.text, 1, 'solid'] })
    const r = g.reach * MARK_SCALE
    placed.push([ax - r, ay - r, 2 * r, 2 * r])
  }
  // _paint_corners: on the best lap only (this is it), the opportunity ringed, the rest named small
  const box: Rect = [0, 0, w, h], half = LINE_PX / 2 + 3
  const fxk = px.filter((_, i) => ok[i]), fyk = py.filter((_, i) => ok[i])
  const lx = [...fxk, ...fxk.slice(0, -1).map((v, i) => (v + fxk[i + 1]!) / 2)], ly = [...fyk, ...fyk.slice(0, -1).map((v, i) => (v + fyk[i + 1]!) / 2)]
  const mx = fxk.reduce((a, b) => a + b, 0) / fxk.length, my = fyk.reduce((a, b) => a + b, 0) / fyk.length
  const outward = (cx: number, cy: number) => {
    let i = 0, bd = Infinity
    for (let j = 0; j < n; j++) if (ok[j]) { const dd = Math.hypot(px[j]! - cx, py[j]! - cy); if (dd < bd) { bd = dd; i = j } }
    const a = Math.max(i - OUTWARD, 0), b = Math.min(i + OUTWARD, n - 1)
    const vx = cx - (px[a]! + px[b]!) / 2, vy = cy - (py[a]! + py[b]!) / 2
    if (!(Number.isFinite(vx) && Number.isFinite(vy)) || Math.hypot(vx, vy) < 2) return Math.atan2(cy - my, cx - mx)
    return Math.atan2(vy, vx)
  }
  const apex = new Map((s.corners?.list ?? []).map((c) => [c.n, c]))
  const rings = (d.top_opp?.cids ?? []).filter((c) => apex.has(c)).map((c) => [c, ...P(apex.get(c)!.x, apex.get(c)!.y)] as [number, number, number])
  for (const [, cx, cy] of rings) {
    ops.push({ op: 'ellipse', g: [cx, cy, RING_PX], pen: pen(C.surface, RING_RIM_PX), brush: [C.surface, 1, 'solid'] })
    ops.push({ op: 'ellipse', g: [cx, cy, RING_PX], pen: pen(C.accent, RING_W_PX), brush: null })
    placed.push([cx - RING_PX, cy - RING_PX, 2 * RING_PX, 2 * RING_PX])
  }
  for (const [cid, cx, cy] of rings) {
    const t = `C${cid}`, r = labelRect(cx, cy, outward(cx, cy), m.adv(t, FOCUS_PX, SEMI) + 24, m.height(FOCUS_PX, SEMI) + 8, placed, box, FOCUS_GAP, lx, ly, half, pass?.get(cid))
    placed.push(r)
    ops.push({ op: 'rrect', g: [...r, 10], pen: pen(C.accent, 2), brush: [C.canvas, 1, 'solid'] })
    ops.push({ op: 'textbox', g: r, text: t, font: `${FOCUS_PX}|${SEMI}`, color: C.text })
  }
  const ringed = new Set(rings.map((r) => r[0]))
  for (const cid of [...apex.keys()].sort((a, b) => a - b)) {
    if (ringed.has(cid)) continue
    const [cx, cy] = P(apex.get(cid)!.x, apex.get(cid)!.y), t = `C${cid}`
    const r = labelRect(cx, cy, outward(cx, cy), m.adv(t, SMALL_PX, SEMI) + 8, m.height(SMALL_PX, SEMI), placed, box, SMALL_GAP, lx, ly, half, pass?.get(cid))
    placed.push(r)
    ops.push({ op: 'textbox', g: r, text: t, font: `${SMALL_PX}|${SEMI}`, color: C.text_muted })
  }
  return { w, h, ops }
}

// ------------------------------------------------------------------------------ Canvas replay
const FONT_STACK = 'Inter, -apple-system, "Segoe UI", system-ui, sans-serif'
/** The browser's metrics, for the page's own figures. */
export function canvasMetrics(ctx: CanvasRenderingContext2D): Metrics {
  const adv = (t: string, px: number, w: W) => { ctx.font = `${w} ${px}px ${FONT_STACK}`; return Math.round(ctx.measureText(t).width) }
  const box = (px: number, w: W) => { ctx.font = `${w} ${px}px ${FONT_STACK}`; const mt = ctx.measureText('Hg'); return [mt.fontBoundingBoxAscent, mt.fontBoundingBoxDescent] }
  return {
    adv,
    ascent: (px, w) => Math.round(box(px, w)[0]!),
    height: (px, w) => Math.round(box(px, w)[0]! + box(px, w)[1]!),
    elide(t, px, w, width) {
      if (adv(t, px, w) <= width) return t
      let lo = 0, hi = t.length
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (adv(t.slice(0, mid) + '…', px, w) <= width) lo = mid; else hi = mid - 1 }
      return t.slice(0, lo) + '…'
    },
  }
}
const rgba = (c: string, a: number) => {
  const v = parseInt(c.slice(1), 16)
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`
}
let hatchCache: Map<string, CanvasPattern | null> | null = null
function hatchOf(ctx: CanvasRenderingContext2D, c: string, a: number): CanvasPattern | string {
  hatchCache ??= new Map()
  const key = `${c}|${a}`
  if (!hatchCache.has(key)) {
    // Qt's BDiagPattern: a one-pixel line every 8 px rising to the right
    const tile = new OffscreenCanvas(8, 8), t = tile.getContext('2d')!
    t.fillStyle = rgba(c, a)
    for (let i = 0; i < 8; i++) t.fillRect(i, 7 - i, 1, 1)
    hatchCache.set(key, ctx.createPattern(tile, 'repeat'))
  }
  return hatchCache.get(key) ?? rgba(c, a)
}

/** Replay `ops` on a CARD_W × CARD_H context; `image` draws the map thumbnail where the card has one. */
export function paintOps(ctx: CanvasRenderingContext2D, ops: Op[], image?: CanvasImageSource) {
  ctx.fillStyle = C.canvas
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.textBaseline = 'alphabetic'
  const stroke = (p: Pen) => {
    if (!p) return false
    ctx.strokeStyle = rgba(p[0], p[1]); ctx.lineWidth = p[2]; ctx.setLineDash(p[3] ? [p[2] * 4, p[2] * 2] : []); ctx.lineCap = p[4] ? 'round' : 'butt'
    return true
  }
  for (const o of ops) {
    if (o.op === 'text') {
      const [px, w] = o.font.split('|')
      ctx.font = `${w} ${px}px ${FONT_STACK}`
      ctx.fillStyle = o.color
      const x = o.right === null ? o.x : o.right - Math.round(ctx.measureText(o.text).width)
      ctx.fillText(o.text, x, o.y)
    } else if (o.op === 'line') {
      if (stroke(o.pen)) { ctx.beginPath(); ctx.moveTo(o.g[0]!, o.g[1]!); ctx.lineTo(o.g[2]!, o.g[3]!); ctx.stroke() }
    } else if (o.op === 'textbox') {
      const [px, w] = o.font.split('|')
      ctx.font = `${w} ${px}px ${FONT_STACK}`
      ctx.fillStyle = o.color
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(o.text, o.g[0]! + o.g[2]! / 2, o.g[1]! + o.g[3]! / 2)
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'
    } else if (o.op === 'polygon') {
      ctx.beginPath()
      for (let k = 0; k < o.g.length; k += 2) ctx.lineTo(o.g[k]!, o.g[k + 1]!)
      ctx.closePath()
      if (o.brush) { ctx.fillStyle = rgba(o.brush[0], o.brush[1]); ctx.fill() }
      if (stroke(o.pen)) ctx.stroke()
    } else if (o.op === 'image') {
      if (image) ctx.drawImage(image, o.g[0]!, o.g[1]!, o.g[2]!, o.g[3]!)
    } else {
      const [x, y, w, h, r] = o.g as [number, number, number, number, number]
      ctx.beginPath()
      if (o.op === 'ellipse') ctx.arc(x, y, w, 0, 2 * Math.PI)
      else if (o.op === 'rrect') ctx.roundRect(x, y, w, h, r)
      else ctx.rect(x, y, w, h)
      if (o.brush?.[2] === 'gradient') {
        const gr = ctx.createLinearGradient(x, 0, x + w, 0), cols = rainbowColors(RAINBOW_N)
        cols.forEach((c, k) => gr.addColorStop(k / (cols.length - 1), c))
        ctx.fillStyle = gr; ctx.fill()
      } else if (o.brush) { ctx.fillStyle = o.brush[2] === 'hatch' ? hatchOf(ctx, o.brush[0], o.brush[1]) : rgba(o.brush[0], o.brush[1]); ctx.fill() }
      if (stroke(o.pen)) ctx.stroke()
    }
  }
  ctx.setLineDash([])
}
