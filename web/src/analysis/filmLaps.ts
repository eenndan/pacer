// SRV-48: which passes of the start line are looked for in the film (film.ts, video/film.ts), and what was found, as it is kept with the recording. Pure, no DOM.
import type { Session } from '../contracts'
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

export const filmOf = (s: Session): string => [...s.track.line, s.t.length].map((v) => +v.toFixed(3)).join()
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
