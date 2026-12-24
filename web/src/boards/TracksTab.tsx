// The tracks as art (WEB-217): its record lap's line, my best and the record. The Tracks page, and a tab of Explore.
import { useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import { metres } from '../app/format'
import { Empty, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import type { LapPost, TrackPage } from '../social/contracts'
import { plain } from '../social/maths'
import { to } from '../social/routes'
import { Failed, plural, useAsync } from '../social/ui'
import { pageArt } from './lines'

function Card(props: { p: TrackPage; best: LapPost | undefined; i: number }) {
  const { track, record, laps, drivers } = props.p, { best } = props
  return (
    <li class="bd-card">
      <span class="bd-art shade" data-theme="dark">
        <TrackArt line={pageArt(props.p)} foot={0.2} />
        <span class="bd-end"><b>{track.name}</b><span>{[track.country, metres(track.lengthM)].filter(Boolean).join(' · ')}</span></span>
      </span>
      <div class="bd-body bd-two">
        <span><span class="k-meta">Your best</span>{best ? <LapTime s={best.lapTimeS} size="m" /> : <span class="none">No lap yet</span>}</span>
        <span class="bd-rec"><span class="k-meta">Record{record ? `, ${record.vehicleClass}` : ''}</span>{record ? <LapTime s={record.lapTimeS} size="m" /> : <span class="none">None yet</span>}</span>
      </div>
      <a class="bd-go" href={to.track(track.id)} aria-label={`${track.name}, ${plural(laps, 'lap')} by ${plural(drivers, 'driver')}`} />
    </li>
  )
}

export function TracksTab() {
  const all = useAsync(async () => { const pages = await api.trackPages(); return Promise.all(pages.map(async (p) => ({ p, best: (await api.myLaps(p.track.id, { limit: 1 }))[0] }))) }, []), [q, setQ] = useState('')
  const shown = all.data?.filter(({ p: { track: t } }) => plain(`${t.name} ${t.country}`).includes(plain(q))).sort((a, b) => Number(!a.best) - Number(!b.best))
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  return (
    <section aria-label="Tracks">
      {!all.data || all.data.length > 6 || q ? <input type="search" aria-label="Search tracks by name" placeholder="Search tracks" value={q} onInput={(e) => setQ(e.currentTarget.value)} /> : null}
      <ul class="bd-cards bd-tracks" aria-busy={!shown}>{shown?.map(({ p, best }, i) => <Card key={p.track.id} p={p} best={best} i={i} />) ?? [0, 1, 2, 3].map((i) => <li key={i}><Skeleton ratio="5 / 4" radius={18} /></li>)}</ul>
      {shown && !shown.length ? <Empty icon="map-trifold" title={q ? `No track called “${q.trim()}”` : 'No tracks yet'} line="Share a lap there and it is added." /> : null}
    </section>
  )
}
