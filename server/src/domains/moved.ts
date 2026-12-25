// What else changes when a lap comes, goes, is opened, closed, hidden or put into another class (laps/told.ts): a challenge's 'passed', say. A domain adds its
// function here, in one line. Each answers with pieces of the very batch; they come after the lap's own row was changed, which may be gone by then.
import type { Ctx } from '../ctx'
import type { Sql } from '../sql'
import { onLap } from './groups'
import type { LapAt } from './laps/told'
import { turns } from './talk/duels'

export const moved: ((c: Ctx, lap: LapAt) => Sql[])[] = [
  (c, lap) => onLap(c, lap.id),
  turns,
]
