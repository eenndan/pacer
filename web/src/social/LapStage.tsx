// The picture a lap's page opens with (WEB-215): its video from edge to edge, or its line under floodlights, with the time and the
// lap's standing on it; its driver is in the page's own row (WEB-332). A tap plays and stops, two like. What moves at each frame is written straight into the page.

import { inWords } from '../kit/inWords'
import { isLevel } from '../compare/level'
import { useFilm } from '../video/reels'
import { usePoster } from '../world/WorldPoster'
import { useEffect, useLayoutEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, kmh, lapTime } from '../app/format'
import { Heat } from '../kit/Heat'
import { Icon } from '../kit/Icon'
import type { Drawing } from '../compare/drawing'
import { PlaceLayer } from '../place/PlaceLayer'
import { LapTime, RankChip } from '../kit/marks'
import { burst } from '../kit/Media'
import { reducedMotion } from '../kit/theme'
import { TrackArt, placeOf } from '../kit/TrackArt'
import { ClipSync, type Clip } from './clipSync'
import type { ClipVideo, Comment, LapPost, LapTrace } from './contracts'
import { shouldPlay } from './kept'
import { type Cursor, LineClip, onSeen, write } from './lapCursor'
import type { Corner } from './learn'
import { Waiting } from './LapVideo'
import './lapStage.css'
import { atFraction, fractionAt, markOf } from './maths'
import { to } from './routes'
import { Later, useMedia } from './ui'
import { secs } from './quicker'

const RATES = [1, 0.5, 0.25] as const, SAID = { 1: '1×', 0.5: '½×', 0.25: '¼×' } as const
type Rate = (typeof RATES)[number]

/** The dot on the art: the one thing that renders with the cursor. */
function Art(props: { trace: LapTrace; cursor: Cursor }) {
  const [at, set] = useState(props.cursor.at), box = useRef<HTMLDivElement>(null)
  useEffect(() => onSeen(props.cursor, box.current!, set), [props.cursor])
  return <div ref={box} class="k-art"><TrackArt line={props.trace} at={at} foot={0.3} /></div>
}
/** The lap a corner is held against, driven beside this one while the corner goes round, where there is no film: both begin it together (SRV-103). `b`: laid on `a` place by place. */
export interface Rival { a: LapTrace; b: LapTrace }
function Other(props: { of: LapTrace; it: Rival; from: number; cursor: Cursor; w: number; h: number }) {
  const { it, from, w, h } = props, dot = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const { px, py } = placeOf({ line: props.of, foot: 0.3 }, w, h), n = px.length - 1
    const put = (f: number) => {
      const g = Math.min(1, fractionAt(it.b.t, atFraction(it.b.t, from) + atFraction(it.a.t, f) - atFraction(it.a.t, from)))
      const i = Math.min(n - 1, Math.floor(g * n)), r = g * n - i
      if (n > 0) dot.current!.style.transform = `translate(${px[i]! + (px[i + 1]! - px[i]!) * r}px, ${py[i]! + (py[i + 1]! - py[i]!) * r}px)`
    }
    put(props.cursor.at)
    return props.cursor.on(put)
  }, [it, from, w, h])
  return <span ref={dot} class="ls-other" />
}
/** The corners' numbers beside the line, on the outside of each bend: "which one is C2, which one the last?" was asked by seven of eight (SRV-103). */
function Numbers(props: { of: LapTrace; corners: readonly Corner[]; rival: Rival | null; /** Where the corner that goes round begins. */ from: number; cursor: Cursor }) {
  const box = useRef<HTMLDivElement>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => set({ w: e!.contentRect.width, h: e!.contentRect.height })); ro.observe(box.current!); return () => ro.disconnect() }, [])
  const { px, py } = size.w ? placeOf({ line: props.of, foot: 0.3 }, size.w, size.h) : { px: [], py: [] }, n = px.length - 1
  return (
    <div ref={box} class="ls-numbers" aria-hidden="true">{n > 0 ? props.corners.map((c) => {
      const f = Math.round(((c.enter + c.exit) / 2) * n), a = Math.max(0, f - 2), b = Math.min(n, f + 2), dx = px[b]! - px[a]!, dy = py[b]! - py[a]!, l = Math.hypot(dx, dy) || 1, out = c.left ? OFF : -OFF
      // Clear of what says which end of the colours is slow: "C4slow" (seen by seven of ten, SRV-101).
      const x = Math.max(12, Math.min(size.w - 12, px[f]! - (dy / l) * out)), y = Math.max(10, py[f]! + (dx / l) * out), clear = Math.abs(y - KEY.y) < 16 && x > size.w - KEY.w ? size.w - KEY.w : x
      return <b key={c.n} style={{ left: `${clear}px`, top: `${y}px` }}>C{c.n}</b>
    }) : null}{n > 0 && props.rival ? <Other of={props.of} it={props.rival} from={props.from} cursor={props.cursor} w={size.w} h={size.h} /> : null}</div>
  )
}
const OFF = 24
/** Where the key of the colours stands (lapStage.css .ls-heat): its middle from the top, and how far it reaches from the right. */
const KEY = { y: 84, w: 146 }

interface Props {
  post: LapPost; isMine: boolean; cursor: Cursor; sync: MutableRef<Clip | null>; corners: readonly Corner[]
  /** "3rd of 12"; null: it ranks nowhere, or not known yet. */
  place: string | null
  looping: Corner | null; /** How good the corner is that goes round (cornerSays.ts). */ judged: string; rival: Rival | null; onLoop: (c: Corner | null) => void; onLike: () => void; onPlaying: (on: boolean) => void
  /** What was said at a place was pressed (WEB-219). */
  onSaid: (c: Comment) => void
  /** It does not begin by itself: the reader has come to one place. */
  still?: boolean
  /** The comments' drawings, each shown where the picture stands still at its place; `drawn`: the one that was pressed (WEB-238). */
  drawings: readonly Drawing[]; drawn: Drawing | null
  /** The glass is out: draw. null: nothing was. */
  drawing: boolean; onDrew: (d: Drawing | null) => void
  /** Whether there is a video to draw on. */
  onFilm: (on: boolean) => void
}
/** The least height a comment takes over the foot, px; with large letters it has many lines, and the speed stands over it. */
const roomFor = (): number => { const rem = parseFloat(getComputedStyle(document.documentElement).fontSize); return rem > 16 ? 17 * rem : 100 }
const glass = () => import('./LapDraw'), NEAR_M = 1.5

export function LapStage(props: Props) {
  const { post, cursor, sync, corners, looping } = props, { trace } = post
  const { media, fraction } = useMedia(post)
  const film: ClipVideo | null = media?.video ?? null
  /** From a list one knows that there is a film and not where (kept.ts `knownLap`): its picture stands, and the lap does not set off without it (SRV-96). */
  const coming = !film && media?.state === 'ready'
  const box = useRef<HTMLDivElement>(null), el = useRef<HTMLVideoElement>(null), speed = useRef<HTMLElement>(null), clock = useRef<HTMLSpanElement>(null), bar = useRef<HTMLInputElement>(null)
  const [playing, setPlaying] = useState(false), [muted, mute] = useState(true), [rate, setRate] = useState<Rate>(1), [bad, fail] = useState(false), [full, setFull] = useState(false)
  const told = useRef(props.onPlaying)
  told.current = props.onPlaying
  const says = (on: boolean) => { setPlaying(on); told.current(on) }

  useLayoutEffect(() => {
    const v = el.current, want = !coming && shouldPlay(post.id)
    let off: () => void
    if (v && film) {
      const s = new ClipSync(v, film.t, (f) => cursor.set(f), undefined, film.fps)
      sync.current = s
      if (cursor.at) s.seek(cursor.at)
      v.muted = true
      const on = () => says(true), end = () => says(false)
      v.addEventListener('play', on)
      v.addEventListener('pause', end)
      off = () => { v.removeEventListener('play', on); v.removeEventListener('pause', end); s.close(); v.pause(); v.removeAttribute('src'); v.load() }
    } else {
      const s = new LineClip(trace.t, (f) => cursor.set(f), says)
      sync.current = s
      off = () => s.close()
    }
    // A video runs by itself, without sound, unless less motion or less data is asked for.
    const thrift = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData
    if (!props.still && !coming && (want || (film && !thrift)) && !reducedMotion()) sync.current.toggle()
    return () => { sync.current = null; off() }
  }, [film?.url, post.id, coming])
  useEffect(() => { const s = sync.current; if (el.current) el.current.playbackRate = rate; if (s instanceof LineClip) s.rate = rate }, [rate, film?.url])
  useEffect(() => { if (el.current) el.current.muted = muted }, [muted, film?.url])
  useLayoutEffect(() => {
    // A speed that nobody asked for, at the line, and a clock at nought: they come with the first metre (SRV-101).
    box.current!.toggleAttribute('data-first', true)
    const paint = (f: number) => {
      if (f > 0) box.current?.removeAttribute('data-first')
      write(speed.current, kmh(atFraction(trace.speed, f)))
      write(clock.current, lapTime(atFraction(trace.t, f)))
      const b = bar.current
      if (b) { b.value = String(Math.round(f * 1000)); b.parentElement!.style.setProperty('--at', `${f * 100}%`); inWords(b, `${lapTime(atFraction(trace.t, f))}, ${kmh(atFraction(trace.speed, f))} ${U.speed}`) }
    }
    paint(cursor.at)
    return onSeen(cursor, box.current!, paint, bar.current)
  }, [post.id])
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const [near, setNear] = useState<Drawing | null>(null), drawable = !!film && !bad
  useEffect(() => { props.onFilm(drawable) }, [drawable])
  useEffect(() => {
    if (playing || !drawable) return setNear(null)
    const by = (d: Drawing, f: number) => Math.abs(d.at - f) * trace.lengthM, look = (f: number) => setNear(props.drawn && by(props.drawn, f) <= NEAR_M ? props.drawn : [...props.drawings].filter((d) => by(d, f) <= NEAR_M).sort((a, b) => by(a, f) - by(b, f))[0] ?? null)
    look(cursor.at)
    return cursor.on(look)
  }, [playing, drawable, props.drawings, props.drawn])

  // What was said at a place stands over what is written at the foot, however many lines that has (large letters, a wide font); where that leaves it no room it is not shown, and is in the thread.
  const foot = useRef<HTMLDivElement>(null), [clear, room] = useState({ foot: 0, none: false })
  useLayoutEffect(() => {
    const look = () => { const h = 60 + foot.current!.offsetHeight; room((was) => { const none = box.current!.offsetHeight - h < roomFor(); return was.foot === h && was.none === none ? was : { foot: h, none } }) }, ro = new ResizeObserver(look)
    ro.observe(foot.current!); ro.observe(box.current!)
    return () => ro.disconnect()
  }, [])

  const src = useFilm(film?.url, el), first = usePoster(media?.posterUrl ? null : post, '16:9', media ? 'start' : undefined)
  const toggle = () => sync.current?.toggle()
  const last = useRef({ t: 0, timer: 0 })
  useEffect(() => () => clearTimeout(last.current.timer), [])
  const tap = (e: MouseEvent) => {
    const l = last.current
    if (!e.detail) return toggle()
    clearTimeout(l.timer)
    if (e.timeStamp - l.t < 280) { l.t = 0; props.onLike(); return burst(box.current!, e.clientX, e.clientY) }
    l.t = e.timeStamp
    // On the name of a corner: that corner. Four of six pressed it to see it, and had the lap from its beginning (SRV-101).
    const c = [...box.current!.querySelectorAll('.ls-numbers > b')].findIndex((b) => { const r = b.getBoundingClientRect(); return Math.hypot(r.x + r.width / 2 - e.clientX, r.y + r.height / 2 - e.clientY) < 24 }), on = props.corners[c]
    l.timer = window.setTimeout(on && on.n !== looping?.n ? () => props.onLoop(on) : toggle, 240)
  }
  const honour = post.honour?.stands ? markOf(post) : null
  const making = media && !film && !coming
  return (
    <div ref={box} data-lap-media class={`ls ${film ? 'film' : 'art'} ${playing ? 'playing' : ''} ${props.drawing ? 'pen' : near ? 'drawn' : ''}`} data-theme="dark">
      <div class="ls-pic">
        {film ? <video disableRemotePlayback ref={el} key={film.url} src={src} poster={media!.posterUrl ?? first ?? undefined} preload="auto" playsInline aria-label="The lap's video" onError={() => fail(true)} />
          : (making || coming) && (media!.posterUrl ?? first) ? <img src={(media!.posterUrl ?? first)!} alt="" /> : <>{/* The picture it was opened by, in Explore: gone here, two of two missed it (SRV-101). */}{first ? <img class="ls-was" src={first} alt="" /> : null}<Art trace={trace} cursor={cursor} /></>}
      </div>
      <span class="ls-scrim" />
      {film || ((making || coming) && (media!.posterUrl ?? first)) ? null : <><Heat class="ls-heat" /><Numbers of={trace} corners={corners} rival={looping ? props.rival : null} from={looping?.enter ?? 0} cursor={cursor} /></>}
      <button type="button" class="ls-hit" aria-label={playing ? 'Pause' : 'Play'} onClick={tap} />
      <div class="ls-top">
        {honour ? <RankChip rank={honour} title={post.honour!.byS === null ? undefined : isLevel(post.honour!.byS, post.honour!.levelS) ? `${secs(post.honour!.byS)} from the one before, too close for GPS to be sure` : `By ${post.honour!.byS.toFixed(3)} s when it was shared`}>{honour === 'record' ? 'Class record' : 'Personal best'}</RankChip> : null}
      </div>
      <div class="ls-hud" aria-hidden="true"><b ref={speed} /><i>{U.speed}</i><span ref={clock} /></div>
      {making ? <div class="ls-making"><Waiting post={post} isMine={props.isMine} fraction={fraction} /></div> : null}
      {bad ? <p class="ls-bad" role="alert">This browser can't play this video.</p> : null}
      <span class="soc-sr" role="status">{looping && props.judged ? `C${looping.n}: ${props.judged}` : ''}</span>
      <div class="ls-foot" ref={foot}>
        <LapTime s={post.lapTimeS} size="xl" />
        <span class="ls-where"><a href={to.track(post.track.id)}>{post.track.name}</a> · {post.vehicleClass}{post.conditions === 'Dry' ? '' : ` · ${post.conditions}`} · top {kmh(trace.maxSpeed)} {U.speed}</span>
        {looping && props.judged ? <span class="ls-stand"><b>C{looping.n}</b> {props.judged[0]!.toLowerCase() + props.judged.slice(1)}{props.rival && !film ? <i class="ls-key">, the blue dot</i> : null}</span> : post.toRecordS || props.place ? <span class="ls-stand">{post.toRecordS ? <>{secs(post.toRecordS)} slower than the record</> : null}{post.toRecordS && props.place ? ' · ' : null}{props.place}</span> : null}
      </div>
      <PlaceLayer post={post} place={() => cursor.at} playing={playing} corners={corners} round={looping} onOpen={props.onSaid} foot={near ? 64 : Math.max(166, clear.foot)} class={clear.none && !near ? 'none' : ''} />
      {props.drawing || near ? <Later quiet load={glass} with={{ post, video: el, cursor, shown: props.drawing ? null : near, onDone: props.onDrew }} /> : null}
      <div class="ls-bar">
        <button type="button" class="k-icon-btn" aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'}: Space. A second on or back: arrows. Next corner: Shift and an arrow down`} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} fill size={22} /></button>
        <div class="ls-scrub">
          {corners.map((c) => <i key={c.n} style={{ left: `${c.apex * 100}%` }} />)}
          {looping ? <em style={{ left: `${looping.enter * 100}%`, width: `${(looping.exit - looping.enter) * 100}%` }} /> : null}
          <input ref={bar} type="range" min={0} max={1000} step={1} aria-label="Place on the lap" onInput={(e) => { const f = Number(e.currentTarget.value) / 1000; cursor.set(f); sync.current?.seek(f) }} />
        </div>
        {looping ? <button type="button" class="ls-chip on" aria-label={`Stop looping C${looping.n}`} onClick={() => props.onLoop(null)}>C{looping.n}<Icon name="x" size={14} /></button> : null}
        <button type="button" class="ls-chip" aria-label={`Speed ${rate}×`} onClick={() => setRate(RATES[(RATES.indexOf(rate) + 1) % RATES.length]!)}>{SAID[rate]}</button>
        {film ? <button type="button" class="k-icon-btn" aria-label="Sound" aria-pressed={!muted} onClick={() => mute(!muted)}><Icon name={muted ? 'speaker-slash' : 'speaker-high'} size={22} /></button> : null}
        {document.fullscreenEnabled ? <button type="button" class="k-icon-btn ls-full" aria-label={full ? 'Leave full screen' : 'Full screen'} onClick={() => void (full ? document.exitFullscreen() : box.current!.requestFullscreen()).catch(() => {})}><Icon name={full ? 'arrows-in' : 'arrows-out'} size={22} /></button> : null}
      </div>
    </div>
  )
}
