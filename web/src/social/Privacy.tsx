// Who sees what (WEB-111), under "Settings" on one's own page: what a new lap starts as, who may comment, whom one muted, blocked and
// reported, what a shared lap holds, and the way to take all of it back. Its own chunk.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import { COMMENTERS, MESSAGERS, type Commenters, type Messagers, type HiddenGroups, type Privacy as Rules, type Report, type User } from './contracts'
import { refreshFeed } from './kept'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { Group, Line, Pick } from './settingsParts'
import { told } from './mine'
import { to } from './routes'
import { openUnweigh } from './weight'
import { WhoSees } from './WhoSees'
import { Avatar, Failed, WHO, day, failed, plural, useAsync } from './ui'

const TALK: Record<Commenters, string> = { everyone: 'Everyone', followers: 'Followers', nobody: 'Nobody' }, WRITE: Record<Messagers, string> = { everyone: 'Everyone', following: 'People I follow, others ask', only: 'Only people I follow', nobody: 'Nobody new' }
const HOLDS = ['Your name and handle', "The track's name, length and outline", 'The lap time, how sure GPS is of it, and its thirds; of a session, every lap', 'Speed, line and g-forces along the lap', 'Class, conditions and caption', 'That another logger recorded it, where one did', 'Kart type and tyre age, if you typed them; your weight only for whom you chose', 'The day you shared it', "With a video: the lap's picture and sound"]
const LEFT = ['The place on Earth', "The recording's file name", 'When it was recorded', 'The camera']

const THING = (r: Report): string => (r.kind === 'analysis' ? 'comparison' : r.kind === 'notice' ? 'problem' : r.kind === 'club-post' ? 'club news' : r.kind === 'club-answer' ? 'answer' : /-(comment|word)$/.test(r.kind) ? 'comment' : r.kind)
const ONE = (r: Report): string => (r.kind === 'club-post' ? 'Club news' : r.kind === 'club-answer' ? 'An answer' : `A ${THING(r)}`)
const whatOf = (r: Report): string => (r.about ? `The ${r.kind} ${r.about.name}` : !r.who && !r.text ? `${ONE(r)} you reported` : r.kind === 'driver' ? r.who!.name : !r.who ? `“${r.text ?? ''}”` : `${r.who.name}'s ${THING(r)}`)

function Drivers(props: { title: string; none: string; undo: string; list: User[]; off: (u: User) => void }) {
  return (
    <section aria-label={props.title}>
      <h3>{props.title}</h3>
      {props.list.length ? (
        <ul class="soc-people">
          {props.list.map((u) => (
            <li key={u.id}><a class="soc-who" href={to.user(u.handle)}><Avatar user={u} /><span><b>{u.name}</b> <span class="note">@{u.handle}</span></span></a>
              <button type="button" class="k-btn small" aria-label={`${props.undo} ${u.name}`} onClick={() => props.off(u)}>{props.undo}</button></li>
          ))}
        </ul>
      ) : <p class="note">{props.none}</p>}
    </section>
  )
}

/** The clubs and challenges one hid (WEB-173). */
function Groups(props: { of: HiddenGroups; show: (kind: 'club' | 'challenge', id: string) => void }) {
  const rows = [...props.of.clubs.map((c) => ['club', c.id, c.name, to.club(c.id)] as const), ...props.of.challenges.map((c) => ['challenge', c.id, c.title, to.challenge(c.id)] as const)]
  return (
    <section aria-label="Hidden">
      <h3>Hidden clubs and challenges</h3>
      {rows.length ? <ul class="soc-people">{rows.map(([kind, id, name, href]) => <li key={id}><p><a class="soc-link" href={href}>{name}</a> <span class="note">{kind}</span></p><button type="button" class="k-btn small" aria-label={`Show ${name}`} onClick={() => props.show(kind, id)}>Show</button></li>)}</ul>
        : <p class="note">None hidden</p>}
    </section>
  )
}

function Reported(props: { list: Report[]; off: (r: Report) => void }) {
  return (
    <section aria-label="Reported">
      <h3>Reported</h3>
      <p class="note">They stay in this browser: nobody else reads them.</p>
      {props.list.length ? (
        <ul class="soc-people">
          {props.list.map((r) => (
            <li key={r.id}>
              <p><b>{whatOf(r)}</b>{r.lap ? <span class="note tnum"> {lapTime(r.lap.lapTimeS)} at {r.lap.trackName}</span> : null}{r.text ? <> “{r.text}”</> : null}<br /><span class="note">{r.reason} · {day(r.at)}{r.note ? <><br /><bdi>{r.note}</bdi></> : null}</span></p>
              <button type="button" class="k-btn small" aria-label={`Undo the report of ${r.about?.name ?? r.who?.name ?? ONE(r)}`} onClick={() => props.off(r)}>Undo</button>
            </li>
          ))}
        </ul>
      ) : <p class="note">Nothing reported</p>}
    </section>
  )
}

/** `onGone`: what one shared was deleted, so the counts above are others. */
export default function Privacy(props: { onGone: () => void }) {
  const load = () => Promise.all([api.privacy(), api.hidden(), api.reports(), api.hiddenGroups(), api.weighed()])
  const page = useAsync(load, [])
  const [error, say] = useState<string | null>(null)
  const [sure, setSure] = useState(false), [gone, setGone] = useState<string | null>(null)
  if (page.error) return <Failed line={page.error} retry={page.retry} />
  if (!page.data) return <Group id="st-priv" title="Privacy">{[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} class="st-line" aria-busy="true"><Skeleton w={22} h={22} radius={6} /><span><Skeleton w={`${40 + 7 * (i % 4)}%`} h={14} /></span></div>)}</Group>
  const [rules, { muted, blocked }, reports, groups, weights] = page.data
  // Each is done, then all of it read again in place.
  const run = async (f: () => Promise<unknown>) => {
    say(null)
    try { await f(); refreshFeed() } catch (e) { say(failed(e)) }
    await load().then(page.set, () => {})
  }
  const set = (change: Partial<Rules>) => void run(() => api.setPrivacy(change))
  const all = async () => {
    if (!sure) return setSure(true)
    setSure(false)
    await run(async () => {
      const n = await api.removeAll()
      setGone(n.laps + n.comments ? `Deleted: ${plural(n.laps, 'lap')} and ${plural(n.comments, 'comment')}.` : 'There was nothing to delete.')
      told()
      props.onGone()
    })
  }
  const one = <T extends string>(title: string, of: readonly T[], words: Record<T, string>, more: Partial<Record<T, string>>, now: T, pick: (v: T) => void) => () => void openSheet({ title }, (close) => (
    <>{of.map((v) => <button key={v} type="button" class="k-row" aria-pressed={v === now} onClick={() => { close(); if (v !== now) pick(v) }}><span class="k-row-what"><b>{words[v]}</b>{more[v] ? <span class="k-meta">{more[v]}</span> : null}</span>{v === now ? <Icon name="check" size={22} /> : null}</button>)}</>
  ))
  const talk = rules.comments, compare = rules.compare ?? 'everyone', write = rules.messages ?? 'following', hidden = muted.length + blocked.length + reports.length + groups.clubs.length + groups.challenges.length
  return (
    <div class="soc-privacy">
      <Group id="st-priv" title="Privacy">
        {error ? <p class="soc-err" role="alert">{error}</p> : null}
        <Pick icon="eye" title="Who sees a new lap" now={WHO[rules.visibility]} onClick={() => void openSheet({ title: 'Who sees a new lap' }, (close) => <WhoSees now={rules.visibility} pick={(v) => { close(); if (v !== rules.visibility) set({ visibility: v }) }} />)} />
        <Pick icon="chat-circle" title="Who can comment" now={TALK[talk]} onClick={one('Who can comment', COMMENTERS, TALK, {}, talk, (v) => set({ comments: v }))} />
        <Pick icon="square-split-horizontal" title="Who can publish a comparison with my laps" now={TALK[compare]} onClick={one('Who can publish a comparison with my laps', COMMENTERS, TALK, {}, compare, (v) => set({ compare: v }))} />
        <Pick icon="paper-plane-tilt" title="Who can message me" now={WRITE[write]} onClick={one('Who can message me', MESSAGERS, WRITE, { following: 'A new conversation with anybody else waits as a request until you accept it', only: 'Nobody else can ask. Conversations you have go on', nobody: 'Not even people you follow. Conversations you have go on' }, write, (v) => set({ messages: v }))} />
        {import.meta.env.VITE_ONLINE && write === 'only' ? <Line icon="users" title="Whom I follow" line="They can write to me"><button type="button" class="k-btn small" onClick={() => void import('./Followers').then((m) => m.openFollowed())}>Show</button></Line> : null}
        <Line icon="gauge" title="My weight" line={weights ? `On ${plural(weights, 'lap')} I shared` : 'On no lap I shared'}>{weights ? <button type="button" class="k-btn small" aria-label="Remove my weight" onClick={() => openUnweigh(weights, () => void run(async () => {}))}>Remove…</button> : null}</Line>
        <details class="st-fold"><summary><Icon name="info" size={22} /><span>What a shared lap holds</span><Icon name="caret-right" size={18} class="st-go" /></summary>
          <div class="st-in"><div class="st-holds">
            <section aria-labelledby="st-in"><h3 id="st-in">In it</h3><ul>{HOLDS.map((x) => <li key={x}><Icon name="check" size={18} />{x}</li>)}</ul></section>
            <section class="not" aria-labelledby="st-out"><h3 id="st-out">Not in it</h3><ul>{LEFT.map((x) => <li key={x}><Icon name="x" size={18} />{x}</li>)}</ul></section>
          </div><p>The outline is true to scale: someone who knows the circuit can recognise it.</p></div></details>
        <details class="st-fold" id="st-hidden"><summary><Icon name="eye-slash" size={22} /><span>Muted, blocked and reported</span><em class="tnum">{hidden || 'None'}</em><Icon name="caret-right" size={18} class="st-go" /></summary>
          <div class="st-in st-hidden">
            <Drivers title="Muted" none="Nobody muted" undo="Unmute" list={muted} off={(u) => void run(() => api.mute(u.handle, false))} />
            <Drivers title="Blocked" none="Nobody blocked" undo="Unblock" list={blocked} off={(u) => void run(() => api.block(u.handle, false))} />
            <Groups of={groups} show={(kind, id) => void run(() => api.hideGroup(kind, id, false))} />
            <Reported list={reports} off={(r) => void run(() => api.unreport(r.id))} />
          </div></details>
        <Line icon="trash" title="Delete everything I shared" line={gone ?? 'Laps, videos, comments, comparisons, stories, collections, messages, duels and the corners for your next session. Profile, recordings and friends’ laps stay'}><button type="button" class="k-btn small danger" onClick={() => void all()} onBlur={() => setSure(false)}>{sure ? 'Delete for good?' : 'Delete…'}</button></Line>
      </Group>
    </div>
  )
}
