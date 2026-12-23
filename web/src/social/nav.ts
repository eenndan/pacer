// WEB-98: the way between the analysis app and the social pages. boot.ts fetches this chunk on idle,
// after the drop screen is interactive, and evaluating it is all it takes: it adds the navigation,
// follows the hash, and fetches the pages (SocialApp) or the share sheet only when they are asked
// for. The analysis app is hidden under a social page, never unmounted: an open session, a running
// scan or export carries on, and Analyse comes back to it.
// WEB-102: Home is the first screen. index.html paints its top, the drop screen as a band (body.home), and
// the laps are fetched into the space below it from here: after first paint, and not at all once a
// recording was dropped, which moves the address to #/analyse (main.ts).

import './nav.css'
import type { Lap, Session } from '../contracts'
import { store } from '../app/store'
import { COUNT_KEY } from '../store/sessions'
import { onShared, trackOf } from './mine'
import './openFile'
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
const explore = link('#/explore', 'Explore')
explore.className = 'explore'
const records = link('#/records', 'Records')
const activity = link('#/activity', 'Activity')
activity.className = 'activity'
const analyse = link('#/analyse', 'Analyse')
const me = link('#/me', 'Me')
// WEB-127: my recordings, from the open one; the drop screen's Recent list has its own way there.
const library = link('#/library', 'Library')
library.className = 'library'
const share = document.createElement('button')
share.type = 'button'
share.textContent = 'Share lap…'
const day = share.cloneNode() as HTMLButtonElement
day.textContent = 'Share session…'
day.className = 'others'   // where the line has no room for it, the sheet offers the same
// WEB-100: the open recording's track, once a lap of it was shared there.
const others = link('', 'See others on this track')
others.className = 'others'
records.className = 'wide'
// The mark index.html painted, in the same place, so the bar's arrival over it shows nothing.
const brand = document.querySelector('.brand')?.cloneNode(true)
if (brand) nav.append(brand)
nav.append(home, explore, tracks, records, activity, analyse, library, me, others, share, day)

const social = document.createElement('div')
social.id = 'social'
app.after(social)

/** Whether a recording was ever kept here: the count the drop screen's list goes by. */
const any = (): boolean => { try { return !!Number(localStorage.getItem(COUNT_KEY)) } catch { return false } }
const loadPages = () => import('./SocialApp')
let shown = false
/** The session whose track `others` leads to. */
let at: Session | null = null
function locate(): void {
  const s = store.get().session
  if (s) void trackOf(s).then((id) => {
    if (store.get().session !== s) return
    at = id ? s : null   // WEB-121: the track may have gone with "Delete everything I shared"
    if (id) others.href = to.track(id)
    sync()
  })
}
onShared(locate)

function sync(): void {
  const page = parseRoute(location.hash).page
  const was = shown
  shown = page !== 'analyse'
  // Home keeps the drop screen (or how far the scan is) at its top, until a session has taken its place.
  const band = page === 'home' && !!document.getElementById('drop')
  document.body.classList.toggle('home', band)
  document.body.classList.toggle('social', shown && !band)
  for (const [a, on] of [[home, page === 'home'], [explore, /^(ex|cl|ch)/.test(page)], [tracks, page === 'tracks'], [records, page === 'records'], [activity, page === 'activity'], [analyse, !shown], [library, page === 'library' || page === 'mine'], [me, page === 'me']] as const) {
    if (on) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  const s = store.get().session
  activity.hidden = explore.hidden = !shown
  library.hidden = !s && !any()
  others.hidden = shown || !s || at !== s
  const laps = shown || !s || s.videoOnly ? 0 : s.laps.filter((l) => l.valid).length
  share.hidden = !laps
  day.hidden = laps < 2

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
    // The page left had the focus: it goes to the way here. After a drop it is the session's to take (WEB-42).
    if (social.contains(document.activeElement)) analyse.focus({ preventScroll: true })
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
// A recording dropped on a social page opens as it would on the drop screen (main.ts takes it, and on Home,
// where the drop screen is in sight, moves the address itself once it has found a recording).
addEventListener('drop', (e) => {
  if (shown && !document.body.classList.contains('home') && e.dataTransfer?.types.includes('Files')) location.hash = '#/analyse'
})

for (const a of [home, explore, tracks, records, activity, library, me]) a.addEventListener('pointerenter', () => void loadPages().catch(() => {}), { once: true })
for (const b of [share, day]) b.addEventListener('click', () => {
  void import('./ShareSheet').then((m) => m.openShareSheet(b, b === day)).catch((e) => {
    console.error(e)
    store.set({ error: "The share sheet didn't load — check the connection and try again." })
  })
})

// WEB-128: the export box's two sheets for a lap of the open recording. Asked for by an event: they are built of the social
// pages' modules, and an import from that chunk would split this one.
addEventListener('pacer:post', (e) => {
  const { from, lap, clip } = (e as CustomEvent<{ from: HTMLElement; lap: Lap; clip: boolean }>).detail, { session: s, files } = store.get()
  e.preventDefault()   // taken
  void (clip ? import('../cards/Clip').then((m) => m.clipOfOpen(from, s!, files, lap)) : import('../cards/Picture').then((m) => m.pictureOfOpen(from, s!, lap))).catch((err) => {
    console.error(err)
    store.set({ error: "That didn't load — try again." })
  })
})

sync()
locate()
// The app as something installed, and what the system opens with it (WEB-127).
void import('./installed').catch(() => {})
void import('./keepPlace').catch(() => {})
