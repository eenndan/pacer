// Stands in for src/community/news.ts in the online build. What others did is in the server's one list (`api.activity`); here is only what this page works out by
// itself, which no server knows: laps that came as files, badges, corners lost.
import type { ActivityItem } from '../src/social/contracts'
import { cornersLost } from '../src/community/api/corners'
import badges from '../src/community/news/badges.news'
import friends from '../src/community/news/friends.news'
import { reader } from './reader'

export type { News } from '../src/community/news'
export async function news(): Promise<ActivityItem[]> {
  const r = await reader(), or = (p: Promise<ActivityItem[]>): Promise<ActivityItem[]> => p.catch((e) => { console.error(e); return [] })
  return (await Promise.all([or(friends(r)), or(badges(r)), or(cornersLost())])).flat().sort((a, b) => b.at - a.at)
}
