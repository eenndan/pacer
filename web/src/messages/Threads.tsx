// The list of conversations (WEB-220).
import { useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import type { Message, Thread } from '../community/types'
import { More } from '../social/grow'
import { to } from '../social/routes'
import { Heading, Later } from '../social/ui'
import { Faces, first, nameOf } from './faces'
import { Starters } from './Starters'
import { ago, full } from './when'

const clubs = () => import('../clubs/MyRows')
function lineOf(t: Thread, m: Message | null): string {
  if (!m) return 'Say hello'
  const who = m.mine ? 'You: ' : t.people.length > 1 ? `${first(m.from)}: ` : ''
  if (m.deleted) return `${who}message deleted`
  if (m.text) return who + m.text
  if (m.talk) return `${who}talked over a comparison`
  const k = m.attach?.ref.kind
  return `${who}${k === 'compare' ? 'sent a comparison' : k === 'lap' ? 'sent a lap' : 'sent something to look at'}`
}
function Row(props: { t: Thread; on: boolean }) {
  const { t, on } = props, news = t.unread > 0 && !on
  return (
    <a class={`ms-row ${news ? 'new' : ''}`} href={to.messages(t.id)} aria-current={on ? 'page' : undefined}>
      <Faces people={t.people} size={56} />
      <span class="ms-what"><b>{nameOf(t)}</b><span class="ms-last"><span>{lineOf(t, t.last)}</span>{t.last ? <time title={full(t.last.at)}> · {ago(t.last.at)}{t.sample ? ' · Sample' : ''}</time> : null}</span></span>
      {t.muted ? <Icon name="speaker-slash" size={18} label="Muted" class="ms-quiet" /> : null}
      {news ? <span class="ms-dot" role="img" aria-label={`${t.unread} new`} /> : null}
    </a>
  )
}
export function Threads(props: { all: Thread[] | null; error: string | null; retry: () => void; /** There are older ones. */ more?: () => void; open: string | null; signedIn: boolean | null; onNew: (from: HTMLElement) => void; onJoin: () => void }) {
  const [met, meet] = useState(false), { open } = props, all = met && props.all ? [...props.all].sort((a, b) => Number(!!a.sample) - Number(!!b.sample)) : null, asks = (all ?? []).filter((t) => t.request), rest = (all ?? []).filter((t) => !t.request)
  const [box, go] = useState<'all' | 'asks'>(() => 'all'), shown = box === 'asks' && asks.length ? asks : rest
  return (
    <section class="ms-list" aria-label="Conversations">
      <header class="k-top ms-head"><Heading title="Messages" class="k-title" /><button type="button" class="k-icon-btn" aria-label="New message" title="New message" onClick={(e) => props.onNew(e.currentTarget)}><Icon name="pencil-simple" /></button></header>
      {asks.length ? <div class="ms-seg"><Segmented label="Which conversations" value={shown === asks ? 'asks' : 'all'} onChange={go} options={[{ value: 'all', label: 'All' }, { value: 'asks', label: `Requests ${asks.length}` }]} /></div> : null}
      <nav class="ms-rows" aria-label="Conversations">
        {props.error ? null : <Starters look="strip" onReady={() => meet(true)} />}
        {props.error ? <Empty title={props.error} icon="warning-circle" action={{ label: 'Try again', onClick: props.retry }} /> : null}
        {!all && !props.error ? [0, 1, 2, 3, 4].map((i) => <div key={i} class="ms-row"><Skeleton w={56} h={56} radius="50%" /><span class="ms-what"><Skeleton w="42%" h={14} /><Skeleton w="70%" h={12} /></span></div>) : null}
        {props.signedIn && !props.error && box !== 'asks' ? <Later quiet load={clubs} with={{}} /> : null}
        {shown.map((t) => <Row key={t.id} t={t} on={t.id === open} />)}
        {all && props.more ? <><More more={props.more} /><div class="ms-row" aria-hidden="true"><Skeleton w={56} h={56} radius="50%" /><span class="ms-what"><Skeleton w="42%" h={14} /><Skeleton w="70%" h={12} /></span></div></> : null}
        {all && !all.length ? props.signedIn === false
          ? <Empty title="Talk about a lap, on the lap" icon="paper-plane-tilt" action={{ label: 'Make a profile', onClick: props.onJoin }} />
          : <Empty title="No conversations yet" icon="paper-plane-tilt" action={{ label: 'Write to a driver', onClick: (e) => props.onNew(e.currentTarget as HTMLElement) }} /> : null}
      </nav>
    </section>
  )
}
