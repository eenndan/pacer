// SRV-48: which passes of the start line are looked for in the film (film.ts, video/film.ts), and what was found, as it is kept with the recording. Pure, no DOM.
import type { Session } from '../contracts'
import { filmSpan } from './beside'
import type { Steady } from './steady'

/** The passes as GPS has them, s of the telemetry: with the drift taken out where that could be had (it knows those the positions had missed too), else as measured. */
export interface Passes { t: number[]; /** Passes of one number follow each other, lap by lap. */ stint: number[]; /** s: how well each is known (steady.ts); 0: measured. */ sigma: number[] }
export interface FilmTimes extends Passes {
  /** The start line and the span of the recording that this is of: of another, it is nothing. */
  of: string
  /** s, the film's clock: when the kart was at one place at the line, the same on each pass; and whether the film may be believed there. */
  at: number[]; sure: boolean[]
  /** The driver looks at the laps by it. */
  on?: boolean
}

export const filmOf = (s: Session): string => [...s.track.line, s.t.length, ...(s.raw.logger?.film ? [s.raw.logger.film.at] : [])].map((v) => +v.toFixed(3)).join()
/** SRV-56: a film beside another logger's laps has some of the passes, maybe not all: those that are in it. A GoPro's: all. */
export function filmedOf(s: Session, media: readonly number[]): number[] {
  const [from, to] = filmSpan(s)
  return media.flatMap((t, i) => (!s.raw.logger || (t > from + 1 && t < to - 1) ? [i] : []))
}
/** How far a film that was laid by hand, at one crossing of the line, is off, s: where the film has that crossing among all the others, each of which is off in the log by as much as
 *  GPS is there and all together by next to nothing. null: it was not laid so, or the film is not sure of that crossing. */
export function offBy(s: Session, at: readonly number[], sure: readonly boolean[]): number | null {
  const mark = s.raw.logger?.film?.mark
  if (mark === undefined || !at.length) return null
  const i = at.reduce((a, t, k) => (Math.abs(t - mark) < Math.abs(at[a]! - mark) ? k : a), 0), by = at[i]! - mark
  return sure[i] && Math.abs(by) < 2 ? by : null
}
export function passesOf(s: Session, steady: Steady | null | undefined): Passes {
  if (steady?.times.length) return { t: [...steady.times], stint: [...steady.stint], sigma: [...steady.sigma] }
  const t: number[] = [], stint: number[] = []
  let run = -1
  for (const l of s.laps) {
    if (!l.valid) continue
    if (t.at(-1) !== l.startT) { t.push(l.startT); stint.push(++run) }
    t.push(l.endT); stint.push(run)
  }
  return { t, stint, sigma: t.map(() => 0) }
}
