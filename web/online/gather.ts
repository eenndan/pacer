// What the pages ask one by one, of many laps, tracks or clubs in one moment, goes to the server as one question (SRV-17): Records and Tracks asked a question a
// track, a driver's badges one a lap, and 1,200 a minute is all a person may ask (server/src/index.ts).
import type { LapPost, LapTelemetry, User } from '../src/social/contracts'
import { NoAnswer, ask } from './wire'

/** `one`: by itself, which also says why there is none. `many`: those there are, by id. */
function gather<T>(most: number, one: (id: string) => Promise<T>, many: (ids: string[]) => Promise<Record<string, T>>): (id: string) => Promise<T> {
  let waiting: Map<string, Promise<T>> | null = null, go: Map<string, [ok: (v: T | Promise<T>) => void, no: (e: unknown) => void]>
  const send = (): void => {
    const all = [...go]
    waiting = null
    if (all.length === 1) return all[0]![1][0](one(all[0]![0]))
    for (let i = 0; i < all.length; i += most) {
      const some = all.slice(i, i + most)
      // Without a line each may still be here from before (seen.ts).
      many(some.map(([id]) => id)).then((got) => { for (const [id, [ok]] of some) ok(Object.hasOwn(got, id) ? got[id]! : one(id)) }, (e: unknown) => { for (const [id, [ok, no]] of some) if (e instanceof NoAnswer) ok(one(id)); else no(e) })
    }
  }
  return (id) => {
    if (!waiting) { waiting = new Map(); go = new Map(); setTimeout(send) }
    let is = waiting.get(id)
    if (!is) waiting.set(id, (is = new Promise<T>((ok, no) => go.set(id, [ok, no]))))
    return is
  }
}
export const telemetry = gather<LapTelemetry>(20, (id) => ask('social/telemetry', [id]), (ids) => ask('more/circle/telemetries', [ids]))
export const bestAt = gather<LapPost[]>(1000, (id) => ask('social/myLaps', [id, { limit: 1 }]), async (ids) => {
  const at = new Map((await ask<LapPost[]>('more/circle/bests', [ids])).map((p) => [p.track.id, p]))
  return Object.fromEntries(ids.map((id) => [id, at.has(id) ? [at.get(id)!] : []]))
})
/** The first few in a club, for a list of clubs. */
export const facesOf = gather<User[]>(300, async (id) => (await ask<Record<string, User[]>>('more/clubs/faces', [[id]]))[id] ?? [], async (ids) => { const got = await ask<Record<string, User[]>>('more/clubs/faces', [ids]); return Object.fromEntries(ids.map((id) => [id, got[id] ?? []])) })
/** The reader's quickest lap that ranks, of each class at each track. */
export const ownBests = (): Promise<{ track: string; vehicleClass: string; id: string }[]> => ask('more/circle/ownBests')
