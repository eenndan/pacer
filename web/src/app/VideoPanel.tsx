// The video slot, connected (WEB-18b): the Player on the store's session, files and selected
// lap, driving the shared marker from every presented frame and following the chart's scrub.
// Its own lazy chunk (lazySlots.tsx), so the session view paints without waiting for it.
//
// Journey step 5: a POINTER click on a lap row plays that lap from its start; ↑/↓ and the
// fastest-lap selection at scan end only show its first frame, paused (the Player's lap effect).
// Space plays the selected lap from its start if nothing has played for it yet, else toggles.
//
// WEB-23: at drop the capability probe asks whether the original plays smoothly; if not (or the
// <video> errors, or drops > 10 % of its frames, or `?proxy=1`), a 720p H.264 proxy is made in
// a worker, the selected lap's span first, and the Player moves onto it. Where neither works the
// panel says so in one line and the rest of the page carries on.

import type { ComponentType } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ChapterFile, Session } from '../contracts'
import { covers, filmless } from '../analysis/beside'
import { mark } from '../perf'
import { sampleIdxAt } from '../video/mediaClock'
import { Player } from '../video/Player'
import { codecName, type ProbeResult, probeVideo } from '../video/probe'
import { type ProxyHandle, type ProxySource, proxyForced, startProxy } from '../video/proxy'
import type { VideoSync } from '../video/videoSync'
import type { DemoPlayerProps } from '../demo/DemoPlayer'
import { setPlayer, setRefHintHandler } from './keys'
import { setMarker, setScrubHandler } from './marker'
import { pickedRef, selectedLap, shown, store, useStore } from './store'
import type { ComparePaneProps, CrossPane } from './ComparePane'

// WEB-37: compare's second pane, its own chunk. WEB-58: fetched when the page is idle after pane A's
// first frame (or by a "vs" hint, or the pick), so the first pick does not wait for it.
let compareP: Promise<typeof import('./ComparePane')> | null = null
const loadCompare = (): Promise<typeof import('./ComparePane')> => (compareP ??= import('./ComparePane'))
// WEB-113: playing a pass (zoom, Loop, Slow), the speed and the N walk, its own chunk, fetched with it.
type PassMod = typeof import('./pass')
// WEB-155: the video on the whole screen, its readout and dial: fetched with them too.
type FullMod = typeof import('./fullscreen')
// WEB-155: a lap of another recording as the reference, fetched last.
type RefMod = typeof import('./reference')
const NONE: ProxySource[] = []
function CompareSlot(props: ComparePaneProps) {
  const [P, setP] = useState<ComponentType<ComparePaneProps> | null>(null)
  useEffect(() => {
    let live = true
    void loadCompare().then((m) => live && setP(() => m.default))
    return () => void (live = false)
  }, [])
  return P ? <P {...props} /> : null
}

/** What this panel drives: VideoSync, or the demo's VirtualClockSync (WEB-22). */
export type SyncApi = Pick<VideoSync, 'pause' | 'playLap' | 'showLap' | 'toggle' | 'lapN'> & import('./pass').PassSync

/** WEB-190: a machine that plays a video in software may have no idle moment: what waits for one comes then all the same. */
const LATEST = { timeout: 2000 } as IdleRequestOptions & number   // setTimeout, where there is no other, takes it for 0
/** The demo's drawn player, there until its film is (demo/film.ts), or what another logger's laps have for a video (NoVideo.tsx, WEB-285): each a
 *  chunk of its own, fetched only when it is what is open. */
function DemoSlot(props: DemoPlayerProps & { there: () => void }) {
  const [P, setP] = useState<ComponentType<DemoPlayerProps> | null>(null)
  useEffect(() => {
    void (props.session.raw.logger ? import('./NoVideo') : import('../demo/DemoPlayer')).then((m) => setP(() => m.default))
  }, [])
  useEffect(() => { if (P) props.there() }, [P])   // after the player's own effects: its clock is in apiRef
  return P ? <P {...props} /> : <div class="player" />
}

/** SRV-41: the way to a film beside another logger's laps, and to where it lies on them. */
function FilmChip({ session, files }: { session: Session; files: ChapterFile[] }) {
  const film = session.raw.logger!.film, pair = useStore((s) => pickedRef(s) !== null || !!s.at)
  const go = () => void import('./filmBeside').then((m) => (film ? m.lineUp(session, files) : m.choose(session))).catch((e) => { console.error(e); store.set({ error: "That didn't load. Try again." }) })
  return pair && film ? null : <button type="button" class="film-chip" onClick={go} title={film ? 'Where the video lies on these laps' : 'A video of these laps, from any camera'}>{film ? (film.by === 'clocks' ? 'Check the line-up' : 'Line up') : 'Add video'}</button>
}

export default function VideoPanel() {
  const session = useStore((s) => s.session)
  const files = useStore((s) => s.files), view = useStore(shown)
  const lapN = useStore((s) => s.selectedLapN)
  const codec = useStore((s) => s.video?.[0]?.codec)
  const video = useStore((s) => s.video)
  // WEB-85: the frame step's rate per chapter, from each container's sample table
  const fps = useMemo(() => video?.map((v) => v.fps), [video])
  const [alternates, setAlternates] = useState<ProxySource[]>([])
  const altRef = useRef(alternates)
  altRef.current = alternates
  const [status, setStatus] = useState<string | null>(null)
  const [failLine, setFailLine] = useState<string | null>(null)
  // Per session: the probe's answer, whether the original failed, the running proxy.
  const run = useRef<{ probe: ProbeResult | null; nativeFailed: boolean; proxy: ProxyHandle | null; asked: boolean }>({
    probe: null, nativeFailed: false, proxy: null, asked: false,
  })
  const demo = useStore((s) => !!s.demo)
  // WEB-176: the demo without its film, and what the film's player goes on from.
  // SRV-41: a film beside another logger's file has some of its laps, maybe not this one: that is drawn, as all are without one.
  const logger = !!session?.raw.logger, has = (n: number | null): boolean => !!session && covers(session, session.laps.find((l) => l.n === n))
  const drawn = (demo && !files.length) || (logger && (filmless(session!) || (lapN !== null && !has(lapN))))
  const isDrawn = useRef(drawn)
  isDrawn.current = drawn
  const carry = useRef<((to: SyncApi) => void) | null>(null)
  const noFilm = useRef(false)
  useStore((s) => s.late) // WEB-82: the late message carries the quality strip (stats.qbar)
  // WEB-37: the picked reference, while it is not the selected lap itself; null = no second pane.
  const refN = useStore((s) => {
    const r = pickedRef(s)
    return r !== null && r !== s.selectedLapN ? r : null
  })
  const api = useRef<SyncApi | null>(null)
  // The lap last started with playLap: Space toggles it from there on.
  const played = useRef<number | null>(null)
  // WEB-185: a lap pressed before the player was there; it plays once it is, if it is the one selected still.
  const wanted = useRef<[number?, [number, number]?]>([])
  const start = useRef<(n: number, clip?: [number, number]) => void>(() => {})
  // WEB-190: a pass asked for has its controls at once: the page may not have been idle yet, nor the video drawn (`idle` below).
  const withPasses = (): void => {
    if (!api.current) return
    void import('./pass').then((m) => setPasses(() => m))
    void import('./fullscreen').then((m) => setFull(() => m))
  }
  const there = (): void => { const [n, clip] = wanted.current; wanted.current = []; if (n && n === store.get().selectedLapN) start.current(n, clip) }
  const idled = useRef(false)

  useEffect(() => {
    const lapOf = (n: number | null) => shown(store.get())?.laps.find((l) => l.n === n) ?? null
    const playFromStart = (n: number, clip?: [number, number]): void => {
      const sync = api.current
      const lap = lapOf(n)
      if (!lap) return
      const s = store.get().session
      // The other view is on its way for this lap: that one plays it.
      if (!sync || (s?.raw.logger?.film && isDrawn.current === covers(s, lap))) return void (wanted.current = [n, clip])
      mark('play')
      played.current = lap.n
      sync.playLap(lap, clip)
      if (clip) withPasses()
    }
    // Called synchronously inside the row's pointerdown, before the store's re-render reaches
    // the Player: playLap sets sync.lapN, so the Player's lap effect does not re-show it paused.
    start.current = playFromStart
    wanted.current = setPlayer(playFromStart, () => {
      const sync = api.current
      const n = store.get().selectedLapN
      if (n === null || store.get().at?.toggle()) return
      if (!sync || played.current !== n || sync.lapN !== n) playFromStart(n)
      else sync.toggle()
    }).splice(0) as typeof wanted.current   // with the row pressed before this chunk was there
    there()
    const dbg = debug()
    // Only a real VideoSync has a source; the demo's virtual clock answers undefined.
    const real = (): VideoSync | null => (api.current && 'sourceKind' in api.current ? (api.current as VideoSync) : null)
    dbg.t = () => real()?.currentT
    dbg.kind = () => real()?.sourceKind
    dbg.sync = real
    setScrubHandler((idx) => {
      const t = store.get().session?.mediaT[idx]
      if (t !== undefined) api.current?.seek(t)
    })
    // WEB-58: a "vs" hint makes pane B ready ahead of the pick (ComparePane's hint).
    setRefHintHandler((n) => void loadCompare().then((m) => {
      const st = store.get()
      if (st.session && covers(st.session, st.session.laps.find((l) => l.n === n)) && st.files.length) m.hint(n, st.session, st.files, altRef.current, st.selectedLapN, api)
    }))
    return () => {
      setRefHintHandler(null)
      void compareP?.then((m) => m.cool())
      setScrubHandler(null)
    }
  }, [])

  // A selection that did not come from a click (↑/↓, Shift+F, scan end) is shown, not played.
  useEffect(() => {
    if (played.current !== lapN) played.current = null
    // WEB-196: a lap newly on the page has the marker at its start (Views.tsx, whose effect is of this same flush). Followed into it with the
    // video paused, no picture comes after that: the marker goes where the video is.
    queueMicrotask(() => {
      const sync = api.current, st = store.get(), l = selectedLap(st)
      if (!sync || !l || sync.lapN !== l.n) return
      const i = sampleIdxAt(st.session!.mediaT, sync.aimT)
      if (i >= l.startIdx && i <= l.endIdx) setMarker(i)
    })
  }, [lapN])

  const cantPlay = session?.videoOnly ? `This browser can’t show ${codecName(codec)} video. Another browser may, or save it as H.264 MP4 first.` : `This browser can't play this video (${codecName(codec)}). Laps, map and chart still work — Chrome or Safari can play it.`

  /** Make the proxy if it can be made; if not, and the original can't play, the one line. */
  const wantProxy = (why: string): void => {
    const r = run.current
    const dbg = debug()
    if (demo) return   // no copy of the demo's film: it is light as it is
    if (!r.probe) { r.asked = true; return } // decided when the probe lands
    if (!r.probe.canProxy) {
      if (r.nativeFailed || r.probe.native === 'no') setFailLine(cantPlay)
      return
    }
    if (r.proxy || !session) return
    dbg.events.push({ what: `proxy-start (${why})`, at: performance.now() })
    const st = store.get()
    const lap = selectedLap(st) ?? session.laps.find((l) => l.n === session.summary?.fastestN) ?? null
    let lapReady = false
    r.proxy = startProxy(files, session, lap, {
      onSource(src, info) {
        dbg.events.push({ what: `ready ${src.kind}${src.kind === 'lap' ? src.lapN : src.chapter}${info.reused ? ' (reused)' : ''}`, at: performance.now(), ...info })
        if (src.kind === 'lap' || src.chapter === 0) lapReady = true
        if (lapReady) setStatus(null)
        setAlternates((prev) => {
          // A whole chapter supersedes the lap files inside it.
          const keep = src.kind === 'chapter' ? prev.filter((a) => a.chapter !== src.chapter) : prev
          return [...keep, src]
        })
      },
      onProgress(p) {
        dbg.progress = p
        if (lapReady) return
        const pct = Math.round(p.fraction * 100)
        const eta = Number.isFinite(p.etaS) ? ` · ${Math.max(1, Math.round(p.etaS))} s left` : ''
        setStatus(`Making a lighter copy for smooth playback… ${pct}%${eta}`)
      },
      onDone(encoder) {
        dbg.events.push({ what: `done (${encoder})`, at: performance.now() })
        setStatus(null)
      },
      onError(line, quota) {
        dbg.events.push({ what: line, at: performance.now() })
        setStatus(null)
        if (r.nativeFailed || r.probe?.native === 'no') {
          // Out of storage after the lap proxy finished: that lap still plays, so no dead end.
          if (!(quota && lapReady)) setFailLine(cantPlay)
        } else if (quota) setStatus(line)
      },
    })
  }
  const wantRef = useRef(wantProxy)
  wantRef.current = wantProxy

  // The probe, once per session: its answer decides whether the original is enough.
  useEffect(() => {
    const r = { probe: null, nativeFailed: false, proxy: null, asked: false }
    run.current = r
    setAlternates([])
    setStatus(null)
    setFailLine(null)
    const info = video?.[0]
    // The demo's film (WEB-176) is what every browser that plays H.264 plays: nothing to probe, no proxy.
    if (demo || !session || filmless(session) || !files.length || !info) return
    let live = true
    const dbg = debug()
    dbg.events = [{ what: 'probe-start', at: performance.now() }]
    probeVideo(files[0]!.file, info).then(
      (p) => {
        if (!live) return
        dbg.probe = p
        dbg.events.push({ what: `probe ${p.native} canProxy=${p.canProxy} ${p.codecString}`, at: performance.now() })
        ;(r as { probe: ProbeResult | null }).probe = p
        if (proxyForced()) wantRef.current('?proxy=1')
        else if (p.native !== 'smooth' || r.nativeFailed || r.asked) wantRef.current(`probe: ${p.native}`)
      },
      () => {},
    )
    return () => {
      live = false
      run.current.proxy?.cancel()
    }
  }, [session, files, video, demo])

  // The film's player in the drawn one's place, or the other way round: what was pressed for it plays now.
  useEffect(() => { if (logger && !drawn) there() }, [drawn, files])
  // After every render, until the film's player is there: a lap clicked meanwhile renders this again, and then its effects come before
  // the new player's own. What had been attached to the drawn view's clock by then is attached anew (`over`).
  const [over, setOver] = useState(0)
  useEffect(() => {
    if (!carry.current || !api.current || !('sourceKind' in api.current)) return
    carry.current(api.current)
    carry.current = null
    setOver(over + 1)
  })
  const [passes, setPasses] = useState<PassMod | null>(null)
  // After the player's own effects (children run first): the sync it has just made is in `api`.
  useEffect(() => (passes && api.current ? passes.attach(api.current, (n) => { if (api.current?.playing) played.current = n }) : undefined), [passes, session, files, demo, over, drawn])
  const paired = useStore((s) => !!s.at || pickedRef(s) !== null)
  useEffect(() => { if (paired) withPasses() }, [paired])
  const [full, setFull] = useState<FullMod | null>(null)
  useEffect(() => (full && api.current ? full.attach(api.current) : undefined), [full, session, files, demo, over, drawn])
  const [refs, setRefs] = useState<RefMod | null>(null)
  const [cross, setCross] = useState<CrossPane | null>(null)
  useEffect(() => (refs && session && !demo && !session.videoOnly ? refs.attach(session, files, setCross) : undefined), [refs, session, files, demo])
  // WEB-161: B, and the driver's own marks.
  const [mine, setMine] = useState<typeof import('./myMarks') | null>(null)
  useEffect(() => (mine && api.current ? mine.attach(api.current) : undefined), [mine, session, files, demo, over, drawn])
  /** Once, when the page is idle after the first frame: compare's chunk (WEB-58), the passes' and the marks'. */
  const idle = (): void => {
    if (idled.current) return
    idled.current = true
    ;(window.requestIdleCallback ?? setTimeout)(() => {
      void loadCompare()
      void import('./pass').then((m) => setPasses(() => m))
      void import('./fullscreen').then((m) => setFull(() => m))
      if (!demo) void import('./reference').then((m) => setRefs(() => m))
      void import('./myMarks').then((m) => setMine(() => m))
    }, LATEST)
  }
  // WEB-197: and with no frame at all (a film that is long in coming, a browser that shows none of it): the full screen button and the
  // rest of the player's controls are there for a reader all the same, once there is a player.
  useEffect(() => {
    const t = setInterval(() => { if (api.current) { clearInterval(t); idle() } }, 3000)
    return () => clearInterval(t)
  }, [])

  debug().alternates = alternates
  if (!session) return null
  // WEB-83: in a compare the seek bar spans lap A (the desktop's _set_slider_window)
  const lapA = (cross || refN !== null) && lapN !== null ? session.laps.find((l) => l.n === lapN) : undefined
  const compareWin: [number, number] | null = lapA ? [lapA.startMediaT, lapA.endMediaT] : null
  // WEB-197: back where the film failed, this player comes from its chunk after the controls looked for one: they look again.
  const beside = logger ? <FilmChip session={session} files={files} /> : null
  if (drawn) return <><DemoSlot key="drawn" there={() => { there(); setOver((n) => n + 1) }} session={session} lapN={lapN} noFilm={noFilm.current} carry={(go) => (carry.current = go)} apiRef={api as DemoPlayerProps['apiRef']} onFrame={(i, t) => { setMarker(i, t); idle() }} />{beside}</>
  return (
    <>
      <Player
        session={session}
        view={view}
        files={files}
        lapN={lapN}
        codec={codec}
        apiRef={api as { current: VideoSync | null }}
        onFrame={(i, t) => {
          setMarker(i, t)
          idle()
        }}
        alternates={alternates}
        status={status}
        failLine={failLine}
        window={compareWin}
        quality={session.stats?.qbar ?? null}
        fps={fps}
        onUnsupported={(reason) => {
          debug().events.push({ what: `native error: ${reason}`, at: performance.now() })
          if (demo) {
            noFilm.current = true
            return store.set({ files: [], video: undefined })
          }
          run.current.nativeFailed = true
          wantRef.current('error')
        }}
        onRough={() => {
          debug().events.push({ what: 'native rough', at: performance.now() })
          wantRef.current('dropped frames')
        }}
      />
      {beside}
      {cross && lapN !== null ? (
        <CompareSlot key="cross" session={session} files={files} alternates={NONE} aN={lapN} bN={cross.bN} syncA={api} cross={cross} />
      ) : refN !== null && lapN !== null && has(refN) && (
        <CompareSlot key="own" session={session} files={files} alternates={alternates} aN={lapN} bN={refN} syncA={api} />
      )}
    </>
  )
}

// A handle for probes (scripts/proxy-check.mjs) and for anyone curious: the probe's answer, the
// proxy's events (performance.now() stamps) and the sync's clock.
interface ProxyDebug {
  probe?: ProbeResult
  events: { what: string; at: number; [k: string]: unknown }[]
  progress?: unknown
  t?: () => number | undefined
  sync?: () => VideoSync | null
  alternates?: ProxySource[]
  kind?: () => string | undefined
}
declare global {
  interface Window {
    __pacerProxy?: ProxyDebug
  }
}
function debug(): ProxyDebug {
  return (window.__pacerProxy ??= { events: [] })
}
