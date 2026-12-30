// Whoever speaks in a lap file, as somebody to show, and when (WEB-287).
import { isoOf } from '../days/when'
import type { Reader } from '../community/reader'
import type { User } from '../social/contracts'
import type { Person } from './letter'

const DAY_MS = 864e5
/** The day it is here, as a file says it: its midnight by the world's clock, whatever that clock has. In Los Angeles a lap sent at half past three was "Yesterday" an hour later (SRV-99.39). */
export const dayNow = (now = Date.now()): number => Date.parse(`${isoOf(now)}T00:00:00Z`)
/** A file says the day it was sent, and no hour. */
export const dayAgo = (at: number, now = Date.now()): string => { const n = Math.max(0, Math.round((dayNow(now) - at) / DAY_MS)); return n < 1 ? 'Today' : n < 2 ? 'Yesterday' : n < 14 ? `${n} days ago` : `${Math.floor(n / 7)} weeks ago` }
export const faceOf = (r: Reader, p: Person): User => r.person(`f:${p.handle}:${p.name}`) ?? { id: `f:${p.handle}:${p.name}`, ...p, homeTrackId: null, bio: '' }
