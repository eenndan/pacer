// The drivers somebody looks after (SRV-97.9), of this browser's own store; online the server keeps them (server/src/domains/people/drivers.ts). Nobody is told.
import { SocialError, type User } from '../../social/contracts'
import { progressOf } from '../../social/strive'
import { lost, reader, signedIn, type Reader } from '../reader'
import { collection } from '../store'
import { no } from '../text'
import { otherOf, sinceOf } from '../../reviews/since'
import { MINE_MAX, type MyDriver, type MyTold, type ReviewRequest } from '../types'
import { reviews } from './reviews'

interface Kept { id: string; by: string; of: string; at: number }
const kept = collection<Kept>('my-drivers')
/** For useLive. */
export const DRIVERS = ['my-drivers']

async function idsOf(r: Reader): Promise<string[]> {
  const mine = (await kept.list()).filter((k) => k.by === r.id), gone = mine.filter((k) => r.blocked(k.of))
  // A block takes it away for good, as on the server.
  if (gone.length) await kept.remove(...gone.map((k) => k.id))
  return mine.filter((k) => !gone.includes(k)).sort((a, b) => a.at - b.at).map((k) => k.of)
}
/** Them alone, for a way to the list. */
export async function myPeople(): Promise<User[]> { const r = await reader(); return (await idsOf(r)).flatMap((id) => r.person(id) ?? []) }
export async function myDrivers(): Promise<MyDriver[]> {
  const r = await reader(), ids = await idsOf(r), gave: ReviewRequest[] = []
  if (ids.length) for (let at: string | null = null, n = 0; n < 5; n++) { const p: Awaited<ReturnType<typeof reviews>> = await reviews('asked', at); gave.push(...p.items); if (!(at = p.next)) break }
  const toldOf = (id: string, days: ReturnType<typeof progressOf>): MyTold[] => {
    const n = new Map<string, number>()
    return gave.filter((q) => q.lap.author.id === id).flatMap((q) => q.reviews.filter((v) => v.by.id === r.id).map((v) => ({ q, v }))).sort((a, b) => b.v.at - a.v.at).flatMap(({ q: { lap }, v }): MyTold[] => {
      const k = `${lap.track.id} ${lap.vehicleClass}`, i = n.get(k) ?? 0, since = sinceOf(days, lap, v.at)?.id, other = since ? undefined : otherOf(days, lap, v.at)
      n.set(k, i + 1)
      return i < 2 && lap.track.id ? [{ id: v.id, at: v.at, first: v.first, lap: lap.id, track: lap.track.id, vehicleClass: lap.vehicleClass, ...(since ? { since } : {}), ...(other ? { other } : {}) }] : []
    })
  }
  return ids.flatMap((id): MyDriver[] => { const user = r.person(id); if (!user) return []; const bests = progressOf(r.posts.filter((p) => p.author.id === id && !p.source)), told = toldOf(id, bests); return [{ user, bests, ...(told.length ? { told, reviewed: true as const } : {}) }] })
}
export async function keepDriver(handle: string, on = true): Promise<void> {
  const r = await reader(), u = r.byHandle(handle)
  signedIn(r)
  if (!u || r.blocked(u.id)) throw lost('That driver')
  if (u.id === r.id) throw no("You can't be on your own list.")
  const id = `${r.id}|${u.id}`, all = (await kept.list()).filter((k) => k.by === r.id)
  if (!on) return kept.remove(id)
  if (all.length >= MINE_MAX && !all.some((k) => k.id === id)) throw new SocialError('invalid', `${MINE_MAX} drivers at most: take one off first.`)
  await kept.change(id, (was) => was ?? { id, by: r.id, of: u.id, at: Date.now() })
}
