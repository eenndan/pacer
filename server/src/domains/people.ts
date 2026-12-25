// People to each other: follow, mute, block, rival, report; comments under a lap; lessons.
import * as comments from './people/comments'
import * as lessons from './people/lessons'
import type { SocialPart, Table } from './table'

export const social = { ...comments.social, ...lessons.social } satisfies SocialPart

export const more = {
  staff: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
