// The pieces the social pages share (WEB-98): the avatar, a lap in a grid, a paged list,
// and one async hook with one way to say that something failed. The canvases are in plot.tsx: Home's first screen has none of them (SRV-96).

import { LANG } from '../kit/lang'
import { faceFor } from '../world/face'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren, ComponentType } from 'preact'
import './social.css'
import { savedSays } from './savedSays'
import { api } from './api'
import { fractionOf, isMaking, onClip } from './clipState'
import { SocialError, type LapMedia, type Comment, type LapPost, type LapStanding, type Mention, type User, type Visibility } from './contracts'
import { piecesOf } from './mention'
import { onGone, spared, type Where } from './gone'
import { patchFeed } from './kept'
import { nth } from './maths'
import { to } from './routes'

// The chunk every social page and the sheet share is named by this module.

let days: Intl.DateTimeFormat | null = null
/** The first one takes the browser milliseconds, so SocialApp.tsx has it made between two tasks (WEB-138). */
export const day = (ms: number): string => (days ??= new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'short', year: 'numeric' })).format(ms)
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** What to print for a failed call: the contract's own line, or a plain one. */
export function lineOf(e: unknown): string {
  if (e instanceof SocialError) return e.message
  console.error(e)
  return 'Something went wrong — try again.'
}
/** Someone signed out liked, followed or wrote: the way to do it is their page. */
export function failed(e: unknown): string {
  if (e instanceof SocialError && e.code === 'signed-out') location.hash = '#/me'
  return lineOf(e)
}

export interface Loaded<T> { data: T | null; error: string | null; code: string | null; /** A function is given what is shown by then: a lap may have gone from it since it was drawn (WEB-156). */ set: (v: T | ((was: T) => T)) => void; retry: () => void }
/** Runs `load` when `deps` change; an answer that arrives after the next question is dropped. A lap that the reader may see no
 *  more leaves the answer before the next frame, and the question is asked again behind what is left of it (WEB-142). `from`: the
 *  answer is without the muted, as Home is; 'still': it has nobody's lap in it, or is asked for by the ids of its `deps`. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[], from?: Where | 'still'): Loaded<T> {
  type S = Pick<Loaded<T>, 'data' | 'error' | 'code'>
  const none: S = { data: null, error: null, code: null }
  const [s, draw] = useState(none), [n, again] = useState(0)
  const now = useRef({ s, load, turn: 0, busy: false }).current
  now.load = load
  const set = (to: S) => { now.s = to; draw(to) }
  // Asked before the frame is made, not after it: a page made of three questions, one after another, is there two frames sooner (WEB-135).
  useLayoutEffect(() => {
    const ask = () => {
      const turn = ++now.turn, end = (to?: S) => { if (turn === now.turn) { now.busy = false; if (to) set(to) } }
      now.busy = true
      // Asked again behind an answer that is shown, a failure changes nothing.
      now.load().then((data) => end({ ...none, data }), (e) => end(now.s.data === null ? { data: null, error: lineOf(e), code: e instanceof SocialError ? e.code : null } : undefined))
    }
    if (now.s.data !== null || now.s.error !== null) set(none)
    ask()
    const off = from === 'still' ? null : onGone((gone, here) => {
      const { data } = now.s, left = spared(data, gone, from)
      // The page of a lap that goes by what is done on it sees to itself: it may be saying so.
      if (here && left === undefined) return
      if (left !== data) set({ ...none, data: left ?? null })
      if (now.busy || left !== data || !here) ask()
    })
    return () => { now.turn++; off?.() }
  }, [...deps, n])
  const put = (v: T | ((was: T) => T)) => {
    const data = typeof v !== 'function' ? v : now.s.data === null ? null : (v as (was: T) => T)(now.s.data)
    if (data !== null) set({ ...none, data })
  }
  return { ...s, set: put, retry: () => again(n + 1) }
}

export function Failed(props: { line: string; retry?: () => void; label?: string }) {
  const box = useRef<HTMLParagraphElement>(null)
  // In place of a whole page: its title is not the last page's, from its first frame on. In a page that has a heading it is a part of it (WEB-144).
  useLayoutEffect(() => {
    const page = box.current!.closest('.soc')
    if (props.retry || !page || page.querySelector('h1')) return
    document.title = `${props.line.replace(/\.$/, '')} — Pacer`
    // It is the page's heading then, and has the focus as every page's does: said by that, not once more as an alert (WEB-149).
    const p = box.current!, line = p.firstElementChild as HTMLElement
    p.removeAttribute('role')
    line.role = 'heading'
    line.ariaLevel = '1'
    line.tabIndex = -1
    line.focus({ preventScroll: true })
  }, [props.line])
  return (
    <p class={`soc-failed ${props.retry ? '' : 'page'}`} role="alert" ref={box}>
      <span>{props.line}</span>
      {props.retry ? <button type="button" onClick={props.retry}>{props.label ?? 'Try again'}</button> : <a class="k-btn primary" href="#/">Back to Home</a>}
    </p>
  )
}

declare global { interface Window { /** Of the online app: something the page waits for is on its way; the end of that. */ pacerWaits?: () => () => void } }
/** The parts that were opened before: at once this time, without the frame that says "Loading" (WEB-135). */
const parts = new WeakMap<() => Promise<unknown>, unknown>()
/** A page, or a part of one, in a chunk of its own, fetched when it is opened. */
export function Later<P extends object>(props: { load: () => Promise<{ default: ComponentType<P> }>; with: P; /** Nothing holds its place: for the end of a page, where what is above it still comes in. */ quiet?: boolean; /** What holds its place meanwhile, as tall as it will be. */ hold?: ComponentChildren }) {
  const [P, set] = useState(() => (parts.get(props.load) as ComponentType<P> | undefined) ?? null)
  const [error, say] = useState(false)
  useLayoutEffect(() => {
    if (P) return
    // A file that hangs is waited for like an answer that hangs, and is said so (online/offline.ts): behind the way in to Compare, which was there, nine seconds went by without a word (SRV-96).
    const end = window.pacerWaits?.()
    props.load().then((m) => { parts.set(props.load, m.default); set(() => m.default) }, (e) => { console.error(e); say(true) }).finally(end)
    return end
  }, [])
  if (error) return <Failed line="This page didn't load — check the connection and try again." />
  return P ? <P {...props.with} /> : props.hold ?? (props.quiet ? null : <div class="soc-skel head" aria-busy="true" aria-label="Loading" />)
}

/** A button that shows what comes after it in its row, on a line of its own, and stays where it is (WEB-145). */
export const Fold = (props: { open: boolean; set: (open: boolean) => void; class?: string; children: ComponentChildren }) => (
  <button type="button" class={`${props.class ?? 'soc-act'} soc-fold`} aria-expanded={props.open} onClick={() => props.set(!props.open)}>{props.children}</button>
)

/** Who may see a lap, in words. */
export const WHO: Record<Visibility, string> = { public: 'Public', followers: 'Followers', private: 'Only me' }

/** "Counts in Winter Cup: 2nd of 5" (WEB-126), on a lap's page and in the sheet that shared it. */
export function Counts(props: { in: LapStanding[]; onGo?: () => void }) {
  return <>{props.in.map(({ challenge: c, rank, of }) => <p key={c.id} class="soc-counts">Counts in <a class="soc-link" href={to.challenge(c.id)} onClick={props.onGo}>{c.title}</a>{c.state === 'finished' ? ' (finished)' : ''}: {rank === null ? 'a quicker lap of the same driver stands there' : `${nth(rank)} of ${of}`}.</p>)}</>
}
export { nth }

/** What is to be muted, blocked or reported: a driver, their lap, or what they said (WEB-111). */
export interface About { user: User; post?: LapPost; comment?: Comment }
export const aboutWhat = (a: About): string => (a.comment ? `${a.user.name}'s comment` : a.post ? `${a.user.name}'s ${a.post.session ? 'session' : 'lap'}` : a.user.name)
/** The way to mute, block and report (Moderate.tsx, fetched at the click). `onHidden`: the driver was muted or blocked. */
export function More(props: { about: About; onHidden: (blocked: boolean) => void }) {
  const [error, say] = useState(false)
  const open = (e: MouseEvent) => {
    const from = e.currentTarget as HTMLElement
    say(false)
    import('./Moderate').then((m) => m.openModeration(from, props.about, props.onHidden), (err) => { console.error(err); say(true) })
  }
  const what = `Mute, block or report: ${aboutWhat(props.about)}`
  return (
    <>
      <button type="button" class="soc-act soc-more-act" aria-haspopup="dialog" aria-label={what} title="Mute, block or report" onClick={open}>⋯</button>
      {error ? <span class="soc-err" role="alert">That didn't load. Try again.</span> : null}
    </>
  )
}

/** WebKit tells of a mouse that has not moved each time the page under it is laid out anew: opened with the mouse resting on it, a map
 *  took its place for one pointed at, and an arrow key's was lost again (WEB-133). */
let mouse = '', moved = false
for (const type of ['pointermove', 'pointerdown'] as const) addEventListener(type, (e) => { const at = `${e.clientX} ${e.clientY}`; moved = at !== mouse; mouse = at }, true)
/** Whether a move moves the lap's cursor. A mouse does it by hovering, anything else by a drag; under a playing video only a drag
 *  does, or the picture and the pointer would pull it two ways. */
export const follows = (e: PointerEvent, playing?: boolean): boolean =>
  moved && ((e.pointerType === 'mouse' && !playing) || (e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId))

/** The page as it was opened: its title is Home's, and nothing takes the focus from the drop screen (WEB-102). */
const TITLE = document.title
let turned = false
addEventListener('hashchange', () => (turned = true), { once: true })
/** A page's heading: focused when the page opens, so a keyboard or a screen reader starts there. An empty
 *  `title` is Home's. */
export function Heading(props: { title: string; class?: string; children?: ComponentChildren }) {
  const ref = useRef<HTMLHeadingElement>(null)
  // With the page, not a frame after it: by then the reader may have put the focus elsewhere (WEB-135), and what they type goes nowhere (WEB-137).
  useLayoutEffect(() => {
    document.title = props.title ? `${props.title} — Pacer` : TITLE
  }, [props.title])
  useLayoutEffect(() => { if (props.title || turned) ref.current?.focus({ preventScroll: true }) }, [])
  return <h1 class={props.class} tabIndex={-1} ref={ref}>{props.children ?? props.title}</h1>
}

/** The page is being left. A picture asked for from now on is sent as a ping, which the policy's connect-src refuses for a blob:, and
 *  the picture stays broken if Back brings this very page again: so it is asked for then (WEB-137). */
let leaving = false
addEventListener('pagehide', () => (leaving = true))
addEventListener('pageshow', () => (leaving = false))
/** A video's still. */
export const Poster = ({ url, lazy }: { url: string; lazy?: boolean }) => leaving
  ? <img alt="" ref={(e) => { if (e) addEventListener('pageshow', () => (e.src = url), { once: true }) }} />
  : <img src={url} alt="" loading={lazy ? 'lazy' : undefined} decoding={lazy ? 'async' : undefined} />

export function Avatar(props: { user: Pick<User, 'name' | 'avatarSeed'>; big?: boolean }) {
  const { user } = props
  return <span class={props.big ? 'soc-av big' : 'soc-av'} aria-hidden="true" ><img src={faceFor(user)} alt="" draggable={false} /></span>
}

/** What somebody wrote, as text, each `@handle` in it that is somebody (WEB-117) a link to them. */
export function Words(props: { text: string; mentions?: Mention[] }) {
  const { text, mentions } = props
  if (!mentions) return <>{text}</>
  return <>{piecesOf(text).map((p, i) => {
    const m = p.handle && mentions.find((x) => x.handle === p.handle)
    return m ? <a key={i} class="soc-named" href={to.user(m.user.handle)} title={m.user.name}>{p.text}</a> : p.text
  })}</>
}
export const Edited = (props: { at?: number }) => (props.at ? <span class="note" title={`Edited ${day(props.at)}`}> · edited</span> : null)

/** The name one has until one gives another. */
const YOU = 'You'
/** Whose lap it is, in a list: one's own among the others' (WEB-173). */
export const whose = (p: { author: User; mine?: boolean }): string => (p.mine ? YOU : p.author.name)
/** Beside the name. A lap of one's own says so, once the name does not. */
export const Handle = ({ of: { mine, author } }: { of: LapPost }) => <span class="note">{mine && author.name !== YOU ? 'You · ' : ''}@{author.handle}</span>

const HEART = 'M12 20.5S3.5 15.6 3.5 9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.4c0 6.2-8.5 11.1-8.5 11.1z'
export function LikeButton(props: { post: LapPost; onChange?: () => void }) {
  const { post } = props
  const [v, set] = useState({ on: post.likedByMe, n: post.likeCount })
  const [error, say] = useState<string | null>(null)
  const busy = useRef(false)
  const click = async () => {
    if (busy.current) return
    busy.current = true
    const was = v, on = !v.on
    set({ on, n: v.n + (on ? 1 : -1) })   // shown at the click; put back if it fails
    say(null)
    try {
      const r = await api.like(post.id, on)
      Object.assign(post, r)              // the list this post came from keeps the answer
      set({ on: r.likedByMe, n: r.likeCount })
      props.onChange?.()
    } catch (e) {
      set(was)
      say(failed(e))
    } finally {
      busy.current = false
    }
  }
  return (
    <>
      <button type="button" class="soc-act soc-like" aria-pressed={v.on} aria-label={`Like, ${plural(v.n, 'like')}`} onClick={click}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={HEART} /></svg><span class="tnum">{v.n}</span>
      </button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

/** Onto the shelf on Me, or off it (WEB-107). `small`: on a card (WEB-109), the mark alone. */
export function SaveButton(props: { post: LapPost; small?: boolean }) {
  const { post, small } = props
  const [on, set] = useState(!!post.savedByMe)
  const [error, say] = useState<string | null>(null)
  const click = () => {
    say(null)
    set(!on)   // shown at the click; put back if it fails
    api.save(post.id, !on).then((r) => { Object.assign(post, r); patchFeed(post.id, r); set(!!r.savedByMe); savedSays(post.id, !!r.savedByMe) }, (e) => { set(on); say(failed(e)) })
  }
  return (
    <>
      <button type="button" class="soc-act soc-save" aria-pressed={on} aria-label={small ? 'Save to study' : undefined} title={small ? 'Save to study' : undefined} onClick={click}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4h11v16L12 15.5 6.5 20z" /></svg>{small ? null : on ? 'Saved' : 'Save to study'}</button>
      {error ? <span class="soc-err" role="alert">{error}</span> : null}
    </>
  )
}

/** A post's video as it stands, followed while this page is making it. */
export function useMedia(post: LapPost): { media: LapMedia | undefined; fraction: number | null } {
  const [, draw] = useState(0)
  useEffect(() => {
    if (!post.media || post.media.state === 'ready') return
    let live = true
    const look = () => api.post(post.id).then((p) => {
      Object.assign(post, { media: p.media })   // the list this post came from keeps the answer
      patchFeed(post.id, { media: p.media })
      if (live) draw((n) => n + 1)
    }, () => {})
    if (post.media.state === 'preparing' && !isMaking(post.id)) void look()   // it ended while nobody looked
    const off = onClip((id) => {
      if (id !== post.id) return
      // A step of the progress is only drawn; a poster, a start or an end is a new answer.
      if (isMaking(id) && post.media?.state === 'preparing' && post.media.posterUrl) draw((n) => n + 1)
      else void look()
    })
    // Another tab makes it: nothing tells this one, so it asks (WEB-121).
    const t = setInterval(() => { if (post.media?.state === 'preparing' && !isMaking(post.id)) void look() }, 3000)
    return () => { live = false; off(); clearInterval(t) }
  }, [post.id, post.media?.state])
  return { media: post.media, fraction: fractionOf(post.id) }
}
export const preparing = (f: number | null): string => (f === null ? 'Preparing video…' : `Preparing video ${Math.round(f * 100)}%`)

export const PLAY = 'M8 5.5v13l11-6.5z'

/** The keyboard is at a list's "Load more": no page is asked for by itself then, and what comes must not push it away. */
export const onMore = (): boolean => !!document.activeElement?.matches('.soc-more button:focus-visible')
