// What is still unread of somebody who was away for weeks (SRV-101, web/docs/walks/2026-12-29-seven-weeks.md): on Home and on their own page, before what others drove today. The number on the bell said that there
// was something and not what, and on one's own page there is no bell on a phone. In November's words with November's dates; who comes every few days never sees it, and it is nowhere twice: what was looked at goes.
import { useEffect, useState } from 'preact/hooks'
import { threads } from '../src/community/api/messages'
import type { Thread } from '../src/community/types'
import { Avatar } from '../src/kit/Avatar'
import { Icon } from '../src/kit/Icon'
import { ago, when } from '../src/kit/time'
import { LANG } from '../src/kit/lang'
import { lapTime } from '../src/app/format'
import { nameOf } from '../src/messages/faces'
import { LOOKS, hrefFor, rowsOf, type Row } from '../src/social/activityRows'
import { api } from '../src/social/api'
import { to } from '../src/social/routes'
import { awayUntil, isQuiet, quiet } from '../src/social/shelves'
import { plural, useAsync } from '../src/social/ui'
import { askUnread } from '../src/social/unread'
import './since.css'

const FAR = 14 * 864e5, MANY = 3, AWAY = 20e3
/** Shut by the reader, or looked at from here: for as long as the page is open. */
const seen = new Set<string>()
let shut = false
/** `whole`: what is new in Activity is all here, and none of it further back. */
interface Kept { since: number; talks: Thread[]; rows: Row[]; at: number[]; whole: boolean }
/** It was here since the page was opened: then it stays till it is empty, though Activity was looked at just now. */
let on = false, first = 0
async function left(): Promise<Kept | null> {
  if (shut || awayUntil()) return null
  const [news, all] = await Promise.all([api.activity(null), threads(null)]), off = quiet(), since = news.seenAt, fresh = news.items.filter((i) => i.at > since), old = Date.now() - FAR
  // In the order it happened: read from the top, the number on the bell goes down with it. Who only asks to write to one is not quoted.
  const rows = rowsOf(fresh.filter((i) => LOOKS[i.kind] && !isQuiet(i.kind, off))).sort((a, b) => a.at - b.at), talks = all.items.filter((t) => t.unread && t.last && t.people.length && !t.muted && !t.request).sort((a, b) => a.last!.at - b.last!.at)
  // Looked at in the last two weeks, and nobody waits for longer: then the numbers over the page say it all.
  on ||= (since < old && rows.length > 0) || talks.some((t) => t.last!.at < old)
  first ||= since < old ? since : 0
  return on ? { since: first, talks, rows, at: fresh.map((i) => i.at), whole: !news.next || fresh.length < news.items.length } : null
}

export default function Since(props: { /** On one's own page, whose best times it would push out of sight: that there is something, and the way to it. */ line?: boolean }) {
  const { data, set } = useAsync(left, [], 'still'), [, again] = useState(0)
  // It quotes others, who may have taken it back since, or have blocked one: come back to, the page asks again, as the feed below it does (SRV-98).
  useEffect(() => { let at = Date.now(); const turned = () => { if (!document.hidden && Date.now() - at > AWAY) { at = Date.now(); void left().then((v) => set(v ?? { since: 0, talks: [], rows: [], at: [], whole: true }), () => {}) } }; document.addEventListener('visibilitychange', turned); return () => document.removeEventListener('visibilitychange', turned) }, [])
  const talks = data?.talks.filter((t) => !seen.has(t.id)) ?? [], rows = data?.rows.filter((r) => !seen.has(r.key)) ?? [], n = talks.length + rows.length
  if (!data || shut || !n) return null
  /** Back before this page was gone, it stood there still. */
  const went = () => setTimeout(() => again((n) => n + 1), 400)
  // What was looked at from here counts as read, up to the first that was not.
  const look = (r: Row) => {
    seen.add(r.key)
    const next = Math.min(...rows.filter((x) => x !== r).flatMap((x) => x.items.map((i) => i.at))), to = Math.max(0, ...data.at.filter((at) => at < next))
    if (data.whole && to) void api.seen(to).then(askUnread, () => {})
    went()
  }
  const day = data.since ? new Date(data.since).toLocaleDateString(LANG, { day: 'numeric', month: 'long' }) : ''
  if (props.line) return <a class="sc-line" href="#/"><Icon name="bell" size={20} /><span><b>{plural(n, 'thing')}{data.whole ? '' : ' and more'}</b> {day ? `since you last looked, ${day}` : 'not read yet'}</span><Icon name="caret-right" size={16} /></a>
  return (
    <section class="sc" aria-labelledby="sc">
      <header><h2 id="sc">{day ? `Since you last looked, ${day}` : 'Not read yet'}</h2><button type="button" class="k-icon-btn" aria-label="Close" title="Close" onClick={() => { shut = true; again((n) => n + 1) }}><Icon name="x" size={20} /></button></header>
      <ul>
        {talks.slice(0, MANY).map((t) => <li key={t.id}><a href={to.messages(t.id)} onClick={() => { seen.add(t.id); went() }}><Avatar user={t.people[0]!} size={40} /><span><b>{nameOf(t)}</b> wrote to you{t.last?.text ? <>: <q>{t.last.text}</q></> : null}<time title={when(t.last!.at)}>{ago(t.last!.at)}</time></span></a></li>)}
        {rows.slice(0, MANY).map((r) => { const i = r.items[0]!, theirs = i.kind === 'rival' && i.by ? i.by : null   // their lap, and not at once the two side by side
          return <li key={r.key}><a href={theirs ? to.lap(theirs.id) : hrefFor(r)} onClick={() => look(r)}><Avatar user={i.who} size={40} /><span>{LOOKS[r.kind]!.own ? <b>You</b> : <b>{i.who.name}</b>} {r.items.length > 1 ? `and ${r.items.length - 1} more ` : ''}{LOOKS[r.kind]!.text(r)}<time title={when(r.at)}>{theirs ? `${lapTime(theirs.lapTimeS)} · ` : ''}{ago(r.at)}</time></span></a></li> })}
      </ul>
      {rows.length > MANY || !data.whole ? <a class="k-btn small" href="#/activity">All of it in Activity</a> : talks.length > MANY ? <a class="k-btn small" href={to.messages()}>All messages</a> : null}
    </section>
  )
}
