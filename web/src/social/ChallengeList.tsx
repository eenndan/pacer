// Challenges, and clubs, in a list (WEB-126): on their own pages, a club's and Explore. And how long there is left, by the reader's own clock.

import { useEffect, useState } from 'preact/hooks'
import '../boards/board.css'
import '../boards/cards.css'
import './groups.css'
import { useArt } from '../boards/lines'
import { TrackPic } from '../boards/TrackPic'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { api } from './api'
import type { Challenge, ChallengeState, Club, User } from './contracts'
import type { Thing } from './Moderate'
import { to } from './routes'
import { day, nth, plural } from './ui'

/** Now, again at the next of `edges` and every few seconds: a list or a page says "finished" when it is. */
export function useNow(edges: readonly number[]): number {
  const [now, set] = useState(() => Date.now())
  useEffect(() => {
    const next = Math.min(...edges.filter((e) => e > Date.now()).map((e) => e - Date.now() + 5), 10_000), t = setTimeout(() => set(Date.now()), next)
    return () => clearTimeout(t)
  }, [now, edges.join()])
  return now
}
export const stateAt = (c: Pick<Challenge, 'startsAt' | 'endsAt'>, now: number): ChallengeState => (now < c.startsAt ? 'upcoming' : now < c.endsAt ? 'running' : 'finished')
export const STATE: Record<ChallengeState, string> = { upcoming: 'Upcoming', running: 'Running', finished: 'Finished' }

/** 2 d 4 h, 4 h 12 min, 12 min. */
export function span(ms: number): string {
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60), d = Math.floor(h / 24)
  return m < 1 ? 'under a minute' : h < 1 ? `${m} min` : d < 1 ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${d} d${h % 24 ? ` ${h % 24} h` : ''}`
}
export const when = (c: Challenge, now: number): string => { const s = stateAt(c, now); return s === 'upcoming' ? `starts in ${span(c.startsAt - now)}` : s === 'running' ? `${span(c.endsAt - now)} left` : `ended ${day(c.endsAt)}` }

/** Those with a lap in them before those without, each in the order they came in (WEB-145): there is something to see. */
const rank = (c: Challenge): number => (c.sample ? 2 : 0) + (c.drivers ? 0 : 1)
export const seen = (list: Challenge[]): Challenge[] => [...list].sort((a, b) => rank(a) - rank(b))

/** "⋯" on a club or a challenge that somebody else made (WEB-173): hide it, or report it. */
export function GroupMore(props: { of: Thing; onHidden: () => void }) {
  const [error, say] = useState(false), what = `Hide or report: ${props.of.name}`
  const open = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    import('./Moderate').then((m) => { if (from.isConnected) m.openGroup(from, props.of, props.onHidden) }, (err) => { console.error(err); say(true) })
  }
  return <><button type="button" class="k-icon-btn" aria-haspopup="dialog" aria-label={what} title="Hide or report" onClick={open}><Icon name="dots-three" /></button>{error ? <span class="soc-err" role="alert">That didn't load. Try again.</span> : null}</>
}

/** `state`: they are under a heading that says it already (WEB-173). */
export function ChallengeList(props: { list: Challenge[]; club?: boolean; state?: boolean }) {
  const now = useNow(props.list.flatMap((c) => [c.startsAt, c.endsAt])), art = useArt(props.list.map((c) => c.track.id))
  return (
    <ul class="bd-cards">
      {props.list.map((c) => {
        const s = stateAt(c, now), line = art?.get(c.track.id), over = s === 'finished'
        return (
          <li key={c.id} class="bd-card">
            <span class="bd-art" data-theme="dark">
              <TrackPic track={c.track} line={line ?? null} foot={0.1} />
              <span class="bd-on top"><span class={s === 'running' ? 'bd-pill running' : 'bd-pill'}>{s === 'running' ? `${span(c.endsAt - now)} left` : s === 'upcoming' ? `Starts in ${span(c.startsAt - now)}` : 'Finished'}</span>{c.me ? <span class="bd-pill mine">You {over ? 'finished' : 'are'} {nth(c.me.rank)}</span> : null}</span>
            </span>
            <div class="bd-body">
              <a class="bd-go bd-title" href={to.challenge(c.id)}>{c.title}</a>
              <span class="k-meta">{[c.track.name, c.vehicleClass, c.conditions, props.club ? null : c.club?.name, c.sample && 'Sample'].filter(Boolean).join(' · ')}</span>
              {s === 'running' ? <span class="bd-progress" aria-hidden="true"><i style={{ width: `${(100 * (now - c.startsAt)) / (c.endsAt - c.startsAt)}%` }} /></span> : null}
              {s === 'upcoming' ? null : c.leader ? (
                <span class="bd-line"><span class="bd-lead"><Avatar user={c.leader.author} size={28} ring={over ? 'record' : undefined} /><span>{over ? (c.level ? 'Shared by ' : 'Won by ') : ''}{c.leader.author.name}{over && c.level ? ` and ${c.level} more` : ''}</span></span><span class="bd-line"><LapTime s={c.leader.lapTimeS} /><span class="k-meta">{plural(c.drivers, 'driver')}</span></span></span>
              ) : <span class="k-meta">{over ? 'Nobody had a lap in it' : 'No lap yet'}</span>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** A few of those in it, then how many there are. */
export function Faces(props: { of: readonly User[]; n: number; what?: string }) {
  return <span class="bd-faces">{props.of.slice(0, 5).map((u) => <Avatar key={u.id} user={u} size={28} />)}<span class="k-meta">{plural(props.n, props.what ?? 'driver')}</span></span>
}
/** A list names no members: each club's page does, and its faces come after the cards. */
function Members(props: { club: Club }) {
  const [people, set] = useState<User[]>([])
  useEffect(() => { let on = true; api.club(props.club.id).then((c) => on && set(c.people), () => {}); return () => { on = false } }, [props.club.id, props.club.members])
  return <Faces of={people} n={props.club.members} />
}
export function ClubList(props: { list: Club[] }) {
  const art = useArt(props.list.map((c) => c.homeTrack?.id))
  return (
    <ul class="bd-cards">
      {props.list.map((c) => {
        const line = c.homeTrack && art?.get(c.homeTrack.id)
        return (
          <li key={c.id} class="bd-card">
            <span class="bd-art" data-theme="dark">{c.homeTrack ? <TrackPic track={c.homeTrack} line={line || null} /> : <Icon name="users" size={48} class="bd-none" />}{c.member ? <span class="bd-on top"><span class="bd-pill mine">Yours</span></span> : null}</span>
            <div class="bd-body">
              <a class="bd-go bd-title" href={to.club(c.id)}>{c.name}</a>
              <span class="k-meta">{[c.homeTrack?.name, c.sample && 'Sample'].filter(Boolean).join(' · ')}</span>
              <Members club={c} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
