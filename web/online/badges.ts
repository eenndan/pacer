// Stands in for src/badges/load.ts in the online build: the same badges by the same rules (earn.ts), from the driver's own laps and what the server counted.
import { badgesOf, monthsDriven, type About, type Badge } from '../src/badges/earn'
import { analyses } from '../src/community/api/analyses'
import { cornersHeld } from '../src/community/api/corners'
import { helped } from '../src/community/api/reviews'
import { collection } from '../src/community/store'
import { api } from '../src/social/api'
import { askCorners } from '../src/social/askCorners'
import type { LapPost } from '../src/social/contracts'
import { driven } from '../src/social/maths'
import { lapsOf, reader, whoReads } from './reader'
import { ask } from './wire'

const kept = collection<{ id: string; off: string[] }>('badge-off')
export const BADGES = ['badge-off', 'analyses', 'reviews', 'sets'] as const
export const SHOWN = 6
interface Said { regularAt: string[]; noted: number; tried: { lap: string; at: number; corners: (number | { n: number; at: number })[] }[] }
/** So many parts could not be had since the page began: what was found without them is not kept (news.ts). */
export const missed = { n: 0 }
const or = <T,>(p: Promise<T>, none: T): Promise<T> => p.catch(() => { missed.n++; return none })

/** A corner the reader marked on somebody's lap, and was quicker through since: their best lap after the mark against their best before it. */
async function learned(own: readonly LapPost[], tried: Said['tried']): Promise<About['learned']> {
  const of = await lapsOf(tried.map((t) => t.lap))
  let asked = 0
  for (const t of tried) {
    const at = of.get(t.lap)
    if (!at) continue
    const mine = own.filter((p) => p.track.id === at.track.id && p.vehicleClass === at.vehicleClass && driven(p)).sort((a, b) => a.lapTimeS - b.lapTimeS)
    for (const x of t.corners) {
      const m = typeof x === 'number' ? { n: x, at: t.at } : x, before = mine.find((p) => p.createdAt < m.at && p.id !== t.lap), after = mine.find((p) => p.createdAt > m.at)
      if (!before || !after || ++asked > 6) continue
      const [a, b, page] = await Promise.all([api.telemetry(after.id), api.telemetry(before.id), api.track(at.track.id)])
      const row = (await askCorners({ a, b, outline: page.track.outline })).compared?.rows.find((r) => r.n === m.n)
      if (row && row.dMs <= -row.levelMs) return { corner: m.n, trackName: at.track.name, ms: row.dMs, lap: after }
    }
  }
  return null
}

export interface Shelf { all: Badge[]; shown: Badge[]; months: number; off: string[]; mine: boolean }
export async function badges(handle: string): Promise<Shelf> {
  const r = await reader({ handle }), who = r.byHandle(handle)
  if (!who) return { all: [], shown: [], months: 0, off: [], mine: false }
  const mine = who.id === r.id, posts = r.posts.filter((p) => p.author.id === who.id), said = await or(ask<Said>('more/circle/badges', [handle]), { regularAt: [], noted: 0, tried: [] })
  const [held, posted, n, ex, off] = await Promise.all([or(cornersHeld(handle), []), or(analyses({ handle }), { items: [], next: null }), or(helped(handle), 0), mine ? or(learned(posts, said.tried), null) : undefined, mine ? kept.get(who.id) : undefined])
  const about: About = { id: who.id, posts, comments: [], now: Date.now(), helped: Math.max(n, said.noted), held: held.map((h) => ({ trackName: h.trackName, corner: h.corner, lap: h.entry.lap })), learned: ex,
    comparisons: { n: posted.items.length, at: posted.items.length ? Math.min(...posted.items.map((a) => a.createdAt)) : undefined } }
  // Among their own laps alone they would be the regular everywhere.
  const regular = badgesOf({ ...about, posts: posts.filter((p) => said.regularAt.includes(p.track.id)) }).find((b) => b.kind === 'regular')!
  const all = badgesOf(about).map((b) => (b.kind === 'regular' ? regular : b)), hid = off?.off ?? []
  return { all, shown: all.filter((b) => b.got && !hid.includes(b.kind)).slice(0, SHOWN), months: monthsDriven(posts), off: hid, mine }
}
export async function showBadge(kind: string, on: boolean): Promise<void> {
  const { id } = await whoReads()
  await kept.change(id, (was) => ({ id, off: [...(was?.off ?? []).filter((k) => k !== kind), ...(on ? [] : [kind])] }))
}
