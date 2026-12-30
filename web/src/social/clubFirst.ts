// What a club's page begins with, asked for as its address is read and not after its files: a club's link is what friends send each other, and on a weak line its name came after 17 s (SRV-101).
import { api } from './api'
import type { ClubTop } from './contracts'
import { clubTop } from './lists'

export const homeOf = async (club: ClubTop) => (club.homeTrack ? (await api.track(club.homeTrack.id).catch((e: unknown) => { if ((e as { code?: string }).code !== 'not-found') throw e; return null }))?.track ?? null : null)
/** On their way: by club, for the name that stands there until the page does. */
const tops = new Map<string, Promise<ClubTop>>()
export const topComing = (id: string): Promise<ClubTop> | undefined => tops.get(id)
export async function clubFirst(id: string) {
  const top = clubTop(id), rest = Promise.all([api.challenges(id), api.me()]), done = (): void => { if (tops.get(id) === top) tops.delete(id) }
  tops.set(id, top)
  rest.catch(() => {})
  setTimeout(done, 60_000)
  const club = await top, [[challenges, me], home] = await Promise.all([rest, homeOf(club)])
  return { club, challenges, me, home }
}
