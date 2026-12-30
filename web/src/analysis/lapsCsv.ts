// WEB-150: the desktop's File ▸ Export ▸ "Lap times (CSV)…" (export_data.write_laps_csv), byte for byte for the
// same session: one row per valid lap, a blank row, then the summary trailer. Always in km/h, s and m, as there: the
// file is for a spreadsheet or a program, not for reading in the page's unit. The rows are the session report's own
// (./reportHtml.ts), printed at the file's three decimals. DOM-free.

import type { Session } from '../contracts'
import { pyFixed } from './ideal'
import { ODOMETER_NOTE, reportInput, type ReportInput } from './report'
import { dropEmpty, saveFile } from './saveFile'
import { FLAGS, lapMarks, MARK_MEANING, reportHtmlInput } from './reportHtml'

const INTERPOLATED = 'corners_interpolated'
/** export_data.INTERPOLATED_NOTE (ASCII: the file has no byte-order mark) */
const INTERPOLATED_NOTE = 'corners_interpolated lists the corners this lap did not match on track: their *_time_s and *_apex_* cells are ' +
  'interpolated between the neighbouring matches, which put them a median 0.22 s off an independently timed crossing against 0.004 s for a ' +
  'matched one, measured on one recording before a September 2026 change to corner matching and not re-measured since. Every value is still ' +
  'written; the column says which ones the app\'s own corner tables leave out.'

/** csv.writer's excel dialect: quoted only where the cell needs it, \r\n after every row. */
export const line = (cells: string[]): string => cells.map((c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',') + '\r\n'
const f3 = (v: number): string => (Number.isFinite(v) ? pyFixed(v, 3) : '')
/** The kind of a ⊘ lap, off its reason in words (_signal.exclusion_detail over EXCLUDED_*). */
export const kindOf = (why: string): string => (why === 'the kart stopped during it' ? 'stopped' : why === 'off the session median' ? 'band' : why === 'left out by you' ? 'by-hand' : why === 'you drove the other way round' ? 'other-way' : 'open')

/** The file's text; null where the desktop greys the action out (no valid lap) or the stats have not arrived. `s`: the
 *  session itself, not its copy in mph. */
export function lapsCsv(s: Session, i: ReportInput | null): string | null {
  const h = reportHtmlInput(s, i)
  if (!i || !h) return null
  const interp = new Map(h.interp), raw = s.stats?.lapS?.raw, st = s.stats!
  const rows = h.laps.map((l) => [String(l.n), f3(l.t), f3(l.dist), f3(l.entry), FLAGS.find((f) => f[0] === l.kind)?.[1] ?? '',
    // a session kept before the splits were stored has them as its table prints them
    ...Array.from({ length: h.splitCols }, (_, k) => (raw ? f3(raw[l.n]?.[k] ?? NaN) : l.splits?.[k]?.replace(' ★', '') ?? '')),
    ...l.corners.flatMap((c) => (c ? [f3(c.t), f3(c.v)] : ['', ''])), lapMarks(h, l.kind).join(' '), interp.get(l.n) ?? ''])
  const head = ['lap', 'time_s', 'dist_m', 'entry_kmh', 'flag', ...Array.from({ length: h.splitCols }, (_, k) => `S${k + 1}_s`),
    ...h.cids.flatMap((c) => [`C${c}_time_s`, `C${c}_apex_kmh`]), 'quality', INTERPOLATED]
  const out = [head, ...rows, [], ['summary', 'time_s', 'over_laps', 'note']]
  const note = (label: string, time: string, laps: string, text: string) => out.push([`summary: ${label}`, time, laps, text])
  const total = (st.idealSegs ?? []).reduce((a, q) => a + q[0], 0), donors = new Set((st.idealSegs ?? []).flatMap((q) => (q[1] === null ? [] : [q[1]])))
  // one lap that won every segment IS the ideal lap: the row would repeat it
  if (donors.size !== 1) note('Theoretical best', donors.size ? f3(total) : '', donors.size ? /\d+/.exec(i.ideal!.tiles[0]!.caption)![0] : '', donors.size ? i.ideal!.sample : '')
  const roll = /^(\d+):(\d\d\.\d{3})$/.exec(i.rolling.value) // the PACE tile's time, or its dash
  note('Best rolling', roll ? (Number(roll[1]) * 60 + Number(roll[2])).toFixed(3) : '', '', '')
  for (const [n, t, dist, why] of [...h.excl].sort((a, b) => a[0] - b[0])) note(`excluded lap ${n}`, f3(t), '', `excluded-${kindOf(why)}: ${pyFixed(dist, 0)} m${why ? `, ${why}` : ''}`)
  if (rows.length) note('dist_m', '', '', ODOMETER_NOTE)
  const marks = new Set(rows.flatMap((r) => r[r.length - 2]!.split(' ')))
  for (const [code, means] of MARK_MEANING) if (marks.has(code)) note(`quality ${code}`, '', '', means)
  if (rows.some((r) => r[r.length - 1])) note(INTERPOLATED, '', '', INTERPOLATED_NOTE)
  if (h.breakNote) note('break in series', '', '', h.breakNote)
  return out.map(line).join('')
}

/** export_controller.export_laps_csv, the file written where the picker (or the browser's downloads) puts it; the line it says. */
export async function saveLapsCsv(s: Session, demo: boolean, name: string, to: FileSystemFileHandle | null): Promise<string> {
  const text = lapsCsv(s, reportInput(s, demo))
  if (text === null) { await dropEmpty(to); return 'no complete laps in this recording — nothing to export' }
  return saveFile(new Blob([text], { type: 'text/csv' }), name, to)
}
