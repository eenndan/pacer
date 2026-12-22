// The video of a shared lap (WEB-100): the clip with its three controls, or where it stands while it is
// being made. The chart under it is its seek bar.

import { useEffect, useRef, useState, type MutableRef } from 'preact/hooks'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import { ClipSync } from './clipSync'
import type { ClipVideo, LapPost } from './contracts'
import { shouldPlay } from './kept'
import { atFraction } from './maths'
import { lineOf, preparing, useMedia } from './ui'

const ICON = {
  play: 'M8 5.5v13l11-6.5z', pause: 'M7 5.5h3.5v13H7zM13.5 5.5H17v13h-3.5z',
  off: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9.5l5 5M20.5 9.5l-5 5', on: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
}
const Icon = (props: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={props.d} /></svg>

function Player(props: { post: LapPost; video: ClipVideo; at: number | null; onAt: (f: number) => void; sync: MutableRef<ClipSync | null> }) {
  const { post, video, sync } = props
  const el = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, mute] = useState(true)
  const [error, say] = useState(false)
  const onAt = useRef(props.onAt)
  onAt.current = props.onAt
  useEffect(() => {
    const v = el.current!, s = new ClipSync(v, video.t, (f) => onAt.current(f))
    sync.current = s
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
  const toggle = () => sync.current?.toggle()
  return (
    <div class="soc-video">
      <div class="soc-screen" style={{ aspectRatio: `${video.width} / ${video.height}` }}>
        <video ref={el} src={video.url} poster={post.media!.posterUrl ?? undefined} preload="auto" playsInline onClick={toggle} aria-label="The lap's video"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => say(true)} />
      </div>
      <div class="soc-controls">
        <button type="button" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Icon d={playing ? ICON.pause : ICON.play} /></button>
        <span class="tnum">{lapTime(atFraction(post.trace.t, props.at ?? 0))}</span>
        {error ? <span class="soc-err" role="alert">This browser can't play this video.</span> : null}
        <button type="button" class="sound" aria-label="Sound" aria-pressed={!muted} onClick={() => { el.current!.muted = !muted; mute(!muted) }}><Icon d={muted ? ICON.off : ICON.on} /></button>
      </div>
    </div>
  )
}

export function LapVideo(props: { post: LapPost; isMine: boolean; at: number | null; onAt: (f: number) => void; sync: MutableRef<ClipSync | null> }) {
  const { post } = props
  const { media, fraction } = useMedia(post)
  const [error, say] = useState<string | null>(null)
  if (!media) return null
  if (media.video) return <Player post={post} video={media.video} at={props.at} onAt={props.onAt} sync={props.sync} />
  const retry = () => {
    const { session, files } = store.get()
    say(null)
    import('./clips').then((m) => m.retryClip(post, session, files)).catch((e) => say(lineOf(e)))
  }
  const making = media.state === 'preparing'
  return (
    <div class="soc-video">
      <div class="soc-screen soc-wait">
        {media.posterUrl ? <img src={media.posterUrl} alt="" /> : null}
        <div role="status">
          <span>{making ? preparing(fraction) : media.line}</span>
          {making ? <span class="soc-bar" role="progressbar" aria-label="Preparing video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((fraction ?? 0) * 100)}><i style={{ width: `${(fraction ?? 0) * 100}%` }} /></span>
            : props.isMine ? <button type="button" onClick={retry}>Try again</button> : null}
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
        </div>
      </div>
    </div>
  )
}
