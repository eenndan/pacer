// A track (WEB-98): its outline and facts, the leaderboard by class, the laps shared there. And the list
// of them all (WEB-100).

import { useState } from 'preact/hooks'
import { gap, lapTime, metres } from '../app/format'
import { api } from './api'
import type { Track, VehicleClass } from './contracts'
import { refreshFeed } from './kept'
import { plain } from './maths'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, TrackOutline, day, failed, plural, useAsync } from './ui'

function Leaderboard(props: { id: string; classes: VehicleClass[] }) {
  const [cls, setCls] = useState<VehicleClass | null>(null)
  const rows = useAsync(() => api.leaderboard(props.id, cls ? { vehicleClass: cls } : {}), [props.id, cls])
  return (
    <section class="soc-panel" aria-labelledby="soc-board">
      <h2 id="soc-board">Leaderboard</h2>
      {props.classes.length > 1 ? (
        <div class="soc-filter" role="group" aria-label="Class">
          {[null, ...props.classes].map((c) => <button key={c ?? ''} type="button" aria-pressed={c === cls} onClick={() => setCls(c)}>{c ?? 'All'}</button>)}
        </div>
      ) : null}
      {rows.error ? <Failed line={rows.error} retry={rows.retry} /> : (
        <div class="soc-scroll" aria-busy={!rows.data}>
          <table class="soc-table soc-board">
            <thead><tr><th scope="col">#</th><th scope="col">Driver</th><th scope="col">Time</th><th scope="col">Gap</th><th scope="col" class="wide">Class</th><th scope="col" class="wide">Date</th></tr></thead>
            <tbody>
              {rows.data?.map(({ rank, gapS, post }) => (
                <tr key={post.id}>
                  <td class="tnum">{rank}</td>
                  <th scope="row"><a class="soc-who" href={to.user(post.author.handle)}><Avatar user={post.author} /><span>{post.author.name}</span></a></th>
                  <td><a class="tnum" href={to.lap(post.id)}>{lapTime(post.lapTimeS)}</a></td>
                  <td class={rank === 1 ? 'faster' : 'slower'}>{rank === 1 ? 'best' : gap(gapS)}</td>
                  <td class="wide">{post.vehicleClass}</td>
                  <td class="wide">{day(post.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/** Another name for a track one added by sharing (WEB-109): a first share need not stop to ask for the right one. */
function Rename(props: { track: Track; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [error, say] = useState<string | null>(null)
  const save = (e: SubmitEvent) => {
    e.preventDefault()
    api.renameTrack(props.track.id, String(new FormData(e.currentTarget as HTMLFormElement).get('name'))).then(() => { refreshFeed(); props.onDone() }, (err) => say(failed(err)))
  }
  if (!open) return <button type="button" class="link soc-rename" onClick={() => setOpen(true)}>Rename the track</button>
  return (
    <form class="soc-say" onSubmit={save}>
      <input name="name" aria-label="Track name" maxLength={60} defaultValue={props.track.name} autocomplete="off" ref={(e) => e?.focus()} />
      <button type="submit">Save</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </form>
  )
}

export function TrackView(props: { id: string }) {
  const t = useAsync(() => api.track(props.id), [props.id])
  if (t.error) return <Failed line={t.error} retry={t.code === 'not-found' ? undefined : t.retry} />
  if (!t.data) return <div aria-busy="true" aria-label="Loading the track"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { track, record, laps, drivers, classes, mine } = t.data
  const facts: [string, string][] = [['Length', metres(track.lengthM)], ['Laps', String(laps)], ['Drivers', String(drivers)]]
  return (
    <div class="soc-track-page">
      <header class="soc-panel soc-track-head">
        <TrackOutline track={track} class="soc-map" />
        <div>
          <Heading title={track.name} />
          {track.country ? <p class="note">{track.country}</p> : null}
          {mine ? <Rename track={track} onDone={t.retry} /> : null}
          <dl class="soc-stats">
            {record ? <div><dt>Record</dt><dd class="tnum accent"><a href={to.lap(record.id)}>{lapTime(record.lapTimeS)}</a></dd></div> : null}
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="tnum">{v}</dd></div>)}
          </dl>
        </div>
      </header>
      <Leaderboard id={props.id} classes={classes} />
      <section aria-labelledby="soc-recent">
        <h2 id="soc-recent">Recent laps</h2>
        <LapList grid by load={(c) => api.trackLaps(props.id, c)} empty={<p>No laps here yet. Open a recording under <a href="#/analyse">Analyse</a>, then Share lap….</p>} />
      </section>
    </div>
  )
}

export function Tracks() {
  const all = useAsync(() => api.trackPages(), [])
  const [q, setQ] = useState('')
  const shown = all.data?.filter((t) => plain(`${t.track.name} ${t.track.country}`).includes(plain(q)))
  return (
    <div class="soc-tracks">
      <header class="soc-head">
        <Heading title="Tracks" />
        <input type="search" aria-label="Search tracks by name" placeholder="Search by name" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      </header>
      {all.error ? <Failed line={all.error} retry={all.retry} /> : null}
      <div class="soc-grid" aria-busy={!all.data && !all.error}>
        {shown?.map(({ track, record, laps, drivers }) => (
          <a key={track.id} class="soc-tile" href={to.track(track.id)}>
            <TrackOutline track={track} class="soc-map" />
            <b class="soc-tile-name">{track.name}</b>
            <span class="note">{[track.country, metres(track.lengthM)].filter(Boolean).join(' · ')}</span>
            <span class="soc-tile-rec">{record ? <><b class="tnum accent">{lapTime(record.lapTimeS)}</b> <span class="note">{record.author.name}</span></> : <span class="note">No record yet</span>}</span>
            <span class="note">{plural(laps, 'lap')} · {plural(drivers, 'driver')}</span>
          </a>
        )) ?? (all.error ? null : [0, 1, 2, 3].map((i) => <div key={i} class="soc-skel tile" />))}
      </div>
      {shown && !shown.length ? <p class="note soc-empty" role="status">No track is called “{q.trim()}”. Share a lap there and it is added.</p> : null}
    </div>
  )
}
