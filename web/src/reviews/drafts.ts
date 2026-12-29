// A review not sent yet (WEB-220): it outlives a reload, and is this browser's alone.
import { useEffect, useRef, useState } from 'preact/hooks'
import { atOnce, collection, onKept } from '../community/store'
import type { NoteKind } from '../community/types'

export interface NoteDraft { key: string; kind: NoteKind; atM: number; toM?: number; corner: number | null; text: string; /** Whoever wrote it chose the corner: it is not only the one the page began at. */ said?: true }
/** `chosen`: the first thing to work on, as pressed. What older drafts hold as `first` may have chosen itself, and is not read (SRV-97.10). */
export interface Draft { notes: NoteDraft[]; chosen?: number; summary: string; writing?: string; /** An answer by voice waits (talk/keep.ts): it lives as long as this does. */ talk?: true }
const kept = collection<Draft & { id: string }>('~review-drafts'), now_ = atOnce<Draft & { id: string }>('~review-drafts'), NONE: Draft = { notes: [], summary: '' }
/** What is still to be written of each: a draft that was sent must not come back by it (WEB-261). */
const timers = new Map<string, { t: number; now: () => void }>()
export const forget = (id: string): Promise<void> => { clearTimeout(timers.get(id)?.t); timers.delete(id); now_.drop(id); return kept.remove(id) }
// Reloaded or closed right after a word, or while a slow computer still sends it: what waits is written now (WEB-280).
addEventListener('pagehide', () => { for (const { now } of [...timers.values()]) now() })
/** `drafted`: which requests have one, for the board. */
export const drafted = async (): Promise<Set<string>> => new Set((await kept.list()).map((d) => d.id))
/** The draft of a change: of that version alone, or one that was begun before would write over a newer one. */
export const changing = (v: { id: string; at: number; changed?: number }): string => `change:${v.id}:${v.changed ?? v.at}`
/** `from`: what it begins with where nothing is kept: a review that was sent, to be put right. */
export function useDraft(id: string, from?: () => Draft): [Draft, (change: Partial<Draft>) => void] {
  // What the page before this one had not finished keeping is there at once, and is newer than what it had kept.
  const [d, set] = useState<Draft>(() => now_.get(id) ?? from?.() ?? NONE), now = useRef(d), mine = useRef<Partial<Draft>>({})
  const write = (): void => {
    clearTimeout(timers.get(id)?.t); timers.delete(id)
    const is = now.current, { notes, chosen, summary, writing, talk } = is, some = notes.length || chosen !== undefined || summary || writing || talk
    // Taken from beside it once the store has it, unless there is more by then.
    void (some ? kept.put(whole(id, is)) : kept.remove(id) /* nothing left of it: nor in the store */).then(() => { if (now.current === is && !timers.has(id)) now_.drop(id) }).catch(() => {})
  }
  useEffect(() => {
    let on = true
    if (now_.get(id)) write()
    void kept.get(id).then((k) => {
      if (!on || !k) return
      const m = mine.current
      // On a slow computer one writes before this has come: it is laid together, and nothing written over (SRV-97.35).
      if (Object.keys(m).length) { now.current = { ...k, ...m, notes: m.notes ? [...k.notes.filter((n) => !m.notes!.some((x) => x.key === n.key)), ...m.notes].sort((a, b) => a.atM - b.atM) : k.notes }; now_.put(whole(id, now.current)); write() } else if (now_.get(id)) return; else now.current = k
      set(now.current)
    }).finally(() => { read.current = true })
    return () => { on = false }
  }, [id])
  const read = useRef(false)
  // Written on another device meanwhile (SRV-18); not under the hand of who writes here.
  if (import.meta.env.VITE_ONLINE) useEffect(() => onKept((names) => { if (names.includes('my-reviews') && !timers.has(id) && !now_.get(id)) void kept.get(id).then((k) => { if (!timers.has(id) && !now_.get(id) /* the store has not our last word yet */ && JSON.stringify(k ?? from?.() ?? NONE) !== JSON.stringify(now.current)) { now.current = k ?? from?.() ?? NONE; set(now.current) } }) }), [id])
  return [d, (change) => {
    now.current = { ...now.current, ...change }
    if (!read.current) mine.current = { ...mine.current, ...change }
    set(now.current)
    now_.put(whole(id, now.current))
    clearTimeout(timers.get(id)?.t)
    timers.set(id, { t: window.setTimeout(write, 400), now: write })
    if (change.notes || change.chosen !== undefined) write()   // a note is whole when it is added, and a corner once it is pressed; only typing is waited for
  }]
}
const whole = (id: string, { notes, chosen, summary, writing, talk }: Draft): Draft & { id: string } => ({ id, notes, summary, ...(chosen === undefined ? {} : { chosen }), ...(writing ? { writing } : {}), ...(talk ? { talk } : {}) })
