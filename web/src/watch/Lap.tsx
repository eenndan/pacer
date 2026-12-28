// One lap of the feed (WEB-214): its video filling the screen, or the lap driven again on its track art, with its telemetry over it.
// The video is tied to the lap by clipSync.ts; the figures are those of the frame on the screen. Only the lap in sight moves.
import { useFilm } from '../video/reels'
import { usePoster } from '../world/WorldPoster'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import { burst } from '../kit/Media'
import { Icon } from '../kit/Icon'
import { RankChip, LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { ClipSync } from '../social/clipSync'
import type { LapPost, UserProfile } from '../social/contracts'
import { to } from '../social/routes'
import { Poster, Words, preparing, useMedia } from '../social/ui'
import { Replay, Ticker, against, comet, hud, levelWith } from '../social/watchHud'
import { Acts, useLike } from './Acts'
import type { Around } from './around'
import { beginNow } from './begin'
import { Begun } from './Begun'
import { Panel } from './Panel'
import { Said, useAlong } from './Said'
import { Scrub } from './Scrub'
import { useSize, useTaps } from './use'
import { besideSaid, whoSaid } from '../social/quicker'
import './Lap.css'

/** What the page's keys and buttons ask of the item in sight. */
export interface Ctl {
  /** Where the lap is, 0..1. */
  place: () => number
  seek: (f: number) => void
  like?: () => void
  /** The comparison's address. */
  compare: () => void
  /** Inside the press itself: Safari lets a video start or sound only then (WEB-123). */
  films: () => HTMLVideoElement[]
  /** The comments were written in. */
  said?: () => void
}
export interface ItemProps {
  i: number
  n: number
  now: boolean
  /** Its video is wanted: it is in sight, or next. */
  film: boolean
  play: boolean
  rate: number
  sound: boolean
  fit: boolean
  hud: boolean
  said: boolean
  wide: boolean
  onToggle: () => void
  onFast: (on: boolean) => void
  /** The browser would not let it play: at all, or with its sound. */
  onRefused: (sound: boolean) => void
  give: (c: Ctl | null) => void
}
const THERE = ['loadeddata', 'seeked', 'playing', 'canplay', 'timeupdate'] as const
const HEAD = 0.19, FOOT = 0.23, SIDE = 0.13

export function Blur({ url }: { url: string }) {
  const c = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    // Once, by drawing it very small: a filter would be paid for at every frame.
    const img = new Image()
    img.onload = () => c.current?.getContext('2d')?.drawImage(img, 0, 0, 24, 14)
    img.src = url
    return () => { img.onload = null }
  }, [url])
  return <canvas ref={c} class="w-blur" width={24} height={14} aria-hidden="true" />
}

export function LapItem(props: ItemProps & { post: LapPost; around: Around | null; talking: boolean; onWho: (p: UserProfile) => void; onTalk: () => void; onHidden: () => void; drawn: () => void }) {
  const { post, now, play, sound, around, rate } = props, lap = post.trace, held = useRef(beginNow(post))
  if (!now) held.current = beginNow(post)   // what is learnt of the lap in sight waits until it comes again
  const begin = held.current, from = begin?.f ?? 0
  const tick = useMemo(() => { const t = new Ticker(); t.at(from); return t }, [])
  const { media, fraction } = useMedia(post)
  const [bad, spoilt] = useState(false), [shown, show] = useState<string | null>(null)
  const video = bad ? null : media?.video ?? null, url = props.film ? video?.url : undefined, live = !!url && shown === url
  const first = usePoster(media && !media.posterUrl ? post : null, '16:9', begin?.s ?? 'start'), still = !bad ? media?.posterUrl ?? first : null, soon = media?.state === 'ready' && !bad
  const film = useRef<HTMLVideoElement>(null), src = useFilm(url, film), figures = useRef<HTMLCanvasElement>(null), trail = useRef<HTMLCanvasElement>(null), pic = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null)
  const clip = useRef<ClipSync | null>(null), replay = useRef<Replay | null>(null), latest = useRef({ now, live })
  latest.current = { now, live }
  const box = useSize(stage)
  const rival = around?.rival, corners = around?.corners ?? []
  const along = useAlong(post, now && !!around)

  // ---- what moves -----------------------------------------------------------------------------------
  useEffect(() => {
    const v = film.current
    if (!url || !v) return
    let place = tick.f, off = false
    v.muted = true
    const s = (clip.current = new ClipSync(v, video!.t, (f) => { place = f }, (f) => { if (latest.current.live && latest.current.now) tick.at(v.paused ? tick.f : place, f) }, video!.fps))
    if (tick.f) s.seek(tick.f)   // on from where its replay has come
    // The picture takes the art's place once it is there. Looked for as it runs too: where it was not at rest in the one frame after each of the others, it played on unseen (SRV-96).
    const there = () => requestAnimationFrame(() => { if (!off && s.settled && !v.seeking && v.readyState >= 2) show(url) })
    for (const e of THERE) v.addEventListener(e, there)
    return () => {
      off = true
      for (const e of THERE) v.removeEventListener(e, there)
      s.close()
      clip.current = null
      v.pause()
      v.removeAttribute('src')   // lets go of the decoder and the file at once
      v.load()
    }
  }, [url])
  // Driven again by its own clock until there is a picture; under a still nothing moves before the video does.
  const driven = now && !live && !(still && soon)
  useEffect(() => {
    if (!driven) return
    const r = (replay.current = new Replay(lap.t, (f) => tick.at(f)))
    r.seek(tick.f)
    return () => { r.close(); replay.current = null }
  }, [driven])
  useEffect(() => { const r = replay.current; if (r) { r.rate = rate; if (r.playing !== play) r.toggle() } }, [driven, play, rate])
  useEffect(() => { if (film.current) film.current.playbackRate = rate }, [url, rate])
  useEffect(() => {
    const v = film.current
    if (!url || !v) return
    v.muted = !(now && sound)
    if (!now || !play) return v.pause()
    v.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError' && latest.current.now) props.onRefused(!v.muted) })
  }, [url, now, play, sound])
  const seek = (f: number) => { clip.current?.seek(f); if (replay.current) replay.current.seek(f); else tick.at(f, live ? undefined : f) }
  // A lap that comes into sight starts at its action (WEB-329), and stands there already as the next one.
  useLayoutEffect(() => { if (now && tick.f !== from) seek(from) }, [now])
  useEffect(() => { if (!now && tick.f !== from) seek(from) }, [from])

  // ---- what is drawn --------------------------------------------------------------------------------
  const show_ = props.hud && !props.talking, art = !live && !still
  useEffect(() => {
    if (!show_ || !figures.current) return
    // The laps before and after are drawn once the one in sight is on the screen (WEB-135).
    let off: (() => void) | null = null
    const make = () => { off = hud(figures.current!, tick, lap, rival) }
    const later = now ? (make(), 0) : window.setTimeout(make, 80)
    return () => { clearTimeout(later); off?.() }
  }, [lap, rival, show_])
  const room = props.talking && !props.wide ? { head: 0, foot: 0, side: 0 } : props.wide ? { head: 0.1, foot: 0.14, side: 0 } : { head: HEAD, foot: FOOT, side: SIDE }
  useEffect(() => { if (art && box && trail.current) return comet(trail.current, tick, lap, room, null) }, [art, !box, room.head, room.foot, room.side, lap])

  // ---- what is done --------------------------------------------------------------------------------
  const like = useLike(post, props.drawn), vs = around?.refs.mine.length ? against(rival)?.id ?? null : null
  const mine = around ? around.refs.isMine : !!post.mine
  useLayoutEffect(() => {
    if (!now) return
    props.give({ place: () => tick.f, seek, like: () => like(), compare: () => stage.current!.parentElement!.querySelector<HTMLElement>('.w-acts a[href^="#/compare"]')?.click(), films: () => (film.current ? [film.current] : []), said: along.again })
  })
  useEffect(() => { if (now) return () => props.give(null) }, [now])
  const taps = useTaps({ one: props.onToggle, two: (x, y) => { like(true); burst(pic.current!, x, y) }, hold: props.onFast })
  const [full, unfold] = useState(false)
  const pins = along.comments.map((c) => c.atM! / lap.lengthM)
  const record = rival === 'own' || (post.honour?.kind === 'record' && post.honour.stands)
  const panel = props.wide || (props.fit && !art && !props.talking)

  return (
    <article class={`w-item ${props.fit && !art ? 'fit' : ''} ${art ? 'art' : ''} ${props.hud ? '' : 'bare'}`} data-id={post.id} style={{ top: `${100 * props.i}%` }} aria-posinset={props.i + 1} aria-setsize={props.n} aria-label={`${post.author.name}, ${lapTime(post.lapTimeS)} at ${post.track.name}`} inert={!now}>
      <div class="w-stage" ref={stage}>
        <div class="w-pic" ref={pic} {...taps}>
          {still ? <Blur url={still} /> : null}
          {live ? null : still ? <Poster url={still} /> : box ? <><TrackArt line={lap} {...room} label="The lap driven again on its track" /><canvas ref={trail} class="w-trail" /></> : null}
          {url ? <video disableRemotePlayback key={url} ref={film} class={live ? 'seen' : ''} src={src} preload="auto" loop playsInline disablePictureInPicture tabIndex={-1} aria-label="The lap's video" onError={(e) => { if (e.currentTarget.getAttribute('src')) spoilt(true) }} /> : null}
        </div>
        <span class="w-shade" aria-hidden="true" />
        {now && !play ? <span class="w-paused" aria-hidden="true"><Icon name="play" fill size={36} /></span> : null}
        {show_ ? <canvas ref={figures} class="w-hud" role="img" aria-label="Lap clock, gap, place on the track and speed" /> : null}
        <div class="w-facts">
          {now ? <Said post={post} tick={tick} along={along} on={props.said && !props.talking} onOpen={props.onTalk} /> : null}
          {begin && !props.talking ? <Begun key={String(now)} tick={tick} t={lap.t} begin={begin} says={begin.says} onStart={() => seek(0)} /> : null}
          <p class="w-name"><a href={to.user(post.author.handle)}>{post.author.name}</a>{post.mine || post.source ? null : <span class="w-tag">{post.demo ? 'Demo' : 'Sample'}</span>}</p>
          <p class="w-time"><a href={to.lap(post.id)}><LapTime s={post.lapTimeS} size="l" /></a>{record ? <RankChip rank="record" /> : post.honour?.kind === 'best' && post.honour.stands ? <RankChip rank="pb" /> : null}</p>
          {/* The whole lap's result, there from the first metre: the film begins again at the line, and who waited for the end saw none (SRV-97.6). */}
          {rival && rival !== 'own' && !post.mine ? <p class="w-who">{rival.short === 'your best' ? whoSaid(post.author.name, 'you', post.lapTimeS - rival.lapTimeS, levelWith(lap, rival)) : besideSaid(post.lapTimeS - rival.lapTimeS, levelWith(lap, rival), rival.name)}</p> : null}
          <p class="w-where"><a href={to.track(post.track.id)}>{post.track.name}</a> · {post.vehicleClass}{media?.state === 'preparing' ? <span class="w-making"> · {preparing(fraction)}</span> : null}</p>
          {post.caption ? <p class={full ? 'w-cap full' : 'w-cap'} onClick={(e) => { if (!(e.target as Element).closest('a')) unfold(!full) }}><Words text={post.caption} mentions={post.mentions} /></p> : null}
        </div>
        <Scrub tick={tick} lap={lap} rival={rival} corners={corners} pins={pins} onSeek={seek} />
        {panel && !props.wide ? <Panel tick={tick} lap={lap} rival={rival} corners={corners} onSeek={seek} /> : null}
      </div>
      <Acts post={post} who={around?.who ?? null} mine={mine} vs={vs} talking={props.talking} onWho={props.onWho} onLike={() => like()} onTalk={props.onTalk} onHidden={props.onHidden} drawn={props.drawn} />
      {props.wide ? <Panel tick={tick} lap={lap} rival={rival} corners={corners} onSeek={seek} /> : null}
    </article>
  )
}
