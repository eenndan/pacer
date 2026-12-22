// The social pages' root (WEB-98): the hash decides which one; under Analyse it renders nothing.

import { type ComponentType, render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Feed } from './Feed'
import { LapPage } from './LapPage'
import { Me, Profile } from './Profile'
import { parseRoute, type Route } from './routes'
import { TrackView, Tracks } from './TrackPage'
import { Failed } from './ui'

/** A page in a chunk of its own, fetched when it is opened. */
function Later<P extends object>(props: { load: () => Promise<{ default: ComponentType<P> }>; with: P }) {
  const [P, set] = useState<ComponentType<P> | null>(null)
  const [error, say] = useState(false)
  useEffect(() => { props.load().then((m) => set(() => m.default), (e) => { console.error(e); say(true) }) }, [])
  if (error) return <Failed line="This page didn't load — check the connection and try again." />
  return P ? <P {...props.with} /> : <div class="soc-skel head" aria-busy="true" aria-label="Loading" />
}
const study = () => import('./Study'), records = () => import('./Records')

function page(r: Route) {
  switch (r.page) {
    case 'analyse': return null
    case 'home': return <Feed key={r.scope} scope={r.scope} />
    case 'lap': return <LapPage key={r.id} id={r.id} vs={r.vs} />
    case 'study': return <Later key={r.id} load={study} with={{ id: r.id, vs: r.vs }} />
    case 'records': return <Later key="records" load={records} with={{}} />
    case 'tracks': return <Tracks />
    case 'track': return <TrackView key={r.id} id={r.id} />
    case 'user': return <Profile key={r.handle} handle={r.handle} />
    case 'me': return <Me />
    case 'lost': return <Failed line="There is no page at this address." />
  }
}

function SocialApp() {
  const [hash, set] = useState(location.hash)
  useEffect(() => {
    const on = () => {
      if (location.hash === hash) return
      const a = parseRoute(location.hash), b = parseRoute(hash)
      // A new page starts at its top; Home puts itself back where it was (ui.tsx LapList).
      if (!((a.page === 'lap' || a.page === 'study') && a.page === b.page && a.id === (b as typeof a).id)) scrollTo(0, 0)
      set(location.hash)
    }
    addEventListener('hashchange', on)
    on()
    return () => removeEventListener('hashchange', on)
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
