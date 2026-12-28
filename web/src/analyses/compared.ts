// Two laps matched corner by corner, asked once a pair by everything that shows a comparison post (WEB-222).
import { outlineOf } from '../community/reader'
import { askAs } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'

/** Slot 0 is b, the lap to learn from; slot 1 is a. `of`: the post they are of, whose author may have had them by their films (SRV-62). `base`: the slot whose places are everybody's (turned.ts baseOf). */
export async function compared(a: Pick<LapPost, 'id' | 'track'>, b: Pick<LapPost, 'id'>, of?: string, base: 0 | 1 = 0): Promise<{ cmp: CompareAnswer }> {
  const [la, lb, outline] = await Promise.all([api.telemetry(a.id), api.telemetry(b.id), outlineOf(a.track.id)])
  return { cmp: await askAs(of, { laps: [lb, la], ref: base, outline }, [b.id, a.id]) }
}
