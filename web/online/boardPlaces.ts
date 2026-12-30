// Stands in for src/boards/places.ts in the online build: the server cuts the leaderboard (server/src/domains/tracks.ts).
import type * as own from '../src/boards/places'
import { ask } from './wire'

type Own = typeof own
export const boardPage: Own['boardPage'] = (trackId, filters, cursor) => ask('more/boards/board', [trackId, filters, cursor])
export const boardNear: Own['boardNear'] = (trackId: unknown, filters: unknown, what: unknown) => ask('more/boards/near', [trackId, filters, what])
