// Stands in for src/boards/pages.ts in the online build: the server cuts the pages, and sends no more than one shows (server/src/pages.ts).
import type * as own from '../src/boards/pages'
import { ask } from './wire'

type Own = typeof own
export const recordsPage: Own['recordsPage'] = (picked, cursor) => ask('more/boards/records', [picked, cursor])
export const tracksPage: Own['tracksPage'] = (q, cursor) => ask('more/boards/tracks', [q, cursor])
export const wherePage: Own['wherePage'] = (q, friends, cursor) => ask('more/boards/where', [q, friends, cursor])
export const artOf: Own['artOf'] = async (ids) => {
  const all: Record<string, Awaited<ReturnType<Own['artOf']>>[string]> = {}
  for (let i = 0; i < ids.length; i += 300) Object.assign(all, await ask('more/boards/art', [ids.slice(i, i + 300)]))
  return all
}
