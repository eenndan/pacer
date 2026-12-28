// A lap on Home (WEB-98, WEB-213): the picture first, its own video or the line it drove, with what matters written on it; then what to do
// about it, of which Compare is the one that has a word. A session is a row of three pictures: the lap, the day, what was found in it.

import { gently } from '../kit/theme'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import './feed.css'
import { lapTime } from '../app/format'
import { openSend } from '../community/send'
import { againstMine } from '../compare/href'
import { lapLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime, RankChip } from '../kit/marks'
import { Media, burst } from '../kit/Media'
import { toast } from '../kit/toast'
import { savedSays } from './savedSays'
import { TrackArt } from '../kit/TrackArt'
import { ago, when as onDate } from '../kit/time'
import { api } from './api'
import type { LapPost, LapTrace, SessionLaps, User } from './contracts'
import { follow, patchFeed, playOnOpen, refreshFeed } from './kept'
import { openWith } from './openLap'
import { to } from './routes'
import { countLaps } from './counted'
import { failed, Later, plural, preparing, useMedia, Words } from './ui'
import { type Who, useOff } from './who'
import { reducedMotion } from '../kit/theme'
import { isSample } from '../world/poster'
import { usePoster } from '../world/WorldPoster'
import { besideSaid, secs, whoSaid } from './quicker'

const said1 = () => import('./TopComment')

// ---- the head and the foot, which every kind of post has ----------------------------------------------------

export const When = (props: { at: number }) => <time dateTime={new Date(props.at).toISOString()} title={onDate(props.at)}>{ago(props.at)}</time>

export function PostHead(props: { user: User; at: number; who: Who | null; mine?: boolean; more?: (from: HTMLElement) => void; line?: ComponentChildren }) {
  const { user, who } = props, [on, set] = useState(false), offered = !!who && !props.mine && user.id !== who.me && !user.id.startsWith('f:') && (on || !who.follows(user.id))
  const press = () => {
    set(!on)
    follow(user.handle, !on, () => set(false)).catch((e) => { set(on); toast(failed(e), { bad: true, ...signIn(e) }) })
  }
  return (
    <header class="fd-head">
      <a class="fd-who" href={to.user(user.handle)}>
        <Avatar user={user} size={36} />
        <span class="fd-name"><b>{user.name}</b><span class="k-meta">{props.line ? <>{props.line} · </> : null}<When at={props.at} />{who?.sample(user.id) && !props.mine ? ' · Sample' : ''}</span></span>
      </a>
      {offered ? <button type="button" class={`fd-follow ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`Follow ${user.name}`} onClick={press}>{on ? <Icon name="check" size={14} /> : null}{on ? 'Following' : 'Follow'}</button> : null}
      {props.more ? <button type="button" class="k-icon-btn" aria-label={`More about ${user.name}'s post`} aria-haspopup="dialog" onClick={(e) => props.more!(e.currentTarget)}><Icon name="dots-three" /></button> : null}
    </header>
  )
}
/** Someone signed out did something: the way to a profile is in the answer. */
export const signIn = (e: unknown): { action?: { label: string; run: () => void } } =>
  (e as { code?: string }).code === 'signed-out' ? { action: { label: 'Set up', run: () => (location.hash = '#/me') } } : {}

export const count = (n: number): string => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k`)

export function Heart(props: { on: boolean; n: number; press: () => void }) {
  return (
    <button type="button" class={`fd-act fd-like ${props.on ? 'on' : ''}`} aria-pressed={props.on} aria-label={`Like, ${plural(props.n, 'like')}`} onClick={props.press}>
      <Icon name="heart" fill={props.on} /><span class="tnum" key={props.n}>{count(props.n)}</span>
    </button>
  )
}

/** Two lines, and the rest at a tap. */
export function Caption(props: { by: string; href?: string; children: ComponentChildren; long: boolean }) {
  const [open, set] = useState(false)
  return (
    <p class={`fd-caption ${open || !props.long ? 'open' : ''}`}>
      <span>{props.href ? <a href={props.href}><b>{props.by}</b></a> : <b>{props.by}</b>} {props.children}</span>
      {props.long && !open ? <button type="button" aria-label="more of the caption" onClick={() => set(true)}>more</button> : null}
    </p>
  )
}

// ---- what is written on a picture -----------------------------------------------------------------------------

const lines = new WeakMap<LapTrace, string>()
function speedLine(t: LapTrace): string {
  let d = lines.get(t)
  if (!d) {
    const span = Math.max(1, t.maxSpeed - t.minSpeed), n = t.speed.length
    d = t.speed.map((v, i) => `${i ? 'L' : 'M'}${((300 * i) / (n - 1)).toFixed(1)} ${(26 - ((v - t.minSpeed) / span) * 24).toFixed(1)}`).join('')
    lines.set(t, d)
  }
  return d
}
/** Speed over the lap, slow low and fast high. */
export const SpeedLine = (props: { trace: LapTrace }) => <svg class="fd-speed" viewBox="0 0 300 28" preserveAspectRatio="none" aria-hidden="true"><path class="area" d={`${speedLine(props.trace)}V28H0Z`} /><path d={speedLine(props.trace)} /></svg>

function Over(props: { post: LapPost; film: boolean; note?: string; /** Who was quicker, this driver or the reader; without a lap of the reader's, how far from the record. */ beside?: ComponentChildren }) {
  const { post } = props, h = post.honour, record = post.toRecordS === 0 || (h?.kind === 'record' && h.stands)
  return (
    <>
      <span class={`fd-top ${post.demo && props.film ? 'low' : ''}`}>
        {record && !post.demo ? <RankChip rank="record">Record</RankChip> : h?.kind === 'best' && h.stands ? <RankChip rank="pb" /> : null}
        {post.demo && !props.film ? <span class="fd-glass">Demo</span> : null}
        {post.visibility === 'public' || post.source ? null : <span class="fd-glass"><Icon name="lock-simple" size={14} />{post.visibility === 'private' ? 'Only me' : 'Followers'}</span>}
        {post.source ? <span class="fd-glass"><Icon name="file-arrow-up" size={14} />From a file</span> : null}
        {props.note ? <span class="fd-glass">{props.note}</span> : null}
      </span>
      <span class="fd-foot">
        <span class="fd-facts">
          <LapTime s={post.lapTimeS} size="l" />
          <a class="fd-place" href={to.track(post.track.id)}><b>{post.track.name}</b> · {post.vehicleClass}{post.conditions === 'Dry' ? '' : ` · ${post.conditions}`}</a>
          {props.beside ?? (post.toRecordS ? <span class="fd-gap">{secs(post.toRecordS)} slower than the record</span> : null)}
        </span>
        {props.film ? <span class="fd-mini"><TrackArt line={post.trace} bare width={3} /></span> : null}
        {props.film ? null : <SpeedLine trace={post.trace} />}
      </span>
    </>
  )
}

// ---- a session's other pictures ---------------------------------------------------------------------------------

/** Every lap of the day as a bar, the quicker the taller; the best in heat. */
function Day(props: { session: SessionLaps }) {
  const { laps, bestN } = props.session, { bestS, medianS } = countLaps(props.session), top = Math.max(medianS + 2.2 * Math.max(0.05, medianS - bestS), bestS + 0.2)
  const h = (t: number) => Math.max(6, 100 * (1 - Math.min(1, (t - bestS) / (top - bestS)) * 0.94)), w = 300 / laps.length
  return (
    <span class="fd-day" data-theme="dark">
      <span class="fd-day-head"><b>{plural(laps.length, 'lap')}</b><span>typical {lapTime(medianS)}</span></span>
      <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={`The times of ${laps.length} laps; the best is lap ${bestN}`}>
        {laps.map((l, i) => <rect key={l.n} class={l.n === bestN ? 'best' : l.off ? 'off' : ''} x={i * w + w * 0.14} width={w * 0.72} y={100 - h(l.timeS)} height={h(l.timeS)} rx={Math.min(2, w * 0.2)} />)}
      </svg>
      <span class="fd-day-foot"><span>Lap {laps[0]!.n}</span><span>Lap {laps[laps.length - 1]!.n}</span></span>
    </span>
  )
}
/** From the first lap that counts to the best one. */
function Found(props: { session: SessionLaps }) {
  const counted = props.session.laps.filter((l) => !l.off), first = counted[0], best = counted.find((l) => l.n === props.session.bestN)
  if (!first || !best || first === best) return null
  let low = Infinity
  const steps = counted.slice(0, counted.indexOf(best) + 1).map((l) => (low = Math.min(low, l.timeS))), lo = best.timeS, hi = first.timeS, n = steps.length
  const X = (i: number) => (300 * i) / (n - 1), Y = (t: number) => (6 + (88 * (hi - t)) / (hi - lo || 1)).toFixed(1)
  const d = steps.map((t, i) => (i ? `H${X(i).toFixed(1)}V${Y(t)}` : `M0 ${Y(t)}`)).join('')
  return (
    <span class="fd-day" data-theme="dark">
      <span class="fd-found">{(first.timeS - best.timeS).toFixed(3)}<small> s</small></span>
      <span class="fd-day-head"><span>quicker than lap {first.n}, by lap {best.n}</span></span>
      <svg viewBox="0 -4 300 108" preserveAspectRatio="none" aria-hidden="true"><path class="area" d={`${d}V104H0Z`} /><path class="step" d={d} /></svg>
      <span class="fd-day-foot"><span>{lapTime(first.timeS)}</span><span>{lapTime(best.timeS)}</span></span>
    </span>
  )
}

/** Pictures side by side under a finger, with a dot for each and arrows for a mouse. */
export function Carousel(props: { children: ComponentChildren[]; label: string }) {
  const all = props.children.filter(Boolean), [i, set] = useState(0), box = useRef<HTMLDivElement>(null)
  const go = (n: number) => box.current!.scrollTo({ left: n * box.current!.clientWidth, behavior: gently() })
  return (
    <div class="fd-carousel" role="group" aria-label={props.label}>
      <div class="fd-slides" ref={box} onScroll={(e) => { const b = e.currentTarget; set(Math.round(b.scrollLeft / Math.max(1, b.clientWidth))) }}>
        {all.map((c, n) => <div key={n} class="fd-slide" aria-hidden={n !== i} inert={n !== i}>{c}</div>)}
      </div>
      {i > 0 ? <button type="button" class="k-icon-btn on-media fd-prev" aria-label="Previous picture" onClick={() => go(i - 1)}><Icon name="caret-left" size={20} /></button> : null}
      {i < all.length - 1 ? <button type="button" class="k-icon-btn on-media fd-next" aria-label="Next picture" onClick={() => go(i + 1)}><Icon name="caret-right" size={20} /></button> : null}
      <span class="fd-dots" aria-hidden="true">{all.map((_, n) => <i key={n} class={n === i ? 'on' : ''} />)}</span>
    </div>
  )
}

// ---- the post ---------------------------------------------------------------------------------------------------------

/** `i` of `n`: its place in the list, n −1 while more follow. `leave`: a page is opened from this card (Back comes to it). */
export function LapCard(props: { post: LapPost; i: number; n: number; who: Who | null; leave: () => void }) {
  const { post, who } = props, { session } = post, href = session ? to.session(post.id) : to.lap(post.id)
  const { media, fraction } = useMedia(post)
  const [liked, setLiked] = useState({ on: post.likedByMe, n: post.likeCount }), [saved, setSaved] = useState(!!post.savedByMe)
  const box = useRef<HTMLElement>(null), busy = useRef(false)
  const like = async (on: boolean) => {
    if (busy.current || on === liked.on) return
    busy.current = true
    setLiked({ on, n: liked.n + (on ? 1 : -1) })   // at once; put back if it fails
    try {
      const r = await api.like(post.id, on)
      Object.assign(post, r)
      patchFeed(post.id, r)
      setLiked({ on: r.likedByMe, n: r.likeCount })
    } catch (e) {
      setLiked(liked)
      toast(failed(e), { bad: true, ...signIn(e) })
    }
    busy.current = false
  }
  const save = () => {
    const on = !saved
    setSaved(on)
    api.save(post.id, on).then((r) => {
      Object.assign(post, r)
      patchFeed(post.id, r)
      savedSays(post.id, on)
    }, (e) => { setSaved(!on); toast(failed(e), { bad: true, ...signIn(e) }) })
  }
  const open = () => {
    props.leave()
    if (media?.state === 'ready' && media.video && !session) playOnOpen(post.id)
    openWith(box.current!.querySelector<HTMLElement>('.k-media'), href)
  }
  // Its words, or who sees it: said on the card, and by the menu when it is opened once more.
  const [, draw] = useState(0), again = () => void api.post(post.id).then((p) => { Object.assign(post, p); patchFeed(post.id, p); draw((n) => n + 1) }, () => {})
  const more = (from: HTMLElement) => void (post.mine ? import('./FeedMore').then((m) => m.openMine(post, again)) : import('./FeedMore').then((m) => m.openMore(post, from)))
  const comments = (id?: string) => void import('./Comments').then((m) => m.openComments(post, { onHidden: (blocked) => { if (blocked) refreshFeed() }, ...(id ? { show: { id } } : {}) }))
  const best = who?.best(post) ?? null, off = useOff(post, best)
  const still = usePoster(media?.posterUrl ? null : post, '4:5')
  const said = `${lapTime(post.lapTimeS)} at ${post.track.name}`, film = media?.posterUrl ?? still ?? undefined, ready = media?.state === 'ready' && media.video
  // A sample lap's video is drawn when it is to play; that of a card which has come near the window, quietly before (WEB-226).
  const drawn = () => import('../watch/begin').then((m) => m.filmOf(post))
  useEffect(() => {
    if (ready || !isSample(post) || reducedMotion()) return
    const t = setTimeout(() => void drawn().catch(() => {}), 1200)
    return () => clearTimeout(t)
  }, [post.id])
  const art = <TrackArt line={post.trace} run={!film} foot={0.27} />
  const picture = (
    <Media key="lap" label={`Open the ${session ? 'session' : 'lap'}: ${said}`} poster={film} art={art} src={ready || (media?.state === 'ready' && isSample(post)) ? drawn : undefined} scrim sound onOpen={open} onLike={() => void like(true)}>
      <Over post={post} beside={off === null || post.mine ? undefined : <span class="fd-gap"><b>{whoSaid(post.author.name, 'you', off, lapLevel(post, best))}</b></span>} film={!!film || !!ready} note={media?.state === 'preparing' ? preparing(fraction) : session ? plural(session.laps.length, 'lap') : undefined} />
    </Media>
  )
  return (
    <article ref={box} data-lap={post.id} class="fd-card fd-post" tabIndex={-1} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`${post.author.name}, ${session ? `a session of ${session.laps.length} laps, ` : ''}${said}`}>
      <PostHead user={post.author} at={post.createdAt} who={who} mine={post.mine} more={more} />
      <div class="fd-media">
        {session ? <Carousel label="The session">{[picture, <Day key="day" session={session} />, Found({ session })]}</Carousel> : picture}
      </div>
      <div class="fd-acts">
        <Heart on={liked.on} n={liked.n} press={() => {
          if (!liked.on) { const b = box.current!.querySelector('.fd-like')!; b.classList.remove('pop'); void (b as HTMLElement).offsetWidth; b.classList.add('pop') }
          void like(!liked.on)
        }} />
        <button type="button" class="fd-act" aria-label={plural(post.commentCount, 'comment')} aria-haspopup="dialog" onClick={() => comments()}><Icon name="chat-circle" /><span class="tnum">{count(post.commentCount)}</span></button>
        <button type="button" class="fd-act" aria-label="Send" aria-haspopup="dialog" onClick={(e) => void openSend({ kind: 'lap', postId: post.id }, e.currentTarget)}><Icon name="paper-plane-tilt" /></button>
        <a class="fd-compare" href={againstMine(post, best?.id)} onClick={props.leave} title={off === null ? 'Compare this lap' : besideSaid(off, lapLevel(post, best), 'your best here')}>
          <Icon name="square-split-horizontal" two size={20} />Compare
        </a>
        <button type="button" class={`fd-act fd-save ${saved ? 'on' : ''}`} aria-pressed={saved} aria-label="Save" onClick={save}><Icon name="bookmark-simple" fill={saved} /></button>
      </div>
      {post.caption ? <Caption by={post.mine ? 'You' : post.author.name} href={post.mine ? '#/me' : to.user(post.author.handle)} long={post.caption.length > 90}><Words text={post.caption} mentions={post.mentions} /></Caption> : null}
      {post.commentCount ? <><div class="fd-said"><Later quiet load={said1} with={{ post, open: comments }} /></div><button type="button" class="fd-comments" aria-haspopup="dialog" onClick={() => comments()}>{post.commentCount === 1 ? 'View 1 comment' : `View all ${post.commentCount} comments`}</button></> : null}
    </article>
  )
}

export { burst }

/** The post before it is there: the same boxes. */
export const CardSkeleton = () => (
  <div class="fd-post fd-skel" aria-hidden="true">
    <div class="fd-head"><Skeleton w={36} h={36} radius="50%" /><span class="fd-name"><Skeleton w={132} h={13} /><Skeleton w={72} h={11} /></span></div>
    <div class="fd-media"><Skeleton class="k-media" radius="inherit" /></div>
    <div class="fd-acts"><Skeleton w={210} h={28} /></div>
  </div>
)
