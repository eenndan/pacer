// 7 Recap (community.md §4.7). Nothing is kept: all of it is worked out from the laps (recap/work.ts, fetched when asked).
import type { Recap } from '../types'

/** Of a shared session (its post's id), of the recording that is open ('open'), of one in the library (`r.` and its token), or of a time: the reader's, or `handle`'s. */
export const recap = (of: Recap['of'], handle?: string): Promise<Recap> => import('../../recap/work').then((m) => ('session' in of ? m.taleOfSession(of.session) : m.taleOfTime(of.from, of.to, handle))).then((t) => t.recap)
