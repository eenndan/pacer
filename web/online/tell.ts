// Stands in for src/clubs/tell.ts (SRV-101): who made a club can tell it a result or a lap from where it stands. Organisers copied an address, went to the club and pasted it, or typed the times from memory.
import type { Attach } from '../src/community/types'
import type { Club } from '../src/social/contracts'
export const mayTell = (club: Pick<Club, 'mine' | 'member'>): boolean => !!club.mine && club.member
export const tellClub = async (club: string, words: string, goes: string | Attach, day?: { on: string; trackId?: string }): Promise<void> => {
  const [{ clubTop }, { openSay }] = await Promise.all([import('../src/social/lists'), import('./told')])
  openSay(await clubTop(club), [], words, goes, day)
}
