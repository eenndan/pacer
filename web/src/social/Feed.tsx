// Home (WEB-98): laps from everyone, newest first, and the best lap of every track.

import { lapTime } from '../app/format'
import { api } from './api'
import { homeList } from './kept'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, useAsync } from './ui'

function Records() {
  const r = useAsync(() => api.records(), [])
  return (
    <aside class="soc-rail" aria-labelledby="soc-rec">
      <h2 id="soc-rec">Lap records</h2>
      {r.error ? <Failed line={r.error} retry={r.retry} /> : null}
      <ul>
        {r.data?.map((p) => (
          <li key={p.track.id}>
            <a class="soc-rec-track" href={to.track(p.track.id)}>{p.track.name}</a>
            <a class="soc-rec-time tnum" href={to.lap(p.id)}>{lapTime(p.lapTimeS)}</a>
            <a class="soc-rec-who note" href={to.user(p.author.handle)}><Avatar user={p.author} />{p.author.name} · {p.vehicleClass}</a>
          </li>
        )) ?? (r.error ? null : [0, 1, 2, 3].map((i) => <li key={i} class="soc-skel rec" aria-hidden="true" />))}
      </ul>
    </aside>
  )
}

export function Feed() {
  return (
    <div class="soc-home">
      <header class="soc-head">
        <Heading title="Home">Laps</Heading>
        <p class="note">Sample laps by invented drivers on invented tracks, plus the ones you share. All of it stays in this browser.</p>
      </header>
      <Records />
      <section class="soc-feed" aria-label="Laps">
        <LapList kept={homeList()} load={(c) => api.feed(c)} empty="No laps yet." />
      </section>
    </div>
  )
}
