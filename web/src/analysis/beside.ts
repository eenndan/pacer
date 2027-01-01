// A film beside another logger's file (SRV-41). The Session keeps the log's own clock, laps and all; where the film lies on it is in the chapter tables
// alone, `raw.chapterMediaStartS` and `chapterDurationS`, which every player, clip and comparison goes by. So it may begin before the log does (below 0),
// or end before the last lap: a lap that is not all in it has no film.
import type { ChapterFile, Lap, RawTelemetry, Session } from '../contracts'

/** SRV-100: recordings opened from what is kept of them, whose files this browser cannot reach: a phone's never keeps a link to one. By `raw`, which every view of a
 *  Session shares, and which is written down nowhere: the next opening may have the film. */
const away = new WeakSet<RawTelemetry>()
export const filmAway = (s: Session): boolean => away.has(s.raw)
export const setAway = (s: Session, is: boolean): void => void (is ? away.add(s.raw) : away.delete(s.raw))
/** Laps with no film to show: another logger's, or a film that is not at hand. */
export const filmless = (s: Session): boolean => filmAway(s) || (!!s.raw.logger && !s.raw.logger.film)
/** Where the film begins and ends on the laps' clock; a GoPro's: all of it. */
export function filmSpan({ raw: { chapterMediaStartS: st, chapterDurationS: d } }: Session): [number, number] {
  return [st[0] ?? 0, (st[st.length - 1] ?? 0) + (d[d.length - 1] ?? Infinity)]
}
/** All of the lap is in the film. Of a GoPro's always: its laps come out of the film's own file. */
export function covers(s: Session, l: Pick<Lap, 'startMediaT' | 'endMediaT'> | undefined): boolean {
  if (filmAway(s)) return false
  if (!s.raw.logger) return true
  const [from, to] = filmSpan(s)
  return !!s.raw.logger.film && !!l && l.startMediaT >= from && l.endMediaT <= to
}
/** Up to where a clip of lap `l` may run: short of the film's last frame, past which a player ends with none to stop on; to its own end where it is drawn. */
export const clipEnd = (s: Session, l: Lap | undefined): number => (s.raw.logger && !covers(s, l) ? Infinity : filmSpan(s)[1] - 0.1)

/** The log's own tables: what the laps are worked out by, film or none. */
export function bare(raw: RawTelemetry): RawTelemetry {
  if (!raw.logger?.film) return raw
  const { film: _, ...logger } = raw.logger
  return { ...raw, logger, chapterMediaStartS: Float64Array.of(0), chapterDurationS: Float64Array.of(raw.t[raw.t.length - 1] ?? 0) }
}
/** The film laid at `at` on the log's clock, onto the Session that is open. `lens`: its files' lengths, one after the other. */
export function lay(s: Session, at: number, by: 'hand' | 'clocks', lens: ArrayLike<number>, mark?: number, on?: number): void {
  const starts = new Float64Array(lens.length)
  for (let k = 0, t = at; k < lens.length; k++) { starts[k] = t; t += lens[k]! }
  s.raw = { ...s.raw, chapterMediaStartS: starts, chapterDurationS: Float64Array.from(lens), logger: { ...s.raw.logger!, film: { at, by, ...(mark === undefined ? {} : { mark }), ...(on === undefined ? {} : { on }) } } }
}
type Film = NonNullable<NonNullable<RawTelemetry['logger']>['film']>
/** SRV-103: this Session, or one like it with its film where it was put by hand since. */
export function laid(s: Session, film?: Film): Session {
  if (!film?.on || !s.raw.logger?.film || film.on <= (s.raw.logger.film.on ?? 0)) return s
  const to = { ...s }
  lay(to, film.at, film.by, s.raw.chapterDurationS, film.mark, film.on)
  return to
}
/** A log's files as they are kept, itself first, to those that are played: the film's, each with the log it is beside. A film that is no longer there: the log
 *  alone, and the Session without one. */
export function bind(files: ChapterFile[], s: Session): ChapterFile[] {
  const [log, ...film] = files
  if (!s.raw.logger?.film || !log || log.of) return files
  if (film.length === s.raw.chapterMediaStartS.length) return film.map((f) => ({ ...f, of: log }))
  s.raw = bare(s.raw)
  return [log]
}

/** When the kart moves off, s of the log: after the last standstill before its first lap, or the first one. null: it is moving from the start. */
export function movesOff(s: Session): number | null {
  const v = s.speed, t = s.t, first = s.laps.find((l) => l.valid)?.startT ?? Infinity
  let found: number | null = null
  for (let i = 0, still = NaN, last = 0; i < v.length; i++) {
    if (v[i]! < 0.8) { if (!(still >= 0)) still = t[i]!; last = i; continue }
    if (v[i]! < 2.5) continue
    // It stood for three seconds, and is still going two seconds on.
    if (still >= 0 && t[last]! - still >= 3) {
      let j = i
      while (j < v.length && t[j]! < t[i]! + 2 && v[j]! > 1.5) j++
      if (j < v.length && t[j]! >= t[i]! + 2 && (found === null || t[last]! < first)) found = s.mediaT[last]!
    }
    still = NaN
  }
  return found
}

/** Where the clocks put the film: its place on the log's clock, or null where they do not make the two meet. `madeS`: what the camera wrote, seconds since
 *  1904. A phone writes Greenwich's time, a camera often the time on its own wall; and some write it when they stop. The first of them that lies within
 *  the log is taken, most of the film's length at least. */
export function byClocks(madeS: number | null, lenS: number, logMs: number | undefined, logS: number, zoneMin: (ms: number) => number): number | null {
  if (!madeS || logMs === undefined || !(lenS > 0)) return null
  const utc = (madeS - 2_082_844_800) * 1000, wall = utc - zoneMin(utc) * 60_000
  if (utc < Date.UTC(2005, 0, 1)) return null
  let best: number | null = null, most = 0.5 * Math.min(lenS, logS)
  for (const ms of [utc, wall, utc - lenS * 1000, wall - lenS * 1000]) {
    const at = (ms - logMs) / 1000, both = Math.min(at + lenS, logS) - Math.max(at, 0)
    if (both > most * 1.02) { best = at; most = both }
  }
  return best
}
