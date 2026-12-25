// The reader's days (SRV-46): those they are in or asked to, those found by laps they can see, and their own that nobody was asked about yet.
import '../boards/board.css'
import '../boards/cards.css'
import { useState } from 'preact/hooks'
import { DAYS, days } from '../community/api/days'
import type { DayCard } from '../community/types'
import { useLive } from '../community/use'
import '../days/days.css'
import { dayText, whoText } from '../days/when'
import { useArt } from '../boards/lines'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Skeleton } from '../kit/controls'
import { TrackArt } from '../kit/TrackArt'
import { to } from '../social/routes'
import { shareALap } from '../social/shareALap'
import { Failed, Heading } from '../social/ui'
import { api } from '../social/api'
import { useAsync } from '../social/ui'

function Card({ d, me }: { d: DayCard; me: string }) {
  const art = useArt()?.get(d.track.id)
  return (
    <li class={`dy-card ${d.me === 'asked' ? 'asked' : ''}`}><a href={to.day(d.id)}>
      <span class="dy-art" data-theme="dark">{art ? <TrackArt line={art} foot={0.1} /> : null}<span class="bd-faces">{d.people.map((u) => <Avatar key={u.id} user={u} size={32} />)}</span></span>
      <span class="dy-say"><b>{d.track.name}</b><span>{dayText(d.date)}</span><span class="k-meta">{whoText(d, me)}</span></span>
      {d.sample ? <Chip>Sample</Chip> : d.me === 'asked' ? <span class="k-btn small primary">Answer</span> : d.made && d.state === 'over' ? <Chip>Recap</Chip> : null}
    </a></li>
  )
}
const Shelf = (props: { title: string; line?: string; list: DayCard[]; me: string }) => {
  const [all, more] = useState(false)
  return props.list.length ? <section><h2>{props.title}</h2>{props.line ? <p class="k-meta">{props.line}</p> : null}<ul class="dy-cards">{props.list.slice(0, all ? undefined : 6).map((d) => <Card key={d.id} d={d} me={props.me} />)}</ul>{props.list.length > 6 && !all ? <button type="button" class="k-btn small" onClick={() => more(true)}>Show all {props.list.length}</button> : null}</section> : null
}
export default function DaysPage() {
  const all = useLive(() => days(), [], DAYS), who = useAsync(() => api.me(), []), me = who.data?.id ?? '', list = all.data ?? [], made = list.filter((d) => d.made && !d.sample), found = list.filter((d) => !d.made && d.drivers > 1), alone = list.filter((d) => !d.made && d.drivers < 2)
  return (
    <div class="bd dy">
      <header class="k-top"><div><Heading title="Days" /><p class="k-meta">Everybody's laps of one track on one day, on one page.</p></div></header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : !all.data ? <Skeleton h={220} radius={18} /> : <>
        <Shelf title="Yours" list={made} me={me} />
        <Shelf title="Were these together?" line="Found by laps you can see, of people you follow who follow you. Nobody was told." list={found} me={me} />
        <Shelf title="Only you so far" line="Open one, and ask who was there too." list={alone} me={me} />
        {made.length + found.length + alone.length ? null : <Empty icon="flag-checkered" title="A day begins with a lap" line="Share one, then ask who was there too." action={{ label: 'Share a lap', onClick: shareALap }} />}
        <Shelf title="How one looks" list={list.filter((d) => d.sample)} me={me} />
      </>}
    </div>
  )
}
