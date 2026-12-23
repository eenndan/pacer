// Clubs (WEB-126): drivers who race together. A club's page has its people, their laps as a feed, its leaderboard per track and class and
// its challenges; the list, and the form that makes one, or changes it: who made a club may change what it says and close it (WEB-173), and
// that is all. Who may let people in or put them out is not decided (BACKEND.md), so whoever wants to is in.

import { useRef, useState } from 'preact/hooks'
import './groups.css'
import { api } from './api'
import { ChallengeList, ClubList, GroupMore, stateAt } from './ChallengeList'
import { Standings } from './Standings'
import { ABOUT_MAX, CLUB_NAME_MAX, VEHICLE_CLASSES, type Challenge, type Club, type ClubDraft, type ClubPage, type Track, type User } from './contracts'
import { standing } from './gone'
import { requestKey } from './kept'
import { to } from './routes'
import { shareALap } from './shareFirst'
import { Avatar, Failed, Heading, LapList, TrackOutline, failed, useAsync } from './ui'

/** Per track and class; which, is the address (`?track=…&class=…`). */
function Board(props: { club: ClubPage; me: User | null; q?: string }) {
  const { club, me } = props, asked = new URLSearchParams(props.q)
  const at = club.boards.find((b) => b.track.id === asked.get('track')) ?? club.boards.find((b) => b.track.id === club.homeTrack?.id) ?? club.boards[0]
  const cls = at?.classes.find((c) => c === asked.get('class')) ?? at?.classes.find((c) => c === me?.vehicleClass) ?? at?.classes[0]
  const rows = useAsync(async () => (at ? api.leaderboard(at.track.id, { vehicleClass: cls, clubId: club.id }) : []), [club.id, club.member, at?.track.id, cls])
  const go = (track: string, c?: string) => location.replace(to.club(club.id, new URLSearchParams({ track, ...(c ? { class: c } : {}) }).toString()))
  if (!at) return <p class="soc-empty">No public lap of a member yet.</p>
  return (
    <>
      <div class="soc-filters" role="group" aria-label="Track and class">
        <select aria-label="Track" class="on" value={at.track.id} onChange={(e) => go(e.currentTarget.value)}>{club.boards.map(({ track }) => <option key={track.id} value={track.id}>{track.name}</option>)}</select>
        <select aria-label="Class" class="on" value={cls} onChange={(e) => go(at.track.id, e.currentTarget.value)}>{VEHICLE_CLASSES.filter((c) => at.classes.includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      {rows.error ? <Failed line={rows.error} retry={rows.retry} /> : <div class="soc-club-board" aria-busy={!rows.data}>{rows.data ? <Standings rows={rows.data} me={me} label={`${club.name}: ${at.track.name}, ${cls}`} /> : null}</div>}
    </>
  )
}

const FIRST = 12
function OneClub(props: { id: string; q?: string }) {
  const d = useAsync(async () => {
    const [club, challenges, me] = await Promise.all([api.club(props.id), api.challenges(props.id), api.me()])
    return { club, challenges, me, home: club.homeTrack ? (await api.track(club.homeTrack.id)).track : null }
  }, [props.id])
  const [error, say] = useState<string | null>(null), [sure, setSure] = useState(false), [all, showAll] = useState(false), [turn, setTurn] = useState(0), [editing, edit] = useState(false), [closing, close] = useState(false)
  if (d.error) return <Failed line={d.error} retry={d.code === 'not-found' ? undefined : d.retry} />
  if (!d.data) return <div aria-busy="true" aria-label="Loading the club"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { club, challenges, me, home } = d.data, ended = (c: Challenge) => stateAt(c, Date.now()) === 'finished', on = challenges.filter((c) => !ended(c)), over = challenges.filter(ended), last = club.member && club.members === 1 && !club.sample
  const again = async (more?: () => void) => {
    const [now, theirs] = await standing(() => Promise.all([api.club(club.id), api.challenges(club.id)]))
    const track = !now.homeTrack ? null : now.homeTrack.id === home?.id ? home : (await api.track(now.homeTrack.id)).track
    d.set((was) => ({ ...was, club: now, challenges: theirs, home: track }))
    more?.()
  }
  const shut = () => {
    if (!closing) return close(true)
    api.closeClub(club.id).then(() => (location.hash = '#/clubs'), (e) => say(failed(e)))
  }
  const set = async () => {
    if (last && !sure) return setSure(true)
    say(null)
    try {
      if (!(await api.joinClub(club.id, !club.member))) return void (location.hash = '#/clubs')
      await again(() => setTurn((n) => n + 1))
    } catch (e) {
      say(failed(e))
    }
  }
  if (editing) return (
    <div class="soc-group">
      <header class="soc-head"><Heading title={`Edit ${club.name}`} /></header>
      <Editing club={club} onDone={(saved) => (saved ? again(() => edit(false)).catch((e) => { edit(false); say(failed(e)) }) : edit(false))} />
    </div>
  )
  return (
    <div class="soc-group">
      <header class={home ? 'soc-panel soc-group-head' : 'soc-panel soc-group-head bare'}>
        {home ? <TrackOutline track={home} class="soc-map" /> : null}
        <div>
          <Heading title={club.name} />
          {club.sample || club.mine || club.hidden ? <p class="soc-tags">{club.mine ? <span class="soc-tag own">Made by you</span> : null}{club.sample ? <span class="soc-tag">Sample</span> : null}{club.hidden ? <span class="soc-tag">Hidden</span> : null}</p> : null}
          {club.about ? <p>{club.about}</p> : null}
          <dl class="soc-stats"><div><dt>Drivers</dt><dd class="tnum">{club.members}</dd></div>{club.homeTrack ? <div><dt>Home track</dt><dd><a class="soc-link" href={to.track(club.homeTrack.id)}>{club.homeTrack.name}</a></dd></div> : null}</dl>
        </div>
        <div class="soc-acts">
          <button type="button" class={club.member ? undefined : 'primary'} onClick={() => void set()} tabIndex={0} onBlur={() => setSure(false)}>{club.member ? (sure ? 'Leave, and close the club?' : 'Leave the club') : 'Join the club'}</button>
          {club.mine ? (
            <>
              <button type="button" onClick={() => { say(null); edit(true) }}>Edit</button>
              {last ? null : <button type="button" class="link" onClick={shut} tabIndex={0} onBlur={() => close(false)}>{closing ? 'Close it for everyone, for good?' : 'Close the club'}</button>}
            </>
          ) : <GroupMore of={{ kind: 'club', id: club.id, name: club.name, hidden: club.hidden }} onHidden={() => void again().catch(() => {})} />}
          <span class="note">{closing ? 'The club and its challenges go. Its drivers keep their laps.' : last ? 'You are the only one in it: when you leave, the club and its challenges are gone.' : club.member ? 'You are in it: your public laps are in its leaderboards.' : 'Anyone can join. Who sees your laps stays as you set it.'}</span>
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
        </div>
      </header>
      <div class="soc-club-two">
        <section class="soc-panel" aria-labelledby="cl-board"><h2 id="cl-board">Leaderboard</h2><Board club={club} me={me} q={props.q} /></section>
        <section class="soc-panel" aria-labelledby="cl-who">
          <h2 id="cl-who">Drivers</h2>
          <ul class="soc-people">{club.people.slice(0, all ? undefined : FIRST).map((u) => <li key={u.id}><a class="soc-who" href={to.user(u.handle)}><Avatar user={u} /><span>{u.name} <span class="note">{u.vehicleClass}</span></span></a></li>)}</ul>
          {club.people.length > FIRST && !all ? <button type="button" class="link" onClick={() => showAll(true)}>Show all {club.people.length}</button> : null}
        </section>
      </div>
      <section class="soc-panel" aria-labelledby="cl-ch">
        <h2 id="cl-ch">Challenges</h2>
        {on.length ? <ChallengeList list={on} club /> : <p class="note">{over.length ? 'None running.' : 'None yet.'}</p>}
        {over.length ? <details class="soc-over"><summary>{over.length} finished</summary><ChallengeList list={over} club state /></details> : null}
        {club.member ? <p><a class="soc-btn" href={to.challenge('new', `club=${encodeURIComponent(club.id)}`)}>New challenge for the club</a></p> : null}
      </section>
      <section aria-labelledby="cl-laps">
        <h2 id="cl-laps">Laps of its drivers</h2>
        <LapList key={turn} grid by="both" from="feed" load={(c) => api.feed(c, { clubId: club.id })} empty={<><p>No laps here yet.</p>{club.member ? <p><button type="button" onClick={shareALap}>Share a lap…</button></p> : null}</>} />
      </section>
    </div>
  )
}

function NewClub() {
  const d = useAsync(() => api.tracks(), [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return (
    <div class="soc-group">
      <header class="soc-head"><Heading title="New club" /><p class="note">Kept in this browser: accounts are not connected, so nobody else can join it yet.</p></header>
      {d.data ? <Form tracks={d.data} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
function Editing(props: { club: Club; onDone: (saved: boolean) => void }) {
  const d = useAsync(() => api.tracks(), [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return d.data ? <Form tracks={d.data} club={props.club} onDone={props.onDone} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />
}
/** What the form said when it was sent, until it is made: signed out, the way leads by one's own page and back (WEB-137). */
let unmade: ClubDraft | null = null
/** `club`: the one to change. */
function Form(props: { tracks: Track[]; club?: Club; onDone?: (saved: boolean) => void }) {
  const { club, onDone } = props, was: ClubDraft | null = club ? { name: club.name, about: club.about, homeTrackId: club.homeTrack?.id } : unmade
  const key = useRef(requestKey()).current, [error, say] = useState<string | null>(null), [busy, wait] = useState(false)
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    say(null)
    const f = new FormData(e.currentTarget as HTMLFormElement), draft = { name: String(f.get('name')), about: String(f.get('about')), homeTrackId: String(f.get('home')) || null }
    if (club) await api.editClub(club.id, draft).then(() => onDone!(true), (err) => say(failed(err)))
    else unmade = draft, await api.makeClub({ ...draft, key: key.of(draft) }).then((c) => { unmade = null; location.replace(to.club(c.id)) }, (err) => say(failed(err)))
    wait(false)
  }
  return (
    <form class="soc-panel soc-group-form" onSubmit={(e) => void save(e)}>
      <label>Name<input name="name" defaultValue={was?.name} maxLength={CLUB_NAME_MAX} required autocomplete="off" /></label>
      <label>Home track<select name="home"><option value="">None</option>{props.tracks.map((t) => <option key={t.id} value={t.id} selected={t.id === was?.homeTrackId}>{t.name}</option>)}</select></label>
      <label class="full">What it is about<input name="about" defaultValue={was?.about} maxLength={ABOUT_MAX} autocomplete="off" /></label>
      {error ? <p class="soc-err full" role="alert">{error}</p> : null}
      <div class="soc-acts full"><button type="submit" class="primary" disabled={busy}>{club ? 'Save' : 'Make the club'}</button>{club ? <button type="button" onClick={() => onDone!(false)}>Cancel</button> : <a class="soc-act" href="#/clubs">Cancel</a>}</div>
    </form>
  )
}

export default function ClubView(props: { id: string; q?: string }) {
  return props.id === 'new' ? <NewClub /> : <OneClub {...props} />
}

export function Clubs() {
  const all = useAsync(() => api.clubs(), [])
  return (
    <div class="soc-group">
      <header class="soc-head"><Heading title="Clubs" /><p class="note">Drivers who race together: their laps, their leaderboards, their challenges.</p>
        <p class="soc-acts"><a class="soc-btn" href={to.club('new')}>New club</a><a class="soc-act" href="#/challenges">Challenges</a></p></header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : all.data ? <section class="soc-panel">{all.data.length ? <ClubList list={all.data} /> : <p class="note">No club yet.</p>}</section> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
