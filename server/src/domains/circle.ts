// What the pages work with themselves: the reader and whom they know, records on every device.
import type { Table } from './table'

export const more = {
  circle: {},
  kept: {},
} satisfies Record<string, Table>

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
