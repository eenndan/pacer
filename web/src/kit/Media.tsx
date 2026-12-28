// A picture that moves (WEB-203): the poster at once, then its video, muted, while it is the one nearest the middle of the window.
// One plays at a time in the whole page. A tap opens (or stops and goes on), two like, with a heart at the finger.
import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useFilm } from '../video/reels'
import { Icon } from './Icon'
import { reducedMotion } from './theme'
import './Media.css'

export interface Clip { url: string; at: number; live: (box: HTMLElement) => void }
export interface MediaProps {
  /** Its still; without one, `art` stands in its place. */
  poster?: string
  /** What stands under the video when there is no poster: a <TrackArt>. */
  art?: ComponentChildren
  /** The video, or the way to ask for it, called when it is about to play: where it begins, s, and what is done with this box once it plays. */
  src?: string | (() => Promise<Clip | null>)
  /** Width over height, as css says it: '4 / 5'. */
  ratio?: string
  fit?: 'cover' | 'contain'
  /** Played by itself while in view. Never with reduced motion or a data saver: a play button then. */
  auto?: boolean
  /** One tap: opens. Without it a tap stops the video and lets it go on. */
  onOpen?: () => void
  /** Two taps: likes, and never takes it back. */
  onLike?: () => void
  /** The dark foot under what is written on it. */
  scrim?: boolean
  /** Sound's button, top right. */
  sound?: boolean
  /** What it shows, for a screen reader; the open button's name when there is `onOpen`. */
  label: string
  /** Over the picture: figures, chips. They take no taps, but the buttons and links among them do. */
  children?: ComponentChildren
  onVideo?: (v: HTMLVideoElement | null) => void
  onTime?: (s: number) => void
  class?: string
}

interface Player { box: HTMLElement; part: number; play: () => void; stop: () => void }
const all = new Map<Element, Player>()
let on: Player | null = null, asked = 0
const io = new IntersectionObserver((es) => {
  for (const e of es) { const p = all.get(e.target); if (p) p.part = e.intersectionRatio }
  choose()
}, { threshold: [0, 0.3, 0.6, 0.8, 1] })
/** The nearest to the middle of those at least six tenths in view, and with their foot in view: from the driver's seat the kart is down
 *  there, and a still of it gave way to an empty road (WEB-228). */
function choose(): void {
  clearTimeout(asked)
  asked = window.setTimeout(() => {
    let best: Player | null = null, near = Infinity
    const foot = innerHeight - (parseFloat(getComputedStyle(document.body).paddingBottom) || 0)
    if (!document.hidden) for (const p of all.values()) {
      if (p.part < 0.6 || !p.box.isConnected) continue
      const r = p.box.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - innerHeight / 2)
      if (r.bottom - 0.12 * r.height > foot) continue
      if (d < near) { near = d; best = p }
    }
    if (best === on) return
    on?.stop()
    on = best
    on?.play()
  }, 120)
}
addEventListener('scroll', choose, { passive: true })
document.addEventListener('visibilitychange', choose)

/** The sound, chosen once for every video of the page. */
let loud = false
const heard = new Set<(on: boolean) => void>()
const setLoud = (v: boolean) => { loud = v; for (const f of heard) f(v) }
/** From a finger let go to the next one down. */
const TWICE_MS = 200
const calm = () => reducedMotion() || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData

export function Media(props: MediaProps) {
  const box = useRef<HTMLDivElement>(null), video = useRef<HTMLVideoElement>(null), now = useRef(props)
  now.current = props
  const [url, setUrl] = useState<string | null>(null), [live, setLive] = useState(false), [paused, setPaused] = useState(false), [sound, hear] = useState(loud), [seen, see] = useState('')
  const film = useFilm(url, video)
  const auto = props.auto !== false && !!props.src && !calm()
  const wanted = useRef(false), clip = useRef<Clip | null>(null)
  /** A phone that saves its battery starts no video by itself: the sign to press is shown. */
  const refused = (e: DOMException) => { if (e.name === 'NotAllowedError') setPaused(true) }
  const play = () => {
    wanted.current = true
    setPaused(false)
    const { src } = now.current
    if (video.current?.src) return void video.current.play().catch(refused)
    if (typeof src === 'string') setUrl(src)
    else if (src) {
      // What is fetched for later waits for it (later.ts).
      const b = box.current!
      b.dataset.coming = ''
      // The line went as its address was asked for: once more as it is back (online/offline.ts).
      void src().then((u) => { if (u && wanted.current) { clip.current = u; setUrl(u.url) } }, () => addEventListener('pacer:back', () => { if (wanted.current && b.isConnected) play() }, { once: true })).then(() => { delete b.dataset.coming })
    }
  }
  const stop = () => { wanted.current = false; video.current?.pause() }
  useEffect(() => { heard.add(hear); return () => void heard.delete(hear) }, [])
  useEffect(() => {
    if (!auto) return
    const b = box.current!, p: Player = { box: b, part: 0, play, stop }
    all.set(b, p)
    io.observe(b)
    return () => { io.unobserve(b); all.delete(b); if (on === p) on = null }
  }, [auto])
  useLayoutEffect(() => {
    const v = video.current
    if (!v) return
    now.current.onVideo?.(v)
    if (wanted.current) void v.play().catch(refused)
    return () => { now.current.onVideo?.(null); v.removeAttribute('src'); v.load() }
  }, [url])
  useEffect(() => { if (video.current) video.current.muted = !sound }, [sound, url])

  /** The second tap is known by its finger coming down, not by its going up: the first waits for no more than that (SRV-45). A quick pair of slow taps opened the lap. */
  const last = useRef({ timer: 0, two: false })
  const down = () => { const l = last.current; l.two = !!l.timer; clearTimeout(l.timer); l.timer = 0; delete box.current!.dataset.felt }   // the second may become a swipe, or be held
  const tap = () => {
    if (now.current.onOpen) return now.current.onOpen()
    if (!now.current.src) return
    const v = video.current
    if (v && !v.paused) { v.pause(); setPaused(true) } else play()
  }
  const click = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button:not(.k-media-hit), a')) return
    const { onLike } = now.current, l = last.current
    if (!onLike || !e.detail) return tap()   // a key's press has no second one
    // Two that waited for a page that was busy: down, up, down, up, and only then the first click (SRV-77).
    if (l.two || l.timer) {
      clearTimeout(l.timer)
      l.timer = 0
      l.two = false
      delete box.current!.dataset.felt
      onLike()
      return burst(box.current!, e.clientX, e.clientY)
    }
    // While it is not known whether a second follows the picture gives a little: nothing said for a quarter of a second that the tap had been felt (SRV-96).
    const b = box.current!
    b.dataset.felt = ''
    l.timer = window.setTimeout(() => { l.timer = 0; delete b.dataset.felt; tap() }, TWICE_MS)
  }
  useEffect(() => () => clearTimeout(last.current.timer), [])
  const button = !!props.src && !live && !auto
  return (
    <div ref={box} class={`k-media ${live ? 'live' : props.poster && seen !== props.poster ? 'wait' : ''} ${props.fit === 'contain' ? 'contain' : ''} ${props.class ?? ''}`} data-theme="dark" style={{ aspectRatio: props.ratio }} onClick={click} onPointerDown={down}>
      {props.poster ? <img src={props.poster} alt="" loading="lazy" decoding="async" draggable={false} ref={(i) => { if (i?.complete) see(props.poster!) }} onLoad={() => see(props.poster!)} onError={() => see(props.poster!)} /> : props.art}
      {url ? <video disableRemotePlayback ref={video} src={film} muted loop playsInline preload="auto" onLoadedMetadata={(e) => { if (clip.current?.at) e.currentTarget.currentTime = clip.current.at }} onPlaying={() => { if (!box.current) return; if (!live) clip.current?.live(box.current); setLive(true) }} onTimeUpdate={(e) => props.onTime?.(e.currentTarget.currentTime)} /> : null}
      {props.scrim ? <span class="k-media-scrim" /> : null}
      <button type="button" class="k-media-hit" aria-label={props.label} />
      {props.children ? <div class="k-media-over">{props.children}</div> : null}
      {button || paused ? <span class="k-media-play"><Icon name="play" fill size={28} /></span> : null}
      {props.sound && url ? <button type="button" class="k-icon-btn on-media k-media-sound" aria-label="Sound" aria-pressed={sound} onClick={() => setLoud(!sound)}><Icon name={sound ? 'speaker-high' : 'speaker-slash'} size={18} /></button> : null}
    </div>
  )
}

/** The heart of a like, at (x, y) of the window. */
export function burst(box: HTMLElement, x: number, y: number): void {
  if (reducedMotion()) return
  const r = box.getBoundingClientRect(), host = document.createElement('span')
  host.className = 'k-burst'
  host.style.left = `${x - r.left}px`
  host.style.top = `${y - r.top}px`
  host.style.setProperty('--tilt', `${Math.round(Math.random() * 24 - 12)}deg`)
  void import('./Icon').then(({ iconEl }) => { const s = iconEl('heart', 96, true); s.querySelector('.off')?.remove(); host.append(s) })
  box.append(host)
  setTimeout(() => host.remove(), 1000)
}
