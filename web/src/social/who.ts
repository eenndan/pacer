// What a feed card says about the reader (WEB-213): whom they follow, their best at each track in each class, who is a sample driver. Asked once
// for a whole list, not by every card.
import { useEffect, useState } from 'preact/hooks'
import { lapsOf, withOwn, withTies } from '../community/reader'
import { FAR_S, knownLines, showLine } from '../compare/apart'
import { isLevel, lapLevel } from '../compare/level'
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

/** A lap less the reader's best there, s; null: they have none, or it is not known yet which is quicker. That takes both lines (SRV-97.1), and of the reader's own laps a server sends the facts alone:
 *  the one that is held against this is asked for once, with those of the other cards. */
export function useOff(post: LapPost, best: { id: string; lapTimeS: number; levelS?: number } | null): number | null {
  const off = best && Math.round((post.lapTimeS - best.lapTimeS) * 1000) / 1000, [, again] = useState(0), id = best?.id
  const open = off !== null && Math.abs(off) < FAR_S && !knownLines(post, best!) && !isLevel(off, lapLevel(post, best))
  useEffect(() => {
    let on = true
    if (open) void lapsOf([id!]).then((m) => { showLine(id!, m.get(id!)?.trace); if (on) again((n) => n + 1) }, () => {})
    return () => { on = false }
  }, [open, id])
  return open ? null : off
}
