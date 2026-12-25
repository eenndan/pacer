// Comparisons, collections, reviews, the puzzle: each in its own file under study/.
import type { Ctx } from '../ctx'
import { analyses } from './study/analyses'
import { collections } from './study/collections'
import { laid } from './study/laid'
import { due as puzzled, puzzle } from './study/puzzle'
import { reviews, undo } from './study/reviews'
import type { Table } from './table'

export const community = { analyses, collections, reviews, puzzle } satisfies Record<string, Table>
export const more = { undo, laid } satisfies Record<string, Table>

/** For whatever these are attached to: many at once, each as the reader may see it, by id. */
export { analysesBy } from './study/analyses'
export { collectionsBy } from './study/collections'
export { asksBy } from './study/reviews'

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [...puzzled]
