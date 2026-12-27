// SRV-103: whether chapters that a name joins are of one camera. Cameras count their recordings from 1, so two karts' cards hold a GX010070 each; chosen together from a phone's list,
// where no folder tells them apart, chapter 1 of one kart went on with chapter 2 of the other: two drivers' laps in one table, and not a word. Of two files by ONE name the larger was
// taken and the other dropped as silently. What tells: a camera that starts its next file goes on where and when it was.
import type { RawTelemetry } from '../contracts'

export interface End { /** The receiver's clock, ms. */ ms: number; lat: number; lon: number; /** m/s. */ v: number; /** From there to the end of the file, s. */ s: number }
export interface Ends { head: End | null; tail: End | null; durS: number }
type Read = Pick<RawTelemetry, 'mediaT' | 'lat' | 'lon' | 'speed' | 'fix' | 'chapterFirstIdx' | 'chapterMediaStartS' | 'chapterDurationS' | 'unlocked'> & { gpsMs: Float64Array; chapterMetaS?: Float64Array }

/** So many fixes with a lock: the middle one, for a lone fix may lie anywhere. */
const FIXES = 5
const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]!
/** Where and when the chapter `c` begins and ends, by its own clock; null where the sky was lost. */
export function endsOf(r: Read, c: number): Ends {
  const from = r.chapterFirstIdx[c]!, to = r.chapterFirstIdx[c + 1] ?? r.mediaT.length, at = r.chapterMediaStartS[c]!, durS = r.chapterMetaS?.[c] || r.chapterDurationS[c]!
  // 255: a camera that says it of a whole second at a time (demux/gpmf.ts), and its clock is a guess until then.
  const locked = (i: number): boolean => r.fix[i] === 255 ? !r.unlocked?.some(([a, b]) => r.mediaT[i]! >= a && r.mediaT[i]! < b) : r.fix[i]! >= 2
  const end = (i: number, way: 1 | -1): End | null => {
    const of: number[] = []
    for (; i >= from && i < to && of.length < FIXES; i += way) if (locked(i) && r.gpsMs[i]! > 0 && Number.isFinite(r.lat[i]) && Number.isFinite(r.mediaT[i])) of.push(i)
    if (of.length < FIXES) return null
    const t = mid(of.map((k) => r.mediaT[k]!)) - at
    return { ms: mid(of.map((k) => r.gpsMs[k]!)), lat: mid(of.map((k) => r.lat[k]!)), lon: mid(of.map((k) => r.lon[k]!)), v: mid(of.map((k) => r.speed[k]!)), s: way > 0 ? t : durS - t }
  }
  return { head: end(from, 1), tail: end(to - 1, -1), durS }
}

/** From one file to the next the clock goes on, to the second in which an older camera stamps it; where the sky was lost between, it may have been set right by the leap seconds, up to 18. */
const CLOCK_S = 5, LEAP_S = 25
/** Beside what the kart drives in the time between, at its speed and a little more: the middle one of five fixes with a lock is not as far out. */
const AWAY_M = 30, MORE = 5
/** Over more than this the place says nothing. */
const NEAR_S = 5
const metres = (a: End, b: End): number => Math.hypot((a.lat - b.lat) * 111_200, (a.lon - b.lon) * 111_200 * Math.cos((a.lat * Math.PI) / 180))
/** How badly `b` goes on from `a`, `step` chapters further by its name, in seconds or so; Infinity: it does not; null: nothing says. */
export function follows(a: Ends, b: Ends, step: number): number | null {
  if (!a.tail || !b.head) return null
  const clock = (b.head.ms - a.tail.ms) / 1000, gap = a.tail.s + b.head.s, off = Math.abs(clock - gap)
  // Files between them are missing. A camera cuts its files at one size, so that each is about as long as the one before.
  if (step > 1) return clock > gap + 0.8 * (step - 1) * a.durS && clock < gap + 1.25 * (step - 1) * a.durS + LEAP_S ? Math.abs(off - (step - 1) * a.durS) : Infinity
  if (off > (gap > NEAR_S ? LEAP_S : CLOCK_S)) return Infinity
  const away = metres(a.tail, b.head), can = AWAY_M + (Math.max(a.tail.v, b.head.v) + MORE) * gap
  return gap > NEAR_S ? off : away <= can ? off + away / can : Infinity
}
/** The same film twice: a second copy, or one that is not whole. To the digit: two karts may stand beside each other as both cameras start. */
export const twice = (a: Ends, b: Ends): boolean => !!a.head && !!b.head && a.head.ms === b.head.ms && a.head.lat === b.head.lat && a.head.lon === b.head.lon

/** Chapters, each with its number and its ends, dealt to the cameras they are of: each goes on from the last file of one it follows, or begins another. One that says nothing stays with
 *  the first that has none of its number, as if nobody had looked. */
export function dealt<T extends { n: number; ends: Ends | null }>(chapters: readonly T[]): T[][] {
  const out: T[][] = []
  for (const c of [...chapters].sort((a, b) => a.n - b.n)) {
    const at = out.flatMap((g) => {
      const last = g.at(-1)!, known = [...g].reverse().find((x) => x.ends?.tail)
      if (last.n >= c.n) return []
      const is = known && c.ends ? follows(known.ends!, c.ends, c.n - known.n) : null
      return is === Infinity ? [] : [{ g, is: is ?? 1e9, n: last.n }]
    }).sort((x, y) => x.is - y.is || y.n - x.n)[0]
    if (at) at.g.push(c)
    else out.push([c])
  }
  return out
}
/** Of one recording as it was read: whether its chapters are of more than one camera. `n`: their numbers. */
export const isMixed = (r: Read, n: readonly number[]): boolean => n.length > 1 && dealt(n.map((k, c) => ({ n: k, ends: endsOf(r, c) }))).length > 1
/** The same of one that was kept. */
export const wasMixed = (r: RawTelemetry): boolean => 'gpsMs' in r && isMixed(r as RawTelemetry & Read, r.chapterNames!.map((n) => Number(/^G[XHLP](\d\d)/i.exec(n)?.[1] ?? 0)))
