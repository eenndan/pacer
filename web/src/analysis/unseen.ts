// SRV-100: what of a recording gave no laps, and why, for the reader to know what is missing. A made-up hour whose GPS was lost for its last 18 minutes, and one whose last
// file had come only in part, showed 45 and 59 of 68 laps and not a word of the rest. Not the desktop's, which has only its quality strip for it.
import type { Lap, RawTelemetry, Session } from '../contracts'
import { longestStoppedS, MAX_STOPPED_S } from './laps'

/** Shorter than this no lap is missed for it: a receiver takes half a minute to find the sky. */
export const LONG_S = 60
/** A fix by itself in the middle of nothing is no sky. */
const RUN = 5
/** Nobody missed a lap while the camera stood in a garage: beside the stretch, within so long, the kart went at least so fast. */
const BESIDE_S = 20, DRIVES = 5
type Where = 'start' | 'middle' | 'end'
/** The stretches without a position that can be used, s: before the first, between two, after the last; where the kart was being driven. */
export function noSky(raw: RawTelemetry): [Where, number][] {
  const n = raw.mediaT.length, k = raw.chapterMediaStartS.length, end = k ? raw.chapterMediaStartS[k - 1]! + raw.chapterDurationS[k - 1]! : 0, out: [Where, number][] = []
  if (raw.logger || !n || !end) return out   // another logger's file has no fix, and no film to be longer than it
  // 255: a camera whose fixes do not say (demux/gpmf.ts).
  const good = (i: number): boolean => { const t = raw.mediaT[i]!; return Number.isFinite(t) && (raw.fix[i] === 255 ? !raw.unlocked?.some(([a, b]) => t >= a && t < b) : raw.fix[i]! >= 2) }
  const runs: [first: number, last: number][] = []
  for (let i = 0; i < n; i++) {
    if (!good(i)) continue
    const from = i
    while (i + 1 < n && good(i + 1) && raw.mediaT[i + 1]! - raw.mediaT[i]! < LONG_S) i++
    if (i - from + 1 >= RUN) runs.push([from, i])
  }
  const drives = (i: number, way: 1 | -1): boolean => { for (let j = i; j >= 0 && j < n && Math.abs(raw.mediaT[j]! - raw.mediaT[i]!) <= BESIDE_S; j += way) if (good(j) && raw.speed[j]! >= DRIVES) return true; return false }
  runs.forEach(([first, last], r) => {
    const was = runs[r - 1], from = was ? raw.mediaT[was[1]]! : 0, gap = raw.mediaT[first]! - from
    if (gap >= LONG_S && (drives(first, 1) || (was && drives(was[1], -1)))) out.push([was ? 'middle' : 'start', gap])
    if (r === runs.length - 1 && end - raw.mediaT[last]! >= LONG_S && drives(last, -1)) out.push(['end', end - raw.mediaT[last]!])
  })
  return out
}
const minutes = (s: number): string => { const m = Math.max(1, Math.round(s / 60)); return m === 1 ? 'minute' : `${m} minutes` }
const list = (n: readonly (number | string)[]): string => (n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : `${n[0]}`)

/** A line of each thing that is missing; none, as a rule. `late`: with a sky that was found late, too: a camera switched on at the grid has that often, and a line that
 *  stands over the laps for good is not for it. */
export function unseen(raw: RawTelemetry, laps: readonly Pick<Lap, 'n' | 'valid' | 'clean' | 'excludedBy'>[], late = true): string[] {
  const out: string[] = [], cut = raw.cutChapters ?? [], sky = noSky(raw).filter(([at]) => late || at !== 'start')
  if (cut.length) out.push(`${list(cut)} ${cut.length > 1 ? 'were' : 'was'} not copied whole, so laps are missing. Copy ${cut.length > 1 ? 'them' : 'it'} from the card again.`)
  // A part that was not copied has no sky either: that is said already.
  else for (const [at, s] of sky) out.push(at === 'middle' ? `No GPS for ${minutes(s) === 'minute' ? 'a minute' : minutes(s)} in the middle: any laps driven there are missing.` : `No GPS in the ${at === 'end' ? 'last' : 'first'} ${minutes(s)}: any laps driven there are missing.`)
  // With none that is whole the best is one of these, and they do count.
  if (laps.some((l) => l.valid) && !laps.some((l) => l.clean)) return [...out, 'No lap is without a gap in its GPS or its recording: these times are less certain.']
  for (const [by, why] of [['dropout', 'GPS dropped out'], ['missing-chapter', 'the missing part lies in it']] as const) {
    const of = laps.filter((l) => l.valid && l.excludedBy === by).map((l) => l.n)
    if (of.length) out.push(`${of.length > 4 ? `${of.length} laps` : `${of.length > 1 ? 'Laps' : 'Lap'} ${list(of)}`} ${of.length > 1 ? 'are' : 'is'} not counted: ${why}.`)
  }
  return out
}

/** Shorter than this it was a spin, or somebody in the way. */
const STOOD_S = 20
/** SRV-103: a lap with a stop in the pits is in no list, and its number was missing without a word: 1, 2, 3, 5. */
export function stops(s: Pick<Session, 't' | 'speed' | 'laps'>): string[] {
  const of = s.laps.flatMap((l) => { const a = l.startIdx, b = l.endIdx + 1, stop = l.valid ? 0 : longestStoppedS(s.t.subarray(a, b), s.speed.subarray(a, b)); return stop >= MAX_STOPPED_S ? [[l.n, stop] as const] : [] })
  if (!of.length) return []
  const [n, stop] = of[0]!, long = stop < STOOD_S ? `${Math.round(stop)} seconds` : stop < 90 ? `${Math.round(stop / 5) * 5} seconds` : minutes(stop)
  return [of.length > 1 ? `${of.length > 4 ? `${of.length} laps` : `Laps ${list(of.map(([k]) => k))}`} are not counted: you stopped, or nearly, in them.` : `Lap ${n} is not counted: you ${stop < STOOD_S ? 'all but stopped' : 'stopped'} for ${long}.`]
}
