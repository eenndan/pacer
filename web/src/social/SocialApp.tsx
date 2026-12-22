// The social pages' root (WEB-98): the hash decides which one; under Analyse it renders nothing.

import { type ComponentType, render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Feed } from './Feed'
import { LapPage } from './LapPage'
import { parseRoute, type Route } from './routes'
import { Failed } from './ui'
import { askUnread } from './unread'

/** A page in a chunk of its own, fetched when it is opened. */
function Later<P extends object>(props: { load: () => Promise<{ default: ComponentType<P> }>; with: P }) {
  const [P, set] = useState<ComponentType<P> | null>(null)
  const [error, say] = useState(false)
  useEffect(() => { props.load().then((m) => set(() => m.default), (e) => { console.error(e); say(true) }) }, [])
  if (error) return <Failed line="This page didn't load — check the connection and try again." />
  return P ? <P {...props.with} /> : <div class="soc-skel head" aria-busy="true" aria-label="Loading" />
}
const profile = () => import('./Profile'), me = () => profile().then((m) => ({ default: m.Me })), session = () => import('./SessionPage')
const track = () => import('./TrackPage'), tracks = () => track().then((m) => ({ default: m.Tracks })), explore = () => import('./Explore'), versus = () => import('./Versus')
const study = () => import('./Study'), records = () => import('./Records'), search = () => import('./Search'), activity = () => import('./Activity')

function page(r: Route) {
  switch (r.page) {
    case 'analyse': return null
    case 'home': return <Feed key={r.scope} scope={r.scope} q={r.q} />
    case 'search': return <Later key="search" load={search} with={{ q: r.q }} />
    case 'activity': return <Later key="activity" load={activity} with={{}} />
    case 'lap': return <LapPage key={r.id} id={r.id} vs={r.vs} />
    case 'study': return <Later key={`study ${r.id}`} load={study} with={{ id: r.id, vs: r.vs }} />
    case 'records': return <Later key="records" load={records} with={{}} />
    case 'explore': return <Later key="explore" load={explore} with={{}} />
    case 'vs': return <Later key="vs" load={versus} with={{ a: r.a, b: r.b }} />
    case 'tracks': return <Later key="tracks" load={tracks} with={{}} />
    case 'track': return <Later key={`track ${r.id}`} load={track} with={{ id: r.id, q: r.q }} />
    case 'session': return <Later key={`session ${r.id}`} load={session} with={{ id: r.id }} />
    case 'user': return <Later key={r.handle} load={profile} with={{ handle: r.handle }} />
    case 'me': return <Later key="me" load={me} with={{ saved: !!r.saved }} />
    case 'lost': return <Failed line="There is no page at this address." />
  }
}

function SocialApp() {
  const [hash, set] = useState(location.hash)
  useEffect(() => {
    const on = () => {
      if (location.hash === hash) return
      const a = parseRoute(location.hash), b = parseRoute(hash)
      // A new page starts at its top; Home puts itself back where it was (ui.tsx LapList), and stays put
      // under a filter, as a lap does under another to compare it with.
      const same = a.page === b.page && (a.page === 'home' ? a.scope === (b as typeof a).scope : 'id' in a ? a.id === (b as typeof a).id : a.page === 'search' || a.page === 'me')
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
  const p = page(parseRoute(hash))
  return p && <main class="soc">{p}</main>
}

let mounted = false
export function mountSocial(el: HTMLElement): void {
  if (mounted) return
  mounted = true
  el.textContent = ''
  render(<SocialApp />, el)
}
