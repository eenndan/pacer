// One press drops a reaction where the lap stands (WEB-219), and "Comment here" beside it. `look`: 'row' under a player; 'media' over a picture.
//   <ReactionBar post={post} place={() => cursor.at} onComment={(f) => …} />
import { useEffect, useRef, useState } from 'preact/hooks'
import { mineAt, reactAt } from '../community/api/places'
import { REACTIONS, REACTION_WORD, type Reaction } from '../community/types'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { LapPost } from '../social/contracts'
import type { Corner } from '../social/learn'
import { failed } from '../social/ui'
import './place.css'
import { pop, useShown } from './show'
import { useReactions } from './use'
import { GLYPH, momentOf } from './words'

export interface ReactionBarProps {
  post: LapPost
  place: () => number | null
  corners?: readonly Corner[]
  /** Pauses there and opens the composer; also at the key C. Without it there is no such button. */
  onComment?: (f: number) => void
  look?: 'row' | 'media'
  /** Without the switch that hides what others said. */
  plain?: boolean
  class?: string
}
export function ReactionBar(props: ReactionBarProps) {
  const { post } = props, live = useReactions(post.id), [on, setOn] = useShown(), now = useRef(props), [at, setAt] = useState(0)
  now.current = props
  const L = post.trace.lengthM, all = live.data ?? [], mine = mineAt(all, at * L)
  // Which stretch it stands in decides what is pressed: a look four times a second is enough.
  useEffect(() => {
    const t = setInterval(() => { const f = now.current.place(); if (f !== null && !document.hidden) setAt((was) => (Math.floor((was * L) / 25) === Math.floor((f * L) / 25) ? was : f)) }, 250)
    return () => clearInterval(t)
  }, [post.id])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'c' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || !now.current.onComment || (e.target as HTMLElement).closest?.('input, textarea, select, dialog, [contenteditable]')) return
      e.preventDefault()
      now.current.onComment(now.current.place() ?? 0)
    }
    // A social page keeps its keys to itself (nav.ts): they are heard at its root.
    const root: EventTarget = document.getElementById('social') ?? window
    root.addEventListener('keydown', key as EventListener)
    return () => root.removeEventListener('keydown', key as EventListener)
  }, [])
  const react = (what: Reaction) => {
    const f = props.place() ?? 0, was = mineAt(all, f * L), next = was?.what === what ? null : what
    setAt(f)
    if (next) pop(post.id, next)
    const rest = was ? all.filter((x) => x !== was) : all
    live.set(next ? [...rest, { atM: f * L, what: next, at: Date.now(), user: { id: '', handle: '', name: 'You' }, mine: true as const }].sort((a, b) => a.atM - b.atM) : rest)
    reactAt(post.id, Math.min(L, f * L), next).then(live.set, (e) => { live.retry(); toast(failed(e), { bad: true }) })
  }
  const count = (r: Reaction) => all.filter((x) => x.what === r).length, where = momentOf(post, props.corners ?? [], at * L)
  return (
    <div class={`pl-bar ${props.look ?? 'row'} ${props.class ?? ''}`} role="group" aria-label={`React at ${where.text}`} data-theme={props.look === 'media' ? 'dark' : undefined}>
      {post.commentsFor ? null : REACTIONS.map((r) => (
        <button key={r} type="button" aria-pressed={mine?.what === r} aria-label={`${REACTION_WORD[r]}, ${count(r)} on this lap`} title={REACTION_WORD[r]} onClick={() => react(r)}><span aria-hidden="true">{GLYPH[r]}</span><small>{count(r) || ''}</small></button>
      ))}
      {props.plain ? null : <button type="button" class="pl-eye" aria-pressed={on} aria-label="Show comments and reactions as the lap plays" title={on ? 'Hide comments while it plays' : 'Show comments while it plays'} onClick={() => setOn(!on)}><Icon name={on ? 'eye' : 'eye-slash'} size={20} /></button>}
      {props.onComment && !post.commentsFor ? <button type="button" class="pl-say" title="Comment here (C)" onClick={() => props.onComment!(props.place() ?? 0)}><Icon name="chat-circle" size={18} />Comment here</button> : null}
    </div>
  )
}
