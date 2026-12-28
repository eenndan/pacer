// Messages, places and reactions, stories, duels, days: a file each in talk/.
import type { Ctx } from '../ctx'
import type { Table } from './table'
import { beside } from './talk/beside'
import { close, days } from './talk/days'
import { duels, settle } from './talk/duels'
import { messages, requests, scrub, undo } from './talk/messages'
import { places } from './talk/places'
import { over, stories } from './talk/stories'

export const community = { messages, beside, places, stories, duels, days } satisfies Record<string, Table>
export const more = { requests, undo } satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [scrub, over, settle, close]
