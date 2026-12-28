// What others said and dropped, over the picture at its place (WEB-219): reactions fly up as the lap comes by, a comment slides in, one at a time.
// Put it in the box the video fills (position: relative); it lets every press through but one on the comment.
//   <PlaceLayer post={post} place={() => cursor.at} playing={playing} onOpen={(id) => …} />
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Comment, LapPost } from '../social/contracts'
import { Avatar } from '../kit/Avatar'
import { within } from './within'
import type { Corner } from '../social/learn'
import type { Reaction } from '../community/types'
import './place.css'
import { onPop, useShown } from './show'
import { useReactions, useThread } from './use'
import { GLYPH, momentOf } from './words'

export interface PlaceLayerProps {
  post: LapPost
  /** Where the picture stands, 0..1; null: nowhere yet. Read at each frame, so nothing has to be drawn anew. */
  place: () => number | null
  playing: boolean
  corners?: readonly Corner[]
  /** The comment was pressed: open the comments there. */
  onOpen?: (c: Comment) => void
  /** Reactions alone (a story). */
  quiet?: boolean
  /** The corner that goes round: what was said of it lay on it each time, and it was not seen (SRV-101). */
  round?: Corner | null
  /** Room to keep free, px: controls of the player's own. */
  foot?: number
  class?: string
}
/** A step longer than this is a jump: what lies between was not passed. */
const JUMP = 0.04
/** Standing still, a comment this near is the one meant. */
const NEAR_M = 6
const MOST = 14
const readFor = (text: string) => Math.min(6000, 2600 + 32 * text.length)

export function PlaceLayer(props: PlaceLayerProps) {
  const { post, playing } = props, L = post.trace.lengthM, [on] = useShown()
  const thread = useThread(post.id), reactions = useReactions(post.id)
  const [shown, show] = useState<Comment | null>(null), until = useRef(0), sky = useRef<HTMLDivElement>(null)
  const now = useRef({ props, thread: thread.data, reactions: reactions.data, on }), was = useRef<number | null>(null)
  now.current = { props, thread: props.round ? thread.data?.filter((c) => c.atM === undefined || !within(props.round, c.atM / L)) ?? null : thread.data, reactions: reactions.data, on }

  const fly = (what: Reaction, own = false) => {
    const box = sky.current
    if (!box || box.childElementCount >= MOST) return
    const e = document.createElement('span')
    e.textContent = GLYPH[what]
    if (own) e.className = 'own'
    e.style.setProperty('--x', `${Math.round(Math.random() * 56)}px`)
    e.style.setProperty('--turn', `${Math.round(Math.random() * 40 - 20)}deg`)
    e.addEventListener('animationend', () => e.remove(), { once: true })
    box.append(e)
  }
  useEffect(() => onPop((id, what) => { if (id === post.id) fly(what, true) }), [post.id])
  useLayoutEffect(() => { was.current = null; until.current = 0; show(null) }, [post.id])

  useEffect(() => {
    if (!on) { show(null); return }
    let frame = 0
    // Stopped here: what was said at this place is looked for anew.
    if (!playing) was.current = null
    const look = () => {
      const { props: p, thread: said, reactions: drops } = now.current, f = p.place(), from = was.current, t = performance.now()
      was.current = f
      if (f !== null) {
        const step = from === null ? 0 : f - from
        if (playing && step > 0 && step < JUMP) {
          for (const d of drops ?? []) { const at = d.atM / L; if (at > from! && at <= f) fly(d.what, d.mine) }
          if (!p.quiet && t > until.current - 1400) {
            const next = (said ?? []).filter((c) => c.atM !== undefined && !c.replyTo && c.atM / L > from! && c.atM / L <= f).pop()
            if (next) { until.current = t + readFor(next.text); show(next) }
          }
        } else if (!playing && !p.quiet && f !== from) {
          const near = (said ?? []).filter((c) => c.atM !== undefined && !c.replyTo).map((c) => [c, Math.abs(c.atM! - f * L)] as const).sort((a, b) => a[1] - b[1])[0]
          until.current = near && near[1] <= NEAR_M ? Infinity : 0
          show(near && near[1] <= NEAR_M ? near[0] : null)
        }
        if (until.current && until.current !== Infinity && t > until.current) { until.current = 0; show(null) }
      }
      frame = requestAnimationFrame(look)
    }
    if (playing && until.current === Infinity) until.current = performance.now() + 1500
    frame = requestAnimationFrame(look)
    return () => cancelAnimationFrame(frame)
  }, [playing, on, post.id])

  return (
    <div class={`pl ${props.class ?? ''}`} data-theme="dark" style={props.foot ? { '--foot': `${props.foot}px` } : undefined}>
      <div class="pl-sky" ref={sky} aria-hidden="true" />
      {shown && !(props.round && within(props.round, shown.atM! / L)) ? (
        <button key={shown.id} type="button" class="pl-said" aria-label={`${shown.author.name}: ${shown.text}. Open the comments`} disabled={!props.onOpen} onClick={(e) => { e.stopPropagation(); props.onOpen?.(shown) }}>
          <Avatar user={shown.author} size={28} /><span><b>{shown.author.name}<em>{momentOf(post, props.corners ?? [], shown.atM!).corner}</em></b><span>{shown.text}</span></span>
        </button>
      ) : null}
    </div>
  )
}
