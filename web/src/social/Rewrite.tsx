// One's own comment changed, and the moment to take a delete back (WEB-117): on a lap's page and beside its corners (LearnLap).

import { learned } from './meanwhile'
import type { RefObject } from 'preact'
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { api } from './api'
import './comments.css'
import { COMMENT_MAX, type Comment } from './contracts'
import { draftOf, keep, whose } from './draft'
import { MentionInput } from './MentionInput'
import { failed } from './ui'

/** How long "Undo" is offered, ms; it waits while it is pointed at or has the keyboard. Well inside the contract's UNDO_S. */
const OFFER_MS = 8000

/** Whether a field has the keyboard: what an answer brings then takes it from nobody (WEB-137). */
export const typing = (): boolean => !!document.activeElement?.matches('input, select, textarea')

/** Kept for the tab as it was typed, an empty field and the old words too: `=` stands before it, `>` once Save was pressed. */
const about = (c: Comment): string => `changed ${c.id}`, /** What stood there as it was begun: another device may have changed it since. */ first = (c: Comment): string => `${about(c)} began`, kept = (c: Comment, v: string): void => { keep(about(c), v); if (!v) keep(first(c), '') }
/** It was being changed when the page went, or another lap came: it still is, with what was written, until it is saved or one cancels (SRV-94). Not where the save had come through and only its answer had not. */
export const isChanging = (c: Comment): boolean => { const d = draftOf(about(c)); return !!d && !(d[0] === '>' && d.slice(1).trim() === c.text.trim()) }
/** One's own comment, being written anew. `done`: as it is now, or null: left as it was. */
export function Rewrite(props: { c: Comment; done: (now: Comment | null) => void }) {
  const [text, type] = useState(() => (isChanging(props.c) ? draftOf(about(props.c)).slice(1) : props.c.text)), [error, say] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const [opened] = useState((isChanging(props.c) && draftOf(first(props.c))) || props.c.text), began = (): string => draftOf(first(props.c)) || opened, field = useRef<HTMLInputElement>(null), setText = (v: string) => { type(v); kept(props.c, `=${v}`); keep(first(props.c), began()) }, cancel = () => { kept(props.c, ''); props.done(null) }
  useLayoutEffect(() => { if (isChanging(props.c)) return /* it stands there as before, and takes the keyboard from nobody */; const e = field.current!; e.focus(); e.setSelectionRange(e.value.length, e.value.length) }, [])
  const save = (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    setBusy(true)
    say(null)
    const sent = `>${text}`, by = whose()
    kept(props.c, sent)
    // Written on meanwhile, here or after another lap: that is still to be saved, and stays.
    const mine = (): boolean => whose() === by && draftOf(about(props.c)) === sent
    api.editComment(props.c.id, text, began()).then((now) => { if (mine()) kept(props.c, ''); else if (whose() === by && isChanging(props.c)) keep(first(props.c), now.text) /* what is written on goes on from this */; setBusy(false); props.done(now) }, (err) => { if (whose() === by) keep(first(props.c), learned({ text: began() }, err).text); if (mine()) kept(props.c, `=${text}`); say(failed(err)); setBusy(false) })
  }
  return (
    <form class="soc-say soc-rewrite" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); cancel() } }}>
      <MentionInput field={field} up long label="Your comment" max={COMMENT_MAX} value={text} onValue={setText} />
      <button type="submit" disabled={busy || !text.trim()}>Save</button><button type="button" onClick={cancel}>Cancel</button>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </form>
  )
}

/** A comment just deleted; without an `id` there is nothing to bring back. */
export interface Gone { id: string; line: string }
/** Says so, with the keyboard on "Undo"; when the time is up, the focus goes to `back`. */
export function Undo(props: { gone: Gone | null; onUndo: () => void; onEnd: () => void; back: RefObject<HTMLElement> }) {
  const { gone } = props, undo = useRef<HTMLButtonElement>(null), asked = useRef<Gone | null>(null)   // pressed twice is once (WEB-132)
  useLayoutEffect(() => {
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
