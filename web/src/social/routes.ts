// The hash routes (WEB-98). A hash, not a path: the page is static files under a relative base, and
// the service worker answers one navigation, the page itself. No hash is Home, with the drop screen at its
// top (WEB-102); #/analyse is the analysis app alone. index.html has the first rule too, for the first paint.

import type { FeedScope } from './contracts'

export type Route =
  | { page: 'analyse' }
  | { page: 'home'; scope: FeedScope; q?: string }   // q: the filters, as typed (filters.ts)
  | { page: 'search'; q: string }
  | { page: 'activity' }
  | { page: 'tracks' }
  | { page: 'records' }
  | { page: 'lap'; id: string; vs: string | null }
  | { page: 'session'; id: string }   // a shared session (WEB-109): the id is its best lap's
  | { page: 'study'; id: string; vs: string | null }
  | { page: 'learn'; id: string; vs: string | null; q: string }   // a lap corner by corner (WEB-120); q: `c=4`, the corner
  | { page: 'track'; id: string; q?: string }   // q: the leaderboard's filters (filters.ts)
  | { page: 'explore' }
  | { page: 'clubs' | 'challenges' }   // WEB-126
  | { page: 'club' | 'challenge'; id: string; q?: string }   // id 'new': the form; q: a club's leaderboard, or what the form starts from
  | { page: 'watch'; id: string | null }   // laps one after another (WEB-118), from this one on
  | { page: 'vs'; a: string; b: string }   // two drivers, by handle (WEB-112)
  | { page: 'user'; handle: string; tab?: UserTab }
  | { page: 'me'; tab?: MeTab }   // the laps saved to study (WEB-107); who sees what (WEB-111); progress, goals and rivals (WEB-119)
  | { page: 'library' }   // my own recordings (WEB-127)
  | { page: 'mine'; a: string | null; b: string | null }   // a lap of one against a lap of another: `recording.lap`
  | { page: 'more'; path: string; args: string[]; q: string }   // WEB-204: a page of src/pages/, looked up there by its path
  | { page: 'lost' }

const TABS = ['laps', 'videos', 'progress', 'goals', 'saved', 'privacy'] as const, THEIRS = ['videos', 'progress', 'collections'] as const
export type MeTab = (typeof TABS)[number]
export type UserTab = (typeof THEIRS)[number]   // WEB-216

export function parseRoute(hash: string): Route {
  if (hash === '') return { page: 'home', scope: 'everyone' }
  const cut = hash.indexOf('?'), q = cut < 0 ? '' : hash.slice(cut + 1), asked = q ? { q } : {}
  if (cut >= 0) hash = hash.slice(0, cut)
  if (!hash.startsWith('#/') || hash === '#/analyse') return { page: 'analyse' }
  let p: string[]
  try {
    p = hash.slice(2).split('/').map(decodeURIComponent)
  } catch {
    return { page: 'lost' }
  }
  const [a, b, c, d, e] = p
  if (a === '' && p.length === 1) return { page: 'home', scope: 'everyone', ...asked }
  if (a === 'following' && p.length === 1) return { page: 'home', scope: 'following', ...asked }
  if (a === 'library') return p.length === 1 ? { page: 'library' } : b === 'compare' && p.length <= 4 ? { page: 'mine', a: c || null, b: d || null } : { page: 'lost' }
  if (a === 'search' && p.length === 1) return { page: 'search', q: new URLSearchParams(q).get('q') ?? '' }
  if (a === 'activity' && p.length === 1) return { page: 'activity' }
  if (a === 'tracks' && p.length === 1) return { page: 'tracks' }
  if (a === 'records' && p.length === 1) return { page: 'records' }
  if (a === 'explore' && p.length === 1) return { page: 'explore' }
  if ((a === 'clubs' || a === 'challenges') && p.length === 1) return { page: a }
  if ((a === 'club' || a === 'challenge') && b && p.length === 2) return { page: a, id: b, ...asked }
  if (a === 'watch' && p.length <= 2) return { page: 'watch', id: b || null }
  if (a === 'vs' && b && c && p.length === 3) return { page: 'vs', a: b, b: c }
  if (a === 'me' && p.length === 1) { const tab = TABS.find((t) => t === q); return tab ? { page: 'me', tab } : { page: 'me' } }
  if (a === 'session' && b && p.length === 2) return { page: 'session', id: b }
  if (a === 'track' && b && p.length === 2) return { page: 'track', id: b, ...asked }
  if (a === 'u' && b && p.length === 2) { const tab = THEIRS.find((t) => t === q); return tab ? { page: 'user', handle: b, tab } : { page: 'user', handle: b } }
  if (a === 'lap' && b && c === 'vs' && d && p.length === 4 && b !== d) return { page: 'more', path: 'compare', args: [d, b], q }   // two laps are the studio's (WEB-212), the reference first
  if (a === 'lap' && b && (p.length === 2 || (c === 'vs' && d && p.length === 4))) return { page: 'lap', id: b, vs: d ?? null }
  if (a === 'lap' && b && c === 'analysis' && (p.length === 3 || (d === 'vs' && e && p.length === 5))) return { page: 'study', id: b, vs: e ?? null }
  if (a === 'learn' && b && (p.length === 2 || (c === 'vs' && d && p.length === 4))) return { page: 'learn', id: b, vs: d ?? null, q }
  // Which of these there are only the pages' registry knows (SocialApp.tsx): this module is read by scripts that have no glob.
  if (/^[a-z]+$/.test(a!) && !OLD.has(a!)) return { page: 'more', path: a!, args: p.slice(1).filter(Boolean), q }
  return { page: 'lost' }
}
/** The pages above, whose wrong addresses are nobody else's. */
const OLD = new Set(['', 'analyse', 'following', 'library', 'search', 'activity', 'tracks', 'records', 'explore', 'clubs', 'challenges', 'club', 'challenge', 'watch', 'vs', 'me', 'session', 'track', 'u', 'lap', 'learn'])
const at = (path: string, ...args: string[]): string => `#/${[path, ...args.map(encodeURIComponent)].join('/')}`

export const to = {
  home: (scope: FeedScope, q = '') => `#/${scope === 'following' ? scope : ''}${q && `?${q}`}`,
  search: (text: string) => `#/search${text && `?q=${encodeURIComponent(text)}`}`,
  lap: (id: string, vs?: string | null) => `#/lap/${encodeURIComponent(id)}${vs ? `/vs/${encodeURIComponent(vs)}` : ''}`,
  study: (id: string, vs?: string | null) => `#/lap/${encodeURIComponent(id)}/analysis${vs ? `/vs/${encodeURIComponent(vs)}` : ''}`,
  learn: (id: string, vs?: string | null) => `#/learn/${encodeURIComponent(id)}${vs ? `/vs/${encodeURIComponent(vs)}` : ''}`,
  session: (id: string) => `#/session/${encodeURIComponent(id)}`,
  track: (id: string, q = '') => `#/track/${encodeURIComponent(id)}${q && `?${q}`}`,
  club: (id: string, q = '') => `#/club/${encodeURIComponent(id)}${q && `?${q}`}`,
  /** WEB-256: everybody's best of a day, laid over each other. */
  clubDay: (id: string, day: string) => at('clubday', id, day),
  challenge: (id: string, q = '') => `#/challenge/${encodeURIComponent(id)}${q && `?${q}`}`,
  versus: (a: string, b: string) => `#/vs/${encodeURIComponent(a)}/${encodeURIComponent(b)}`,
  watch: (id: string) => `#/watch/${encodeURIComponent(id)}`,
  mine: (a: string, b?: string | null) => `#/library/compare/${a}${b ? `/${b}` : ''}`,
  user: (handle: string) => `#/u/${encodeURIComponent(handle)}`,
  // WEB-204: src/pages/
  /** Up to four laps; the first is the reference. */
  compare: (...ids: string[]) => at('compare', ...ids),
  messages: (thread?: string) => (thread ? at('messages', thread) : '#/messages'),
  /** SRV-46: one track, one date. `key`: out of a link. */
  day: (id: string, key?: string) => `${at('day', id)}${key ? `?k=${key}` : ''}`,
  days: () => '#/days',
  duel: (id: string) => at('duel', id),
  duels: () => '#/duels',
  reviews: () => '#/reviews',
  /** `note`: it opens where that note is. */
  review: (id: string, note?: string) => at('review', id) + (note ? `?n=${encodeURIComponent(note)}` : ''),
  analysis: (id: string) => at('analysis', id),
  stories: (handle: string) => at('stories', handle),
  recap: (session: string) => at('recap', session),
  /** WEB-282: the corners for the next session, at a track by its name. */
  card: (track?: string) => (track ? at('card', track) : '#/card'),
  puzzle: () => '#/puzzle',
  /** Friends' laps out of files (WEB-229); of one track, its board. */
  friends: (trackId?: string) => (trackId ? at('friends', trackId) : '#/friends'),
  /** What friends said in their files, turn by turn (WEB-287). */
  talk: (id: string) => at('talk', id),
  collection: (id: string) => at('collection', id),
}
