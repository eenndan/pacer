// Which part of Activity each kind of news belongs to, for the chips over the list and for what a person wants none of (SRV-101). Plain data and no import: the server counts by the same (server/src/domains/activity.ts).
export type Shelf = 'race' | 'talk' | 'laps' | 'who'
/** What can be put away by itself: the shelves, and what clubs say, which is on the shelf of talk and is not talk with the reader. */
export type Part = Shelf | 'club'
export const PARTS: readonly Part[] = ['race', 'talk', 'laps', 'who', 'club']
/** A kind that stands in none of them is always shown: what staff decided, and what is new here and not sorted yet. */
export const OF: Record<string, Part> = {
  like: 'laps', reaction: 'laps',
  comment: 'talk', reply: 'talk', mention: 'talk', message: 'talk', 'review-asked': 'talk', reviewed: 'talk', analysis: 'talk',
  follow: 'who', club: 'club', 'club-answer': 'club',
  beaten: 'race', 'corner-lost': 'race', passed: 'race', rival: 'race', goal: 'race', ending: 'race', ended: 'race', duel: 'race', 'duel-turn': 'race', 'duel-ended': 'race', friend: 'race', day: 'race', badge: 'race',
}
/** What a bell was rung for (SRV-99) was asked for by name: it stands under Racing, and is not put away with it. */
export const shelfOf = (kind: string): Shelf => { const p = kind === 'posted' ? 'race' : OF[kind]; return p === 'club' ? 'talk' : p ?? 'who' }

/** Those put away, as they are kept: "race laps". */
export const QUIET = 'pacer.quiet', QUIET_RE = /^(race|talk|laps|who|club)( (race|talk|laps|who|club)){0,4}$/
export function quiet(): ReadonlySet<Part> {
  try { const v = localStorage.getItem(QUIET) ?? ''; return new Set(QUIET_RE.test(v) ? v.split(' ') as Part[] : []) } catch { return new Set() }
}
export const isQuiet = (kind: string, of: ReadonlySet<Part>): boolean => { const p = OF[kind]; return !!p && of.has(p) }
export const partsOf = (shelf: Shelf | 'all'): readonly Part[] => (shelf === 'all' ? PARTS : shelf === 'talk' ? ['talk', 'club'] : [shelf])

/** Away (SRV-99): until this time nothing calls them but what people write to them, and staff; the switches stay as they are, and it ends by itself. */
export const AWAY = 'pacer.away'
const awayAt = (): number => { try { const v = localStorage.getItem(AWAY) ?? ''; return /^\d{13}$/.test(v) ? Number(v) : 0 } catch { return 0 } }
export const awayUntil = (now = Date.now()): number | null => { const at = awayAt(); return at > now ? at : null }
/** It ended by itself not long ago, and they have not said that they know. */
export const awayEnded = (now = Date.now()): number | null => { const at = awayAt(); return at && at <= now && at > now - 14 * 864e5 ? at : null }
