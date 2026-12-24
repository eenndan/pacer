// Activity (WEB-105): what others did about the user's laps, newest first. Opening it is reading it: what was new
// is marked while the page is open, and the dot on the navigation goes.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { compareHref } from '../compare/href'
import { api } from './api'
import type { ActivityItem } from './contracts'
import { onGone, spared, standing } from './gone'
import { to } from './routes'
import { Avatar, Failed, Heading, lineOf, nth } from './ui'
import { showUnread } from './unread'

const ago = (at: number, now: number): string => {
  const m = Math.max(0, Math.round((now - at) / 60_000))
  return m < 1 ? 'now' : m < 60 ? `${m} min` : m < 24 * 60 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`
}

function What({ item }: { item: ActivityItem }) {
  const { lap, by, challenge: c } = item, at = lap && `${lap.trackName}, ${lap.vehicleClass}`
  const mine = lap && <a href={to.lap(lap.id)}>{lapTime(lap.lapTimeS)} at {lap.trackName}</a>
  switch (item.kind) {
    case 'like': return <>liked your {mine}</>
    case 'comment': return <>on your {mine}: “{item.text}”</>
    case 'reply': return <>replied to you on <a href={to.lap(lap!.id)}>{lapTime(lap!.lapTimeS)} at {lap!.trackName}</a>: “{item.text}”</>
    case 'mention': return <>mentioned you on <a href={to.lap(lap!.id)}>{lapTime(lap!.lapTimeS)} at {lap!.trackName}</a>: “{item.text}”</>
    case 'follow': return <>follows you now</>
    case 'beaten': return <>beat your {lap!.vehicleClass} record at {lap!.trackName} with <a href={to.lap(by!.id, lap!.id)}>{lapTime(by!.lapTimeS)}</a>, {(lap!.lapTimeS - by!.lapTimeS).toFixed(3)} s quicker</>
    case 'goal': return <>reached your goal at {at}: <a href={to.lap(lap!.id)}>{lapTime(lap!.lapTimeS)}</a> beats {lapTime(item.targetS)}. <a href="#/me?goals">My goals</a></>
    case 'ending': return <>in <a href={to.challenge(c!.id)}>{c!.title}</a>: its last day began, and your {mine} is {nth(item.rank!)} of {item.of}</>
    case 'ended': return <>in <a href={to.challenge(c!.id)}>{c!.title}</a>: it has ended, and you are {nth(item.rank!)} of {item.of} with your {mine}</>
    case 'passed': return <>passed you in <a href={to.challenge(c!.id)}>{c!.title}</a> with <a href={to.lap(by!.id, lap!.id)}>{lapTime(by!.lapTimeS)}</a>, {(lap!.lapTimeS - by!.lapTimeS).toFixed(3)} s quicker than your best there</>
    case 'corner-lost': return <>took {item.text} from you at {at}: {(item.corner!.ms / 1000).toFixed(2)} s quicker in C{item.corner!.n}. <a href={`${compareHref(lap!.id, by!.id)}?p=c${item.corner!.n}`}>Compare</a></>
    case 'rival': return <>, your rival, is ahead of you at {at}: <a href={to.lap(by!.id, lap!.id)}>{lapTime(by!.lapTimeS)}</a>, {(lap!.lapTimeS - by!.lapTimeS).toFixed(3)} s quicker than your best</>
  }
}

const OWN: ActivityItem['kind'][] = ['goal', 'ending', 'ended']
export default function Activity() {
  const [items, set] = useState<ActivityItem[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, say] = useState<string | null>(null)
  const since = useRef(0)
  const more = (cursor: string | null) => standing(() => api.activity(cursor)).then((p) => {
    if (!cursor) since.current = p.seenAt
    set((was) => [...(cursor && was ? was : []), ...p.items])
    setNext(p.next)
    say(null)
    if (!cursor) return api.seen(p.items[0]?.at ?? 0).then(() => showUnread(0), () => {})   // not kept: the dot stays, nothing else
  }).catch((e) => say(lineOf(e)))
  useEffect(() => void more(null), [])
  useLayoutEffect(() => onGone((gone, here) => { set((was) => was && spared(was, gone, 'feed')!); if (!here) void more(null) }), [])
  const now = Date.now()
  return (
    <div class="soc-activity">
      <header class="soc-head"><Heading title="Activity" /><p class="note">Accounts are not connected yet: what is tagged Sample was done by this browser's invented drivers.</p></header>
      {error ? <Failed line={error} retry={() => void more(null)} /> : null}
      {items?.length ? (
        <ol class="soc-panel">
          {items.map((i) => (
            <li key={i.id} class={i.at > since.current ? 'new' : undefined}>
              <a href={to.user(i.who.handle)} tabIndex={-1} aria-hidden="true"><Avatar user={i.who} /></a>
              <p><a href={to.user(i.who.handle)}><b>{OWN.includes(i.kind) ? 'You' : i.who.name}</b></a>{i.kind === 'rival' ? '' : ' '}<What item={i} />{i.at > since.current ? <span class="soc-sr"> (new)</span> : null}</p>
              <span class="note tnum">{i.sample ? <span class="soc-tag">Sample</span> : null} <time dateTime={new Date(i.at).toISOString()}>{ago(i.at, now)}</time></span>
            </li>
          ))}
        </ol>
      ) : items ? <p class="note soc-empty">Nothing yet. Share a lap, and what others make of it shows here.</p> : error ? null : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
      {next ? <button type="button" onClick={() => void more(next)}>Show more</button> : null}
    </div>
  )
}
