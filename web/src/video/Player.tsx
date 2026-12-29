// The synced video panel: the original file in a <video> filling its box, and one control row
// (play/pause, mute, the lap clock). Everything is a click or tap target; nothing hides behind
// hover. A lap change shows that lap's first frame, paused; a click on the picture or ▶ plays.
// The lap clock is written straight into its node every frame, not through Preact state, so
// playback re-renders nothing.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { put } from '../kit/words'
import { formatLapTime } from './mediaClock'
import type { ProxySource } from './proxy.protocol'
import type { QualityBar } from '../analysis/quality'
import { draw as drawQuality } from './qualityBar'
import { SeekBar } from './seekBar'
import { VideoSync } from './videoSync'

export interface PlayerProps {
  session: Session
  /** SRV-35: whose laps the clock and the ruler go by, where they are not `session`'s. */
  view?: Session | null | undefined
  files: ChapterFile[]
  lapN: number | null
  onFrame?: (sampleIdx: number, mediaT: number) => void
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
  /** WEB-82: the holed GPS quality strip (Session.stats.qbar, late), drawn under the seek bar. */
  quality?: QualityBar | null
  /** WEB-85: each chapter's container frame rate (the stts delta), for the ⌥⇧←/→ frame step. */
  fps?: ArrayLike<number>
}

type Tip = typeof import('./qualityTip')
let tipP: Promise<Tip> | null = null
type Ruler = import('./lapRuler').LapRuler
let rulerP: Promise<typeof import('./lapRuler')> | null = null
/** A press by itself waits for the picture that is on its way, or for the file: so often, times 40 ms (videoSync.ts stepFrame). With the keys on the bar it was lost (SRV-94). */
const OWED = 250
const HEAD_W = 14 // app.css .seek-head: the handle the ruler's bracket must clear

declare global {
  interface Window { __pacerRuler?: Ruler; __pacerRulerX?: typeof import('./lapRuler').xFor }
}

/** WEB-82: the quality canvas and its hover inside the seek bar; redrawn on a resize or new data. */
function attachQuality(bar: SeekBar, get: () => QualityBar | null | undefined, ruler: () => Ruler | null): () => void {
  const cv = document.createElement('canvas')
  cv.className = cv.id = 'qbar'
  bar.el.setAttribute('aria-describedby', 'qbar mband')   // a slider's own pictures are not read (WEB-149)
  cv.hidden = true
  const tip = document.createElement('div')
  tip.className = 'qbar-tip'
  tip.hidden = true
  bar.el.append(cv, tip)
  let drawn: [number, number, number][] = []
  const redraw = (): void => {
    const q = get() ?? null
    const [lo, hi] = bar.range
    const t0 = performance.now()
    drawn = drawQuality(cv, q, lo, hi, bar.travel)
    const dbg = (window.__pacerQuality ??= { draws: [] as number[] }) as QualityDebug
    dbg.draws.push(performance.now() - t0)
    dbg.runs = () => ({ runs: drawn, lo, hi, w: Math.round(bar.travel) })
    cv.setAttribute('role', 'img')
    cv.setAttribute('aria-label', q?.summary ?? '')
  }
  bar.onLayout = redraw
  let left = 0
  const hover = (e: PointerEvent): void => {
    const q = get()
    if (e.pointerType === 'touch' || e.buttons) { tip.hidden = true; return }
    const r = bar.el.getBoundingClientRect()
    left = r.left
    // WEB-85: the upper half is the ruler's: the lap under the pointer over the bar's tooltip
    if (e.clientY < r.top + r.height / 2 || !q || cv.hidden) {
      const lr = ruler()
      const text = lr && e.clientY < r.top + r.height / 2 ? lr.hover(e.clientX - left) : ''
      if (text && tip.textContent !== text) tip.textContent = text
      tip.hidden = !text
      return
    }
    void (tipP ??= import('./qualityTip')).then((m) => {
      const [lo, hi] = bar.range
      const text = m.describeAt(q, lo, hi, Math.round(bar.travel), e.clientX - left) || m.restTip(q)
      if (tip.textContent !== text) tip.textContent = text
      tip.hidden = false
    })
  }
  const leave = (): void => void (tip.hidden = true)
  bar.el.addEventListener('pointermove', hover)
  bar.el.addEventListener('pointerleave', leave)
  redraw()
  return redraw
}
interface QualityDebug { draws: number[]; runs?: () => { runs: [number, number, number][]; lo: number; hi: number; w: number } }
declare global {
  interface Window { __pacerQuality?: QualityDebug }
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
  const clockBoxRef = useRef<HTMLSpanElement>(null)
  const syncRef = useRef<VideoSync | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<SeekBar | null>(null)
  const qRedraw = useRef<(() => void) | null>(null)
  const rulerRef = useRef<{ r: Ruler; laps: (s: Session) => import('./lapRuler').RulerLap[] } | null>(null)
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
      frame: (n, held) => void sync.stepFrame(n, propsRef.current.fps, ...bar.range, held ? 0 : OWED),
    })
    barRef.current = bar
    let ruler: Ruler | null = null
    qRedraw.current = attachQuality(bar, () => propsRef.current.quality, () => ruler)
    // WEB-85: the lap ruler, its own lazy chunk: drawn when it lands, then on a resize, a new range
    // or new laps, and when the playhead's pixel enters another lap's bracket (lapRuler.ts).
    const qLayout = bar.onLayout
    bar.onLayout = () => {
      qLayout?.()
      ruler?.layout(...bar.range, bar.travel)
    }
    let alive = true
    void (rulerP ??= import('./lapRuler')).then((m) => {
      if (!alive) return
      ruler = new m.LapRuler(HEAD_W)
      bar.el.insertBefore(ruler.cv, bar.el.children[1] ?? null)
      ruler.layout(...bar.range, bar.travel)
      ruler.at(sync.currentT)
      ruler.setLaps(propsRef.current.window ? null : m.rulerLaps(propsRef.current.view ?? propsRef.current.session))
      rulerRef.current = { r: ruler, laps: m.rulerLaps }
      window.__pacerRuler = ruler
      window.__pacerRulerX = m.xFor
    })
    rowRef.current?.insertBefore(bar.el, clockBoxRef.current)
    if (props.alternates?.length) sync.setAlternates(props.alternates)
    const off = sync.onFrame((idx, t) => {
      const p = propsRef.current
      p.onFrame?.(idx, t)
      bar.set(t)
      ruler?.at(t)
      const lap = p.lapN === null ? undefined : (p.view ?? p.session).laps.find((l) => l.n === p.lapN)
      const el = clockRef.current
      // Clamped at 0: a lap's first frame can start a few ms before the lap does (the seek lands
      // 10 ms in, and the frame covering that time began up to a frame earlier).
      if (el) put(el, lap ? formatLapTime(Math.max(0, t - lap.startMediaT)) : formatLapTime(t))
    })
    // Load the first chapter at once (a lap effect below may retarget it before it lands): the
    // picture shows, and an unplayable codec is reported now rather than on the first click.
    sync.seek(props.session.mediaT[0] ?? 0)
    bar.setRange(...(props.window ?? [0, sessionEnd(props.session)]))
    bar.set(sync.currentT)
    const sync1 = sync.onWanted = (): void => setPlaying(sync.playWanted)
    v.addEventListener('play', sync1)
    v.addEventListener('pause', sync1)
    const syncMute = (): void => setMuted(v.muted)
    v.addEventListener('volumechange', syncMute)
    return () => {
      off()
      alive = false
      rulerRef.current = null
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
    const lap = (props.view ?? props.session).laps.find((l) => l.n === props.lapN)
    // Skip a lap the caller already started through apiRef (playLap): re-showing would pause it.
    if (lap && sync.lapN !== lap.n) {
      sync.showLap(lap)
      if (clockRef.current) clockRef.current.textContent = formatLapTime(0)
    }
  }, [props.lapN, props.session, props.files])

  // SRV-56: by other times (`view`) the same lap begins elsewhere. A video that stood at its line stands there still: left where the line was, it showed the lap before.
  const stood = useRef<Session['laps'][number] | undefined>(undefined)
  useEffect(() => {
    const sync = syncRef.current, was = stood.current, lap = (stood.current = (props.view ?? props.session).laps.find((l) => l.n === props.lapN))
    if (sync && was && lap && was.n === lap.n && was.startMediaT !== lap.startMediaT && !sync.playing && Math.abs(sync.aimT - was.startMediaT) < 0.05) sync.showLap(lap)
  }, [props.view, props.lapN, props.session])

  // WEB-83: compare re-ranges the bar to lap A's window (a hair inside its end); off, the session.
  const win = props.window
  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    bar.setRange(...(win ? [win[0], Math.max(win[1] - 1e-6, win[0])] as [number, number] : [0, sessionEnd(props.session)] as [number, number]))
    // WEB-85: a compare clears the ruler (the bar spans lap A) and says so; off, the session's laps
    // (re-pushed when the late message brings the slow-lap notes' ▼, WEB-90)
    const lr = rulerRef.current
    lr?.r.setLaps(win ? null : lr.laps(props.view ?? props.session))
  }, [props.view, win?.[0], win?.[1], props.session, props.files, props.session.stats?.slow, props.session.laps])

  // WEB-82: the strip arrives with the late message: drawn once then (and on every resize).
  useEffect(() => qRedraw.current?.(), [props.quality])

  // WEB-113: the marks band with its hover and , / . keys (marksBand.ts), with the late message too.
  useEffect(() => {
    const bar = barRef.current, sync = syncRef.current, marks = props.session.stats?.marks
    let off: (() => void) | null | undefined
    if (bar && sync && marks) void import('./marksBand').then((m) => (off = off === null ? off : m.attach(bar, sync, marks)))
    return () => { off?.(); off = null }
  }, [props.quality, props.session, props.files])

  // New proxy files: the sync moves onto them, keeping its position.
  useEffect(() => {
    syncRef.current?.setAlternates(props.alternates ?? [])
  }, [props.alternates])

  const toggle = (): void => {
    syncRef.current?.toggle()
    setPlaying(!!syncRef.current?.playWanted)   // SRV-100: at once: a film just opened may take a second to begin, and the press looked lost
  }
  // WEB-85: ⌥⇧←/→ while a control of the player has focus (the bar handles its own)
  const onKey = (e: KeyboardEvent): void => {
    if (!(e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) return
    const sync = syncRef.current, bar = barRef.current
    if (!sync || !bar) return
    e.preventDefault()
    sync.stepFrame(e.key === 'ArrowRight' ? 1 : -1, props.fps, ...bar.range, e.repeat ? 0 : OWED)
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
    <div class="player" onKeyDown={onKey}>
      {line !== null && (
        <div class="player-fail" role="status">
          <span title={failed ?? undefined}>{line}</span>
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
        {/* WEB-84: the clock is as wide as the widest text this session can show (its digits as
            0s, tabular; a hidden twin in the same grid cell), so the seek bar beside it keeps its
            width: on a recording past 10 minutes the clock gains a digit at 9:59.999, and the bar
            narrowed by it moved the handle off the pointer and redrew the quality strip. */}
        <span ref={clockBoxRef} class="player-clock" aria-label="lap time">
          <span ref={clockRef}>0:00.000</span>
          <span class="player-clock-size" aria-hidden="true">
            {formatLapTime(sessionEnd(props.session)).replace(/\d/g, '0')}
          </span>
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
