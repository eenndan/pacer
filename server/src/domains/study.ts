// Comparisons, collections, reviews, the puzzle.
import type { Table } from './table'

export const community = {
  analyses: {},
  collections: {},
  reviews: {},
  puzzle: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
