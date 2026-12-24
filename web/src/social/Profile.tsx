// A driver's page, and one's own (WEB-98). Accounts are not connected: "Me" is a profile kept in this
// browser, with no password, and the page says so.

import { useEffect, useState } from 'preact/hooks'
import './profile.css'
import { hasMph } from '../analysis/mph'
import { Cues, SmallVideo } from '../app/Cues'
import { U, setUnits } from '../app/format'
import { store } from '../app/store'
import { api } from './api'
import { KART_MAX, VEHICLE_CLASSES, type ProfileDraft, type Track, type User, type UserProfile } from './contracts'
import { Follow } from './Follow'
import { InstallEntry } from './Install'
import { standing } from './gone'
import { refreshFeed } from './kept'
import { to, type MeTab } from './routes'
import { shareALap } from './shareFirst'
import { Avatar, Failed, Heading, LapList, Later, More, failed, plural, useAsync } from './ui'

const NOT_CONNECTED = 'Accounts are not connected yet: this profile is in this browser only, and nobody else sees it.'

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

function Unblock(props: { profile: UserProfile; set: (p: UserProfile) => void }) {
  const [error, say] = useState<string | null>(null)
  const click = () => api.block(props.profile.user.handle, false).then((p) => { refreshFeed(); props.set(p) }, (e) => say(failed(e)))
  return <><button type="button" onClick={click}>Unblock</button>{error ? <span class="soc-err" role="alert">{error}</span> : null}</>
}
/** Pinned as a rival, or not (WEB-119). */
function RivalButton(props: { profile: UserProfile; set: (p: UserProfile) => void }) {
  const { profile } = props, [error, say] = useState<string | null>(null)
  const click = () => { say(null); api.rival(profile.user.handle, !profile.rival).then(props.set, (e) => say(failed(e))) }
  return <><button type="button" aria-pressed={!!profile.rival} onClick={click}>{profile.rival ? 'Rival pinned' : 'Pin as rival'}</button>{error ? <span class="soc-err" role="alert">{error}</span> : null}</>
}
const analyses = () => import('../analyses/List'), privacy = () => import('./Privacy'), progress = () => import('./Progress'), goals = () => import('./Goals'), saved = () => import('./Saved')
const highlights = () => import('../stories/Highlights')
const MINE = [[undefined, 'My laps'], ['progress', 'Progress'], ['goals', 'Goals'], ['saved', 'Saved'], ['privacy', 'Settings']] as const, THEIRS = [[undefined, 'Laps'], ['progress', 'Progress']] as const
const TITLES: Record<MeTab, string> = { progress: 'Progress', goals: 'Goals and rivals', saved: 'Saved laps', privacy: 'Settings' }

/** The two of us, track by track (WEB-112). */
function WithMe(props: { handle: string }) {
  const me = useAsync(() => api.me(), [])
  return <a class="soc-btn" href={to.versus(me.data?.handle ?? 'you', props.handle)}>Head to head</a>
}

/** A session an older build cached has its speeds in km/h only (WEB-106.4): read again from its files (WEB-121), once
 *  an export has ended (read off its button: importing exporting.ts here costs the entry chunk bytes). With the files
 *  out of reach it stays as it is. */
function reread(): void {
  const { session: s, files } = store.get()
  if (!U.mph || !s?.stats?.perLap?.[0] || hasMph(s) || !files?.length) return
  const busy = () => !!document.querySelector('[data-export=running]')
  if (busy()) return void setTimeout(reread, 1000)
  Promise.all(files.map((f) => f.file.slice(0, 1).arrayBuffer())).then(() => import('../app/boot')).then((m) => { if (U.mph && store.get().session === s && !busy()) void m.reboot(files) })
    .catch((e) => console.warn('[units] not read again:', e))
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
    reread()
  }
  return (
    <div class="soc-units" role="group" aria-label="Units">
      <b>Units</b>
      {([[false, 'km/h, metres'], [true, 'mph, feet']] as const).map(([on, t]) => <button key={t} type="button" aria-pressed={mph === on} onClick={() => pick(on)}>{t}</button>)}
      <span class="note">For every speed and length in the app. Lengths in the analysis tables and the report stay in metres.</span>
      <Cues /><SmallVideo />
    </div>
  )
}

const Waiting = () => <div aria-busy="true" aria-label="Loading the profile"><div class="soc-skel head" /><div class="soc-skel card" /></div>

/** `tab`: on one's own page, in place of one's own laps: those saved to study (WEB-107), who sees what (WEB-111), goals and
 *  rivals; on anybody's, their progress (WEB-119). */
export default function Profile(props: { handle: string; onMe?: () => void; tab?: MeTab }) {
  const p = useAsync(() => api.user(props.handle), [props.handle])
  const [editing, edit] = useState(false)
  // Whose lap to learn from (WEB-131), over my laps: waited for with the page, so it moves nothing; without it the page is whole.
  const teach = useAsync(async () => (props.onMe ? { of: await Promise.all([api.learnFrom(), import('./Teachers')]).then(([found, part]) => ({ found, part }), () => null) } : { of: null }), [props.handle], 'feed')
  if (p.error) return <Failed line={p.error} retry={p.code === 'not-found' ? undefined : p.retry} />
  if (!p.data || (!teach.data && !props.tab && !editing)) return <Waiting />   // a form being filled in stays
  const { user, isMe, stats, followers, homeTrack, muted, blocked } = p.data
  const again = () => { refreshFeed(); standing(() => api.user(props.handle)).then(p.set, p.retry) }
  const own = !!props.onMe, tab = props.tab, base = own ? '#/me' : to.user(user.handle), { found, part } = teach.data?.of ?? {}
  const changed = () => { edit(false); (props.onMe ?? p.retry)() }
  return (
    <div class="soc-profile">
      <header class="soc-panel soc-profile-head">
        <Avatar user={user} big />
        <div class="soc-profile-id">
          <Heading title={user.name} />
          <p class="note">@{user.handle} · {plural(followers, 'follower')}{isMe ? ' · only in this browser' : ''}{muted || blocked ? <> <span class="soc-tag">{blocked ? 'Blocked' : 'Muted'}</span></> : null}</p>
          {user.bio ? <p>{user.bio}</p> : null}
          {user.vehicleClass || user.kart || homeTrack ? (
            <dl class="soc-drives">
              {user.vehicleClass ? <div><dt>Class</dt><dd>{user.vehicleClass}</dd></div> : null}
              {user.kart ? <div><dt>Kart</dt><dd>{user.kart}</dd></div> : null}
              {homeTrack ? <div><dt>Home track</dt><dd><a href={to.track(homeTrack.id)}>{homeTrack.name}</a></dd></div> : null}
            </dl>
          ) : null}
        </div>
        {isMe ? null : <span class="soc-acts">{blocked ? <Unblock profile={p.data} set={() => again()} /> : <><Follow profile={p.data} set={p.set} /><RivalButton profile={p.data} set={p.set} /><WithMe handle={user.handle} /><button type="button" onClick={() => void import('../duels/DuelForm').then((m) => m.openDuelForm({ handle: user.handle }))}>Duel</button><a class="soc-btn" href={`${to.recap(String(new Date().getFullYear()))}?of=${encodeURIComponent(user.handle)}`}>Season</a></>}<More about={{ user }} onHidden={again} /></span>}
        <dl class="soc-stats">
          {([['Laps', stats.laps], ['Tracks', stats.tracks], ['Records', stats.records]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="tnum">{v}</dd></div>)}
        </dl>
        {editing ? <ProfileForm user={user} onDone={changed} onCancel={() => edit(false)} /> : null}
        {isMe && !editing ? (
          <div class="soc-acts soc-local">
            <button type="button" onClick={() => edit(true)}>Edit profile</button><a class="soc-btn" href="#/library">Library</a><a class="soc-btn" href={to.duels()}>Duels</a><a class="soc-btn" href={to.recap(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)}>This month</a><a class="soc-btn" href={to.recap(String(new Date().getFullYear()))}>Season</a>
          </div>
        ) : null}
      </header>
      {blocked ? null : <Later key={`kept ${user.handle}`} quiet load={highlights} with={{ handle: user.handle }} />}
      <section aria-labelledby="soc-laps">
        <h2 id="soc-laps" class="soc-sr">{tab ? TITLES[tab] : 'Laps'}</h2>
        {blocked ? null : (
          <nav class="soc-filter" aria-label={own ? 'My page' : `${user.name}'s page`}>
            {(own ? MINE : THEIRS).map(([t, name]) => <a key={name} href={t ? `${base}?${t}` : base} aria-current={tab === t ? 'page' : undefined}>{name}</a>)}
          </nav>
        )}
        {own && !tab && found && part ? <part.Teachers found={found} /> : null}
        {tab === 'privacy' ? <>
          <div class="soc-panel soc-set"><Units /><InstallEntry />
            <p class="note soc-local">{NOT_CONNECTED} <button type="button" class="link" onClick={() => void api.signOut().then(() => { refreshFeed(); changed() }, () => {})}>Sign out</button></p>
          </div>
          <Later key="privacy" load={privacy} with={{ onGone: again }} /></> : tab === 'goals' ? <Later key="goals" load={goals} with={{ me: user }} />
          : tab === 'progress' && !blocked ? <Later key="progress" load={progress} with={{ handle: user.handle, name: isMe ? null : user.name }} /> : tab === 'saved' ? <Later key="saved" load={saved} with={{}} /> : <LapList key={blocked ? 'blocked' : 'laps'} grid load={(c) => api.userLaps(user.handle, c)}
          empty={isMe ? <><p>Nothing shared yet. Choose a recording, and its fastest lap is ready to share.</p><p><button type="button" class="primary" onClick={shareALap}>Share a lap…</button></p></>
            : <p>{blocked ? `You blocked ${user.name}: neither of you sees the other's laps or comments.` : 'Nothing shared yet.'}</p>} />}
      </section>
      {tab || blocked ? null : <Later quiet key={`analyses ${user.handle}`} load={analyses} with={{ handle: user.handle, title: 'Comparisons' }} />}
    </div>
  )
}

export function Me(props: { tab?: MeTab }) {
  const me = useAsync(async () => ({ is: await api.me() }), [], 'still')   // a form under it may be half filled in
  if (me.error) return <Failed line={me.error} retry={me.retry} />
  // Nobody signed in is an answer; until there is one, a form would be taken away again with what was typed in it (WEB-137).
  if (!me.data) return <Waiting />
  const { is } = me.data
  if (is) return <Profile key={is.handle} handle={is.handle} onMe={me.retry} tab={props.tab} />
  return <SignIn onDone={me.retry} />
}

function SignIn(props: { onDone: () => void }) {
  return (
    <div class="soc-panel soc-signin">
      <Heading title="Your profile" />
      <p class="note">{NOT_CONNECTED}</p>
      <ProfileForm user={null} onDone={props.onDone} />
      <Units />
      <InstallEntry />
    </div>
  )
}
