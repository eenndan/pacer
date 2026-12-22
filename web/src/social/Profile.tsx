// A driver's page, and one's own (WEB-98). Accounts are not connected: "Me" is a profile kept in this
// browser, with no password, and the page says so.

import { useState } from 'preact/hooks'
import { U, setUnits } from '../app/format'
import { store } from '../app/store'
import { api } from './api'
import type { User, UserProfile } from './contracts'
import { refreshFeed, refreshFollowing } from './kept'
import { Avatar, Failed, Heading, LapList, failed, plural, useAsync } from './ui'

const NOT_CONNECTED = 'Accounts are not connected yet: this profile lives in this browser only, with no password, and nobody else can see it.'

function ProfileForm(props: { user: User | null; onDone: () => void; onCancel?: () => void }) {
  const { user } = props
  const [error, say] = useState<string | null>(null)
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget as HTMLFormElement)
    const draft = { handle: String(f.get('handle')), name: String(f.get('name')), bio: String(f.get('bio')) }
    try {
      await (user ? api.updateMe(draft) : api.signIn(draft))
      refreshFeed()
      props.onDone()
    } catch (err) {
      say(failed(err))
    }
  }
  return (
    <form class="soc-form" onSubmit={save}>
      <label>Name<input name="name" maxLength={40} required defaultValue={user?.name} autocomplete="off" /></label>
      <label>Handle<input name="handle" maxLength={21} required defaultValue={user?.handle} autocomplete="off" autocapitalize="none" spellcheck={false} /></label>
      <label>About<input name="bio" maxLength={160} defaultValue={user?.bio} autocomplete="off" /></label>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <div class="soc-acts">
        <button type="submit" class="primary">{user ? 'Save' : 'Start'}</button>
        {props.onCancel ? <button type="button" onClick={props.onCancel}>Cancel</button> : null}
      </div>
    </form>
  )
}

function FollowButton(props: { profile: UserProfile; set: (p: UserProfile) => void }) {
  const { profile } = props
  const [error, say] = useState<string | null>(null)
  const click = () => api.follow(profile.user.handle, !profile.following).then((p) => { refreshFollowing(); props.set(p) }, (e) => say(failed(e)))
  return (
    <>
      <button type="button" class={profile.following ? undefined : 'primary'} aria-pressed={profile.following} onClick={click}>
        {profile.following ? 'Following' : 'Follow'}
      </button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

/** km/h or mph (WEB-105): this browser's, whoever is signed in. */
export function Units() {
  const [mph, set] = useState(U.mph)
  const pick = (on: boolean) => {
    setUnits(on)
    set(on)
    try { localStorage.setItem('pacer.units', on ? 'mph' : 'kmh') } catch { /* not kept: until this page closes */ }
    dispatchEvent(new Event('pacer-units'))
    store.set({ late: (store.get().late ?? 0) + 1 })   // WEB-106: the open session's panels are drawn again
  }
  return (
    <div class="soc-units" role="group" aria-label="Units">
      <b>Units</b>
      {([[false, 'km/h, metres'], [true, 'mph, feet']] as const).map(([on, t]) => <button key={t} type="button" aria-pressed={mph === on} onClick={() => pick(on)}>{t}</button>)}
      <span class="note">Every speed: laps, charts, maps, the analysis tables, coaching, the report and exported videos. Lengths too, except in the tables and the report: those stay in metres.</span>
    </div>
  )
}

/** `saved`: on one's own page, the laps saved to study in place of one's own (WEB-107). */
export function Profile(props: { handle: string; onMe?: () => void; saved?: boolean }) {
  const p = useAsync(() => api.user(props.handle), [props.handle])
  const [editing, edit] = useState(false)
  if (p.error) return <Failed line={p.error} retry={p.code === 'not-found' ? undefined : p.retry} />
  if (!p.data) return <div aria-busy="true" aria-label="Loading the profile"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { user, isMe, stats, followers } = p.data
  const changed = () => { edit(false); (props.onMe ?? p.retry)() }
  return (
    <div class="soc-profile">
      <header class="soc-panel soc-profile-head">
        <Avatar user={user} big />
        <div class="soc-profile-id">
          <Heading title={user.name} />
          <p class="note">@{user.handle} · {plural(followers, 'follower')}</p>
          {user.bio ? <p>{user.bio}</p> : null}
        </div>
        {isMe ? (editing ? null : <button type="button" onClick={() => edit(true)}>Edit profile</button>) : <FollowButton profile={p.data} set={p.set} />}
        <dl class="soc-stats">
          {([['Laps', stats.laps], ['Tracks', stats.tracks], ['Records', stats.records]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="tnum">{v}</dd></div>)}
        </dl>
        {editing ? <ProfileForm user={user} onDone={changed} onCancel={() => edit(false)} /> : null}
        {isMe && props.onMe ? <Units /> : null}
        {isMe ? (
          <p class="note soc-local">{NOT_CONNECTED} <button type="button" class="link" onClick={() => void api.signOut().then(() => { refreshFeed(); changed() }, () => {})}>Sign out</button></p>
        ) : null}
      </header>
      <section aria-labelledby="soc-laps">
        <h2 id="soc-laps" class={props.onMe ? 'soc-sr' : undefined}>{props.saved ? 'Saved laps' : 'Laps'}</h2>
        {props.onMe ? (
          <nav class="soc-filter" aria-label="Laps">
            <a href="#/me" aria-current={props.saved ? undefined : 'page'}>My laps</a><a href="#/me?saved" aria-current={props.saved ? 'page' : undefined}>Saved</a>
          </nav>
        ) : null}
        {props.saved ? <LapList key="saved" grid by="both" load={(c) => api.saved(c)}
          empty={<p>Nothing saved yet. Save to study, on a lap's page, keeps the lap here, in this browser.</p>} /> : <LapList key="laps" grid load={(c) => api.userLaps(user.handle, c)}
          empty={isMe ? <><p>Nothing shared yet. Open a recording, pick a lap, then Share lap….</p><p><a class="soc-btn primary" href="#/analyse">Open a recording</a></p></> : <p>Nothing shared yet.</p>} />}
      </section>
    </div>
  )
}

export function Me(props: { saved: boolean }) {
  const me = useAsync(() => api.me(), [])
  if (me.error) return <Failed line={me.error} retry={me.retry} />
  if (me.data) return <Profile key={me.data.handle} handle={me.data.handle} onMe={me.retry} saved={props.saved} />
  return <SignIn onDone={me.retry} />
}

function SignIn(props: { onDone: () => void }) {
  return (
    <div class="soc-panel soc-signin">
      <Heading title="Your profile" />
      <p class="note">{NOT_CONNECTED}</p>
      <ProfileForm user={null} onDone={props.onDone} />
      <Units />
    </div>
  )
}
