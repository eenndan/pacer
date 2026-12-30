// The social pages' root (WEB-98): the hash decides which one; under Analyse it renders nothing.

import { Fragment, render } from 'preact'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { Feed } from './Feed'
import { api } from './api'
import { breath, type LocalApi } from './localApi'
import { Empty, Segmented } from '../kit/controls'
import { pageAt } from '../pages'
import { sayWhenFull } from './fullField'
import { clubFirst } from './clubFirst'
import { ClubName } from './ClubName'
import { askEarly, askMine, knownLap, mineIs, sooner } from './kept'
import { onLapLink, stayed, turnPage } from './openLap'
import { parseRoute, to, type Route } from './routes'
import { queryOf, readFilters } from './filters'
import { Heading, Later, day } from './ui'
import { askUnread } from './unread'
import { firstLap, warmPosters } from '../world/poster'
// The ground under every canvas: Home's puzzle has two a moment after the first screen, and each of the largest pages draws on it.
export { context2d } from '../app/canvas'
export { inkOf } from '../app/ink'

const profile = () => import('./Profile'), me = () => profile().then((m) => ({ default: m.Me })), session = () => import('./SessionPage')
const track = () => import('./TrackPage'), tracks = () => track().then((m) => ({ default: m.Tracks })), explore = () => import('./Explore'), versus = () => import('./Versus'), watch = () => import('./Watch')
const learn = () => import('./LearnLap'), club = () => import('./Clubs'), clubs = () => club().then((m) => ({ default: m.Clubs })), challenge = () => import('./Challenges'), challenges = () => challenge().then((m) => ({ default: m.Challenges }))
const library = () => import('./Library'), mine = () => import('./MineCompare')
const lap = () => import('./LapPage'), records = () => import('./Records'), search = () => import('./Search'), activity = () => import('./Activity')

const Lost = () => <><Heading title="Off the track" class="soc-sr" /><Empty title="Off the track" line="There is no page at this address." action={{ label: 'Back to Home', href: '#/' }} /></>

function page(r: Route) {
  switch (r.page) {
    case 'analyse': return null
    case 'home': return <Feed key={r.scope} scope={r.scope} q={r.q} />
    case 'search': return <Later key="search" load={search} with={{ q: r.q }} />
    case 'activity': return <Later key="activity" load={activity} with={{}} />
    case 'lap': return <Later key={`lap ${r.id}`} load={lap} with={{ id: r.id, vs: r.vs }} />
    case 'study': return <Later key={`study ${r.id}`} load={lap} with={{ id: r.id, vs: r.vs, deep: true }} />
    case 'learn': return <Later key={`learn ${r.id}`} load={learn} with={{ id: r.id, vs: r.vs, q: r.q }} />
    case 'records': return <Later key="records" load={records} with={{}} />
    case 'explore': return <Later key="explore" load={explore} with={{}} />
    case 'clubs': return <Later key="clubs" load={clubs} with={{}} />
    case 'club': return <Later key={`club ${r.id}`} load={club} with={{ id: r.id, q: r.q }} hold={<ClubName id={r.id} />} />
    case 'challenges': return <Later key="challenges" load={challenges} with={{}} />
    case 'challenge': return <Later key={`challenge ${r.id}`} load={challenge} with={{ id: r.id, q: r.q }} />
    case 'watch': return <Later key={`watch ${r.id}`} load={watch} with={{ id: r.id }} />
    case 'vs': return <Later key="vs" load={versus} with={{ a: r.a, b: r.b }} />
    case 'tracks': return <Later key="tracks" load={tracks} with={{}} />
    case 'track': return <Later key={`track ${r.id}`} load={track} with={{ id: r.id, q: r.q }} />
    case 'session': return <Later key={`session ${r.id}`} load={session} with={{ id: r.id }} />
    case 'user': return <Later key={r.handle} load={profile} with={{ handle: r.handle, tab: r.tab }} />
    case 'me': return <Later key="me" load={me} with={{ tab: r.tab }} />
    case 'library': return <Later key="library" load={library} with={{}} />
    case 'mine': return <Later key="mine" load={mine} with={{ a: r.a, b: r.b }} />
    case 'more': {
      const p = pageAt(r.path, r.args)
      return p ? <Later key={p.same?.(r.args) ?? `${r.path} ${r.args.join('/')}`} load={p.load} with={{ args: r.args, q: r.q }} /> : <Lost />
    }
    case 'lost': return <Lost />
  }
}

const samePage = (a: Extract<Route, { page: 'more' }>, b: typeof a) => a.path === b.path && (pageAt(a.path, a.args)?.same?.(a.args) ?? a.args.join('/')) === (pageAt(b.path, b.args)?.same?.(b.args) ?? b.args.join('/'))

/** The parts of Explore, each a page (WEB-203). */
/** Explore's own two are told apart by what follows its `?` (Explore.tsx, WEB-216). */
const EXPLORE: Record<string, string> = { explore: 'Laps', tracks: 'Tracks', records: 'Records', 'explore?drivers': 'Drivers', clubs: 'Clubs', challenges: 'Challenges' }
const TABS = Object.entries(EXPLORE).map(([value, label]) => ({ value, label, href: `#/${value}` }))

/** A page that opened without taking the focus: its heading gets it once it is there, unless the reader has put it elsewhere (WEB-230). */
let landing: MutationObserver | undefined, landed: ReturnType<typeof setTimeout> | undefined
function land(): void {
  dispatchEvent(new Event('pacer:turned'))   // keepPlace.ts leaves it to this
  landing?.disconnect()
  clearTimeout(landed)   // it holds the page left
  // Whether one is in sight is asked only when there is another heading than before: each asking lays the page out, and a page coming in is written to a hundred times (SRV-45).
  let all: HTMLElement[] = []
  const heads = () => [...document.querySelectorAll<HTMLElement>('main.soc h1')], find = () => (all = heads()).find((h) => h.checkVisibility()), at = location.hash, from = document.activeElement, old = find()
  let ours: Element | null = null
  const seek = (): void => {
    const now = document.activeElement
    if (location.hash !== at || (now && now !== document.body && now !== from && now !== ours)) return void landing?.disconnect()
    const is = heads()
    if (ours && is.length === all.length && is.every((h, i) => h === all[i])) return
    const h = find()
    if (!h || h === old || h === now) return      // still watched: a page may draw its head again with its data
    if (!h.hasAttribute('tabindex')) h.tabIndex = -1
    h.focus({ preventScroll: true })
    if (document.activeElement === h) ours = h   // under a sheet that is still going it takes none: again then (SRV-105)
  }
  const mo = (landing = new MutationObserver(() => requestAnimationFrame(seek)))
  mo.observe(document.body, { childList: true, subtree: true })
  landed = setTimeout(() => mo.disconnect(), 5000)
}

function SocialApp() {
  const [hash, set] = useState(location.hash)
  /** Pulled down at its top (touch.ts), or the line is back: the page is made anew, and asks again. By the address of now: Watch gives itself that of each lap, and began with its first again. */
  const [turn, more] = useState(0)
  useEffect(() => { const on = () => { set(location.hash); more((n) => n + 1) }; addEventListener('pacer:again', on); return () => removeEventListener('pacer:again', on) }, [])
  // Before the page's own effects: an address it gives itself as it opens (Watch, by replaceState) is not another page (WEB-135).
  useLayoutEffect(() => {
    const on = () => {
      if (location.hash === hash) return
      const a = parseRoute(location.hash), b = parseRoute(hash)
      // A new page starts at its top; Home puts itself back where it was (FeedList.tsx), and stays put
      // under a filter, as a lap does under another to compare it with.
      const same = a.page === b.page && (a.page === 'more' ? samePage(a, b as typeof a) : a.page === 'home' ? a.scope === (b as typeof a).scope : 'id' in a ? a.id === (b as typeof a).id : 'handle' in a ? a.handle === (b as typeof a).handle : a.page === 'search' || a.page === 'me' || a.page === 'mine')
      const show = () => set(location.hash)
      if (same) { if (b.page === 'more' && matchMedia('(max-width: 767px)').matches) land(); if (b.page === 'study') stayed(); show() }   // a conversation opened from the list, which goes
      else {
        land()
        turnPage(b.page === 'lap' ? b.id : null, a.page === 'home', show)
      }
    }
    addEventListener('hashchange', on)
    on()
    return () => removeEventListener('hashchange', on)
  }, [hash])
  // What is new for the user: asked after each page, and each minute one is looked at.
  useEffect(() => {
    if (parseRoute(hash).page === 'activity' || parseRoute(hash).page === 'analyse') return
    askUnread()
    const t = setInterval(askUnread, 60_000)
    return () => clearInterval(t)
  }, [hash])
  const p = page(parseRoute(hash))
  const { page: on } = parseRoute(hash), at = on === 'explore' && hash.endsWith('?drivers') ? 'explore?drivers' : on
  return p && <main class="soc" onClick={onLapLink}>{at in EXPLORE ? <Segmented look="tabs" class="soc-tabs" label="Explore" value={at} options={TABS} /> : null}<Fragment key={turn}>{p}</Fragment></main>
}

/** Before the navigation asks for the page: what Home's first screen will want, in one go; of any other page its own files, which on a slow line came more than a second later (SRV-92). */
export function warm(home: boolean): void {
  if (!home) {
    ahead(location.hash)
    requestAnimationFrame(() => setTimeout(() => day(0)))   // the first date a browser writes costs: after a picture of the page, and while its files are on their way
    return
  }
  void import('../stories/StoryRow').catch(() => {})
  void import('../community/cards/home').catch(() => {})
  void import('../watch/begin').catch(() => {})   // the first film's address waits for it (SRV-92)
  // The laps are read and made while the navigation is still coming in, and the first picture with them (WEB-267).
  warmPosters()
  if (!import.meta.env.VITE_ONLINE) (api as LocalApi).first = firstLap
  void api.me().then((u) => mineIs(u?.handle), () => {})
  if (/^(#\/)?$/.test(location.hash)) sooner('feed', () => api.feed(null, { ...queryOf(readFilters(''), Date.now()), scope: 'everyone' }))   // Home asks the very same
}
/** The page of an address: its files, and what it will ask. */
function ahead(hash: string): void {
  const r = parseRoute(hash), laps = r.page === 'lap' || r.page === 'watch' ? [r.id] : r.page === 'more' && r.path === 'compare' ? r.args : []
  // Before its files: they are a hundred, and the question stood behind them all.
  // Not for a part of the page one is on: nobody takes it there, and the next to open the club was given what was before they joined.
  const on = mounted && parseRoute(location.hash)
  if (r.page === 'club' && r.id !== 'new' && !(on && on.page === 'club' && on.id === r.id)) sooner(`club ${r.id}`, () => clubFirst(r.id), mounted ? 15_000 : 60_000)
  void (page(r) as { props: { load?: () => Promise<unknown> } } | null)?.props.load?.().catch(() => {})
  for (const id of laps) if (id) askEarly(id)
  // Two laps of a track one stands at: its outline is not a round of its own.
  const at = r.page === 'more' && laps.flatMap((id) => (id && knownLap(id)) || []).at(0)?.track.id
  if (at) sooner(`track ${at}`, () => api.track(at))
  if (r.page === 'me') { askMine(); if (!r.tab) void tracksOfMine().catch(() => {}) }
}
const tracksOfMine = () => import('./MyTracks')
// SRV-96: at the press that leads there, and not once the page left is gone from the screen and the next one stands: a tenth of a second for a link, and four for a picture, which waits for a second tap. A finger that scrolls
// is taken away by the browser before it comes up.
addEventListener('pointerup', (e) => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return
  const href = e.target.closest('a[href^="#/"]')?.getAttribute('href') ?? '', lap = href ? '' : e.target.closest('.k-media-hit')?.closest<HTMLElement>('[data-lap]')?.dataset.lap
  if (href && href !== location.hash) ahead(href)
  else if (lap) ahead(to.lap(lap))
}, { passive: true, capture: true })
let mounted = false
export function mountSocial(el: HTMLElement): void {
  if (mounted) return
  mounted = true
  sayWhenFull()
  // Read, made and asked for in tasks of their own (WEB-138): in one, a slow phone's cold start was held for 60 ms and more.
  void breath().then(() => {
    el.textContent = ''
    render(<SocialApp />, el)
    return breath()
  }).then(() => later())
  // Once the page has long been there (WEB-134): counted from when nothing of it loads any more, which on a slow computer is more than 10 s after
  // this (WEB-280). What never comes in holds it up for a minute.
  const from = performance.now(), later = (): void => {
    if (el.querySelector('[aria-busy=true]') && performance.now() - from < 60_000) setTimeout(later, 1000)
    else {
      day(0)   // the first date costs; by now a worker has had it (world/poster.worker.ts, SRV-100)
      setTimeout(() => void import('./inOut').then((m) => m.sweep()).catch(() => {}), 10_000)
    }
  }
}
