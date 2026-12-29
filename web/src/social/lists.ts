// Clubs and challenges as far as a page shows them (SRV-81). Here everything is in this browser and is cut; online the server is asked for that much (web/online/lists.ts).
import { cut } from '../boards/cut'
import { api } from './api'
import type { Challenge, ChallengePage, ChallengeState, ChallengesPage, Club, ClubsPage, ClubTop, User } from './contracts'
import { matches } from './maths'
import type { Missed } from './outOf'

const CARDS = 24
/** The reader's own first, then by how many are in them. `q`: of those with it in their name. */
export async function clubsPage(q: string, cursor: string | null): Promise<ClubsPage> {
  const all = (await api.clubs()).filter((c) => matches(c.name, q) > 0).sort((a, b) => Number(!!a.sample) - Number(!!b.sample) || Number(b.member) - Number(a.member))
  return { ...cut(all, cursor, CARDS), total: all.length }
}
export const myClubs = async (): Promise<Club[]> => (await api.clubs()).filter((c) => c.member)
export const clubTop = (id: string): Promise<ClubTop> => api.club(id)
export const clubPeople = async (id: string): Promise<User[]> => (await api.club(id)).people
/** The club, and who is in it by their ids alone. */
export async function clubIds(id: string): Promise<{ club: Club; ids: string[] }> { const { people, boards: _, ...club } = await api.club(id); return { club, ids: people.map((u) => u.id) } }

const STATES = ['running', 'upcoming', 'finished'] as const
/** Those with a lap in them before those without, each in the order they came in (WEB-145): there is something to see. */
const rank = (c: Challenge): number => (c.sample ? 2 : 0) + (c.drivers ? 0 : 1)
export const seen = (list: Challenge[]): Challenge[] => [...list].sort((a, b) => rank(a) - rank(b))
export async function challengesPage(picked: ChallengeState | null, cursor: string | null): Promise<ChallengesPage> {
  const all = await api.challenges(), state = picked ?? STATES.find((s) => all.some((c) => c.state === s)) ?? 'running'
  return { ...cut(seen(all.filter((c) => c.state === state)), cursor, CARDS), state }
}
/** Two that are running, one to come and the last that ended (WEB-126). */
export async function fewChallenges(): Promise<Challenge[]> {
  const all = await api.challenges()
  return ([['running', 2], ['upcoming', 1], ['finished', 1]] as const).flatMap(([s, n]) => all.filter((c) => c.state === s).slice(0, n))
}
/** One's own laps that are quicker than the one in it, and why they are not (outOf.ts). Asked of a server alone. */
export const missedIn = async (_c: ChallengePage): Promise<Missed[]> => []
/** The last one like it that had a lap in it, for a time to look at and to beat (WEB-143). */
export const lastLike = async (c: ChallengePage): Promise<Challenge | undefined> => (await api.challenges(c.club?.id)).find((x) => x.leader && x.state === 'finished' && x.track.id === c.track.id && x.vehicleClass === c.vehicleClass && x.conditions === c.conditions)
