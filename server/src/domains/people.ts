// People to each other: follow, mute, block, rival, report; comments under a lap; lessons.
import * as comments from './people/comments'
import { drivers } from './people/drivers'
import * as lessons from './people/lessons'
import { notices } from './people/notices'
import * as reports from './people/reports'
import * as ties from './people/ties'
import type { SocialPart, Table } from './table'

export const social = { ...comments.social, ...lessons.social, ...ties.social, ...reports.social } satisfies SocialPart

export const community = { drivers } satisfies Record<string, Table>
export const more = {
  staff: reports.staffTable,
  notices,
  ties: ties.ties,
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = [reports.tellReporters, reports.tellStaff, reports.forgetWho]
