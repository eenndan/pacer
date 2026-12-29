// WEB-151: what is said when a recording cannot be opened, and of what was handed over beside the one that was. Its own
// chunk: a drop of one good recording never fetches it. The sentences are the desktop's, word for word, over file names:
// studio/app.py `_load_failure_message` (with the file's name before it, which the desktop shows under it) and
// studio/chapters.py `opened_notice` / `none_opened_message`.

import type { ChapterFile, RawTelemetry, Recording } from '../contracts'
import type { SkipReason, UnreadError } from '../demux/index'

export type Aside = [Recording, SkipReason[] | null]
/** What the worker has already and hands over: importing it here would split the worker, or run it twice. */
export interface Lib {
  WHY_SHORT: Record<SkipReason, string>
  shown: (names: string[]) => string
  parseGoProName: (name: string) => { recording: number } | null
}
let lib: Lib
export const withLib = (l: Lib): void => void (lib = l)

const NOT_A_GOPRO = "This doesn't look like a GoPro recording with GPS metadata — open the original .MP4 the camera wrote."
const NO_TELEMETRY = 'This is a complete video, but it carries no GoPro telemetry — it may be an edited or exported copy. Open the original .MP4 the camera wrote.'

function why(file: ChapterFile, code: SkipReason, chapters: UnreadError['chapters']): string {
  if (code === 'gone') return "Couldn't find that file — it may have been moved, renamed or deleted. Open it again from where it is now."
  if (!file.file.size) return "That file is empty (0 bytes) — copy it off the camera's SD card again."
  if (code === 'unreadable' || code === 'no_permission') return "Couldn't read that file — check it has finished copying and that you have permission to open it."
  if (!lib.parseGoProName(file.name)) return NOT_A_GOPRO
  if (code === 'no_telemetry') return NO_TELEMETRY
  if (code === 'incomplete') return "This is a GoPro file, but its telemetry track couldn't be read — the copy is probably incomplete. Copy it off the SD card again."
  return chapters.length > 1 && chapters.every(([, c]) => c === 'not_video')
    ? "None of this recording's chapters is video any more — they have been overwritten or replaced. Open a different recording."
    : "That file has a GoPro chapter name but its contents aren't video — it has been overwritten or replaced. Open another chapter of this recording."
}

/** The one recording handed over did not open: which file, what is wrong with it, what to do next. */
export function failure(chapters: UnreadError['chapters'] | null): string {
  if (chapters) {
    // app.py _offending_path: the first chapter that is video and was refused, else the first.
    const [file, code] = chapters.find(([, c]) => c !== 'not_video') ?? chapters[0]!
    return `${file.name}: ${why(file, code, chapters)}`
  }
  return "Pacer hit an internal error opening this recording. That's a bug in Pacer, not a problem with your file: reload the page and try again."
}

/** A recording with nothing to time whose video plays: no GoPro track at all, or one with no GPS in it. */
export function noGps(name: string, raw: RawTelemetry & { video: { hasGpmf: boolean }[] }, more = 0): string {
  // A phone's or a helmet camera's is a film as good as any, and has its own way on (WEB-313); `more`: of such, with it.
  if (!raw.video.some((v) => v.hasGpmf)) return lib.parseGoProName(name) ? `${name}: ${NO_TELEMETRY} The video still plays.` : more ? `${name} and ${more} more: videos without telemetry, so no lap can be timed from them.` : `${name}: a video without telemetry, so no lap can be timed from it. A GoPro’s laps are in the file the camera wrote.`
  return `${name}: This recording has no GPS, so no lap can be timed; the video still plays. ${raw.gps === 'none'
    ? 'Check that the camera\'s GPS was switched on, and note that some models carry no receiver at all.'
    : 'The camera never got a good GPS fix: next time, wait for its GPS signal before you drive.'}`
}

/** chapters.recording_label */
function label(names: string[]): string {
  const info = lib.parseGoProName(names[0]!)
  if (!info) return names[0]!
  return `recording ${String(info.recording).padStart(4, '0')}${names.length > 1 ? ` · ${names.length} chapters` : ''}`
}

/** chapters._aside_clause: the names under each reason, in first-appearance order. */
function clause(asides: Aside[], failed: Set<Recording>, one?: number, when: (r: Recording) => string = () => ''): string {
  const by = new Map<string, string[]>()
  for (const [rec, codes] of asides) {
    const names = rec.chapters.map((c) => c.name)
    const w = codes && /\.(vbo|csv|gpx)$/i.test(names[0]!) ? 'no laps in it' : codes ? lib.WHY_SHORT[new Set(codes).size > 1 ? 'unreadable' : codes[0]!] : failed.has(rec) ? "couldn't be opened" : one !== undefined && !rec.chapters[0]!.dir && one === lib.parseGoProName(names[0]!)?.recording ? 'another recording by the same name' : 'another recording — open it separately'
    by.set(w, [...(by.get(w) ?? []), (names.length > 1 ? label(names) : names[0]!) + when(rec)])
  }
  return [...by].map(([w, names]) => `${lib.shown(names)} (${w})`).join('; ')
}

/** A file that a folder held and that is proven no recording (the app's own exports lie beside the footage): not named. */
const quiet = ([rec, codes]: Aside): boolean =>
  !!codes && rec.chapters.every((c) => c.dir) && !codes.some((c) => c === 'gone' || c === 'unreadable' || c === 'no_permission')

/** chapters.opened_notice: null when nothing else is left to name. */
export function opened(loaded: string[], asides: Aside[], failed: Set<Recording>, when: (r?: Recording) => string = () => ''): string | null {
  const named = asides.filter((a) => !quiet(a))
  return named.length ? `Opened ${label(loaded)}${when()}; set aside ${clause(named, failed, lib.parseGoProName(loaded[0]!)?.recording, when)}.` : null
}

/** SRV-100: those that are no use as they are, for the first page, which names the others with a way to each; '': none. */
export function left(asides: Aside[], failed: Set<Recording>): string {
  const bad = asides.filter((a) => !quiet(a) && (a[1] || failed.has(a[0]))), copy = bad.filter(([, codes]) => codes?.some((c) => c === 'incomplete' || c === 'unreadable')).length
  return bad.length ? `Left out: ${clause(bad, failed)}.${copy ? ` Copy ${copy > 1 ? 'them' : copy < bad.length ? 'the incomplete one' : 'it'} from the card again.` : ''}` : ''
}

/** chapters.none_opened_message */
export function noneOpened(asides: Aside[], failed: Set<Recording>): string {
  const named = asides.filter((a) => !quiet(a))
  return `None of these could be opened: ${clause(named.length ? named : asides, failed)}.`
}
