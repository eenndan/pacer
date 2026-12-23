// The lap records (WEB-102): every track, the best lap of each class there, by how much it is ahead of the
// next driver, and everyone who has held it.

import { gap, lapTime } from '../app/format'
import { api } from './api'
import type { ClassRecord, User } from './contracts'
import { to } from './routes'
import { Avatar, Failed, Heading, day, useAsync, whose } from './ui'

function Row(props: { r: ClassRecord; me?: string }) {
  const { vehicleClass, lap, marginS, second, history } = props.r, who = (u: User) => whose({ author: u, mine: u.id === props.me })
  return (
    <details class="soc-record">
      <summary aria-label={`${vehicleClass}, ${lapTime(lap.lapTimeS)} by ${who(lap.author)}; who has held it`}>
        <span class="soc-tag">{vehicleClass}</span>
        <a class="soc-rec-time tnum" href={to.lap(lap.id)}>{lapTime(lap.lapTimeS)}</a>
        <a class="soc-who" href={to.user(lap.author.handle)}><Avatar user={lap.author} /><span><b>{who(lap.author)}</b></span></a>
        <span class="note">{day(lap.createdAt)}</span>
        <span class="note tnum">{marginS === null ? 'No other driver yet' : marginS === 0 ? `Level with ${who(second!)}` : `${marginS.toFixed(3)} s ahead of ${who(second!)}`}</span>
        <span class="note soc-held">{history.length === 1 ? 'Never broken' : history.length === 2 ? 'Broken once' : `Broken ${history.length - 1} times`}</span>
      </summary>
      <ol>
        {history.map(({ lap: l, byS, until }) => (
          <li key={l.id}>
            <a class="tnum" href={to.lap(l.id)}>{lapTime(l.lapTimeS)}</a>
            <a href={to.user(l.author.handle)}>{who(l.author)}</a>
            <span class="note tnum">{byS === null ? 'first lap' : gap(-byS)}</span>
            <span class="note">{day(l.createdAt)} – {until === null ? 'now' : day(until)}</span>
          </li>
        ))}
      </ol>
    </details>
  )
}

export default function Records() {
  const all = useAsync(async () => { const [book, me] = await Promise.all([api.recordBook(), api.me()]); return { book, me } }, [])
  return (
    <div class="soc-records">
      <header class="soc-head">
        <Heading title="Records">Lap records</Heading>
        <p class="note">The quickest shared lap of each class at each track. Open one to see who held it before.</p>
      </header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : null}
      {all.data?.book.map(({ track, classes }) => (
        <section key={track.id} class="soc-panel" aria-labelledby={`rec-${track.id}`}>
          <h2 id={`rec-${track.id}`}><a href={to.track(track.id)}>{track.name}</a></h2>
          {classes.map((r) => <Row key={r.vehicleClass} r={r} me={all.data?.me?.id} />)}
        </section>
      )) ?? (all.error ? null : [0, 1, 2, 3].map((i) => <div key={i} class="soc-skel tile" aria-hidden="true" />))}
    </div>
  )
}
