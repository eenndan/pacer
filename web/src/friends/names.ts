// Whom a file is for (WEB-287). There is no server: somebody who came here in a lap file is reached by a file and by nothing else, so every page
// that sends asks here first, and says what really happened. Pure, small: it is in the first chunks.
import type { LapPost, User } from '../social/contracts'

/** Somebody out of a lap file (lapFile.ts `driverOf` makes the id): what is written here never reaches them by itself. */
export const byFile = (u: { id: string }): boolean => u.id.startsWith('f:')
/** A lap of the sample: nobody drove it. */
export const invented = (p: Pick<LapPost, 'mine' | 'source'>): boolean => !p.mine && !p.source
/** `Dan`, `Dan and Mia`, `Dan, Mia and Carl`. */
export const and = (names: readonly string[]): string => (names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)
/** The friends whose laps these are, each once. */
export const friendsIn = (laps: readonly LapPost[]): User[] => [...new Map(laps.filter((p) => p.source === 'file' && !p.mine).map((p) => [p.author.id, p.author])).values()]
/** What the way to them is called. */
export const sendWord = (laps: readonly LapPost[]): string => { const who = friendsIn(laps); return who.length ? `Send to ${and(who.map((u) => u.name))}` : import.meta.env.VITE_ONLINE ? 'Save as a file' : 'Send to a friend as a file' }
/** A lap that may be handed on: my own, or one that came in a file. A sample driver's stays here. */
export const mayGo = (p?: LapPost | null): boolean => !!p && (!!p.mine || p.source === 'file')
