// One's own comment changed, and the moment to take a delete back (WEB-117): on a lap's page and beside its corners (LearnLap).

import type { RefObject } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { api } from './api'
import './comments.css'
import { COMMENT_MAX, type Comment } from './contracts'
import { MentionInput } from './MentionInput'
import { failed } from './ui'

/** How long "Undo" is offered, ms; it waits while it is pointed at or has the keyboard. Well inside the contract's UNDO_S. */
const OFFER_MS = 8000

/** Whether a field has the keyboard: what an answer brings then takes it from nobody (WEB-137). */
export const typing = (): boolean => !!document.activeElement?.matches('input, select, textarea')

const drafts = new Map<string, string>()
/** Words not sent yet, by what they are about; for as long as the page is open, so another comparison, another corner or the way
 *  to sign in and back loses none (WEB-137). `sent`: those are gone; what was typed since stays. */
export function useDraft(key: string): [text: string, set: (v: string) => void, sent: (v: string) => void] {
  const [, draw] = useState(0), set = (v: string) => { if (v) drafts.set(key, v); else drafts.delete(key); draw((n) => n + 1) }
  return [drafts.get(key) ?? '', set, (v) => { if (drafts.get(key) === v) set('') }]
}

/** One's own comment, being written anew. `done`: as it is now, or null: left as it was. */
export function Rewrite(props: { c: Comment; done: (now: Comment | null) => void }) {
  const [text, setText] = useState(props.c.text), [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => { const e = field.current!; e.focus(); e.setSelectionRange(e.value.length, e.value.length) }, [])
  const save = (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    api.editComment(props.c.id, text).then(props.done, (err) => { say(failed(err)); setBusy(false) })
  }
  return (
    <form class="soc-say soc-rewrite" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); props.done(null) } }}>
      <MentionInput field={field} up long label="Your comment" max={COMMENT_MAX} value={text} onValue={setText} />
      <button type="submit" disabled={busy || !text.trim()}>Save</button><button type="button" onClick={() => props.done(null)}>Cancel</button>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </form>
  )
}

/** A comment just deleted; without an `id` there is nothing to bring back. */
export interface Gone { id: string; line: string }
/** Says so, with the keyboard on "Undo"; when the time is up, the focus goes to `back`. */
export function Undo(props: { gone: Gone | null; onUndo: () => void; onEnd: () => void; back: RefObject<HTMLElement> }) {
  const { gone } = props, undo = useRef<HTMLButtonElement>(null), asked = useRef<Gone | null>(null)   // pressed twice is once (WEB-132)
  useEffect(() => {
    if (!gone) return
    if (!typing()) undo.current?.focus({ preventScroll: true })
    const t = setInterval(() => {
      if (performance.now() < until || undo.current?.matches(':focus-visible') || undo.current?.parentElement?.matches(':hover')) return
      if (document.activeElement === undo.current) props.back.current?.focus({ preventScroll: true })
      props.onEnd()
    }, 250), until = performance.now() + OFFER_MS
    return () => clearInterval(t)
  }, [gone])
  return <div class="soc-toast" role="status">{gone ? <p><span>{gone.line}</span>{gone.id ? <button type="button" ref={undo} onClick={() => { if (asked.current !== gone) { asked.current = gone; props.onUndo() } }}>Undo</button> : null}</p> : null}</div>
}
