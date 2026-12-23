// Watch (WEB-118): laps one after another, each filling the screen, to learn from by watching. A lap plays its shared
// video with its telemetry over it, tied to the frame shown by clipSync.ts as on the lap's own page; one without a video
// is driven again on its map. Only the lap in sight and its two neighbours are in the page, and at most the one in sight,
// the one that leaves and the one ahead have a <video>: the next lap's first frame is decoded before it is asked for.

import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import './watch.css'
import { lapTime } from '../app/format'
import { frameAt } from '../video/shownFrame'
import { api } from './api'
import { ClipSync, FPS } from './clipSync'
import type { LapPost, User, UserProfile } from './contracts'
import { onGone, standing } from './gone'
import { keepWatching, patchFeed, refreshFeed, refreshFollowing, watching, whereOf, without, type Watching } from './kept'
import { ICON, Icon } from './LapVideo'
import { fractionAt } from './maths'
import { type Refs, loadRefs } from './refs'
import { to } from './routes'
import { Avatar, LikeButton, Later, More, NotYet, SaveButton, Tags, Words, Poster, failed, lineOf, plural, preparing, useAsync, useMedia } from './ui'
import { type Live, type Playing, type Record_, Replay, hud, replayMap, saidAt } from './watchHud'

/** From one lap to the next by a key, a button or the wheel, ms; and how long the scroll rests before the lap is looked into. */
const GLIDE = 220, REST = 140
const still = matchMedia('(prefers-reduced-motion: reduce)')

/** What the lap in sight and the bar under it say to each other. */
interface Bar {
  clip: Playing | null
  /** The lap is at `f` now: played there, or put there. */
  at: (f: number) => void
  /** The browser would not let it play: at all, or with its sound. */
  refused: (sound: boolean) => void
}

function Lap(props: { post: LapPost; i: number; n: number; now: boolean; film: boolean; play: boolean; sound: boolean; record: Record_; bar: Bar; onToggle: () => void; children: ComponentChildren }) {
  const { post, now, play, sound, record, bar } = props, lap = post.trace
  const { media, fraction } = useMedia(post)
  const [bad, spoilt] = useState(false)
  const video = bad ? null : media?.video ?? null, url = props.film ? video?.url : undefined, has = !!video
  // Driven on its map until its film was ready: the map stays, at rest, until the film shows that place. Its first frame had
  // come up under the map's clock where the seek there took a while (WEB-139).
  const driven = useRef(false), [there, come] = useState(false), filmed = has && (there || !driven.current)
  const film = useRef<HTMLVideoElement>(null), figures = useRef<HTMLCanvasElement>(null), map = useRef<HTMLCanvasElement>(null)
  const drawn = useRef<Live[]>([]), at = useRef(0), seen = useRef(0), clip = useRef<Playing | null>(null), inSight = useRef(now)
  inSight.current = now
  const handed = useRef<Playing | null>(null)
  /** A frame of the film is on the screen: until a seek has brought another, the figures are its own (WEB-141). */
  const pictured = useRef(false)
  const show = (f: number, pic = pictured.current ? seen.current : f) => { at.current = f; seen.current = pic; for (const d of drawn.current) d.at(f, pic) }
  const moved = (f: number) => { if (inSight.current) { show(f, f); bar.at(f) } }

  useEffect(() => {
    const make = () => {
      drawn.current = [hud(figures.current!, lap, record, filmed), ...(filmed ? [] : [replayMap(map.current!, lap)])]
      show(at.current)
    }
    // The laps before and after are drawn once the one in sight is on the screen (WEB-135).
    const later = inSight.current ? (make(), 0) : setTimeout(make, 60)
    return () => { clearTimeout(later); for (const d of drawn.current) d.close(); drawn.current = [] }
  }, [lap, record, filmed])

  useEffect(() => {
    const v = film.current
    if (!url || !v) return
    let off = !driven.current, told = NaN
    if (off && media!.posterUrl) { pictured.current = true; show(at.current, 0) }   // the poster is the film's first frame
    const s = new ClipSync(v, video!.t, moved, (f) => {
      if (!off || (pictured.current && seen.current === f)) return
      pictured.current = true
      show(inSight.current ? at.current : f, f)
    }, video!.fps)
    clip.current = s
    v.muted = true
    if (now && at.current) s.seek(at.current)   // it was made while its lap was driven on the map: on from there
    const look = () => {
      if (off || !s.settled || v.seeking || !(Math.abs(told - v.currentTime) < 0.5)) return
      off = pictured.current = true
      const f = fractionAt(video!.t, told)
      show(f, f)
      if (inSight.current) bar.at(f)
      come(true)
    }
    const next = (_: number, m: VideoFrameCallbackMetadata) => { told = frameAt(v, m.mediaTime, 1 / (video!.fps ?? FPS)) ?? told; look(); if (!off) v.requestVideoFrameCallback(next) }
    const frames = 'requestVideoFrameCallback' in v
    if (!off && frames) v.requestVideoFrameCallback(next)
    // The frame may be told of before the seek is; and at rest Chrome does not always tell of it, though it is there: two frames on, it is taken so.
    const landed = () => {
      look()
      if (!off && (!frames || v.paused)) requestAnimationFrame(() => requestAnimationFrame(() => { if (!frames || v.paused) told = (v as HTMLVideoElement).currentTime; look() }))
    }
    for (const e of ['seeked', 'playing']) v.addEventListener(e, landed)
    return () => {
      off = true
      for (const e of ['seeked', 'playing']) v.removeEventListener(e, landed)
      driven.current = pictured.current = false
      come(false)
      s.close()
      clip.current = null
      v.pause()
      v.removeAttribute('src')   // lets go of the decoder and the file at once
      v.load()
    }
  }, [url])

  useEffect(() => {
    if (has || !now) return
    driven.current = true
    const r = clip.current = new Replay(lap.t, moved)
    r.seek(at.current)
    return () => { r.close(); clip.current = null }
  }, [has, now, lap])

  // A lap that comes into sight starts at its line.
  useEffect(() => {
    if (!now) return
    if (at.current) { show(0); clip.current?.seek(0) }
    bar.at(0)
    return () => { if (bar.clip === handed.current) bar.clip = null }   // the next lap may have taken it already
  }, [now])

  useEffect(() => {
    const v = film.current, c = clip.current
    if (now) bar.clip = handed.current = c && { get playing() { return c.playing }, toggle: () => c.toggle(), seek: (f) => { c.seek(f); show(f); bar.at(f) } }
    if (!c) return
    if (!url || !v) { if (c.playing !== (now && play)) c.toggle(); return }
    v.muted = !(now && sound)
    if (!now || !play) return v.pause()
    v.play().catch((e: DOMException) => {
      if (e.name !== 'NotAllowedError' || !inSight.current) return
      bar.refused(!v.muted)
    })
  }, [url, has, now, play, sound])

  return (
    <article class="w-lap" data-id={post.id} style={{ top: `${100 * props.i}%` }} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`${post.author.name}, ${lapTime(post.lapTimeS)} at ${post.track.name}`} inert={!now}>
      <div class={filmed ? 'w-pic' : 'w-pic map'} onClick={props.onToggle}>
        {filmed && media!.posterUrl ? <Poster url={media!.posterUrl} /> : null}
        {url ? <video key={url} ref={film} src={url} preload="auto" loop playsInline disablePictureInPicture disableRemotePlayback tabIndex={-1} aria-label="The lap's video" onError={(e) => { if (e.currentTarget.getAttribute('src')) spoilt(true) }} /> : null}
        {filmed ? null : <canvas ref={map} role="img" aria-label="The lap driven again on its map" />}
        {media?.state === 'preparing' ? <span class="soc-badge">{preparing(fraction)}</span> : null}
        {now && !play ? <svg class="soc-play" viewBox="0 0 24 24" aria-hidden="true"><path d={ICON.play} /></svg> : null}
      </div>
      <canvas ref={figures} class="w-hud" role="img" aria-label={filmed ? 'Speed, lap time, gap to the class record, and the place on the map' : 'Speed, lap time, gap to the class record, and the speed over the lap'} />
      {props.children}
    </article>
  )
}

/** What is asked of the lap in sight once the scroll rests on it. */
interface Known { id: string; refs: Refs; who: UserProfile }

function Facts(props: { post: LapPost; known: Known | null; onComments: () => void; onWho: (p: UserProfile) => void; onHidden: () => void; comments: boolean }) {
  const { post, known } = props, { author } = post
  const [error, say] = useState<string | null>(null)
  const mine = known?.refs.isMine, who = known?.who, own = known ? [...known.refs.mine, ...known.refs.open.laps] : []
  const follow = () => {
    say(null)
    api.follow(author.handle, !who!.following).then((p) => { refreshFollowing(); props.onWho(p) }, (e) => say(failed(e)))
  }
  return (
    <div class="w-facts">
      <div class="w-who">
        <a class="soc-who" href={to.user(author.handle)}><Avatar user={author} /><span><b>{author.name}</b> <span class="note">@{author.handle}</span></span></a>
        <button type="button" class={who && !mine ? undefined : 'none'} aria-pressed={!!who?.following} aria-label={`Follow ${author.name}`} onClick={follow}>{who?.following ? 'Following' : 'Follow'}</button>
      </div>
      <p class="w-what"><a class="soc-time tnum" href={to.lap(post.id)}>{lapTime(post.lapTimeS)}</a> <a class="soc-track" href={to.track(post.track.id)}>{post.track.name}</a>{post.media ? null : <span class="note">No video</span>}</p>
      <Tags post={post} />
      {post.caption ? <p class="soc-caption"><Words text={post.caption} mentions={post.mentions} /></p> : null}
      <div class="soc-acts">
        <LikeButton post={post} onChange={() => patchFeed(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount })} />
        <button type="button" class="soc-act w-say" aria-expanded={props.comments} aria-label={plural(post.commentCount, 'comment')} onClick={props.onComments}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11.5h-8.5L7 20.5v-4H4z" /></svg><span class="tnum">{post.commentCount}</span>
        </button>
        <SaveButton post={post} small />
        {own.length ? <a class="soc-act accent" href={to.lap(post.id, own[0]!.id)}>Compare with my lap</a>
          : <NotYet label="Compare with my lap" why={known ? `Open a recording under Analyse, or share a lap at ${post.track.name}, to compare.` : undefined} say={say} />}
        <a class="soc-act" href={to.lap(post.id)}>Open the lap</a>
        <span class={mine === false ? undefined : 'none'}><More about={{ user: author, post }} onHidden={props.onHidden} /></span>
      </div>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </div>
  )
}

const thread = () => import('./Comments')

/** `onSaid`: how many there are is another number now, and it stands on the lap. */
function Said(props: { post: LapPost; me: User | null; onSaid: () => void; place: () => number; onGo: (f: number) => void; onHidden: () => void; close: () => void }) {
  const { post } = props
  const list = useAsync(() => api.comments(post.id), [post.id])
  const [pin, setPin] = useState<number | null>(null)
  const say = useRef<HTMLInputElement>(null), end = useRef<HTMLButtonElement>(null)
  useEffect(() => end.current?.focus(), [])
  const onHidden = () => { props.onHidden(); list.retry() }
  return (
    <aside class="w-side" aria-label="Comments">
      <div class="w-side-head">
        {post.commentsFor ? null : <button type="button" class="soc-act" onClick={() => { setPin(props.place()); say.current?.focus() }}>Comment on this place</button>}
        <button type="button" ref={end} class="soc-act" aria-label="Close the comments" onClick={props.close}><Icon d={CROSS} /></button>
      </div>
      <Later load={thread} with={{ post, me: props.me, onHidden, list: { ...list, set: (l) => { list.set(l); props.onSaid() } }, corners: [], pin, setPin, say, onGo: props.onGo }} />
    </aside>
  )
}

const CROSS = 'M6 6l12 12M18 6L6 18', UP = 'M5.5 15l6.5-6.5 6.5 6.5', DOWN = 'M5.5 9l6.5 6.5L18.5 9'

/** The laps to go through: those handed over (kept.ts), else the lap asked for and then everyone's, newest first. */
function lapsFrom(id: string | null): Watching {
  const w = watching()
  if (w && (id === null || w.items.some((p) => p.id === id))) return w
  const fresh: Watching = { items: [], next: null, done: false, load: (c) => api.feed(c), home: null }
  keepWatching(fresh)
  return fresh
}

export default function Watch(props: { id: string | null }) {
  const [k] = useState(() => lapsFrom(props.id))
  const [, draw] = useState(0), again = () => draw((x) => x + 1)
  const [i, setI] = useState(() => Math.max(0, k.items.findIndex((p) => p.id === props.id)))
  const [settled, settle] = useState(true)
  /** Which way the last lap went, and which one it was: what to have ready, and what to keep until it is out of sight. */
  const way = useRef({ i, dir: 1, from: i })
  if (way.current.i !== i) way.current = { i, dir: i > way.current.i ? 1 : -1, from: way.current.i }
  const [play, setPlay] = useState(!still.matches), [sound, setSound] = useState(false), [hidden, hide] = useState(document.hidden)
  const [error, say] = useState<string | null>(null), [told, tell] = useState<string | null>(null)
  const [known, know] = useState<Known | null>(null), [talk, setTalk] = useState(false)
  const root = useRef<HTMLDivElement>(null), laps = useRef<HTMLDivElement>(null), range = useRef<HTMLInputElement>(null)
  const post = k.items[i], n = k.items.length

  // ---- the laps -----------------------------------------------------------------------------------

  const busy = useRef(false), live = useRef(true)
  const load = async () => {
    if (busy.current || k.done) return
    busy.current = true
    say(null)
    try {
      const first = !k.items.length && props.id ? await standing(() => api.post(props.id!)).catch(() => { tell("That lap isn't here any more. These are."); return null }) : null
      if (first && live.current) { k.items = [first]; again() }
      const p = await standing(() => k.load(k.next)), seen = new Set(k.items.map((q) => q.id))
      if (!live.current) return
      k.items = [...k.items, ...p.items.filter((q) => !seen.has(q.id))]
      k.next = p.next
      k.done = p.next === null
      again()
    } catch (e) {
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = false
    }
  }
  useEffect(() => { if (i > n - 4 && !error) void load() }, [i, n])

  // The record of each class met, asked for once.
  const records = useRef(new Map<string, LapPost | null | undefined>()), unanswered = useRef(new Set<string>())
  const recordOf = (p: LapPost): Record_ => {
    const key = `${p.track.id}|${p.vehicleClass}`, all = records.current
    if (!all.has(key)) {
      all.set(key, undefined)
      standing(() => api.leaderboard(p.track.id, { vehicleClass: p.vehicleClass })).then((b) => { all.set(key, b[0]?.post ?? null); if (live.current) again() }, () => void unanswered.current.add(key))
    }
    const r = all.get(key)
    return r && r.id === p.id ? 'own' : r
  }

  // At rest on a lap: its address, what the reader has to do with it, and the film of the one ahead.
  useEffect(() => {
    if (!settled || !post) return
    history.replaceState(history.state, '', to.watch(post.id))
    // A record that wasn't answered is asked for again at each rest, not at each frame (WEB-134).
    if (unanswered.current.size) { for (const key of unanswered.current) records.current.delete(key); unanswered.current.clear(); again() }
    let on = true
    const film = (p: LapPost, media: LapPost['media']) => { if (media) { Object.assign(p, { media }); again() } }
    Promise.all([loadRefs(post.id), api.user(post.author.handle)]).then(async ([refs, who]) => {
      if (!on) return
      know({ id: post.id, refs, who })
      if (!post.media?.video) film(post, refs.post.media)
      // Changed since the list was asked for (WEB-132), in another tab say. Not its trace, which is being played, nor what is counted beside the buttons.
      const { author, caption, mentions, vehicleClass, conditions, visibility, editedAt, honour, toRecordS, goal, commentsFor } = refs.post
      Object.assign(post, { author, caption, mentions, vehicleClass, conditions, visibility, editedAt, honour, toRecordS, goal, commentsFor })
      again()
      const next = k.items[i + way.current.dir]
      // Asked for whatever it has: with its film in hand already (Home had played it), one blocked in another tab stayed (WEB-133).
      if (next) await api.post(next.id).then((p) => { if (next.media?.state === 'ready' && !next.media.video) film(next, p.media) }, gone(next))
    }).catch(gone(post))
    return () => void (on = false)
  }, [settled, post?.id])

  /** Gone since the list was asked for, or not this reader's to see any more: that one alone goes from here. */
  const gone = (p: LapPost) => (e: unknown) => { if (live.current && k.items[latest.current.i]?.id === post?.id && (e as { code?: string }).code === 'not-found') drop((q) => q.id === p.id) }
  const drop = (gone: (p: LapPost) => boolean) => {
    const { i, items } = latest.current   // as last shown: some may have gone from the list by themselves
    k.items = k.items.filter((p) => !gone(p))
    setI(items.slice(0, i).filter((p) => k.items.includes(p)).length)
    again()
  }
  // Gone by what the reader did, here or in another tab: neither it nor a neighbour stays for a frame (WEB-138).
  useLayoutEffect(() => onGone((gone) => { records.current.clear(); without(k, gone, whereOf(k.home)); drop(() => false) }), [])
  const onHidden = () => {
    const by = post?.author.id
    refreshFeed()
    keepWatching(k)
    setTalk(false)
    api.hidden().then(({ muted, blocked }) => { const out = new Set([...muted, ...blocked].map((u) => u.id)); if (by && out.has(by)) drop((p) => out.has(p.author.id)) }, () => {})
  }

  // ---- from one to the next -----------------------------------------------------------------------

  const height = () => laps.current!.getBoundingClientRect().height
  /** A glide is under way: the scroll is this page's, not the reader's. */
  const glide = useRef(0), rest = useRef(0)
  const stop = () => { cancelAnimationFrame(glide.current); glide.current = 0; laps.current?.style.removeProperty('scroll-snap-type') }
  const rested = () => { clearTimeout(rest.current); rest.current = window.setTimeout(() => settle(true), REST) }
  /** Whether it plays is said with it: a render later, the lap that comes had begun for a reader who asked for less motion. */
  const come = (j: number) => { settle(false); setTalk(false); setI(j); setPlay(!still.matches) }
  const go = (j: number) => {
    if (j < 0 || j > n || j === i) return
    dragged.current = false
    come(j)
  }
  // Put where the lap is, over a moment when it was asked for by a key.
  const towards = useRef(-1)
  useLayoutEffect(() => {
    const el = laps.current!, h = height(), from = el.scrollTop, by = i * h - from
    if (dragged.current || (glide.current && towards.current === i)) return   // on its way; only the list has grown
    towards.current = i
    stop()
    if (settled || still.matches || Math.abs(by) < 1) { el.scrollTop = i * h; if (!settled) rested(); return }
    el.style.scrollSnapType = 'none'
    const t0 = performance.now()
    const tick = (t: number) => {
      const x = Math.min(1, Math.max(0, t - t0) / GLIDE)
      el.scrollTop = from + by * (1 - (1 - x) ** 3)
      if (x < 1) glide.current = requestAnimationFrame(tick)
      else { stop(); rested() }
    }
    glide.current = requestAnimationFrame(tick)
  }, [i, n])
  /** The finger, or whatever else scrolls the page itself. */
  const dragged = useRef(false)
  const onScroll = () => {
    if (glide.current || !laps.current) return   // its last scroll is told a frame after the page was left (WEB-132)
    const j = Math.min(n, Math.max(0, Math.round(laps.current.scrollTop / height())))
    rested()
    if (j === i) return
    dragged.current = true
    come(j)
  }
  useEffect(() => { if (settled) dragged.current = false }, [settled])

  const latest = useRef({ go, i, items: k.items })
  latest.current = { go, i, items: k.items }
  // In the frame it opens in: a key pressed before it had the focus was lost (WEB-137).
  useLayoutEffect(() => {
    live.current = true
    const el = laps.current!, nav = document.getElementById('nav'), title = 'Watch — Pacer'
    document.title = title
    if (nav) nav.inert = true
    root.current!.focus({ preventScroll: true })
    // One lap to a turn of the wheel, whatever its size; a trackpad's glide, which fades for a second, is no second turn.
    let sum = 0, last = 0, was = 0, armed = true, since = 0
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      e.preventDefault()
      const d = e.deltaY * (e.deltaMode ? 30 : 1), t = e.timeStamp
      if (t - last > 150 || (t - since > 400 && Math.abs(d) > 1.5 * was + 8)) { sum = 0; armed = true }
      last = t
      was = Math.abs(d)
      sum += d
      if (!armed || Math.abs(sum) < 30) return
      armed = false
      since = t
      latest.current.go(latest.current.i + Math.sign(sum))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const sized = new ResizeObserver(() => { if (!glide.current) el.scrollTop = latest.current.i * height() })
    sized.observe(el)
    const seen = () => hide(document.hidden), calm = () => { if (still.matches) setPlay(false) }
    document.addEventListener('visibilitychange', seen)
    still.addEventListener('change', calm)
    return () => {
      live.current = false
      if (nav) nav.inert = false
      stop()
      clearTimeout(rest.current)
      sized.disconnect()
      document.removeEventListener('visibilitychange', seen)
      still.removeEventListener('change', calm)
    }
  }, [])
  // Each lap plays as it comes, but for a reader who asked for less motion. What had the focus may have gone with its lap.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    setPlay(!still.matches)
    if (!root.current!.contains(document.activeElement) || document.activeElement!.closest('.w-lap')) root.current!.focus({ preventScroll: true })
  }, [post?.id])

  // ---- the bar ------------------------------------------------------------------------------------

  const place = useRef({ f: 0, told: 0 })
  const write = () => {
    const r = range.current
    if (!r) return
    place.current.told = performance.now()
    r.value = String(Math.round(1000 * place.current.f))
    if (post) r.setAttribute('aria-valuetext', saidAt(post.trace, recordOf(post), place.current.f))
  }
  const bar = useMemo((): Bar => ({ clip: null, at: () => {}, refused: () => {} }), [])
  bar.at = (f) => {
    place.current.f = f
    if (!bar.clip?.playing || performance.now() - place.current.told > 200) write()
  }
  bar.refused = (withSound) => (withSound ? setSound(false) : setPlay(false))
  useEffect(write, [play, post?.id, n])
  const seek = useCallback((f: number) => bar.clip?.seek(f), [])
  // On the <video> itself, inside the press: Safari lets a video sound, or start at all on a phone saving its battery, only
  // while the press is being handled, and the effects that follow it are too late (WEB-123).
  const onFilm = (f: (v: HTMLVideoElement) => void) => { const v = laps.current!.querySelector<HTMLVideoElement>('.w-lap:not([inert]) video'); if (v) f(v) }
  const toggle = () => { if (!post) return; if (!play) onFilm((v) => void v.play().catch(() => {})); setPlay(!play) }
  const listen = () => { onFilm((v) => { v.muted = sound }); setSound(!sound) }

  const back = (e?: Event) => {
    e?.preventDefault()
    if (k.home) history.back()
    else location.replace('#/')
  }
  // Back to the button that opened them for a keyboard, which would start again at the page's top (WEB-149).
  const closeTalk = () => { setTalk(false); (document.activeElement?.matches(':focus-visible') && laps.current!.querySelector<HTMLElement>('.w-lap:not([inert]) .w-say') || root.current!).focus({ preventScroll: true }) }
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'Escape') { e.preventDefault(); return talk ? closeTalk() : back() }
    if (el.matches('input[type=text], textarea')) return
    if (e.key === ' ' && !el.closest('button, a')) { e.preventDefault(); if (!e.repeat) toggle(); return }
    if (el.closest('.w-side')) return
    if (e.key === 'm') return listen()
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && el !== range.current) {
      e.preventDefault()
      return seek(Math.min(1, Math.max(0, place.current.f + (e.key === 'ArrowLeft' ? -0.02 : 0.02))))
    }
    const by = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    if (!e.repeat || settled) go(i + by)
  }

  /** A button pressed by a pointer keeps no focus, so Space plays and pauses still; by a key, it does. */
  const letGo = (e: MouseEvent) => { if (e.detail && (e.target as Element).closest('button, input')) root.current!.focus({ preventScroll: true }) }

  const { dir, from } = way.current
  const slots = [i - 1, i, i + 1].filter((j) => j >= 0 && j <= n), d = known && known.id === post?.id ? known : null
  return (
    <div class={talk ? 'w talk' : 'w'} ref={root} tabIndex={-1} role="region" aria-label="Watch laps" onKeyDown={key}>
      <h1 class="soc-sr">Watch</h1>
      <p class="soc-sr" role="status">{post && settled ? `Lap ${i + 1}: ${post.author.name}, ${lapTime(post.lapTimeS)} at ${post.track.name}` : ''}</p>
      <div class="w-top">
        <a href={k.home ?? '#/'} aria-label="Close" title="Close (Esc)" onClick={back}><Icon d={CROSS} /></a>
        {told ? <p class="note" role="status">{told}</p> : null}
      </div>
      <div class="w-laps" ref={laps} tabIndex={-1} onClick={letGo} onScroll={onScroll} onTouchStart={() => { if (glide.current) { stop(); rested() } }}>
        <i style={{ height: `${100 * (n + 1)}%` }} aria-hidden="true" />
        {slots.map((j) => {
          const p = k.items[j]
          if (!p) return (
            <div key="end" class="w-lap w-end" style={{ top: `${100 * j}%` }} inert={j !== i} aria-busy={!k.done && !error}>
              {error ? <p class="soc-failed" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Try again</button></p>
                : k.done ? <><p>{n ? 'That was every lap here.' : 'No laps here yet.'}</p><p class="soc-next">{n ? <button type="button" onClick={() => { settle(true); setI(0) }}>Back to the first</button> : null}<a class="soc-btn" href="#/">Home</a></p></>
                  : <div class="soc-skel map" aria-label="Loading laps" />}
            </div>
          )
          return (
            <Lap key={p.id} post={p} i={j} n={k.done ? n : -1} now={j === i} film={j === i || j === i + dir || (!settled && j === from)} play={play && !hidden} sound={sound} record={recordOf(p)} bar={bar} onToggle={toggle}>
              <Facts post={p} known={j === i ? d : null} comments={talk && j === i} onComments={() => setTalk(!talk)} onWho={(who) => know((k) => (k?.who.user.id === who.user.id ? { ...k, who } : k))} onHidden={onHidden} />
            </Lap>
          )
        })}
      </div>
      <div class="w-bar" onClick={letGo}>
        <button type="button" aria-label={play ? 'Pause' : 'Play'} title={play ? 'Pause (Space)' : 'Play (Space)'} aria-disabled={!post} onClick={toggle}><Icon d={play ? ICON.pause : ICON.play} /></button>
        <input type="range" ref={range} min={0} max={1000} step={5} aria-label="Position on the lap" onInput={(e) => seek(Number(e.currentTarget.value) / 1000)} />
        <button type="button" class="line" aria-label="Sound" title="Sound (M)" aria-pressed={sound} onClick={listen}><Icon d={sound ? ICON.on : ICON.off} /></button>
        <button type="button" class="line" aria-label="Previous lap" title="Previous lap (↑)" aria-disabled={i === 0} onClick={() => go(i - 1)}><Icon d={UP} /></button>
        <button type="button" class="line" aria-label="Next lap" title="Next lap (↓)" aria-disabled={i >= n} onClick={() => go(i + 1)}><Icon d={DOWN} /></button>
      </div>
      {talk && post ? <Said key={post.id} post={post} me={d?.refs.me ?? null} onSaid={again} place={() => { setPlay(false); return place.current.f }} onGo={seek} onHidden={onHidden} close={closeTalk} /> : null}
    </div>
  )
}
