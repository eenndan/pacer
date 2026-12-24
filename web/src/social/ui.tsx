// The pieces the social pages share (WEB-98): the avatar, the canvases, a lap in a grid, a paged list,
// and one async hook with one way to say that something failed.

import { isLevel } from '../compare/level'
import { faceFor } from '../world/face'
import { usePoster } from '../world/WorldPoster'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren, ComponentType } from 'preact'
import './social.css'
import type { CanvasSize } from '../app/canvas'
import { U, kmh, lapTime } from '../app/format'
import { toast } from '../kit/toast'
import { api } from './api'
import { fractionOf, isMaking, onClip } from './clipState'
import { SocialError, type FeedPage, type LapMedia, type Comment, type LapPost, type LapStanding, type LapTrace, type Mention, type Track, type User, type Visibility } from './contracts'
import { type Marks, begin, drawMap } from './draw'
import { piecesOf } from './mention'
import { onGone, spared, standing, type Where } from './gone'
import { patchFeed, playOnOpen, without } from './kept'
import type { Refs } from './refs'
import { to } from './routes'

// The chunk every social page and the sheet share is named by this module.
export { telemetryOfLap, traceOfLap } from './fromSession'
export { lapsOfSession } from './sessionLaps'

let days: Intl.DateTimeFormat | null = null
/** The first one takes the browser milliseconds, so SocialApp.tsx has it made between two tasks (WEB-138). */
export const day = (ms: number): string => (days ??= new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })).format(ms)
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

/** The parts that were opened before: at once this time, without the frame that says "Loading" (WEB-135). */
const parts = new WeakMap<() => Promise<unknown>, unknown>()
/** A page, or a part of one, in a chunk of its own, fetched when it is opened. */
export function Later<P extends object>(props: { load: () => Promise<{ default: ComponentType<P> }>; with: P; /** Nothing holds its place: for the end of a page, where what is above it still comes in. */ quiet?: boolean }) {
  const [P, set] = useState(() => (parts.get(props.load) as ComponentType<P> | undefined) ?? null)
  const [error, say] = useState(false)
  useLayoutEffect(() => { if (!P) props.load().then((m) => { parts.set(props.load, m.default); set(() => m.default) }, (e) => { console.error(e); say(true) }) }, [])
  if (error) return <Failed line="This page didn't load — check the connection and try again." />
  return P ? <P {...props.with} /> : props.quiet ? null : <div class="soc-skel head" aria-busy="true" aria-label="Loading" />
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
export const nth = (n: number): string => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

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
 *  `title` is Home's, where the drop screen over it has the page's one h1 (WEB-137). */
export function Heading(props: { title: string; class?: string; children?: ComponentChildren }) {
  const ref = useRef<HTMLHeadingElement>(null)
  // With the page, not a frame after it: by then the reader may have put the focus elsewhere (WEB-135), and what they type goes nowhere (WEB-137).
  useLayoutEffect(() => {
    document.title = props.title ? `${props.title} — Pacer` : TITLE
  }, [props.title])
  useLayoutEffect(() => { if (props.title || turned) ref.current?.focus({ preventScroll: true }) }, [])
  const H = props.title ? 'h1' : 'h2'
  return <H class={props.class} tabIndex={-1} ref={ref}>{props.children ?? props.title}</H>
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

/** The size of every canvas of these pages comes from one observer (WEB-135): with the frame's own layout, all of them at once.
 *  Asked for one by one, each made the page be laid out again, for the one before it had just been given its pixels. */
const sizes = new Map<Element, { w: number; h: number; on: (s: CanvasSize) => void }>()
const sized = new ResizeObserver((all) => {
  for (const e of all) {
    const c = sizes.get(e.target), b = e.borderBoxSize[0]!
    if (c) c.on({ w: (c.w = Math.round(b.inlineSize)), h: (c.h = Math.round(b.blockSize)), dpr: devicePixelRatio || 1 })
  }
})
/** The window on another screen: the observer says nothing of that. */
const otherScreen = () => {
  const dpr = devicePixelRatio || 1
  matchMedia(`(resolution: ${dpr}dppx)`).addEventListener('change', () => { otherScreen(); for (const c of sizes.values()) c.on({ w: c.w, h: c.h, dpr: devicePixelRatio || 1 }) }, { once: true })
}
otherScreen()

/** Drawings of canvases that left the page, the latest last (WEB-135): a lap that comes back, by Back or by a scroll, is not
 *  drawn again. Up to so many pixels of them, 4 bytes each. */
const drawings: { of: object; as: string; from: HTMLCanvasElement }[] = []
const PIXELS = 8e6
function putBy(of: object, as: string, from: HTMLCanvasElement): void {
  from.remove()   // in its page, which has gone, it would hold all of that (WEB-148)
  drawings.push({ of, as, from })
  let n = 0
  for (let i = drawings.length; i--;) if ((n += drawings[i]!.from.width * drawings[i]!.from.height) > PIXELS) return void drawings.splice(0, i + 1)
}

/** While the page is scrolled on, a new lap's drawing waits (WEB-135): two canvases a frame, and none after a frame that came
 *  late, so a slow machine keeps up with the finger and draws what is there once it can. The canvas has its place meanwhile. */
const waiting = new Set<() => void>()
let scrolled = 0, on = 0, last = 0
addEventListener('scroll', () => { const t = performance.now(); on = t - scrolled < 120 ? on + 1 : 1; scrolled = t }, { passive: true, capture: true })
/** More than the one or two of a page put back at its place. */
const rolling = () => on > 2 && performance.now() - scrolled < 120
function serve(t: number): void {
  const late = !last || t - last > 25
  last = t
  if (!late || !rolling()) for (const paint of [...waiting].slice(0, 2)) { waiting.delete(paint); paint() }
  if (waiting.size) requestAnimationFrame(serve)
  else last = 0
}
/** The size of the last canvas of each class: most often the next one's too, so that giving it its pixels lays out nothing. */
const usual = new Map<string, CanvasSize>()

/** `of`: what alone the drawing shows, in this size and drawn `as` this (its class, if not said). */
export function Canvas(props: { draw: (ctx: CanvasRenderingContext2D, size: CanvasSize) => void; deps: unknown[]; class: string; label: string; of?: object; as?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const size = useRef<CanvasSize | null>(null)
  const now = useRef(props), drawn = useRef<unknown[] | null>(null)
  now.current = props
  const kept = () => { const c = ref.current!, { of, as = now.current.class } = now.current; return drawings.findIndex((d) => d.of === of && d.as === as && d.from.width === c.width && d.from.height === c.height) }
  const paint = () => {
    const c = ref.current, s = size.current, { deps, draw } = now.current
    if (!c || !s?.w || !s.h) return
    const i = kept()
    if (i < 0) draw(begin(c, s), s)
    else c.getContext('2d')!.drawImage(drawings.splice(i, 1)[0]!.from, 0, 0)
    drawn.current = deps
  }
  useLayoutEffect(() => {
    const c = ref.current!
    const give = (s: CanvasSize) => {
      size.current = s
      drawn.current = null   // its size given, it is empty: until it is drawn again there is nothing of it to keep (WEB-144)
      c.width = Math.max(1, Math.round(s.w * s.dpr))
      c.height = Math.max(1, Math.round(s.h * s.dpr))
    }
    const { of, as = props.class } = props
    if (of && usual.has(as)) give(usual.get(as)!)
    sizes.set(c, { w: 0, h: 0, on: (s) => {
      const was = size.current, same = was && s.w === was.w && s.h === was.h && s.dpr === was.dpr
      if (same && (drawn.current || waiting.has(paint))) return
      if (!same) give(s)
      if (!of) return paint()
      usual.set(as, s)
      if (!rolling() || kept() >= 0) return paint()
      if (!waiting.size) requestAnimationFrame(serve)
      waiting.add(paint)
    } })
    sized.observe(c)
    return () => {
      sized.unobserve(c)
      sizes.delete(c)
      waiting.delete(paint)
      const { of, deps } = now.current
      if (of && drawn.current?.every((d, i) => d === deps[i])) putBy(of, as, c)
    }
  }, [])
  // The first drawing is the observer's, before the canvas is ever shown.
  useEffect(() => { if (drawn.current && drawn.current !== props.deps) paint() }, props.deps)
  return <canvas ref={ref} class={props.class} role="img" aria-label={props.label} />
}

export const LapMap = (props: { trace: LapTrace; class: string; at?: number | null; width?: number; marks?: Marks }) => (
  <Canvas class={props.class} as={`${props.class}${props.width}`} deps={[props.trace, props.at, props.marks]} of={props.marks || props.at != null ? undefined : props.trace} draw={(c, s) => drawMap(c, s, props.trace, props.width, props.at, props.marks)}
    label={`The lap's line, coloured by speed from ${kmh(props.trace.minSpeed)} to ${kmh(props.trace.maxSpeed)} ${U.speed}`} />
)
export const TrackOutline = (props: { track: Track; class: string; marks?: Marks }) => (
  <Canvas class={props.class} deps={[props.track, props.marks]} draw={(c, s) => drawMap(c, s, props.track, undefined, null, props.marks)} label={`Outline of ${props.track.name}`} />
)

/** What the lap was when it was shared (contracts.ts Honour): a record, one since beaten, a personal best. */
function Honours(props: { post: LapPost }) {
  const h = props.post.honour
  if (!h || (!h.stands && (h.kind === 'best' || h.byS === null))) return null
  return <span class={h.stands ? 'soc-tag own' : 'soc-tag'} title={h.byS === null ? undefined : h.kind === 'record' && isLevel(h.byS, h.levelS) ? `Level with the one before, ${h.byS.toFixed(3)} s apart` : `By ${h.byS.toFixed(3)} s when it was shared`}>{h.kind === 'best' ? 'Personal best' : h.stands ? 'Class record' : 'Former record'}</span>
}

export function Tags(props: { post: LapPost }) {
  const { post } = props
  return (
    <span class="soc-tags">
      {post.demo ? <span class="soc-tag own" title="Made up, driven by nobody: it counts for no record, best or goal">Demo</span> : null}
      {post.session ? <span class="soc-tag">Session, {plural(post.session.laps.length, 'lap')}</span> : null}
      <span class="soc-tag">{post.vehicleClass}</span>
      <span class="soc-tag">{post.conditions}</span>
      <Honours post={post} />
      {post.media?.state === 'ready' ? <span class="soc-tag">Video</span> : null}
      {!post.offRecord ? null : <span class="soc-tag tnum" title="Against the record of its class there">{post.offRecord > 0 ? '+' : '−'}{Math.abs(100 * post.offRecord).toFixed(1)}%</span>}
      {post.visibility === 'public' || post.source ? null : <span class="soc-tag own">{WHO[post.visibility]}</span>}
    </span>
  )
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

/** A track's country before its figures: one in Arabic would else have the first of them put on its other side (WEB-152). */
export const Country = (props: { of: string }) => (props.of ? <><bdi>{props.of}</bdi> · </> : null)

/** The name one has until one gives another. */
const YOU = 'You'
/** Whose lap it is, in a list: one's own among the others' (WEB-173). */
export const whose = (p: { author: User; mine?: boolean }): string => (p.mine ? YOU : p.author.name)
/** Beside the name. A lap of one's own says so, once the name does not. */
export const Handle = ({ of: { mine, author } }: { of: LapPost }) => <span class="note">{mine && author.name !== YOU ? 'You · ' : ''}@{author.handle}</span>
/** `children`: what is done about its driver. */
export function Byline(props: { post: LapPost; children?: ComponentChildren }) {
  const { author, createdAt, editedAt } = props.post
  return (
    <div class="soc-by">
      <a class="soc-who" href={to.user(author.handle)}>
        <Avatar user={author} />
        <span><b>{author.name}</b> <Handle of={props.post} /></span>
      </a>
      {props.children}
      <span class="note"><time dateTime={new Date(createdAt).toISOString()}>{day(createdAt)}</time><Edited at={editedAt} /></span>
    </div>
  )
}

/** The user's own laps as a <select>'s options: the shared ones, then the open recording's. */
export function MyLaps(props: { refs: Refs }) {
  const { mine, open } = props.refs
  return <>{([['Shared', mine], [open.sure ? 'Open recording' : 'Open recording, track not checked', open.laps]] as const).map(([name, laps]) => laps.length ? (
    <optgroup key={name} label={name}>{laps.map((p) => <option key={p.id} value={p.id}>{lapTime(p.lapTimeS)} · {p.label}</option>)}</optgroup>
  ) : null)}</>
}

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
    api.save(post.id, !on).then((r) => { Object.assign(post, r); patchFeed(post.id, r); set(!!r.savedByMe); if (r.savedByMe) toast('Saved', { action: { label: 'Add to collection', run: () => void import('./Collect').then((m) => m.openCollect(post.id)) } }) }, (e) => { set(on); say(failed(e)) })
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
/** A shared lap's picture: the video's first frame with the lap's line in its corner, or the line alone. No
 *  <video> here, so no video byte is read until the lap is opened. (Home's cards have their own: Card.tsx.) */
export function Thumb(props: { post: LapPost; session?: boolean }) {
  const { post, session } = props
  const { media, fraction } = useMedia(post)
  const what = `the ${session ? 'session' : 'lap'}: ${lapTime(post.lapTimeS)} at ${post.track.name}`, href = session ? to.session(post.id) : to.lap(post.id)
  if (!media?.posterUrl) {
    return (
      <a class="soc-thumb" href={href} aria-label={`Open ${what}`}>
        <LapMap trace={post.trace} class="soc-map" />
        {media?.state === 'preparing' ? <span class="soc-badge">{preparing(fraction)}</span> : null}
      </a>
    )
  }
  const ready = media.state === 'ready' && !session
  return (
    <a class="soc-thumb film" href={href} aria-label={`${ready ? 'Play' : 'Open'} ${what}`} onClick={() => { if (ready) playOnOpen(post.id) }}>
      <Poster url={media.posterUrl} lazy />
      <LapMap trace={post.trace} class="soc-inset" width={2} />
      {ready ? <svg class="soc-play" viewBox="0 0 24 24" aria-hidden="true"><path d={PLAY} /></svg>
        : media.state === 'preparing' ? <span class="soc-badge">{preparing(fraction)}</span> : null}
    </a>
  )
}

/** A lap in a grid: a profile's, a track's (where a session opens as one), the shelf's (`both`: always the lap). */
export function LapTile(props: { post: LapPost; by?: boolean | 'both' }) {
  const { post } = props, still = usePoster(post, '16:9')
  return (
    <a class="soc-tile" href={post.session && props.by !== 'both' ? to.session(post.id) : to.lap(post.id)}>
      {still ? <img class="soc-map" src={still} alt="" decoding="async" /> : <LapMap trace={post.trace} class="soc-map" width={3} />}
      <span class="soc-tile-time tnum">{lapTime(post.lapTimeS)}</span>
      <span class="soc-tile-what">{props.by === 'both' ? `${whose(post)} · ${post.track.name}` : props.by ? whose(post) : post.track.name}</span>
      <span class="note">{day(post.createdAt)}</span>
      <Tags post={post} />
    </a>
  )
}

/** The keyboard is at a list's "Load more": no page is asked for by itself then, and what comes must not push it away. */
export const onMore = (): boolean => !!document.activeElement?.matches('.soc-more button:focus-visible')

/** Pages of laps: the next one is fetched as its button nears the window; the button is there for a
 *  keyboard, and for a page that failed. Always the grid; Home's cards have a list of their own (FeedList.tsx). */
export function LapList(props: { load: (cursor: string | null) => Promise<FeedPage>; grid: true; by?: boolean | 'both'; from?: Where; empty: ComponentChildren }) {
  const [k] = useState((): FeedPage & { done: boolean } => ({ items: [], next: null, done: false }))
  const [, draw] = useState(0)
  const [error, say] = useState<string | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const live = useRef(true)
  /** The button had the keyboard's focus as laps came in above it: where it stood, how many there were, and whether it was pressed. */
  const held = useRef<{ y: number; n: number; on: boolean } | null>(null), pressed = useRef(false)
  const load = async () => {
    if (busy.current || k.done) return
    busy.current = true
    say(null)
    try {
      const p = await standing(() => props.load(k.next))
      if (!live.current) return
      if (onMore()) held.current = { y: more.current!.getBoundingClientRect().top, n: k.items.length, on: pressed.current }
      const seen = new Set(k.items.map((q) => q.id))
      k.items = [...k.items, ...p.items.filter((q) => !seen.has(q.id))]
      k.next = p.next
      k.done = p.next === null
      draw((n) => n + 1)
    } catch (e) {
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = pressed.current = false
    }
  }
  const grid = useRef<HTMLDivElement>(null)
  const press = () => {
    pressed.current = true   // of a page already on its way too
    void load()
  }
  useLayoutEffect(() => {
    const h = held.current
    if (!h) return
    held.current = null
    // Pressed, or gone with the last page: on to the first that came. Else the button stays where it was in the window (WEB-160).
    if (h.on || !more.current) (grid.current?.children[h.n] as HTMLElement | undefined)?.focus()
    else scrollBy(0, more.current.getBoundingClientRect().top - h.y)
  })
  useEffect(() => {
    live.current = true
    void load()
    const heard = onGone((gone) => { without(k, gone, props.from); draw((n) => n + 1); if (!k.items.length) void load() })
    return () => { live.current = false; heard() }
  }, [])
  useEffect(() => {
    // Re-observed after every page: a button still in view then asks for the next at once. Not while it has the focus: what came
    // then came before it, and the Tab key went past it (WEB-149); its press goes on to the first that came.
    if (!more.current || k.done || error) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && !onMore() && void load(), { rootMargin: '600px' })
    io.observe(more.current)
    return () => io.disconnect()
  }, [k.items.length, k.done, error])

  if (error && !k.items.length) return <Failed line={error} retry={() => void load()} />
  if (k.done && !k.items.length) return <div class="soc-empty">{props.empty}</div>
  return (
    <>
      {k.items.length ? (
        <div class="soc-grid" ref={grid}>{k.items.map((p) => <LapTile key={p.id} post={p} by={props.by} />)}</div>
      ) : (
        <div class="soc-grid" aria-busy="true" aria-label="Loading laps">
          {[0, 1, 2].map((i) => <div key={i} class="soc-skel tile" />)}
        </div>
      )}
      {k.items.length && !k.done ? (
        <div class="soc-more">
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
          <button type="button" ref={more} onClick={press}>Load more</button>
        </div>
      ) : null}
    </>
  )
}
