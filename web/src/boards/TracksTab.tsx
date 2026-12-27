// The tracks as art (WEB-217): its record lap's line, my best and the record. The Tracks page, and a tab of Explore.
import { useEffect, useRef, useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import './tracks.css'
import { lapTime, metres } from '../app/format'
import { Empty, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { Icon } from '../kit/Icon'
import type { TrackPage } from '../social/contracts'
import { sought } from '../social/maths'
import { cameBackDown } from '../social/openLap'
import { Rest, usePages } from '../social/pages'
import { to } from '../social/routes'
import { Failed, plural } from '../social/ui'
import { pageArt } from './lines'
import { tracksPage } from './pages'
import type { TrackRow } from './rows'
import { TrackPic } from './TrackPic'

const phone = matchMedia('(max-width: 767px)')
function Card(props: { p: TrackPage; best: TrackRow['best'] }) {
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

/** What was looked for, for Back. */
let was = ''
export function TracksTab() {
  const [q, setQ] = useState(() => (cameBackDown() ? was : '')), [asked, ask] = useState(q), big = useRef(false)
  // Not for each letter of a word.
  useEffect(() => { was = q; if (q === asked) return; const t = setTimeout(() => ask(q), 120); return () => clearTimeout(t) }, [q])
  const all = usePages(`tracks ${sought(asked)}`, (at) => tracksPage(asked, at), (x: TrackRow) => x.p.track.id), shown = all.data?.items
  if (shown && (shown.length > 6 || all.data!.next || q)) big.current = true
  if (all.error) return <Failed line={all.error} retry={all.retry} />
  return (
    <section aria-label="Tracks">
      {!shown || big.current ? <label class="trk-find"><Icon name="magnifying-glass" size={20} /><input type="search" aria-label="Search tracks by name" placeholder="Search tracks" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></label> : null}
      <ul class="trks" aria-busy={all.busy}>{shown?.map(({ p, best }) => <Card key={p.track.id} p={p} best={best} />) ?? [0, 1, 2, 3, 4, 5].map((i) => <li key={i} class="trk"><Skeleton h="100%" radius="inherit" /></li>)}</ul>
      <Rest of={all} />
      {shown && !shown.length ? <Empty icon="map-trifold" title={asked ? `No track called “${asked.trim()}”` : 'No tracks yet'} line="Post a lap there and it is added." /> : null}
    </section>
  )
}
