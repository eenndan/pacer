// A track (WEB-98, WEB-112, WEB-217): its art, and four parts, which are the address (trackFilters.ts): the leaderboard by class, conditions and
// period; the corners and who holds them, with the best of everyone; the laps shared there; and what there is to know of it. And the list of tracks.

import { useState } from 'preact/hooks'
import './track.css'
import '../boards/board.css'
import type { CanvasSize } from '../app/canvas'
import { lapTime, metres } from '../app/format'
import { Board } from '../boards/Board'
import { Kings } from '../boards/Kings'
import { lapArt, outlineArt } from '../boards/lines'
import { RecordHistory } from '../boards/RecordsTab'
import { TracksTab } from '../boards/TracksTab'
import { held } from '../boards/words'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { LapTime } from '../kit/marks'
import { FONT, colours } from '../kit/theme'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import { BestOfEveryone } from './BestOf'
import { CONDITIONS, type ClassRecord, type Regular, type Track, type TrackPage as Page, type User, type VehicleClass } from './contracts'
import { refreshFeed } from './kept'
import { ranked } from './maths'
import { to } from './routes'
import { shareALap } from './shareFirst'
import { type BoardFilters, type BoardTab, PERIODS, boardQuery, readBoard, writeBoard } from './trackFilters'
import { Canvas, Failed, Heading, LapList, Later, day, failed, plural, useAsync } from './ui'

export { TracksTab }
const analyses = () => import('../analyses/List')

/** One row of choices for the leaderboard and the corners: a class, then what the laps must be. */
function Filters(props: { f: BoardFilters; cls: VehicleClass | 'all' | null; classes: VehicleClass[]; all: boolean; go: (patch: BoardFilters) => void }) {
  const { f, cls, go } = props
  return (
    <div class="k-chips tp-chips" role="group" aria-label="Class, conditions and period">
      {(props.all ? (['all', ...props.classes] as const) : props.classes).map((c) => <Chip key={c} on={c === cls} onClick={() => go({ class: c })}>{c === 'all' ? 'All classes' : c}</Chip>)}
      <i class="tp-cut" aria-hidden="true" />
      {CONDITIONS.map((c) => <Chip key={c} on={f.cond === c} onClick={() => go({ cond: f.cond === c ? undefined : c })}>{c}</Chip>)}
      <i class="tp-cut" aria-hidden="true" />
      {PERIODS.map(([w, t]) => <Chip key={w} on={f.when === w} onClick={() => go({ when: f.when === w ? undefined : w })}>{t}</Chip>)}
    </div>
  )
}

function Leaderboard(props: { track: Track; f: BoardFilters; cls: VehicleClass | 'all'; me: User | null; clear: () => void }) {
  const { track, f, cls, me } = props, rows = useAsync(() => api.leaderboard(track.id, boardQuery({ ...f, class: cls }, Date.now())), [track.id, cls, f.cond, f.when])
  if (rows.error) return <Failed line={rows.error} retry={rows.retry} />
  if (!rows.data) return <div aria-busy="true" aria-label="Loading the leaderboard"><Skeleton h={210} radius={18} />{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={44} radius={12} class="bd-skel" />)}</div>
  if (!rows.data.length) return f.cond || f.when ? <Empty art={outlineArt(track)} title="No lap like that here" action={{ label: 'Show all laps', onClick: props.clear }} />
    : <Empty art={outlineArt(track)} title="The podium is empty" line="A public lap takes the first place." action={{ label: 'Share a lap', onClick: shareALap }} />
  return (
    <>
      <Board rows={rows.data} me={me} label={`Leaderboard, ${cls === 'all' ? 'all classes' : cls}`} />
      {rows.data.some((r) => r.post.author.id === me?.id) ? null : <p class="tp-join"><button type="button" class="k-btn" onClick={shareALap}>Share a lap here</button></p>}
    </>
  )
}

/** At its coming only: a function made anew at each drawing took the focus back as the corners came in. */
const focused = (e: HTMLInputElement | null) => e?.focus()
/** Another name for a track one added by sharing (WEB-109): a first share need not stop to ask for the right one. */
function Rename(props: { track: Track; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [error, say] = useState<string | null>(null)
  const save = (e: SubmitEvent) => {
    e.preventDefault()
    api.renameTrack(props.track.id, String(new FormData(e.currentTarget as HTMLFormElement).get('name'))).then(() => { refreshFeed(); props.onDone() }, (err) => say(failed(err)))
  }
  if (!open) return <button type="button" class="k-btn small soc-rename" onClick={() => setOpen(true)}>Rename the track</button>
  return (
    <form class="soc-say" onSubmit={save}>
      <input name="name" aria-label="Track name" maxLength={60} defaultValue={props.track.name} autocomplete="off" ref={focused} />
      <button type="submit">Save</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </form>
  )
}

/** The record of a class as a line that steps down: the lap time against the date, up to now. */
function drawSteps(ctx: CanvasRenderingContext2D, { w, h }: CanvasSize, r: ClassRecord, now: number): void {
  const steps = [...r.history].reverse(), t = steps.map((s) => s.lap.lapTimeS), from = steps[0]!.lap.createdAt, hi = t[0]!, lo = t[t.length - 1]!
  const X = (at: number) => 8 + ((at - from) / Math.max(1, now - from)) * (w - 16), Y = (s: number) => (hi > lo ? 10 + ((hi - s) / (hi - lo)) * (h - 38) : h / 2 - 8)
  const ink = colours()
  ctx.lineCap = 'butt'
  ctx.strokeStyle = ink.fg3
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(from), Y(hi))
  for (const s of steps) { ctx.lineTo(X(s.lap.createdAt), Y(s.lap.lapTimeS)); ctx.lineTo(X(s.until ?? now), Y(s.lap.lapTimeS)) }
  ctx.stroke()
  steps.forEach((s, i) => {
    ctx.beginPath()
    ctx.arc(X(s.lap.createdAt), Y(s.lap.lapTimeS), i === steps.length - 1 ? 5 : 3.5, 0, Math.PI * 2)
    ctx.fillStyle = i === steps.length - 1 ? ink.record : ink.fg3
    ctx.fill()
  })
  ctx.font = `500 11px ${FONT}`
  ctx.fillStyle = ink.fg3
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillText(day(from), 4, h - 4)
  ctx.textAlign = 'right'
  ctx.fillText('now', w - 4, h - 4)
}

function History(props: { r: ClassRecord; me: User | null }) {
  const { r } = props, n = r.history.length
  return (
    <section aria-labelledby="tp-turns">
      <div class="bd-top"><h2 id="tp-turns">{r.vehicleClass} record</h2><span class="k-meta">Held {held(r.lap.createdAt)}</span></div>
      <Canvas class="soc-steps" deps={[r]} draw={(c, s) => drawSteps(c, s, r, Date.now())} label={`The ${r.vehicleClass} record, ${n === 1 ? 'set once' : `set ${n} times, from ${lapTime(r.history[n - 1]!.lap.lapTimeS)} to ${lapTime(r.lap.lapTimeS)}`}`} />
      <RecordHistory r={r} me={props.me?.id} />
    </section>
  )
}

function Regulars(props: { list: Regular[] }) {
  return (
    <section aria-labelledby="tp-regulars">
      <h2 id="tp-regulars">Drives here most</h2>
      <ol class="tp-people">
        {props.list.slice(0, 6).map(({ user, laps, bestS }) => (
          <li key={user.id}><a href={to.user(user.handle)}><Avatar user={user} size={44} /><span><b>{user.name}</b><span class="k-meta">{plural(laps, 'lap')}</span></span><LapTime s={bestS} /></a></li>
        ))}
      </ol>
    </section>
  )
}

interface Loaded { page: Page; me: User | null; mine: VehicleClass | null; regulars: Regular[]; records: ClassRecord[] }
const TABS: { value: BoardTab | 'board'; label: string }[] = [{ value: 'board', label: 'Leaderboard' }, { value: 'corners', label: 'Corners' }, { value: 'laps', label: 'Laps' }, { value: 'about', label: 'About' }]

export default function TrackView(props: { id: string; q?: string }) {
  const { id } = props, f = readBoard(props.q)
  const t = useAsync(async (): Promise<Loaded> => {
    const [page, me, mine, regulars, book] = await Promise.all([api.track(id), api.me(), api.myLaps(id, { ranked: true, limit: 1 }), api.regulars(id), api.recordBook(id)])
    return { page, me, mine: mine.find(ranked)?.vehicleClass ?? null, regulars, records: book[0]?.classes ?? [] }
  }, [id])
  const [corner, open] = useState<number | null>(f.c ?? null)
  if (t.error) return <Failed line={t.error} retry={t.code === 'not-found' ? undefined : t.retry} />
  if (!t.data) return <div class="bd" aria-busy="true" aria-label="Loading the track"><Skeleton h={300} radius={18} /><Skeleton h={44} radius={12} /></div>
  const { page: { track, record, laps, drivers, classes, mine }, regulars, records, me } = t.data, tab = f.tab ?? 'board'
  // Two classes are never one record: with none chosen, the reader's own, or that of the quickest lap.
  const cls = (f.class && f.class !== 'all' && classes.includes(f.class) ? f.class : null) ?? t.data.mine ?? record?.vehicleClass ?? null, holds = records.find((r) => r.vehicleClass === cls), line = lapArt(record) ?? outlineArt(track)
  // From the address, not from `f`: a second choice made before this one is drawn adds to it.
  const now = (patch: BoardFilters) => to.track(id, writeBoard({ ...readBoard(location.hash.split('?')[1]), ...patch }))
  const go = (patch: BoardFilters) => location.replace(now(patch))
  const pick = (n: number | null) => { open(n); history.replaceState(history.state, '', now({ c: n ?? undefined })) }
  const board = f.class ?? t.data.mine ?? 'all'
  return (
    <div class="bd tp">
      <header class="tp-hero" data-theme="dark">
        <TrackArt line={line} run foot={0.24} />
        <div class="tp-on">
          <Heading title={track.name} />
          <p>{[track.country, metres(track.lengthM), plural(laps, 'lap'), plural(drivers, 'driver')].filter(Boolean).join(' · ')}</p>
        </div>
        {holds ? <a class="tp-rec" href={to.lap(holds.lap.id)} aria-label={`${holds.vehicleClass} record, ${lapTime(holds.lap.lapTimeS)} by ${holds.lap.author.name}`}><span>{holds.vehicleClass} record</span><LapTime s={holds.lap.lapTimeS} size="m" /></a> : null}
      </header>
      <Segmented look="tabs" label="Parts of the page" class="tp-tabs" value={tab} options={TABS} onChange={(v) => { open(null); go({ tab: v === 'board' ? undefined : v, c: undefined }) }} />
      {tab === 'board' ? (
        <>
          {laps ? <Filters f={f} cls={board} classes={classes} all={classes.length > 1} go={go} /> : null}
          <Leaderboard track={track} f={f} cls={board} me={me} clear={() => go({ cond: undefined, when: undefined })} />
        </>
      ) : tab === 'corners' ? (cls ? (
        <>
          <Filters f={f} cls={cls} classes={classes} all={false} go={go} />
          <Kings trackId={id} line={line} me={me} at={corner} onAt={pick} filters={{ vehicleClass: cls, conditions: f.cond, since: boardQuery(f, Date.now()).since }} />
          <BestOfEveryone track={track} cls={cls} chosen me={me} onCorners={() => {}} />
        </>
      ) : <Empty icon="crown" title="No corners to hold here yet" action={{ label: 'Share a lap', onClick: shareALap }} />) : tab === 'laps' ? (
        <>
          <Later quiet load={analyses} with={{ trackId: id, title: 'Comparisons' }} />
          <LapList grid by load={(c) => api.trackLaps(id, c)} empty={<Empty art={outlineArt(track)} title="No laps here yet" action={{ label: 'Share a lap', onClick: shareALap }} />} />
        </>
      ) : (
        <div class="tp-about">
          {holds ? <History r={holds} me={me} /> : null}
          <div class="tp-side">{regulars.length ? <Regulars list={regulars} /> : null}{mine ? <Rename track={track} onDone={t.retry} /> : null}</div>
        </div>
      )}
    </div>
  )
}

export function Tracks() {
  return <div class="bd"><Heading title="Tracks" /><TracksTab /></div>
}
