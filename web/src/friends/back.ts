// Where a friend's lap opens, and what of theirs waits for the reader (WEB-288).
import { wroteOf } from '../community/api/analyses'
import type { Reader } from '../community/reader'
import { withOwn } from '../community/reader'
import { to } from '../social/routes'
import { lapBefore, sentLaps, visits, type FriendLap } from './letters'

/** One that came just now: against mine where it answers it, the first time; against its own driver's lap before; else as the comparison finds (storeLaps.ts besides). */
export async function landing(hash: string): Promise<string> {
  const m = /^#\/compare\/([^/?]+)(\/[^?]+)?$/.exec(hash)
  if (!m) return hash
  const post = decodeURIComponent(m[1]!), all = await sentLaps(), x = all.find((f) => f.lap.id === post), before = lapBefore(all, post)
  if (!x || !before) return hash
  const first = x.letter?.answers && !all.some((f) => f !== x && f.lap.author.id === x.lap.author.id && f.letter?.answers === x.letter!.answers && all.indexOf(f) < all.indexOf(x))
  return first ? hash : to.compare(before.lap.id, post)
}

export type WaitKind = 'answer' | 'back' | 'waits'
export interface Waits { kind: WaitKind; f: FriendLap; before: FriendLap | null; /** Mine that it answers. */ mine?: string }
/** The last lap of each friend at each track that the reader has done nothing about, the newest first. */
export async function waiting(r?: Reader): Promise<Waits[]> {
  const from = r ?? (await withOwn()), all = visits(await sentLaps(undefined, from)).filter((f) => !from.muted(from.lap(f.lap.id)!.author.id)), last = new Map<string, FriendLap>()
  if (!all.length) return []
  for (const f of all) last.set(`${f.lap.author.id} ${f.lap.track.id}`, f)
  // Whoever wrote about a lap has answered it.
  const told = await wroteOf(from.id).catch(() => new Set<string>())
  return [...last.values()].flatMap((f): Waits[] => {
    const mine = f.letter?.answers && from.lap(f.letter.answers) ? f.letter.answers : undefined, before = lapBefore(all, f.lap.id)
    if (f.sentMs !== undefined || f.seen !== undefined || told.has(f.lap.id)) return []
    return [mine ? { kind: 'answer', f, before, mine } : { kind: before ? 'back' : 'waits', f, before }]
  }).sort((a, b) => b.f.at - a.f.at)
}
export const hrefOf = (w: Waits): string => (w.kind === 'answer' ? to.compare(w.f.lap.id, w.mine!) : w.kind === 'back' ? to.compare(w.before!.lap.id, w.f.lap.id) : to.compare(w.f.lap.id))
