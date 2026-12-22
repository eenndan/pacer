// A driver's page, and one's own (WEB-98). Accounts are not connected: "Me" is a profile kept in this
// browser, with no password, and the page says so.

import { useEffect, useState } from 'preact/hooks'
import './profile.css'
import { U, setUnits } from '../app/format'
import { store } from '../app/store'
import { api } from './api'
import { KART_MAX, VEHICLE_CLASSES, type ProfileDraft, type Track, type User, type UserProfile } from './contracts'
import { refreshFeed, refreshFollowing } from './kept'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, failed, plural, useAsync } from './ui'

const NOT_CONNECTED = 'Accounts are not connected yet: this profile lives in this browser only, with no password, and nobody else can see it.'

/** The avatar's colours, as hues; one's own is among them whatever it is. */
const HUES = [7, 35, 60, 95, 140, 170, 200, 225, 255, 285, 315, 340]

function ProfileForm(props: { user: User | null; onDone: () => void; onCancel?: () => void }) {
  const { user } = props
  const [error, say] = useState<string | null>(null)
  const own = (user?.avatarSeed ?? HUES[0]!) % 360
  const [hue, setHue] = useState(own), [name, setName] = useState(user?.name ?? '')
  const [tracks, setTracks] = useState<Track[] | null>(null), [home, setHome] = useState(user?.homeTrackId ?? ''), [cls, setCls] = useState<string>(user?.vehicleClass ?? '')
  useEffect(() => { api.tracks().then(setTracks, () => setTracks([])) }, [])   // without them the rest can still be edited
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget as HTMLFormElement)
    const said = (k: string) => String(f.get(k) ?? '')
    const draft: ProfileDraft = { handle: said('handle'), name, bio: said('bio'), kart: said('kart'), homeTrackId: home || null,
      vehicleClass: VEHICLE_CLASSES.find((c) => c === cls) ?? null, ...(hue === own ? {} : { avatarSeed: hue }) }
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
      <div class="soc-face">
        <Avatar user={{ name, avatarSeed: hue }} big />
        <fieldset>
          <legend>Colour</legend>
          {[...new Set([own, ...HUES])].map((h, i) => <input key={h} type="radio" name="hue" checked={h === hue} onChange={() => setHue(h)} aria-label={h === own ? 'Colour as now' : `Colour ${i + 1}`} style={{ background: `hsl(${h} 42% 34%)` }} />)}
        </fieldset>
      </div>
      <label>Name<input name="name" maxLength={40} required value={name} onInput={(e) => setName(e.currentTarget.value)} autocomplete="off" /></label>
      <label>Handle<input name="handle" maxLength={21} required defaultValue={user?.handle} autocomplete="off" autocapitalize="none" spellcheck={false} /></label>
      <label>Home track
        <select name="home" value={home} onChange={(e) => setHome(e.currentTarget.value)}>
          <option value="">Not said</option>
          {tracks?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>) ?? (home ? <option value={home}>…</option> : null)}
        </select>
      </label>
      <label>Class
        <select name="class" value={cls} onChange={(e) => setCls(e.currentTarget.value)}>
          <option value="">Not said</option>
          {VEHICLE_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <label>Kart and engine<input name="kart" maxLength={KART_MAX} defaultValue={user?.kart} autocomplete="off" /></label>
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

/** The two of us, track by track (WEB-112). */
function WithMe(props: { handle: string }) {
  const me = useAsync(() => api.me(), [])
  return <a class="soc-btn" href={to.versus(me.data?.handle ?? 'you', props.handle)}>Head to head</a>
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
export default function Profile(props: { handle: string; onMe?: () => void; saved?: boolean }) {
  const p = useAsync(() => api.user(props.handle), [props.handle])
  const [editing, edit] = useState(false)
  if (p.error) return <Failed line={p.error} retry={p.code === 'not-found' ? undefined : p.retry} />
  if (!p.data) return <div aria-busy="true" aria-label="Loading the profile"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { user, isMe, stats, followers, homeTrack } = p.data
  const changed = () => { edit(false); (props.onMe ?? p.retry)() }
  return (
    <div class="soc-profile">
      <header class="soc-panel soc-profile-head">
        <Avatar user={user} big />
        <div class="soc-profile-id">
          <Heading title={user.name} />
          <p class="note">@{user.handle} · {plural(followers, 'follower')}</p>
          {user.bio ? <p>{user.bio}</p> : null}
          {user.vehicleClass || user.kart || homeTrack ? (
            <dl class="soc-drives">
              {user.vehicleClass ? <div><dt>Class</dt><dd>{user.vehicleClass}</dd></div> : null}
              {user.kart ? <div><dt>Kart</dt><dd>{user.kart}</dd></div> : null}
              {homeTrack ? <div><dt>Home track</dt><dd><a href={to.track(homeTrack.id)}>{homeTrack.name}</a></dd></div> : null}
            </dl>
          ) : null}
        </div>
        {isMe ? (editing ? null : <button type="button" onClick={() => edit(true)}>Edit profile</button>) : <><FollowButton profile={p.data} set={p.set} /><WithMe handle={user.handle} /></>}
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
          empty={<p>Nothing saved yet. Save to study, on a lap or its card, keeps the lap here, in this browser.</p>} /> : <LapList key="laps" grid load={(c) => api.userLaps(user.handle, c)}
          empty={isMe ? <><p>Nothing shared yet. Open a recording, pick a lap, then Share lap… or Share session….</p><p><a class="soc-btn primary" href="#/analyse">Open a recording</a></p></> : <p>Nothing shared yet.</p>} />}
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
