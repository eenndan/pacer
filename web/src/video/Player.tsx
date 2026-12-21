// The synced video panel: the original file in a <video> filling its box, and one control row
// (play/pause, mute, the lap clock). Everything is a click or tap target; nothing hides behind
// hover. A lap change shows that lap's first frame, paused; a click on the picture or ▶ plays.
// The lap clock is written straight into its node every frame, not through Preact state, so
// playback re-renders nothing.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { formatLapTime } from './mediaClock'
import type { ProxySource } from './proxy.protocol'
import { SeekBar } from './seekBar'
import { VideoSync } from './videoSync'

export interface PlayerProps {
  session: Session
  files: ChapterFile[]
  lapN: number | null
  onFrame?: (sampleIdx: number) => void
  apiRef?: { current: VideoSync | null }
  onUnsupported?: (reason: string) => void
  /** Persistent dropped frames on the original (> 10 % over 3 s of play). */
  onRough?: () => void
  /** The codec string for the one-line failure, when the demuxer knows it (e.g. "hvc1"). */
  codec?: string
  /** Proxy files to play instead of the originals where they cover the position (WEB-23). */
  alternates?: ProxySource[]
  /** A small line under the picture ("Making a lighter copy… 40% · 12 s left"), null for none. */
  status?: string | null
  /** When the caller owns the failure: a string replaces the picture with it, null shows the
   * picture whatever the original did (a proxy is on its way). Undefined: the Player's own line. */
  failLine?: string | null
  /** WEB-83: compare's lap A window (chained media seconds): the seek bar spans and holds to it. */
  window?: [number, number] | null
}

/** WEB-83: the whole recording on the chained media clock: the end of the last chapter's video. */
export function sessionEnd(s: Session): number {
  const { chapterMediaStartS: st, chapterDurationS: d } = s.raw
  let end = 0
  for (let k = 0; k < st.length; k++) end = Math.max(end, (st[k] ?? 0) + (d[k] ?? 0))
  return end || (s.mediaT[s.mediaT.length - 1] ?? 0)
}

// The look is app.css's `.player` (WEB-27), shared with the demo's drawn player.
const PLAY = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" /></svg>
const PAUSE = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z" /></svg>
const SOUND = (on: boolean) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 9v6h4l5 4V5L7 9z" />
    {on ? (
      <path d="M15 8.5a5 5 0 0 1 0 7M17.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    ) : (
      <path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
    )}
  </svg>
)

export function Player(props: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  const syncRef = useRef<VideoSync | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<SeekBar | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [failed, setFailed] = useState<string | null>(null)

  // One VideoSync per (session, files): it owns the object URLs and revokes them on teardown.
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const sync = new VideoSync(v, props.files, props.session)
    syncRef.current = sync
    if (props.apiRef) props.apiRef.current = sync
    setFailed(null)
    sync.onUnsupported = (reason) => {
      setFailed(reason)
      propsRef.current.onUnsupported?.(reason)
    }
    sync.onRough = () => propsRef.current.onRough?.()
    // WEB-83: the seek bar, before the clock; its press pauses, its release resumes iff it played.
    let resume = false
    const bar = new SeekBar({
      seek: (t) => sync.seek(t),
      press: () => {
        resume = sync.playWanted
        sync.pause()
      },
      release: () => {
        if (resume) sync.play()
      },
    })
    barRef.current = bar
    rowRef.current?.insertBefore(bar.el, clockRef.current)
    if (props.alternates?.length) sync.setAlternates(props.alternates)
    const off = sync.onFrame((idx, t) => {
      const p = propsRef.current
      p.onFrame?.(idx)
      bar.set(t)
      const lap = p.lapN === null ? undefined : p.session.laps.find((l) => l.n === p.lapN)
      const el = clockRef.current
      // Clamped at 0: a lap's first frame can start a few ms before the lap does (the seek lands
      // 10 ms in, and the frame covering that time began up to a frame earlier).
      if (el) el.textContent = lap ? formatLapTime(Math.max(0, t - lap.startMediaT)) : formatLapTime(t)
    })
    // Load the first chapter at once (a lap effect below may retarget it before it lands): the
    // picture shows, and an unplayable codec is reported now rather than on the first click.
    sync.seek(props.session.mediaT[0] ?? 0)
    bar.setRange(...(props.window ?? [0, sessionEnd(props.session)]))
    bar.set(sync.currentT)
    const sync1 = (): void => setPlaying(!v.paused)
    v.addEventListener('play', sync1)
    v.addEventListener('pause', sync1)
    const syncMute = (): void => setMuted(v.muted)
    v.addEventListener('volumechange', syncMute)
    return () => {
      off()
      v.removeEventListener('volumechange', syncMute)
      v.removeEventListener('play', sync1)
      v.removeEventListener('pause', sync1)
      sync.destroy()
      bar.destroy()
      barRef.current = null
      syncRef.current = null
      if (props.apiRef && props.apiRef.current === sync) props.apiRef.current = null
    }
  }, [props.session, props.files])

  // A lap change shows that lap's first frame, paused.
  useEffect(() => {
    const sync = syncRef.current
    if (!sync || props.lapN === null) return
    const lap = props.session.laps.find((l) => l.n === props.lapN)
    // Skip a lap the caller already started through apiRef (playLap): re-showing would pause it.
    if (lap && sync.lapN !== lap.n) {
      sync.showLap(lap)
      if (clockRef.current) clockRef.current.textContent = formatLapTime(0)
    }
  }, [props.lapN, props.session, props.files])

  // WEB-83: compare re-ranges the bar to lap A's window (a hair inside its end); off, the session.
  const win = props.window
  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    bar.setRange(...(win ? [win[0], Math.max(win[1] - 1e-6, win[0])] as [number, number] : [0, sessionEnd(props.session)] as [number, number]))
  }, [win?.[0], win?.[1], props.session, props.files])

  // New proxy files: the sync moves onto them, keeping its position.
  useEffect(() => {
    syncRef.current?.setAlternates(props.alternates ?? [])
  }, [props.alternates])

  const toggle = (): void => {
    syncRef.current?.toggle()
  }

  // The <video> stays mounted after a failure (hidden) so a new session can try again.
  const line =
    props.failLine !== undefined
      ? props.failLine
      : failed !== null
        ? `This browser can't play this video (codec ${props.codec ?? 'unknown'}). Laps, map and chart still work.`
        : null
  const hidden = line !== null
  return (
    <div class="player">
      {line !== null && (
        <div class="player-fail" role="status" title={failed ?? undefined}>
          {line}
        </div>
      )}
      <video ref={videoRef} class="player-pic" hidden={hidden} playsInline muted onClick={toggle} />
      <div ref={rowRef} class="player-row" hidden={hidden}>
        <button type="button" class="player-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? PAUSE : PLAY}
        </button>
        <button
          type="button"
          class="player-btn"
          onClick={() => syncRef.current?.toggleMute()}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {SOUND(!muted)}
        </button>
        <span ref={clockRef} class="player-clock" aria-label="lap time">
          0:00.000
        </span>
      </div>
      {props.status && !hidden && (
        <div class="player-status" role="status" aria-live="polite" data-proxy-status>
          {props.status}
        </div>
      )}
    </div>
  )
}
