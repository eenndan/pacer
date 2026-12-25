// People to each other: follow, mute, block, rival, report; comments under a lap; lessons.
import type { SocialPart, Table } from './table'

export const social = {
} satisfies SocialPart

export const more = {
  staff: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
