// A review not sent yet (WEB-220): it outlives a reload, and is this browser's alone.
import { useEffect, useRef, useState } from 'preact/hooks'
import { collection, onKept } from '../community/store'
import type { NoteKind } from '../community/types'

export interface NoteDraft { key: string; kind: NoteKind; atM: number; toM?: number; corner: number | null; text: string; /** Whoever wrote it chose the corner: it is not only the one the page began at. */ said?: true }
/** `chosen`: the first thing to work on, as pressed. What older drafts hold as `first` may have chosen itself, and is not read (SRV-97.10). */
export interface Draft { notes: NoteDraft[]; chosen?: number; summary: string; writing?: string; /** An answer by voice waits (talk/keep.ts): it lives as long as this does. */ talk?: true }
const kept = collection<Draft & { id: string }>('~review-drafts'), NONE: Draft = { notes: [], summary: '' }
/** What is still to be written of each: a draft that was sent must not come back by it (WEB-261). */
const timers = new Map<string, { t: number; now: () => void }>()
export const forget = (id: string): Promise<void> => { clearTimeout(timers.get(id)?.t); timers.delete(id); return kept.remove(id) }
// Reloaded or closed right after a word, or while a slow computer still sends it: what waits is written now (WEB-280).
addEventListener('pagehide', () => { for (const { now } of [...timers.values()]) now() })
/** One note more, before the page of it is open. */
export const begin = (id: string, n: Omit<NoteDraft, 'key'>): Promise<unknown> => kept.change(id, (was) => ({ ...(was ?? { id, ...NONE }), notes: [...(was?.notes ?? []), { key: crypto.randomUUID(), ...n }] }))
/** `drafted`: which requests have one, for the board. */
export const drafted = async (): Promise<Set<string>> => new Set((await kept.list()).map((d) => d.id))
/** The draft of a change: of that version alone, or one that was begun before would write over a newer one. */
export const changing = (v: { id: string; at: number; changed?: number }): string => `change:${v.id}:${v.changed ?? v.at}`
/** `from`: what it begins with where nothing is kept: a review that was sent, to be put right. */
export function useDraft(id: string, from?: () => Draft): [Draft, (change: Partial<Draft>) => void] {
  const [d, set] = useState<Draft>(from ?? NONE), now = useRef(d)
  useEffect(() => { let on = true; void kept.get(id).then((k) => { if (on && k) { now.current = k; set(k) } }); return () => { on = false } }, [id])
  // Written on another device meanwhile (SRV-18); not under the hand of who writes here.
  if (import.meta.env.VITE_ONLINE) useEffect(() => onKept((names) => { if (names.includes('my-reviews') && !timers.has(id)) void kept.get(id).then((k) => { if (!timers.has(id) && JSON.stringify(k ?? from?.() ?? NONE) !== JSON.stringify(now.current)) { now.current = k ?? from?.() ?? NONE; set(now.current) } }) }), [id])
  return [d, (change) => {
    now.current = { ...now.current, ...change }
    set(now.current)
    clearTimeout(timers.get(id)?.t)
    const write = () => { clearTimeout(timers.get(id)?.t); timers.delete(id); const { notes, chosen, summary, writing, talk } = now.current; if (notes.length || chosen !== undefined || summary || writing || talk) void kept.put({ id, notes, summary, ...(chosen === undefined ? {} : { chosen }), ...(writing ? { writing } : {}), ...(talk ? { talk } : {}) }).catch(() => {}); else void kept.remove(id).catch(() => {}) }   // nothing left of it: nor in the store
    timers.set(id, { t: window.setTimeout(write, 400), now: write })
    if (change.notes || change.chosen !== undefined) write()   // a note is whole when it is added, and a corner once it is pressed; only typing is waited for
  }]
}
