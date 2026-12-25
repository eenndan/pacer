// Tracks, records, leaderboards, goals, learning from others, progress.
import type { SocialPart } from './table'

export const social = {
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
