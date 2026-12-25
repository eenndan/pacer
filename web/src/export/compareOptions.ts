// WEB-113.10: the comparison export's choices — the desktop dialog's own three rows
// (export_controller._ask_compare_options), their words, order and preselected answers, remembered in
// this browser as the desktop remembers them in its prefs. check.mjs holds the lists to the desktop's.
import type { ChapterFile, Session } from '../contracts'
import type { CrossPlace } from '../analysis/crossPlace'
import type { ChapterVideo } from '../demux'
import { compareBitrate, compareFps, compareGeometry, type CompareConfig } from './compareFrame'
import type { OtherLap, PassPair, PlanSession } from './comparePlan'
import { costOf, took } from './estimate'
import { chaptersOf } from './chapters'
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

/** WEB-192: lap `n` of another recording in the second pane (app/reference.tsx): its files, and where lap `a` is level with it. */
export interface OtherPane { n: number; session: Session; files: ChapterFile[]; place(a: number): CrossPlace | null }
export interface Pair { session: Session; files: ChapterFile[]; a: number; b: number; pass?: PassPair | null; other?: OtherPane | null }

const columns = ({ t, mediaT, dist, speed, laps, lapEdges, corners, summary }: Session): PlanSession => ({ t, mediaT, dist, speed, laps, lapEdges, corners, summary })
const bytesOf = (files: ChapterFile[]): number => files.reduce((n, f) => n + f.file.size, 0)

// How long a comparison takes: both pictures are read and drawn for the one coded, so it goes by the frame's pixels. Measured in Chrome
// on an M-series Mac: 440 million a second of two 1080p recordings, at 30 and at 60 frames a second. The first guess is below that
// (4K pictures, which take longer to read, were not measured); then what this visit's last comparison made.
const USUAL_PX = 300e6
let pxPerS: number | null = null

/** What the pair's film is before it is made: its frame, rate, length and bits a second. `video`: the recording's chapters, as opened. */
function film({ session, a, pass }: Pair, config: CompareConfig, video?: ChapterVideo[]) {
  const A = session.laps.find((l) => l.n === a)!, from = pass ? pass.clips[0][0] : A.startMediaT
  const v = video?.[Math.max(0, session.raw.chapterMediaStartS.filter((t) => t <= from).length - 1)]
  const geo = v?.width && v.height ? compareGeometry(v.width, v.height, config) : compareGeometry(1920, 1080, config), fps = compareFps(v?.fps || 30)
  const seconds = pass ? Math.max(...pass.clips.map(([x, y]) => y - x)) : A.endMediaT - A.startMediaT + 1 / fps
  return { geo, seconds, asked: compareBitrate(geo.outW, geo.outH, fps, config.quality), px: geo.outW * geo.outH * fps * seconds }
}

/** The desktop picker's size-and-time line (_compare_size_hint) in the words of ./scopes.ts's, and its bytes. `demo`: its film is drawn. */
export function expectPair(p: Pair, config: CompareConfig, video?: ChapterVideo[], demo = false): [string, number] {
  const { geo: g, seconds, asked, px } = film(p, config, video), { other } = p
  const [line, bytes] = costOf(p.session, seconds, demo ? null : bytesOf(p.files),
    { asked, makeS: px / (pxPerS ?? USUAL_PX), ...(other ? { other: { session: other.session, source: bytesOf(other.files) } } : {}) })
  return [`${g.outW} × ${g.outH}: two panes of ${g.paneW} × ${g.paneH}, ${g.side ? 'side by side' : 'one above the other'}${g.capped ? ', held to one 4K frame' : ''}. ${line}`, bytes]
}

/** The pair's file: the desktop's name, and the worker's job (the few columns its plan reads). */
export function pairExport(p: Pair, config: CompareConfig, video?: ChapterVideo[]): NonNullable<ExportOptions['pair']> {
  const { session, files, a, b, pass, other } = p, place = other?.place(a), { seconds, asked, px } = film(p, config, video)
  if (other && !place) throw new Error('The two laps cannot be laid over each other.')
  const theirs: OtherLap | null = place ? { session: columns(other!.session), place } : null
  return {
    name: compareName(files[0]!.name, a, b, pass ? label(pass.key) : undefined),
    job: { type: 'start', mode: 'compare', a, b, config, ...(pass ? { pass } : {}), session: columns(session), chapters: chaptersOf(session, files, -Infinity, Infinity),
      ...(theirs ? { other: { ...theirs, chapters: chaptersOf(other!.session, other!.files, -Infinity, Infinity) } } : {}) },
    made(m) {
      pxPerS = px / m.wallS
      took(null, session, m.bytes && m.bytes / seconds, asked, other?.session)
    },
  }
}

/** WEB-170: export_compare.build_pass_compare_spec for the comparison at a pass that is on the page (the store's `at`); null without one. */
export function passPair(s: Session, at: { a: number; b: number; key: number; times: [number, number]; levelS: number } | null | undefined): PassPair | null {
  const edges = at && [at.a, at.b].map((n) => stretchOf(s, n, at.key))
  if (!edges || !edges[0] || !edges[1]) return null
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw, end = (st[st.length - 1] ?? 0) + (d[d.length - 1] ?? Infinity)
  const clip = ([entry, exit, a, b]: readonly number[]): [number, number] =>
    [Math.min(mediaAt(s, entry!), Math.max(st[0] ?? 0, mediaAt(s, a!))), Math.max(mediaAt(s, exit!), Math.min(mediaAt(s, b!), end))]
  return { key: at.key, edges: edges as PassPair['edges'], clips: [clip(edges[0]), clip(edges[1])], times: at.times, levelS: at.levelS }
}
