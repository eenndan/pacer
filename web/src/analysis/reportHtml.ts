// WEB-91: the desktop's "Session report (HTML)…" (export_controller.export_report →
// export_data.write_report_html), its TEXT sections built here string-equal for the same session:
// the page's head and CSS (report_css over the app's dark tokens), the meta header, the Stats groups
// (the copied summary's builders, ./report.ts) with MOMENTS after PACE, and SLOW LAPS with its trust
// caveat (story.note_trust_states). Each block is proven against the desktop's own page
// (dump_report_html.py → fixtures/report_html.json → check.mjs's last block).
//
// Every text section is here and proven, on the branches a session rarely reaches too (WEB-95: ⊘
// rows, sector splits, the abstain sentences, the braking lines). The figures and the page's
// assembly are ./reportDoc.ts's (WEB-93). DOM-free.

import type { Coaching, CornerTip, Session } from '../contracts'
import type { MomentsView } from './statsMoments'
import type { SlowLaps } from './slowLaps'
import { breakInSeriesParts, desyncedChapters, unreadParts } from './unread'
import { pyFixed } from './ideal'
import { HUE } from '../app/format'
import { unitOf } from './mph'
import { APP_NAME, DASH, ODOMETER_NOTE, fmtTime, recordingLabel, sessionDate, summaryGroups, timingMeta, type ReportInput, type Row } from './report'

/** html.escape(s, quote=True) */
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#x27;')

/** export_controller.report_tokens(): the app's dark theme in the chosen palette, export_data.REPORT_TOKENS' order. */
export const reportTokens = (): [string, string][] => [['canvas', '#15181E'], ['surface', '#21252E'], ['border', '#2D323C'],
  ['text', '#DDE1E8'], ['text_dim', '#9AA1AD'], ['accent', '#F5A623'], ['ahead', HUE.ramp[2]!], ['behind', HUE.ramp[0]!]]
/** export_data.PAPER_TOKENS: the print variant. */
const PAPER_TOKENS: [string, string][] = [['canvas', '#FFFFFF'], ['surface', '#FFFFFF'], ['border', '#C8CCD2'],
  ['text', '#1A1A1A'], ['text_dim', '#4A505A'], ['accent', '#8A5A00'], ['ahead', '#0A7D33'], ['behind', '#B3261E']]
const tokenBlock = (t: [string, string][]) => t.map(([k, v]) => `--${k.replaceAll('_', '-')}: ${v};`).join(' ')

/** export_data._REPORT_CSS, verbatim. */
const REPORT_CSS = `
body { margin: 0; background: var(--canvas); color: var(--text); font-size: 14px;
       line-height: 1.45; font-family: -apple-system, Inter, "Helvetica Neue", Arial, sans-serif; }
main { max-width: 70em; margin: 0 auto; padding: 24px 16px 48px; }
header { border-bottom: 2px solid var(--accent); padding-bottom: 12px; margin-bottom: 16px; }
h1 { font-size: 1.5em; font-weight: 600; margin: 0 0 8px; }
/* Upper case by style, not by text: "Laps (14)" stays the string a reader searches for. */
h2 { font-size: 0.8em; font-weight: 600; letter-spacing: 0.08em; color: var(--text-dim);
     margin: 0 0 8px; text-transform: uppercase; }
section { background: var(--surface); border: 1px solid var(--border); border-radius: 8px;
          padding: 12px 16px; margin: 0 0 16px; overflow-x: auto; }
/* A table wider than its card scrolls sideways; these scroll shadows show that it does, with no
   script: the two \`local\` covers move with the content and hide the \`scroll\` shadows at an end. */
section.wide { background:
    linear-gradient(to right, var(--surface) 40%, transparent) left / 32px 100% no-repeat local,
    linear-gradient(to left, var(--surface) 40%, transparent) right / 32px 100% no-repeat local,
    linear-gradient(to right, var(--text-dim), transparent) left / 12px 100% no-repeat scroll,
    linear-gradient(to left, var(--text-dim), transparent) right / 12px 100% no-repeat scroll,
    var(--surface); }
table { border-collapse: collapse; margin: 4px 0; }
th, td { border-bottom: 1px solid var(--border); padding: 4px 10px; text-align: right;
         font-variant-numeric: tabular-nums; }
th { color: var(--text-dim); font-weight: 600; }
tr.best td { color: var(--ahead); font-weight: 600; }
/* The laps table is the page's widest: human headers that wrap only BETWEEN words (a corner's
   unit under its "C1", the group heading centred over its pair), and cells a notch tighter. */
table.laps { font-size: 0.85em; }
table.laps th, table.laps td { padding: 3px 4px; }
table.laps th { vertical-align: bottom; word-break: normal; overflow-wrap: normal;
                hyphens: manual; }
table.laps th.grp { text-align: center; }
/* A flag is one word: "gps-dropout" wrapped at its hyphen when the table was squeezed. */
table.laps td.flag { white-space: nowrap; }
table.meta th, table.meta td, table.kv th, table.moments th, table.moments td { text-align: left; }
td.mark { color: var(--behind); font-weight: 600; }
p.note { margin: 6px 0 0; max-width: 46em; color: var(--text-dim); font-size: 0.9em; }
ul.notes { margin: 4px 0; padding-left: 1.2em; }
ul.notes li { margin: 4px 0; }
/* height:auto keeps the aspect ratio when the max-width clamp (or a stated width, see
   write_report_html) shrinks a figure below its natural pixel size. */
img { max-width: 100%; height: auto; border: 1px solid var(--border); border-radius: 4px;
      margin: 4px 0; }
/* The opening: the lap card beside COACHING, so the answer is on the first screen; one column on
   a narrow one, the card at most its layout width there. */
.front { display: grid; gap: 16px; align-items: start; margin: 0 0 16px; }
.front > section { margin: 0; }
.front.with-card { grid-template-columns: minmax(200px, 30%) minmax(0, 1fr); }
figure.hero { margin: 0; }
figure.hero img.card { display: block; width: 100%; margin: 0; }
@media (max-width: 640px) {
  .front.with-card { grid-template-columns: minmax(0, 1fr); }
  figure.hero { max-width: 360px; }
}
/* The Stats groups are narrow (a ~270 px table and a note): two columns where the page is wide
   enough, flowing down the first then the second so the reading order stays the Stats page's, a
   card never split across the two. One column below 1100 px. Paper keeps a group whole in its
   own print rule below. */
@media screen and (min-width: 1100px) {
  .groups { column-count: 2; column-gap: 16px; }
  .groups > section { break-inside: avoid; }
}
p.lead { font-size: 1.15em; font-weight: 600; margin: 0 0 6px; }
p.body { margin: 0 0 6px; max-width: 46em; }
ul.actions { margin: 4px 0 8px; padding-left: 1.2em; }
ul.actions li { margin: 2px 0; }
/* The page's columns: numbers right, the corner and its reason left; a muted row is not ranked. */
table.coaching { width: 100%; }
table.coaching th:first-child, table.coaching td:first-child, table.coaching td.why,
table.coaching th:last-child { text-align: left; }
table.coaching th, table.coaching td { white-space: nowrap; vertical-align: top; }
table.coaching td.why { width: 100%; white-space: normal; }
td.lost { color: var(--behind); }
tr.muted td, td.dim { color: var(--text-dim); }
tbody.more tr:first-child td { border-top: 2px solid var(--border); }
@media print {
  body { font-size: 10pt; }
  main { max-width: none; padding: 0; }
  /* Paper cannot scroll: every column must be on the page, so nothing clips, and a tall section
     may break across pages (only small blocks are kept whole, or page 1 ends half blank). */
  section, section.wide { overflow: visible; border-radius: 0; break-inside: auto;
                          background: var(--surface); }
  h2 { break-after: avoid; }
  tr, li, p.note, img, table.kv, table.meta, table.moments { break-inside: avoid; }
  /* A figure with its caption, and a Stats group, are each well under a page: kept whole, so no
     card prints its heading at a page's foot and its body on the next. */
  section.figure, .groups > section { break-inside: avoid; }
  /* The laps table carries 5 + 2 per corner + split + 2 disclosure columns: small type and tight
     cells fit it to the paper's width rather than cut it at C3. The headers wrap between words
     only (the screen rule); breaking anywhere cut "C1_apex_kmh" mid-word when they were CSV
     names. */
  table.laps { width: 100%; font-size: 6.5pt; }
  table.laps th, table.laps td { padding: 1px 2px; }
  /* The lap strip and the lap card are dark cards on white paper: a hairline says each is one. */
  img.card { border: 1px solid var(--text); border-radius: 0; }
  /* The opening stays side by side on paper, the card a third of the width, kept whole. */
  .front.with-card { grid-template-columns: 58mm minmax(0, 1fr); }
  figure.hero { max-width: none; break-inside: avoid; }
}
`
/** export_data.report_css(report_tokens()) */
export const reportCss = () =>
  `:root { ${tokenBlock(reportTokens())} }\n@media print { :root { ${tokenBlock(PAPER_TOKENS)} } }\n${REPORT_CSS}`

/** stats.SIGMA_TOOLTIP: PACE prints the σ tile's hover when σ holds a number (a page has no hover). */
const SIGMA_TOOLTIP = 'σ counts every clean lap, a spin included, so one bad lap can carry it; the middle half ' +
  'spans the central 50 % of your clean laps, slowest of them minus fastest (their interquartile range). Neither ' +
  'removes a lap. The middle half is shown from 5 clean laps; under 0.07 s it is inside the timing precision of a ' +
  'gap between two laps and reads < 0.07 s.'

/** What the page reads beyond the copied summary's input. */
export interface ReportHtmlInput {
  summary: ReportInput
  /** The speeds' unit, as `Session.mph` says: the entry and apex figures below are in it already. */
  unit: string
  /** Session.best_lap_id (1-based) and its time; null with none. */
  best: { n: number; t: number } | null
  moments: MomentsView | null
  slow: SlowLaps | null
  /** Stats ▸ CORNERS: the page's rows (cells, ◆), their hover figures (cellTip.crn) and its note. */
  corners: { cells: string[]; marked: boolean; tip: CornerTip }[]
  cornersNote: string
  /** The Coaching page's answer (Session.coaching), null with no corner model. */
  coaching: Coaching | null
  /** The Laps table (export_data.laps_table, display=True): per lap of Session.laps its row
   *  figures, the corners in order, the sector splits as the Laps tab prints them, the worker's
   *  interpolated corners and ⊘ laps, and whether the recording has a break in series. */
  laps: { n: number; t: number; dist: number; entry: number; kind?: 'dropout' | 'off-line' | 'missing-chapter'
    corners: ({ t: number; v: number } | null)[]; splits: string[] | null }[]
  cids: number[]
  splitCols: number
  interp: [number, string][]
  excl: [number, number, number, string][]
  breakNote: string | null
  /** data_quality.lap_warnings: the ⚠ laps (1-based), any kind. */
  warned: number[]
}

/** The page's input off a Session that has its late message; null where the desktop greys the
 *  action out (no valid lap) or the stats have not arrived. */
export function reportHtmlInput(s: Session, summary: ReportInput | null): ReportHtmlInput | null {
  if (!summary) return null
  const n = s.summary.fastestN, lap = n === null ? undefined : s.laps.find((l) => l.n === n)
  const [unit, k106] = unitOf(s), v = (ms: number) => ms * 3.6 * k106
  return {
    summary, unit, best: lap ? { n: lap.n, t: lap.timeS } : null, moments: s.stats?.moments ?? null,
    slow: s.stats?.slow ?? null,
    corners: (s.stats?.corners ?? []).flatMap((r, k) => { const tip = s.stats?.cellTip?.crn?.[k]; return tip ? [{ cells: r.cells, marked: r.marked, tip }] : [] }),
    cornersNote: s.stats?.cornersNote ?? '', coaching: s.coaching ?? null,
    laps: s.laps.flatMap((l, k) => (l.valid ? [{ n: l.n, t: l.timeS, dist: l.distanceM, entry: s.lapEdges ? v(s.lapEdges[4 * k + 2]!) : NaN,
      ...(l.excludedBy ? { kind: l.excludedBy } : {}), corners: (s.corners?.list ?? []).map((_, j) => { const c = l.corners?.[j]; return c ? { t: c.timeS, v: v(c.minSpeed) } : null }),
      splits: s.stats?.lapS?.byN[l.n] ?? null }] : [])),
    cids: (s.corners?.list ?? []).map((c) => c.n), splitCols: s.stats?.lapS?.cols ?? 0,
    interp: s.stats?.lapsTbl?.interp ?? [], excl: s.stats?.lapsTbl?.excl ?? [],
    breakNote: breakNote(s, summary), warned: s.laps.filter((l) => l.valid && l.excludedBy).map((l) => l.n),
  }
}

const note = (t: string) => `<p class="note">${esc(t)}</p>`
const section = (title: string, body: string[], cls = '') => [cls ? `<section class="${cls}">` : '<section>',
  `<h2>${esc(title)}</h2>`, ...body, '</section>']
const kvTable = (rows: Row[], cls = 'kv') => [`<table class="${cls}">`,
  ...rows.map(([l, v]) => `<tr><th>${esc(l)}</th><td>${esc(v || DASH)}</td></tr>`), '</table>']
/** TimingQuality.degraded: any concern (the web always has GPS: no NO GPS). */
const degraded = (i: ReportInput) => {
  const q = i.timing
  if (!q) return false
  const [f, n] = q.lapDropouts
  return q.media || q.droppedFraction >= 0.08 || (n > 0 && f > 0.5 * n)
}
const timingCaveat = (i: ReportInput, caveat: boolean) => (caveat ? [note(`Timing: ${timingMeta(i, 'on this page')}`)] : [])

/** The page's head: doctype, meta, title (the loaded label), the style. `generator` is the
 *  generator <meta>'s content (the desktop's REPORT_GENERATOR names its version; WEB-91.4). */
export function headBlock(i: ReportInput, generator: string): string[] {
  const label = recordingLabel(i.chapters)
  return ['<!DOCTYPE html>', '<html lang="en"><head><meta charset="utf-8"/>',
    '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
    `<meta name="generator" content="${esc(generator)}"/>`,
    `<title>${APP_NAME} — ${esc(label) || 'session report'}</title>`,
    `<style>${reportCss()}</style></head><body><main>`]
}

/** export_data._recording_value */
function recordingValue(label: string): string {
  const rest = label.startsWith('recording ') ? label.slice(10) : label
  const number = rest.split(' · ')[0]!
  return rest !== label && /^\d{4}$/.test(number) ? rest : label
}

/** write_report_html's <header>: the meta table. */
export function metaBlock(h: ReportHtmlInput): string[] {
  const i = h.summary
  let best = DASH
  if (h.best) best = i.verified ? `${fmtTime(h.best.t)} (lap ${h.best.n})` : fmtTime(h.best.t)
  const meta: Row[] = [['Recording', recordingValue(recordingLabel(i.chapters)) || DASH]]
  const unread = unreadLine(i)
  if (unread) meta.push(['Not read', unread])
  meta.push(['Track', i.track || 'unknown'], ['Date', i.demo ? 'synthetic demo' : sessionDate(i.wall) || DASH],
    ['Laps', String(i.valid)], ['Best lap', best], ['Timing', timingMeta(i)])
  return ['<header>', `<h1>${APP_NAME} — session report</h1>`, ...kvTable(meta, 'meta'), '</header>']
}
/** data_quality.unread_line: chapters.unread_sentence over the skipped chapters. */
function unreadLine(i: ReportInput): string | null {
  const parts = unreadParts(i.skipped.map(([n]) => n), new Map(i.skipped), i.chapters)
  if (!parts) return null
  const t = parts[0] + parts[1]
  return `${t[0]!.toUpperCase()}${t.slice(1)}.`
}

/** Stats ▸ MOMENTS (export_data._moments_section): the page's rows, MOMENTS_NOTE (no "Jump"), the
 *  Timing stamp when the moments carry a timing state. */
function momentsSection(h: ReportHtmlInput): string[] {
  const m = h.moments
  if (!m || !m.rows.length) return []
  const text = m.note.replace(/, (each with a|with a) Jump to where it happened;/, ';')
  return section('MOMENTS', [...kvTable(m.rows.map((r) => [r.label, r.value]), 'moments'), note(text),
    ...timingCaveat(h.summary, m.caveat.length > 0)])
}

/** The Stats groups (export_data._summary_sections) with MOMENTS after PACE, in their div. */
export function groupsBlock(h: ReportHtmlInput): string[] {
  const secs = summaryGroups(h.summary).map((g) => {
    const notes = g.note ? [g.note] : []
    if (g.title === 'PACE' && g.rows.find(([l]) => l === 'σ lap')?.[1]) notes.push(SIGMA_TOOLTIP)
    return { title: g.title, lines: section(g.title, [...kvTable(g.rows), ...notes.map(note)]) }
  })
  const at = secs.findIndex((s) => s.title === 'PACE')
  secs.splice(at < 0 ? secs.length : at + 1, 0, { title: 'MOMENTS', lines: momentsSection(h) })
  const lines = secs.flatMap((s) => s.lines)
  return lines.length ? ['<div class="groups">', ...lines, '</div>'] : []
}

/** export_data._slow_laps_section: each note's text, the rule, the trust caveat
 *  (story.note_trust_states: provisional, or estimated on any degraded clock). */
export function slowLapsBlock(h: ReportHtmlInput): string[] {
  const warned = new Set(h.warned)
  const notes = (h.slow?.notes ?? []).filter((n) => !warned.has(n[0]))
  if (!notes.length) return []
  const i = h.summary
  return section('SLOW LAPS', ['<ul class="notes">', ...notes.map((n) => `<li>${esc(n[3])}</li>`), '</ul>',
    note(h.slow!.rule), ...timingCaveat(i, !i.verified || degraded(i))])
}

/** export_data.REPORT_CORNER_COLUMNS */
const CORNER_COLUMNS = ['Corner', 'Best (s)', 'Median (s)', 'σ (s)', 'Middle half (s)', 'Med loss (s)', 'Apex best', 'Apex med']
/** stats.corner_mark_rule(hover=False) */
const CORNER_MARK_RULE = 'Up to 3 loss cells are marked ◆ and tinted: the corners where your passes vary most and cost ' +
  'most, ranked by the middle half (the Middle half column) × median loss, which is why the marked cells are not simply ' +
  'the Med loss column\'s three largest numbers. The middle half is used rather than σ so that one unusual pass cannot ' +
  'earn the mark. A corner with fewer than 5 counted passes is never marked, and a corner whose middle half is under ' +
  '0.07 s, the level step, is never marked. It is a consistency ranking, not the COACHING section\'s list of what to ' +
  'work on (time lost against your best lap), so the two need not agree on the order. They agree on the level step: ' +
  'Coaching never gives a corner under it a consistency reason.'
/** stats.fmt_middle_half(w, CORNER_MIDDLE_HALF_FLOOR_S) without its " s" */
function cornerHalf(w: number | null): string {
  if (w === null) return DASH
  if (w < 0.01) return '< 0.01'
  return w < 0.07 && Number(pyFixed(w, 2)) >= 0.07 ? pyFixed(w, 3) : pyFixed(w, 2)
}
const signed2 = (v: number) => (Number(pyFixed(v, 2)) !== 0 ? (v > 0 ? '+' : '\u2212') : '') + pyFixed(Math.abs(v), 2)

/** Stats ▸ CORNERS (export_data._corners_section): the page's cells with the middle half as a column
 *  of its own, the ◆ cell in the mark class, the page's note in the report's words (count_note and
 *  corners_reconciliation with page=False), the ◆ rule, the one-pass sentences, σ's pass floor. */
export function cornersBlock(h: ReportHtmlInput): string[] {
  if (!h.corners.length) return []
  const head = CORNER_COLUMNS.map((c) => `<th>${esc(c)}</th>`).join('')
  const rows = h.corners.map(({ cells, marked, tip }) => {
    const cs = [...cells.slice(0, 4), cornerHalf(tip[2]), ...cells.slice(4, 7)]   // no Grip (est) column
    return '<tr>' + cs.map((c, k) => (k === 5 && marked ? `<td class="mark">${esc(c === DASH ? '' : c)}</td>` : `<td>${esc(c || DASH)}</td>`)).join('') + '</tr>'
  })
  const body = ['<table>', `<tr>${head}</tr>`, ...rows, '</table>']
  body.push(note(h.cornersNote.replace('The Coaching tab measures', 'The COACHING section above measures')
    .replace('shown muted lap by lap', 'named lap by lap in the laps table\'s Interpolated column')))
  if (h.corners.some(({ tip }) => tip[2] !== null)) body.push(note(CORNER_MARK_RULE))
  for (const { cells, tip } of h.corners) {
    const one = tip[4]
    if (one) body.push(note(`${cells[0]}: One pass carries most of this σ (L${one[0]}: ${signed2(one[1])} s against the median); ` +
      `without it σ would be ${pyFixed(one[2], 2)} s.`))
  }
  const short = h.corners.filter(({ tip }) => tip[0] > 0 && tip[0] < 3)
  if (short.length) body.push(note(`σ needs 3 counted passes; ${short.map(({ cells, tip }) => `${cells[0]} has ${tip[0]}`).join(', ')}.`))
  return section(`CORNERS · speeds in ${h.unit}`, body)
}

/** export_data.REPORT_COACHING_COLUMNS */
const COACHING_COLUMNS = ['Corner', 'Time lost', 'Done it?', 'How to find it']
/** coaching.COLUMN_TIPS for the two columns the report explains. */
const COLUMN_NOTES = [
  'Time lost — Your typical pass: the median time lost through this corner over your clean laps, versus your own best ' +
  'lap\'s same corner (seconds). One lap\'s own gap is on the Corners tab. A lap counts at a corner only where it was ' +
  'matched to your best lap\'s line on track at the corner\'s entry and exit. A corner only your best lap reached is ' +
  'measured to your second-quickest pass there instead.',
  'Done it? — How many of your clean laps already matched or beat your best lap\'s time through this corner, out of the ' +
  'laps matched on track there. Many of them — repeat what you have already driven. Few — this is pace you have not ' +
  'established yet, and it needs something new. "level": your typical pass is already level with your best lap\'s ' +
  'there, so no count is given.']
/** coaching.scope_note(page=False, n) + medians_note(bars=False) */
function scopeNote(n: number): string {
  const total = n <= 0
    ? 'No corner is ranked, so there is no total; the reason each corner is not ranked is on its row above.'
    : `The total is ${n === 1 ? 'your worst corner that' : `your top ${n} corners that`} cleared the evidence gate; ` +
      'corners that did not are listed above with the reason.'
  return 'The biggest realistic time gains vs your own best lap, across the WHOLE session (the median over your clean ' +
    `laps: no GPS dropout, not off the line, not timed across a missing chapter). ${total} The reasons are medians over ` +
    'your clean laps.'
}
type PageRow = NonNullable<Coaching['page']>['rows'][number]
/** export_data._coaching_row */
const coachingRow = ([cid, lost, done, why, ranked]: PageRow) =>
  `<tr${ranked ? '' : ' class="muted"'}><td>C${cid}</td><td class="${ranked ? 'lost' : 'lost dim'}">${esc(lost)}</td>` +
  `<td>${esc(done)}</td><td class="why">${why.split('\n').map(esc).join('<br/>')}</td></tr>`

/** The report's COACHING section (export_data._coaching_section): coaching.page_text's headline,
 *  theme, actions and every shown row (the shortlist in its own body), the notes for the page's
 *  hovers, the Timing stamp on unclean timing, the totals pointer last; the page's empty state with
 *  no row. `idealGap`: IDEAL LAP's printed gap; `cornersNote`: CORNERS prints the reconciliation. */
export function coachingBlock(h: ReportHtmlInput): string[] {
  const c = h.coaching
  if (!c) return []
  if (!c.headline) return section('COACHING', [`<p class="lead">${esc(c.empty?.title ?? '')}</p>`, `<p class="body">${esc(c.empty?.body ?? '')}</p>`])
  const out = [`<p class="lead">${esc(c.headline)}</p>`]
  if (c.sentence) out.push(`<p class="body">${esc(c.sentence)}</p>`)
  const actions = [c.cause, c.start].filter((a): a is string => !!a)
  if (actions.length) out.push('<ul class="actions">', ...actions.map((a) => `<li>${esc(a)}</li>`), '</ul>')
  const p = c.page, rows = p?.rows ?? [], top = p?.top ?? []
  if (rows.length) {
    const lead = rows.slice(0, top.length).map((r) => r[0]).join() === top.join() ? top.length : 0
    out.push('<table class="coaching">', `<thead><tr>${COACHING_COLUMNS.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead>`,
      '<tbody>', ...rows.slice(0, lead).map(coachingRow), '</tbody>')
    if (rows.length > lead) out.push('<tbody class="more">', ...rows.slice(lead).map(coachingRow), '</tbody>')
    out.push('</table>')
  }
  const n = top.length
  const notes = [scopeNote(n), ...COLUMN_NOTES]
  const braked = rows.filter((r) => r[4] && r[3].includes('\n')).map((r) => `C${r[0]}`)
  if (braked.length) notes.push(`The braking line under ${braked.join(' and ')} says which way, not how far: no braking ` +
    'distance measured here holds up, so none is given.')
  out.push(...notes.map(note), ...timingCaveat(h.summary, !h.summary.verified || degraded(h.summary)))
  const gap = summaryGroups(h.summary).find((g) => g.title === 'IDEAL LAP')?.rows.find(([l]) => l === 'on the table · vs your best')?.[1]
  if (n && gap && p) {
    const corners = h.corners.length > 0 && h.cornersNote.includes('The Coaching tab measures')
    out.push(note(`${pyFixed(p.total, 2)} s is how far your typical pass through ${n === 1 ? 'this corner' : `these ${n} corners`} ` +
      `sits from your best lap's — it is not time under your best lap. Time under your best lap is the ideal lap's ${gap} ` +
      `(IDEAL LAP below)${corners ? '; the note under CORNERS ties the two together.' : '.'}`))
  }
  return section('COACHING', out)
}

/** data_quality.break_in_series: a chapter skipped between two, or a desynced one. */
function breakNote(s: Session, i: ReportInput): string | null {
  const r = s.raw, names = r.chapterNames ?? []
  const desynced = r.chapterMetaS ? desyncedChapters({ names, durationS: r.chapterDurationS, metaS: r.chapterMetaS }).length : 0
  const p = breakInSeriesParts(i.skipped.map(([n]) => n), new Map(i.skipped), i.chapters, desynced)
  return p ? p[0] + p[1] : null
}
export const MARK_MEANING: [string, string][] = [
  ['[p]', 'provisional: the start/finish line was auto-fitted and not confirmed, so this time is measured from an arbitrary point and will change if it moves'],
  ['[e]', 'estimated: timing came from the video clock (an older camera with no GPS9), so a lap may read up to ~0.15 s off; not yet checked against official timing on such a camera'],
  ['[b]', 'break in series: the recording is not continuous, so times either side of the break are not on the same footing'],
  ['[u]', 'low reliability: a GPS dropout in this lap or at its line, or a recording whose quality gate rejected a concerning share of fixes or most of whose laps have such a dropout']]
export const FLAGS: [NonNullable<ReportHtmlInput['laps'][number]['kind']>, string, string][] = [
  ['dropout', 'gps-dropout', 'GPS dropout'], ['off-line', 'off-line', 'left the line the other laps drive'],
  ['missing-chapter', 'chapter-gap', 'timed across a missing chapter']]
const INTERPOLATED_NOTE = 'Interpolated lists the corners this lap did not match on track: their time and apex cells ' +
  'are interpolated between the neighbouring matches, which put them a median 0.22 s off an independently timed ' +
  'crossing against 0.004 s for a matched one, measured on one recording before a September 2026 change to corner ' +
  'matching and not re-measured since. Every value is still written; the column says which ones the app\'s own ' +
  'corner tables leave out.'

/** data_quality.lap_marks: the Quality codes of a lap that is ⚠ for `kind`. */
export function lapMarks(h: ReportHtmlInput, kind?: string): string[] {
  const i = h.summary, q = i.timing
  const lowGps = !!q && (q.droppedFraction >= 0.08 || (q.lapDropouts[1] > 0 && q.lapDropouts[0] > 0.5 * q.lapDropouts[1]))
  return [...(!i.verified ? ['[p]'] : []), ...(q?.media ? ['[e]'] : []), ...(h.breakNote ? ['[b]'] : []), ...(lowGps || kind === 'dropout' ? ['[u]'] : [])]
}
/** export_data._laps_head over report_laps_header's groups. */
function lapsHead(h: ReportHtmlInput): string {
  const top = ['Lap', 'Time (s)', 'Dist (m)', `Entry (${h.unit})`, 'Not counted'].map((l) => `<th rowspan="2">${esc(l)}</th>`)
  const sub: string[] = []
  if (h.splitCols) {
    top.push(`<th colspan="${h.splitCols + 0}" class="grp">Splits (s)</th>`)
    for (let k = 0; k < h.splitCols; k++) sub.push(`<th>S${k + 1}</th>`)
  }
  for (const c of h.cids) { top.push(`<th colspan="2" class="grp">C${c}</th>`); sub.push('<th>time (s)</th>', `<th>apex (${h.unit})</th>`) }
  top.push('<th rowspan="2">Quality</th>', '<th rowspan="2">Interpolated</th>')
  if (!sub.length) return '<tr>' + top.map((t) => t.replace(' rowspan="2"', '')).join('') + '</tr>'
  return `<tr>${top.join('')}</tr><tr>${sub.join('')}</tr>`
}

/** The Laps table (export_data._laps_section): laps_table(display=True) under the report's words,
 *  the ⊘ laps muted in lap order, the best lap green (verified timing, best_lap_mark_ids), and the
 *  notes that decode it: odometer, quality key, Not counted key, interpolated, break in series. */
export function lapsBlock(h: ReportHtmlInput): string[] {
  const i = h.summary
  const interp = new Map(h.interp)
  const rows = h.laps.map((l) => {
    const marks = lapMarks(h, l.kind)
    const cells = [String(l.n), pyFixed(l.t, 3), pyFixed(l.dist, 0), pyFixed(l.entry, 1), FLAGS.find((f) => f[0] === l.kind)?.[1] ?? '']
    for (let k = 0; k < h.splitCols; k++) { const c = l.splits?.[k]?.replace(' ★', ''); cells.push(c ? c : DASH) }
    for (const c of l.corners) cells.push(...(c ? [pyFixed(c.t, 2), pyFixed(c.v, 1)] : [DASH, DASH]))
    cells.push(marks.join(' '), interp.get(l.n) ?? '')
    return { n: l.n, cells }
  })
  const ncols = 7 + h.splitCols + 2 * h.cids.length
  const count = h.excl.length ? `${rows.length} valid · ${h.excl.length} excluded` : `${rows.length}`
  const out = ['<section class="wide">', `<h2>Laps (${count})</h2>`, '<table class="laps">' + lapsHead(h)]
  // best_lap_mark_ids: the best and every lap printing its time, a ⚠ lap left out unless all are
  const green = new Set<number>()
  if (i.verified && h.best) {
    green.add(h.best.n)
    const warned = new Set(h.warned), clean = h.laps.some((l) => !warned.has(l.n)), bt = pyFixed(h.best.t, 3)
    for (const l of h.laps) if (pyFixed(l.t, 3) === bt && !(warned.has(l.n) && clean)) green.add(l.n)
  }
  const muted = new Map(h.excl.map(([n, t, d, why]) => [n, `<td>${n}</td><td>${esc(pyFixed(t, 3))}</td><td>${esc(pyFixed(d, 0))}</td>` +
    `<td style="text-align: left" colspan="${Math.max(ncols - 3, 1)}">${esc('excluded' + (why ? ': ' + why : ''))}</td>`]))
  const merged: { n: number; cells: string[] | null }[] = [...rows, ...[...muted.keys()].map((n) => ({ n, cells: null }))]
  merged.sort((a, b) => a.n - b.n)
  for (const r of merged) {
    if (!r.cells) { out.push(`<tr class="muted">${muted.get(r.n)}</tr>`); continue }
    out.push(`<tr${green.has(r.n) ? ' class="best"' : ''}>` + r.cells.map((c, k) => (k === 4 ? `<td class="flag">${esc(c)}</td>` : `<td>${esc(c)}</td>`)).join('') + '</tr>')
  }
  out.push('</table>')
  if (rows.length) out.push(note(ODOMETER_NOTE))
  const present = new Set(rows.flatMap((r) => r.cells[ncols - 2]!.split(' ').filter(Boolean)))
  const key = MARK_MEANING.filter(([m]) => present.has(m))
  if (key.length) out.push('<p class="note">Quality markers in the Quality column (UK Government Analysis Function symbols): ' +
    key.map(([c, m]) => `<b>${esc(c)}</b> ${esc(m)}`).join('; ') + '.</p>')
  const flags = FLAGS.filter(([, f]) => rows.some((r) => r.cells[4] === f))
  if (flags.length) out.push('<p class="note">Laps in the Not counted column are not counted in your bests: ' +
    flags.map(([, f, why]) => `<b>${esc(f)}</b> ${esc(why)}`).join('; ') + '.</p>')
  if (rows.some((r) => r.cells[ncols - 1])) out.push(note(INTERPOLATED_NOTE))
  if (h.breakNote) out.push(note(`Break in series: ${h.breakNote}.`))
  return [...out, '</section>']
}
