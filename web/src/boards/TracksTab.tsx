// The tracks as art (WEB-217): its record lap's line, my best and the record. The Tracks page, and a tab of Explore.
import { useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import './tracks.css'
import { lapTime, metres } from '../app/format'
import { Empty, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { Icon } from '../kit/Icon'
import { api } from '../social/api'
import type { LapPost, TrackPage } from '../social/contracts'
import { plain } from '../social/maths'
import { to } from '../social/routes'
import { Failed, plural, useAsync } from '../social/ui'
import { pageArt } from './lines'
import { TrackPic } from './TrackPic'

const phone = matchMedia('(max-width: 767px)')
function Card(props: { p: TrackPage; best: LapPost | undefined }) {
  const { track, record, laps, drivers } = props.p, { best } = props
  return (
    <li class="trk" data-theme="dark">
      <TrackPic track={track} lap={record} line={pageArt(props.p)} ratio={phone.matches ? '4:5' : '16:9'} foot={0.3} />
      <span class="trk-foot">
        <span class="trk-name"><b>{track.name}</b><span>{[track.country, metres(track.lengthM)].filter(Boolean).join(' · ')}</span></span>
        {record ? <span class="trk-rec"><Icon name="crown" fill size={16} /><LapTime s={record.lapTimeS} size="m" /></span> : null}
      </span>
      {best ? <span class="trk-best">You <LapTime s={best.lapTimeS} /></span> : null}
      <a class="bd-go" href={to.track(track.id)} aria-label={`${track.name}, ${plural(laps, 'lap')} by ${plural(drivers, 'driver')}${record ? `, record ${lapTime(record.lapTimeS)}, ${record.vehicleClass}` : ''}${best ? `, your best ${lapTime(best.lapTimeS)}` : ''}`} />
    </li>
  )
}

export function TracksTab() {
  const all = useAsync(async () => { const pages = await api.trackPages(); return Promise.all(pages.map(async (p) => ({ p, best: (await api.myLaps(p.track.id, { limit: 1 }))[0] }))) }, []), [q, setQ] = useState('')
  const shown = all.data?.filter(({ p: { track: t } }) => plain(`${t.name} ${t.country}`).includes(plain(q))).sort((a, b) => Number(!a.best) - Number(!b.best))
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  return (
    <section aria-label="Tracks">
      {!all.data || all.data.length > 6 || q ? <label class="trk-find"><Icon name="magnifying-glass" size={20} /><input type="search" aria-label="Search tracks by name" placeholder="Search tracks" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label> : null}
      <ul class="trks" aria-busy={!shown}>{shown?.map(({ p, best }) => <Card key={p.track.id} p={p} best={best} />) ?? [0, 1, 2, 3, 4, 5].map((i) => <li key={i} class="trk"><Skeleton h="100%" radius="inherit" /></li>)}</ul>
      {shown && !shown.length ? <Empty icon="map-trifold" title={q ? `No track called “${q.trim()}”` : 'No tracks yet'} line="Share a lap there and it is added." /> : null}
    </section>
  )
}
