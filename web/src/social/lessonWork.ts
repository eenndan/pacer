// What "Learn this lap" asks of two laps before it can walk through them (WEB-120): that they go the same way round, and
// where the GPS was away. Pure, no DOM; check.mjs holds it. It runs in the corners' worker, on cornerWork.ts's figures.

import type { LapTelemetry, LapTrace, Track } from './contracts'
import { compareLaps } from './cornerWork'
import type { Stretch } from './clipSync'
import type { Compared, Corner } from './learn'
import { apart } from './sameTrack'
import { offset } from './toSession'

type Line = Track['outline']
const lineOf = (l: LapTrace): Line => l.x.slice(0, -1).map((x, i) => [x, l.y[i]!])
/** One line is the other driven the other way round: turned about, it fits much better than as it is. */
export function turned(a: Line, b: Line): boolean {
  const of = (outline: Line) => ({ name: '', lengthM: 0, outline })
  return 2 * apart(of(a), of([...b].reverse())) < apart(of(a), of(b))
}

const GAP_S = 0.35        // analysis/laps.ts GAP_TIME_S: what the app calls a dropout inside a lap
const LINE_M = 0.1, CLOCK_S = 0.0015, SPEED_MS = 0.011   // what the trace's rounding does to a straight line
const STEPS = 5           // of the samples: fewer lie on a line by chance, in a hairpin
const SPEED_STEP = 0.08, TURN = 0.35                      // 8 %, 20°; half of it where the gap is LONG_S or more
const LONG_S = 0.8
/** Where the GPS was away: between two fixes a shared lap runs straight, by even steps of its clock, whatever its speed
 *  does. For longer than GAP_S, while the speed changes or the line turns by its two ends, no kart drives like that. (Steady
 *  on a straight one could, and there nothing is lost by the gap.) As parts of the lap. */
export function holesOf(l: LapTrace): Stretch[] {
  const { t, x, y, speed } = l, last = t.length - 1, out: Stretch[] = []
  const even = (v: number[], i: number, j: number, by: number) => {
    for (let k = i + 1; k < j; k++) if (Math.abs(v[k]! - v[i]! - ((v[j]! - v[i]!) * (k - i)) / (j - i)) > by) return false
    return true
  }
  const head = (i: number, j: number) => Math.atan2(y[j]! - y[i]!, x[j]! - x[i]!)
  const bend = (p: number, q: number) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)))
  for (let i = 0; i < last;) {
    let j = i + 1
    while (j < last && even(t, i, j + 1, CLOCK_S) && even(x, i, j + 1, LINE_M) && even(y, i, j + 1, LINE_M) && even(speed, i, j + 1, SPEED_MS)) j++
    if (j - i >= STEPS && t[j]! - t[i]! > GAP_S) {
      const h = head(i, j), before = i >= 3 ? bend(h, head(i - 3, i)) : 0, after = j + 3 <= last ? bend(head(j, j + 3), h) : 0, k = t[j]! - t[i]! > LONG_S ? 0.5 : 1
      if (Math.abs(speed[j]! - speed[i]!) > k * SPEED_STEP * Math.min(speed[i]!, speed[j]!) || before + after > k * TURN) out.push([i / last, j / last])
      i = j
    } else i++
  }
  return out
}

export interface Walk {
  corners: Corner[]
  /** The lap ('a') against the reader's ('b'); against itself, where there is none to hold it to. */
  compared: Compared
  /** The lap goes round the other way than the track's outline: its corners are those of its own line then. */
  lapTurned: boolean
  /** The reader's lap goes round the other way than this one, so nothing is compared. */
  mineTurned: boolean
  holes: { a: Stretch[]; b: Stretch[] }
  /** What brings the reader's line onto this one: each is about its own middle. */
  offset: [number, number]
}
export function walkOf(a: LapTelemetry, b: LapTelemetry | null, outline: Line): Walk {
  const lapTurned = outline.length > 7 && turned(lineOf(a), outline), mineTurned = !!b && turned(lineOf(a), lineOf(b)), mine = mineTurned ? null : b
  return { ...compareLaps(a, mine ?? a, lapTurned ? [] : outline), lapTurned, mineTurned, holes: { a: holesOf(a), b: mine ? holesOf(mine) : [] }, offset: mine ? offset(a, mine) : [0, 0] }
}
