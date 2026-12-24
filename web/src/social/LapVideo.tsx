// The video of a shared lap (WEB-100): the clip with its three controls, or where it stands while it is
// being made. The chart under it is its seek bar.

import { useEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import { ClipSync, type Clip, type Stretch } from './clipSync'
import type { ClipVideo, LapPost } from './contracts'
import { shouldPlay } from './kept'
import type { Corner } from './learn'
import { atFraction } from './maths'
import type { Ref } from './refs'
import { useFilm } from '../video/reels'
import { usePoster } from '../world/WorldPoster'
import { Poster, lineOf, preparing, useMedia } from './ui'

export const ICON = {
  play: 'M8 5.5v13l11-6.5z', pause: 'M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z',
  off: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5', on: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
}
export const Icon = (props: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={props.d} /></svg>

function Player(props: { post: LapPost; video: ClipVideo; at: number | null; onAt: (f: number) => void; sync: MutableRef<Clip | null>; onPair?: () => void; stretch?: Stretch }) {
  const { post, video, sync } = props
  const el = useRef<HTMLVideoElement>(null), src = useFilm(video.url, el), first = usePoster(post.media!.posterUrl ? null : post, '16:9', 'start')
  const [playing, setPlaying] = useState(false)
  const [muted, mute] = useState(true)
  const [error, say] = useState(false)
  /** The place whose picture is on the screen: the clock is that one's, while the cursor may be on its way elsewhere (WEB-141). Before the first frame: the poster, which is the clip's first; else nothing. */
  const [seen, see] = useState(post.media!.posterUrl ? 0 : null)
  const onAt = useRef(props.onAt), at = useRef(props.at)
  onAt.current = props.onAt
  at.current = props.at
  useEffect(() => {
    const v = el.current!, s = new ClipSync(v, video.t, (f) => onAt.current(f), see, video.fps)
    sync.current = s
    if (at.current) s.seek(at.current)   // moved before there was a video, or with two of them
    v.muted = true        // the attribute alone does not mute a <video> a script made
    if (shouldPlay(post.id)) s.toggle()
    return () => {
      s.close()
      sync.current = null
      v.pause()
      v.removeAttribute('src')   // lets go of the decoder and the file at once
      v.load()
    }
  }, [video.url])
  // Round and round one part of the lap (WEB-120), at the speed picked.
  const { stretch } = props, [rate, setRate] = useState(1)
  useEffect(() => { if (stretch && sync.current) sync.current.stretch = stretch }, [stretch, video.url])
  useEffect(() => { if (stretch) el.current!.playbackRate = rate }, [rate, video.url])
  const toggle = () => sync.current?.toggle()
  return (
    <div class="soc-video">
      <div class="soc-screen" style={{ aspectRatio: `${video.width} / ${video.height}` }}>
        <video ref={el} src={src} poster={post.media!.posterUrl ?? first ?? undefined} preload="auto" playsInline disableRemotePlayback onClick={toggle} aria-label="The lap's video"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => say(true)} />
      </div>
      <div class="soc-controls">
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Icon d={playing ? ICON.pause : ICON.play} /></button>
        <span class="tnum">{lapTime(atFraction(post.trace.t, (error ? null : seen) ?? props.at ?? 0))}</span>
        {stretch ? <select aria-label="Playback speed" value={String(rate)} onChange={(e) => setRate(Number(e.currentTarget.value))}><option value="1">1×</option><option value="0.5">0.5×</option><option value="0.25">0.25×</option></select> : null}
        {error ? <span class="soc-err" role="alert">This browser can't play this video.</span> : null}
        {props.onPair ? <button type="button" class="soc-pair-on" onClick={props.onPair}>Side by side</button> : null}
        <button type="button" class="sound" aria-label="Sound" aria-pressed={!muted} onClick={() => { el.current!.muted = !muted; mute(!muted) }}><Icon d={muted ? ICON.off : ICON.on} /></button>
      </div>
    </div>
  )
}

type PairView = typeof import('./SideBySide').default

/** While a clip is being made, or when it could not be. */
export function Waiting(props: { post: LapPost; isMine?: boolean; fraction: number | null }) {
  const { post, fraction } = props, media = post.media!, first = usePoster(media.posterUrl ? null : post, '16:9', 'start')
  const [error, say] = useState<string | null>(null)
  const retry = () => {
    const { session, files } = store.get()
    say(null)
    import('./clips').then((m) => m.retryClip(post, session, files)).catch((e) => say(lineOf(e)))
  }
  const making = media.state === 'preparing', still = media.posterUrl ?? first
  // A cover its author chose, and no video (WEB-218).
  if (media.state === 'still') return <div class="soc-screen">{media.posterUrl ? <Poster url={media.posterUrl} /> : null}</div>
  return (
    <div class="soc-screen soc-wait">
      {still ? <Poster url={still} /> : null}
      <div>
        {/* What it is doing is said once; how far it is, the bar has. Its line is there from the start: the text above it would move, and the page with it. */}
        <span role="status"><span>{making ? preparing(null) : media.line}</span></span>
        {making ? <span aria-hidden="true">{fraction === null ? '\u00a0' : `${Math.round(fraction * 100)}%`}</span> : null}
        {making ? <span class="soc-bar" role="progressbar" aria-label="Preparing video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((fraction ?? 0) * 100)}><i style={{ width: `${(fraction ?? 0) * 100}%` }} /></span>
          : props.isMine ? <button type="button" onClick={retry}>Try again</button> : null}
        {error ? <span class="soc-err" role="alert">{error}</span> : null}
      </div>
    </div>
  )
}

/** `vs`: the lap it is compared with. With a video of its own the two can be watched side by side (WEB-105):
 *  at once when it is a lap of the user's own, else at the press of a button. `stretch`: the part of the lap to keep to (WEB-120). */
export function LapVideo(props: { post: LapPost; isMine: boolean; at: number | null; onAt: (f: number) => void; sync: MutableRef<Clip | null>; vs: Ref | null; vsName: string; mine: boolean; stretch?: Stretch; corners?: readonly Corner[] }) {
  const { post, vs } = props
  const { media, fraction } = useMedia(post)
  const [want, setWant] = useState<boolean | null>(null)
  const [Pair, setPair] = useState<PairView | null>(null)
  const filmed = (m?: LapPost['media']): boolean => !!m && m.state !== 'failed' && m.state !== 'still', can = filmed(media) && filmed(vs?.post?.media)
  const pair = can && (want ?? props.mine)
  useEffect(() => { if (pair && !Pair) import('./SideBySide').then((m) => setPair(() => m.default), (e) => { console.error(e); setWant(false) }) }, [pair])
  if (!media) return null
  if (pair && Pair) return <Pair key={vs!.id} post={post} fraction={fraction} vs={vs!} vsName={props.vsName} at={props.at} onAt={props.onAt} sync={props.sync} stretch={props.stretch} corners={props.corners} onClose={() => setWant(false)} />
  // Two that open by themselves have no button for it: it would be there for a moment only, and gone under the pointer.
  if (media.video) return <Player key={media.video.url} post={post} video={media.video} at={props.at} onAt={props.onAt} sync={props.sync} stretch={props.stretch} onPair={can && (want !== null || !props.mine) ? () => setWant(true) : undefined} />
  return <div class="soc-video"><Waiting post={post} isMine={props.isMine} fraction={fraction} /></div>
}
