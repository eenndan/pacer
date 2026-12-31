// Clubs (WEB-126): drivers who race together. A club's page has its people, their laps as a feed, its leaderboard per track and class and
// its challenges; the list, and the form that makes one, or changes it: who made a club may change what it says and close it (WEB-173), and
// that is all. Who may let people in or put them out is not decided (BACKEND.md), so whoever wants to is in.

import { learned } from './meanwhile'
import { type Named, trackNames } from '../boards/names'
import { useRef, useState } from 'preact/hooks'
import './groups.css'
import { api } from './api'
import { ChallengeList, ClubList, Faces, GroupMore, stateAt } from './ChallengeList'
import { PagedBoard, useBoard } from '../boards/Board'
import { useArt } from '../boards/lines'
import { onward } from '../boards/onward'
import { CLUBS, coverOf, dropClub, hereOf } from '../clubs/data'
import { openCover, openFriends } from '../clubs/Forms'
import { Result } from '../clubs/Result'
import { Corners, Days, useClub } from '../clubs/Sections'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { SheetRow, openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { isoOf, midnight } from '../days/when'
import { TrackPic } from '../boards/TrackPic'
import { Pick } from '../boards/Pick'
import { ABOUT_MAX, CLUB_NAME_MAX, VEHICLE_CLASSES, type Challenge, type Club, type ClubDraft, type ClubTop, type User, type VehicleClass } from './contracts'
import { standing } from './gone'
import { clubFirst, homeOf } from './clubFirst'
import { ClubName } from './ClubName'
import { given, requestKey } from './kept'
import { clubPeople, clubsPage, clubTop } from './lists'
import { Rest, usePages } from './pages'
import { to } from './routes'
import { asAnybody } from './asOthers'
import { shareALap } from './shareALap'
import { LapList } from './grid'
import { Failed, Heading, failed, plural, useAsync } from './ui'

function Places({ club, me, track, cls }: { club: ClubTop; me: User | null; track: { id: string; name: string }; cls?: VehicleClass }) {
  const rows = useBoard([club.id, club.member, track.id, cls].join(' '), track.id, { vehicleClass: cls, clubId: club.id })
  return rows.error ? <Failed line={rows.error} retry={rows.retry} /> : <div class="soc-club-board" aria-busy={!rows.data}>{rows.data?.items.length ? <PagedBoard of={rows} me={me} label={`${club.name}: ${track.name}, ${cls}`} /> : null}</div>
}
/** Per track and class; which, is the address (`?track=…&class=…`). */
function Board(props: { club: ClubTop; me: User | null; q?: string }) {
  const { club, me } = props, asked = new URLSearchParams(props.q)
  const at = club.boards.find((b) => b.track.id === asked.get('track')) ?? club.boards.find((b) => b.track.id === club.homeTrack?.id) ?? club.boards[0]
  const cls = at?.classes.find((c) => c === asked.get('class')) ?? at?.classes.find((c) => c === me?.vehicleClass) ?? at?.classes[0]
  const go = (track: string, c?: string) => location.replace(to.club(club.id, new URLSearchParams({ tab: 'ranking', track, ...(c ? { class: c } : {}) }).toString()))
  if (!at) return <Empty icon="trophy" title="No public lap of a member yet" />
  return (
    <>
      <div class="k-chips" role="group" aria-label="Track">{club.boards.map(({ track }) => <Chip key={track.id} on={track.id === at.track.id} onClick={() => go(track.id)}>{track.name}</Chip>)}</div>
      {at.classes.length > 1 ? <div class="k-chips" role="group" aria-label="Class">{VEHICLE_CLASSES.filter((c) => at.classes.includes(c)).map((c) => <Chip key={c} on={c === cls} onClick={() => go(at.track.id, c)}>{c}</Chip>)}</div> : null}
      <Places key={`${at.track.id} ${cls} ${club.member}`} club={club} me={me} track={at.track} cls={cls} />
    </>
  )
}

/** What is done once: each that cannot be taken back is asked twice, in its place. The sheet leaves first. */
function More(props: { club: Club; cover: () => void; invite: () => void; q?: string; last: boolean; close: () => void; edit: () => void; leave: () => void; shut: () => void; hide: () => void }) {
  const { club, last } = props, [sure, ask] = useState<'leave' | 'close' | null>(null), gone = useRef(false), since = useRef(0)
  const then = (f: () => void) => { if (gone.current) return; gone.current = true; props.close(); setTimeout(f, 220) }
  // A second tap on its heels is no answer to what has only just been asked.
  const twice = (what: 'leave' | 'close', f: () => void) => { if (sure !== what) { ask(what); since.current = Date.now() } else if (Date.now() - since.current > 400) then(f) }
  return (
    <>
      {club.member ? <SheetRow icon={<Icon name="plus" />} title={BRING} onClick={() => then(props.invite)} /> : null}
      {club.mine ? <SheetRow icon={<Icon name="images" />} title="Change the cover" onClick={() => then(props.cover)} /> : null}
      {club.mine ? <SheetRow icon={<Icon name="pencil-simple" />} title="Edit" onClick={() => then(props.edit)} /> : <SheetRow icon={<Icon name="eye-slash" />} title="Hide or report" onClick={() => then(props.hide)} />}
      {import.meta.env.VITE_ONLINE ? <SheetRow icon={<Icon name="eye" />} title="See it as others do" line="As who is not in it, signed in or not" href={asAnybody(club.id, to.club(club.id, props.q))} /> : null}
      {club.member ? <SheetRow icon={<Icon name="x" />} title={sure !== 'leave' ? 'Leave the club' : last ? 'Leave, and close the club?' : 'Leave it now?'} line={last ? 'You are the only one in it, so it goes with its challenges' : undefined} onClick={() => twice('leave', props.leave)} /> : null}
      {club.mine && !last ? <SheetRow icon={<Icon name="trash" />} title={sure === 'close' ? 'Close it for everyone, for good?' : 'Close the club'} line="The club and its challenges go. Its drivers keep their laps" onClick={() => twice('close', props.shut)} /> : null}
    </>
  )
}

const BRING = 'Add a friend'
/** `MOST`: of a very large club as many are named. */
const FIRST = 24, MOST = 1000
/** The page was 6,400 px of all of it, one under the other, and whoever came for one thing went past the rest (SRV-101.25). */
const TABS = [{ value: 'now', label: 'Now' }, { value: 'results', label: 'Results' }, { value: 'ranking', label: 'Ranking' }, { value: 'drivers', label: 'Drivers' }, { value: 'more', label: 'Laps' }] as const
type Tab = (typeof TABS)[number]['value']
/** An address from before the parts had names: a leaderboard of a track is the ranking. */
const tabOf = (q?: string): Tab => { const p = new URLSearchParams(q), t = p.get('tab'); return TABS.find((x) => x.value === t)?.value ?? (p.has('track') ? 'ranking' : 'now') }
/** Where it is at home, with its line. A track that nobody shared a lap of for all to see is its driver's alone: the club is there all the same, and the page was not (SRV-98). */
function OneClub(props: { id: string; q?: string }) {
  const d = useAsync(() => given(`club ${props.id}`, () => clubFirst(props.id)), [props.id])
  const [error, say] = useState<string | null>(null), [all, showAll] = useState<User[] | null>(null), [turn, setTurn] = useState(0), [editing, edit] = useState(false)
  const cover = useLive(() => coverOf(props.id), [props.id], CLUBS), art = useArt([d.data?.home?.id, cover.data]), sent = useLive(async () => (await hereOf(props.id)).friends, [props.id], CLUBS).data ?? []
  const here = useClub(props.id, `${turn}`), is = here.data, tab = tabOf(props.q)
  if (d.error) return <Failed line={d.error} retry={d.code === 'not-found' ? undefined : d.retry} />
  if (!d.data) return <ClubName id={props.id} />
  const { club, challenges, me, home } = d.data, at = [home, ...club.boards.map((b) => b.track)].find((t) => t && (!cover.data || t.id === cover.data)) ?? home, line = art?.get(at?.id ?? ''), ended = (c: Challenge) => stateAt(c, Date.now()) === 'finished', on = challenges.filter((c) => !ended(c)), over = challenges.filter(ended), last = club.member && club.members === 1 && !club.sample
  const again = async (more?: () => void) => {
    const [now, theirs, everybody] = await standing(() => Promise.all([clubTop(club.id), api.challenges(club.id), all && clubPeople(club.id)]))
    const track = !now.homeTrack ? null : now.homeTrack.id === home?.id ? home : await homeOf(now)
    d.set((was) => ({ ...was, club: now, challenges: theirs, home: track }))
    showAll(everybody)
    more?.()
  }
  const of = { kind: 'club' as const, id: club.id, name: club.name, hidden: club.hidden }
  const shut = () => {
    api.closeClub(club.id).then(() => dropClub(club.id).catch(() => {})).then(() => (location.hash = '#/clubs'), (e) => say(failed(e)))
  }
  const set = async () => {
    say(null)
    try {
      if (!(await api.joinClub(club.id, !club.member))) { await dropClub(club.id).catch(() => {}); return void (location.hash = '#/clubs') }
      await again(() => setTurn((n) => n + 1))
      if (!club.member) toast(`You are in ${club.name}`)
    } catch (e) {
      say(failed(e))
    }
  }
  /** Another part begins at its top: gone down in the last one, the first rows of the next were out of sight. */
  const go = (v: Tab) => { location.replace(to.club(club.id, v === 'now' ? '' : `tab=${v}`)); const y = document.querySelector('.cb-cover')?.getBoundingClientRect().bottom ?? 0; if (y < 0) scrollBy(0, y) }
  // Of today or yesterday it is what one comes for; an older one stands under what is to come.
  const fresh = !!is?.days.find((x) => x.laps.length > 1 && x.to >= isoOf(midnight(Date.now()) - 1)), coming = is?.days.filter((x) => x.laps.length < 2 && x.to >= isoOf(Date.now())) ?? []
  if (editing) return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title={`Edit ${club.name}`} /></header>
      <Editing club={club} onDone={(saved) => (saved ? again(() => edit(false)).catch((e) => { edit(false); say(failed(e)) }) : edit(false))} />
    </div>
  )
  /** To ask somebody in: once there are some, under the menu and beside who is in it. It was the brightest thing on every part of the page, and is sought a few times a year (SRV-98). */
  const bring = (from: HTMLElement) => void openFriends(from, club.id)
  const menu = club.member || club.mine ? <button type="button" class="k-icon-btn on-media cb-pic" aria-haspopup="dialog" aria-label={`More about ${club.name}`} title="More" onClick={(e) => { const from = e.currentTarget; void openSheet({ title: club.name }, (close) => <More club={club} cover={() => void openCover(club.id, cover.data ?? home?.id ?? null)} invite={() => bring(from)} q={props.q} last={last} close={close} edit={() => { say(null); edit(true) }} leave={() => void set()} shut={shut} hide={() => void import('./Moderate').then((m) => m.openGroup(from, of, () => void again().catch(() => {})), (e) => say(failed(e)))} />) }}><Icon name="dots-three" /></button>
    : <span class="cb-pic"><GroupMore of={of} onHidden={() => void again().catch(() => {})} /></span>
  return (
    <div class="bd soc-group">
      <header class="cb-cover" data-theme="dark">
        {at ? <span class="cb-art"><TrackPic track={at} line={line ?? null} ratio="16:9" /></span> : null}
        <div class="cb-id">
          <Heading title={club.name} />
          {club.about ? <p>{club.about}</p> : null}
          <p class="gr-line"><a href={to.club(club.id, 'tab=drivers')} aria-label={`${plural(club.members, 'driver')}: who they are`}><Faces of={club.people} n={club.members} /></a>{home ? <Chip icon="map-pin" href={to.track(home.id)}>{home.name}</Chip> : club.homeTrack ? <Chip icon="map-pin">{club.homeTrack.name}</Chip> : null}{club.sample ? <Chip>Sample</Chip> : null}{club.hidden ? <Chip>Hidden</Chip> : null}</p>
        </div>
        {menu}
      </header>
      {/* What one comes for (SRV-101): it was "Leave the club", "Edit", "Close the club", and the way to ask somebody in stood three screens down. */}
      {club.member && club.members > 1 && !error ? null : <div class="bd-acts">
        {club.member ? <button type="button" class="k-btn primary" onClick={(e) => bring(e.currentTarget)}><Icon name="plus" size={18} />{BRING}</button>
          : <button type="button" class="k-btn primary" onClick={() => void set()}>Join the club</button>}
        {error ? <span class="bd-err" role="alert">{error}</span> : null}
      </div>}
      <Segmented look="tabs" label="Parts of the club" class="cb-tabs" value={tab} options={TABS} onChange={go} />
      {tab === 'now' ? <>
        {/* Of a club without a lap there is no result: its place stood there for a moment, and the news jumped up under the thumb (SRV-101). */}
        {here.error ? <Failed line={here.error} retry={here.retry} /> : !is ? (club.boards.length ? <div aria-busy="true">{/* What the page fetches for later waits for that (later.ts): on a weak line 104 KB of it came before the laps (SRV-101). */}<Skeleton h={230} radius={18} /></div> : null) : fresh ? <Result {...is} /> : null}
        {is && !fresh ? <Result {...is} /> : null}
        {import.meta.env.VITE_ONLINE && !club.member ? <p class="k-meta">{coming.length ? 'Join to see who comes, its news and any races, with your place in them.' : 'Join to see its dates, its news and any races, with your place in them.'}</p> : null}
        {is && !is.days.some((x) => x.laps.length > 1) ? <Days {...is} /> : is && coming.length ? <Days h={is.h} days={coming} title="Track days to come" /> : null}
        {on.length || club.member ? <section aria-labelledby="cl-on"><div class="bd-top"><h2 id="cl-on">Challenges</h2>{club.member ? <a class="k-btn small" href={to.challenge('new', `club=${encodeURIComponent(club.id)}`)}>New challenge</a> : null}</div>{on.length ? <ChallengeList list={on} lines /> : <p class="k-meta">None running.</p>}</section> : null}
      </> : null}
      {tab === 'results' ? is ? <Days {...is} /> : <Skeleton h={190} radius={18} /> : null}
      {tab === 'results' && over.length ? <section aria-labelledby="cl-over"><h2 id="cl-over">Challenges</h2><ChallengeList list={over} lines /></section> : null}
      {tab === 'ranking' ? <section aria-labelledby="cl-board"><div class="bd-top"><h2 id="cl-board">Best laps of all time</h2>{import.meta.env.VITE_ONLINE ? <span class="k-meta">public laps</span> : null}</div><Board club={club} me={me} q={props.q} /></section> : null}
      {tab === 'drivers' ? (
        <section aria-labelledby="cl-who">
          <div class="bd-top"><h2 id="cl-who">{plural(club.members, 'driver')}</h2>{club.member ? <button type="button" class="k-btn small" onClick={(e) => bring(e.currentTarget)}><Icon name="plus" size={18} />{BRING}</button> : null}</div>
          <ul class="gr-people">{[...(club.by ? [club.by] : []), ...(all ?? club.people.slice(0, FIRST)).filter((u) => u.id !== club.by?.id)].map((u) => <li key={u.id}><a href={to.user(u.handle)}><Avatar user={u} size={44} /><span><b>{u.name}</b><span class="k-meta">{[u.id === club.by?.id && 'Runs the club', u.vehicleClass, club.sample && u.id !== me?.id && 'Sample'].filter(Boolean).join(' · ')}</span></span></a></li>)}{sent.map((u) => <li key={u.id}><a href={to.user(u.handle)}><Avatar user={u} size={44} /><span><b>{u.name}</b><span class="k-meta">Friend, from lap files</span></span></a></li>)}</ul>
          {club.members > Math.min(FIRST, club.people.length) && !all ? <button type="button" class="k-btn small" onClick={(e) => onward(e, () => clubPeople(club.id).then(showAll, (x) => say(failed(x))))}>Show all {Math.min(club.members, MOST)}</button> : null}
        </section>
      ) : null}
      {tab === 'more' ? <>
        {is ? <Corners h={is.h} /> : <Skeleton h={300} radius={18} />}
        <section aria-labelledby="cl-laps">
          <h2 id="cl-laps">Laps of its drivers</h2>
          <LapList key={turn} grid by="both" from="feed" load={(c) => api.feed(c, { clubId: club.id })} empty={<><p>No laps here yet.</p>{club.member ? <p><button type="button" onClick={shareALap}>Post a lap…</button></p> : null}</>} />
        </section>
      </> : null}
    </div>
  )
}

function NewClub() {
  const d = useAsync(() => trackNames(), [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title="New club" /><p class="k-meta">Kept in this browser</p></header>
      {d.data ? <Form tracks={d.data} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
function Editing(props: { club: Club; onDone: (saved: boolean) => void }) {
  const d = useAsync(() => trackNames(), [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return d.data ? <Form tracks={d.data} club={props.club} onDone={props.onDone} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />
}
/** What the form said when it was sent, until it is made: signed out, the way leads by one's own page and back (WEB-137). */
let unmade: ClubDraft | null = null
/** `club`: the one to change. */
function Form(props: { tracks: Named[]; club?: Club; onDone?: (saved: boolean) => void }) {
  const { club, onDone } = props, was: ClubDraft | null = club ? { name: club.name, about: club.about, homeTrackId: club.homeTrack?.id } : unmade
  const key = useRef(requestKey()).current, [error, say] = useState<string | null>(null), [busy, wait] = useState(false), began = useRef({ name: club?.name ?? '', about: club?.about ?? '', homeTrackId: club?.homeTrack?.id ?? null })
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    wait(true)
    say(null)
    const f = new FormData(e.currentTarget as HTMLFormElement), draft = { name: String(f.get('name')), about: String(f.get('about')), homeTrackId: String(f.get('home')) || null }
    // What was not touched is not sent: a home the reader does not know of stands there as none, and was taken away.
    if (club) await api.editClub(club.id, (draft.homeTrackId ?? '') === (was?.homeTrackId ?? '') ? { name: draft.name, about: draft.about, was: began.current } : { ...draft, was: began.current }).then(() => onDone!(true), (err) => { began.current = learned(began.current, err); say(failed(err)) })
    else unmade = draft, await api.makeClub({ ...draft, key: key.of(draft) }).then((c) => { unmade = null; location.replace(to.club(c.id)) }, (err) => say(failed(err)))
    wait(false)
  }
  return (
    <form class="soc-group-form" onSubmit={(e) => void save(e)}>
      <label class="full">Name<input name="name" defaultValue={was?.name} maxLength={CLUB_NAME_MAX} required autocomplete="off" /></label>
      <Pick label="Home track" name="home" value={was?.homeTrackId ?? ''} options={[['', 'None'], ...props.tracks.map((t) => [t.id, t.name] as const)]} />
      <label class="full">What it is about<input name="about" defaultValue={was?.about} maxLength={ABOUT_MAX} autocomplete="off" /></label>
      {error ? <p class="soc-err full" role="alert">{error}</p> : null}
      <div class="bd-acts full"><button type="submit" class="k-btn primary" disabled={busy}>{club ? 'Save' : 'Make the club'}</button>{club ? <button type="button" class="k-btn" onClick={() => onDone!(false)}>Cancel</button> : <a class="k-btn" href="#/clubs">Cancel</a>}</div>
    </form>
  )
}

export default function ClubView(props: { id: string; q?: string }) {
  return props.id === 'new' ? <NewClub /> : <OneClub {...props} />
}

export function Clubs() {
  const all = usePages('clubs', (cursor) => clubsPage('', cursor), (c: Club) => c.id)
  return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title="Clubs" /><div class="bd-acts"><a class="k-btn" href={to.club('new')}><Icon name="plus" size={20} />New club</a></div></header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : all.data ? all.data.items.length ? <><ClubList list={all.data.items} /><Rest of={all} /></> : <Empty icon="users" title="No club yet" line="Make one for the people you drive with." /> : <div class="bd-cards" aria-busy="true" aria-label="Loading">{[0, 1, 2].map((i) => <Skeleton key={i} ratio="4 / 3" radius={18} />)}</div>}
    </div>
  )
}
