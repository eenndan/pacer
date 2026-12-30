// A leaderboard as far as it is looked at (SRV-75). Here it is in this browser and is whole; online the server is asked for a page, or for the places around a lap (web/online/boardPlaces.ts).
import { api } from '../social/api'
import type { LeaderboardFilters } from '../social/contracts'
import { between } from './between'
import { lined, rowsBy } from './lined'
import type { BareNear, BoardNear, BoardPage, Near } from './rows'

export async function boardPage(trackId: string, filters: LeaderboardFilters, _cursor: string | null): Promise<BoardPage> {
  const all = await api.leaderboard(trackId, filters), items = await lined((by) => rowsBy(all, by), between)
  return { items, next: null, total: items.length, slowestS: items.at(-1)?.gapS ?? 0, own: [] }
}
export function boardNear(trackId: string, filters: LeaderboardFilters, what: Near & { bare: true }): Promise<BareNear>
export function boardNear(trackId: string, filters: LeaderboardFilters, what: Near): Promise<BoardNear>
export async function boardNear(trackId: string, filters: LeaderboardFilters, _what: Near): Promise<BoardNear> {
  const rows = await api.leaderboard(trackId, filters)
  return { rows, total: rows.length }
}
