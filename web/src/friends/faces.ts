// Whoever speaks in a lap file, as somebody to show, and when (WEB-287).
import type { Reader } from '../community/reader'
import type { User } from '../social/contracts'
import type { Person } from './letter'

const DAY_MS = 864e5
/** A file says the day it was sent, and no hour. */
export const dayAgo = (at: number, now = Date.now()): string => { const n = Math.max(0, Math.floor(now / DAY_MS) - Math.floor(at / DAY_MS)); return n < 1 ? 'Today' : n < 2 ? 'Yesterday' : n < 14 ? `${n} days ago` : `${Math.floor(n / 7)} weeks ago` }
export const faceOf = (r: Reader, p: Person): User => r.person(`f:${p.handle}:${p.name}`) ?? { id: `f:${p.handle}:${p.name}`, ...p, homeTrackId: null, bio: '' }
