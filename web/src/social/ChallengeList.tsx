// Challenges, and clubs, in a list (WEB-126): on their own pages, a club's and Explore. And how long there is left, by the reader's own clock.

import { useEffect, useState } from 'preact/hooks'
import './groups.css'
import { lapTime } from '../app/format'
import type { Challenge, ChallengeState, Club } from './contracts'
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
  return m < 1 ? 'under a minute' : h < 1 ? `${m} min` : d < 1 ? `${h} h ${m % 60} min` : `${d} d ${h % 24} h`
}
export const when = (c: Challenge, now: number): string => { const s = stateAt(c, now); return s === 'upcoming' ? `starts in ${span(c.startsAt - now)}` : s === 'running' ? `${span(c.endsAt - now)} left` : `ended ${day(c.endsAt)}` }

/** Those with a lap in them before those without, each in the order they came in (WEB-145): there is something to see. */
export const seen = (list: Challenge[]): Challenge[] => [...list].sort((a, b) => Number(!a.drivers) - Number(!b.drivers))

export function StateTag(props: { state: ChallengeState }) {
  return <span class={props.state === 'running' ? 'soc-tag own' : 'soc-tag'}>{STATE[props.state]}</span>
}

/** "⋯" on a club or a challenge that somebody else made (WEB-173): hide it, or report it. */
export function GroupMore(props: { of: Thing; onHidden: () => void }) {
  const [error, say] = useState(false), what = `Hide or report: ${props.of.name}`
  const open = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    import('./Moderate').then((m) => { if (from.isConnected) m.openGroup(from, props.of, props.onHidden) }, (err) => { console.error(err); say(true) })
  }
  return <><button type="button" class="soc-act soc-more-act" aria-haspopup="dialog" aria-label={what} title="Hide or report" onClick={open}>⋯</button>{error ? <span class="soc-err" role="alert">That didn't load. Try again.</span> : null}</>
}

/** `state`: they are under a heading that says it already (WEB-173). */
export function ChallengeList(props: { list: Challenge[]; club?: boolean; state?: boolean }) {
  const now = useNow(props.list.flatMap((c) => [c.startsAt, c.endsAt]))
  return (
    <ul class="soc-chals">
      {props.list.map((c) => (
        <li key={c.id}>
          <a class="name" href={to.challenge(c.id)}>{c.title}</a> {props.state && stateAt(c, now) === c.state ? null : <StateTag state={stateAt(c, now)} />}
          <span class="note what">{[c.track.name, c.vehicleClass, c.conditions, props.club ? null : c.club ? `for ${c.club.name}` : 'for everyone'].filter(Boolean).join(' · ')}</span>
          <span class="note tnum time">{when(c, now)}</span>
          {stateAt(c, now) === 'upcoming' ? null : <span class="note lead">{c.leader ? <>{plural(c.drivers, 'driver')} · {c.leader.author.name} <a class="tnum" href={to.lap(c.leader.id)}>{lapTime(c.leader.lapTimeS)}</a>{c.me ? ` · you are ${nth(c.me.rank)}` : ''}</> : stateAt(c, now) === 'finished' ? 'Nobody had a lap in it' : 'No lap in it yet'}</span>}
        </li>
      ))}
    </ul>
  )
}

export function ClubList(props: { list: Club[] }) {
  return (
    <ul class="soc-clubs">
      {props.list.map((c) => (
        <li key={c.id}><a class="name" href={to.club(c.id)}>{c.name}</a>{c.member ? <span class="soc-tag own">Yours</span> : null}
          <span class="note">{[c.homeTrack?.name, plural(c.members, 'driver')].filter(Boolean).join(' · ')}</span></li>
      ))}
    </ul>
  )
}
