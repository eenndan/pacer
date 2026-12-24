// 5 Duels (community.md §4.5). Collection: `duels`.
import type { Duel, DuelDraft } from '../types'
import { soon } from './stub'

/** Everyone's, or one driver's: asked of me first, then the running, then the finished, the last first. */
export const duels = (_handle?: string): Promise<Duel[]> => Promise.resolve([])
export const duel = (_id: string): Promise<Duel> => soon()
export const askDuel = (_d: DuelDraft): Promise<Duel> => soon()
export const answerDuel = (_id: string, _accept: boolean): Promise<Duel> => soon()
/** By whoever asked, while it is not answered. */
export const dropDuel = (_id: string): Promise<void> => soon()
