// Who sees what (WEB-111), under "Settings" on one's own page: what a new lap starts as, who may comment, whom one muted, blocked and
// reported, what a shared lap holds, and the way to take all of it back. Its own chunk.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { api } from './api'
import { COMMENTERS, VISIBILITIES, type Commenters, type HiddenGroups, type Privacy as Rules, type Report, type User } from './contracts'
import { refreshFeed } from './kept'
import './privacy.css'
import { told } from './mine'
import { to } from './routes'
import { Avatar, Failed, WHO, day, failed, plural, useAsync } from './ui'

const TALK: Record<Commenters, string> = { everyone: 'Everyone', followers: 'My followers', nobody: 'Nobody' }

const whatOf = (r: Report): string => (r.about ? `The ${r.kind} ${r.about.name}` : r.kind === 'driver' ? r.who!.name : `${r.who!.name}'s ${r.kind}`)

function Drivers(props: { title: string; none: string; undo: string; list: User[]; off: (u: User) => void }) {
  return (
    <section aria-label={props.title}>
      <h3>{props.title}</h3>
      {props.list.length ? (
        <ul class="soc-people">
          {props.list.map((u) => (
            <li key={u.id}><a class="soc-who" href={to.user(u.handle)}><Avatar user={u} /><span><b>{u.name}</b> <span class="note">@{u.handle}</span></span></a>
              <button type="button" aria-label={`${props.undo} ${u.name}`} onClick={() => props.off(u)}>{props.undo}</button></li>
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
      {rows.length ? <ul class="soc-people">{rows.map(([kind, id, name, href]) => <li key={id}><p><a class="soc-link" href={href}>{name}</a> <span class="note">{kind}</span></p><button type="button" aria-label={`Show ${name}`} onClick={() => props.show(kind, id)}>Show</button></li>)}</ul>
        : <p class="note">None hidden.</p>}
    </section>
  )
}

function Reported(props: { list: Report[]; off: (r: Report) => void }) {
  return (
    <section aria-label="Reported">
      <h3>Reported</h3>
      <p class="note">Your reports stay in this browser. Nothing is sent anywhere in this version, and nobody else reads them.</p>
      {props.list.length ? (
        <ul class="soc-people">
          {props.list.map((r) => (
            <li key={r.id}>
              <p><b>{whatOf(r)}</b>{r.lap ? <span class="note tnum"> {lapTime(r.lap.lapTimeS)} at {r.lap.trackName}</span> : null}{r.text ? <> “{r.text}”</> : null}<br /><span class="note">{r.reason} · {day(r.at)}</span></p>
              <button type="button" aria-label={`Undo the report of ${r.about?.name ?? r.who?.name}`} onClick={() => props.off(r)}>Undo</button>
            </li>
          ))}
        </ul>
      ) : <p class="note">Nothing reported.</p>}
    </section>
  )
}

/** `onGone`: what one shared was deleted, so the counts above are others. */
export default function Privacy(props: { onGone: () => void }) {
  const load = () => Promise.all([api.privacy(), api.hidden(), api.reports(), api.hiddenGroups()])
  const page = useAsync(load, [])
  const [error, say] = useState<string | null>(null)
  const [sure, setSure] = useState(false), [gone, setGone] = useState<string | null>(null)
  if (page.error) return <Failed line={page.error} retry={page.retry} />
  if (!page.data) return <div class="soc-skel card" aria-busy="true" aria-label="Loading" />
  const [rules, { muted, blocked }, reports, groups] = page.data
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
  return (
    <div class="soc-privacy">
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <section class="soc-panel soc-form">
        <label>Who sees a new lap
          <select value={rules.visibility} onChange={(e) => set({ visibility: e.currentTarget.value as Rules['visibility'] })}>{VISIBILITIES.map((v) => <option key={v} value={v}>{WHO[v]}</option>)}</select>
          <span class="note">What the share sheet starts from. Each lap's own page changes it later. Only public laps count for records and leaderboards.</span>
        </label>
        <label>Who can comment on my laps
          <select value={rules.comments} onChange={(e) => set({ comments: e.currentTarget.value as Commenters })}>{COMMENTERS.map((v) => <option key={v} value={v}>{TALK[v]}</option>)}</select>
          <span class="note">From now on, on all of them. What was said before stays.</span>
        </label>
        <label>Who can post comparisons with my laps
          <select value={rules.compare ?? 'everyone'} onChange={(e) => set({ compare: e.currentTarget.value as Commenters })}>{COMMENTERS.map((v) => <option key={v} value={v}>{TALK[v]}</option>)}</select>
        </label>
      </section>
      <section class="soc-panel" aria-labelledby="soc-what">
        <h2 id="soc-what">What a shared lap holds</h2>
        <p>Your name and handle; the track's name, length and outline; the lap time and its thirds, and those of every lap when it is a session; speed, line and g-forces along the lap; class, conditions and caption; the day you shared it. With a video: the lap's picture and sound.</p>
        <p><b>Not in it:</b> the place on Earth, the recording's file name, when it was recorded, the camera.</p>
        <p class="note">The outline is true to scale, so someone who knows the circuit can recognise it, and a video shows what the camera saw and heard. In this version all of it stays in this browser.</p>
      </section>
      <div class="soc-panel soc-hidden">
        <Drivers title="Muted" none="Nobody muted." undo="Unmute" list={muted} off={(u) => void run(() => api.mute(u.handle, false))} />
        <Drivers title="Blocked" none="Nobody blocked." undo="Unblock" list={blocked} off={(u) => void run(() => api.block(u.handle, false))} />
        <Groups of={groups} show={(kind, id) => void run(() => api.hideGroup(kind, id, false))} />
        <Reported list={reports} off={(r) => void run(() => api.unreport(r.id))} />
      </div>
      <section class="soc-panel" aria-labelledby="soc-all">
        <h2 id="soc-all">Delete everything I shared</h2>
        <p class="note">Every lap and session with its video and what was said of it, every comment you wrote, and the tracks you added that nobody else has a lap on. Your profile, what you like, follow and saved, and your recordings stay.</p>
        <div class="soc-acts"><button type="button" onClick={() => void all()} tabIndex={0} onBlur={() => setSure(false)}>{sure ? 'Delete it all for good?' : 'Delete everything I shared'}</button><span class="note" role="status">{gone}</span></div>
      </section>
    </div>
  )
}
