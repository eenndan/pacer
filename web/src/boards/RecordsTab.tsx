// The records of a class (WEB-217): one a track, whose, for how long, and everyone who held it before. The Records page, and a tab of Explore.
import { useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import './records.css'
import { gap, lapTime } from '../app/format'
import { compareHref } from '../compare/href'
import { isLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime, RankChip } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { type ArtLine, TrackArt } from '../kit/TrackArt'
import { lapsOf } from '../community/reader'
import { api } from '../social/api'
import { VEHICLE_CLASSES, type ClassRecord, type LapPost, type TrackRecords, type User, type VehicleClass } from '../social/contracts'
import { to } from '../social/routes'
import { Pic } from '../social/Tile'
import { Failed, plural, useAsync, whose } from '../social/ui'
import { useArt } from './lines'
import { held } from './words'

/** Newest first: who held it, by how much they took it, for how long. */
export function RecordHistory(props: { r: ClassRecord; me?: string }) {
  return (
    <ol class="bd-hist">
      {props.r.history.map(({ lap: l, byS, until, levelS }) => (
        <li key={l.id}>
          <a class="tnum" href={to.lap(l.id)}><b>{lapTime(l.lapTimeS)}</b></a>
          <a class="who" href={to.user(l.author.handle)}>{whose({ author: l.author, mine: l.author.id === props.me })}</a>
          <span class="k-meta tnum">{byS === null ? 'First' : `${gap(-byS)}${isLevel(byS, levelS) ? ', level' : ''}`}</span>
          <span class="k-meta">{until === null ? `${held(l.createdAt)} so far` : held(l.createdAt, until)}</span>
        </li>
      ))}
    </ol>
  )
}

/** One record as its lap's picture: the time and whose it is on it, the way to it the whole card. */
function Card(props: { of: TrackRecords; r: ClassRecord; me: User | null; mine?: string; post?: LapPost; line: ArtLine | null; lead: boolean }) {
  const { of: { track }, r, me, post, lead } = props, { lap } = r, own = lap.author.id === me?.id, n = r.history.length
  const past = () => void openSheet({ title: `${track.name}, ${r.vehicleClass}` }, () => <RecordHistory r={r} me={me?.id} />)
  return (
    <li class={`rcd ${lead ? 'lead' : ''}`} data-theme="dark">
      {post ? <Pic post={post} ratio="4:5" run={lead} /> : props.line ? <TrackArt line={props.line} foot={0.3} /> : null}
      <a class="bd-go" href={to.lap(lap.id)} aria-label={`${track.name}: ${lapTime(lap.lapTimeS)} by ${own ? 'you' : lap.author.name}, held ${held(lap.createdAt)}`} />
      {lead ? <span class="rcd-new"><RankChip rank="record">Newest</RankChip></span> : null}
      <span class="rcd-acts">
        {n > 1 ? <button type="button" class="k-icon-btn on-media" aria-haspopup="dialog" aria-label={`Who held it before: ${plural(n - 1, 'driver')}`} title="Who held it before" onClick={past}><Icon name="clock" size={20} /></button> : null}
        {own ? null : <a class="k-icon-btn on-media" href={compareHref(props.mine ?? lap.id, props.mine ? lap.id : null)} aria-label={`Compare with the record at ${track.name}`} title="Compare"><Icon name="square-split-horizontal" size={20} /></a>}
      </span>
      <span class="rcd-foot">
        <LapTime s={lap.lapTimeS} size={lead ? 'l' : 'm'} />
        <b>{track.name}</b>
        <a class="rcd-who" href={to.user(lap.author.handle)}><Avatar user={lap.author} size={lead ? 28 : 22} /><span>{own ? 'You' : lap.author.name}</span></a>
        <span class="rcd-held">Held {held(lap.createdAt)}{r.marginS === null ? '' : isLevel(r.marginS, r.levelS) ? ` · level with ${r.second!.id === me?.id ? 'you' : r.second!.name}` : ` · by ${r.marginS.toFixed(3)} s`}</span>
      </span>
    </li>
  )
}

export function RecordsTab() {
  const art = useArt(), d = useAsync(async () => {
    const [book, me] = await Promise.all([api.recordBook(), api.me()]), mine = new Map<string, string>()
    if (me) for (const t of book) for (const p of (await api.myLaps(t.track.id, { ranked: true })).reverse()) mine.set(`${t.track.id} ${p.vehicleClass}`, p.id)
    return { book, me, mine, posts: await lapsOf(book.flatMap((t) => t.classes.map((r) => r.lap.id))) }
  }, [])
  const [picked, pick] = useState<VehicleClass | null>(null)
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  if (!d.data) return <div aria-busy="true" aria-label="Loading the records"><Skeleton h={44} radius={12} class="bd-seg" /><ul class="rcds">{[0, 1, 2, 3, 4].map((i) => <li key={i} class={`rcd ${i ? '' : 'lead'}`}><Skeleton h="100%" radius="inherit" /></li>)}</ul></div>
  const { book, me, mine, posts } = d.data, classes = VEHICLE_CLASSES.filter((c) => book.some((t) => t.classes.some((r) => r.vehicleClass === c)))
  const cls = picked ?? (me?.vehicleClass && classes.includes(me.vehicleClass) ? me.vehicleClass : classes.includes('Senior') ? 'Senior' : classes[0])
  const rows = book.flatMap((of) => of.classes.filter((r) => r.vehicleClass === cls).map((r) => ({ of, r }))).sort((a, b) => b.r.lap.createdAt - a.r.lap.createdAt)
  if (!cls) return <Empty icon="trophy" title="No records yet" line="The first public lap at a track is one." />
  return (
    <section aria-label="Records">
      {classes.length > 1 ? <Segmented label="Class" class="bd-seg" value={cls} onChange={pick} options={classes.map((c) => ({ value: c, label: c }))} /> : null}
      <ul class="rcds" key={cls}>{rows.map(({ of, r }, i) => <Card key={`${of.track.id} ${cls}`} of={of} r={r} me={me} mine={mine.get(`${of.track.id} ${cls}`)} post={posts.get(r.lap.id)} line={art?.get(of.track.id) ?? null} lead={!i} />)}</ul>
    </section>
  )
}
