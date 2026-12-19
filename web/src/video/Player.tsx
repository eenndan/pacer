// The synced video panel: the original file in a <video> filling its box, and one control row
// (play/pause, mute, the lap clock). Everything is a click or tap target; nothing hides behind
// hover. A lap change shows that lap's first frame, paused; a click on the picture or ▶ plays.
// The lap clock is written straight into its node every frame, not through Preact state, so
// playback re-renders nothing.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { formatLapTime } from './mediaClock'
import type { ProxySource } from './proxy.protocol'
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
}

const S = {
  box: 'position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:0;background:#000',
  video: 'flex:1;min-height:0;width:100%;object-fit:contain;background:#000;cursor:pointer;display:block',
  row: 'display:flex;align-items:center;gap:8px;padding:6px 8px;background:#14171b;border-top:1px solid #2a2f36',
  btn:
    'font:inherit;font-size:15px;min-width:44px;min-height:36px;padding:4px 12px;border-radius:6px;' +
    'border:1px solid #2a2f36;background:#1b1f24;color:#e8eaed;cursor:pointer',
  clock: 'margin-left:auto;font:600 15px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:#e8eaed;font-variant-numeric:tabular-nums',
  fail: 'padding:16px;color:#ffb4a8;font-size:14px;background:#14171b',
  status: 'padding:3px 8px;font-size:12px;color:#9aa0a6;background:#14171b',
}

export function Player(props: PlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  const syncRef = useRef<VideoSync | null>(null)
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
    if (props.alternates?.length) sync.setAlternates(props.alternates)
    const off = sync.onFrame((idx, t) => {
      const p = propsRef.current
      p.onFrame?.(idx)
      const lap = p.lapN === null ? undefined : p.session.laps.find((l) => l.n === p.lapN)
      const el = clockRef.current
      // Clamped at 0: a lap's first frame can start a few ms before the lap does (the seek lands
      // 10 ms in, and the frame covering that time began up to a frame earlier).
      if (el) el.textContent = lap ? formatLapTime(Math.max(0, t - lap.startMediaT)) : formatLapTime(t)
    })
    // Load the first chapter at once (a lap effect below may retarget it before it lands): the
    // picture shows, and an unplayable codec is reported now rather than on the first click.
    sync.seek(props.session.mediaT[0] ?? 0)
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
    <div style={S.box}>
      {line !== null && (
        <div style={S.fail} role="status" title={failed ?? undefined}>
          {line}
        </div>
      )}
      <video
        ref={videoRef}
        style={hidden ? 'display:none' : S.video}
        playsInline
        muted
        onClick={toggle}
      />
      <div style={hidden ? 'display:none' : S.row}>
        <button type="button" style={S.btn} onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button
          type="button"
          style={S.btn}
          onClick={() => syncRef.current?.toggleMute()}
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        <span ref={clockRef} style={S.clock} aria-label="lap time">
          0:00.000
        </span>
      </div>
      {props.status && !hidden && (
        <div style={S.status} role="status" data-proxy-status>
          {props.status}
        </div>
      )}
    </div>
  )
}
