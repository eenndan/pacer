// The way to a new comparison post (WEB-222): small, so that every page may import it.
import type { Drawing } from '../compare/drawing'
import { to } from '../social/routes'

/** Drawn in the studio, on its way to the first note of the post (WEB-230). */
let drawn: { drawing: Drawing; text: string } | null = null
export const carry = (d: typeof drawn): void => { drawn = d }
export const carried = (): typeof drawn => { const d = drawn; drawn = null; return d }

/** The lap one's own is held against in an answer: the lap to learn from, or, where that is one's own, the other (SRV-59: who was learned from had no answer to give). */
export const againstOf = <L extends { mine?: boolean }>(x: { a: L; b: L }): L => (x.b.mine && !x.a.mine ? x.a : x.b)
/** What the reader may answer with: a comparison of the same two the same way round says nothing new. */
export const answersOf = <L extends { id: string; mine?: boolean }>(x: { a: L; b: L }, laps: L[]): L[] => { const b = againstOf(x); return laps.filter((p) => p.id !== b.id && (b !== x.b || p.id !== x.a.id)) }
/** An answer that is to be spoken goes by the studio, which knows nothing of it: which one it is waits here, for the same two laps, once. */
let spoken: { a: string; b: string; id: string } | null = null
export const speakAnswer = (s: typeof spoken): void => { spoken = s }
export const spokenAnswer = (a: string, b: string): { answers?: string } => { const s = spoken; spoken = null; return s && s.a === a && s.b === b ? { answers: s.id } : {} }

/** `a` learns from `b`; `atM`: metres along b, where the first note is to be. */
export const composeHref = (d: { a: string; b: string; atM?: number; toM?: number; answers?: string; more?: readonly string[]; standsM?: number; seat?: number; look?: string; /** talk/keep.ts: a talk that waits to be posted. */ talk?: string }): string => {
  const q = new URLSearchParams({ a: d.a, b: d.b })
  for (const k of ['atM', 'toM', 'answers', 'more', 'standsM', 'seat', 'look', 'talk'] as const) if (d[k] !== undefined) q.set(k, String(d[k]))
  return `${to.analysis('new')}?${q}`
}
export const editHref = (id: string): string => `${to.analysis('new')}?edit=${encodeURIComponent(id)}`
