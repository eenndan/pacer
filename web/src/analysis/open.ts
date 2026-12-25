// SRV-34: how far a lap's time is known. THE ONE SOURCE of the figure: the analysis (app/asGood.ts) and what goes with a posted lap (social/fromSession.ts,
// LapTrace.openMs) ask here, and nothing else measures it. Behind it is how far the recording's GPS wanders (wander.ts), by the lap's own
// stretch of it where that can be told. Pure, no DOM.
import type { Lap, Session } from '../contracts'
import { OPEN_MOST_MS } from '../social/contracts'
import { wanderLevel } from './wander'

/** Under this many ms the lap's order beside another is not known, by where its GPS put the start line; 0: no more than any clock leaves open. */
export const openMsOf = (s: Session, lap: Pick<Lap, 'n' | 'openMs'>): number => lap.openMs ?? Math.min(OPEN_MOST_MS, Math.round(1000 * wanderLevel(s, lap.n)))
