// SRV-100: what of a recording gave no laps, and why, for the reader to know what is missing. A made-up hour whose GPS was lost for its last 18 minutes, and one whose last
// file had come only in part, showed 45 and 59 of 68 laps and not a word of the rest. Not the desktop's, which has only its quality strip for it.
import type { Lap, RawTelemetry, Session, TimingQuality } from '../contracts'
import { joinedOf } from './joined'
import { LAP_DIST_BAND_HI, LAP_DIST_BAND_LO, longestStoppedS, MAX_STOPPED_S } from './laps'
import { median } from './np'
import { degraded, lowGps } from './timing'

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
/** "laps 2 to 7", "laps 2, 3 and 5 to 8": as they are, and how many where that is a long list. */
export function lapsOf(of: readonly number[]): string {
  const n = [...of].sort((a, b) => a - b), runs: number[][] = []
  for (const k of n) if (runs.at(-1)?.at(-1) === k - 1) runs.at(-1)!.push(k); else runs.push([k])
  const all = runs.flatMap((r) => (r.length > 2 ? [`${r[0]} to ${r.at(-1)}`] : r.map(String)))
  return n.length === 1 ? `lap ${n[0]}` : all.length > 5 ? `${n.length} laps` : `laps ${list(all)}`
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
  const of = s.laps.flatMap((l) => { const a = l.startIdx, b = l.endIdx + 1, stop = l.valid || l.hand ? 0 : longestStoppedS(s.t.subarray(a, b), s.speed.subarray(a, b)); return stop >= MAX_STOPPED_S ? [[l.n, stop] as const] : [] })
  if (!of.length) return []
  const [n, stop] = of[0]!, long = stop < STOOD_S ? `${Math.round(stop)} seconds` : stop < 90 ? `${Math.round(stop / 5) * 5} seconds` : minutes(stop)
  return [of.length > 1 ? `${of.length > 4 ? `${of.length} laps` : `Laps ${list(of.map(([k]) => k))}`} are not counted: you stopped, or nearly, in them.` : `Lap ${n} is not counted: you ${stop < STOOD_S ? 'all but stopped' : 'stopped'} for ${long}.`]
}

/** Its laps are not twice as long as each other, nor nearly as long: one figure for all of them. */
const ALIKE = 1.25, QUICK = 0.7, LOST_S = 5
/** SRV-100: laps that are out for being unlike the others were left out without a word: five of eleven where it began to rain, the quickest where it dried, those that GPS took another way or was lost in. */
export function unalike(s: Pick<Session, 't' | 'speed' | 'laps'> & { raw?: Pick<RawTelemetry, 'absentChapters' | 'cutChapters'> }): string[] {
  const of = s.laps.filter((l) => l.valid), several = new Set(joinedOf(s.laps).map((j) => j.n))
  if (of.length < 3) return []
  const usualS = median(of.map((l) => l.timeS)), usualM = median(of.map((l) => l.distanceM)), slow: Lap[] = [], quick: Lap[] = [], astray: Lap[] = [], lost: Lap[] = []
  const inPart = s.raw?.absentChapters?.length || s.raw?.cutChapters?.length
  for (const [k, l] of s.laps.entries()) {
    if (l.valid || l.hand || l.back || several.has(l.n) || longestStoppedS(s.t.subarray(l.startIdx, l.endIdx + 1), s.speed.subarray(l.startIdx, l.endIdx + 1)) >= MAX_STOPPED_S) continue
    const m = l.distanceM / usualM, t = l.timeS / usualS
    if (m >= LAP_DIST_BAND_LO && m <= LAP_DIST_BAND_HI && t > 1.3) slow.push(l)
    else if (m >= LAP_DIST_BAND_LO && m <= LAP_DIST_BAND_HI && t < QUICK) quick.push(l)
    // A lap by its time, and another way round by its metres: the first and the last, to and from the pits, are neither.
    else if (t > 0.8 && t < 1.25 && (m < LAP_DIST_BAND_LO || m > LAP_DIST_BAND_HI)) astray.push(l)
    else if (k && k < s.laps.length - 1 && !inPart && longestHoleS(s, l) >= LOST_S && longestHoleS(s, l) < LONG_S) lost.push(l)   // longer: `noSky`
  }
  const named = (l: readonly Lap[]): string => { const n = l.map((x) => x.n); return n.length === 1 ? `Lap ${n[0]} is` : `Laps ${n.length > 2 && n.at(-1)! - n[0]! === n.length - 1 ? `${n[0]} to ${n.at(-1)}` : n.length > 5 ? `${n.slice(0, 4).join(', ')} and ${n.length - 4} more` : list(n)} are` }
  const out: string[] = []
  if (slow.length) { const all = slow.map((l) => l.timeS / usualS), k = median(all), a = Math.min(...all), b = Math.max(...all); out.push(`${named(slow)} not counted: ${slow.length > 1 ? 'they took' : 'it took'} ${b > ALIKE * a ? `${a.toFixed(1)} to ${b.toFixed(1)} times` : k > 1.75 && k < 2.25 ? 'about twice' : `${k.toFixed(1)} times`} as long as your others, ${slow.length === 1 && slow[0] === s.laps[0] ? 'as on the way to the grid, or to warm up' : 'as in the rain or behind somebody'}.`) }
  if (quick.length) out.push(`${named(quick)} not counted, though ${quick.length > 1 ? 'they were' : 'it was'} much quicker than your others, as when a wet track dries: your best may be ${quick.length > 1 ? 'among them' : 'that one'}.`)
  if (lost.length) out.push(`${named(lost)} not counted: GPS was lost in ${lost.length > 1 ? 'them' : 'it'} for ${Math.round(Math.max(...lost.map((l) => longestHoleS(s, l))))} seconds${lost.length > 1 ? ' or less' : ''}.`)
  if (astray.length) out.push(`${named(astray)} not counted: ${astray.length > 1 ? 'they' : 'it'} went another way than your others, or GPS did.`)
  return out
}

/** SRV-103: what changed while one drove, and of which laps the page is therefore, a line of each; `others`: those that can be looked at instead. None, as a rule. */
export function daySays(s: Pick<Session, 'laps' | 'days'>): { says: string; others: number[] }[] {
  const back = s.laps.filter((l) => l.back).map((l) => l.n), out: { says: string; others: number[] }[] = []
  if (back.length) out.push({ says: `${up(lapsOf(back))} ${back.length > 1 ? 'are' : 'is'} not counted: you drove the other way round in ${back.length > 1 ? 'them' : 'it'}, and that is another track.`, others: back })
  if (!s.days) return out
  const { changes, of, rest } = s.days, [one, two] = changes, by = (v: number): string => `${(v = Math.abs(v)) < 1 ? v.toFixed(2) : v.toFixed(1)} s`, way = (v: number): string => (v < 0 ? 'quicker' : 'slower'), whole = changes.reduce((t, c) => t + c.byS, 0)
  const each = (c: (typeof changes)[number]): string => `From lap ${c.n} on you ${c.road ? `took another road at one place${Math.abs(c.byS) >= 0.3 ? `, and were about ${by(c.byS)} ${way(c.byS)}` : ''}` : `were about ${by(c.byS)} ${way(c.byS)} a lap, as when ${c.byS >= 0 ? 'it rains' : c.n <= 5 ? 'tyres and brakes have warmed up, or a wet track dries' : 'a wet track dries'}`}.`
  // Out and back again: the laps between are the others, or the ones the page is of.
  const shower = changes.length === 2 && !one!.road && !two!.road && rest.length === 1 && Math.sign(one!.byS) !== Math.sign(two!.byS), mid = shower ? [of, rest[0]!].find((k) => k.includes(one!.n))! : []
  const what = shower ? `In ${lapsOf(mid)} you were about ${by(one!.byS)} ${way(one!.byS)} a lap${one!.byS > 0 ? ', as in a shower' : ''}.`
    : changes.length > 1 && changes.every((c) => !c.road && Math.sign(c.byS) === Math.sign(one!.byS)) ? `Your laps got ${way(whole)} and ${way(whole)}, ${by(whole)} in all, as when ${whole < 0 ? 'a wet track dries' : 'it begins to rain'}.`
    : changes.length > 3 ? `Your laps changed ${changes.length} times by several seconds, or went another road.` : changes.map(each).join(' ')
  out.push({ says: `${what} Corners and advice are from ${lapsOf(of)} alone.`, others: rest.length === 1 ? rest[0]! : [] })
  return out
}
/** No GoPro had GPS before. */
const CAMERA_MS = Date.UTC(2016, 0)
/** Its day cannot be the one that its clock says. */
export const clockSays = (s: Pick<Session, 'wrongClock'>): string[] => (s.wrongClock ? [`The clock in this recording says ${new Date(s.wrongClock).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}${s.wrongClock < CAMERA_MS ? ', which cannot be' : ': by the clock of this device that is still to come'}. It is kept under the day of its file.`] : [])
const up = (t: string): string => t[0]!.toUpperCase() + t.slice(1)

const longestHoleS = (s: Pick<Session, 't'>, l: Lap): number => { let max = 0; for (let i = l.startIdx + 1; i <= l.endIdx; i++) max = Math.max(max, s.t[i]! - s.t[i - 1]!); return max }

/** In so many of the laps, no fewer than these, and at places so near each other (shares of a lap), it is a roof and no chance. */
const MOST = 0.8, PLACE = 0.1, HOLE_S = 1, ROOFED = 4
/** SRV-100: no lap is whole, because GPS drops out at one place in each: under a bridge, in a hall. Their times are right where they begin in the open (0.05 s on made-up drives), and "less certain" was all that was
 *  said of them. '': it is not so. */
export function roofed(s: Pick<Session, 't' | 'dist' | 'laps' | 'summary'> & { timing?: TimingQuality; track?: Pick<Session['track'], 'name'> }): string {
  const of = s.laps.filter((l) => l.valid), at: number[] = []
  if (of.length < ROOFED || of.some((l) => l.clean)) return ''
  for (const l of of) for (let i = l.startIdx + 1; i <= l.endIdx; i++) if (s.t[i]! - s.t[i - 1]! >= HOLE_S) { at.push((s.dist[i - 1]! - s.dist[l.startIdx]!) / l.distanceM); break }
  if (at.length < MOST * of.length) return ''
  const mid = median(at), near = at.filter((v) => Math.abs(v - mid) < PLACE).length
  if (near < MOST * of.length) return ''
  const best = of.find((l) => l.n === s.summary.fastestN)
  return `GPS drops out at one place in ${near < of.length ? 'nearly ' : ''}every lap, as under a bridge or in a hall. ${best && !best.unsure ? (s.timing?.media ? 'They go into no best times.' : 'The lap times hold, but go into no best times.')
    : 'Laps begin right beside it, so their times may be half a second off' + (s.track?.name ? ': do not count on them.' : '. Let them begin on another straight.')}`
}

/** What there is to say of the clock and the sky as a whole. Under a roof (`roof`: said already) the sky is no news; a clock that is coarse still is. */
export const weakly = (q: TimingQuality, roof: string): string => (!degraded(q) ? '' : lowGps(q) && !roof ? 'GPS was weak here: times are less certain'
  : q.logger ? 'Estimated timing' : q.media ? 'This camera’s lap times may be up to 0.15 s off' : '')
