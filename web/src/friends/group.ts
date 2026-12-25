// A track's board among friends (WEB-229): everybody's quickest lap, mine too wherever I have it, in order; and who is quickest through each corner,
// measured as a comparison of the laps measures it (compare/work.ts). A corner two are level in is nobody's. Pure but for the reading.
import { askCompare } from '../compare/ask'
import type { Slot } from '../compare/store'
import { fits, fromPost, myBestBeside, outlineFor, telemetryFor } from '../compare/storeLaps'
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
  const { corners, parts, laps } = await askCompare({ laps: await Promise.all(some.map(telemetryFor)), ref: 0, outline: await outlineFor(some) })
  // A lap that was matched by distance has its corners elsewhere: it is nobody's king (WEB-320).
  const on = some.flatMap((_, i) => (laps[i]!.real ? [i] : [])), of = (v: readonly number[]) => on.map((i) => v[i]!)
  return on.length < 2 ? [] : kingsOf(corners.map((c) => ({ n: c.n, ms: of(parts[c.part]!.ms), level: of(parts[c.part]!.level) }))).map((k) => ({ ...k, by: k.by.map((i) => on[i]!) }))
}
