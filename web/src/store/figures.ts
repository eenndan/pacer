// WEB-179: what the library says of a recording's laps beside their times, read off its Session while that is at hand and kept with its record: a
// Session is let go of after a few more recordings (sessions.ts `uncache`), the record is not.

import { degraded } from '../analysis/timing'
import type { Session } from '../contracts'
import { cleanBest } from './pbs'
import type { Sum } from './sessions'

export function figuresOf(s: Session): Sum {
  const turn = (s.corners?.list ?? []).reduce((a, c) => a + (c.direction === 'left' ? c.turnDeg : -c.turnDeg), 0)
  return { idealS: s.ideal?.totalS ?? null, trust: s.timing && degraded(s.timing) ? 'estimated' : s.summary.fastestS !== null && cleanBest(s) === null ? 'dropout' : '', way: Math.abs(turn) < 180 ? 0 : Math.sign(turn) }
}
