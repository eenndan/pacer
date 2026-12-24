// The two-video comparison player (WEB-206; web/docs/next/video.md §3, compare.md P0-8). The studio, the lap page, stories,
// messages and duels all show this one.
//
// WHAT TO GIVE IT
//   a, b         The two laps, `PlayerSide`. A is the reference of the cursor: every place is 0..1 of ITS samples, and `t`, `speed`
//                and `clip.t` of both must be read at the same places (compare/align.ts; two traces of 201 samples will do).
//                b null: one lap alone. `clip` null: no video; `empty` is shown in its place ("Preparing video 40%"),
//                else `fallback`, your own map. With neither, the other picture has the whole stage. No clip at all still plays.
//   at           Where to stand; read when it changes and nothing plays. A page that renders on every move may pass its cursor.
//   onPlace      The cursor out, at the rate of the frames: while it plays, steps or is scrubbed. PAINT in it, do not render.
//   sync         A ref that gets the engine: `sync.current?.seek(f)` is the cursor in, without a render. Also toggle(), once(a, b),
//                step(n), playing, place, settled(). It is what `Clip` was to the lap page.
//   window       The stretch to keep to, [0, 1] for the lap. A new one is gone to at once, also while it plays.
//   marks        Ticks under the bar and chips to loop: a corner's name, its place, its stretch. Keys 1-9, 0 the whole lap.
//   pins         Dots on the bar: comments and so on. onPin: one was pressed (the player has gone there already).
//   view, lock, rate, loop, sound   Each with its on…: given, they are yours; left out, the player keeps them itself.
//   focus        Whose gap is told: 1 (B against A) in the studio, 0 (A against B) on A's own page. Default 0.
//   level        Under this many seconds the gap is grey and nobody is ahead: LEVEL_S between people, 0 within one recording.
//   chrome       'full', or 'bare': pictures, names and gap alone, for a story or a card. A tap still plays.
//   hotkeys      True: the keys work anywhere on the page (one player to a page), else with the focus in the player.
//   sameCamera   False: Wipe and Ghost say that the cameras differ.
//   drawings     Shown at their place, for `holdS` while it plays. onSave: turns the pencil on; gets the drawing and the words typed.
//   actions      Your own buttons, at the end of the row of views.
//   look, onLook, show, onDrawing   For a talk over the pictures (web/src/talk): the look (seam, mix, zoom, view) out at each change, and
//                back in; what is being drawn, shape by shape, null when the pencil is put down; and a drawing to show now, wherever play is.
//
// Keys: Space K play · ← → , . one frame · Shift+← → 1 % · [ ] speed · L loop · S same place / same start · V swap · M sound ·
// F full screen · B held: B alone · W next view, Shift+1-5 a view · X turns the seam · + - zoom, Alt+arrows pan · D draw · Esc.
//
// What moves at each frame (clocks, gap, playhead) is written straight into the page; this component renders on a press only.

import { dragDown, thrown } from '../kit/drag'
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, gap, kmh, lapTime } from '../app/format'
import { atFraction, fractionAt } from '../social/maths'
import { Ico, type Sign } from './ComparePlayerIcons'
import type { Pen } from './DrawLayer'
import { HOLD_S, type Drawing, type Shape } from './drawing'
import { gapTold } from './gapTold'
import { LOOK, OVER, applyLook, clamp, fit, zoomAt } from './cssCompositor'
import { ElementEngine } from './elementEngine'
import { useFilm } from '../video/reels'
import { SeamFilm, type FilmRef, type Film as Playing } from '../video/seam'
import { Scrubber } from './Scrubber'
import { LEVEL_S, type CompareClip, type CompareEngine, type Lock, type Look, type Span, type View } from './types'
import { Wipe } from './Wipe'
import './ComparePlayer.css'

export interface PlayerSide {
  name: string
  clip: CompareClip | null
  /** The lap's seconds at each sample of the reference. */
  t: readonly number[]
  /** m/s at each. */
  speed?: readonly number[]
  /** Shown where the video would be. */
  empty?: ComponentChildren
}
/** A corner: its short name ("C4"), where its tick stands, and its stretch. */
export interface Mark { name: string; at: number; from: number; to: number }
export interface Pin { id: string; at: number; label: string; kind?: 'comment' | 'drawing' }
export type Sound = 'off' | 'a' | 'b'
export interface ComparePlayerProps {
  a: PlayerSide; b: PlayerSide | null; fallback?: ComponentChildren
  at?: number; onPlace?: (f: number) => void; onPlaying?: (on: boolean) => void
  sync?: MutableRef<CompareEngine | null>
  window?: Span; onWindow?: (w: Span) => void
  /** Under this many ms the two are level through the window (say.ts stretchLevel). Not said: as in a slow corner. */ levelHere?: number
  /** The part that is chosen, where the stretch played is longer than it: what is said is the part's own, as in the list beside it. d: b less a, s. */ part?: { name: string; d: number } | null
  marks?: readonly Mark[]; pins?: readonly Pin[]; onPin?: (p: Pin) => void
  view?: View; onView?: (v: View) => void
  lock?: Lock; onLock?: (l: Lock) => void
  rate?: number; onRate?: (r: number) => void
  loop?: boolean; onLoop?: (on: boolean) => void
  sound?: Sound; onSound?: (s: Sound) => void
  focus?: 0 | 1; level?: number; chrome?: 'full' | 'bare'; hotkeys?: boolean; sameCamera?: boolean
  drawings?: readonly Drawing[]; onSave?: (d: Drawing, text: string) => void
  look?: Partial<Look>; onLook?: (l: Look) => void; show?: Drawing | null; onDrawing?: (d: Drawing | null) => void
  actions?: ComponentChildren
  /** What the two are called on the page round it; a place in a list from 1. */
  numbers?: readonly [number, number]
}

const VIEWS = [['side', 'Side'], ['stack', 'Stack'], ['wipe', 'Wipe'], ['ghost', 'Ghost'], ['pip', 'PiP']] as const satisfies readonly (readonly [View & Sign, string])[]
const RATES = [1, 0.5, 0.25] as const, RATE = { 1: '1×', 0.5: '½×', 0.25: '¼×' } as Record<number, string>
const WHOLE: Span = [0, 1], NONE: readonly never[] = []
const KEPT = 'pacer.compare.view'
const IDLE_MS = 2000, PRESS_MS = 320, SLIP = 7, SEAM_PX = 32
const PHONE = '(max-width: 640px), (max-height: 500px) and (pointer: coarse)', LYING = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse)'

function useQuery(q: string): boolean {
  const [on, set] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q), look = () => set(m.matches)
    look()
    m.addEventListener('change', look)
    return () => m.removeEventListener('change', look)
  }, [q])
  return on
}
/** The caller's, when it gives one; else kept here. */
function useOwn<T>(given: T | undefined, first: T | (() => T), tell?: (v: T) => void): [T, (v: T) => void] {
  const [own, set] = useState<T>(first)
  return [given === undefined ? own : given, (v) => { set(() => v); tell?.(v) }]
}
const say = (el: Element | null | undefined, s: string) => { if (el && el.textContent !== s) el.textContent = s }
const keptView = (): View | null => { try { const v = localStorage.getItem(KEPT); return VIEWS.some(([k]) => k === v) ? (v as View) : null } catch { return null } }

/** One <video>, or two for a lap that runs over into the next file; they let go of the decoder and the file as they leave the page. */
function Film(props: { clip: CompareClip; name: string; el: FilmRef; children?: ComponentChildren }) {
  const [bad, fail] = useState(false), { el, clip } = props, { next } = clip, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
  // Before the player's own effect, which gives it to the engine.
  useLayoutEffect(() => {
    const all = [one.current!, two.current].flatMap((v) => v ?? []), seam = next && two.current ? new SeamFilm([one.current!, two.current], next.at) : null
    const mine = (el.current = seam ?? one.current!)
    return () => {
      seam?.close()
      if (el.current === mine) el.current = null
      for (const v of all) { v.pause(); v.removeAttribute('src'); v.load() }
    }
  }, [])
  const label = `${props.name}: the lap's video`
  return (
    <>
      <div class="cmp-film">
        <video disableRemotePlayback ref={one} src={src} poster={clip.poster} preload="auto" muted playsInline disablePictureInPicture aria-label={label} onError={() => fail(true)} />
        {next ? <video disableRemotePlayback class="off" ref={two} src={next.url} preload="auto" muted playsInline disablePictureInPicture aria-hidden="true" onError={() => fail(true)} /> : null}
        {props.children}
      </div>
      {bad ? <p class="cmp-bad" role="alert">This browser can't play this video.</p> : null}
    </>
  )
}

export default function ComparePlayer(props: ComparePlayerProps) {
  const { a, b, marks = NONE, pins = NONE, focus = 0, level = LEVEL_S, chrome = 'full', drawings = NONE } = props
  const phone = useQuery(PHONE), lying = useQuery(LYING), bare = chrome === 'bare'
  const [picked, setView] = useOwn<View | null>(props.view, keptView, (v) => { if (v) { try { localStorage.setItem(KEPT, v) } catch { /* no storage */ } props.onView?.(v) } })
  const [lock, setLock] = useOwn<Lock>(props.lock, 'place', props.onLock)
  const [rate, setRate] = useOwn<number>(props.rate, 1, props.onRate)
  const [loop, setLoop] = useOwn<boolean>(props.loop, true, props.onLoop)
  const [sound, setSound] = useOwn<Sound>(props.sound, 'off', props.onSound)
  const [span, setSpan] = useOwn<Span>(props.window, WHOLE, props.onWindow)
  const [playing, setPlaying] = useState(false), [held, setHeld] = useState(false)
  const [idle, setIdle] = useState(false)
  const [full, setFull] = useState<false | 'native' | 'fixed'>(false)
  const [axis, setAxis] = useState<'x' | 'y'>('x'), [k, setK] = useState(1)
  const sheet = useRef<HTMLDialogElement>(null)

  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), range = useRef<HTMLInputElement>(null)
  const va = useRef<Playing | null>(null), vb = useRef<Playing | null>(null)
  const chipA = useRef<HTMLDivElement>(null), chipB = useRef<HTMLDivElement>(null), pill = useRef<HTMLDivElement>(null)
  const engine = useRef<ElementEngine | null>(null)
  const look = useRef<Look>({ ...LOOK }).current   // written by put(), never rendered from but for `k`

  // Which panes there are: a video, what stands for it, or nothing.
  const pane = (s: PlayerSide | null): 'film' | 'slot' | null => (!s ? null : s.clip ? 'film' : s.empty || props.fallback ? 'slot' : null)
  const has = [pane(a) ?? (b?.clip ? null : 'slot'), pane(b)] as const
  const two = !!has[0] && !!has[1], films = has[0] === 'film' && has[1] === 'film'
  const wanted: View = picked ?? (phone ? (lying ? 'pip' : 'stack') : 'side')
  const view: View = !two || films || !OVER.includes(wanted) || wanted === 'pip' ? wanted : phone ? 'stack' : 'side'
  const names = [a.name, b?.name ?? ''] as const

  // ---- what is painted at each frame ----
  const now = useRef({ props, a, b, span, playing, aim: props.at ?? span[0], seen: [props.at ?? span[0], props.at ?? span[0]] as [number, number], painted: 0 }).current
  Object.assign(now, { props, a, b, span, playing })
  const paint = useCallback(() => {
    const { a, b, aim, seen: [fa, fb], span } = now, focus = now.props.focus ?? 0, level = now.props.level ?? LEVEL_S
    const r = range.current
    if (r) {
      if (Math.abs(Number(r.value) - aim * 1000) > 0.05) r.value = String(aim * 1000)
      bar.current!.style.setProperty('--at', `${clamp((aim - span[0]) / (span[1] - span[0] || 1), 0, 1) * 100}%`)
    }
    for (const [el, s, f] of [[chipA, a, fa], [chipB, b, fb]] as const) {
      if (!el.current || !s) continue
      say(el.current.querySelector('.now'), lapTime(atFraction(s.t, f)))
      if (s.speed) say(el.current.querySelector('.v'), kmh(atFraction(s.speed, f)))
    }
    if (!b) return
    const { d, is, text, first } = gapTold(a.t, b.t, fa, focus, level), p = pill.current
    if (p) {
      p.dataset.is = is
      say(p.querySelector('b'), text)
      say(p.querySelector('small'), first === null ? 'level' : `${first ? b.name : a.name} ahead`)
    }
    // Read out when it is asked for: the bar's own words.
    r?.setAttribute('aria-valuetext', `${Math.round(aim * 100)}% of the lap, ${names[focus]} ${gap(d)} s`)
    // How B's rate differs, a few times a second at the most: it is read, not watched.
    const tag = chipB.current?.querySelector('.r'), v = vb.current, t = performance.now()
    if (tag && t - now.painted > 250) {
      now.painted = t
      const x = v && va.current && !va.current.paused && !v.paused ? v.playbackRate / (va.current.playbackRate || 1) : 1
      say(tag, engine.current?.lock === 'place' && films && Math.abs(x - 1) >= 0.02 ? `${x.toFixed(2)}× to stay level` : '')
    }
  }, [films, names[0], names[1]])
  const painter = useRef(paint)
  painter.current = paint
  useLayoutEffect(paint)

  // ---- drawings: shown at rest at their place, and for a moment as play comes by ----
  const placeOf = (d: Drawing): number => {
    for (const l of d.layers) for (const s of [a, b]) if (s?.clip?.id === l.postId) return fractionAt(s.clip.t, l.clipS)
    return d.at
  }
  const placed = useMemo(() => drawings.map((d) => ({ d, at: placeOf(d) })).sort((x, y) => x.at - y.at), [drawings, a.clip, b?.clip])
  const [shownDrawing, showDrawing] = useState<Drawing | null>(null)
  const holding = useRef<{ timer: ReturnType<typeof setTimeout>; at: number } | null>(null)
  const release = () => { if (holding.current) { clearTimeout(holding.current.timer); holding.current = null; setHeld(false) } }
  const lapS = a.t[a.t.length - 1] ?? 1
  const passing = useRef((_was: number, _f: number) => {})
  passing.current = (was, f) => {
    const e = engine.current
    if (!placed.length || !e) return
    if (!e.playing || holding.current) return
    const hit = f > was && (f - was) * lapS < 0.5 ? placed.find((p) => p.at > was && p.at <= f && p.d.holdS > 0) : undefined
    if (!hit) { if (shownDrawing) showDrawing(null); return }
    holding.current = { at: hit.at, timer: setTimeout(() => { holding.current = null; setHeld(false); showDrawing(null); engine.current?.toggle() }, hit.d.holdS * 1000) }
    setHeld(true)
    showDrawing(hit.d)
    e.toggle()
  }
  const resting = () => {
    if (holding.current) return
    const e = engine.current, hit = e && !e.playing ? placed.find((p) => Math.abs(p.at - now.aim) * lapS < 0.03) : undefined
    if ((hit?.d ?? null) !== shownDrawing) showDrawing(hit?.d ?? null)
  }
  const rest = useRef(resting)
  rest.current = resting
  useEffect(() => rest.current(), [placed])     // one just drawn stays on the picture

  // ---- the engine: one for the clips there are ----
  const again = useRef(false)
  useLayoutEffect(() => {
    const e = new ElementEngine({ stage: stage.current!, a: a.clip, b: b?.clip ?? null, va: va.current, vb: vb.current, ta: a.t, tb: b?.t ?? a.t }, {
      moved: (f) => { const was = now.aim; now.aim = f; painter.current(); now.props.onPlace?.(f); passing.current(was, f) },
      aimed: (f) => { now.aim = f; painter.current(); rest.current() },
      shown: (i, f) => { now.seen[i] = f; painter.current() },
      playing: (on) => { setPlaying(on); now.props.onPlaying?.(on); if (on) return; if (holding.current) e.seek(holding.current.at); else rest.current() },
    })
    engine.current = e
    if (props.sync) props.sync.current = e
    applyLook(stage.current!, look)
    e.rate = rate
    e.sound = sound
    e.lock = lock
    e.loops = loop
    e.keep(partOf(span))
    e.seek(now.aim)
    // A film that comes while the lap plays joins it.
    if (again.current) { again.current = false; e.toggle() }
    return () => {
      release()
      again.current = e.playing
      for (const v of [va.current, vb.current]) if (e.playing) v?.pause()
      setPlaying(false)
      now.props.onPlaying?.(false)
      e.close()
      engine.current = null
      if (props.sync?.current === e) props.sync.current = null
    }
  }, [a.clip?.url, b?.clip?.url, a.t, b?.t])
  /** The whole lap is a stretch only when it goes round. */
  function partOf(w: Span): Span | null { return w[0] <= 0 && w[1] >= 1 ? (loop ? WHOLE : null) : w }
  useEffect(() => { const d = sheet.current; return d ? dragDown(d, { when: () => true, top: '.cmp-grab, h2', close: () => thrown(d, () => d.close()) }) : undefined }, [phone, !!b])
  useEffect(() => { if (engine.current) engine.current.rate = rate }, [rate])
  useEffect(() => { if (engine.current) engine.current.sound = sound }, [sound])
  useEffect(() => { if (engine.current) engine.current.lock = lock }, [lock])
  const was = useRef<Span>(WHOLE)
  useEffect(() => {
    const e = engine.current, moved = was.current[0] !== span[0] || was.current[1] !== span[1]
    was.current = span
    if (!e) return
    e.loops = loop
    e.keep(partOf(span))
    if (moved && partOf(span) && !(span[0] <= 0 && span[1] >= 1)) go(span[0])
    paint()
  }, [span[0], span[1], loop])
  useEffect(() => { const e = engine.current; if (e && props.at !== undefined && !e.playing && !holding.current && Math.abs(e.place - props.at) > 1e-9) e.seek(props.at) }, [props.at])
  useEffect(() => release, [])

  const go = (f: number) => { release(); engine.current?.seek(f); now.props.onPlace?.(f) }
  const toggle = () => { if (holding.current) return release(); engine.current?.toggle() }
  const step = (n: number) => { release(); engine.current?.step(n) }

  // ---- the look ----
  const put = (l: Partial<Look>) => { Object.assign(look, l); if (stage.current) applyLook(stage.current, look); now.props.onLook?.(look) }
  useLayoutEffect(() => { put({ view, wipeAxis: axis, ...(look.view === view ? {} : { pip: { ...look.pip, big: 0 as const } }) }) }, [view, axis, two])
  useLayoutEffect(() => {
    if (!props.look) return
    const { view: _, ...l } = props.look
    put(l)
    if (l.wipeAxis) setAxis(l.wipeAxis)
    if (l.zoom) setK(l.zoom.k)
  }, [props.look])
  const zoom = (z: Look['zoom']) => { put({ zoom: fit(z) }); if (look.zoom.k !== k) setK(look.zoom.k) }
  const zoomBy = (by: number) => zoom(zoomAt(look.zoom, look.zoom.k * by, 0.5, 0.5))
  const blink = (on: boolean) => { const s = stage.current; if (s) s.dataset.blink = on && OVER.includes(view) && films ? '1' : '' }
  const swap = () => { if (two && view !== 'wipe' && view !== 'ghost') put({ pip: { ...look.pip, big: look.pip.big ? 0 : 1 } }) }

  // ---- the finger and the mouse, on the pictures ----
  const hand = useRef<{ on: Map<number, [number, number]>; kind: null | 'pan' | 'scrub' | 'seam' | 'pip' | 'hold' | 'pinch' | 'gone'; x: number; y: number; from: number; zoom: Look['zoom']; small: boolean; hold: ReturnType<typeof setTimeout> | undefined; gap: number }>({ on: new Map(), kind: null, x: 0, y: 0, from: 0, zoom: LOOK.zoom, small: false, hold: undefined, gap: 1 }).current
  const picAt = (x: number, y: number) => {
    const all = [...stage.current!.querySelectorAll<HTMLElement>('.cmp-pic')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
    return all.sort((p, q) => p.r.width - q.r.width)[0] ?? null
  }
  const down = (e: PointerEvent) => {
    if (e.button || drawing || (e.target as Element).closest('button, input, a, .cmp-wiper, .cmp-slot')) return
    wake()
    hand.on.set(e.pointerId, [e.clientX, e.clientY])
    clearTimeout(hand.hold)
    const pic = picAt(e.clientX, e.clientY)
    if (hand.on.size === 2) {
      blink(false)
      const [p, q] = [...hand.on.values()] as [[number, number], [number, number]]
      Object.assign(hand, { kind: 'pinch', gap: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, zoom: look.zoom })
      return
    }
    Object.assign(hand, { kind: null, x: e.clientX, y: e.clientY, from: now.aim, zoom: look.zoom, small: view === 'pip' && !!pic && pic.r.width < stage.current!.clientWidth * 0.8 })
    if (e.pointerType !== 'mouse' && OVER.includes(view)) hand.hold = setTimeout(() => { if (hand.kind === null) { hand.kind = 'hold'; blink(true) } }, PRESS_MS)
  }
  const move = (e: PointerEvent) => {
    if (phone || full) wake()
    if (!hand.on.has(e.pointerId)) return
    hand.on.set(e.pointerId, [e.clientX, e.clientY])
    const box = stage.current!.getBoundingClientRect(), dx = e.clientX - hand.x, dy = e.clientY - hand.y
    if (hand.kind === 'pinch') {
      const [p, q] = [...hand.on.values()] as [[number, number], [number, number]]
      if (!q) return
      const pic = picAt(hand.x, hand.y)?.r ?? box, z = hand.zoom, to = zoomAt(z, (z.k * Math.hypot(p[0] - q[0], p[1] - q[1])) / hand.gap, (hand.x - pic.left) / pic.width, (hand.y - pic.top) / pic.height)
      return zoom({ ...to, x: to.x - ((p[0] + q[0]) / 2 - hand.x) / pic.width / to.k, y: to.y - ((p[1] + q[1]) / 2 - hand.y) / pic.height / to.k })
    }
    if (hand.kind === null) {
      if (Math.hypot(dx, dy) < SLIP) return
      clearTimeout(hand.hold)
      const seam = view === 'wipe' && Math.abs(axis === 'x' ? hand.x - box.left - look.wipe * box.width : hand.y - box.top - look.wipe * box.height) < SEAM_PX
      hand.kind = seam ? 'seam' : hand.small ? 'pip' : look.zoom.k > 1 ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'scrub' : 'gone'
      if (hand.kind !== 'gone') stage.current!.setPointerCapture(e.pointerId)
    }
    if (hand.kind === 'seam') put({ wipe: clamp(axis === 'x' ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height, 0, 1) })
    if (hand.kind === 'pan') {
      const pic = picAt(hand.x, hand.y)?.r ?? box
      zoom({ ...hand.zoom, x: hand.zoom.x - dx / pic.width / hand.zoom.k, y: hand.zoom.y - dy / pic.height / hand.zoom.k })
    }
    if (hand.kind === 'scrub') go(clamp(hand.from + (dx / box.width) * (span[1] - span[0]), span[0], span[1]))
    if (hand.kind === 'pip') { stage.current!.style.setProperty('--px', `${dx}px`); stage.current!.style.setProperty('--py', `${dy}px`); stage.current!.dataset.drag = '1' }
  }
  const up = (e: PointerEvent) => {
    if (!hand.on.delete(e.pointerId)) return
    clearTimeout(hand.hold)
    const kind = hand.kind, off = e.type === 'pointercancel'
    if (kind === 'pinch') { if (!hand.on.size) hand.kind = null; else hand.kind = 'gone'; return }
    if (hand.on.size) return
    hand.kind = null
    if (kind === 'hold') blink(false)
    if (kind === 'pip') {
      const box = stage.current!.getBoundingClientRect()
      for (const p of ['--px', '--py']) stage.current!.style.removeProperty(p)
      stage.current!.dataset.drag = ''
      put({ pip: { ...look.pip, corner: `${e.clientY < box.top + box.height / 2 ? 't' : 'b'}${e.clientX < box.left + box.width / 2 ? 'l' : 'r'}` as Look['pip']['corner'] } })
    }
    if (kind === null && !off) { if (hand.small) swap(); else toggle() }
  }
  // Not passive: a pinch on a trackpad would zoom the page.
  useEffect(() => {
    const el = stage.current!, wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey && look.zoom.k === 1 && !full) return
      e.preventDefault()
      const r = picAt(e.clientX, e.clientY)?.r ?? el.getBoundingClientRect()
      zoom(zoomAt(look.zoom, look.zoom.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025)), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [full, k])

  // ---- controls that leave while it plays ----
  const sleep = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const wake = () => { setIdle(false); clearTimeout(sleep.current); if (now.playing) sleep.current = setTimeout(() => setIdle(true), IDLE_MS) }
  useEffect(() => { wake(); return () => clearTimeout(sleep.current) }, [playing])

  // ---- full screen ----
  const enter = async () => {
    try {
      await root.current!.requestFullscreen({ navigationUI: 'hide' })
      setFull('native')
      if (phone) await (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => {})
    } catch { setFull('fixed') }   // iPhone: only a <video> alone may
  }
  const leave = () => { if (document.fullscreenElement === root.current && root.current) void document.exitFullscreen(); setFull(false) }
  useEffect(() => {
    const look = () => { if (!document.fullscreenElement) setFull((f) => (f === 'native' ? false : f)) }
    document.addEventListener('fullscreenchange', look)
    return () => document.removeEventListener('fullscreenchange', look)
  }, [])
  // The phone is laid on its side with the pictures in sight: they take the screen, and give it back upright.
  useEffect(() => {
    if (bare) return
    const r = stage.current!.getBoundingClientRect()
    if (lying && r.bottom > 40 && r.top < innerHeight - 40) setFull((f) => f || 'fixed')
    if (!lying) setFull((f) => (f === 'fixed' ? false : f))
  }, [lying])
  useEffect(() => {
    if (full !== 'fixed') return
    const s = document.documentElement.style, had = s.overflow
    s.overflow = 'hidden'
    return () => { s.overflow = had }
  }, [full])

  // ---- drawing ----
  const [Layer, setLayer] = useState<typeof import('./DrawLayer') | null>(null)
  const [drawing, setDrawing] = useState<{ pen: Pen; shapes: { on: 0 | 1; s: Shape }[] } | null>(null)
  const layer = () => (Layer ? Promise.resolve() : import('./DrawLayer').then((m) => setLayer(m)))
  useEffect(() => { if (drawings.length || props.show) void layer().catch(console.error) }, [drawings.length > 0 || !!props.show])
  const pencil = () => {
    if (!props.onSave || drawing) return
    release()
    if (engine.current?.playing) engine.current.toggle()
    layer().then(() => setDrawing({ pen: { tool: 'pen', ink: 'white' }, shapes: [] }), console.error)
  }
  const drawn = (): Drawing | null => {
    if (!drawing) return null
    const layers = ([a, b] as const).flatMap((s, i) => {
      const shapes = drawing.shapes.filter((x) => x.on === i).map((x) => x.s)
      return s?.clip && shapes.length ? [{ postId: s.clip.id, clipS: Math.round(atFraction(s.clip.t, now.seen[i]!) * 1e4) / 1e4, shapes }] : []
    })
    return layers.length ? { v: 1, at: now.aim, layers, holdS: HOLD_S } : null
  }
  const save = (text: string) => {
    const d = drawn()
    setDrawing(null)
    if (d) props.onSave?.(d, text)
  }
  useEffect(() => { props.onDrawing?.(drawn()) }, [drawing?.shapes])
  const glass = (i: 0 | 1, s: PlayerSide) => {
    if (!Layer || !s.clip) return null
    const mine = drawing?.shapes.filter((x) => x.on === i).map((x) => x.s) ?? [], theirs = (props.show === undefined ? shownDrawing : props.show)?.layers.filter((l) => l.postId === s.clip!.id).flatMap((l) => l.shapes)
    if (!drawing && !theirs?.length) return null
    const pane = a.clip ? a.clip.width / a.clip.height : s.clip.width / s.clip.height, own = s.clip.width / s.clip.height, w = Math.min(1, own / pane), h = Math.min(1, pane / own)
    return <Layer.Glass shapes={drawing ? mine : theirs!} pen={drawing?.pen ?? null} name={s.name} box={{ x: (1 - w) / 2, y: (1 - h) / 2, w, h }} onShape={(x) => setDrawing((d) => d && { ...d, shapes: [...d.shapes, { on: i, s: x }] })} />
  }

  // ---- keys ----
  const wholeSpan = span[0] <= 0 && span[1] >= 1
  const nextRate = (by: 1 | -1) => setRate(RATES[clamp(RATES.indexOf(rate as 1) - by, 0, RATES.length - 1)]!)
  const nextSound = () => setSound(sound === 'off' ? (a.clip ? 'a' : 'b') : sound === 'a' && b?.clip ? 'b' : 'off')
  const turnLock = () => setLock(lock === 'place' ? 'moment' : 'place')
  const pickMark = (m: Mark | undefined) => setSpan(m ? [m.from, m.to] : WHOLE)
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.defaultPrevented || e.isComposing || bare || el.closest?.('dialog') || (el.matches?.('input:not([type=range]), textarea, select, [contenteditable]'))) return
    if (e.metaKey || e.ctrlKey) return
    const { code } = e, digit = /^Digit(\d)$/.exec(code)?.[1]
    const pan = (x: number, y: number) => zoom({ ...look.zoom, x: look.zoom.x + (x * 0.1) / look.zoom.k, y: look.zoom.y + (y * 0.1) / look.zoom.k })
    const act = ((): (() => void) | undefined => {
      if (e.key === ' ') return el.closest?.('button, a, [role=button]') ? undefined : toggle
      if (e.key === 'Escape') return drawing ? () => setDrawing(null) : full === 'fixed' ? leave : undefined
      if (drawing) return
      if (e.altKey) return ({ ArrowLeft: () => pan(-1, 0), ArrowRight: () => pan(1, 0), ArrowUp: () => pan(0, -1), ArrowDown: () => pan(0, 1) } as Record<string, () => void>)[e.key]
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const n = e.key === 'ArrowLeft' ? -1 : 1
        return e.shiftKey ? () => go(clamp(now.aim + n / 100, span[0], span[1])) : () => step(n)
      }
      if (digit && e.shiftKey) { const v = VIEWS[Number(digit) - 1]; return v && films ? () => setView(v[0]) : undefined }
      if (digit && marks.length) return digit === '0' ? () => pickMark(undefined) : marks[Number(digit) - 1] ? () => pickMark(marks[Number(digit) - 1]) : undefined
      return ({
        k: toggle, ',': () => step(-1), '.': () => step(1), '[': () => nextRate(-1), ']': () => nextRate(1), l: () => setLoop(!loop), s: films ? turnLock : undefined, v: swap,
        m: nextSound, f: () => (full ? leave() : void enter()), b: () => blink(true), x: () => setAxis(axis === 'x' ? 'y' : 'x'), d: pencil, '+': () => zoomBy(1.5), '=': () => zoomBy(1.5), '-': () => zoomBy(1 / 1.5),
        w: films ? () => setView(VIEWS[(VIEWS.findIndex(([v]) => v === view) + 1) % VIEWS.length]![0]) : undefined,
      } as Record<string, (() => void) | undefined>)[e.key.toLowerCase()]
    })()
    if (!act) return
    e.preventDefault()
    wake()
    if (!e.repeat || /Arrow|[,.]/.test(e.key)) act()
  }
  const keys = useRef(key)
  keys.current = key
  useEffect(() => {
    // A social page keeps its keys to itself (social/nav.ts).
    const at: EventTarget = props.hotkeys ? root.current!.closest('#social') ?? window : root.current!, press = (e: Event) => keys.current(e as KeyboardEvent)
    const lift = (e: Event) => { if ((e as KeyboardEvent).key.toLowerCase() === 'b') blink(false) }, off = new AbortController()
    at.addEventListener('keydown', press, { signal: off.signal })
    window.addEventListener('keyup', lift, { signal: off.signal })
    window.addEventListener('blur', () => blink(false), { signal: off.signal })
    return () => off.abort()
  }, [props.hotkeys, view, films])

  // ---- the page ----
  /** Who was quicker through the stretch it keeps to, and by how much. */
  const through = !b || wholeSpan ? 0 : props.part ? -props.part.d : atFraction(a.t, span[1]) - atFraction(a.t, span[0]) - atFraction(b.t, span[1]) + atFraction(b.t, span[0])
  const quicker = 1000 * Math.abs(through) < (props.levelHere ?? 150) ? null : through < 0 ? 0 : 1
  const numbers = props.numbers ?? [1, 2]
  const chip = (i: 0 | 1, s: PlayerSide, ref: MutableRef<HTMLDivElement | null>) => (
    <div ref={ref} class="cmp-chip">
      <b><i aria-hidden="true">{numbers[i]}</i>{s.name}</b>
      <span class="now" />
      {s.speed ? <span class="cmp-v"><span class="v" /> {U.speed}</span> : null}
      {quicker === i ? <span class="cmp-won"><Ico is="check" />{Math.abs(through).toFixed(3)} s quicker {props.part ? `${/ to /.test(props.part.name) ? '' : 'in '}${props.part.name}` : 'here'}</span> : null}
      {i ? <span class="r" /> : null}
    </div>
  )
  const picture = (i: 0 | 1, s: PlayerSide | null, el: FilmRef, ref: MutableRef<HTMLDivElement | null>) => {
    const what = has[i]
    if (!what || !s) return null
    return (
      <figure key={i} class={`cmp-pic ${i ? 'b' : 'a'} soc-pane`}>
        {s.clip ? <Film key={s.clip.url} clip={s.clip} name={s.name} el={el}>{glass(i, s)}</Film> : <div class={s.empty ? 'cmp-empty' : 'cmp-slot'}>{s.empty ?? props.fallback}</div>}
        {chip(i, s, ref)}
      </figure>
    )
  }
  const button = (is: Sign, label: string, on: () => void, more: { pressed?: boolean; disabled?: boolean; tag?: string; ink?: string } = {}) => (
    <button type="button" class="cmp-b" aria-label={label} title={label} aria-pressed={more.pressed} disabled={more.disabled} data-ink={more.ink} onClick={on}><Ico is={is} />{more.tag ? <sup>{more.tag}</sup> : null}</button>
  )
  const seg = <T extends string | number>(label: string, all: readonly (readonly [T, string, Sign?])[], is: T, on: (v: T) => void) => (
    <div class="cmp-seg" role="group" aria-label={label}>
      {all.map(([v, name, sign]) => <button key={v} type="button" title={sign ? name : undefined} aria-pressed={v === is} onClick={() => on(v)}>{sign ? <Ico is={sign} /> : null}{name}</button>)}
    </div>
  )
  const LOCKS = [['place', 'Same place'], ['moment', 'Same start']] as const
  const views = films ? seg('View', VIEWS.map(([v, n]) => [v, n, v] as const), view as (typeof VIEWS)[number][0], setView) : two ? seg('View', VIEWS.filter(([v]) => v === 'side' || v === 'stack' || v === 'pip').map(([v, n]) => [v, n, v] as const), view as 'side', setView) : null
  const tune = !two ? null : view === 'ghost' && films ? (
    <div class="cmp-tune">
      <label><span>{names[0]}</span><input type="range" min="0" max="1" step="0.01" defaultValue={String(look.mix)} aria-label={`Mix: ${names[0]} to ${names[1]}`} onKeyDown={(e) => { if (e.key.startsWith('Arrow')) e.stopPropagation() }} onInput={(e) => put({ mix: Number(e.currentTarget.value) })} /><span>{names[1]}</span></label>
      <button type="button" class="cmp-t" title="Key B" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); blink(true) }} onPointerUp={() => blink(false)} onPointerCancel={() => blink(false)}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); blink(true) } }} onKeyUp={() => blink(false)} onContextMenu={(e) => e.preventDefault()}>Hold for {names[1]}</button>
    </div>
  ) : view === 'wipe' && films ? (
    <div class="cmp-tune"><button type="button" class="cmp-t" onClick={() => setAxis(axis === 'x' ? 'y' : 'x')}><Ico is="turn" />Turn</button><button type="button" class="cmp-t" onClick={() => { put({ wipe: 0.5 }); stage.current?.querySelector('.cmp-wiper')?.setAttribute('aria-valuenow', '50') }}>Centre</button></div>
  ) : view !== 'wipe' && view !== 'ghost' && !phone ? <div class="cmp-tune"><button type="button" class="cmp-t" title="Key V" onClick={swap}><Ico is="swap" />Swap</button></div> : null
  const zooms = (
    <div class="cmp-zoom" role="group" aria-label="Zoom">
      {button('minus', 'Zoom out', () => zoomBy(1 / 1.5), { disabled: k <= 1 })}
      <button type="button" class="cmp-t" aria-label={`Zoom ${k.toFixed(1)} times; back to 1`} disabled={k <= 1} onClick={() => zoom(LOOK.zoom)}>{k.toFixed(1)}×</button>
      {button('plus', 'Zoom in', () => zoomBy(1.5), { disabled: k >= 4 })}
    </div>
  )
  const ratio = (a.clip ?? b?.clip) ? (a.clip ?? b!.clip!).width / (a.clip ?? b!.clip!).height : 16 / 9
  useLayoutEffect(() => { stage.current!.style.setProperty('--ar', String(ratio)) }, [ratio])
  const allPins = useMemo((): Pin[] => [...pins, ...placed.map(({ at }, i) => ({ id: `drawing-${i}`, at, label: `Drawing ${i + 1}`, kind: 'drawing' as const }))], [pins, placed])
  const on = playing || held
  const film = !!(a.clip || b?.clip)
  return (
    <div ref={root} class="cmp" tabIndex={-1} role="group" aria-label={b ? `${names[0]} and ${names[1]}, compared` : `${names[0]}'s lap`} data-full={full || undefined} data-phone={phone || undefined} data-bare={bare || undefined}
      data-idle={(idle && playing && !drawing) || undefined} data-on={on || undefined} onPointerMove={full ? wake : undefined} onFocusIn={() => wake()}>
      {bare ? null : <div class="cmp-top">{phone ? null : views}{tune}<span class="cmp-gap" />{phone ? null : zooms}{props.actions}</div>}
      <div class="cmp-view">
        <div ref={stage} class="cmp-stage" data-n={two ? 2 : 1} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {picture(0, a, va, chipA)}
          {picture(1, b, vb, chipB)}
          {two && films && view === 'wipe' ? <Wipe axis={axis} at={() => look.wipe} onAt={(wipe) => put({ wipe })} names={names} /> : null}
          {b ? <div ref={pill} class="cmp-delta"><i aria-hidden="true" /><b /><small /></div> : null}
          {props.sameCamera === false && films && (view === 'wipe' || view === 'ghost') ? <span class="cmp-note">Different cameras</span> : null}
          {held ? <span class="cmp-held"><Ico is="pause" />Held</span> : null}
          {on || drawing || (!phone && !bare) ? null : <span class="cmp-big" aria-hidden="true"><Ico is="play" /></span>}
        </div>
      </div>
      {bare ? null : (
        <div class="cmp-bar">
          <Scrubber root={bar} input={range} span={span} marks={marks} pins={allPins} ta={focus && b ? b.t : a.t} tb={b ? (focus ? a.t : b.t) : null} level={level} disabled={false}
            label={b ? 'Place on the lap, both videos' : 'Place on the lap'} onAt={go} onPin={(p) => { go(p.at); if (p.kind !== 'drawing') props.onPin?.(p) }} />
          {drawing && Layer ? (
            <Layer.DrawTools pen={drawing.pen} onPen={(pen) => setDrawing({ ...drawing, pen })} names={[names[0], names[1] || '2']} count={drawing.shapes.length} onUndo={() => setDrawing({ ...drawing, shapes: drawing.shapes.slice(0, -1) })}
              onClear={() => setDrawing({ ...drawing, shapes: [] })} onCancel={() => setDrawing(null)} onSave={save} />
          ) : (
            <div class="cmp-controls">
              {button('back', 'One frame back', () => step(-1))}
              <button type="button" class="cmp-b cmp-play" aria-label={on ? 'Pause' : 'Play'} title={on ? 'Pause' : 'Play'} onClick={toggle}><Ico is={on ? 'pause' : 'play'} /></button>
              {button('on', 'One frame on', () => step(1))}
              {phone ? <button type="button" class="cmp-b cmp-rate" aria-label={`Playback speed ${rate}`} onClick={() => setRate(RATES[(RATES.indexOf(rate as 1) + 1) % RATES.length]!)}>{RATE[rate] ?? `${rate}×`}</button>
                : seg('Playback speed', RATES.map((r) => [r, RATE[r]!] as const), rate as 1, setRate)}
              {button('loop', 'Loop', () => setLoop(!loop), { pressed: loop })}
              {!phone && films ? seg('Lock', LOCKS, lock, setLock) : null}
              <span class="cmp-gap" />
              {!phone && props.onSave && film ? button('draw', 'Draw on the picture', pencil) : null}
              {phone && two ? button(view as Sign, 'View and options', () => sheet.current?.showModal()) : null}
              {film ? button(sound === 'off' ? 'off' : 'sound', `Sound: ${sound === 'off' ? 'off' : sound === 'a' ? names[0] : names[1]}`, nextSound, { tag: sound === 'off' ? undefined : String(numbers[sound === 'a' ? 0 : 1]), ink: sound }) : null}
              {button(full ? 'small' : 'full', full ? 'Leave full screen' : 'Full screen', () => (full ? leave() : void enter()))}
            </div>
          )}
        </div>
      )}
      {marks.length && !bare && !drawing ? (
        <div class="cmp-parts" role="group" aria-label="Part of the lap">
          <button type="button" aria-pressed={wholeSpan} onClick={() => pickMark(undefined)}>Whole lap</button>
          {marks.map((m) => <button key={m.name} type="button" aria-pressed={Math.abs(m.from - span[0]) < 1e-6 && Math.abs(m.to - span[1]) < 1e-6} onClick={() => pickMark(m)}>{m.name}</button>)}
        </div>
      ) : null}
      {phone && two ? (
        <dialog ref={sheet} class="cmp-sheet" aria-label="View" onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
          <div>
            <i class="cmp-grab" aria-hidden="true" />
            <h2>View</h2>
            <div class="cmp-tiles">
              {VIEWS.filter(([v]) => films || !['wipe', 'ghost'].includes(v)).map(([v, name]) => (
                <button key={v} type="button" aria-pressed={v === view} onClick={() => { setView(v); sheet.current?.close() }}><span class="cmp-tile" data-view={v} aria-hidden="true"><i /><i /></span>{name}</button>
              ))}
            </div>
            {films ? <div class="cmp-line"><span>Videos</span>{seg('Lock', LOCKS, lock, setLock)}</div> : null}
            <div class="cmp-line"><span>Zoom</span>{zooms}</div>
            {view !== 'wipe' && view !== 'ghost' ? <div class="cmp-line"><span>Swap the pictures</span>{button('swap', 'Swap the pictures', swap)}</div> : null}
            {props.onSave && film ? <button type="button" class="cmp-t wide" onClick={() => { sheet.current?.close(); pencil() }}><Ico is="draw" />Draw on the picture</button> : null}
          </div>
        </dialog>
      ) : null}
    </div>
  )
}
