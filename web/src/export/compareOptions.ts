// WEB-113.10: the comparison export's choices — the desktop dialog's own three rows
// (export_controller._ask_compare_options), their words, order and preselected answers, remembered in
// this browser as the desktop remembers them in its prefs. check.mjs holds the lists to the desktop's.
import type { ChapterFile, Session } from '../contracts'
import type { CompareConfig, PassPair } from './comparePlan'
import { label, mediaAt } from '../analysis/pass'
import { stretchOf } from '../analysis/typical'
import { compareName } from './saveTo'
import type { ExportOptions } from './index'

type Rows = { [K in keyof CompareConfig]: { label: string; options: [string, CompareConfig[K]][]; first: number } }
export const CHOICES: Rows = {
  layout: { label: 'Layout', options: [['Stacked — one above the other', 'stack'], ['Side by side', 'side']], first: 0 },
  short: { label: 'Resolution (each pane)', options: [['720p', 720], ['1080p', 1080], ['1440p', 1440], ['Source — up to a 4K frame', 99999]], first: 1 },
  quality: { label: 'Quality', options: [['High — larger file', 'high'], ['Standard — smaller file', 'standard']], first: 0 },
}
export const KEYS = Object.keys(CHOICES) as (keyof CompareConfig)[]
/** localStorage: the rows' indexes, "0 1 0". */
export const CHOICES_KEY = 'pacer.compare-export'

/** The kept rows; a row that is missing or no longer offered opens on the desktop's default. */
export function parseChoices(kept: string | null): number[] {
  const at = (kept ?? '').split(' ')
  return KEYS.map((k, i) => (/^\d$/.test(at[i] ?? '') && +at[i]! < CHOICES[k].options.length ? +at[i]! : CHOICES[k].first))
}

export const configOf = (at: number[]): CompareConfig =>
  Object.fromEntries(KEYS.map((k, i) => [k, CHOICES[k].options[at[i]!]![1]])) as unknown as CompareConfig

/** The pair's file: the desktop's name, and the worker's job (the few columns its plan reads). */
export function pairExport(session: Session, files: ChapterFile[], a: number, b: number, config: CompareConfig, pass: PassPair | null = null): NonNullable<ExportOptions['pair']> {
  const { t, mediaT, dist, speed, laps, lapEdges, corners, summary, raw } = session
  return {
    name: compareName(files[0]!.name, a, b, pass ? label(pass.key) : undefined),
    job: { type: 'start', mode: 'compare', a, b, config, ...(pass ? { pass } : {}), session: { t, mediaT, dist, speed, laps, lapEdges, corners, summary },
      chapters: files.map((f, i) => ({ file: f.file, mediaStartS: raw.chapterMediaStartS[i] ?? 0, durationS: raw.chapterDurationS[i] ?? Infinity })) },
  }
}

/** WEB-170: export_compare.build_pass_compare_spec for the comparison at a pass that is on the page (the store's `at`); null without one. */
export function passPair(s: Session, at: { a: number; b: number; key: number; times: [number, number]; levelS: number } | null | undefined): PassPair | null {
  const edges = at && [at.a, at.b].map((n) => stretchOf(s, n, at.key))
  if (!edges || !edges[0] || !edges[1]) return null
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw, end = (st[st.length - 1] ?? 0) + (d[d.length - 1] ?? Infinity)
  const clip = ([entry, exit, a, b]: readonly number[]): [number, number] =>
    [Math.min(mediaAt(s, entry!), Math.max(0, mediaAt(s, a!))), Math.max(mediaAt(s, exit!), Math.min(mediaAt(s, b!), end))]
  return { key: at.key, edges: edges as PassPair['edges'], clips: [clip(edges[0]), clip(edges[1])], times: at.times, levelS: at.levelS }
}
