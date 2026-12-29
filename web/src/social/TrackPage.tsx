// A track (WEB-98, WEB-112, WEB-217): its art, what there is to know of the place (Place.tsx), and four parts, which are the address (trackFilters.ts): the leaderboard by class, conditions and
// period; the corners and who holds them; the laps shared there; and its record. And the list of tracks.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './track.css'
import '../boards/board.css'
import type { CanvasSize } from '../app/canvas'
import { lapTime } from '../app/format'
import { PagedBoard, useBoard } from '../boards/Board'
import { regulars as regularsAt } from '../boards/few'
import { Kings } from '../boards/Kings'
import { lapArt, outlineArt } from '../boards/lines'
import { RecordHistory } from '../boards/RecordsTab'
import { TracksTab } from '../boards/TracksTab'
import { TrackPic } from '../boards/TrackPic'
import { held } from '../boards/words'
import { lapsOf } from '../community/reader'
import { compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime, RankChip } from '../kit/marks'
import { Media } from '../kit/Media'
import { TEXT } from '../kit/textSize'
import { FONT, colours } from '../kit/theme'
import { api } from './api'
import type { DayNear } from '../community/types'
import { CONDITIONS, type ClassRecord, type LapPost, type Regular, type Track, type TrackPage as Page, type User, type VehicleClass } from './contracts'
import { refreshFeed } from './kept'
import { ranked } from './maths'
import { Place } from './Place'
import { to } from './routes'
import { shareALap } from './shareALap'
import { Grid, LapArt, Tile, filmOf } from './Tile'
import { usePoster } from '../world/WorldPoster'
import { type BoardFilters, type BoardTab, PERIODS, boardQuery, readBoard, writeBoard } from './trackFilters'
import { Canvas } from './plot'
import { LapList } from './grid'
import { Failed, Heading, Later, day, failed, plural, useAsync } from './ui'

export { TracksTab }
const analyses = () => import('../analyses/List'), theirs = () => import('../drivers/Way'), aDay = () => import('../days/Line')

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

/** What is shown, and how many are left of it, is said once it has been narrowed or widened: the press alone said nothing to who does not see the list (SRV-105). */
function Leaderboard(props: Parameters<typeof Table>[0]) {
  const [told, tell] = useState('')
  return <><p class="soc-sr" role="status">{told}</p><Table {...props} tell={tell} /></>
}
/** The corners say it too. `key`: in January this month and this year are the same laps, and it is another choice all the same. */
function Corners(props: Omit<Parameters<typeof Kings>[0], 'tell'> & { f: BoardFilters }) {
  const { f, ...of } = props, [told, tell] = useState(''), name = narrowed(of.filters.vehicleClass, f), opened = useRef(name)
  return <><p class="soc-sr" role="status">{told}</p><Kings key={name} {...of} tell={(n) => { if (name === opened.current) return; opened.current = ''; tell(n ? `${name}: ${n.corners ? `${plural(n.corners, 'corner')}${n.yours ? `, you hold ${n.yours}` : ''}` : 'no lap'}` : '') }} /></>
}
const narrowed = (cls: string | undefined, f: BoardFilters): string => [cls === 'all' ? 'All classes' : cls, f.cond, PERIODS.find(([w]) => w === f.when)?.[1].toLowerCase()].filter(Boolean).join(', ')
/** Why one's quickest lap is not in it (SRV-102): "9th, 0:34.2" stood beside one's own 0:32.5, and nothing said that the leaderboard has public laps alone. */
function useApart(on: boolean, trackId: string, cls: string, bestS = Infinity): LapPost | null {
  const best = useAsync(() => Promise.resolve(on ? api.myLaps(trackId, { limit: 1 }) : []).then((l) => (!l[0] || cls === 'all' || l[0].vehicleClass === cls ? l[0] : api.myLaps(trackId, { limit: 100 }).then((all) => all.find((p) => p.vehicleClass === cls)))), [on, trackId, cls], 'still').data
  return !best || best.visibility === 'public' || best.demo || best.source || !(best.lapTimeS < bestS) ? null : best
}
function Table(props: { tell?: (line: string) => void; track: Track; f: BoardFilters; cls: VehicleClass | 'all'; me: User | null; clear: () => void }) {
  const { track, f, cls, me } = props, name = [track.id, cls, f.cond, f.when].join(' '), q = useMemo(() => boardQuery({ ...f, class: cls }, Date.now()), [name]), rows = useBoard(name, track.id, q)
  const opened = useRef(name), n = rows.data && !rows.busy ? rows.data.total : null
  useEffect(() => { if (name !== opened.current) { opened.current = ''; props.tell?.(n === null ? '' : `${narrowed(cls, f)}: ${n ? plural(n, 'driver') : 'no lap'}`) } }, [name, n])
  const apart = useApart(!!me && !f.cond && !f.when, track.id, cls, [...rows.data?.own ?? [], ...rows.data?.items ?? []].find((r) => r.post.author.id === me?.id)?.post.lapTimeS)
  if (rows.error) return <Failed line={rows.error} retry={rows.retry} />
  if (!rows.data || rows.busy) return <div aria-busy="true" aria-label="Loading the leaderboard"><Skeleton h={210} radius={18} />{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={44} radius={12} class="bd-skel" />)}</div>
  if (!rows.data.items.length) return f.cond || f.when ? <Empty art={outlineArt(track)} title="No lap like that here" action={{ label: 'Show all laps', onClick: props.clear }} />
    : <Empty art={outlineArt(track)} title="The podium is empty" line="A public lap takes the first place." action={{ label: 'Post a lap', onClick: shareALap }} />
  return (
    <>
      {apart ? <p class="k-meta tp-apart">Your <a class="soc-link" href={to.lap(apart.id)}>{lapTime(apart.lapTimeS)}</a> is not in it: {apart.visibility === 'private' ? 'only you see that lap' : 'only your followers see that lap'}</p> : null}
      <PagedBoard key={name} of={rows} me={me} other={!!apart} label={`Leaderboard, ${cls === 'all' ? 'all classes' : cls}`} />
      {/* SRV-100: who had named a new track stood first of one, with a record, and was told by nobody that they were alone. */}
      {me && !f.cond && !f.when && rows.data.total === 1 && rows.data.items[0]?.post.author.id === me.id && !rows.data.items[0].post.demo ? <p class="k-meta tp-apart">Nobody else has {cls === 'all' ? 'a public lap' : `a public ${cls} lap`} here yet, so first place says nothing so far. <a class="soc-link" href={to.lap(rows.data.items[0].post.id)}>Send your lap</a> to somebody who drives here.</p> : null}
      {[...rows.data.items, ...rows.data.own].some((r) => r.post.author.id === me?.id) ? null : <p class="tp-join"><button type="button" class="k-btn" onClick={shareALap}>Post a lap here</button></p>}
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
  const X = (at: number) => 8 + ((at - from) / Math.max(1, now - from)) * (w - 16), Y = (s: number) => (hi > lo ? 10 + ((hi - s) / (hi - lo)) * (h - 21 - 17 * TEXT) : h / 2 - 8)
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
  ctx.font = `500 ${11 * TEXT}px ${FONT}`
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

/** The next part begins at its beginning: pressed from far down, it opened in the middle of a chart, its heading out of sight (SRV-103). */
function toTop(): void {
  const place = document.querySelector('.tp-place'), tabs = document.querySelector('.tp-tabs')
  if (!place || !tabs) return
  const by = place.getBoundingClientRect().bottom + parseFloat(getComputedStyle(place.parentElement!).rowGap) - tabs.getBoundingClientRect().top
  if (by < -1) scrollBy(0, by)
}
const WIDE = matchMedia('(min-width: 1100px)')
function useWide(): boolean {
  const [on, set] = useState(WIDE.matches)
  useEffect(() => { const f = () => set(WIDE.matches); WIDE.addEventListener('change', f); return () => WIDE.removeEventListener('change', f) }, [])
  return on
}
/** The lap that holds the record, playing beside the track on a wide page. */
function Holder(props: { r: ClassRecord; post: LapPost; mine: LapPost | null }) {
  const { r, post, mine } = props, still = usePoster(post.media?.posterUrl ? null : post, '4:5'), own = post.mine
  return (
    <section class="tp-holder" aria-label={`${r.vehicleClass} record`}>
      <Media label={`Open the record lap, ${lapTime(post.lapTimeS)} by ${post.author.name}`} poster={post.media?.posterUrl ?? still ?? undefined} art={<LapArt post={post} foot={0.35} />} src={filmOf(post)} onOpen={() => (location.hash = to.lap(post.id))} scrim>
        <span class="tp-holder-in">
          <RankChip rank="record">{r.vehicleClass} record</RankChip>
          <LapTime s={post.lapTimeS} size="l" />
          <span class="tp-holder-row"><a href={to.user(post.author.handle)}><Avatar user={post.author} size={28} /><span><b>{own ? 'You' : post.author.name}</b><small>Held {held(post.createdAt)}</small></span></a>
            {own ? null : <a class="k-btn small" href={compareHref(mine?.id ?? post.id, mine ? post.id : null)}><Icon name="square-split-horizontal" two size={18} />Compare</a>}</span>
        </span>
      </Media>
    </section>
  )
}
/** The newest laps, beside the board. */
function Newest(props: { id: string; go: () => void }) {
  const d = useAsync(() => api.trackLaps(props.id), [props.id]), laps = d.data?.items.slice(0, 6)
  if (d.error || (laps && laps.length < 2)) return null
  return (
    <aside class="tp-aside"><div class="bd-top"><h2>Newest laps</h2><button type="button" class="k-btn small" onClick={props.go}>All</button></div>
      <Grid class="tp-new" label="Newest laps">{laps ? laps.map((p) => <Tile key={p.id} post={p} by here />) : [0, 1, 2, 3, 4, 5].map((i) => <span key={i} class="k-skel pt" />)}</Grid></aside>
  )
}

interface Loaded { page: Page; me: User | null; mine: VehicleClass | null; regulars: Regular[]; records: ClassRecord[]; held: Map<string, LapPost>; own: LapPost[]; day: DayNear | null }
const TABS: { value: BoardTab | 'board'; label: string }[] = [{ value: 'board', label: 'Leaderboard' }, { value: 'corners', label: 'Corners' }, { value: 'laps', label: 'Laps' }, { value: 'about', label: 'About' }]

export default function TrackView(props: { id: string; q?: string }) {
  const { id } = props, f = readBoard(props.q)
  const t = useAsync(async (): Promise<Loaded> => {
    const [page, me, mine, regulars, book, day] = await Promise.all([api.track(id), api.me(), api.myLaps(id, { ranked: true, limit: 1 }), regularsAt(id), api.recordBook(id), import('../community/api/days').then((m) => m.dayNear({ track: id })).catch(() => null)])
    const records = book[0]?.classes ?? []
    return { held: await lapsOf(records.map((r) => r.lap.id)), own: mine, day, page, me, mine: mine.find(ranked)?.vehicleClass ?? null, regulars, records }
  }, [id])
  const [corner, open] = useState<number | null>(f.c ?? null)
  const wide = useWide()
  if (t.error) return <Failed line={t.error} retry={t.code === 'not-found' ? undefined : t.retry} />
  if (!t.data) return <div class="bd" aria-busy="true" aria-label="Loading the track"><div class="tp-head"><Skeleton class="tp-hero" radius="var(--r-l)" />{wide ? <Skeleton h="100%" radius="var(--r-l)" /> : null}</div><Skeleton h={44} radius={12} /></div>
  const { page: { track, record, laps, drivers, classes, mine }, regulars, records, me } = t.data, tab = f.tab ?? 'board'
  // Two classes are never one record: with none chosen, the reader's own, or that of the quickest lap.
  const cls = (f.class && f.class !== 'all' && classes.includes(f.class) ? f.class : null) ?? t.data.mine ?? record?.vehicleClass ?? null, holds = records.find((r) => r.vehicleClass === cls), line = lapArt(record) ?? outlineArt(track), top = holds && t.data.held.get(holds.lap.id)
  // From the address, not from `f`: a second choice made before this one is drawn adds to it.
  const now = (patch: BoardFilters) => to.track(id, writeBoard({ ...readBoard(location.hash.split('?')[1]), ...patch }))
  const go = (patch: BoardFilters) => location.replace(now(patch))
  const pick = (n: number | null) => { open(n); if (location.hash.split('?')[0] === to.track(id)) history.replaceState(history.state, '', now({ c: n ?? undefined })) /* a link in a corner's sheet closes it too, and has its address by then */ }
  const board = f.class ?? t.data.mine ?? 'all'
  return (
    <div class="bd tp">
      <div class={`tp-head ${wide && top ? 'two' : ''}`}>
      <header class="tp-hero" data-theme="dark">
        <TrackPic track={track} lap={record} line={line} run mini foot={0.24} />
        <div class="tp-on">
          <Heading title={track.name} />
          <p>{[track.country, plural(laps, 'lap'), plural(drivers, 'driver')].filter(Boolean).join(' · ')}</p>
        </div>
        {holds && !(wide && top) ? <a class="tp-rec" href={to.lap(holds.lap.id)} aria-label={`${holds.vehicleClass} record, ${lapTime(holds.lap.lapTimeS)} by ${holds.lap.author.name}`}><span>{holds.vehicleClass} record</span><LapTime s={holds.lap.lapTimeS} size="m" /></a> : null}
      </header>
      {wide && top ? <Holder key={top.id} r={holds!} post={top} mine={t.data.own.find((p) => p.vehicleClass === cls) ?? null} /> : null}
      </div>
      {t.data.day ? <Later quiet load={aDay} with={{ track: id, first: t.data.day }} /> : null}
      <Place track={track} cls={cls} me={me} regulars={regulars} lap={t.data.own.some((p) => p.vehicleClass === cls)} />
      <Segmented look="tabs" label="Parts of the page" class="tp-tabs" value={tab} options={TABS} onChange={(v) => { toTop(); open(null); go({ tab: v === 'board' ? undefined : v, c: undefined }) }} />
      {tab === 'board' ? (
        <div class={wide ? 'tp-two' : 'tp-one'}><div class="tp-main">
          {laps ? <Filters f={f} cls={board} classes={classes} all={classes.length > 1} go={go} /> : null}
          <Later quiet load={theirs} with={{ at: `${id} ${cls ?? ''}` }} />
          <Leaderboard track={track} f={f} cls={board} me={me} clear={() => go({ cond: undefined, when: undefined })} />
        </div>{wide && laps ? <Newest id={id} go={() => go({ tab: 'laps' })} /> : null}</div>
      ) : tab === 'corners' ? (cls ? (
        <>
          <Filters f={f} cls={cls} classes={classes} all={false} go={go} />
          <Corners f={f} trackId={id} line={line} me={me} at={corner} onAt={pick} filters={{ vehicleClass: cls, conditions: f.cond, since: boardQuery(f, Date.now()).since }} />
        </>
      ) : <Empty icon="crown" title="No corners to hold here yet" action={{ label: 'Post a lap', onClick: shareALap }} />) : tab === 'laps' ? (
        <>
          <Later quiet load={analyses} with={{ trackId: id, title: 'Comparisons' }} />
          <LapList grid by load={(c) => api.trackLaps(id, c)} empty={<Empty art={outlineArt(track)} title="No laps here yet" action={{ label: 'Post a lap', onClick: shareALap }} />} />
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
  return <div class="bd"><Heading title="Tracks" class="soc-sr" /><TracksTab /></div>
}
