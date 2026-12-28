// The records of a class (WEB-217): one a track, whose, for how long, and everyone who held it before. The Records page, and a tab of Explore.
import { useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import './records.css'
import { lapTime } from '../app/format'
import { compareHref } from '../compare/href'
import { isLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime, RankChip } from '../kit/marks'
import { openSheet } from '../kit/Sheet'
import { api } from '../social/api'
import type { ClassRecord, User, VehicleClass } from '../social/contracts'
import { cameBackDown } from '../social/openLap'
import { Rest, usePages } from '../social/pages'
import { to } from '../social/routes'
import { Pic } from '../social/Tile'
import { Failed, plural, whose } from '../social/ui'
import { recordsPage } from './pages'
import type { RecordRow, RecordsPage } from './rows'
import { held } from './words'
import { secs, thanSaid } from '../social/quicker'

/** Newest first: who held it, by how much they took it, for how long. */
export function RecordHistory(props: { r: ClassRecord; me?: string }) {
  return (
    <ol class="bd-hist">
      {props.r.history.map(({ lap: l, byS, until, levelS }) => (
        <li key={l.id}>
          <a class="tnum" href={to.lap(l.id)}><b>{lapTime(l.lapTimeS)}</b></a>
          <a class="who" href={to.user(l.author.handle)}>{whose({ author: l.author, mine: l.author.id === props.me })}</a>
          <span class="k-meta tnum">{byS === null ? 'First' : thanSaid(-byS, levelS)}</span>
          <span class="k-meta">{until === null ? `${held(l.createdAt)} so far` : held(l.createdAt, until)}</span>
        </li>
      ))}
    </ol>
  )
}

/** One record as its lap's picture: the time and whose it is on it, the way to it the whole card. */
function Card(props: { of: RecordRow; me: User | null; lead: boolean }) {
  const { of: { track, r, post, mine }, me, lead } = props, { lap } = r, own = lap.author.id === me?.id, n = r.history.length
  const past = () => void openSheet({ title: `${track.name}, ${r.vehicleClass}` }, () => <RecordHistory r={r} me={me?.id} />)
  return (
    <li class={`rcd ${lead ? 'lead' : ''}`} data-theme="dark">
      {post ? <Pic post={post} ratio="4:5" run={lead} /> : null}
      <a class="bd-go" href={to.lap(lap.id)} aria-label={`${track.name}: ${lapTime(lap.lapTimeS)} by ${own ? 'you' : lap.author.name}, held ${held(lap.createdAt)}`} />
      {lead ? <span class="rcd-new"><RankChip rank="record">Newest</RankChip></span> : null}
      <span class="rcd-acts">
        {n > 1 ? <button type="button" class="k-icon-btn on-media" aria-haspopup="dialog" aria-label={`Who held it before: ${plural(n - 1, 'driver')}`} title="Who held it before" onClick={past}><Icon name="clock" size={20} /></button> : null}
        {own ? null : <a class="k-icon-btn on-media" href={compareHref(mine ?? lap.id, mine ? lap.id : null)} aria-label={`Compare with the record at ${track.name}`} title="Compare"><Icon name="square-split-horizontal" size={20} /></a>}
      </span>
      <span class="rcd-foot">
        <LapTime s={lap.lapTimeS} size={lead ? 'l' : 'm'} />
        <b>{track.name}</b>
        <a class="rcd-who" href={to.user(lap.author.handle)}><Avatar user={lap.author} size={lead ? 28 : 22} /><span>{own ? 'You' : lap.author.name}</span></a>
        <span class="rcd-held">Held {held(lap.createdAt)}{r.marginS === null ? '' : ` · ${secs(r.marginS)} ahead of ${r.second!.id === me?.id ? 'you' : r.second!.name}${isLevel(r.marginS, r.levelS) ? ', too close to be sure' : ''}`}</span>
      </span>
    </li>
  )
}

/** The class that was looked at, for Back. */
let was: VehicleClass | null = null
export function RecordsTab() {
  const [picked, pick] = useState(() => (cameBackDown() ? was : null))
  was = picked
  const d = usePages<RecordRow, RecordsPage & { me: User | null }>(`records ${picked ?? ''}`, async (at) => { const [page, me] = await Promise.all([recordsPage(picked, at), at ? null : api.me()]); return { ...page, me } }, (x) => x.track.id)
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  if (!d.data) return <div aria-busy="true" aria-label="Loading the records"><Skeleton h={44} radius={12} class="bd-seg" /><ul class="rcds">{[0, 1, 2, 3, 4].map((i) => <li key={i} class={`rcd ${i ? '' : 'lead'}`}><Skeleton h="100%" radius="inherit" /></li>)}</ul></div>
  const { cls, classes, items, me } = d.data
  if (!cls) return <Empty icon="trophy" title="No records yet" line="The first public lap at a track is one." />
  return (
    <section aria-label="Records">
      {classes.length > 1 ? <Segmented label="Class" class="bd-seg" value={picked ?? cls} onChange={pick} options={classes.map((c) => ({ value: c, label: c }))} /> : null}
      <ul class="rcds" key={cls} aria-busy={d.busy}>{items.map((x, i) => <Card key={`${x.track.id} ${cls}`} of={x} me={me} lead={!i} />)}</ul>
      <Rest of={d} />
    </section>
  )
}
