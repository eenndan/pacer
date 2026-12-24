// A track's board among friends (WEB-229): everybody's quickest lap, mine too wherever I have it, in order; and who is quickest through each corner,
// measured as a comparison of the laps measures it (compare/work.ts). A corner two are level in, under 0.10 s, is nobody's. Pure but for the reading.
import { askCompare } from '../compare/ask'
import type { Slot } from '../compare/store'
import { fits, fromPost, myBestBeside, outlineFor, telemetryFor } from '../compare/storeLaps'
import { CORNER_LEVEL } from '../compare/types'
import { kingsOf, type King } from './kings'
import { bestOfEach, friendLaps } from './letters'

/** So many are measured at once; the quickest first. */
const MOST = 12
export interface Group { slots: Slot[]; corners: King[] }
export async function rowsAt(trackId: string): Promise<Slot[]> {
  const friends = bestOfEach(await friendLaps(trackId)).map(fromPost), own = friends[0] ? await myBestBeside(friends[0]) : null
  return [...friends, ...(own ? [own] : [])].filter((x) => fits(friends[0]!, x) === null).sort((a, b) => a.post.lapTimeS - b.post.lapTimeS)
}
export async function kingsAt(slots: readonly Slot[]): Promise<King[]> {
  const some = slots.slice(0, MOST)
  if (some.length < 2) return []
  const { corners, parts } = await askCompare({ laps: await Promise.all(some.map(telemetryFor)), ref: 0, outline: await outlineFor(some) })
  return kingsOf(corners.map((c) => ({ n: c.n, ms: parts[c.part]!.ms })), CORNER_LEVEL)
}
