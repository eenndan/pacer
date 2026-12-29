// One message (WEB-220): the words, what is attached, the reactions, and what can be done with it.
import { focusBack } from '../kit/back'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { CompareCard } from '../community/CompareCard'
import { REACTIONS, REACTION_WORD, type Message, type Reaction } from '../community/types'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { linked } from '../social/linked'
import { to } from '../social/routes'
import { Voice } from '../talk/Voice'
import { first } from './faces'
import { placeOf, spotAt, spotsOf } from './places'
import { MARKS } from './reactions'
import { useCannot } from './cannot'
import { full } from './when'
import type { User } from '../social/contracts'

export interface BubbleProps {
  m: Message; of?: Message; to: readonly User[]
  /** The first and the last of what one driver said in one go. */
  head: boolean; tail: boolean; group: boolean; open: boolean
  onOpen: (on: boolean) => void; onReact: (what: Reaction | null) => void; onAnswer: () => void; onHere: () => void; onTalk: () => void; onUnsend: () => void; onGo: (id: string) => void
}
/** "At C4": once the corners of the laps are known. */
function At(props: { m: Message }) {
  const [n, set] = useState<string | null>(null), { attach } = props.m, at = placeOf(attach)
  useEffect(() => {
    let on = true
    if (at && attach && !attach.gone) void spotsOf(attach.laps, attach.ref.kind === 'compare').then((s) => { if (on) set(spotAt(s, at) ? `At C${spotAt(s, at)!.n}` : `At ${Math.round(at.atM)} m`) }, () => {})
    return () => { on = false }
  }, [at?.atM])
  return n ? <span class="ms-at"><Icon name="map-pin" size={16} fill />{n}</span> : null
}
export function Bubble(props: BubbleProps) {
  const cannot = useCannot(props.m.mine && !props.m.deleted ? props.m.attach ?? null : null)(props.to)
  const { m, of, open } = props, does = m.reacted ? REACTIONS.filter((k) => m.reacted!.counts[k]) : [], pinned = m.attach && !m.attach.gone && (m.attach.ref.kind === 'compare' || m.attach.ref.kind === 'lap')
  // Its emoji go as one is chosen, or by Escape: back to what opened them, and not on to the next message.
  const box = useRef<HTMLLIElement>(null), was = useRef(open)
  useLayoutEffect(() => { if (was.current && !open) focusBack(box.current?.querySelector('[aria-expanded]')); was.current = open }, [open])
  const pressed = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button')) props.onOpen(!open) }
  return (
    <li ref={box} class={`ms-m ${m.mine ? 'mine' : ''} ${props.head ? 'begins' : ''} ${props.tail ? 'ends' : ''} ${does.length ? 'does' : ''}`} id={`m-${m.id}`}>
      {m.mine ? null : props.tail ? <a class="ms-face" href={to.user(m.from.handle)} aria-label={m.from.name}><Avatar user={m.from} size={28} /></a> : <span class="ms-face" />}
      <div class="ms-col">
        {props.group && props.head && !m.mine ? <span class="ms-by">{first(m.from)}</span> : null}
        {of ? <button type="button" class="ms-quote" onClick={() => props.onGo(of.id)}><Icon name="arrow-counter-clockwise" size={14} /><span>{of.mine ? 'You' : <bdi>{first(of.from)}</bdi>}: {of.text || (of.talk ? 'a talk' : 'a comparison')}</span></button> : null}
        <div class="ms-line">
          <div class="ms-body" title={full(m.at)}>
            {m.talk && m.attach?.ref.kind === 'compare' ? <Voice id={m.id} a={m.attach.ref.a} b={m.attach.ref.b} seat={m.attach.ref.seat} talk={m.talk}><CompareCard of={m.attach} from={m.id} sent={m.mine} class="ms-card" /></Voice> : m.attach ? <CompareCard of={m.attach} from={m.id} sent={m.mine} class="ms-card" /> : null}
            {m.deleted ? <p class="ms-text gone">Message deleted</p> : m.text ? <p class="ms-text" onClick={pressed}>{linked(m.text)}</p> : null}
          </div>
          {m.deleted ? null : <span class="ms-do">
            <button type="button" class="k-icon-btn" aria-label="React" aria-expanded={open} onClick={() => props.onOpen(!open)}><Icon name="smiley" size={20} /></button>
            <button type="button" class="k-icon-btn" aria-label="Answer" onClick={props.onAnswer}><Icon name="chat-circle" size={20} /></button>
          </span>}
        </div>
        {does.length ? <button type="button" class="ms-does" aria-label={`Reactions: ${does.map((k) => `${REACTION_WORD[k]} ${m.reacted!.counts[k]}`).join(', ')}`} onClick={() => props.onOpen(!open)}>{does.map((k) => <Icon key={k} name={MARKS[k]} size={16} fill class={m.reacted!.mine === k ? 'mine' : ''} />)}{does.reduce((n, k) => n + m.reacted!.counts[k]!, 0) > 1 ? <b>{does.reduce((n, k) => n + m.reacted!.counts[k]!, 0)}</b> : null}</button> : null}
        {pinned && !m.deleted ? <span class="ms-under"><At m={m} />{m.mine ? null : <button type="button" class="ms-here" onClick={props.onHere}>{placeOf(m.attach) ? 'Reply at this place' : 'Reply about a corner'}</button>}{m.attach?.ref.kind === 'compare' ? <button type="button" class="ms-here" onClick={props.onTalk}>Record your voice</button> : null}</span> : null}
        {cannot ? <span class="ms-cannot"><Icon name="lock-simple" size={14} />{cannot}</span> : null}
        {open ? (
          <div class="ms-pop" role="group" aria-label="React or answer">
            {REACTIONS.map((k) => <button key={k} type="button" aria-label={REACTION_WORD[k]} title={REACTION_WORD[k]} aria-pressed={m.reacted?.mine === k} onClick={() => props.onReact(m.reacted?.mine === k ? null : k)}><Icon name={MARKS[k]} size={24} fill={m.reacted?.mine === k} /><small>{REACTION_WORD[k]}</small></button>)}
            <i aria-hidden="true" />
            <button type="button" onClick={props.onAnswer}><Icon name="chat-circle" size={24} /><small>Answer</small></button>
            {m.mine ? <button type="button" onClick={props.onUnsend}><Icon name="trash" size={24} /><small>Delete</small></button> : import.meta.env.VITE_ONLINE ? <button type="button" onClick={(e) => { const from = e.currentTarget; void import('../social/Moderate').then((x) => x.openModeration(from, { user: m.from, thing: { kind: 'message', id: m.id } }, () => {})) }}><Icon name="warning-circle" size={24} /><small>Report</small></button> : null}
          </div>
        ) : null}
      </div>
    </li>
  )
}
