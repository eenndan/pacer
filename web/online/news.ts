// Stands in for src/community/news.ts in the online build. What others did is in the server's one list (`api.activity`); here is only what this page works out by
// itself, which no server knows: laps that came as files, badges, corners lost.
import type { ActivityItem } from '../src/social/contracts'
import { cornersLost } from '../src/community/api/corners'
import badges from '../src/community/news/badges.news'
import friends from '../src/community/news/friends.news'
import { withOwn, type Reader } from './reader'

export type { News } from '../src/community/news'
/** Which badges somebody has is worked out of all their laps and four boards: for the count on the bell not at every page (SRV-85), only once in a while and after a lap of their own. */
let had: { of: string; at: number; is: Promise<ActivityItem[]> } | null = null
function badged(r: Reader): Promise<ActivityItem[]> {
  const of = `${r.id} ${r.posts.length} ${r.posts[0]?.id}`
  if (had?.of !== of || Date.now() - had.at > 5 * 6e4) { const x = { of, at: Date.now(), is: badges(r) }; had = x; x.is.catch(() => { if (had === x) had = null }) }
  return had!.is
}
export async function news(): Promise<ActivityItem[]> {
  const r = await withOwn(), or = (p: Promise<ActivityItem[]>): Promise<ActivityItem[]> => p.catch((e) => { console.error(e); return [] })
  return (await Promise.all([or(friends(r)), or(badged(r)), or(cornersLost())])).flat().sort((a, b) => b.at - a.at)
}
