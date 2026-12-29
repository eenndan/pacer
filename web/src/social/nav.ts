// WEB-98: the way between the analysis app and the social pages, asked for at once by main.ts (WEB-203). Evaluating it is all it
// takes: it adds the navigation, follows the hash, and fetches the pages (SocialApp) or a sheet only when they are asked for. The
// analysis app is hidden under a social page, never unmounted: an open session, a running scan or export carries on, and the rail's
// "Recording" comes back to it.
// WEB-203: a rail at the left (its words go where there is no room), on a phone a bar at the bottom, and one at the top of Home and Me.
// Their room is index.html's (--rail, --bar-b, --bar-t), so their arrival moves nothing.

import { gently } from '../kit/theme'
import './nav.css'
import { h, render } from 'preact'
import type { Lap, Session } from '../contracts'
import { store } from '../app/store'
import { Avatar } from '../kit/Avatar'
import { iconEl, type IconName } from '../kit/Icon'
import { COUNT_KEY } from '../store/db'
import { onShared, trackOf } from './mine'
import './dropped'
import { ownLap } from './ownLap'
import { parseRoute, to } from './routes'

const app = document.getElementById('app')!
const phone = matchMedia('(max-width: 767px)')
const title = document.title

/** What the rail, the bar and the top bar are made of: an icon that is filled where one is, and its word. */
function item(tag: 'a' | 'button', icon: IconName, text: string, href: string, cls = ''): HTMLElement {
  const e = document.createElement(tag), word = document.createElement('span')
  e.className = `nav-i ${cls}`
  word.textContent = text
  e.append(iconEl(icon, 26, true), word)
  e.dataset.tip = text
  if (tag === 'a') (e as HTMLAnchorElement).href = href
  else (e as HTMLButtonElement).type = 'button'
  return e
}
const link = (icon: IconName, text: string, href: string, cls = '') => item('a', icon, text, href, cls) as HTMLAnchorElement
const button = (icon: IconName, text: string, cls: string, on: (b: HTMLElement) => void) => { const b = item('button', icon, text, '', cls); b.onclick = () => on(b); return b }
const lost = (e: unknown) => { console.error(e); void import('../kit/toast').then((m) => m.toast("That didn't load. Try again.", { bad: true }), () => {}) }
/** While nothing was ever added here the phone's button on Home is "Add video" in words (nav.css), and says what kind of one before it asks for it (SRV-101); else it is all that can be made (SRV-79). */
const create = (word: string) => button('plus-square', word, 'create', (b) => (b.querySelector('span')!.offsetWidth > 1 && b.parentElement === top ? ownLap() : void import('./Create').then((m) => m.openCreate(), lost)))
const more = () => button('list', 'More', 'more', () => void import('./Create').then((m) => m.openMore(), lost))
const activityLink = () => link('bell', 'Activity', '#/activity', 'activity')
const messagesLink = () => link('chat-circle', 'Messages', '#/messages', 'messages')
let marks = 0
/** The wordmark: a racing line that is a P. */
function brand(): HTMLAnchorElement {
  const a = document.createElement('a'), mark = document.querySelector('.target > svg')?.cloneNode(true), word = document.createElement('span')
  a.className = 'nav-brand'
  a.href = '#/'
  a.setAttribute('aria-label', 'Pacer, home')
  word.textContent = 'Pacer'
  if (mark) {
    // A colour of its own each: one that is looked up in a drawing not shown is no colour.
    const id = `heat${++marks}`
    ;(mark as Element).querySelector('linearGradient')!.id = id
    ;(mark as Element).querySelector('path')!.setAttribute('stroke', `url(#${id})`)
    a.append(mark)
  }
  a.append(word)
  return a
}

const nav = document.createElement('nav')
nav.id = 'nav'
nav.setAttribute('aria-label', 'Main')
const home = link('house', 'Home', '#/'), watch = link('film-slate', 'Watch', '#/watch'), compare = link('square-split-horizontal', 'Compare', '#/compare', 'compare'), explore = link('compass', 'Explore', '#/explore', 'explore')
const pair = compare.querySelector('svg')!
pair.classList.add('two')   // its halves are the two laps (kit/Icon.tsx)
for (const p of [...pair.children]) { const b = p.cloneNode() as Element; b.classList.add('b'); pair.append(b) }
const activity = activityLink(), messages = messagesLink(), me = link('user-circle', 'Me', '#/me', 'me')
/** The open recording, while there is one: the way back to it. */
const analyse = link('gauge', 'Recording', '#/analyse', 'analyse'), rest = more()
nav.append(brand(), home, watch, compare, explore, activity, messages, create('Create'), me, analyse, rest)

const top = document.createElement('header')
top.id = 'topbar'
const topMore = more()
top.append(create('Add video'), brand(), activityLink(), messagesLink(), topMore)

// What is done with the open recording stands in its own header line (App.tsx): sharing, and its track's page.
const acts = document.createElement('span')
acts.id = 'nav-do'
const act = (text: string): HTMLButtonElement => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; return b }
const share = act('Share lap…'), day = act('Share session…')
day.className = 'others'   // where the line has no room for it, the sheet offers the same
// WEB-100: the open recording's track, once a lap of it was shared there.
const others = document.createElement('a')
others.textContent = 'See others on this track'
others.className = 'others'
acts.append(others, share, day)

const social = document.createElement('div')
social.id = 'social'
app.after(social)
// Past all of it with one press (SRV-105): fourteen stops lay before every page.
const skip = document.createElement('button')
Object.assign(skip, { type: 'button', className: 'nav-skip', textContent: 'To the page', onclick: () => {
  const to = [...document.querySelectorAll<HTMLElement>('main :is(h1, h2)')].find((e) => e.getClientRects().length) ?? document.querySelector('main')
  if (to) { to.tabIndex = -1; to.focus() }
} })
document.body.prepend(skip, top, nav)   // a phone: from the bar at the top on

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

/** My picture in place of the icon, once the pages are in. */
let face = ''
function portrait(): void {
  void import('./api').then((m) => m.api.me()).then((u) => {
    if (!u || JSON.stringify(u) === face) return
    face = JSON.stringify(u)
    let slot = me.querySelector<HTMLElement>('.nav-face')
    if (!slot) {
      slot = document.createElement('i')
      slot.className = 'nav-face'
      me.querySelector('svg')!.replaceWith(slot)
    }
    render(h(Avatar, { user: u, size: 26 }), slot)
  }).catch(() => {})
}

function sync(): void {
  const page = parseRoute(location.hash).page, name = /^#\/([^/?]*)/.exec(location.hash)?.[1]
  const was = shown
  shown = page !== 'analyse'
  // Home keeps the drop screen's card (or how far the scan is) at its top, until a session has taken its place.
  const band = page === 'home' && !!document.getElementById('drop'), body = document.body
  // The screen a video is added on: dark, with two laps behind it (WEB-260).
  const drop = document.getElementById('drop')
  if (page === 'analyse' && drop) { drop.dataset.theme = 'dark'; void import('./openHero').then((m) => m.openHero()).catch(console.error) } else if (drop) delete drop.dataset.theme
  // A lap against another is Compare, which gives itself its own address and tells nobody.
  body.dataset.page = page === 'home' || page === 'analyse' ? page : /^#\/lap\/[^/]+\/vs\//.test(location.hash) ? 'compare' : name ?? ''
  body.classList.toggle('home', band)
  body.classList.toggle('social', shown && !band)
  if (any()) document.documentElement.dataset.mine = ''
  for (const [a, on] of [[home, page === 'home'], [watch, page === 'watch'], [compare, /^(compare|puzzle|review|analysis|friends|talk|card)/.test(name ?? '')], [explore, /^(ex|cl|ch|tracks?$|rec|search)/.test(page) || name === 'collection' || name === 'clubday'], [activity, page === 'activity'], [messages, name === 'messages'], [analyse, !shown], [me, name === 'recap' || name === 'drivers' || /^duel/.test(name ?? '') || page === 'me' || page === 'library' || page === 'mine']] as const) {
    if (on) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  for (const a of top.querySelectorAll('[href="#/activity"], [href="#/messages"]')) (a as HTMLElement).hidden = page === 'me'
  topMore.hidden = page !== 'me'
  top.classList.remove('away')
  nav.className = phone.matches ? 'dock' : 'rail'
  const s = store.get().session
  analyse.hidden = !s
  analyse.title = s ? s.track.name ?? s.name : ''
  others.hidden = shown || !s || at !== s
  const laps = shown || !s || s.videoOnly ? 0 : s.laps.filter((l) => l.valid).length
  share.hidden = !laps
  day.hidden = laps < 2
  // Its place: moved only when it changes, so a focused button keeps its focus.
  const host = app.querySelector('.track-end, .video-only-line')
  if (host && acts.parentElement !== host) host.prepend(acts)

  if (shown) {
    if (!was) {
      for (const v of app.querySelectorAll('video')) v.pause()
      scrollTo(0, 0)
    }
    loadPages().then((m) => { m.mountSocial(social); portrait() }, (e) => {
      console.error(e)
      social.textContent = "This page didn't load — check the connection and try again."
    })
  } else if (was) {
    document.title = title
    scrollTo(0, 0)
    // The page left had the focus: it goes to the way here. After a drop it is the session's to take (WEB-42).
    if (social.contains(document.activeElement)) (s ? analyse : home).focus({ preventScroll: true })
  }
}

// The top bar goes with a scroll down and comes back with one up.
let y = 0
addEventListener('scroll', () => {
  const now = scrollY
  if (Math.abs(now - y) < 8) return
  top.classList.toggle('away', now > y && now > 96)
  y = now
}, { passive: true })
// The page one is on, pressed again: its top.
nav.addEventListener('click', (e) => {
  const a = (e.target as Element).closest('a[aria-current]')
  if (!a || !shown || e.metaKey || e.ctrlKey || e.shiftKey) return
  // Watch gives its address the lap it is at, and has a scroll of its own.
  if (a === watch && document.querySelector('.w')) { e.preventDefault(); dispatchEvent(new Event('pacer:top')) }
  else if (a.getAttribute('href') === (location.hash || '#/')) scrollTo({ top: 0, behavior: gently() })
})

addEventListener('hashchange', sync)
phone.addEventListener('change', sync)
// The session's header exists once Preact has rendered: after that task, so the first lap's paint
// is not this module's to delay.
let session = store.get().session
store.subscribe((s) => {
  if (s.session === session) return
  session = s.session
  setTimeout(() => { sync(); locate() }, 20)
})

// Under a social page the session view's keys (Space, ↑/↓, F, C) are not for it.
addEventListener('keydown', (e) => {
  if (shown && !social.contains(e.target as Node) && !(e.target as Element).closest?.('dialog')) {
    e.stopImmediatePropagation()
    // With nothing in focus it is still the page's own: Compare has keys (WEB-212).
    if (e.target === document.body && !social.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, repeat: e.repeat, cancelable: true }))) e.preventDefault()
  }
}, true)
social.addEventListener('keydown', (e) => e.stopPropagation())
// A recording dropped on a social page opens as it would on the drop screen (main.ts takes it, and on Home,
// where the drop screen is in sight, moves the address itself once it has found a recording).
addEventListener('drop', (e) => {
  if (shown && !document.body.classList.contains('home') && e.dataTransfer?.types.includes('Files')) location.hash = '#/analyse'
})

for (const a of [home, watch, compare, explore, activity, messages, me]) a.addEventListener('pointerenter', () => void loadPages().catch(() => {}), { once: true })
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
// What a finger does everywhere (SRV-45).
if (matchMedia('(any-pointer: coarse)').matches) void import('./touch').catch(() => {})
