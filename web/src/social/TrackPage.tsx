// A track (WEB-98, WEB-112): its outline with its corners' numbers, the leaderboard by class, conditions and period, the best of
// everyone, the record's history, who drives there most, the laps shared there. And the list of tracks (WEB-100).
// The leaderboard's filters are the address (trackFilters.ts).

import { useMemo, useState } from 'preact/hooks'
import './track.css'
import { type CanvasSize, THEME } from '../app/canvas'
import { gap, lapTime, metres } from '../app/format'
import { api } from './api'
import { BestOfEveryone } from './BestOf'
import { CONDITIONS, type ClassRecord, type LeaderboardEntry, type Regular, type Track, type TrackPage as Page, type User, type VehicleClass } from './contracts'
import type { Marks } from './draw'
import { GoalButton } from './GoalButton'
import { refreshFeed } from './kept'
import type { Corner } from './learn'
import { plain, ranked } from './maths'
import { to } from './routes'
import { shareALap } from './shareFirst'
import { type BoardFilters, PERIODS, boardQuery, readBoard, writeBoard } from './trackFilters'
import { Country, Avatar, Canvas, Failed, Heading, LapList, Later, TrackOutline, day, failed, nth, plural, useAsync } from './ui'

const analyses = () => import('../analyses/List')
/** Where the reader stands, in the table's own figures. */
function standing(rows: LeaderboardEntry[], mine: LeaderboardEntry | undefined, has: boolean): string {
  if (!mine) return has ? 'None of your laps is in this list.' : 'Share a lap here to see where you stand.'
  const of = `You are ${nth(mine.rank)} of ${rows.length}`, next = rows.find((r) => r !== mine)
  if (mine.gapS) return `${of}, ${mine.gapS.toFixed(3)} s off.`
  if (!next) return 'Yours is the only lap in this list.'
  const ahead = Math.round((next.post.lapTimeS - mine.post.lapTimeS) * 1000) / 1000
  return ahead ? `${of}, ${ahead.toFixed(3)} s ahead of ${next.post.author.name}.` : `${of}, level with ${next.post.author.name}.`
}

/** So many rows are shown; of a longer table the first eight, and the reader's own with its neighbours. */
const WHOLE = 12, FIRST = 8
function Leaderboard(props: { id: string; laps: number; f: BoardFilters; classes: VehicleClass[]; me: User | null; mine: VehicleClass | null }) {
  const { id, me } = props, f: BoardFilters = { ...props.f, class: props.f.class ?? props.mine ?? 'all' }
  const rows = useAsync(() => api.leaderboard(id, boardQuery(f, Date.now())), [id, f.class, f.cond, f.when])
  const [all, showAll] = useState(false), [refused, refuse] = useState<string | null>(null)
  // From the address, not from `f`: a second choice made before this one is drawn adds to it.
  const go = (patch: BoardFilters) => location.replace(to.track(id, writeBoard({ ...readBoard(location.hash.split('?')[1]), ...patch })))
  const list = rows.data ?? [], at = list.findIndex((r) => r.post.author.id === me?.id), mine = list[at]
  const kept = (i: number) => all || list.length <= WHOLE || i < FIRST || (at >= 0 && Math.abs(i - at) < 2)
  const pick = <T extends string>(label: string, any: string, v: T | undefined, options: readonly (readonly [T, string])[], set: (v: T | undefined) => void) => (
    <select aria-label={label} class={v ? 'on' : undefined} value={v ?? ''} onChange={(e) => set((e.currentTarget.value || undefined) as T | undefined)}>
      <option value="">{any}</option>
      {options.map(([x, t]) => <option key={x} value={x}>{t}</option>)}
    </select>
  )
  return (
    <section class="soc-panel" aria-labelledby="soc-board">
      <h2 id="soc-board">Leaderboard</h2>
      <div class="soc-board-by">
        {props.classes.length > 1 ? (
          <div class="soc-filter" role="group" aria-label="Class">
            {(['all', ...props.classes] as const).map((c) => <button key={c} type="button" aria-pressed={c === f.class} onClick={() => go({ class: c })}>{c === 'all' ? 'All' : c}</button>)}
          </div>
        ) : null}
        <div class="soc-filters" role="group" aria-label="Conditions and period">
          {pick('Conditions', 'Dry or wet', f.cond, CONDITIONS.map((c) => [c, c] as const), (cond) => go({ cond }))}
          {pick('Period', 'All time', f.when, PERIODS, (when) => go({ when }))}
        </div>
      </div>
      <p class="soc-standing" role="status">{rows.data && list.length ? standing(list, mine, !!props.mine) : ''}</p>
      {rows.error ? <Failed line={rows.error} retry={rows.retry} /> : rows.data && !list.length ? (
        <p class="note soc-empty">{writeBoard(props.f) ? <>No lap like that here. <a href={to.track(id)}>Clear the filters</a></> : props.laps ? 'Nobody has a place here yet: only public laps have one, and no lap of the demo.' : 'No laps here yet.'}</p>
      ) : (
        <div class="soc-scroll" aria-busy={!rows.data}>
          <table class="soc-table soc-board">
            <thead><tr><th scope="col">#</th><th scope="col">Driver</th><th scope="col">Time</th><th scope="col">Gap</th><th scope="col" class="wide">Class</th><th scope="col" class="wide">Date</th>{mine ? <th scope="col" class="wide"><span class="soc-sr">Head to head</span></th> : null}<th scope="col"><span class="soc-sr">Goal</span></th></tr></thead>
            <tbody>
              {list.map(({ rank, gapS, post }, i) => (kept(i) ? (
                <tr key={post.id} class={i === at ? 'mine' : undefined}>
                  <td class="tnum">{rank}</td>
                  <th scope="row"><a class="soc-who" href={to.user(post.author.handle)}><Avatar user={post.author} /><span>{post.author.name}</span></a></th>
                  <td><a class="tnum" href={to.lap(post.id)}>{lapTime(post.lapTimeS)}</a></td>
                  <td class={gapS ? 'slower' : 'faster'}>{gapS ? gap(gapS) : 'best'}</td>
                  <td class="wide">{post.vehicleClass}</td>
                  <td class="wide">{day(post.createdAt)}</td>
                  {mine ? <td class="wide">{i === at ? null : <a class="soc-link" href={to.versus(me!.handle, post.author.handle)} aria-label={`You and ${post.author.name}, head to head`}>vs you</a>}</td> : null}
                  <td class="aim">{post.goal || !mine || i !== at && (post.vehicleClass !== mine.post.vehicleClass || post.lapTimeS <= mine.post.lapTimeS) ? <GoalButton post={post} small onError={refuse} /> : null}</td>
                </tr>
              ) : kept(i - 1) ? <tr key="more" class="more"><td colSpan={8}><button type="button" class="link" onClick={() => showAll(true)}>Show all {list.length}</button></td></tr> : null))}
            </tbody>
          </table>
        </div>
      )}
      {refused ? <p class="soc-err" role="alert">{refused}</p> : null}
    </section>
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
  if (!open) return <button type="button" class="link soc-rename" onClick={() => setOpen(true)}>Rename the track</button>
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
  ctx.lineCap = 'butt'
  ctx.strokeStyle = THEME.dim
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(X(from), Y(hi))
  for (const s of steps) { ctx.lineTo(X(s.lap.createdAt), Y(s.lap.lapTimeS)); ctx.lineTo(X(s.until ?? now), Y(s.lap.lapTimeS)) }
  ctx.stroke()
  steps.forEach((s, i) => {
    ctx.beginPath()
    ctx.arc(X(s.lap.createdAt), Y(s.lap.lapTimeS), i === steps.length - 1 ? 5 : 3.5, 0, Math.PI * 2)
    ctx.fillStyle = i === steps.length - 1 ? THEME.accent : THEME.dim
    ctx.fill()
  })
  ctx.font = THEME.font
  ctx.fillStyle = THEME.dim
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillText(day(from), 4, h - 4)
  ctx.textAlign = 'right'
  ctx.fillText('now', w - 4, h - 4)
}

/** The last few turns; the Records page has every one. */
const TURNS = 5
function History(props: { r: ClassRecord }) {
  const { r } = props, n = r.history.length
  return (
    <section class="soc-panel soc-turns" aria-labelledby="soc-turns">
      <h2 id="soc-turns">The {r.vehicleClass} record</h2>
      <Canvas class="soc-steps" deps={[r]} draw={(c, s) => drawSteps(c, s, r, Date.now())} label={`The ${r.vehicleClass} record, ${n === 1 ? 'set once' : `set ${n} times, from ${lapTime(r.history[n - 1]!.lap.lapTimeS)} to ${lapTime(r.lap.lapTimeS)}`}`} />
      <ol>
        {r.history.slice(0, TURNS).map(({ lap: l, byS }) => (
          <li key={l.id}>
            <a class="tnum" href={to.lap(l.id)}>{lapTime(l.lapTimeS)}</a>
            <a class="who" href={to.user(l.author.handle)}>{l.author.name}</a>
            <span class="note tnum">{byS === null ? 'first lap' : gap(-byS)}</span>
            <span class="note">{day(l.createdAt)}</span>
          </li>
        ))}
      </ol>
      {n > TURNS ? <p class="note"><a class="soc-link" href="#/records">All {n} in the records</a></p> : null}
    </section>
  )
}

function Regulars(props: { list: Regular[] }) {
  return (
    <section class="soc-panel" aria-labelledby="soc-regulars">
      <h2 id="soc-regulars">Drives here most</h2>
      <ol class="soc-people">
        {props.list.slice(0, 5).map(({ user, laps, bestS }) => (
          <li key={user.id}><a class="soc-who" href={to.user(user.handle)}><Avatar user={user} /><span><b>{user.name}</b> <span class="note tnum">{plural(laps, 'lap')} · best {lapTime(bestS)}</span></span></a></li>
        ))}
      </ol>
    </section>
  )
}

interface Loaded { page: Page; me: User | null; mine: VehicleClass | null; regulars: Regular[]; records: ClassRecord[] }

export default function TrackView(props: { id: string; q?: string }) {
  const { id } = props, f = readBoard(props.q)
  const t = useAsync(async (): Promise<Loaded> => {
    const [page, me, mine, regulars, book] = await Promise.all([api.track(id), api.me(), api.myLaps(id, { ranked: true, limit: 1 }), api.regulars(id), api.recordBook(id)])
    return { page, me, mine: mine.find(ranked)?.vehicleClass ?? null, regulars, records: book[0]?.classes ?? [] }
  }, [id])
  const [corners, setCorners] = useState<Corner[]>([])
  const marks = useMemo((): Marks => ({ corners, pins: [] }), [corners])
  if (t.error) return <Failed line={t.error} retry={t.code === 'not-found' ? undefined : t.retry} />
  if (!t.data) return <div aria-busy="true" aria-label="Loading the track"><div class="soc-skel head" /><div class="soc-skel card" /></div>
  const { page: { track, record, laps, drivers, classes, mine }, regulars, records, me } = t.data
  // Two classes are never one record: with none chosen, the reader's own, or that of the quickest lap.
  const cls = (f.class && f.class !== 'all' && classes.includes(f.class) ? f.class : null) ?? t.data.mine ?? record?.vehicleClass ?? null, held = records.find((r) => r.vehicleClass === cls)
  const facts: [string, string][] = [['Length', metres(track.lengthM)], ['Laps', String(laps)], ['Drivers', String(drivers)], ['Corners', corners.length ? String(corners.length) : '–']]
  return (
    <div class="soc-track-page">
      <header class="soc-panel soc-track-head">
        <TrackOutline track={track} class="soc-map" marks={marks} />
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
      <Leaderboard id={id} laps={laps} f={f} classes={classes} me={me} mine={t.data.mine} />
      <BestOfEveryone track={track} cls={cls} chosen={!!f.class && f.class !== 'all'} me={me} onCorners={setCorners} />
      {held ? <div class="soc-two"><History r={held} /><Regulars list={regulars} /></div> : null}
      <Later quiet load={analyses} with={{ trackId: id, title: 'Comparisons' }} />
      <section aria-labelledby="soc-recent">
        <h2 id="soc-recent">Recent laps</h2>
        <LapList grid by load={(c) => api.trackLaps(id, c)} empty={<><p>No laps here yet.</p><p><button type="button" onClick={shareALap}>Share a lap…</button></p></>} />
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
            <span class="note"><Country of={track.country} />{metres(track.lengthM)}</span>
            <span class="soc-tile-rec">{record ? <><b class="tnum accent">{lapTime(record.lapTimeS)}</b> <span class="note">{record.author.name}</span></> : <span class="note">No record yet</span>}</span>
            <span class="note">{plural(laps, 'lap')} · {plural(drivers, 'driver')}</span>
          </a>
        )) ?? (all.error ? null : [0, 1, 2, 3].map((i) => <div key={i} class="soc-skel tile" />))}
      </div>
      {shown && !shown.length ? <p class="note soc-empty" role="status">No track is called “{q.trim()}”. Share a lap there and it is added.</p> : null}
    </div>
  )
}
