// What "Learn this lap" asks of two laps before it can walk through them (WEB-120): that they go the same way round, and
// where the GPS was away. Pure, no DOM; check.mjs holds it. It runs in the corners' worker, on cornerWork.ts's figures.

import { lineOf, turned } from '../compare/align'
import type { Aligned } from '../compare/types'
import { compareMany, holesOf } from '../compare/work'
import type { Stretch } from './clipSync'
import type { LapTelemetry, Track } from './contracts'
import { type Compared, type Corner, comparedOf } from './learn'
import { offset } from './toSession'

export { holesOf, turned }
type Line = Track['outline']

export interface Walk {
  corners: Corner[]
  /** The lap ('a') against the reader's ('b'); against itself, where there is none to hold it to. */
  compared: Compared
  /** The lap goes round the other way than the track's outline: its corners are those of its own line then. */
  lapTurned: boolean
  /** The reader's lap goes round the other way than this one, so nothing is compared. */
  mineTurned: boolean
  /** Both on the lap's places, as all else here. */
  holes: { a: Stretch[]; b: Stretch[] }
  /** The reader's lap laid on this one, place by place (WEB-205); null: none to compare with. */
  b: Aligned | null
  /** What brings the reader's line onto this one: each is about its own middle. */
  offset: [number, number]
}
export function walkOf(a: LapTelemetry, b: LapTelemetry | null, outline: Line): Walk {
  const lapTurned = outline.length > 7 && turned(lineOf(a), outline), mineTurned = !!b && turned(lineOf(a), lineOf(b)), mine = mineTurned ? null : b
  const r = compareMany({ laps: [a, mine ?? a], ref: 0, outline: lapTurned ? [] : outline }), on = mine ? r.laps[1]! : null
  return { ...comparedOf(r, 1), lapTurned, mineTurned, holes: { a: [...r.spans[0]!.holes], b: mine ? r.spans[1]!.holes : [] }, b: on, offset: on ? offset(a, on.lap) : [0, 0] }
}
