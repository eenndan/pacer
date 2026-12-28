// Which laps a lap's corners are held against without a press (SRV-103): the quickest of another driver there, in the same class and conditions; and beside it the reader's own, or to the driver and to
// whoever has none, the driver's lap before. Eight of eight wanted one or both.
import { boardNear } from '../boards/places'
import { askCompare } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { api } from './api'
import type { LapPost } from './contracts'
import { type Ref, type Refs, telemetryOf } from './refs'
import { dayOf } from './strive'

export interface Held {
  answer: CompareAnswer
  /** `name`: as in "as quick as ...". */
  by: { id: string; name: string; lapTimeS: number; /** The quickest there; the quickest but this one; one that was chosen, or the only one there is. */ is: 'first' | 'next' | 'chosen' } | null
  /** `on`: its day, as in "shared 2 Dec"; none for the reader's own best. */
  second: { name: string; lapTimeS: number; on?: string } | null
}
type One = { id: string; lapTimeS: number; name: string; on?: string }

export async function heldTo(d: Refs, vs: Ref | null, vsName: string | null): Promise<Held> {
  const { post, isMine } = d, mineSaid = 'your lap', beforeSaid = isMine ? 'your lap before' : `${post.author.name}'s lap before`
  const alike = (p: LapPost) => p.id !== post.id && p.vehicleClass === post.vehicleClass && p.conditions === post.conditions && !p.demo
  let by: (One & { is: 'first' | 'next' | 'chosen' }) | null = vs ? { id: vs.id, lapTimeS: vs.lapTimeS, name: vsName!, is: 'chosen' } : null, second: One | null = null
  if (!vs) {
    const own = d.mine.flatMap((r) => (r.post && alike(r.post) ? [r.post] : [])), mine = isMine ? undefined : own[0]
    const [board, its] = await Promise.all([boardNear(post.track.id, { vehicleClass: post.vehicleClass, conditions: post.conditions }, { first: 2 }),
      isMine ? own : mine || post.source ? [] : api.userLaps(post.author.handle, null, 24, { trackId: post.track.id }).then((p) => p.items.filter(alike), () => [])])
    const top = board.rows.find((e) => e.post.author.id !== post.author.id && e.post.id !== post.id)?.post, was = its.filter((p) => dayOf(p).at < dayOf(post).at).sort((a, b) => dayOf(b).at - dayOf(a).at)[0]
    if (top) by = { id: top.id, lapTimeS: top.lapTimeS, name: top.author.id === d.me?.id ? 'you' : top.author.name, is: top.lapTimeS > post.lapTimeS ? 'next' : 'first' }
    const other = mine ?? was
    if (other && other.id !== by?.id) second = { id: other.id, lapTimeS: other.lapTimeS, name: mine ? mineSaid : beforeSaid, ...(mine ? {} : { on: dayOf(other).said.replace('Shared', 'shared') }) }
    if (!by && second) { by = { ...second, is: 'chosen' }; second = null }
  }
  const laps = await Promise.all([api.telemetry(post.id), ...(by ? [vs ? telemetryOf(vs) : api.telemetry(by.id)] : []), ...(second ? [api.telemetry(second.id)] : [])])
  const answer = await askCompare({ laps, ref: 0, outline: d.outline })
  // Another road than this lap's says nothing of its corners.
  if (second && !answer.laps[2]!.real) return { answer: { ...answer, laps: answer.laps.slice(0, 2) }, by: answer.laps[1]!.real ? by : null, second: null }
  return { answer, by: by && answer.laps[1]!.real ? by : null, second }
}
