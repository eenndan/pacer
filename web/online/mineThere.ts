// Which of these laps the server still has, for the library (SRV-36): here only the recording of each is noted (src/social/mine.ts), the laps are there. One that is gone,
// deleted on another device too, is not called shared; nor is any while the server says nothing, which the library, on this device alone, does not wait for.
import type { LapPost } from '../src/social/contracts'
import { ask } from './wire'

const MOST = 100, WAIT_MS = 3000
export async function mineThere(ids: readonly string[]): Promise<({ post: LapPost } | undefined)[]> {
  if (!ids.length) return []
  const cuts = Array.from({ length: Math.ceil(ids.length / MOST) }, (_, i) => ids.slice(i * MOST, (i + 1) * MOST))
  const got = await Promise.race([Promise.all(cuts.map((c) => ask<LapPost[]>('more/circle/lapsOf', [c]).catch(() => []))), new Promise<LapPost[][]>((ok) => setTimeout(() => ok([]), WAIT_MS))])
  const by = new Map(got.flat().map((p) => [p.id, p]))
  return ids.map((id) => { const post = by.get(id); return post && { post } })
}
