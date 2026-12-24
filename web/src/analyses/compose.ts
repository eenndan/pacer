// The way to a new comparison post (WEB-222): small, so that every page may import it.
import { to } from '../social/routes'

/** `a` learns from `b`; `atM`: metres along b, where the first note is to be. */
export const composeHref = (d: { a: string; b: string; atM?: number; toM?: number; answers?: string }): string => {
  const q = new URLSearchParams({ a: d.a, b: d.b })
  for (const k of ['atM', 'toM', 'answers'] as const) if (d[k] !== undefined) q.set(k, String(d[k]))
  return `${to.analysis('new')}?${q}`
}
export const editHref = (id: string): string => `${to.analysis('new')}?edit=${encodeURIComponent(id)}`
