// Activity: what is told, how much is unread.
import type { SocialPart } from './table'

export const social = {
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
