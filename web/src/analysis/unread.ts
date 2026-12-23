// WEB-74: the chapters a scan could not chain, and the chapters whose telemetry does not cover their
// video — studio/chapters.py (skip_places, unread_parts, skipped_notice, desynced_chapters,
// desync_notice) and studio/data_quality.py (_split_skips, break_in_series_parts, unread_end_parts),
// word for word, over file NAMES (the desktop's paths only ever reach these through basename and
// the GoPro name). check.mjs proves them string-equal on seeded cases (fixtures/unread.json).

import { chapterNumber } from '../demux/chapters'
import { pyFixed } from './ideal'

export type Skip = 'not_video' | 'incomplete' | 'no_telemetry' | 'no_permission' | 'gone' | 'unreadable'
type Reasons = ReadonlyMap<string, Skip>

const MAX_NAMED = 3                    // _MAX_NAMED_SKIPS
const SYNC_TOLERANCE_S = 1.001         // CHAPTER_SYNC_TOLERANCE_S
export const WHY_SHORT: Record<Skip, string> = {
  not_video: 'not video', incomplete: 'incomplete copy', no_telemetry: 'no GoPro telemetry',
  no_permission: 'no permission to read it', gone: 'not there any more', unreadable: 'unreadable',
}
const WHY_SHORT_MANY: Partial<Record<Skip, string>> = { incomplete: 'incomplete copies', no_permission: 'no permission to read them' }
const WHY_FULL_MANY: Record<Skip, string> = {
  not_video: 'not readable video files',
  incomplete: "their telemetry tracks couldn't be read, so the copies are probably incomplete",
  no_telemetry: 'videos with no GoPro telemetry in them, such as edited or exported copies',
  no_permission: 'Pacer has no permission to read them',
  gone: "the files aren't there any more",
  unreadable: "they couldn't be read",
}
const WHY_FULL: Record<Skip, string> = {
  not_video: 'not a readable video file',
  incomplete: "its telemetry track couldn't be read, so the copy is probably incomplete",
  no_telemetry: 'a video with no GoPro telemetry in it, such as an edited or exported copy',
  no_permission: 'Pacer has no permission to read it',
  gone: "the file isn't there any more",
  unreadable: "it couldn't be read",
}

type Place = 'lead' | 'gap' | 'trail'
const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const why = (r: Reasons, p: string): Skip => r.get(p) ?? 'not_video'

/** chapters.skip_places */
export function skipPlaces(skipped: readonly string[], loaded: readonly string[]): Map<string, Place> {
  const nums = loaded.map(chapterNumber).filter((n) => n !== null)
  const out = new Map<string, Place>()
  for (const p of skipped) {
    const me = chapterNumber(p)
    if (!me) continue
    const mine = nums.filter((n) => n.key === me.key).map((n) => n.n)
    const before = mine.some((n) => n < me.n), after = mine.some((n) => n > me.n)
    if (before || after) out.set(p, before && after ? 'gap' : after ? 'lead' : 'trail')
  }
  return out
}

export const shown = (names: string[]) => names.slice(0, MAX_NAMED).join(', ') + (names.length > MAX_NAMED ? `, +${names.length - MAX_NAMED} more` : '')
const loadedNumbers = (loaded: readonly string[]) => loaded.flatMap((p) => chapterNumber(p)?.n ?? []).sort((a, b) => a - b)
const unreadNumbers = (skipped: readonly string[]) => [...new Set(skipped.flatMap((p) => chapterNumber(p)?.n ?? []))].sort((a, b) => a - b)
const which = (ns: number[]) => ns.length === 1 ? `chapter ${ns[0]}` : `chapters ${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`
const oneWhy = (skipped: readonly string[], r: Reasons): Skip => {
  const whys = new Set(skipped.map((p) => why(r, p)))
  return whys.size === 1 ? [...whys][0] : 'unreadable'
}

/** chapters.unread_parts: (the opening count, the rest), or null when none was skipped. */
export function unreadParts(skipped: readonly string[], reasons: Reasons, loaded: readonly string[], subject = 'the recording'): [string, string] | null {
  const names = skipped.map(base)
  if (!names.length) return null
  const one = names.length === 1
  const nums = unreadNumbers(skipped)
  const named = nums.length === names.length ? `${which(nums)}, ${shown(names)}` : shown(names)
  const places = skipPlaces(skipped, loaded)
  const placed = new Set(places.values())
  const ln = loadedNumbers(loaded)
  let effect: string
  if (placed.has('gap')) {
    const gaps = unreadNumbers([...places].filter(([, at]) => at === 'gap').map(([p]) => p))
    effect = `${subject} closes over the gap: a lap timed across it is wrong, and no personal best is judged until ${which(gaps)} can be read`
  } else if (placed.has('lead') && placed.has('trail')) effect = `${subject} is missing its first and last minutes`
  else if (placed.has('lead') && ln.length) effect = `${subject} starts at chapter ${ln[0]} and its first minutes are missing`
  else if (placed.has('trail') && ln.length) effect = `${subject} ends at chapter ${ln[ln.length - 1]} and its last minutes are missing`
  else effect = `${subject} closes over the gap`
  const whys = new Set(skipped.map((p) => why(reasons, p)))
  const detail = whys.size > 1
    ? skipped.map((p) => {
      const num = chapterNumber(p)
      return `${num ? `chapter ${num.n}, ` : ''}${base(p)}: ${WHY_FULL[why(reasons, p)]}`
    }).join('; ')
    : `${named}: ${(one ? WHY_FULL : WHY_FULL_MANY)[[...whys][0]]}`
  return [`${names.length} chapter${one ? '' : 's'}`, ` could not be read and ${one ? 'was' : 'were'} left out (${detail}), so ${effect}`]
}

/** chapters.skipped_notice, the status line's clause (no `where`, no `wait`: the web has neither). */
export function skippedNotice(skipped: readonly string[], reasons: Reasons, loaded: readonly string[]): string | null {
  const names = skipped.map(base)
  if (!names.length) return null
  const code = oneWhy(skipped, reasons)
  const w = names.length === 1 ? WHY_SHORT[code] : WHY_SHORT_MANY[code] ?? WHY_SHORT[code]
  const head = names.length === 1 ? `Skipped ${names[0]} (${w})` : `Skipped ${names.length} files (${shown(names)}; ${w})`
  const placed = new Set(skipPlaces(skipped, loaded).values())
  const nums = loadedNumbers(loaded)
  let effect = ''
  if (placed.has('gap')) effect = `the recording jumps across ${names.length === 1 ? 'it' : 'a gap'}, so a lap timed across the gap is wrong`
  else if (placed.has('lead') && placed.has('trail')) effect = 'the recording is missing its first and last minutes'
  else if (placed.has('lead') && nums.length) effect = `the recording starts at chapter ${nums[0]}`
  else if (placed.has('trail') && nums.length) effect = `the recording ends at chapter ${nums[nums.length - 1]}`
  return effect ? `${head}: ${effect}` : `${head}; analysed the rest of the recording`
}

export interface ChapterLengths { names: readonly string[]; durationS: ArrayLike<number>; metaS: ArrayLike<number> }

/** ChapterMap.desynced_chapters: [name, meta − video] of every NON-last chapter off by more than a payload. */
export function desyncedChapters(c: ChapterLengths): [string, number][] {
  const out: [string, number][] = []
  for (let k = 0; k + 1 < c.names.length; k++) {
    const d = Math.max(c.durationS[k], 0), meta = Math.max(c.metaS[k] ?? 0, 0)
    const delta = meta - d
    if (meta > 0 && Math.abs(delta) > SYNC_TOLERANCE_S) out.push([c.names[k], delta])
  }
  return out
}

/** chapters.desync_notice (no `where`). */
export function desyncNotice(bad: [string, number][]): string | null {
  if (!bad.length) return null
  if (bad.length === 1) {
    const [p, d] = bad[0]
    return `${base(p)} carries ${pyFixed(Math.abs(d), 1)} s ${d > 0 ? 'more' : 'less'} telemetry than video — timing after that chapter may not line up with the picture`
  }
  return `${bad.length} chapters carry more or less telemetry than video (${shown(bad.map(([p]) => base(p)))}) — timing may not line up with the picture`
}

/** data_quality._split_skips: (between two loaded chapters or unplaceable, at either end). */
function splitSkips(skipped: readonly string[], loaded: readonly string[]): [string[], string[]] {
  const places = skipPlaces(skipped, loaded)
  const end = (p: string) => places.has(p) && places.get(p) !== 'gap'
  return [skipped.filter((p) => !end(p)), skipped.filter(end)]
}

/** data_quality.break_in_series_parts */
export function breakInSeriesParts(skipped: readonly string[], reasons: Reasons, loaded: readonly string[], desynced: number): [string, string] | null {
  const bits: [string, string][] = []
  const unread = unreadParts(splitSkips(skipped, loaded)[0], reasons, loaded)
  if (unread) bits.push(unread)
  if (desynced) {
    const n = desynced
    bits.push([`${n} chapter${n === 1 ? '' : 's'}`, ` carr${n === 1 ? 'ies' : 'y'} more or less telemetry than video, so the timing after it stops matching the picture`])
  }
  if (!bits.length) return null
  return [bits[0][0], bits[0][1] + bits.slice(1).map(([c, r]) => `; ${c}${r}`).join('')]
}

/** data_quality.unread_end_parts */
export function unreadEndParts(skipped: readonly string[], reasons: Reasons, loaded: readonly string[]): [string, string] | null {
  return unreadParts(splitSkips(skipped, loaded)[1], reasons, loaded)
}

/** What a Session carries of it (Session.chapterTrust): the skipped chapters with their reasons,
 *  the chained names, and how many chained chapters are desynced. */
export interface ChapterTrust { skipped: [string, Skip][]; loaded: string[]; desynced: number }

/** stats_trust.TrustSection.refresh's two rows, Break in series then Chapter not read: [term, count, rest]. */
export function chapterTrustRows(c: ChapterTrust): [string, string, string][] {
  const skipped = c.skipped.map(([p]) => p), reasons = new Map(c.skipped)
  const out: [string, string, string][] = []
  const broke = breakInSeriesParts(skipped, reasons, c.loaded, c.desynced)
  if (broke) out.push(['Break in series', broke[0], `${broke[1]} — compare times across it with that in mind`])
  const ends = unreadEndParts(skipped, reasons, c.loaded)
  if (ends) out.push(['Chapter not read', ends[0], ends[1]])
  return out
}
