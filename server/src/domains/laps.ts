// One lap: sharing, its video, its words, who sees it, files in and out, deleting.
import type { SocialPart } from './table'
import { lost } from '../ctx'
import { lapsBy } from '../dress'

export const social = {
  post: async (c, id) => { const p = (await lapsBy(c, [String(id)], true)).get(String(id)); if (!p) throw lost('That lap'); return p },
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
