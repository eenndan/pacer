// A leaderboard as far as it is looked at (SRV-75). Here it is in this browser and is whole; online the server is asked for a page, or for the places around a lap (web/online/boardPlaces.ts).
import { api } from '../social/api'
import type { LeaderboardFilters } from '../social/contracts'
import type { BoardNear, BoardPage, Near } from './rows'

export async function boardPage(trackId: string, filters: LeaderboardFilters, _cursor: string | null): Promise<BoardPage> {
  const items = await api.leaderboard(trackId, filters)
  return { items, next: null, total: items.length, slowestS: items.at(-1)?.gapS ?? 0, own: [] }
}
export async function boardNear(trackId: string, filters: LeaderboardFilters, _what: Near): Promise<BoardNear> {
  const rows = await api.leaderboard(trackId, filters)
  return { rows, total: rows.length }
}
