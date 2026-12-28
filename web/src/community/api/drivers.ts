// The drivers somebody looks after (SRV-97.9), of this browser's own store; online the server keeps them (server/src/domains/people/drivers.ts). Nobody is told.
import { SocialError, type LapPost, type User } from '../../social/contracts'
import { driven } from '../../social/maths'
import { lost, reader, signedIn, type Reader } from '../reader'
import { collection } from '../store'
import { no } from '../text'
import { MINE_MAX, type MyBest, type MyDriver, type MyLap } from '../types'

interface Kept { id: string; by: string; of: string; at: number }
const kept = collection<Kept>('my-drivers'), WEEK = 7 * 864e5
/** For useLive. */
export const DRIVERS = ['my-drivers']
const lapOf = (p: LapPost): MyLap => ({ id: p.id, lapTimeS: p.lapTimeS, createdAt: p.createdAt, ...(p.levelS ? { levelS: p.levelS } : {}) })

async function idsOf(r: Reader): Promise<string[]> {
  const mine = (await kept.list()).filter((k) => k.by === r.id), gone = mine.filter((k) => r.blocked(k.of))
  // A block takes it away for good, as on the server.
  if (gone.length) await kept.remove(...gone.map((k) => k.id))
  return mine.filter((k) => !gone.includes(k)).sort((a, b) => a.at - b.at).map((k) => k.of)
}
/** Them alone, for a way to the list. */
export async function myPeople(): Promise<User[]> { const r = await reader(); return (await idsOf(r)).flatMap((id) => r.person(id) ?? []) }
export async function myDrivers(): Promise<MyDriver[]> {
  const r = await reader(), ids = await idsOf(r)
  return ids.flatMap((id): MyDriver[] => {
    const user = r.person(id), best = new Map<string, MyBest>(), before = Date.now() - WEEK
    if (!user) return []
    for (const p of r.posts.filter((x) => x.author.id === id && driven(x)).sort((a, b) => a.lapTimeS - b.lapTimeS || a.createdAt - b.createdAt)) {
      const key = `${p.track.id} ${p.vehicleClass}`, b = best.get(key)
      if (!b) best.set(key, { track: { id: p.track.id, name: p.track.name }, vehicleClass: p.vehicleClass, lap: lapOf(p), ...(p.createdAt < before ? { was: lapOf(p) } : {}) })
      else if (!b.was && p.createdAt < before) b.was = lapOf(p)
    }
    return [{ user, bests: [...best.values()] }]
  })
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
