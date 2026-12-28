// WEB-289: the best lap on video in the debrief, over and over and without its sound. The recording's own file, played from the lap's place in it; what this
// browser cannot play is not there, and the track has its room.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import type { LapMedia } from '../social/contracts'

/** `now` is told a way to ask how far into the lap the picture is; null: there is no picture. */
export function DebriefFilm(props: { film: NonNullable<LapMedia['video']> | null; n: number; gone: () => void; children?: ComponentChildren; now: { current: (() => number | null) | null } }) {
  const el = useRef<HTMLVideoElement>(null), [on, set] = useState(false), { film } = props
  const from = film?.t?.[0] ?? 0, end = film?.t?.at(-1) ?? 0
  useEffect(() => {
    const v = el.current
    if (!v || !film) return
    // A lap that runs over into the next file is shown as far as this one goes.
    const again = (): void => { v.currentTime = from; void v.play().catch(() => {}) }
    const look = (): void => { if (v.currentTime >= end || v.currentTime < from - 0.5) v.currentTime = from }
    v.addEventListener('timeupdate', look)
    v.addEventListener('ended', again)
    v.src = film.url
    v.currentTime = from
    props.now.current = () => (v.readyState > 1 ? Math.max(0, v.currentTime - from) : null)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) void v.play().catch(() => {})
    return () => { props.now.current = null; v.removeEventListener('timeupdate', look); v.removeEventListener('ended', again); v.pause(); v.removeAttribute('src'); v.load() }
  }, [film])
  const turn = (): void => { const v = el.current!; if (v.paused) void v.play().catch(() => {}); else v.pause() }
  return (
    <div class="db-film">
      <video ref={el} muted playsInline preload="auto" aria-label={`Lap ${props.n}, your best, on video`} onPlay={() => set(true)} onPause={() => set(false)} onError={() => film && el.current?.hasAttribute('src') && props.gone()} />
      {film ? <button type="button" aria-label={on ? 'Pause the video' : 'Play the video'} onClick={turn}><Icon name={on ? 'pause' : 'play'} fill size={20} /></button> : null}
      {film ? props.children : null}
    </div>
  )
}
