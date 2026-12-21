// The hash routes (WEB-98). A hash, not a path: the page is static files under a relative base, and
// the service worker answers one navigation, the page itself. No hash is the analysis app, whose
// first screen stays the drop zone.

import type { FeedScope } from './contracts'

export type Route =
  | { page: 'analyse' }
  | { page: 'home'; scope: FeedScope }
  | { page: 'tracks' }
  | { page: 'lap'; id: string; vs: string | null }
  | { page: 'track'; id: string }
  | { page: 'user'; handle: string }
  | { page: 'me' }
  | { page: 'lost' }

export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/') || hash === '#/analyse') return { page: 'analyse' }
  let p: string[]
  try {
    p = hash.slice(2).split('/').map(decodeURIComponent)
  } catch {
    return { page: 'lost' }
  }
  const [a, b, c, d] = p
  if (a === '' && p.length === 1) return { page: 'home', scope: 'everyone' }
  if (a === 'following' && p.length === 1) return { page: 'home', scope: 'following' }
  if (a === 'tracks' && p.length === 1) return { page: 'tracks' }
  if (a === 'me' && p.length === 1) return { page: 'me' }
  if (a === 'track' && b && p.length === 2) return { page: 'track', id: b }
  if (a === 'u' && b && p.length === 2) return { page: 'user', handle: b }
  if (a === 'lap' && b && (p.length === 2 || (c === 'vs' && d && p.length === 4))) return { page: 'lap', id: b, vs: d ?? null }
  return { page: 'lost' }
}

export const to = {
  lap: (id: string, vs?: string | null) => `#/lap/${encodeURIComponent(id)}${vs ? `/vs/${encodeURIComponent(vs)}` : ''}`,
  track: (id: string) => `#/track/${encodeURIComponent(id)}`,
  user: (handle: string) => `#/u/${encodeURIComponent(handle)}`,
}
