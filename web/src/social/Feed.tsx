// Home (WEB-98): laps from everyone or from the drivers I follow (WEB-100), newest first, and the best
// lap of every track. The first screen since WEB-102: index.html's drop screen is the band above it.

import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { useStore } from '../app/store'
import { api } from './api'
import { CONDITIONS, VEHICLE_CLASSES, type FeedScope } from './contracts'
import { WHEN, queryOf, readFilters, writeFilters, type FilterName, type Filters } from './filters'
import { FeedList, type FeedHandle } from './FeedList'
import { beside, follow as followOne, followed, homeList } from './kept'
import { onGone } from './gone'
import { chooseLapFile } from './openFile'
import { to } from './routes'
import { shareALap } from './shareFirst'
import { Avatar, Failed, Heading, failed, useAsync, type Loaded } from './ui'
import { idle } from './unread'

/** `load`, with its last answer shown until the new one is there: Back to Home flashes nothing (WEB-114). */
function useBeside<T>(name: string, load: () => Promise<T>, turn: number): Loaded<T> {
  // With an answer to show, the next one is asked for when nothing else is waiting (WEB-135).
  const r = useAsync(() => (turn || !beside.has(name) ? load() : new Promise<void>(idle).then(load)), [turn])
  if (r.data) beside.set(name, r.data)
  return { ...r, data: r.data ?? (beside.get(name) as T | undefined) ?? null }
}

/** There the first lap comes first (WEB-178): the records are on Explore. As social.css has it. */
const phone = matchMedia('(max-width: 480px)')

function Records(props: { turn: number }) {
  const r = useBeside('records', () => api.records(), props.turn)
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
        {r.data?.length === 0 ? <li class="note">None yet: the first lap at a track is its record.</li> : null}
      </ul>
    </aside>
  )
}

/** Nobody followed yet (or nobody who has shared): who there is to follow, the record holders first. */
function WhoToFollow(props: { onFollow: () => void }) {
  const r = useBeside('people', () => Promise.all([api.records(), api.me()]), 0)
  const [error, say] = useState<string | null>(null)
  if (!r.data && !r.error) return null   // the lines under the list would move for it
  const people = [...new Map((r.data?.[0] ?? []).filter((p) => p.author.id !== r.data![1]?.id).map((p) => [p.author.id, p])).values()]
  const follow = (handle: string) => followOne(handle, true).then(() => props.onFollow(), (e) => say(failed(e)))
  return (
    <>
      <p>No laps here yet. Follow a driver and their laps show up here.</p>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
      <ul class="soc-people">
        {people.map((p) => (
          <li key={p.author.id}>
            <a class="soc-who" href={to.user(p.author.handle)}><Avatar user={p.author} /><span><b>{p.author.name}</b> <span class="note">record at {p.track.name}</span></span></a>
            <button type="button" aria-label={`Follow ${p.author.name}`} onClick={() => void follow(p.author.handle)}>Follow</button>
          </li>
        ))}
      </ul>
      <p class="soc-next"><a class="soc-btn" href="#/">See everyone's laps</a> <a class="soc-btn" href={to.search('')}>Find a driver</a></p>
    </>
  )
}

/** Nobody has shared anything: the ways to a first lap. The first two are the buttons of the drop screen above. */
function NoLaps() {
  const press = (id: string) => () => document.getElementById(id)?.click()
  return (
    <>
      <p>No laps here yet. Yours can be the first: choose a recording, and its fastest lap is ready to share.</p>
      {document.getElementById('drop') ? (
        <p class="soc-next"><button type="button" class="primary" onClick={shareALap}>Share a lap…</button> <button type="button" onClick={press('demo')}>Try the demo</button> <a class="soc-btn" href={to.search('')}>Find a driver</a></p>
      ) : <p class="soc-next"><a class="soc-btn primary" href="#/analyse">Back to the open recording</a></p>}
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
  const [turn, setTurn] = useState(0), [follows, setFollows] = useState(0)   // refreshed; someone followed from here
  const list = useRef<FeedHandle>({})
  const kept = useMemo(() => homeList(here), [here, follows])
  // What stands beside the laps may be of one that is gone: it is asked for again, and its last answer not shown (WEB-138).
  const [went, go] = useState(0)
  useLayoutEffect(() => onGone(() => go((n) => n + 1)), [])
  return (
    <div class="soc-home">
      <header class="soc-head">
        <Open />
        <div class="soc-first">
          <Heading title="" class="soc-top">Laps</Heading>
          <button type="button" class="soc-act soc-again" title="Refresh (R)" aria-label="Refresh" aria-keyshortcuts="R" onClick={() => list.current.refresh?.()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4.5v4.9h-4.9" /></svg></button>
          <span class="note"><button type="button" class="link soc-file" onClick={shareALap}>Share a lap…</button> <button type="button" class="link soc-file" onClick={chooseLapFile}>Open a lap file…</button></span>
        </div>
        {/* Short, and each sentence a block of its own: the largest text of Home is its LCP, and the drop screen's is painted first (WEB-136). */}
        <p class="note soc-what"><span>Samples by invented drivers, and the laps you share.</span> <span class="wide">All of it stays in this browser.</span></p>
        <div class="soc-bar1">
          <nav class="soc-filter" aria-label="Whose laps">
            <a href={to.home('everyone', q)} aria-current={scope === 'everyone' ? 'page' : undefined}>Everyone</a>
            <a href={to.home('following', q)} aria-current={scope === 'following' ? 'page' : undefined}>Following</a>
            <a class="soc-watch-all" href="#/watch" title="These laps full screen, one after another" onClick={() => list.current.watch?.()}>Watch</a>
          </nav>
          <button type="button" aria-expanded={open || !!q} aria-controls="soc-filters" disabled={!!q} onClick={() => setOpen(!open)}>Filters</button>
          <form role="search" onSubmit={(e) => { e.preventDefault(); location.hash = to.search(String(new FormData(e.currentTarget).get('q')).trim()) }}>
            <input type="search" name="q" aria-label="Search drivers and tracks" placeholder="Find a driver or a track" autocomplete="off" />
          </form>
        </div>
        {open || q ? <Filtered scope={scope} f={f} /> : null}
      </header>
      {phone.matches ? null : <Records key={went} turn={turn} />}
      <section class="soc-feed" aria-label="Laps">
        <FeedList key={`${here} ${follows}`} kept={kept} where={scope === 'following' ? scope : 'feed'} handle={list.current} newest={f.sort !== 'pace'} onRefresh={() => setTurn((n) => n + 1)}
          load={async (c) => { if (scope === 'following') await followed(); return api.feed(c, { ...queryOf(f, Date.now()), scope }) }}
          empty={q ? <><p>No laps like that.</p><p class="soc-next"><a class="soc-btn" href={to.home(scope)}>Clear the filters</a></p></>
            : scope === 'following' ? <WhoToFollow key={went} onFollow={() => { setFollows(follows + 1); document.querySelector<HTMLElement>('.soc-head h2')?.focus({ preventScroll: true }) }} /> : <NoLaps />}
          end={<><p>{q ? 'Every lap like that.' : scope === 'following' ? 'Every lap of the drivers you follow.' : 'Every lap there is.'}</p>
            <button type="button" onClick={() => { scrollTo(0, 0); document.querySelector<HTMLElement>('.soc-head h2')?.focus({ preventScroll: true }) }}>Back to the top</button></>} />
      </section>
    </div>
  )
}
