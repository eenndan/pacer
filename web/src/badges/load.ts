// What a driver's badges are worked out from (WEB-216): the laps the reader may see. Which of one's own are shown is kept: `badge-off`.
import { analyses } from '../community/api/analyses'
import { cornersHeld } from '../community/api/corners'
import { helped } from '../community/api/reviews'
import { reader } from '../community/reader'
import { collection } from '../community/store'
import { api } from '../social/api'
import { askCorners } from '../social/askCorners'
import type { LocalApi, State } from '../social/localApi'
import { CORNER_LEVEL } from '../compare/types'
import { badgesOf, monthsDriven, type About, type Badge } from './earn'

interface Off { id: string; off: string[] }
const kept = collection<Off>('badge-off')
export const BADGES = ['badge-off', 'analyses', 'reviews', 'sets'] as const
/** So many on a profile. */
export const SHOWN = 6

const or = <T,>(p: Promise<T>, none: T): Promise<T> => p.catch(() => none)

/** A corner the reader marked on somebody's lap, and was quicker through since: their best lap after the mark against their best before it. */
async function learned(s: State): Promise<About['learned']> {
  let asked = 0
  for (const [lap, marks] of s.tried) {
    const at = s.posts.find((p) => p.id === lap)
    if (!at) continue
    const own = s.own.filter((p) => p.track.id === at.track.id && p.vehicleClass === at.vehicleClass && !p.demo).sort((a, b) => a.lapTimeS - b.lapTimeS)
    for (const m of marks) {
      const before = own.find((p) => p.createdAt < m.at && p.id !== lap), after = own.find((p) => p.createdAt > m.at)
      if (!before || !after || ++asked > 6) continue
      const [a, b, page] = await Promise.all([api.telemetry(after.id), api.telemetry(before.id), api.track(at.track.id)])
      const row = (await askCorners({ a, b, outline: page.track.outline })).compared?.rows.find((r) => r.n === m.n)
      if (row && row.dMs <= -CORNER_LEVEL) return { corner: m.n, trackName: at.track.name, ms: row.dMs, lap: after }
    }
  }
  return null
}

export interface Shelf { all: Badge[]; /** Earned and not hidden. */ shown: Badge[]; months: number; off: string[]; mine: boolean }
export async function badges(handle: string): Promise<Shelf> {
  const s = await (api as LocalApi).state(), r = await reader(), who = r.byHandle(handle)
  if (!who) return { all: [], shown: [], months: 0, off: [], mine: false }
  const mine = who.id === r.id
  const [held, posted, n, ex, off] = await Promise.all([or(cornersHeld(handle), []), or(analyses({ handle }), { items: [], next: null }), or(helped(handle), 0), mine ? or(learned(s), null) : undefined, kept.get(who.id)])
  const all = badgesOf({ id: who.id, posts: s.posts, comments: s.comments, now: Date.now(), helped: n, held: held.map((h) => ({ trackName: h.trackName, corner: h.corner, lap: h.entry.lap })), learned: ex,
    comparisons: { n: posted.items.length, at: posted.items.length ? Math.min(...posted.items.map((a) => a.createdAt)) : undefined } })
  const hid = off?.off ?? []
  return { all, shown: all.filter((b) => b.got && !hid.includes(b.kind)).slice(0, SHOWN), months: monthsDriven(s.posts.filter((p) => p.author.id === who.id)), off: hid, mine }
}
export async function showBadge(kind: string, on: boolean): Promise<void> {
  const { id } = await reader()
  await kept.change(id, (was) => ({ id, off: [...(was?.off ?? []).filter((k) => k !== kind), ...(on ? [] : [kind])] }))
}
