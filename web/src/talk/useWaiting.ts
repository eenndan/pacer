// The talk that waits in a conversation or a review (WEB-268): found when its page is opened, its words written down as they are typed; taken out,
// its sound goes with it, and Undo brings both back.
import { useEffect, useRef, useState } from 'preact/hooks'
import { toast } from '../kit/toast'
import { lineOf } from '../social/ui'
import { draftIn, dropDraft, keepDraft, mute, wordsIn, type Draft } from './keep'

export interface Waiting { d: Draft | null; /** Null: it was sent, or taken out elsewhere. */ set: (d: Draft | null) => void; words: (s: string) => void; muted: () => void; remove: (back?: () => void) => void; /** What was typed is in the store. */ rest: () => Promise<void> }
/** `found`: told once of the one that was there. */
export function useWaiting(home: string, found: (d: Draft) => void): Waiting {
  const [d, set] = useState<Draft | null>(null), timer = useRef(0), typed = useRef<Draft | null>(null), alive = useRef(true)
  const rest = async () => { clearTimeout(timer.current); const t = typed.current; typed.current = null; if (t) await wordsIn(t.id, t.talk.words).catch(() => {}) }
  useEffect(() => {
    alive.current = true
    void draftIn(home).then((k) => { if (k && alive.current) { set(k); found(k) } }, console.error)
    return () => { alive.current = false; void rest() }
  }, [home])
  return {
    d, set, rest,
    words: (words) => { if (!d) return; const n = { ...d, talk: { ...d.talk, words } }; set(n); typed.current = n; clearTimeout(timer.current); timer.current = window.setTimeout(() => void rest(), 400) },
    muted: () => { if (!d) return; const { bytes: _, ...n } = d, m = { ...n, talk: mute(d.talk) }; set(m); void rest().then(() => keepDraft(m)).catch(() => {}) },
    remove: (back) => {
      if (!d) return
      const was = d
      clearTimeout(timer.current)
      typed.current = null
      set(null)
      void dropDraft(was.id).catch(() => {})
      toast('Talk removed', { action: { label: 'Undo', run: () => void keepDraft(was).then(() => { if (alive.current) { set(was); back?.() } }, (e) => toast(lineOf(e), { bad: true })) } })
    },
  }
}
