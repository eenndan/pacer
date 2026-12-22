// The pieces the social pages share (WEB-98): the avatar, the canvases, a lap's card, a paged list,
// and one async hook with one way to say that something failed.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren, ComponentType } from 'preact'
import './social.css'
import { type CanvasSize, observeCanvasSize } from '../app/canvas'
import { U, kmh, lapTime } from '../app/format'
import { api } from './api'
import { fractionOf, isMaking, onClip } from './clipState'
import { SocialError, type FeedPage, type LapMedia, type Comment, type LapPost, type LapTrace, type Track, type User, type Visibility } from './contracts'
import { type Marks, begin, drawDay, drawMap, drawSpark } from './draw'
import { nothing, patchFeed, playOnOpen, type Kept } from './kept'
import type { Refs } from './refs'
import { to } from './routes'
import { countLaps } from './sessionLaps'

// The chunk every social page and the sheet share is named by this module.
export { telemetryOfLap, traceOfLap } from './fromSession'
export { lapsOfSession } from './sessionLaps'

export const day = (ms: number): string =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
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

export interface Loaded<T> { data: T | null; error: string | null; code: string | null; set: (v: T) => void; retry: () => void }
/** Runs `load` when `deps` change; an answer that arrives after the next question is dropped. */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [s, set] = useState<{ data: T | null; error: string | null; code: string | null }>({ data: null, error: null, code: null })
  const [n, again] = useState(0)
  useEffect(() => {
    let live = true
    set({ data: null, error: null, code: null })
    load().then((data) => live && set({ data, error: null, code: null }),
      (e) => live && set({ data: null, error: lineOf(e), code: e instanceof SocialError ? e.code : null }))
    return () => void (live = false)
  }, [...deps, n])
  return { ...s, set: (data) => set({ data, error: null, code: null }), retry: () => again(n + 1) }
}

export function Failed(props: { line: string; retry?: () => void }) {
  return (
    <p class="soc-failed" role="alert">
      <span>{props.line}</span>
      {props.retry ? <button type="button" onClick={props.retry}>Try again</button> : <a href="#/">Back to Home</a>}
    </p>
  )
}

/** A page, or a part of one, in a chunk of its own, fetched when it is opened. */
export function Later<P extends object>(props: { load: () => Promise<{ default: ComponentType<P> }>; with: P }) {
  const [P, set] = useState<ComponentType<P> | null>(null)
  const [error, say] = useState(false)
  useEffect(() => { props.load().then((m) => set(() => m.default), (e) => { console.error(e); say(true) }) }, [])
  if (error) return <Failed line="This page didn't load — check the connection and try again." />
  return P ? <P {...props.with} /> : <div class="soc-skel head" aria-busy="true" aria-label="Loading" />
}

/** Who may see a lap, in words. */
export const WHO: Record<Visibility, string> = { public: 'Public', followers: 'Followers', private: 'Only me' }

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

/** The page as it was opened: its title is Home's, and nothing takes the focus from the drop screen (WEB-102). */
const TITLE = document.title
let turned = false
addEventListener('hashchange', () => (turned = true), { once: true })
/** A page's heading: focused when the page opens, so a keyboard or a screen reader starts there. An empty
 *  `title` is Home's. */
export function Heading(props: { title: string; class?: string; children?: ComponentChildren }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = props.title ? `${props.title} — Pacer` : TITLE
  }, [props.title])
  useEffect(() => { if (props.title || turned) ref.current?.focus({ preventScroll: true }) }, [])
  return <h1 class={props.class} tabIndex={-1} ref={ref}>{props.children ?? props.title}</h1>
}

export function Avatar(props: { user: Pick<User, 'name' | 'avatarSeed'>; big?: boolean }) {
  const { user } = props
  const w = user.name.split(/\s+/).filter(Boolean)
  const initials = ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1]![0]! : '')).toUpperCase()
  return <span class={props.big ? 'soc-av big' : 'soc-av'} aria-hidden="true" style={{ background: `hsl(${user.avatarSeed % 360} 42% 34%)` }}>{initials}</span>
}

export function Canvas(props: { draw: (ctx: CanvasRenderingContext2D, size: CanvasSize) => void; deps: unknown[]; class: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const size = useRef<CanvasSize | null>(null)
  const draw = useRef(props.draw)
  draw.current = props.draw
  const paint = () => {
    if (ref.current && size.current?.w && size.current.h) draw.current(begin(ref.current, size.current), size.current)
  }
  useEffect(() => observeCanvasSize(ref.current!, (s) => { size.current = s; paint() }), [])
  useEffect(paint, props.deps)
  return <canvas ref={ref} class={props.class} role="img" aria-label={props.label} />
}

export const LapMap = (props: { trace: LapTrace; class: string; at?: number | null; width?: number; marks?: Marks }) => (
  <Canvas class={props.class} deps={[props.trace, props.at, props.marks]} draw={(c, s) => drawMap(c, s, props.trace, props.width, props.at, props.marks)}
    label={`The lap's line, coloured by speed from ${kmh(props.trace.minSpeed)} to ${kmh(props.trace.maxSpeed)} ${U.speed}`} />
)
export const TrackOutline = (props: { track: Track; class: string; marks?: Marks }) => (
  <Canvas class={props.class} deps={[props.track, props.marks]} draw={(c, s) => drawMap(c, s, props.track, undefined, null, props.marks)} label={`Outline of ${props.track.name}`} />
)

/** What the lap was when it was shared (contracts.ts Honour): a record, one since beaten, a personal best. */
function Honours(props: { post: LapPost }) {
  const h = props.post.honour
  if (!h || (!h.stands && (h.kind === 'best' || h.byS === null))) return null
  return <span class={h.stands ? 'soc-tag own' : 'soc-tag'} title={h.byS === null ? undefined : `By ${h.byS.toFixed(3)} s when it was shared`}>{h.kind === 'best' ? 'Personal best' : h.stands ? 'Class record' : 'Former record'}</span>
}

export function Tags(props: { post: LapPost }) {
  const { post } = props
  return (
    <span class="soc-tags">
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

export function Byline(props: { post: LapPost }) {
  const { author, createdAt } = props.post
  return (
    <div class="soc-by">
      <a class="soc-who" href={to.user(author.handle)}>
        <Avatar user={author} />
        <span><b>{author.name}</b> <span class="note">@{author.handle}</span></span>
      </a>
      <time class="note" dateTime={new Date(createdAt).toISOString()}>{day(createdAt)}</time>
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
    api.save(post.id, !on).then((r) => { Object.assign(post, r); patchFeed(post.id, r); set(!!r.savedByMe) }, (e) => { set(on); say(failed(e)) })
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
    return () => { live = false; off() }
  }, [post.id, post.media?.state])
  return { media: post.media, fraction: fractionOf(post.id) }
}
export const preparing = (f: number | null): string => (f === null ? 'Preparing video…' : `Preparing video ${Math.round(f * 100)}%`)

const PLAY = 'M8 5.5v13l11-6.5z'
/** A card's picture: the video's first frame with the lap's line in its corner, or the line alone. No
 *  <video> here, so no video byte is read until the lap is opened. */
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
      <img src={media.posterUrl} alt="" loading="lazy" decoding="async" />
      <LapMap trace={post.trace} class="soc-inset" width={2} />
      {ready ? <svg class="soc-play" viewBox="0 0 24 24" aria-hidden="true"><path d={PLAY} /></svg>
        : media.state === 'preparing' ? <span class="soc-badge">{preparing(fraction)}</span> : null}
    </a>
  )
}

/** A session's lap times, each a dot, the best in the accent (WEB-109). */
function Day(props: { session: NonNullable<LapPost['session']> }) {
  const { laps, bestN } = props.session, { medianS } = countLaps(props.session)
  return (
    <>
      <Canvas class="soc-spark" deps={[props.session]} draw={(c, s) => drawDay(c, s, props.session)} label={`The times of ${laps.length} laps, the best in lap ${bestN}`} />
      <span class="note tnum">Best in lap {bestN} · typical {lapTime(medianS)}</span>
    </>
  )
}

/** A lap in the feed, or a session: its best lap, and the day around it. */
export function LapCard(props: { post: LapPost }) {
  const { post } = props, { session } = post, href = session ? to.session(post.id) : to.lap(post.id)
  return (
    <article class="soc-card" aria-label={`${post.author.name}, ${session ? `a session of ${session.laps.length} laps, ` : ''}${lapTime(post.lapTimeS)} at ${post.track.name}`}>
      <Byline post={post} />
      <div class="soc-card-main">
        <Thumb post={post} session={!!session} />
        <div class="soc-card-facts">
          <a class="soc-time tnum" href={href}>{lapTime(post.lapTimeS)}</a>
          <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>
          <Tags post={post} />
          {session ? <Day session={session} /> : (
            <>
              <Canvas class="soc-spark" deps={[post.trace]} draw={(c, s) => drawSpark(c, s, post.trace)}
                label={`Speed over the lap, ${kmh(post.trace.minSpeed)} to ${kmh(post.trace.maxSpeed)} ${U.speed}`} />
              <span class="note tnum">{kmh(post.trace.minSpeed)}–{kmh(post.trace.maxSpeed)} {U.speed}</span>
            </>
          )}
        </div>
      </div>
      {post.caption ? <p class="soc-caption">{post.caption}</p> : null}
      <div class="soc-acts">
        <LikeButton post={post} />
        <a class="soc-act" href={href}>{plural(post.commentCount, 'comment')}</a>
        <SaveButton post={post} small />
      </div>
    </article>
  )
}

/** A lap in a grid: a profile's, a track's (where a session opens as one), the shelf's (`both`: always the lap). */
export function LapTile(props: { post: LapPost; by?: boolean | 'both' }) {
  const { post } = props
  return (
    <a class="soc-tile" href={post.session && props.by !== 'both' ? to.session(post.id) : to.lap(post.id)}>
      <LapMap trace={post.trace} class="soc-map" width={3} />
      <span class="soc-tile-time tnum">{lapTime(post.lapTimeS)}</span>
      <span class="soc-tile-what">{props.by === 'both' ? `${post.author.name} · ${post.track.name}` : props.by ? post.author.name : post.track.name}</span>
      <span class="note">{day(post.createdAt)}</span>
      <Tags post={post} />
    </a>
  )
}

/** Pages of laps: the next one is fetched as its button nears the window; the button is there for a
 *  keyboard, and for a page that failed. `kept` outlives the list, so Back finds it as it was. */
export function LapList(props: { load: (cursor: string | null) => Promise<FeedPage>; kept?: Kept; grid?: boolean; by?: boolean | 'both'; empty: ComponentChildren }) {
  const [own] = useState(nothing)
  const k = props.kept ?? own
  const [, draw] = useState(0)
  const [error, say] = useState<string | null>(null)
  const more = useRef<HTMLButtonElement>(null)
  const busy = useRef(false)
  const live = useRef(true)
  const load = async () => {
    if (busy.current || k.done) return
    busy.current = true
    say(null)
    try {
      const p = await props.load(k.next)
      if (!live.current) return
      const seen = new Set(k.items.map((q) => q.id))
      k.items = [...k.items, ...p.items.filter((q) => !seen.has(q.id))]
      k.next = p.next
      k.done = p.next === null
      draw((n) => n + 1)
    } catch (e) {
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = false
    }
  }
  useEffect(() => {
    live.current = true
    if (k.items.length) scrollTo(0, k.y)
    else void load()
    const y = () => { if (live.current && /social|home/.test(document.body.className)) k.y = scrollY }
    addEventListener('scroll', y, { passive: true })
    return () => {
      live.current = false
      removeEventListener('scroll', y)
    }
  }, [])
  useEffect(() => {
    // Re-observed after every page: a button still in view then asks for the next at once.
    if (!more.current || k.done || error) return
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && void load(), { rootMargin: '600px' })
    io.observe(more.current)
    return () => io.disconnect()
  }, [k.items.length, k.done, error])

  if (error && !k.items.length) return <Failed line={error} retry={() => void load()} />
  if (k.done && !k.items.length) return <div class="soc-empty">{props.empty}</div>
  const cls = props.grid ? 'soc-grid' : 'soc-list'
  return (
    <>
      {k.items.length ? (
        <div class={cls}>{k.items.map((p) => (props.grid ? <LapTile key={p.id} post={p} by={props.by} /> : <LapCard key={p.id} post={p} />))}</div>
      ) : (
        <div class={cls} aria-busy="true" aria-label="Loading laps">
          {[0, 1, 2].map((i) => <div key={i} class={props.grid ? 'soc-skel tile' : 'soc-skel card'} />)}
        </div>
      )}
      {k.items.length && !k.done ? (
        <div class="soc-more">
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
          <button type="button" ref={more} onClick={() => void load()}>Load more</button>
        </div>
      ) : null}
    </>
  )
}
