// SRV-35: the laps by the crossings with the receiver's drift taken out (./steady.ts), as a Session to look at. Nothing is changed or kept: what is posted,
// saved or a best is read from the Session itself. A lap has the number it is known by; one that the positions missed has the number of the piece it lies
// in and a part, "14·1", so that no lap is called by two numbers. SRV-48: or by the film (Session.film), where it is sure of both ends of a lap; any other lap then has
// the one time it has without the film, and says so. Which time a lap shows is decided here and nowhere else. Pure, no DOM.
import type { Lap, Session } from '../contracts'
import { median } from './np'
import { summarize } from './stats'
import type { FilmTimes } from './filmLaps'
import type { Steady } from './steady'
import { passAt, wanderLevel } from './wander'

/** The first sample at or after `t`. */
function after(a: Float64Array, t: number): number {
  let lo = 0, hi = a.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m]! < t) lo = m + 1; else hi = m }
  return lo
}
/** What a time is off by, s, 19 times of 20: the model's sigma doubled, as it proved too small by half (docs/research/lap-crossing.md), and that twice. The model does not
 *  know how fast the GPS drifts, and where that is fast it says too little (at 5 m within 20 s it held 13 times of 20: SRV-42): so never under half of what is open without it. */
export const within = (s: Session, { sigma, stint }: Pick<Steady, 'sigma' | 'stint'>): number => Math.max(wanderLevel(s) / 2, 4 * median(Array.from(stint).flatMap((r, i) => (stint[i + 1] === r ? [Math.hypot(sigma[i]!, sigma[i + 1]!)] : []))))

export interface SteadyLaps { view: Session; /** The laps the positions had missed, by number. */ found: ReadonlySet<number>; withinS: number; /** Laps timed by the film. */ filmed: number }
/** What a lap by the film is off by, s, 19 times of 20: docs/research/lap-film.md. */
export const FILM_S = 0.1
export function steadyLaps(s: Session, film?: FilmTimes): SteadyLaps | null {
  const st: Pick<Steady, 'times' | 'stint' | 'sigma'> | null | undefined = film ? { times: Float64Array.from(film.t), stint: Int32Array.from(film.stint), sigma: Float64Array.from(film.sigma) } : s.steady
  if (!st) return null
  const { times, stint } = st, found = new Set<number>(), withinS = within(s, st), estimate = withinS < 0.1 ? 2 : 1, laps: Lap[] = [], drifts = !film || wanderLevel(s) > 0
  let filmed = 0
  const own = new Map<number, Lap>()
  for (const l of s.laps) { const a = passAt(st, l.startT); if (a >= 0 && passAt(st, l.endT) === a + 1 && stint[a] === stint[a + 1]) own.set(a, l) }
  const taken = new Set([...own.values()].map((l) => l.n)), parts = new Map<number, number>()
  /** Between the fixes either side of `t`. */
  const at = (of: Float64Array | Float32Array, t: number, by = s.t): number => { const i = Math.min(by.length - 1, Math.max(1, after(by, t))), a = by[i - 1]!, b = by[i]!; return of[i - 1]! + ((of[i]! - of[i - 1]!) * (t - a)) / (b - a || 1) }
  for (let i = 0; i + 1 < times.length; i++) {
    if (stint[i] !== stint[i + 1]) continue
    const was = own.get(i), sure = !!film?.sure[i] && !!film.sure[i + 1]
    if (sure) filmed++
    if (film && !sure && was?.valid && !drifts) { laps.push({ ...was, timeS: +was.timeS.toFixed(2), by: 'gps', dp: 2 }); continue }   // as measured, and as printed
    const lasts = sure ? +(film!.at[i + 1]! - film!.at[i]!).toFixed(2) : 0, startT = sure ? at(s.t, film!.at[i]!, s.mediaT) : times[i]!, endT = sure ? startT + lasts : times[i + 1]!, mid = (times[i]! + times[i + 1]!) / 2, startIdx = after(s.t, startT), endIdx = after(s.t, endT)
    // to the thousandth and no further: the table's gaps are of the times as printed
    const is = { startT, endT, timeS: sure ? lasts : +(endT - startT).toFixed(estimate), startMediaT: sure ? film!.at[i]! : at(s.mediaT, startT), endMediaT: sure ? film!.at[i + 1]! : at(s.mediaT, endT), startIdx, endIdx, distanceM: at(s.dist, endT) - at(s.dist, startT), valid: true, ...(film ? { by: sure ? 'film' as const : 'drift' as const, dp: sure ? 2 as const : estimate as 1 | 2 } : {}) }
    // The checks of the laps are the positions' (a dropout, another line driven): they stand. One they had wrong as a lap is found here.
    if (was?.valid) { laps.push({ ...is, n: was.n, clean: was.clean, ...(was.excludedBy ? { excludedBy: was.excludedBy } : {}), ...(was.offLine ? { offLine: true } : {}), ...(was.unsure ? { unsure: true } : {}) }); continue }
    if (was?.hand || was?.back || s.laps.some((l) => (l.hand || l.back) && l.startT <= mid && mid < l.endT)) continue   // SRV-100: out by the driver's word, whatever times it
    const piece = was ?? s.laps.find((l) => l.startT <= mid && mid < l.endT) ?? s.laps.at(-1)
    if (!piece) continue
    const k = (parts.get(piece.n) ?? 0) + 1, whole = !!was || (k === 1 && !taken.has(piece.n) && !(i + 2 < times.length && (times[i + 1]! + times[i + 2]!) / 2 < piece.endT)), n = whole ? piece.n : Math.round(100 * piece.n + k) / 100
    parts.set(piece.n, k)
    found.add(n)
    laps.push({ ...is, n, clean: false, ...(whole ? {} : { label: `${piece.n}·${k}` }) })
  }
  if (!laps.length) return null
  const as = <T>(value: T) => ({ value, enumerable: true })
  // The ends of each, as the core gives them for the measured laps (Session.lapEdges); no gap along the lap comes of them (./delta.ts), and no ideal lap.
  const edges = Float64Array.from(laps.flatMap((l) => [s.dist[l.startIdx]! - at(s.dist, l.startT), at(s.dist, l.endT) - s.dist[l.endIdx - 1]!, at(s.speed, l.startT), at(s.speed, l.endT)]))
  return { view: Object.create(s, { laps: as(laps), summary: as(summarize(laps)), estimate: as(film ? 2 : estimate), lapEdges: as(edges), ideal: as(undefined) }) as Session, found, withinS, filmed }
}

/** SRV-37: the quickest of the laps found, where its time is before the best's by what is printed: it is never the best, as it is known less surely, and said. */
export function quickerFound({ view, found }: SteadyLaps): Lap | null {
  const best = view.summary.fastestS, d = view.laps.find((l) => l.n === view.summary.fastestN)?.dp ?? view.estimate ?? 1
  if (best === null) return null
  const l = view.laps.filter((x) => found.has(x.n)).sort((a, b) => a.timeS - b.timeS)[0]
  return l && Number(l.timeS.toFixed(d)) < Number(best.toFixed(d)) ? l : null
}
