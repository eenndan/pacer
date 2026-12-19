// Personal bests per track (WEB-20): the best clean lap ever, with its date and session id.
// Only NAMED tracks keep a PB: an unknown track's line is a heuristic that can move between
// two sessions of the same circuit, so a "PB" there could compare different laps.

import type { Session } from '../contracts'
import { get, write } from './db'

export interface PbRecord {
  track: string
  timeS: number
  date: number
  sessionId: string
}

/** What the summary strip prints: a badge, or the standing PB and how far off it this session is. */
export type PbView = { kind: 'pb' } | { kind: 'behind'; bestS: number; gapS: number }

/** The session's best clean lap, null when it has none. */
export function cleanBest(session: Session): number | null {
  let best: number | null = null
  for (const l of session.laps) if (l.clean && l.valid && (best === null || l.timeS < best)) best = l.timeS
  return best
}

export async function updatePb(session: Session, sessionId: string, date: number): Promise<PbView | null> {
  const track = session.track.name
  const mine = cleanBest(session)
  if (!track || session.track.provisional || mine === null) return null
  const prior = await get<PbRecord>('pbs', track)
  if (!prior || mine < prior.timeS || prior.sessionId === sessionId) {
    if (!prior || prior.timeS !== mine || prior.sessionId !== sessionId) {
      await write([{ store: 'pbs', put: { track, timeS: mine, date, sessionId } satisfies PbRecord }])
    }
    return { kind: 'pb' }
  }
  return { kind: 'behind', bestS: prior.timeS, gapS: mine - prior.timeS }
}
