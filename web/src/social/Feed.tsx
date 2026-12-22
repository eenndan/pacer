// Home (WEB-98): laps from everyone or from the drivers I follow (WEB-100), newest first, and the best
// lap of every track. The first screen since WEB-102: index.html's drop screen is the band above it.

import { lapTime } from '../app/format'
import { useStore } from '../app/store'
import { api } from './api'
import type { FeedScope } from './contracts'
import { homeList } from './kept'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, useAsync } from './ui'

function Records() {
  const r = useAsync(() => api.records(), [])
  return (
    <aside class="soc-rail" aria-labelledby="soc-rec">
      <h2 id="soc-rec"><a href="#/records">Lap records</a></h2>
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

/** Nobody followed yet (or nobody who has shared): who there is to follow, the record holders first. */
function WhoToFollow() {
  const r = useAsync(() => Promise.all([api.records(), api.me()]), [])
  const people = [...new Map((r.data?.[0] ?? []).filter((p) => p.author.id !== r.data![1]?.id).map((p) => [p.author.id, p])).values()]
  return (
    <>
      <p>No laps here yet. Follow a driver and their laps show up here.</p>
      <ul class="soc-people">
        {people.map((p) => (
          <li key={p.author.id}>
            <a class="soc-who" href={to.user(p.author.handle)}><Avatar user={p.author} /><span><b>{p.author.name}</b> <span class="note">record at {p.track.name}</span></span></a>
          </li>
        ))}
      </ul>
      <p><a class="soc-btn" href="#/">See everyone's laps</a></p>
    </>
  )
}

/** With a recording open there is no drop screen above the laps: the way back to it instead. */
function Open() {
  const s = useStore((x) => x.session)
  return s && !document.getElementById('drop') ? (
    <p class="soc-panel soc-open"><span><b>{s.track.name ?? s.name}</b> is open: {s.laps.filter((l) => l.valid).length} laps.</span> <a class="soc-btn" href="#/analyse">Back to it</a>
      <span class="note">Or drop another recording anywhere.</span></p>
  ) : null
}

export function Feed(props: { scope: FeedScope }) {
  const { scope } = props
  return (
    <div class="soc-home">
      <header class="soc-head">
        <Open />
        <Heading title="">Laps</Heading>
        <p class="note">Sample laps by invented drivers on invented tracks, plus the ones you share. All of it stays in this browser.</p>
        <nav class="soc-filter" aria-label="Whose laps">
          <a href="#/" aria-current={scope === 'everyone' ? 'page' : undefined}>Everyone</a>
          <a href="#/following" aria-current={scope === 'following' ? 'page' : undefined}>Following</a>
        </nav>
      </header>
      <Records />
      <section class="soc-feed" aria-label="Laps">
        <LapList kept={homeList(scope)} load={(c) => api.feed(c, scope)} empty={scope === 'following' ? <WhoToFollow /> : <p>No laps yet.</p>} />
      </section>
    </div>
  )
}
