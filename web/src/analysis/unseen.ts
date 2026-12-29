// SRV-100: what of a recording gave no laps, and why, for the reader to know what is missing. A made-up hour whose GPS was lost for its last 18 minutes, and one whose last
// file had come only in part, showed 45 and 59 of 68 laps and not a word of the rest. Not the desktop's, which has only its quality strip for it.
import type { Lap, RawTelemetry, Session } from '../contracts'
import { joinedOf } from './joined'
import { LAP_DIST_BAND_HI, LAP_DIST_BAND_LO, longestStoppedS, MAX_STOPPED_S } from './laps'
import { median } from './np'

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
export function unseen(raw: RawTelemetry, laps: readonly Pick<Lap, 'n' | 'valid' | 'clean' | 'excludedBy'>[], late = true, roof = ''): string[] {
  const out: string[] = [], cut = raw.cutChapters ?? [], sky = noSky(raw).filter(([at]) => late || at !== 'start')
  if (cut.length) out.push(`${list(cut)} ${cut.length > 1 ? 'were' : 'was'} not copied whole, so laps are missing. Copy ${cut.length > 1 ? 'them' : 'it'} from the card again.`)
  // A part that was not copied has no sky either: that is said already.
  else for (const [at, s] of sky) out.push(at === 'middle' ? `No GPS for ${minutes(s) === 'minute' ? 'a minute' : minutes(s)} in the middle: any laps driven there are missing.` : `No GPS in the ${at === 'end' ? 'last' : 'first'} ${minutes(s)}: any laps driven there are missing.`)
  // With none that is whole the best is one of these, and they do count.
  if (laps.some((l) => l.valid) && !laps.some((l) => l.clean)) return [...out, roof || 'No lap is without a gap in its GPS or its recording: these times are less certain.']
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

/** SRV-100: laps that are out for being unlike the others were left out without a word: five of eleven where it began to rain, and those that GPS took another way. */
export function unalike(s: Pick<Session, 't' | 'speed' | 'laps'>): string[] {
  const of = s.laps.filter((l) => l.valid), several = new Set(joinedOf(s.laps).map((j) => j.n))
  if (of.length < 3) return []
  const usualS = median(of.map((l) => l.timeS)), usualM = median(of.map((l) => l.distanceM)), slow: Lap[] = [], astray: Lap[] = []
  for (const l of s.laps) {
    if (l.valid || several.has(l.n) || longestStoppedS(s.t.subarray(l.startIdx, l.endIdx + 1), s.speed.subarray(l.startIdx, l.endIdx + 1)) >= MAX_STOPPED_S) continue
    const m = l.distanceM / usualM, t = l.timeS / usualS
    if (m >= LAP_DIST_BAND_LO && m <= LAP_DIST_BAND_HI && t > 1.3) slow.push(l)
    // A lap by its time, and another way round by its metres: the first and the last, to and from the pits, are neither.
    else if (t > 0.8 && t < 1.25 && (m < LAP_DIST_BAND_LO || m > LAP_DIST_BAND_HI)) astray.push(l)
  }
  const named = (l: readonly Lap[]): string => { const n = l.map((x) => x.n); return n.length === 1 ? `Lap ${n[0]} is` : `Laps ${n.length > 2 && n.at(-1)! - n[0]! === n.length - 1 ? `${n[0]} to ${n.at(-1)}` : n.length > 4 ? `${n.slice(0, 4).join(', ')} and ${n.length - 4} more` : list(n)} are` }
  const out: string[] = []
  if (slow.length) { const k = median(slow.map((l) => l.timeS)) / usualS; out.push(`${named(slow)} not counted: ${slow.length > 1 ? 'they took' : 'it took'} ${k > 1.75 && k < 2.25 ? 'about twice' : `${k.toFixed(1)} times`} as long as your others, as in the rain or behind somebody.`) }
  if (astray.length) out.push(`${named(astray)} not counted: ${astray.length > 1 ? 'they' : 'it'} went another way than your others, or GPS did.`)
  return out
}

/** In so many of the laps, and at places so near each other (shares of a lap), it is a roof and no chance. */
const MOST = 0.8, PLACE = 0.12, HOLE_S = 1
/** SRV-100: no lap is whole, because GPS drops out at one place in each: under a bridge, in a hall. Their times are right where they begin in the open (0.05 s on made-up drives), and "less certain" was all that was
 *  said of them. '': it is not so. */
export function roofed(s: Pick<Session, 't' | 'dist' | 'laps' | 'summary'>): string {
  const of = s.laps.filter((l) => l.valid), at: number[] = []
  if (of.length < 3 || of.some((l) => l.clean)) return ''
  for (const l of of) for (let i = l.startIdx + 1; i <= l.endIdx; i++) if (s.t[i]! - s.t[i - 1]! >= HOLE_S) { at.push((s.dist[i - 1]! - s.dist[l.startIdx]!) / l.distanceM); break }
  if (at.length < MOST * of.length) return ''
  const mid = median(at)
  if (at.filter((v) => Math.abs(v - mid) < PLACE).length < MOST * of.length) return ''
  const best = of.find((l) => l.n === s.summary.fastestN)
  return `GPS drops out at one place in every lap, as under a bridge or in a hall. ${best && !best.unsure ? 'The lap times hold, but go into no best times.'
    : 'Laps begin right beside it, so their times may be half a second off. Let them begin on another straight.'}`
}
