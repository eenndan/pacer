// What a shared session says about its laps (WEB-109), made from the open recording; counted.ts counts them. Pure, no DOM.

import type { Lap, Session } from '../contracts'
import type { SessionLap, SessionLaps } from './contracts'
import { traceOfLap } from './fromSession'
import { sectorsOf } from './maths'

const ms = (s: number) => Math.round(s * 1000) / 1000

/** The valid laps as they were driven, with their thirds; null when there are not two. */
export function lapsOfSession(s: Session, best: Lap): SessionLaps | null {
  const laps = s.laps.filter((l) => l.valid).map((l): SessionLap => {
    const trace = traceOfLap(s, l)
    return { n: l.n, timeS: ms(l.timeS), ...(trace ? { sectorsS: sectorsOf(trace) } : {}), ...(l.clean ? {} : { off: true }) }
  })
  return laps.length > 1 ? { bestN: best.n, laps } : null
}
