// Which laps a lap's corners are held against without a press (SRV-103): the quickest of another driver there, in the same class and conditions; and beside it the reader's own, or to the driver and to
// whoever has none, the driver's lap of a day before. Eight of eight wanted one or both.
import { boardNear } from '../boards/places'
import { askCompare } from '../compare/ask'
import type { CompareAnswer } from '../compare/types'
import { api } from './api'
import type { LapPost } from './contracts'
import { type Ref, type Refs, telemetryOf } from './refs'
import { dayOf } from './dayOf'

/** `on`: its day, as in "shared 2 Dec"; none for the reader's own best. */
interface One { id: string; lapTimeS: number; /** As in "as quick as ...". */ name: string; on?: string }
export interface Held {
  answer: CompareAnswer
  /** `is`: the quickest there; the next to this one, which is; the quickest of anybody else, where this driver has a quicker one; or one that was chosen, or is the only one. */
  by: (One & { is: 'first' | 'next' | 'other' | 'chosen' }) | null
  second: One | null
  /** Why it is held against nothing: nobody else drove there; not on this road; it could not be had. */
  none?: 'nobody' | 'road' | 'failed'
}

export async function heldTo(d: Pick<Refs, 'isMine' | 'mine' | 'me' | 'outline'> & { post: Omit<LapPost, 'trace'> }, vs: Ref | null, vsName: string | null): Promise<Held> {
  const { post, isMine } = d, its = api.telemetry(post.id), day = dayOf(post), alike = (p: LapPost) => p.id !== post.id && p.vehicleClass === post.vehicleClass && p.conditions === post.conditions && !p.demo
  its.catch(() => {})   // waited for below, after others: it may fail before that
  let by: Held['by'] = vs ? { id: vs.id, lapTimeS: vs.lapTimeS, name: vsName!, is: 'chosen' } : null, second: One | null = null, failed = false
  const lost = () => { failed = true; return null }
  if (!vs) {
    const own = d.mine.flatMap((r) => (r.post && alike(r.post) ? [r.post] : [])), mine = isMine ? undefined : own[0]
    const [board, before] = await Promise.all([boardNear(post.track.id, { vehicleClass: post.vehicleClass, conditions: post.conditions }, { first: 2, bare: true }).catch(lost),
      isMine ? own : mine || post.source ? [] : api.userLaps(post.author.handle, null, 24, { trackId: post.track.id }).then((p) => p.items.filter(alike), () => [])])
    // Of another day: two shared in one evening are in the order of sharing, and not of driving.
    const top = board?.rows.find((e) => e.post.author.id !== post.author.id)?.post, head = board?.rows[0]?.post, was = before.filter((p) => dayOf(p).at < day.at && dayOf(p).on !== day.on).sort((a, b) => dayOf(b).at - dayOf(a).at)[0], other = mine ?? was
    if (top) by = { id: top.id, lapTimeS: top.lapTimeS, name: top.author.id === d.me?.id ? 'you' : top.author.name, is: head!.id === post.id ? 'next' : head!.id === top.id ? 'first' : 'other' }
    if (other && other.id !== by?.id) second = { id: other.id, lapTimeS: other.lapTimeS, ...(mine ? { name: 'your lap' } : { name: isMine ? 'your lap before' : `${post.author.name}'s lap before`, on: dayOf(other).said.replace('Shared', 'shared') }) }
  }
  // A lap that cannot be had takes nothing else with it.
  const [a, b, c] = await Promise.all([its, by && (vs ? telemetryOf(vs) : api.telemetry(by.id)).catch(lost), second && api.telemetry(second.id).catch(() => null)])
  const ask = (...more: (typeof b)[]) => askCompare({ laps: [a, ...more.flatMap((l) => l ?? [])], ref: 0, outline: d.outline }), real = (w: CompareAnswer, i: number) => !!w.laps[i]?.real
  if (b && c) { const all = await ask(b, c); if (real(all, 1) && real(all, 2)) return { answer: all, by, second } }
  // One of them lies on another road, or there is only one: asked in twos, so that the figures are those of Compare.
  if (b) { const two = await ask(b); if (real(two, 1)) return { answer: two, by, second: null } }
  if (c) { const two = await ask(c); if (real(two, 1)) return { answer: two, by: { ...second!, is: 'chosen' }, second: null } }
  return { answer: await ask(), by: null, second: null, none: failed ? 'failed' : by || second ? 'road' : 'nobody' }
}
/** What a lap's whole gap is told against. */
export const whomOf = (by: NonNullable<Held['by']>): string => (by.is === 'first' && by.name !== 'you' ? `${by.name}, the quickest here` : by.name)
