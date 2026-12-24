// 9 "Where is the time?" (community.md §4.9). Collection: `guesses`.
import type { Puzzle, PuzzleGuess } from '../types'
import { soon } from './stub'

/** Weeks since the first Monday, UTC. */
export const thisWeek = (now = Date.now()): number => Math.floor((now - Date.UTC(2026, 10, 30)) / (7 * 864e5))
/** Without a week: this one's. */
export const puzzle = (_week?: number): Promise<Puzzle> => soon()
export const guess = (_id: string, _g: PuzzleGuess): Promise<Puzzle> => soon()
