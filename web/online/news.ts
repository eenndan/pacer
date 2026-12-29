// Stands in for src/community/news.ts in the online build. What others did is in the server's one list (`api.activity`); here is only what this page works out by
// itself, which no server knows: laps that came as files, badges, corners lost.
import type { ActivityItem } from '../src/social/contracts'
import { collection } from '../src/community/store'
import { cornersLost } from '../src/community/api/corners'
import badges from '../src/community/news/badges.news'
import friends from '../src/community/news/friends.news'
import { withOwn, type Reader } from './reader'
import { keep, last } from './seen'

export type { News } from '../src/community/news'
/** Which badges somebody has is worked out of all their laps and four boards: for the count on the bell not at every page (SRV-85), only once in a while and after a lap of their own.
 *  What was found stays over the end of a page: with each opening of Pacer it was seven questions and 18 KB, on every page, for a figure that changes a few times a year (SRV-99.38). */
const STAYS = 6 * 36e5, AT = ['more/circle/badges', 'told'] as const
async function found(r: Reader, of: string): Promise<ActivityItem[]> {
  const was = await last(...AT), v = was?.v as { of: string; is: ActivityItem[] } | undefined
  if (v?.of === of && Date.now() - was!.at < STAYS) return v.is
  const { missed } = await import('./badges'), n = missed.n, is = await badges(r)
  if (missed.n === n) void keep(...AT, { of, is }, r.id)
  return is
}
/** Which of them the reader shows none of. */
const hides = async (r: Reader): Promise<string> => (await collection<{ id: string; off: string[] }>('badge-off').get(r.id).catch(() => undefined))?.off.join(' ') ?? ''
let had: { of: string; at: number; is: Promise<ActivityItem[]> } | null = null
async function badged(r: Reader): Promise<ActivityItem[]> {
  const of = `${r.id} ${r.posts.length} ${r.posts[0]?.id} ${await hides(r)}`
  if (had?.of !== of || Date.now() - had.at > 5 * 6e4) { const x = { of, at: Date.now(), is: found(r, of) }; had = x; x.is.catch(() => { if (had === x) had = null }) }
  return had!.is
}
export async function news(): Promise<ActivityItem[]> {
  const r = await withOwn(), or = (p: Promise<ActivityItem[]>): Promise<ActivityItem[]> => p.catch((e) => { console.error(e); return [] })
  return (await Promise.all([or(friends(r)), or(badged(r)), or(cornersLost())])).flat().sort((a, b) => b.at - a.at)
}
