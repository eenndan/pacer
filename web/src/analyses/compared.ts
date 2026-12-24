// Two laps matched corner by corner, asked once a pair by everything that shows a comparison post (WEB-222).
import { askCompare } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { api } from '../social/api'
import type { LapPost, Track } from '../social/contracts'

let tracks: Promise<Track[]> | null = null
async function trackOf(id: string): Promise<Track | undefined> {
  const found = (await (tracks ??= api.tracks())).find((t) => t.id === id)
  if (!found) tracks = null   // one added since
  return found
}
/** Slot 0 is b, the lap to learn from; slot 1 is a. */
export async function compared(a: Pick<LapPost, 'id' | 'track'>, b: Pick<LapPost, 'id'>): Promise<{ track: Track | undefined; cmp: CompareAnswer }> {
  const [la, lb, track] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), trackOf(a.track.id)])
  return { track, cmp: await askCompare({ laps: [lb, la], ref: 0, outline: track?.outline ?? [] }) }
}
