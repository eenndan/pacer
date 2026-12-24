// A challenge (WEB-126): a track, a class and a time; who is where in it, the podium once it has ended, "beat this lap" into my goals
// (WEB-119). Its list, and the form that makes one. What counts is groups.ts's to say; a lap goes by when it was shared, and the page says so.

import { useEffect, useRef, useState } from 'preact/hooks'
import './groups.css'
import { gap, lapTime } from '../app/format'
import { api } from './api'
import { ChallengeList, GroupMore, STATE, StateTag, seen, span, stateAt, useNow } from './ChallengeList'
import { CONDITIONS, TITLE_MAX, VEHICLE_CLASSES, type Challenge, type ChallengePage, type Club, type Conditions, type LeaderboardEntry, type Track, type User, type VehicleClass } from './contracts'
import { standing as settled } from './gone'
import { requestKey } from './kept'
import { to } from './routes'
import { shareALap } from './shareFirst'
import { Standings } from './Standings'
import { Avatar, Failed, Heading, TrackOutline, day, failed, lineOf, nth, plural, useAsync } from './ui'

const AT = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const ZONED = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })

function standing(c: ChallengePage, state: string, me: User | null): string {
  const mine = c.me && c.standings.find((r) => r.post.author.id === me?.id)
  if (!mine) return state === 'finished' ? '' : c.club && !c.club.member ? `Only laps of ${c.club.name}'s members count: join the club to take part.` : state === 'upcoming' ? 'Laps shared before it starts do not count.' : 'No lap of yours counts yet.'
  const ahead = c.standings.filter((r) => r.rank < mine.rank).at(-1), of = `You ${state === 'finished' ? 'finished' : 'are'} ${nth(mine.rank)} of ${c.drivers}`
  return ahead ? `${of}, ${gap((Math.round(mine.post.lapTimeS * 1000) - Math.round(ahead.post.lapTimeS * 1000)) / 1000)} s to ${ahead.post.author.name}.` : `${of}.`
}

function Podium(props: { rows: LeaderboardEntry[] }) {
  return (
    <section class="soc-panel" aria-labelledby="ch-pod">
      <h2 id="ch-pod">Podium</h2>
      <ol class="soc-podium">
        {props.rows.map(({ rank, gapS, post }) => (
          <li key={post.id} data-rank={rank}><b class="place">{nth(rank)}</b><a class="soc-who" href={to.user(post.author.handle)}><Avatar user={post.author} /><span>{post.author.name}</span></a>
            <a class="soc-tile-time tnum" href={to.lap(post.id)}>{lapTime(post.lapTimeS)}</a><span class="note tnum">{gapS ? `${gap(gapS)} s` : 'best'}</span></li>
        ))}
      </ol>
    </section>
  )
}

function OneChallenge(props: { id: string }) {
  const d = useAsync(async () => {
    const [c, me] = await Promise.all([api.challenge(props.id), api.me()])
    // With no lap in it yet: the last one like it that had any, for a time to look at and to beat (WEB-143).
    const [{ track }, all] = await Promise.all([api.track(c.track.id), c.drivers ? [] : api.challenges(c.club?.id).catch(() => [])])
    return { c, me, track, last: all.find((x) => x.leader && x.state === 'finished' && x.track.id === c.track.id && x.vehicleClass === c.vehicleClass && x.conditions === c.conditions) }
  }, [props.id])
  const c = d.data?.c, now = useNow(c ? [c.startsAt, c.endsAt] : []), state = c && stateAt(c, now), [error, say] = useState<string | null>(null), [sure, setSure] = useState(false), [editing, edit] = useState(false)
  const again = () => { if (d.data) settled(() => api.challenge(props.id)).then((x) => d.set((was) => ({ ...was, c: x })), (e) => say(lineOf(e))) }
  // It started, or ended, while it was looked at.
  useEffect(() => { if (c && state !== c.state) again() }, [state])
  if (d.error) return <Failed line={d.error} retry={d.code === 'not-found' ? undefined : d.retry} />
  if (!c || !state) return <div aria-busy="true" aria-label="Loading the challenge"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { me, track, last } = d.data!, others = c.standings.some((r) => r.post.author.id !== me?.id), top = c.standings.filter((r) => r.rank <= 3)
  // What can still be undone for everyone is deleted; what others drove in ends, and its result stays (WEB-173).
  const end = async () => {
    if (!sure) return setSure(true)
    setSure(false)
    try {
      if (!others) { await api.dropChallenge(c.id); return void (location.hash = '#/challenges') }
      await api.closeChallenge(c.id)
      again()
    } catch (e) { say(failed(e)) }
  }
  // Its track may be another now, so all of it is asked for again.
  if (editing && c.mine && state !== 'finished') return <Editing c={c} others={others} me={me} onDone={(saved) => { edit(false); say(null); if (saved) d.retry() }} />
  return (
    <div class="soc-group">
      <header class="soc-panel soc-group-head">
        <TrackOutline track={track} class="soc-map" />
        <div>
          <Heading title={c.title} />
          <p class="soc-tags"><StateTag state={state} /><span class="soc-tag">{c.vehicleClass}</span>{c.conditions ? <span class="soc-tag">{c.conditions}</span> : null}{c.mine ? <span class="soc-tag own">Made by you</span> : null}{c.sample ? <span class="soc-tag">Sample</span> : null}{c.hidden ? <span class="soc-tag">Hidden</span> : null}</p>
          <p><a class="soc-link" href={to.track(c.track.id, `class=${c.vehicleClass}`)}>{c.track.name}</a> · {c.club ? <>for <a class="soc-link" href={to.club(c.club.id)}>{c.club.name}</a></> : 'open to everyone'}</p>
          <dl class="soc-stats">
            <div><dt>{state === 'upcoming' ? 'Starts in' : state === 'running' ? 'Time left' : 'Ended'}</dt><dd class="tnum soc-left" role="timer">{state === 'finished' ? day(c.endsAt) : span((state === 'upcoming' ? c.startsAt : c.endsAt) - now)}</dd></div>
            <div><dt>Drivers</dt><dd class="tnum">{c.drivers}</dd></div>
          </dl>
          <p class="note">From {AT.format(c.startsAt)} to {ZONED.format(c.endsAt)}, by your clock.</p>
        </div>
        <p class="soc-standing" role="status">{standing(c, state, me)}</p>
        <div class="soc-acts">
          {c.club && !c.club.member && state !== 'finished' ? <button type="button" class="primary" onClick={() => api.joinClub(c.club!.id).then(again, (e) => say(failed(e)))}>Join {c.club.name}</button> : state === 'running' ? <button type="button" onClick={shareALap}>Share a lap…</button> : null}
          {!c.mine ? <GroupMore of={{ kind: 'challenge', id: c.id, name: c.title, hidden: c.hidden }} onHidden={again} /> : state === 'finished' ? null : (
            <>
              <button type="button" onClick={() => { say(null); edit(true) }}>Edit</button>
              <button type="button" class="link" onClick={() => void end()} tabIndex={0} onBlur={() => setSure(false)}>{others ? (sure ? 'End it now, for everyone?' : 'End it now') : sure ? 'Delete it for good?' : 'Delete the challenge'}</button>
            </>
          )}
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
        </div>
      </header>
      {state === 'finished' && top.length ? <Podium rows={top} /> : null}
      <section class="soc-panel" aria-labelledby="ch-all">
        <h2 id="ch-all">{state === 'finished' ? 'Result' : 'Standings'}</h2>
        {c.standings.length ? <Standings rows={c.standings} me={me} label={`${STATE[state]}: ${c.title}`} /> : <p class="soc-empty">{state === 'finished' ? 'It ended with no lap in it.' : state === 'upcoming' ? 'It has not started.' : 'No lap in it yet: the first one leads.'}</p>}
        {last?.leader && !c.standings.length ? <p>The last one: <a class="soc-link" href={to.challenge(last.id)}>{last.title}</a>, won by {last.leader.author.name} with <a class="soc-link tnum" href={to.lap(last.leader.id)}>{lapTime(last.leader.lapTimeS)}</a>.</p> : null}
        <p class="note">Each driver's best public {c.vehicleClass} lap{c.conditions ? `, ${c.conditions.toLowerCase()},` : ''} at {c.track.name} counts if it was <b>shared</b> in this time. When a lap was driven is not in it, so nobody here can tell. A lap opened from a file never counts; one that is deleted, hidden or changed to another class is out at once, also after the end.</p>
      </section>
    </div>
  )
}

/** A moment as <input type="datetime-local"> has it, by the reader's clock; and back. */
const local = (ms: number): string => { const d = new Date(ms), n = (v: number, w = 2) => String(v).padStart(w, '0'); return `${n(d.getFullYear(), 4)}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}` }
const inAWeek = (): string => { const d = new Date(); return local(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, 20).getTime()) }

function NewChallenge(props: { q?: string }) {
  const asked = new URLSearchParams(props.q), d = useAsync(async () => { const [tracks, clubs, me] = await Promise.all([api.tracks(), api.clubs(), api.me()]); return { tracks, clubs: clubs.filter((c) => c.member), me } }, [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return (
    <div class="soc-group">
      <header class="soc-head"><Heading title="New challenge" /><p class="note">Kept in this browser: accounts are not connected, so nobody else is told of it.</p></header>
      {d.data ? <Form {...d.data} club={asked.get('club') ?? ''} track={asked.get('track')} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
function Editing(props: { c: ChallengePage; others: boolean; me: User | null; onDone: (saved: boolean) => void }) {
  const d = useAsync(() => api.tracks(), []), { c } = props
  return (
    <div class="soc-group">
      <header class="soc-head"><Heading title={`Edit ${c.title}`} />{props.others ? <p class="note">Somebody else has a lap in it, so what counts and when it ends stay as they are.</p> : null}</header>
      {d.error ? <Failed line={d.error} retry={d.retry} /> : d.data ? <Form tracks={d.data} clubs={[]} me={props.me} club="" track={null} edit={c} locked={props.others} onDone={props.onDone} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
/** What the form said when it was sent, until it is made: signed out, the way leads by one's own page and back (WEB-137). */
let unmade: { asked: string; title: string; club: string; track: string; cls: VehicleClass; cond: Conditions | ''; later: boolean; from: string; until: string } | null = null
/** `edit`: the one to change; `locked`: its name alone. */
function Form(props: { tracks: Track[]; clubs: Club[]; me: User | null; club: string; track: string | null; edit?: ChallengePage; locked?: boolean; onDone?: (saved: boolean) => void }) {
  const { tracks, clubs, me, edit, locked, onDone } = props, key = useRef(requestKey()).current, asked = `${props.club} ${props.track}`
  const was: typeof unmade = edit ? { asked, title: edit.title, club: '', track: edit.track.id, cls: edit.vehicleClass, cond: edit.conditions ?? '', later: edit.startsAt > Date.now(), from: local(edit.startsAt), until: local(edit.endsAt) } : unmade?.asked === asked ? unmade : null   // for another club, it is another form
  const [title, setTitle] = useState(was?.title ?? ''), [club, setClub] = useState(was?.club ?? (clubs.some((c) => c.id === props.club) ? props.club : ''))
  const [track, setTrack] = useState(() => [was?.track, props.track, clubs.find((c) => c.id === props.club)?.homeTrack?.id, me?.homeTrackId, tracks[0]?.id].find((t) => t && tracks.some((x) => x.id === t)) ?? '')
  const [cls, setCls] = useState<VehicleClass>(was?.cls ?? me?.vehicleClass ?? 'Rental'), [cond, setCond] = useState<Conditions | ''>(was?.cond ?? ''), [later, setLater] = useState(!!was?.later), [from, setFrom] = useState(() => was?.from ?? local(Date.now() + 864e5)), [until, setUntil] = useState(() => was?.until ?? inAWeek())
  const [error, say] = useState<string | null>(null), [busy, wait] = useState(false)
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    const startsAt = later ? new Date(from).getTime() : undefined, endsAt = new Date(until).getTime()
    if (Number.isNaN(endsAt) || Number.isNaN(startsAt ?? 0)) return say('Give a day and a time for the start and the end.')
    wait(true)
    say(null)
    if (edit) {
      // A field shows minutes: one left alone stays as it was, to the millisecond. "Now" for one that runs already is its own start.
      const start = !later ? (edit.startsAt > Date.now() ? Date.now() : edit.startsAt) : from === was!.from ? edit.startsAt : startsAt!
      await api.editChallenge(edit.id, locked ? { title } : { title, trackId: track, vehicleClass: cls, conditions: cond || null, startsAt: start, endsAt: until === was!.until ? edit.endsAt : endsAt }).then(() => onDone!(true), (err) => say(failed(err)))
      return wait(false)
    }
    unmade = { asked, title, club, track, cls, cond, later, from, until }
    const draft = { title, trackId: track, vehicleClass: cls, ...(cond ? { conditions: cond } : {}), ...(club ? { clubId: club } : {}), ...(startsAt === undefined ? {} : { startsAt }), endsAt }
    await api.makeChallenge({ ...draft, key: key.of(draft) }).then((c) => { unmade = null; location.replace(to.challenge(c.id)) }, (err) => say(failed(err)))
    wait(false)
  }
  return (
    <form class="soc-panel soc-group-form" onSubmit={(e) => void save(e)}>
      <label class="full">Name<input value={title} maxLength={TITLE_MAX} required autocomplete="off" onInput={(e) => setTitle(e.currentTarget.value)} /></label>
      {locked ? null : <>
      <label>Track<select value={track} onChange={(e) => setTrack(e.currentTarget.value)}>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Class<select value={cls} onChange={(e) => setCls(e.currentTarget.value as VehicleClass)}>{VEHICLE_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <label>Conditions<select value={cond} onChange={(e) => setCond(e.currentTarget.value as Conditions | '')}><option value="">Dry or wet</option>{CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      {edit ? null : <label>Open to<select value={club} onChange={(e) => setClub(e.currentTarget.value)}><option value="">Everyone</option>{clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label>Starts<select value={later ? 'later' : ''} onChange={(e) => setLater(!!e.currentTarget.value)}><option value="">{edit && edit.startsAt <= Date.now() ? 'It has started' : 'Now'}</option><option value="later">Later</option></select></label>
      {later ? <label>Start, by your clock<input type="datetime-local" value={from} required onInput={(e) => setFrom(e.currentTarget.value)} /></label> : null}
      <label>End, by your clock<input type="datetime-local" value={until} required onInput={(e) => setUntil(e.currentTarget.value)} /></label>
      <p class="note full">What counts is each driver's best public lap shared from the start to the end. When it was driven is not known.</p>
      </>}
      {error ? <p class="soc-err full" role="alert">{error}</p> : null}
      <div class="soc-acts full"><button type="submit" class="primary" disabled={busy}>{edit ? 'Save' : 'Make the challenge'}</button>{edit ? <button type="button" onClick={() => onDone!(false)}>Cancel</button> : <a class="soc-act" href={club ? to.club(club) : '#/challenges'}>Cancel</a>}</div>
    </form>
  )
}

export default function ChallengeView(props: { id: string; q?: string }) {
  return props.id === 'new' ? <NewChallenge q={props.q} /> : <OneChallenge id={props.id} />
}

export function Challenges() {
  const all = useAsync(() => api.challenges(), [])
  const part = (state: Challenge['state'], none: string) => {
    const list = seen(all.data!.filter((c) => c.state === state))
    return <section key={state} class="soc-panel" aria-labelledby={`ch-${state}`}><h2 id={`ch-${state}`}>{STATE[state]}</h2>{list.length ? <ChallengeList list={list} state /> : <p class="note">{none}</p>}</section>
  }
  return (
    <div class="soc-group">
      <header class="soc-head"><Heading title="Challenges" />
        <p class="note">Who is quickest at a track, in a class, in a given time. {all.data?.some((c) => c.me) ? `You are in ${plural(all.data.filter((c) => c.me).length, 'challenge')}.` : ''}</p>
        <p class="soc-acts"><a class="soc-btn" href={to.challenge('new')}>New challenge</a><a class="soc-act" href="#/clubs">Clubs</a></p></header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : all.data ? [part('running', 'None is running.'), part('upcoming', 'None is planned.'), part('finished', 'None has ended.')] : [0, 1, 2].map((i) => <div key={i} class="soc-skel head" aria-busy="true" aria-label="Loading" />)}
    </div>
  )
}
