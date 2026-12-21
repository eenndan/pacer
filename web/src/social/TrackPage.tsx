// A track (WEB-98): its outline and facts, the leaderboard by class, the laps shared there.

import { useState } from 'preact/hooks'
import { gap, lapTime } from '../app/format'
import { api } from './api'
import type { VehicleClass } from './contracts'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, TrackOutline, day, useAsync } from './ui'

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

export function TrackView(props: { id: string }) {
  const t = useAsync(() => api.track(props.id), [props.id])
  if (t.error) return <Failed line={t.error} retry={t.code === 'not-found' ? undefined : t.retry} />
  if (!t.data) return <div aria-busy="true" aria-label="Loading the track"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { track, record, laps, drivers, classes } = t.data
  const facts: [string, string][] = [['Length', `${track.lengthM} m`], ['Laps', String(laps)], ['Drivers', String(drivers)]]
  return (
    <div class="soc-track-page">
      <header class="soc-panel soc-track-head">
        <TrackOutline track={track} class="soc-map" />
        <div>
          <Heading title={track.name} />
          {track.country ? <p class="note">{track.country}</p> : null}
          <dl class="soc-stats">
            {record ? <div><dt>Record</dt><dd class="tnum accent"><a href={to.lap(record.id)}>{lapTime(record.lapTimeS)}</a></dd></div> : null}
            {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="tnum">{v}</dd></div>)}
          </dl>
        </div>
      </header>
      <Leaderboard id={props.id} classes={classes} />
      <section aria-labelledby="soc-recent">
        <h2 id="soc-recent">Recent laps</h2>
        <LapList grid by load={(c) => api.trackLaps(props.id, c)} empty="No laps here yet." />
      </section>
    </div>
  )
}
