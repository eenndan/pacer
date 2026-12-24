// What people left along the lap (WEB-214): a reaction rises from its place as the kart passes it, a comment slides in for three
// seconds, one at a time. With reduced motion a reaction only shows and goes.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { placeReactions, reactAt } from '../community/api/places'
import { REACTIONS, REACTION_WORD, type PlaceReaction, type Reaction } from '../community/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { api } from '../social/api'
import type { Comment, LapPost } from '../social/contracts'
import { failed } from '../social/ui'
import type { Ticker } from '../social/watchHud'
import './Said.css'

export const GLYPH: Record<Reaction, string> = { fire: '🔥', clean: '✨', late: '🛑', how: '🤔', ouch: '😬' }
const SHOWN_MS = 3000, MOST = 8

export interface Along { comments: readonly Comment[]; reactions: readonly PlaceReaction[]; again: () => void }
/** What there is along a lap; asked for once the reader rests on it, and again when the comments were written in. */
export function useAlong(post: LapPost, on: boolean): Along {
  const [s, set] = useState<Omit<Along, 'again'>>({ comments: [], reactions: [] }), [n, more] = useState(0)
  useEffect(() => {
    if (!on) return
    let live = true
    void Promise.allSettled([api.comments(post.id), placeReactions(post.id)]).then(([c, r]) => {
      if (live) set({ comments: c.status === 'fulfilled' ? c.value.filter((x) => x.atM !== undefined && !x.replyTo) : [], reactions: r.status === 'fulfilled' ? r.value : [] })
    })
    return () => void (live = false)
  }, [post.id, on, n])
  return { ...s, again: () => more((x) => x + 1) }
}

export function Said(props: { post: LapPost; tick: Ticker; along: Along; on: boolean; onOpen: () => void }) {
  const { post, tick, along } = props, len = post.trace.lengthM
  const [said, say] = useState<Comment | null>(null), air = useRef<HTMLDivElement>(null), now = useRef(props)
  now.current = props
  const rise = (what: Reaction, f: number) => {
    const box = air.current
    if (!box || box.childElementCount >= MOST) return
    const e = document.createElement('span')
    e.textContent = GLYPH[what]
    e.style.left = `${6 + 82 * f}%`
    e.style.setProperty('--sway', `${Math.round(Math.random() * 36 - 18)}px`)
    e.addEventListener('animationend', () => e.remove())
    box.append(e)
  }
  useLayoutEffect(() => {
    let was = tick.f, timer = 0
    const off = tick.on((f) => {
      const from = was
      was = f
      if (!now.current.on || f <= from || f - from > 0.05) return   // sought there, or round to the line again
      const past = (m: number) => m / len > from && m / len <= f
      for (const r of along.reactions) if (past(r.atM)) rise(r.what, r.atM / len)
      const c = along.comments.find((x) => past(x.atM!))
      if (!c) return
      say(c)
      clearTimeout(timer)
      timer = window.setTimeout(() => say(null), SHOWN_MS)
    })
    return () => { off(); clearTimeout(timer) }
  }, [tick, along.comments, along.reactions])
  const [open, show] = useState(false)
  const react = (what: Reaction) => {
    const f = tick.f
    show(false)
    rise(what, f)
    reactAt(post.id, f * len, what).then(() => along.again(), (e) => toast(failed(e), { bad: true }))
  }
  return (
    <>
      <div class="w-air" ref={air} aria-hidden="true" />
      {said && props.on ? <button key={said.id} type="button" class="w-passing" onClick={props.onOpen}><Avatar user={said.author} size={24} /><span><b>{said.author.name}</b> {said.text}</span></button> : null}
      <div class={open ? 'w-react open' : 'w-react'} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); show(false) } }}>
        {open ? <div class="w-pick" role="group" aria-label="React at this place">{REACTIONS.map((r) => <button key={r} type="button" aria-label={REACTION_WORD[r]} title={REACTION_WORD[r]} onClick={() => react(r)}>{GLYPH[r]}</button>)}</div> : null}
        <button type="button" class="w-act" aria-expanded={open} aria-label="React at this place" title="React at this place" onClick={() => show(!open)}><Icon name={open ? 'x' : 'smiley'} size={28} /></button>
      </div>
    </>
  )
}
