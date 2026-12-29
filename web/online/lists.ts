// Stands in for src/social/lists.ts in the online build: the server sends no more than is shown (server/src/domains/groups.ts).
import type * as own from '../src/social/lists'
import { ask } from './wire'

export { seen } from '../src/social/lists'
type Own = typeof own
export const clubsPage: Own['clubsPage'] = (q, cursor) => ask('more/clubs/page', [q, cursor])
export const myClubs: Own['myClubs'] = () => ask('more/clubs/mine')
export const clubTop: Own['clubTop'] = (id) => ask('more/clubs/top', [id])
export const clubPeople: Own['clubPeople'] = (id) => ask('more/clubs/people', [id])
export const clubIds: Own['clubIds'] = (id) => ask('more/clubs/ids', [id])
export const challengesPage: Own['challengesPage'] = (state, cursor) => ask('more/challenges/page', [state, cursor])
export const fewChallenges: Own['fewChallenges'] = () => ask('more/challenges/few')
export const missedIn: Own['missedIn'] = (c) => ask('more/challenges/missed', [c.id])
export const lastLike: Own['lastLike'] = async (c) => (await ask<Awaited<ReturnType<Own['lastLike']>> | null>('more/challenges/like', [c.id])) ?? undefined
