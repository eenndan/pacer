// The social pages' root (WEB-98): the hash decides which one; under Analyse it renders nothing.

import { render } from 'preact'
import { useEffect, useLayoutEffect, useState } from 'preact/hooks'
import { api } from './api'
import { Feed } from './Feed'
import { onGone } from './gone'
import { LapPage } from './LapPage'
import { breath } from './localApi'
import { parseRoute, type Route } from './routes'
import { Failed, Later, day } from './ui'
import { askUnread } from './unread'

const profile = () => import('./Profile'), me = () => profile().then((m) => ({ default: m.Me })), session = () => import('./SessionPage')
const track = () => import('./TrackPage'), tracks = () => track().then((m) => ({ default: m.Tracks })), explore = () => import('./Explore'), versus = () => import('./Versus'), watch = () => import('./Watch')
const learn = () => import('./LearnLap'), club = () => import('./Clubs'), clubs = () => club().then((m) => ({ default: m.Clubs })), challenge = () => import('./Challenges'), challenges = () => challenge().then((m) => ({ default: m.Challenges }))
const library = () => import('./Library'), mine = () => import('./MineCompare')
const study = () => import('./Study'), records = () => import('./Records'), search = () => import('./Search'), activity = () => import('./Activity')

function page(r: Route) {
  switch (r.page) {
    case 'analyse': return null
    case 'home': return <Feed key={r.scope} scope={r.scope} q={r.q} />
    case 'search': return <Later key="search" load={search} with={{ q: r.q }} />
    case 'activity': return <Later key="activity" load={activity} with={{}} />
    case 'lap': return <LapPage key={r.id} id={r.id} vs={r.vs} />
    case 'study': return <Later key={`study ${r.id}`} load={study} with={{ id: r.id, vs: r.vs }} />
    case 'learn': return <Later key={`learn ${r.id}`} load={learn} with={{ id: r.id, vs: r.vs, q: r.q }} />
    case 'records': return <Later key="records" load={records} with={{}} />
    case 'explore': return <Later key="explore" load={explore} with={{}} />
    case 'clubs': return <Later key="clubs" load={clubs} with={{}} />
    case 'club': return <Later key={`club ${r.id}`} load={club} with={{ id: r.id, q: r.q }} />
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
    case 'lost': return <Failed line="There is no page at this address." />
  }
}

/** Pages with laps and nothing half written, made anew when another tab took one from the reader; Home and Watch see to their own. */
const ANEW = /^(lap|study|learn|session|track|user|records|explore|search|activity|vs)$/

function SocialApp() {
  const [hash, set] = useState(location.hash)
  // Before the page's own effects: an address it gives itself as it opens (Watch, by replaceState) is not another page (WEB-135).
  useLayoutEffect(() => {
    const on = () => {
      if (location.hash === hash) return
      const a = parseRoute(location.hash), b = parseRoute(hash)
      // A new page starts at its top; Home puts itself back where it was (FeedList.tsx), and stays put
      // under a filter, as a lap does under another to compare it with.
      const same = a.page === b.page && (a.page === 'home' ? a.scope === (b as typeof a).scope : 'id' in a ? a.id === (b as typeof a).id : 'handle' in a ? a.handle === (b as typeof a).handle : a.page === 'search' || a.page === 'me' || a.page === 'mine')
      if (!same) scrollTo(0, 0)
      set(location.hash)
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
  const [turn, anew] = useState(0)
  useEffect(() => onGone(async (_, here) => {
    const r = parseRoute(location.hash)
    if (here || !(ANEW.test(r.page) || (r.page === 'me' && r.tab === 'saved'))) return
    // A lap's own page, where a comment may be half written, only if it is that lap.
    if ('id' in r && r.page !== 'track' && await api.post(r.id!).then(() => true, () => false)) return
    anew((n) => n + 1)
  }), [])
  const p = page(parseRoute(hash))
  return p && <main class="soc" key={turn}>{p}</main>
}

let mounted = false
export function mountSocial(el: HTMLElement): void {
  if (mounted) return
  mounted = true
  // Read, made and asked for in tasks of their own (WEB-138): in one, a slow phone's cold start was held for 60 ms and more.
  void breath().then(() => {
    el.textContent = ''
    render(<SocialApp />, el)
    return breath()
  }).then(() => day(0))
  // Once the page has long been there (WEB-134).
  setTimeout(() => void import('./inOut').then((m) => m.sweep()).catch(() => {}), 10_000)
}
