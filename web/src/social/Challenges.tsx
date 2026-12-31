// A challenge (WEB-126): a track, a class and a time; who is where in it, the podium once it has ended, "beat this lap" into my goals
// (WEB-119). Its list, and the form that makes one. What counts is groups.ts's to say; a lap goes by when it was shared, and the page says so.

import { learned } from './meanwhile'
import { dates } from '../kit/lang'
import { type Named, trackNames } from '../boards/names'
import { isLevel, placeLevel } from '../compare/level'
import { useEffect, useRef, useState } from 'preact/hooks'
import './groups.css'
import { lapTime } from '../app/format'
import { Board } from '../boards/Board'
import { mayTell, tellClub } from '../clubs/tell'
import { useArt } from '../boards/lines'
import { Pick } from '../boards/Pick'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackPic } from '../boards/TrackPic'
import { api } from './api'
import { ChallengeList, GroupMore, STATE, span, stateAt, useNow } from './ChallengeList'
import { CONDITIONS, TITLE_MAX, VEHICLE_CLASSES, type Challenge, type ChallengePage, type Club, type Conditions, type ChallengeState, type User, type VehicleClass, type Visibility, type ChallengeEdit } from './contracts'
import { standing as settled } from './gone'
import { requestKey } from './kept'
import { challengesPage, lastLike, missedIn, myClubs } from './lists'
import { whyText, type Missed } from './outOf'
import { Rest, usePages } from './pages'
import { LONG } from '../days/when'
import { to } from './routes'
import { shareALap } from './shareALap'
import { day, Failed, Heading, failed, lineOf, nth, plural, useAsync } from './ui'
import { secs } from './quicker'

const AT = dates({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
/** By the reader's clock. */
const ZONED = dates({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' })

/** Who stands at the front as far as GPS can tell: the first, and those level with them. */
const front = (c: ChallengePage) => c.standings.filter((r) => r.rank === 1 || isLevel(r.gapS, placeLevel(r.post, c.standings[0]!.post, r.lined?.[0] ?? 0)))
/** "0.210 s ahead of Milo Hart": of the next one behind the front. */
function byText(c: ChallengePage): string {
  const won = front(c), next = c.standings.find((r) => !won.includes(r))
  return won.length === 1 && next ? `${secs(next.gapS)} ahead of ${next.post.author.name}` : ''   // who is too close for GPS to tell from the first is in `won`
}
const wonText = (c: ChallengePage): string => { const won = front(c), by = byText(c); return `${c.title} is over. ${won.map((r) => r.post.author.name).join(' and ')} ${won.length > 1 ? 'share the first place: too close for GPS to tell' : 'won'}, ${lapTime(won[0]!.post.lapTimeS)}${by ? `, ${by}` : ''}.` }
function standing(c: ChallengePage, state: string, me: User | null): string {
  const mine = c.me && c.standings.find((r) => r.post.author.id === me?.id)
  if (!mine) return state === 'finished' ? '' : c.club && !c.club.member ? `Only laps of ${c.club.name}'s members count: join the club to take part.` : state === 'upcoming' ? 'Laps shared before it starts do not count.' : 'No lap of yours counts yet.'
  // It is over and nobody won it alone: said of theirs too, not "2nd" over "Shared by".
  const top = state === 'finished' ? front(c) : []
  if (top.length > 1 && top.includes(mine)) return `You share first place, ${plural(c.drivers, 'driver')}: too close for GPS to tell.`
  const ahead = c.standings.filter((r) => r.rank < mine.rank).at(-1), of = `You ${state === 'finished' ? 'finished' : 'are'} ${nth(mine.rank)} of ${c.drivers}`
  return ahead ? `${of}, ${secs(mine.post.lapTimeS - ahead.post.lapTimeS)} behind ${ahead.post.author.name}${isLevel(mine.post.lapTimeS - ahead.post.lapTimeS, placeLevel(ahead.post, mine.post, mine.lined?.[1] ?? 0)) ? ', too close for GPS to be sure' : ''}.` : `${of}.`
}

/** A quicker lap that is not in it; where that is for who may see it alone, the choice of it, as on the lap's own page: it says what each means. */
function NotIn({ m, me, running, done }: { m: Missed; me: User; running: boolean; done: () => void }) {
  const [error, say] = useState<string | null>(null)
  const put = (v: Visibility) => void api.setVisibility(m.id, v).then(done, (e) => say(failed(e)))
  const choose = () => { say(null); void import('./WhoSees').then((w) => w.openWhoSees({ id: m.id, visibility: m.visibility, author: me }, false, put), (e) => say(failed(e))) }
  return (
    <div class="gr-not"><p class="k-meta">Your <a class="soc-link tnum" href={to.lap(m.id)}>{lapTime(m.lapTimeS)}</a> is not in it: {whyText(m, running)}</p>
      {running && m.why.join() === 'seen' ? <button type="button" class="k-btn small" onClick={choose}>Who can see it</button> : null}{error ? <span class="bd-err" role="alert">{error}</span> : null}</div>
  )
}
const notIn = (c: ChallengePage, me: User | null) => (me && c.state !== 'upcoming' ? missedIn(c).catch(() => []) : Promise.resolve([]))
function OneChallenge(props: { id: string }) {
  const d = useAsync(async () => {
    const [c, me] = await Promise.all([api.challenge(props.id), api.me()])
    // With no lap in it yet: the last one like it that had any, for a time to look at and to beat (WEB-143).
    const [last, not, tells] = await Promise.all([c.drivers ? undefined : lastLike(c).catch(() => undefined), notIn(c, me), import.meta.env.VITE_ONLINE && c.club && c.mine ? myClubs().then((all) => !!all.find((k) => k.id === c.club!.id)?.mine, () => false) : false])
    return { c, me, last, not, tells }
  }, [props.id])
  const c = d.data?.c, art = useArt([c?.track.id]), now = useNow(c ? [c.startsAt, c.endsAt] : []), state = c && stateAt(c, now), [error, say] = useState<string | null>(null), [sure, setSure] = useState(false), [editing, edit] = useState(false)
  const again = () => { if (d.data) settled(async () => { const x = await api.challenge(props.id); return { c: x, not: await notIn(x, d.data!.me) } }).then((x) => d.set((was) => ({ ...was, ...x })), (e) => say(lineOf(e))) }
  // It started, or ended, while it was looked at.
  useEffect(() => { if (c && state !== c.state) again() }, [state])
  if (d.error) return <Failed line={d.error} retry={d.code === 'not-found' ? undefined : d.retry} />
  if (!c || !state) return <div aria-busy="true" aria-label="Loading the challenge"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { me, last, not, tells } = d.data!, others = c.standings.some((r) => r.post.author.id !== me?.id), line = art?.get(c.track.id), won = state === 'finished' ? front(c) : [], done = (100 * (Math.min(now, c.endsAt) - c.startsAt)) / (c.endsAt - c.startsAt)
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
    <div class="bd soc-group">
      <header class="gr-head">
        <span class="gr-art" data-theme="dark"><TrackPic track={c.track} line={line ?? null} run={state === 'running'} /></span>
        <div class="gr-what">
          <p class="gr-line"><span class={state === 'running' ? 'bd-pill running' : 'bd-pill'} role="timer">{state === 'running' ? `${span(c.endsAt - now)} left` : state === 'upcoming' ? `Starts in ${span(c.startsAt - now)}` : 'Finished'}</span></p>
          <Heading title={c.title} />
          <p class="gr-line"><Chip icon="map-pin" href={to.track(c.track.id, `class=${c.vehicleClass}`)}>{c.track.name}</Chip>{c.club ? <Chip icon="users" href={to.club(c.club.id)}>{c.club.name}</Chip> : null}<Chip>{c.vehicleClass}</Chip>{c.conditions ? <Chip>{c.conditions}</Chip> : null}{c.mine ? <Chip>Made by you</Chip> : null}{c.sample ? <Chip>Sample</Chip> : null}{c.hidden ? <Chip>Hidden</Chip> : null}</p>
          {state === 'running' ? <span class="bd-progress" role="progressbar" aria-label="Time gone" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done)}><i style={{ width: `${done}%` }} /></span> : null}
          <p class="k-meta" title={ZONED.format(c.endsAt)}>{day(c.startsAt)} to {lastOf(c.endsAt)}{c.closed ? `. ${c.mine ? 'You' : 'Whoever made it'} ended it before its day` : ''}</p>
          {standing(c, state, me) ? <p class="gr-say" role="status">{standing(c, state, me)}</p> : null}
          {not.map((m) => <NotIn key={m.id} m={m} me={me!} running={state === 'running'} done={again} />)}
        </div>
        <div class="bd-acts">
          {c.club && !c.club.member && state !== 'finished' ? <button type="button" class="k-btn primary" onClick={() => api.joinClub(c.club!.id).then(again, (e) => say(failed(e)))}>Join {c.club.name}</button> : state === 'running' ? <button type="button" class="k-btn primary" onClick={shareALap}>Post a lap</button> : null}
          {c.club && mayTell({ mine: tells, member: c.club.member }) && (state !== 'finished' || won.length) ? <button type="button" class="k-btn" onClick={() => void tellClub(c.club!.id, state === 'finished' ? wonText(c) : `${c.title}: the best lap at ${c.track.name}, ${c.vehicleClass}. ${state === 'upcoming' ? `From ${LONG.format(c.startsAt)} to` : 'Until'} ${lastOf(c.endsAt)}.`, new URL(to.challenge(c.id), location.href).href).catch((e) => say(failed(e)))}><Icon name="paper-plane-tilt" size={18} />{state === 'finished' ? 'Tell the club who won' : 'Tell the club'}</button> : null}
          {!c.mine ? <GroupMore of={{ kind: 'challenge', id: c.id, name: c.title, hidden: c.hidden }} onHidden={again} /> : state === 'finished' ? null : (
            <>
              <button type="button" class="k-btn" onClick={() => { say(null); edit(true) }}>Edit</button>
              <button type="button" class="k-btn" onClick={() => void end()} tabIndex={0} onBlur={() => setSure(false)}>{others ? (sure ? 'End it now, for everyone?' : 'End it now') : sure ? 'Delete it for good?' : 'Delete'}</button>
            </>
          )}
          {error ? <span class="bd-err" role="alert">{error}</span> : null}
        </div>
      </header>
      {won.length ? (
        <div class="gr-won"><Avatar user={won[0]!.post.author} size={56} ring="record" /><div><span class="k-meta"><Icon name="trophy" fill size={16} /> {won.length > 1 ? 'Shared by' : 'Won by'}</span><b>{won.map((r) => (r.post.author.id === me?.id ? 'You' : r.post.author.name)).join(' and ')}</b>{byText(c) ? <span class="k-meta">{byText(c)}</span> : null}</div><LapTime s={won[0]!.post.lapTimeS} size="l" /></div>
      ) : null}
      <section aria-labelledby="ch-all">
        <div class="bd-top"><h2 id="ch-all">{state === 'finished' ? 'Result' : state === 'running' ? 'Live standings' : 'Standings'}</h2>{c.drivers ? <span class="k-meta">{plural(c.drivers, 'driver')}</span> : null}</div>
        {c.standings.length ? <Board rows={c.standings} me={me} label={`${STATE[state]}: ${c.title}`} /> : <Empty art={line} title={state === 'finished' ? 'It ended with no lap in it' : state === 'upcoming' ? 'Not started yet' : 'No lap in it yet'} line={state === 'running' ? 'The first one leads.' : undefined} />}
        {last?.leader && !c.standings.length ? <p>Last time, <a class="bd-by" href={to.challenge(last.id)}>{last.title}</a>: {last.leader.author.name}, <a class="bd-by tnum" href={to.lap(last.leader.id)}>{lapTime(last.leader.lapTimeS)}</a></p> : null}
      </section>
      <section aria-labelledby="ch-how">
        <h2 id="ch-how">How it works</h2>
        <dl class="gr-how">
          <dt>Who</dt><dd>{c.club ? `Everybody in ${c.club.name}` : 'Everybody'}. Nobody signs up: whoever posts a lap is in it.</dd>
          <dt>What counts</dt><dd>Your best {c.vehicleClass} lap{c.conditions ? `, ${c.conditions.toLowerCase()},` : ''} at {c.track.name} that everybody can see, if you post it from {dayed(local(c.startsAt)) ? LONG.format(c.startsAt) : AT.format(c.startsAt)} to {lastOf(c.endsAt)}. The day you drove it does not matter.</dd>
          <dt>What does not</dt><dd>A lap of another layout, which is a track of its own; one out of somebody’s file; and one that is deleted, hidden or put in another class, also after the end.</dd>
          {import.meta.env.VITE_ONLINE ? <><dt>Who is told</dt><dd>Whoever has a lap in it, in Activity: a day before the end, at the end, and when somebody gets ahead of them. No phone rings.{c.club ? ` The rest of the club is told nothing by itself${tells && (state !== 'finished' || won.length) ? `: “${state === 'finished' ? 'Tell the club who won' : 'Tell the club'}” does that` : ''}.` : ''}</dd></> : null}
        </dl>
      </section>
    </div>
  )
}

/** A moment as <input type="datetime-local"> has it, by the reader's clock; and back. */
const local = (ms: number): string => { const d = new Date(ms), n = (v: number, w = 2) => String(v).padStart(w, '0'); return `${n(d.getFullYear(), 4)}-${n(d.getMonth() + 1)}-${n(d.getDate())}T${n(d.getHours())}:${n(d.getMinutes())}` }
const inAWeek = (): string => { const d = new Date(); return local(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7, 20).getTime()) }

function NewChallenge(props: { q?: string }) {
  const asked = new URLSearchParams(props.q), d = useAsync(async () => { const [tracks, clubs, me] = await Promise.all([trackNames(), myClubs(), api.me()]); return { tracks, clubs, me } }, [])
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title="New challenge" /><p class="k-meta">Kept in this browser</p></header>
      {d.data ? <Form {...d.data} club={asked.get('club') ?? ''} track={asked.get('track')} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
function Editing(props: { c: ChallengePage; others: boolean; me: User | null; onDone: (saved: boolean) => void }) {
  const d = useAsync(() => trackNames(), []), { c } = props
  return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title={`Edit ${c.title}`} /></header>
      {props.others ? <p class="k-meta">Somebody else has a lap in it, so what counts and when it ends stay as they are: they drove for that. You can end it now, and make another.</p> : null}
      {d.error ? <Failed line={d.error} retry={d.retry} /> : d.data ? <Form tracks={d.data} clubs={[]} me={props.me} club="" track={null} edit={c} locked={props.others} onDone={props.onDone} /> : <div class="soc-skel card" aria-busy="true" aria-label="Loading" />}
    </div>
  )
}
/** What the form said when it was sent, until it is made: signed out, the way leads by one's own page and back (WEB-137). */
/** When a new one runs: whole days, by the clock of who makes it. "January" wanted two dates with minutes (SRV-101's third week). */
type When = 'week' | 'month' | 'next' | 'days'
const midnightOf = (iso: string, more = 0): number => { const [y, m, d] = iso.split('-').map(Number); return new Date(y!, m! - 1, d! + more).getTime() }, monthOf = (more: number): Date => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + more) }, MONTH = dates({ month: 'long' }, 'en')
/** `start` absent: now. The end is the midnight after its last day. */
function spanOf(when: When, from: string, until: string): { start?: number; end: number } {
  const today = local(Date.now()).slice(0, 10)
  if (when === 'week') return { end: midnightOf(today, 8) }
  if (when === 'month') return { end: monthOf(1).getTime() }
  if (when === 'next') return { start: monthOf(1).getTime(), end: monthOf(2).getTime() }
  return { ...(from > today ? { start: midnightOf(from) } : {}), end: until ? midnightOf(until, 1) : NaN }
}
const dayed = (at: string): boolean => at.endsWith('T00:00')
/** The last day it runs, for one that ends as a day does: "Mon, Feb 1, 12:00 AM" was read as a Monday to drive on. */
const lastOf = (ends: number): string => (local(ends).endsWith('T00:00') ? `the end of ${LONG.format(ends - 1)}` : AT.format(ends))
let unmade: { asked: string; title: string; club: string; track: string; cls: VehicleClass; cond: Conditions | ''; later: boolean; from: string; until: string; when?: When } | null = null
/** `edit`: the one to change; `locked`: its name alone. */
function Form(props: { tracks: Named[]; clubs: Club[]; me: User | null; club: string; track: string | null; edit?: ChallengePage; locked?: boolean; onDone?: (saved: boolean) => void }) {
  const { tracks, clubs, me, edit, locked, onDone } = props, key = useRef(requestKey()).current, asked = `${props.club} ${props.track}`
  const was: typeof unmade = edit ? { asked, title: edit.title, club: '', track: edit.track.id, cls: edit.vehicleClass, cond: edit.conditions ?? '', later: edit.startsAt > Date.now(), from: local(edit.startsAt), until: local(edit.endsAt) } : unmade?.asked === asked ? unmade : null   // for another club, it is another form
  const [title, setTitle] = useState(was?.title ?? ''), [club, setClub] = useState(was?.club ?? (clubs.some((c) => c.id === props.club) ? props.club : ''))
  const [track, setTrack] = useState(() => [was?.track, props.track, clubs.find((c) => c.id === props.club)?.homeTrack?.id, me?.homeTrackId, tracks[0]?.id].find((t) => t && tracks.some((x) => x.id === t)) ?? '')
  const [cls, setCls] = useState<VehicleClass>(was?.cls ?? me?.vehicleClass ?? 'Rental'), [cond, setCond] = useState<Conditions | ''>(was?.cond ?? ''), [later, setLater] = useState(!!was?.later), [from, setFrom] = useState(() => was?.from ?? local(Date.now() + 864e5)), [until, setUntil] = useState(() => was?.until ?? inAWeek()), [when, setWhen] = useState<When>(was?.when ?? 'week'), its = edit ? null : spanOf(when, from.slice(0, 10), until.slice(0, 10))
  // Of one that ends as a day does, that day; which of the two is asked stays as it began, whatever is typed.
  const lastWas = edit && dayed(was!.until) ? local(edit.endsAt - 1).slice(0, 10) : '', [lastDay, setLast] = useState(lastWas)
  const [error, say] = useState<string | null>(null), [busy, wait] = useState(false), /** "Now" is one moment, however often it is pressed. */ atOnce = useRef<number | null>(null), began = useRef<NonNullable<ChallengeEdit['was']>>(edit ? { title: edit.title, trackId: edit.track.id, vehicleClass: edit.vehicleClass, conditions: edit.conditions ?? null, startsAt: edit.startsAt, endsAt: edit.endsAt } : {})
  const save = async (e: SubmitEvent) => {
    e.preventDefault()
    if (busy) return
    const startsAt = its ? its.start : later ? new Date(from).getTime() : undefined, endsAt = its ? its.end : lastDay !== lastWas ? midnightOf(lastDay, 1) : new Date(until).getTime()
    if (Number.isNaN(endsAt) || Number.isNaN(startsAt ?? 0)) return say('Give a day and a time for the start and the end.')
    wait(true)
    say(null)
    if (edit) {
      // A field shows minutes: one left alone stays as it was, to the millisecond. "Now" for one that runs already is its own start.
      const start = !later ? (edit.startsAt > Date.now() ? (atOnce.current ??= Date.now()) : edit.startsAt) : from === was!.from ? edit.startsAt : startsAt!
      await api.editChallenge(edit.id, locked ? { title, was: began.current } : { was: began.current, title, trackId: track, vehicleClass: cls, conditions: cond || null, startsAt: start, endsAt: until === was!.until && lastDay === lastWas ? edit.endsAt : endsAt }).then(() => onDone!(true), (err) => { began.current = learned(began.current, err); say(failed(err)) })
      return wait(false)
    }
    unmade = { asked, title, club, track, cls, cond, later, from, until, when }
    const draft = { title, trackId: track, vehicleClass: cls, ...(cond ? { conditions: cond } : {}), ...(club ? { clubId: club } : {}), ...(startsAt === undefined ? {} : { startsAt }), endsAt }
    await api.makeChallenge({ ...draft, key: key.of(draft) }).then((c) => { unmade = null; location.replace(to.challenge(c.id)) }, (err) => say(failed(err)))
    wait(false)
  }
  return (
    <form class="soc-group-form" onSubmit={(e) => void save(e)}>
      <label class="full">Name<input value={title} maxLength={TITLE_MAX} required autocomplete="off" onInput={(e) => setTitle(e.currentTarget.value)} /></label>
      {locked ? null : <>
      <Pick label="Track" value={track} onChange={setTrack} options={tracks.map((t) => [t.id, t.name] as const)} />
      <Pick label="Class" value={cls} onChange={setCls} options={VEHICLE_CLASSES.map((c) => [c, c] as const)} />
      <Pick<Conditions | ''> label="Conditions" value={cond} onChange={setCond} options={[['', 'Dry or wet'], ...CONDITIONS.map((c) => [c, c] as const)]} />
      {edit || !clubs.length ? null : <Pick label="Open to" value={club} onChange={setClub} options={[['', 'Everyone'], ...clubs.map((c) => [c.id, c.name] as const)]} />}
      {its ? <>
        <Pick<When> label="When" value={when} onChange={setWhen} options={[['week', 'From now, for a week'], ['month', `The rest of ${MONTH.format(monthOf(0))}`], ['next', `All of ${MONTH.format(monthOf(1))}`], ['days', 'Other days']]} />
        {when === 'days' ? <><label>First day<input type="date" value={from.slice(0, 10)} min={local(Date.now()).slice(0, 10)} required onInput={(e) => setFrom(e.currentTarget.value)} /></label><label>Last day<input type="date" value={until.slice(0, 10)} min={from.slice(0, 10)} required onInput={(e) => setUntil(e.currentTarget.value)} /></label></> : null}
        {Number.isFinite(its.end) ? <p class="full" role="status"><b>{its.start ? LONG.format(its.start) : 'From now'} to the end of {LONG.format(its.end - 1)}</b></p> : null}
        {import.meta.env.VITE_ONLINE && club ? <p class="k-meta full">It stands on the club’s page. Nobody is told of it by itself{clubs.find((c) => c.id === club)?.mine ? ': you can do that once it is made' : ''}.</p> : null}
      </> : <>
      <Pick label="Starts" value={later ? 'later' : ''} onChange={(v) => setLater(!!v)} options={[['', edit && edit.startsAt <= Date.now() ? 'It has started' : 'Now'], ['later', 'Later']]} />
      {later && dayed(was?.from ?? '') ? <label>First day<input type="date" value={from.slice(0, 10)} required onInput={(e) => setFrom(`${e.currentTarget.value}T00:00`)} /></label> : later ? <label>Start, by your clock<input type="datetime-local" value={from} required onInput={(e) => setFrom(e.currentTarget.value)} /></label> : null}
      {/* One that ends as a day does is asked for its last day: "1 February, 12:00 AM" was no last day of January. */}
      {edit && dayed(was!.until) ? <label>Last day<input type="date" value={lastDay} required onInput={(e) => setLast(e.currentTarget.value)} /></label>
        : <label>End, by your clock<input type="datetime-local" value={until} required onInput={(e) => setUntil(e.currentTarget.value)} /></label>}
      </>}
      <p class="k-meta full">Each driver's best public lap that is shared in this time counts, whenever it was driven. Once somebody else has a lap in it, its days and what counts stay as they are.</p>
      </>}
      {error ? <p class="soc-err full" role="alert">{error}</p> : null}
      <div class="bd-acts full"><button type="submit" class="k-btn primary" disabled={busy}>{edit ? 'Save' : 'Make the challenge'}</button>{edit ? <button type="button" class="k-btn" onClick={() => onDone!(false)}>Cancel</button> : <a class="k-btn" href={club ? to.club(club) : '#/challenges'}>Cancel</a>}</div>
    </form>
  )
}

export default function ChallengeView(props: { id: string; q?: string }) {
  return props.id === 'new' ? <NewChallenge q={props.q} /> : <OneChallenge id={props.id} />
}

const NONE: Record<ChallengeState, string> = { running: 'None is running', upcoming: 'None is planned', finished: 'None has ended' }
export function Challenges() {
  const [picked, pick] = useState<ChallengeState | null>(null), all = usePages(`challenges ${picked}`, (cursor) => challengesPage(picked, cursor), (c: Challenge) => c.id), list = all.busy ? null : all.data?.items, at = picked ?? all.data?.state ?? 'running'
  return (
    <div class="bd soc-group">
      <header class="k-top"><Heading title="Challenges" /><div class="bd-acts"><a class="k-btn" href={to.challenge('new')}><Icon name="plus" size={20} />New challenge</a></div></header>
      <Segmented label="Challenges" class="bd-seg" value={at} onChange={pick} options={(['running', 'upcoming', 'finished'] as const).map((s) => ({ value: s, label: STATE[s] }))} />
      {all.error ? <Failed line={all.error} retry={all.retry} /> : !list ? <div class="bd-cards" aria-busy="true" aria-label="Loading">{[0, 1, 2].map((i) => <Skeleton key={i} ratio="4 / 3" radius={18} />)}</div>
        : list.length ? <><ChallengeList list={list} state /><Rest of={all} /></> : <Empty icon="flag-checkered" title={NONE[at]} line="Pick a track, a class and an end." />}
    </div>
  )
}
