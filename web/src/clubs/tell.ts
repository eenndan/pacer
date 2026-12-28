// To tell a whole club something takes a server (online/told.tsx, SRV-99): online, `online/tell.ts` stands here.
import type { Attach } from '../community/types'
import type { Club } from '../social/contracts'
/** Whether the reader can say something to everybody in it. */
export const mayTell = (_club: Pick<Club, 'mine' | 'member'>): boolean => false
/** Opens the sheet with these words in it, to be changed before they go; what goes with them is an address, or a lap or a comparison as itself. */
export const tellClub = async (_club: string, _words: string, _goes: string | Attach, /** A day to come: it is asked who comes. */ _day?: { on: string; trackId?: string }): Promise<void> => {}
