// Home (WEB-98, WEB-213): laps from everyone or from the drivers I follow, newest first, and comparisons; a column of pictures with, on a
// wide window, me, what to beat this week and the rivals beside it. Search and filters are two icons.

import { trackNames } from '../boards/names'
import { gently } from '../kit/theme'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useStore } from '../app/store'
import { collection } from '../community/store'
import { useLive } from '../community/use'
import { Empty, Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import type { Card } from '../store/card'
import { LAST, lasts } from '../reviews/last'
import { api } from './api'
import type { FeedScope } from './contracts'
import { WHEN, onlyCompared, queryOf, readFilters, writeFilters, type FilterName, type Filters } from './filters'
import { FeedList, type FeedHandle } from './FeedList'
import { followed, given, homeList } from './kept'
import { hasRecordings } from './hasRecordings'
import { shareALap } from './shareALap'
import { onGone } from './gone'
import { to } from './routes'
import { Heading, Later, useAsync } from './ui'
import { who as askWho, type Who } from './who'
// After those of the parts it is made of: a rule here that is as strong as theirs has to come later.
import './feed.css'

const wide = matchMedia('(min-width: 1264px)')
const aside = () => import('./Aside'), lastSaid = () => import('../reviews/LastSaid'), dueLine = () => import('../drivers/DueLine'), aDay = () => import('../days/Line'), waits = () => import('../friends/Waiting'), compared = () => import('./Comparisons'), nobody = () => import('./NobodyYet'), own = () => import('./OwnRecordings').then((m) => ({ default: m.LastSession })), hot = () => import('../stories/StoryRow')

/** A friend's lap that waits. Without a letter of theirs none does, and most have none: what it takes to say so is not fetched then (SRV-38). */
const CARDS = 'session-cards'   // store/card.ts, which the first screen does not fetch for its name
const LETTERS = 'friend-letters'   // friends/letters.ts, which is part of that
function Waits() {
  const any = useLive(() => collection(LETTERS).list(), [], [LETTERS]).data?.length
  return any ? <Later quiet load={waits} with={{}} /> : null
}

/** With a recording open: the way back to it. */
function Open() {
  const s = useStore((x) => x.session)
  return s ? <a class="fd-open" href="#/analyse"><Icon name="gauge" size={20} /><span><b>{s.track.name ?? s.name}</b> is open</span><Icon name="caret-right" size={16} /></a> : null
}

/** What is kept for the next session: every pupil kept a corner and looked for it here in vain (SRV-104). Not what the app itself suggested on opening a recording. Online a card is the person's by its shelf (online/card.ts). */
function Kept({ me }: { me: string }) {
  const by = import.meta.env.VITE_ONLINE ? 'me' : me, c = useLive(() => collection<Card>(CARDS).list(), [], [CARDS]).data?.map((k) => ({ ...k, corners: k.corners.filter((n) => !n.auto).sort((a, b) => b.at - a.at) /* what was put there last is for next time: C4, done with for two weeks, stood before it with the words of a rainy day */ })).filter((k) => k.by === by && k.corners.length).sort((a, b) => b.at - a.at)[0]
  // One corner, one line: what is said of it last stands over this (LastSaid.tsx). And what was put there since one drove is for next time, not all that is on the card still: "C6, C2, C4" was read as three things to do.
  const news = useLive(() => lasts.list(), [], [LAST]).data?.sort((a, b) => b.at - a.at), top = news?.[0], drove = news?.find((x) => x.id === 'last')?.at ?? 0, put = c?.corners.filter((k) => k.at > drove) ?? [], to_ = (put.length ? put : c?.corners ?? []).filter((k) => !top || k.n !== top.n || k.at > top.at)
  // With a helmet on, what it says and not only where (SRV-101).
  const said = to_.find((k) => k.words) ?? to_.find((k) => k.tip)
  return <>{import.meta.env.VITE_ONLINE && me !== 'me' && hasRecordings() ? <Later quiet load={lastSaid} with={{ kept: c?.corners[0]?.at ?? 0 }} /> : null}{c && to_.length ? <a class="fd-open" href={to.card(c.name)}><Icon name="steering-wheel" size={20} /><span class="fd-kept"><span><b>{to_.map((k) => `C${k.n}`).join(', ')}</b> for your next session at {c.name}</span>{said ? <small>{to_.length > 1 ? `C${said.n}: ` : ''}{said.words ?? said.tip}</small> : null}</span><Icon name="caret-right" size={16} /></a> : null}</>
}

/** The filters in use, each taken away by a tap. */
function InUse(props: { f: Filters; scope: FeedScope }) {
  const { f } = props, tracks = useAsync(() => trackNames(), [], 'still')
  const words: Record<FilterName, (v: string) => string> = { track: (v) => tracks.data?.find((t) => t.id === v)?.name ?? '…', class: (v) => v, cond: (v) => v, when: (v) => WHEN.find((w) => w[0] === v)![1], video: () => 'Has video', sort: () => 'Nearest the record' }
  return (
    <div class="k-chips fd-inuse">
      {(Object.keys(f) as FilterName[]).map((k) => <a key={k} class="k-chip" href={to.home(props.scope, writeFilters({ ...f, [k]: '' }))} aria-label={`Without ${words[k](f[k]!)}`}>{words[k](f[k]!)}<Icon name="x" size={14} /></a>)}
    </div>
  )
}

/** The last answer, for Back: the first frame has the buttons it had. */
let last: Who | null = null

export function Feed(props: { scope: FeedScope; q?: string }) {
  const { scope } = props, pairs = scope === 'everyone' && onlyCompared(props.q)
  const f = readFilters(props.q), q = writeFilters(f), here = to.home(scope, q)
  const [turn, setTurn] = useState(0), [follows, setFollows] = useState(0)   // refreshed; someone followed from here
  const [who, setWho] = useState(last), [big, setBig] = useState(wide.matches)
  const list = useRef<FeedHandle>({})
  const kept = useMemo(() => homeList(here), [here, follows])
  // What stands beside the laps may be of one that is gone: it is asked for again (WEB-138).
  const [went, go] = useState(0)
  useLayoutEffect(() => onGone(() => go((n) => n + 1)), [])
  useEffect(() => { askWho().then((w) => setWho((last = w)), () => {}) }, [went, turn])
  useEffect(() => { const on = () => setBig(wide.matches); wide.addEventListener('change', on); return () => wide.removeEventListener('change', on) }, [])
  const filter = () => void import('./FilterSheet').then((m) => m.openFilters(scope, f, () => list.current.refresh?.()))
  const tab = pairs ? 'pairs' : scope
  return (
    <div class="fd">
      <div class="fd-main">
        <Heading title="" class="soc-sr">Home</Heading>
        {/* It stands beside the laps, and came after all of them: 21 presses backwards (SRV-105). */}
        {big && document.documentElement.dataset.mine === undefined ? <button type="button" class="nav-skip" onClick={() => document.querySelector<HTMLElement>('.fd-aside .pitch .k-btn')?.focus()}>See one, or add your video</button> : null}
        <div class="fd-hot"><Later quiet load={hot} with={{}} /></div>
        {hasRecordings() ? <div class="fd-own"><Later quiet load={own} with={{ none: <Open /> }} /></div> : <Open />}
        {import.meta.env.VITE_ONLINE && who?.me ? <Later quiet load={dueLine} with={{ after: undefined }} /> : null}
        <Waits />
        {who ? <Kept me={who.me ?? 'me'} /> : null}
        {who?.me ? <Later quiet load={aDay} with={{ home: true }} /> : null}
        <div class="fd-bar" onClick={(e) => { if ((e.target as Element).closest('.k-tabs [aria-current]')) { scrollTo({ top: 0, behavior: gently() }); list.current.refresh?.() } }}>
          <Segmented look="tabs" label="What to show" value={tab} options={[
            { value: 'everyone', label: 'For you', href: to.home('everyone', q) }, { value: 'following', label: 'Following', href: to.home('following', q) }, { value: 'pairs', label: 'Comparisons', href: '#/?show=compared' }]} />
          <a class="k-icon-btn" href={to.search('')} aria-label="Search" title="Search"><Icon name="magnifying-glass" /></a>
          <button type="button" class={`k-icon-btn fd-filter ${q ? 'on' : ''}`} aria-label={q ? 'Filters, some in use' : 'Filters'} title="Filters" aria-haspopup="dialog" onClick={filter}><Icon name="sliders-horizontal" /></button>
        </div>
        {q && !pairs ? <InUse f={f} scope={scope} /> : null}
        {pairs ? <Later key="pairs" load={compared} with={{ who }} /> : (
          <section class="fd-feed" aria-label="Laps">
            <FeedList key={`${here} ${follows}`} kept={kept} where={scope === 'following' ? scope : 'feed'} handle={list.current} newest={f.sort !== 'pace'} whole={!q} who={who} onRefresh={() => setTurn((n) => n + 1)}
              besides={f.sort === 'pace' || f.video ? undefined : (until) => import('../community/cards/home').then((m) => m.besides({ ...queryOf(f, Date.now()), scope }, !q && scope === 'everyone', until))}
              load={async (c) => { if (scope === 'following') await followed(); const ask = () => api.feed(c, { ...queryOf(f, Date.now()), scope }); return c === null && here === '#/' ? given('feed', ask) : ask() }}
              empty={q ? <Empty title="No laps like that" icon="sliders-horizontal" action={{ label: 'Clear the filters', href: to.home(scope) }} />
                : scope === 'following' ? <Later key={went} load={nobody} with={{ onFollow: () => setFollows((n) => n + 1) }} />
                : <Empty title="The track is yours" line="The first lap here can be your own." action={{ label: 'Post a lap', onClick: shareALap }} />}
              end={<><Icon name="flag-checkered" size={28} /><p class="k-meta">You're all caught up</p><button type="button" class="k-btn small" onClick={() => scrollTo({ top: 0, behavior: gently() })}>Back to the top</button></>} />
          </section>
        )}
      </div>
      {big ? <Later key={went} quiet load={aside} with={{ turn }} /> : null}
    </div>
  )
}
