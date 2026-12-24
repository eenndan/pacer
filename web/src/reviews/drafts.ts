// A review not sent yet (WEB-220): it outlives a reload, and is this browser's alone.
import { useEffect, useRef, useState } from 'preact/hooks'
import { collection } from '../community/store'
import type { NoteKind } from '../community/types'

export interface NoteDraft { key: string; kind: NoteKind; atM: number; corner: number | null; text: string }
export interface Draft { notes: NoteDraft[]; first: number | null; summary: string; writing?: string }
const kept = collection<Draft & { id: string }>('~review-drafts'), NONE: Draft = { notes: [], first: null, summary: '' }
export const forget = (id: string): Promise<void> => kept.remove(id)
/** `drafted`: which requests have one, for the board. */
export const drafted = async (): Promise<Set<string>> => new Set((await kept.list()).map((d) => d.id))
export function useDraft(id: string): [Draft, (change: Partial<Draft>) => void] {
  const [d, set] = useState<Draft>(NONE), now = useRef(d), timer = useRef(0)
  useEffect(() => { let on = true; void kept.get(id).then((k) => { if (on && k) { now.current = k; set(k) } }); return () => { on = false } }, [id])
  return [d, (change) => {
    now.current = { ...now.current, ...change }
    set(now.current)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { const { notes, first, summary, writing } = now.current; if (notes.length || summary || writing) void kept.put({ id, notes, first, summary, ...(writing ? { writing } : {}) }).catch(() => {}) }, 400)
  }]
}
