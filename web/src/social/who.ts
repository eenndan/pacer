// What a feed card says about the reader (WEB-213): whom they follow, their best at each track in each class, who is a sample driver. Asked once
// for a whole list, not by every card.
import { withOwn, withTies } from '../community/reader'
import type { LapPost } from './contracts'
import { driven } from './maths'

export interface Who {
  me: string | null
  follows: (userId: string) => boolean
  sample: (userId: string) => boolean
  /** The reader's quickest lap where this one was driven, in its class; itself not. */
  best: (p: Pick<LapPost, 'id' | 'track' | 'vehicleClass'>) => { id: string; lapTimeS: number; levelS?: number } | null
}
export async function who(): Promise<Who> {
  const [r, t] = await Promise.all([withOwn(), withTies()]), best = new Map<string, LapPost[]>()
  for (const p of r.posts) if (p.mine && driven(p)) { const k = `${p.track.id}|${p.vehicleClass}`; best.set(k, [...(best.get(k) ?? []), p]) }
  for (const l of best.values()) l.sort((a, b) => a.lapTimeS - b.lapTimeS)
  return {
    me: r.me?.id ?? null, follows: (id) => t.follows(r.id, id), sample: (id) => !import.meta.env.VITE_ONLINE && r.sample(id),
    best: (p) => best.get(`${p.track.id}|${p.vehicleClass}`)?.find((q) => q.id !== p.id) ?? null,
  }
}
