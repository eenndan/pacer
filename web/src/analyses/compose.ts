// The way to a new comparison post (WEB-222): small, so that every page may import it.
import type { Drawing } from '../compare/drawing'
import { to } from '../social/routes'

/** Drawn in the studio, on its way to the first note of the post (WEB-230). */
let drawn: { drawing: Drawing; text: string } | null = null
export const carry = (d: typeof drawn): void => { drawn = d }
export const carried = (): typeof drawn => { const d = drawn; drawn = null; return d }

/** `a` learns from `b`; `atM`: metres along b, where the first note is to be. */
export const composeHref = (d: { a: string; b: string; atM?: number; toM?: number; answers?: string; /** talk/keep.ts: a talk that waits to be posted. */ talk?: string }): string => {
  const q = new URLSearchParams({ a: d.a, b: d.b })
  for (const k of ['atM', 'toM', 'answers', 'talk'] as const) if (d[k] !== undefined) q.set(k, String(d[k]))
  return `${to.analysis('new')}?${q}`
}
export const editHref = (id: string): string => `${to.analysis('new')}?edit=${encodeURIComponent(id)}`
