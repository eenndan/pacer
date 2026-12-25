// Messages, places and reactions, stories, duels: a file each in talk/.
import type { Ctx } from '../ctx'
import type { Table } from './table'
import { duels, settle } from './talk/duels'
import { messages, requests, scrub, undo } from './talk/messages'
import { places } from './talk/places'
import { over, stories } from './talk/stories'

export const community = { messages, places, stories, duels } satisfies Record<string, Table>
export const more = { requests, undo } satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = [scrub, over, settle]
