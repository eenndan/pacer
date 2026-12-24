// The records of a class (WEB-217): one a track, whose, for how long, and everyone who held it before. The Records page, and a tab of Explore.
import { useState } from 'preact/hooks'
import './board.css'
import './cards.css'
import { gap, lapTime } from '../app/format'
import { compareHref } from '../compare/href'
import { LEVEL_S } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from '../social/api'
import { VEHICLE_CLASSES, type ClassRecord, type TrackRecords, type User, type VehicleClass } from '../social/contracts'
import { to } from '../social/routes'
import { Failed, plural, useAsync, whose } from '../social/ui'
import { useArt } from './lines'
import { held } from './words'

/** Newest first: who held it, by how much they took it, for how long. */
export function RecordHistory(props: { r: ClassRecord; me?: string }) {
  return (
    <ol class="bd-hist">
      {props.r.history.map(({ lap: l, byS, until }) => (
        <li key={l.id}>
          <a class="tnum" href={to.lap(l.id)}><b>{lapTime(l.lapTimeS)}</b></a>
          <a class="who" href={to.user(l.author.handle)}>{whose({ author: l.author, mine: l.author.id === props.me })}</a>
          <span class="k-meta tnum">{byS === null ? 'First' : gap(-byS)}</span>
          <span class="k-meta">{until === null ? `${held(l.createdAt)} so far` : held(l.createdAt, until)}</span>
        </li>
      ))}
    </ol>
  )
}

function Row(props: { of: TrackRecords; r: ClassRecord; me: User | null; mine?: string; art: Map<string, import('../kit/TrackArt').ArtLine> | null }) {
  const { of: { track }, r, me } = props, { lap } = r, own = lap.author.id === me?.id, line = props.art?.get(track.id), [open, set] = useState(false), n = r.history.length
  return (
    <li class="bd-record">
      <a class="bd-art" data-theme="dark" href={to.track(track.id, `class=${r.vehicleClass}`)} aria-label={track.name}>{line ? <TrackArt line={line} /> : null}</a>
      <div class="bd-what">
        <a class="k-head" href={to.track(track.id, `class=${r.vehicleClass}`)}>{track.name}</a>
        <a class="bd-lead" href={to.user(lap.author.handle)}><Avatar user={lap.author} size={24} /><span>{own ? 'You' : lap.author.name}</span></a>
        <span class="k-meta">Held {held(lap.createdAt)}{r.marginS === null ? '' : r.marginS < LEVEL_S ? ' · by a hair' : ` · ${r.marginS.toFixed(3)} s clear`}</span>
      </div>
      <div class="bd-fig">
        <a href={to.lap(lap.id)} aria-label={`The record lap, ${lapTime(lap.lapTimeS)}`}><LapTime s={lap.lapTimeS} size="m" /></a>
        <span class="bd-acts">
          {n > 1 ? <button type="button" class="k-icon-btn" aria-expanded={open} aria-label={`Who held it before: ${plural(n - 1, 'driver')}`} title="History" onClick={() => set(!open)}><Icon name="clock" size={20} fill={open} /></button> : null}
          <a class="k-icon-btn" href={own ? to.lap(lap.id) : compareHref(props.mine ?? lap.id, props.mine ? lap.id : null)} aria-label={own ? 'Open my lap' : 'Compare with the record'} title={own ? 'Open' : 'Compare'}><Icon name={own ? 'caret-right' : 'square-split-horizontal'} size={20} /></a>
        </span>
      </div>
      {open ? <RecordHistory r={r} me={me?.id} /> : null}
    </li>
  )
}

export function RecordsTab() {
  const art = useArt(), d = useAsync(async () => {
    const [book, me] = await Promise.all([api.recordBook(), api.me()]), mine = new Map<string, string>()
    if (me) for (const t of book) for (const p of (await api.myLaps(t.track.id, { ranked: true })).reverse()) mine.set(`${t.track.id} ${p.vehicleClass}`, p.id)
    return { book, me, mine }
  }, [])
  const [picked, pick] = useState<VehicleClass | null>(null)
  if (d.error) return <Failed line={d.error} retry={d.retry} />
  if (!d.data) return <div aria-busy="true" aria-label="Loading the records">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={72} radius={12} class="bd-skel" />)}</div>
  const { book, me, mine } = d.data, classes = VEHICLE_CLASSES.filter((c) => book.some((t) => t.classes.some((r) => r.vehicleClass === c)))
  const cls = picked ?? (me?.vehicleClass && classes.includes(me.vehicleClass) ? me.vehicleClass : classes.includes('Senior') ? 'Senior' : classes[0])
  const rows = book.flatMap((of) => of.classes.filter((r) => r.vehicleClass === cls).map((r) => ({ of, r })))
  if (!cls) return <Empty icon="trophy" title="No records yet" line="The first public lap at a track is one." />
  return (
    <section aria-label="Records">
      {classes.length > 1 ? <Segmented label="Class" class="bd-seg" value={cls} onChange={pick} options={classes.map((c) => ({ value: c, label: c }))} /> : null}
      <ul class="bd-records">{rows.map(({ of, r }) => <Row key={`${of.track.id} ${cls}`} of={of} r={r} me={me} mine={mine.get(`${of.track.id} ${cls}`)} art={art} />)}</ul>
    </section>
  )
}
