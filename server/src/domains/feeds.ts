// Lists of laps and finding: Home, search, Explore, the shelf.
import type { SocialPart } from './table'
import { lapPage } from '../dress'
import { sql } from '../sql'

export const social = {
  /** Without its filters yet (SRV-4). */
  feed: async (c, cursor) => lapPage(c, sql`1`, cursor),
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
