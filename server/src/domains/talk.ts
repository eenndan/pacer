// Messages, places and reactions, stories, duels.
import type { Table } from './table'

export const community = {
  messages: {},
  places: {},
  stories: {},
  duels: {},
} satisfies Record<string, Table>

export const more = {
  undo: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
