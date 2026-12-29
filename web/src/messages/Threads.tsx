// The list of conversations (WEB-220).
import type { JSX } from 'preact'
import { useState } from 'preact/hooks'
import { startThread } from '../community/api/messages'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import type { Message, Thread } from '../community/types'
import { More } from '../social/grow'
import { to } from '../social/routes'
import { Heading, Later } from '../social/ui'
import type { Between } from './between'
import { Faces, first, nameOf } from './faces'
import { Starters } from './Starters'
import { open as unanswered, type Still } from '../drivers/waiting'
import { ago, full } from './when'

const clubs = () => import('../clubs/MyRows'), drivers = () => import('../drivers/Line')
function lineOf(t: Thread, m: Message | null): string {
  if (!m) return 'Nothing said yet'
  const who = m.mine ? 'You: ' : t.people.length > 1 ? `${first(m.from)}: ` : ''
  if (m.deleted) return `${who}message deleted`
  if (m.text) return who + m.text
  if (m.talk) return `${who}talked over a comparison`
  const k = m.attach?.ref.kind
  return `${who}${k === 'compare' ? 'sent a comparison' : k === 'lap' ? 'sent a lap' : 'sent something to look at'}`
}
/** `x`: what else is between the two. It is the line where it came after the last word; what waits for the reader is named all the same. */
function Row(props: { t: Thread; on: boolean; x?: Between; still: readonly Still[]; two: readonly Between[] }) {
  const { t, on, x, still } = props, news = (t.unread > 0 || x?.row.waits === 'me') && !on, that = x && !t.unread && x.at > (t.last?.at ?? 0) ? x : null, at = that?.at ?? t.last?.at
  return (
    <a class={`ms-row ${news ? 'new' : ''}`} href={to.messages(t.id)} aria-current={on ? 'page' : undefined}>
      <Faces people={t.people} size={56} />
      <span class="ms-what"><b>{nameOf(t)}</b><span class="ms-last"><span>{that ? that.line : lineOf(t, t.last)}</span>{at ? <time title={full(at)}> · {ago(at)}{t.sample ? ' · Sample' : ''}</time> : null}</span></span>
      {x?.row.waits === 'me' && !that ? <span class="ms-waits">{x.row.kind === 'duel' ? 'Duel' : 'Review'}</span> : null}
      {!news && !that && x?.row.waits !== 'me' && unanswered(t, still, props.two) ? <span class="ms-waits">Not answered</span> : null}
      {t.muted ? <Icon name="speaker-slash" size={18} label="Muted" class="ms-quiet" /> : null}
      {news ? <span class="ms-dot" role="img" aria-label={t.unread ? `${t.unread} new` : 'Waits for you'} /> : null}
    </a>
  )
}
/** Somebody one has not written with, and there is something between the two all the same. A conversation is begun by the press; where they take none, it leads to the thing itself. */
function New({ x }: { x: Between }) {
  const go = (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); startThread([x.who.handle]).then((t) => { location.hash = to.messages(t.id) }, () => { location.hash = x.href }) }
  return (
    <a class={`ms-row ${x.row.waits === 'me' ? 'new' : ''}`} href={x.href} onClick={go}><Avatar user={x.who} size={56} />
      <span class="ms-what"><b>{x.who.name}</b><span class="ms-last"><span>{x.line}</span><time title={full(x.at)}> · {ago(x.at)}</time></span></span>
      {x.row.waits === 'me' ? <span class="ms-dot" role="img" aria-label="Waits for you" /> : null}
    </a>
  )
}
export function Threads(props: { all: Thread[] | null; still: readonly Still[]; error: string | null; retry: () => void; /** Between the reader and somebody, besides words. */ two: readonly Between[]; /** There are older ones. */ more?: () => void; open: string | null; signedIn: boolean | null; onNew: (from: HTMLElement) => void; onJoin: () => void }) {
  const [met, meet] = useState(false), { open } = props, all = met && props.all ? [...props.all].sort((a, b) => Number(!!a.sample) - Number(!!b.sample)) : null, asks = (all ?? []).filter((t) => t.request), rest = (all ?? []).filter((t) => !t.request)
  // Of each the last, but for one that waits for the reader. Of the sample's own none but in their conversations: they ask everybody.
  const by = new Map<string, Between>()
  for (const x of props.two) if (!x.row.sample && (x.row.waits === 'me' || by.get(x.who.id)?.row.waits !== 'me')) by.set(x.who.id, x)
  const known = new Set((all ?? []).flatMap((t) => (t.group ? [] : t.people.map((u) => u.id)))), fresh = [...by.values()].filter((x) => !known.has(x.who.id))
  const [box, go] = useState<'all' | 'asks'>(() => 'all'), shown = box === 'asks' && asks.length ? asks : rest
  const rows: { at: number; sample: number; node: JSX.Element }[] = shown.map((t) => { const x = t.group || !t.people[0] ? undefined : by.get(t.people[0].id); return { at: Math.max(t.last?.at ?? 0, x?.at ?? 0), sample: +!!t.sample, node: <Row key={t.id} t={t} on={t.id === open} x={x} still={props.still} two={props.two} /> } })
  if (shown === rest && all) for (const x of fresh) rows.push({ at: x.at, sample: 0, node: <New key={x.who.id} x={x} /> })
  // One only opened, and nothing said, goes last: it stood on top of all with "Say hello", and was read as news.
  rows.sort((a, b) => a.sample - b.sample || b.at - a.at)
  return (
    <section class="ms-list" aria-label="Conversations">
      <header class="k-top ms-head">{props.open ? <h2 class="k-title">Messages</h2> /* the page is the conversation then, and it is that whose name one hears first */ : <Heading title="Messages" class="k-title" />}<button type="button" class="k-icon-btn" aria-label="New message" title="New message" onClick={(e) => props.onNew(e.currentTarget)}><Icon name="pencil-simple" /></button></header>
      {asks.length ? <div class="ms-seg"><Segmented label="Which conversations" value={shown === asks ? 'asks' : 'all'} onChange={go} options={[{ value: 'all', label: 'All' }, { value: 'asks', label: `Requests ${asks.length}` }]} /></div> : null}
      <nav class="ms-rows" aria-label="Conversations">
        {props.error ? null : <Starters look="strip" onReady={() => meet(true)} />}
        {props.error ? <Empty title={props.error} icon="warning-circle" action={{ label: 'Try again', onClick: props.retry }} /> : null}
        {!all && !props.error ? [0, 1, 2, 3, 4].map((i) => <div key={i} class="ms-row"><Skeleton w={56} h={56} radius="50%" /><span class="ms-what"><Skeleton w="42%" h={14} /><Skeleton w="70%" h={12} /></span></div>) : null}
        {props.signedIn && !props.error && box !== 'asks' ? <><Later quiet load={drivers} with={{}} /><Later quiet load={clubs} with={{}} /></> : null}
        {rows.map((r) => r.node)}
        {all && props.more ? <><More more={props.more} /><div class="ms-row" aria-hidden="true"><Skeleton w={56} h={56} radius="50%" /><span class="ms-what"><Skeleton w="42%" h={14} /><Skeleton w="70%" h={12} /></span></div></> : null}
        {all && !rows.length ? props.signedIn === false
          ? <Empty title="Talk about a lap, on the lap" icon="paper-plane-tilt" action={{ label: 'Make a profile', onClick: props.onJoin }} />
          : <Empty title="No conversations yet" icon="paper-plane-tilt" action={{ label: 'Write to a driver', onClick: (e) => props.onNew(e.currentTarget as HTMLElement) }} /> : null}
      </nav>
    </section>
  )
}
