// WEB-98: the way between the analysis app and the social pages. boot.ts fetches this chunk on idle,
// after the drop screen is interactive, and evaluating it is all it takes: it adds the navigation,
// follows the hash, and fetches the pages (SocialApp) or the share sheet only when they are asked
// for. The analysis app is hidden under a social page, never unmounted: an open session, a running
// scan or export carries on, and Analyse comes back to it.

import './nav.css'
import type { Session } from '../contracts'
import { store } from '../app/store'
import { onShared, trackOf } from './mine'
import { parseRoute, to } from './routes'

const app = document.getElementById('app')!
const phone = matchMedia('(max-width: 700px)')
const title = document.title

const nav = document.createElement('nav')
nav.id = 'nav'
nav.setAttribute('aria-label', 'Main')
const link = (href: string, text: string): HTMLAnchorElement => {
  const a = document.createElement('a')
  a.href = href
  a.textContent = text
  return a
}
const home = link('#/', 'Home')
const tracks = link('#/tracks', 'Tracks')
const analyse = link('#/analyse', 'Analyse')
const me = link('#/me', 'Me')
const share = document.createElement('button')
share.type = 'button'
share.textContent = 'Share lap…'
// WEB-100: the open recording's track, once a lap of it was shared there.
const others = link('', 'See others on this track')
others.className = 'others'
nav.append(home, tracks, analyse, me, others, share)

const social = document.createElement('div')
social.id = 'social'
app.after(social)

const loadPages = () => import('./SocialApp')
let shown = false
/** The session whose track `others` leads to. */
let at: Session | null = null
function locate(): void {
  const s = store.get().session
  if (s) void trackOf(s).then((id) => {
    if (!id || store.get().session !== s) return
    at = s
    others.href = to.track(id)
    sync()
  })
}
onShared(locate)

function sync(): void {
  const page = parseRoute(location.hash).page
  const was = shown
  shown = page !== 'analyse'
  document.body.classList.toggle('social', shown)
  for (const [a, on] of [[home, page === 'home'], [tracks, page === 'tracks'], [analyse, !shown], [me, page === 'me']] as const) {
    if (on) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  const s = store.get().session
  others.hidden = shown || !s || at !== s
  share.hidden = shown || !s || !!s.videoOnly || !s.laps.some((l) => l.valid)

  // Its place: moved only when it changes, so a focused link keeps its focus.
  const host = shown || phone.matches ? null : app.querySelector('.track-end, .video-only-line')
  const cls = phone.matches ? 'dock' : host ? 'in' : shown ? 'top' : 'corner'
  const into = host ?? document.body
  if (nav.className !== cls || nav.parentElement !== into) {
    nav.className = cls
    if (cls === 'dock' || host?.matches('.video-only-line')) into.append(nav)
    else into.prepend(nav)
  }

  if (shown) {
    if (!was) {
      for (const v of app.querySelectorAll('video')) v.pause()
      scrollTo(0, 0)
    }
    loadPages().then((m) => m.mountSocial(social), (e) => {
      console.error(e)
      social.textContent = "This page didn't load — check the connection and try again."
    })
  } else if (was) {
    document.title = title
    scrollTo(0, 0)
    analyse.focus({ preventScroll: true })
  }
}

addEventListener('hashchange', sync)
phone.addEventListener('change', sync)
// The session's header exists once Preact has rendered; the frame after, so the first lap's paint
// is not this module's to delay.
let session = store.get().session
store.subscribe((s) => {
  if (s.session === session) return
  session = s.session
  requestAnimationFrame(() => { sync(); locate() })
})

// Under a social page the session view's keys (Space, ↑/↓, F, C) are not for it.
addEventListener('keydown', (e) => {
  if (shown && !social.contains(e.target as Node)) e.stopImmediatePropagation()
}, true)
social.addEventListener('keydown', (e) => e.stopPropagation())
// A recording dropped on a social page opens as it would on the drop screen (main.ts takes it).
addEventListener('drop', (e) => {
  if (shown && e.dataTransfer?.types.includes('Files')) location.hash = '#/analyse'
})

for (const a of [home, tracks, me]) a.addEventListener('pointerenter', () => void loadPages().catch(() => {}), { once: true })
share.addEventListener('click', () => {
  void import('./ShareSheet').then((m) => m.openShareSheet(share)).catch((e) => {
    console.error(e)
    store.set({ error: "The share sheet didn't load — check the connection and try again." })
  })
})

sync()
locate()
