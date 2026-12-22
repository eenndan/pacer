// Home (WEB-98): laps from everyone or from the drivers I follow (WEB-100), newest first, and the best
// lap of every track. The first screen since WEB-102: index.html's drop screen is the band above it.

import { useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { useStore } from '../app/store'
import { api } from './api'
import { CONDITIONS, VEHICLE_CLASSES, type FeedScope } from './contracts'
import { WHEN, queryOf, readFilters, writeFilters, type FilterName, type Filters } from './filters'
import { homeList } from './kept'
import { chooseLapFile } from './openFile'
import { to } from './routes'
import { Avatar, Failed, Heading, LapList, useAsync } from './ui'

function Records() {
  const r = useAsync(() => api.records(), [])
  return (
    <aside class="soc-rail" aria-labelledby="soc-rec">
      <h2 id="soc-rec"><a href="#/records">Lap records</a></h2>
      {r.error ? <Failed line={r.error} retry={r.retry} /> : null}
      <ul>
        {r.data?.map((p) => (
          <li key={p.track.id}>
            <a class="soc-rec-track" href={to.track(p.track.id)}>{p.track.name}</a>
            <a class="soc-rec-time tnum" href={to.lap(p.id)}>{lapTime(p.lapTimeS)}</a>
            <a class="soc-rec-who note" href={to.user(p.author.handle)}><Avatar user={p.author} />{p.author.name} · {p.vehicleClass}</a>
          </li>
        )) ?? (r.error ? null : [0, 1, 2, 3].map((i) => <li key={i} class="soc-skel rec" aria-hidden="true" />))}
      </ul>
    </aside>
  )
}

/** Nobody followed yet (or nobody who has shared): who there is to follow, the record holders first. */
function WhoToFollow() {
  const r = useAsync(() => Promise.all([api.records(), api.me()]), [])
  const people = [...new Map((r.data?.[0] ?? []).filter((p) => p.author.id !== r.data![1]?.id).map((p) => [p.author.id, p])).values()]
  return (
    <>
      <p>No laps here yet. Follow a driver and their laps show up here.</p>
      <ul class="soc-people">
        {people.map((p) => (
          <li key={p.author.id}>
            <a class="soc-who" href={to.user(p.author.handle)}><Avatar user={p.author} /><span><b>{p.author.name}</b> <span class="note">record at {p.track.name}</span></span></a>
          </li>
        ))}
      </ul>
      <p><a class="soc-btn" href="#/">See everyone's laps</a></p>
    </>
  )
}

/** With a recording open there is no drop screen above the laps: the way back to it instead. */
function Open() {
  const s = useStore((x) => x.session)
  return s && !document.getElementById('drop') ? (
    <p class="soc-panel soc-open"><span><b>{s.track.name ?? s.name}</b> is open: {s.laps.filter((l) => l.valid).length} laps.</span> <a class="soc-btn" href="#/analyse">Back to it</a>
      <span class="note">Or drop another recording anywhere.</span></p>
  ) : null
}

/** What the laps are narrowed to and their order; each choice is the address (filters.ts). Not on the page until
 *  it is opened or in use: with a <select> in the page Chrome lays it out once more when a drop moves the address
 *  (0.6 ms of the acknowledgement, measured). */
function Filtered(props: { scope: FeedScope; f: Filters }) {
  const { f } = props
  const tracks = useAsync(() => api.tracks(), [])
  const go = (patch: Filters) => location.replace(to.home(props.scope, writeFilters({ ...f, ...patch })))
  const pick = (name: FilterName, label: string, any: string, all: readonly (readonly [string, string])[]) => (
    <select aria-label={label} class={f[name] ? 'on' : undefined} value={f[name] ?? ''} onChange={(e) => go({ [name]: e.currentTarget.value })}>
      <option value="">{any}</option>
      {all.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  )
  const same = (a: readonly string[]) => a.map((x) => [x, x] as const)
  return (
    <div id="soc-filters" class="soc-filters" role="group" aria-label="Filters">
      {pick('track', 'Track', 'Any track', tracks.data?.map((t) => [t.id, t.name] as const) ?? (f.track ? [[f.track, '…']] : []))}
      {pick('class', 'Class', 'Any class', same(VEHICLE_CLASSES))}
      {pick('cond', 'Conditions', 'Dry or wet', same(CONDITIONS))}
      {pick('when', 'Shared', 'Any time', WHEN)}
      {pick('sort', 'Order', 'Newest first', [['pace', 'Nearest the record']])}
      <button type="button" aria-pressed={!!f.video} onClick={() => go({ video: f.video ? '' : '1' })}>Has video</button>
      {Object.keys(f).length ? <a class="soc-act" href={to.home(props.scope)}>Clear</a> : null}
    </div>
  )
}

export function Feed(props: { scope: FeedScope; q?: string }) {
  const { scope } = props
  const f = readFilters(props.q), q = writeFilters(f), here = to.home(scope, q)
  const [open, setOpen] = useState(false)
  return (
    <div class="soc-home">
      <header class="soc-head">
        <Open />
        <Heading title="">Laps</Heading>
        <p class="note">Sample laps by invented drivers on invented tracks, plus the ones you share. All of it stays in this browser. <button type="button" class="link soc-file" onClick={chooseLapFile}>Open a lap file…</button></p>
        <div class="soc-bar1">
          <nav class="soc-filter" aria-label="Whose laps">
            <a href={to.home('everyone', q)} aria-current={scope === 'everyone' ? 'page' : undefined}>Everyone</a>
            <a href={to.home('following', q)} aria-current={scope === 'following' ? 'page' : undefined}>Following</a>
          </nav>
          <button type="button" aria-expanded={open || !!q} aria-controls="soc-filters" disabled={!!q} onClick={() => setOpen(!open)}>Filters</button>
          <form role="search" onSubmit={(e) => { e.preventDefault(); location.hash = to.search(String(new FormData(e.currentTarget).get('q')).trim()) }}>
            <input type="search" name="q" aria-label="Search drivers and tracks" placeholder="Find a driver or a track" autocomplete="off" />
          </form>
        </div>
        {open || q ? <Filtered scope={scope} f={f} /> : null}
      </header>
      <Records />
      <section class="soc-feed" aria-label="Laps">
        <LapList key={here} kept={homeList(here)} load={(c) => api.feed(c, { ...queryOf(f, Date.now()), scope })}
          empty={q ? <><p>No laps like that.</p><p><a class="soc-btn" href={to.home(scope)}>Clear the filters</a></p></> : scope === 'following' ? <WhoToFollow /> : <p>No laps yet.</p>} />
      </section>
    </div>
  )
}
