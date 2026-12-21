// The social pages' root (WEB-98): the hash decides which one; under Analyse it renders nothing.

import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { Feed } from './Feed'
import { LapPage } from './LapPage'
import { Me, Profile } from './Profile'
import { parseRoute, type Route } from './routes'
import { TrackView, Tracks } from './TrackPage'
import { Failed } from './ui'

function page(r: Route) {
  switch (r.page) {
    case 'analyse': return null
    case 'home': return <Feed key={r.scope} scope={r.scope} />
    case 'lap': return <LapPage key={r.id} id={r.id} vs={r.vs} />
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
      if (!(a.page === 'lap' && b.page === 'lap' && a.id === b.id)) scrollTo(0, 0)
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
