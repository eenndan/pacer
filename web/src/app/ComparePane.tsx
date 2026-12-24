// Compare's second video pane (WEB-37): the reference lap beside the selected one, each with its
// live "Δ vs other" badge — the desktop's compare mode (studio/compare_controller.py). Its own
// lazy chunk, fetched only once a reference is picked; with none, VideoPanel renders nothing here.
//
// THE DESKTOP'S RULE (CompareController.keep_pair_together, the wave-28 ruling). PLAYING stays
// real time: pane B is slaved to pane A's play / pause / rate and runs free from where the two
// last showed the same place (a lap click puts both on their start lines), so the quicker lap
// pulls ahead on screen and the gap between the pictures IS the time gap — no seek while playing.
// PAUSED (a pause, a scrub, a seek, ↑/↓): pane B is sought ONCE to the reference lap's position
// at pane A's place on track (fanout_seek_b: compare.ts's refElapsedAt, the ghost's mapping), so
// the two stills show the same corner. The live per-frame distance lock stays refused
// (studio/docs: "the ~765 ms dual seek"); a seek of pane A while playing realigns B once.
//
// When the machine cannot decode two originals at once (pane B drops > 5 % of its frames over 3 s
// of play), pane B uses the 720p proxy where there is one, else shows the settled still only and
// says so in one line. One VideoSync, so its object URLs are revoked when the pane goes.
//
// WEB-171: the gap once more, big, between the two videos (video_view._SeamDelta, and at a pass the desktop's big readout too):
// whose it is, pane A's Δ, and at a pass what it is against and since where. Its row is there as long as the pair is.
//
// WEB-58: pane B's first frame is a seek decoded from the keyframe before it, ~3 ms a frame on a
// 4K HEVC GoPro (a keyframe each 60 frames: 20-200 ms by where the frame falls), and its <video> is
// made before it is laid out (layout effects: the source loads and the seek goes out before the
// first paint). While the pointer rests on (or focus is on) a row's "vs" with pane A paused, hint()
// makes that <video> detached and seeks it to where the pick would; the pane adopts it, decoded or
// on its way. Never at load and never while A plays: no second decoder when compare is not used.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { comparable, deltaBetween, pairFlagged, refElapsedAt } from '../analysis/compare'
import { badge, seam, seamTip, sinceEntry } from '../analysis/badge'
import { interpAt } from '../analysis/lag'
import type { ChapterFile, Lap, Session } from '../contracts'
import { formatLapTime } from '../video/mediaClock'
import type { ProxySource } from '../video/proxy.protocol'
import { VideoSync } from '../video/videoSync'
import { lapTime } from './format'
import './comparePane.css'
import { Icon } from './icons'
import { setPanels } from './panels'
import { store, useStore } from './store'

/** WEB-155: pane B shows a lap of ANOTHER recording (app/reference.tsx, which alone knows how the two line up). Its lap
 *  numbers and its clock are that recording's own; every time here is seconds into a lap. */
export interface CrossPane {
  ref: Session
  files: ChapterFile[]
  fps: number
  bN: number
  /** Seconds into lap B where lap `a` is `tIn` seconds in; each pane's Δ at its own place; whether it is no verdict. */
  settle(a: number, tIn: number): number | null
  dA(a: number, tIn: number): number | null
  dB(a: number, tIn: number): number | null
  flagA(a: number): boolean
  flagB(a: number): boolean
  /** The pair pane A's Δ is about ("lap 5 vs ref lap 4"), or null. */
  seam(a: number): string | null
  caption: string
  choices: { n: number; label: string }[]
  pick(n: number): void
  /** Pane B's picture is `tIn` seconds into its lap. */
  shown(tIn: number): void
}

export interface ComparePaneProps {
  session: Session
  files: ChapterFile[]
  alternates: ProxySource[]
  /** The selected lap (pane A's) and the reference lap (pane B's), 1-based. */
  aN: number
  bN: number
  /** Pane A's sync (VideoPanel's api ref): B follows it. */
  syncA: { current: unknown }
  cross?: CrossPane | null
}

/** Dropped frames over 3 s of dual play past which pane B stops playing the original. */
const DUAL_DROP_MAX = 0.05
const STILL_LINE = 'This pane shows still frames only: two videos at once drop frames here.'

/** Chained media time → GPS-clock time, through the fixes' own pairs. */
const telAt = (s: Session, tMedia: number): number => interpAt(tMedia, s.mediaT, s.t, { j: 0 })

/** Pane B's chained media time at the place pane A (lap a) is at media time `tA`. */
export function settleTarget(s: Session, a: Lap, b: Lap, tA: number): number | null {
  const e = refElapsedAt(s, a.n, b.n, telAt(s, tA) - a.startT)
  return e === null ? null : interpAt(b.startT + e, s.t, s.mediaT, { j: 0 })
}

interface CompareDebug {
  aN: number
  bN: number
  /** Pane A's chained media time; the chapters' starts on that clock; one frame, seconds. */
  aT: () => number
  chapterStarts: ArrayLike<number>
  frameS: number
  /** The last settle: pane A's media time, pane B's target, ms from asking to B's frame. */
  settle: { tA: number; target: number; ms: number | null; at: number; doneAt: number | null } | null
  settles: number
  /** performance.now() of each settle's seek, the last 100 (WEB-52: none before A's first frame). */
  settleLog: number[]
  bT: () => number
  bKind: () => string
  bPlaying: () => boolean
  still: boolean
  /** Pane B's dropped / total frames since it was made (VideoSync.quality: rVFC's count). */
  quality: () => { dropped: number; total: number } | null
  /** performance.now() of pane B's first frame, and of the last settle's frame. */
  firstFrameAt: number | null
  /** Pane B's seeks whose landing was read from currentTime, rVFC silent (VideoSync, WEB-46). */
  fallbacks: () => number
}
declare global {
  interface Window {
    __pacerCompare?: CompareDebug | null
  }
}

const fpsOf = (x?: CrossPane | null): number => (x ? x.fps : store.get().video?.[0]?.fps) || 30
/** One frame at the recording's rate, halved: a paused seek aims this far past its target. */
const halfFrame = (x?: CrossPane | null): number => 0.5 / fpsOf(x)
const makeVideo = (): HTMLVideoElement => Object.assign(document.createElement('video'), { className: 'player-pic' })

/** WEB-58: the pane B made ahead of a pick (hint), the reference it shows and where it was sought: in these laps, for a moved
 *  line cuts others into the same session (WEB-155). */
let warm: { sync: VideoSync; s: Session; laps: Lap[]; files: ChapterFile[]; bN: number; target: number; shownAt: number | null; off: () => void } | null = null
let live = 0 // panes mounted: a hint then makes nothing (a pick moves the pane that is there)

/** Drop the pane B made ahead (its source and object URL with it). */
export function cool(): void {
  warm?.off()
  warm?.sync.destroy()
  warm = null
}

/** The pointer is on (or focus on) the "vs" of lap `n`; null: it left. Pane A paused and no pane
 *  shown: pane B is made detached and sought to where picking `n` would put it. */
export function hint(n: number | null, s: Session, files: ChapterFile[], alternates: ProxySource[], aN: number | null, syncA: { current: unknown }): void {
  if (warm && warm.bN === n && warm.s === s && warm.laps === s.laps && warm.files === files) return
  cool()
  const A = syncA.current as VideoSync | null
  const a = s.laps.find((l) => l.n === aN)
  const b = s.laps.find((l) => l.n === n)
  if (live || !A || !('video' in A) || A.playWanted || !files.length || !a || !b || a === b || !comparable(s, a.n, b.n)) return
  const target = settleTarget(s, a, b, A.currentT)
  if (target === null) return
  const sync = new VideoSync(makeVideo(), files, s)
  sync.setAlternates(alternates)
  // A lap click or a play starts pane A's decoder: this one stops first (WEB-52's rule).
  const offLap = A.onPlayLap(cool)
  A.video.addEventListener('play', cool)
  const w: NonNullable<typeof warm> = (warm = { sync, s, laps: s.laps, files, bN: b.n, target, shownAt: null, off: () => (offLap(), A.video.removeEventListener('play', cool)) })
  sync.onSeekFrame = () => (w.shownAt = performance.now())
  sync.seek(target + halfFrame())
}

export default function ComparePane(props: ComparePaneProps) {
  const { session: s, cross } = props
  const sB = cross ? cross.ref : s, files = cross ? cross.files : props.files
  const a = s.laps.find((l) => l.n === props.aN)
  const b = sB.laps.find((l) => l.n === props.bN)
  const ok = !!a && !!b && (cross ? a.valid : comparable(s, a.n, b.n))
  const st = useStore((x) => x.at)
  const at = !cross && st?.a === props.aN && st.b === props.bN ? st : null // WEB-155: the two laps at one pass
  const slotRef = useRef<HTMLDivElement>(null)
  const adopted = useRef(NaN) // the target a pane B made ahead was sought to (NaN: none)
  const badgeRef = useRef<HTMLDivElement>(null)
  const seamRef = useRef<HTMLElement>(null), restRef = useRef<HTMLElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  const syncRef = useRef<VideoSync | null>(null)
  const [still, setStill] = useState(false)
  const stillRef = useRef(false)
  const [dark, setDark] = useState(false) // the other recording's picture can't be played here

  // One VideoSync per (session, files): the reference lap shown, paused, at once. Layout effects
  // (here and the pair's below): pane B's source and seek go out before the first paint.
  useLayoutEffect(() => {
    const box = slotRef.current
    if (!box || !ok) return
    live++
    const w = !cross && warm && warm.s === s && warm.laps === s.laps && warm.files === files && warm.bN === props.bN ? warm : null
    if (w) {
      w.off()
      warm = null
    } else cool()
    adopted.current = w ? w.target : NaN
    const sync = w?.sync ?? new VideoSync(makeVideo(), files, sB)
    const v = sync.video
    v.onclick = () => (props.syncA.current as VideoSync | null)?.toggle()
    box.append(v)
    syncRef.current = sync
    sync.setAlternates(props.alternates)
    setDark(false)
    if (cross) sync.onUnsupported = () => setDark(true)
    const dbg: CompareDebug = (window.__pacerCompare = {
      aN: props.aN, bN: props.bN, aT: () => NaN, chapterStarts: sB.raw.chapterMediaStartS,
      frameS: 1 / fpsOf(cross), settle: null, settles: 0, settleLog: [], still: false, firstFrameAt: null,
      bT: () => sync.currentT, fallbacks: () => sync.seekFallbacks, bKind: () => sync.sourceKind, bPlaying: () => sync.playing,
      quality: () => sync.quality(),
    })
    sync.onSeekFrame = (ms) => {
      dbg.firstFrameAt ??= performance.now()
      if (dbg.settle && dbg.settle.ms === null) Object.assign(dbg.settle, { ms, doneAt: performance.now() })
    }
    // Made ahead and already decoded: its frame is on screen with this paint.
    if (w?.shownAt) requestAnimationFrame(() => (dbg.firstFrameAt ??= performance.now()))
    return () => {
      live--
      v.remove()
      sync.destroy()
      syncRef.current = null
      if (window.__pacerCompare === dbg) window.__pacerCompare = null
    }
  }, [s, sB, files, ok])

  useEffect(() => {
    if (!syncRef.current) return
    syncRef.current.setAlternates(props.alternates)
    // The proxy is the answer to dropped frames: on it, pane B plays again.
    if (props.alternates.length && stillRef.current) {
      stillRef.current = false
      setStill(false)
    }
  }, [props.alternates])

  // Slaved to pane A, for this pair.
  useLayoutEffect(() => {
    const B = syncRef.current
    const A = props.syncA.current as VideoSync | null
    if (!B || !A || !a || !b || !('video' in A)) return
    const va = A.video
    const dbg = window.__pacerCompare
    const flagA = cross ? cross.flagA(a.n) : pairFlagged(s, a.n, b.n), flagB = cross ? cross.flagB(a.n) : flagA
    /** Pane B's chained media time at pane A's place. */
    const placeB = (tA: number): number | null => {
      if (!cross) return settleTarget(s, a, b, tA)
      const e = cross.settle(a.n, telAt(s, tA) - a.startT)
      return e === null ? null : interpAt(b.startT + e, sB.t, sB.mediaT, { j: 0 })
    }
    // A pane B made ahead (hint) is already sought to pane A's place: not again.
    let lastTarget = adopted.current
    adopted.current = NaN
    B.video.setAttribute('aria-label', `Lap ${b.n}, the reference: muted, it follows the main video`)
    if (dbg) Object.assign(dbg, { aN: a.n, bN: b.n, aT: () => A.currentT })

    // Pane A's badge lives in pane A's box while the pair is on.
    const badgeA = document.createElement('div')
    badgeA.className = 'cmp-badge'
    badgeA.dataset.badge = 'a'
    va.parentElement?.append(badgeA)
    const paint = (el: HTMLElement | null, d: number | null, flagged: boolean): void => {
      if (!el) return
      const { text, cls } = badge(d, flagged)
      if (el.textContent !== text) el.textContent = text
      const c = `cmp-badge${cls ? ' ' + cls : ''}`
      if (el.className !== c) el.className = c
    }
    // WEB-225: at rest on the start line there is no gap yet: the two laps' whole difference stands there, and says so.
    const between = (d: number | null, flagged: boolean, rest = false): void => {
      const el = seamRef.current, { text, cls } = seam(rest ? Number((a.timeS - b.timeS).toFixed(3)) : d, flagged, at?.name)
      if (!el) return
      const words = restRef.current, say = rest ? 'whole lap' : 'at this place'
      if (words && words.textContent !== say) words.textContent = say
      if (el.textContent !== text) el.textContent = text
      if (el.className !== cls) el.className = cls
    }
    // Each pane's Δ vs the OTHER lap at its own place: "Δ —" before its lap's start line.
    const paintA = (tA: number): void => {
      const tIn = telAt(s, tA) - a.startT
      const d = tIn < 0 ? null : cross ? cross.dA(a.n, tIn) : deltaBetween(s, a.n, b.n, tIn)
      paint(badgeA, d, flagA)
      between(d, flagA, !A.playWanted && !A.playing && tIn < 0.15)
    }
    const paintB = (tB: number): void => {
      const tIn = telAt(sB, tB) - b.startT
      paint(badgeRef.current, tIn < 0 ? null : cross ? cross.dB(a.n, tIn) : deltaBetween(s, b.n, a.n, tIn), flagB)
      cross?.shown(tIn)
      if (clockRef.current) clockRef.current.textContent = formatLapTime(Math.max(0, tB - b.startMediaT))
    }

    // Dual decode: dropped frames over the last 3 s of pane B playing the original.
    let win: { at: number; total: number; dropped: number }[] = []
    const watch = (rough: () => void): (() => void) => {
      const timer = window.setInterval(() => {
        // WEB-49: VideoSync's count (rVFC), not WebKit's getVideoPlaybackQuality, which called 1×
        // dual play of a 1080p pair 9-12 % dropped with every frame on screen: still-only for nothing.
        const q = B.quality()
        if (!q || stillRef.current || !B.playing || B.sourceKind !== 'original') { win = []; return }
        const now = performance.now()
        win.push({ at: now, total: q.total, dropped: q.dropped })
        while (win.length > 1 && now - win[1]!.at >= 3000) win.shift()
        const w = win[0]!
        const total = q.total - w.total
        if (now - w.at >= 3000 && total > 0 && (q.dropped - w.dropped) / total > DUAL_DROP_MAX) {
          stillRef.current = true
          setStill(true)
          if (dbg) dbg.still = true
          rough()
        }
      }, 500)
      return () => clearInterval(timer)
    }
    if (at) {
      badgeA.title = badgeRef.current!.title = at.tip
      const pair = at.drive({ A, B, frame: 1 / fpsOf(), place: placeB, show: (i, d, neutral) => { paint(i ? badgeRef.current : badgeA, d, neutral); if (!i) between(d, neutral) },
        clock: (t) => void (clockRef.current!.textContent = formatLapTime(Math.max(0, t - b.startMediaT))) })
      if (stillRef.current) pair.still()
      const off = watch(pair.still)
      return () => { off(); pair.stop(); badgeA.remove(); badgeRef.current?.removeAttribute('title') }
    }

    /** The one seek that puts pane B at pane A's place (skipped when it is already there). */
    const settle = (tA: number, tol = 1e-4): void => {
      const target = placeB(tA)
      if (target === null || Math.abs(target - lastTarget) < tol) return
      lastTarget = target
      // A paused seek shows the frame starting at or before its target: aim half a frame past
      // it, so the frame shown is the one NEAREST pane A's place (fanout_seek_b does the same).
      B.seek(target + halfFrame(cross))
      if (dbg) {
        dbg.settles++
        dbg.settleLog.push(performance.now())
        if (dbg.settleLog.length > 100) dbg.settleLog.shift()
        dbg.settle = { tA, target, ms: null, at: performance.now(), doneAt: null }
      }
    }
    // Play: from where the pair last showed the same place (within a frame or two: no seek). A lap
    // click — pane A seeking to its start as it plays — moves B to its own start line once A's
    // first frame is on screen (two decoders seeking at once share the hardware), aiming ahead of
    // A by B's own last seek's time so the two still roll from the same place.
    let startAim: number | null = null
    // WEB-62: aimed where A is going (aimT), not at its last frame: picked during A's chapter
    // switch, A's clock read the new file's media time 0, B waited for a frame of A's near 0 that
    // never came, and stayed empty.
    const onPlay = (): void => {
      startAim = A.aimT
    }
    const start = (t: number): void => {
      startAim = null
      const here = placeB(t)
      const seek = here !== null && !(Math.abs(here - lastTarget) < 0.05) // NaN: never settled
      if (seek) {
        lastTarget = NaN
        settle(t + (B.lastSeekMs ?? 60) / 1000)
      }
      if (!stillRef.current) B.play()
    }
    const onPause = (): void => {
      B.pause()
      // A lap click pauses and plays again in one task: by this event A is playing once more.
      if (!va.paused) return
      startAim = null
      settle(A.currentT)
    }
    // A seek of pane A while it plays (a scrub): B realigns once, then runs free.
    const onSeeked = (): void => {
      if (A.playing && startAim === null) settle(A.currentT, 0.1)
    }
    const onRate = (): void => {
      B.video.playbackRate = va.playbackRate
    }
    const offA = A.onFrame((_i, t) => {
      paintA(t)
      // Paused (↑/↓, a scrub, a seek landing): settle on pane A's frame, never while playing.
      // WEB-46: A's frame after a pause can run before A's `pause` event (onPause), with B still
      // playing: B is paused first, or its seek lands and it rolls on past the target.
      if (!A.playing) {
        if (B.playing) B.pause()
        settle(t)
      }
      // Playing: B starts on A's first frame at the place it was asked for (not a stale one).
      else if (startAim !== null && t > startAim - 0.05 && t < startAim + 0.5) start(t)
    })
    const offB = B.onFrame((_i, t) => paintB(t))
    // WEB-52: a lap click, inside its task, once A's seek (or A's new chapter source) is issued:
    // B stops and waits for A's first frame (start). Left playing, B decoded beside A's load and
    // was sought on its own clock (the re-run below settled it before A's frame), B ahead of A.
    const offLap = A.onPlayLap(() => {
      B.pause()
      onPlay()
    })
    va.addEventListener('play', onPlay)
    va.addEventListener('pause', onPause)
    va.addEventListener('seeked', onSeeked)
    va.addEventListener('ratechange', onRate)
    onRate()
    paintA(A.currentT)
    paintB(B.currentT)
    // This effect re-runs on a lap click (aN changes) a frame after it, A's seek still in flight:
    // A is about to play, so B waits for its first frame rather than settle on A's paused clock.
    if (A.playWanted) onPlay()
    else settle(A.currentT)

    const off = watch(() => {
      B.pause()
      lastTarget = NaN
      settle(A.currentT)
    })

    return () => {
      offA()
      offB()
      offLap()
      off()
      va.removeEventListener('play', onPlay)
      va.removeEventListener('pause', onPause)
      va.removeEventListener('seeked', onSeeked)
      va.removeEventListener('ratechange', onRate)
      badgeA.remove()
    }
  }, [s, sB, files, ok, props.aN, props.bN, cross, at])

  // WEB-171: the second g dial's (GMeter.tsx): this pane's recording, lap and sample
  useLayoutEffect(() => {
    const B = syncRef.current
    if (!B || !b) return
    let i: number | null = null
    const paneB = { s: sB, n: b.n, at: () => i, marker: { current: null as ((i: number | null) => void) | null } }
    const off = B.onFrame((k) => { i = k; paneB.marker.current?.(k) })
    store.set({ paneB })
    return () => { off(); if (store.get().paneB === paneB) store.set({ paneB: null }) }
  }, [s, sB, files, ok, props.bN])

  if (!ok || !b) return null
  const own = !at && !cross
  const pair = at ? at.caption : cross ? cross.seam(a.n) : `lap ${a.n} vs lap ${b.n}`
  return <>
    <div class="cmp-seam" data-seam title={at ? at.tip : seamTip(a.n, cross ? 'the reference lap' : `lap ${b.n}`, cross ? cross.flagA(a.n) : pairFlagged(s, a.n, b.n))}
      style={pair === null ? { visibility: 'hidden' } : undefined}>
      {own ? <span class="cmp-who"><i class="dot-a" /><b>Lap {a.n}</b><span>{lapTime(a.timeS)}</span></span> : <span class="cmp-seam-of">{pair}</span>}
      <span class="cmp-seam-d"><b ref={seamRef}>Δ —</b>{at ? <small> {sinceEntry(at.stretch)}</small> : <small ref={restRef}>at this place</small>}</span>
      <span class="cmp-acts">
        {own ? <>
          <button type="button" class="cmp-who" title="Another lap here" aria-haspopup="dialog" onClick={() => setPanels({ picker: true })}><i class="dot-b" /><b>Lap {b.n}</b><span>{lapTime(b.timeS)}</span><Icon n="fwd" /></button>
          <button type="button" class="act small round cmp-swap" aria-label="Swap the two laps" title="Swap the two laps" onClick={() => store.set({ selectedLapN: b.n, refLapN: a.n })}><Icon n="swap" /></button>
        </> : null}
        <button type="button" class="act small round cmp-out" aria-label="Export this comparison" title="Export this comparison"
          onClick={(e) => dispatchEvent(new CustomEvent('pacer:export', { detail: { what: 'compare', from: e.currentTarget } }))}><Icon n="export" /></button>
        <button type="button" class="act small round" aria-label="Stop comparing" title="Stop comparing" onClick={() => store.set({ refLapN: null, cross: false })}><Icon n="close" /></button>
      </span>
    </div>
    <div class="player cmp-pane" data-compare-pane>
      {/* pane B's <video>, made in the layout effect (or ahead, by hint): no box of its own */}
      <div ref={slotRef} style={{ display: 'contents' }} />
      <div ref={badgeRef} class="cmp-badge" data-badge="b">Δ —</div>
      <div class="player-row">
        {cross ? (
          <select class="cmp-pick" aria-label="The reference recording's lap" title={cross.caption} value={b.n} onChange={(e) => cross.pick(Number(e.currentTarget.value))}>
            {cross.choices.map((c) => <option key={c.n} value={c.n}>{c.label}</option>)}
          </select>
        ) : at ? <span class="cmp-cap cmp-at" style={{ whiteSpace: 'normal' }} title={at.tip}>{at.caption}</span> : <span class="cmp-cap">Lap {b.n}</span>}
        <span ref={clockRef} class="player-clock" aria-label="reference lap time">
          0:00.000
        </span>
      </div>
      {cross && <div class="cmp-of">{cross.caption}</div>}
      {dark && <div class="player-status" role="status" data-compare-dark>This browser can't play this video. The Δ, the map and the chart still work.</div>}
      {still && (
        <div class="player-status" role="status" data-compare-still>
          {STILL_LINE}
        </div>
      )}
    </div>
  </>
}
