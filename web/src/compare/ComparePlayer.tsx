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
//   level        Under this many seconds the gap is grey and nobody is ahead: compare/level.ts lapLevel between people, ownLevel within one recording.
//   chrome       'full', or 'bare': pictures, names and gap alone, for a story or a card. A tap still plays.
//   hotkeys      True: the keys work anywhere on the page (one player to a page), else with the focus in the player.
//   finish       True: at the line of the whole lap both stand, with who was first, until somebody presses.
//   sameCamera   False: Wipe and Ghost offer to line the pictures up; on a phone the button under them does.
//   drawings     Shown at their place, for `holdS` while it plays. onSave: turns the pencil on; gets the drawing and the words typed.
//   actions      Your own buttons, at the end of the row of views.
//   picture      Turns "Save a picture" on: the track's name, and whose lap is a sample driver's. A mark's `stops` are the places of a corner to
//                freeze at (brake point, apex, exit), each with what was measured there of either lap.
//   look, onLook, show, onDrawing   For a talk over the pictures (web/src/talk): the look (seam, mix, zoom, view) out at each change, and
//                back in; what is being drawn, shape by shape, null when the pencil is put down; and a drawing to show now, wherever play is.
//
// Keys: Space K play · ← → , . one frame · Shift+← → 1 % · < > corner · G the corner's next stop · [ ] speed · L loop · S same place / race · E even pace ·
// V swap · M sound · F full screen · B held: B alone · W next view, Shift+1-5 a view · X turns the seam · A line up · + - zoom, Alt+arrows pan, U each its own ·
// C save a picture · D draw · Esc. Lining up: arrows, + - size, [ ] turn (Shift: more), G ghost or difference, P two points, 0 reset, Enter, Esc.
//
// What moves at each frame (clocks, gap, playhead) is written straight into the page; this component renders on a press only.

import { focusBack } from '../kit/back'
import { TEXT } from '../kit/textSize'
import { ofName } from './names'
import { inWords } from '../kit/inWords'
import { dragDown, thrown } from '../kit/drag'
import type { ComponentChildren } from 'preact'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRef } from 'preact/hooks'
import { U, gap, kmh, lapTime } from '../app/format'
import { atFraction, fractionAt } from '../social/maths'
import { EVEN_MAX, paceRatio } from '../social/pairSync'
import { Ico, type Sign } from './ComparePlayerIcons'
import type { Pen } from './DrawLayer'
import type { Nudge, Points } from './LineUp'
import { PLAIN, fitTwo, held as heldTo, isPlain, keepAlign, keptAlign } from './pictureAlign'
import { HOLD_S, type Drawing, type Shape } from './drawing'
import { type Told, gapTold } from './gapTold'
import { isWay } from './spread'
import { filmOf } from './names'
import { LAID, LOOK, OVER, applyLook, clamp, fit, seenOf, zoomAt } from './cssCompositor'
import { ElementEngine } from './elementEngine'
import { useFilm } from '../video/reels'
import { SeamFilm, type FilmRef, type Film as Playing } from '../video/seam'
import { Scrubber } from './Scrubber'
import { type Align, type CompareClip, type CompareEngine, type Lock, type Look, type Span, type View } from './types'
import { Later } from '../social/ui'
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
  /** What is there is the lap driven on a map (DriveMap.tsx), which can be drawn on as a film can (WEB-290): what it is called in a drawing, and
   *  how to have it keep still for one. */
  map?: { id: string; held: (on: boolean) => void }
}
/** A corner: its short name ("C4"), where its tick stands, and its stretch. */
export interface Mark { name: string; at: number; from: number; to: number; stops?: readonly Stop[] }
/** A place in it to freeze both at: "Brake", "Apex", "Exit", and what was measured there of either lap, '' for nothing. */
export interface Stop { name: string; at: number; says: readonly [string, string] }
export interface Pin { id: string; at: number; label: string; kind?: 'comment' | 'drawing' }
export type Sound = 'off' | 'a' | 'b'
export interface ComparePlayerProps {
  a: PlayerSide; b: PlayerSide | null; fallback?: ComponentChildren
  at?: number; onPlace?: (f: number) => void; onPlaying?: (on: boolean) => void
  sync?: MutableRef<CompareEngine | null>
  window?: Span; onWindow?: (w: Span) => void; /** Where it begins in a new one; not said: at its start. */ begins?: (w: Span) => number
  /** A corner's name under the films plays the corner: where that begins before it (SRV-102). */ names?: boolean
  /** Under this many ms the two are level through the window (spread.ts stretchLevel). Not said: as in a slow corner. */ levelHere?: number
  /** The part that is chosen, where the stretch played is longer than it: what is said is the part's own, as in the list beside it. d: b less a, s. */ part?: { name: string; d: number } | null
  /** At the line of the whole lap it stands and says who was first. */ finish?: boolean
  marks?: readonly Mark[]; pins?: readonly Pin[]; onPin?: (p: Pin) => void
  view?: View; onView?: (v: View) => void
  lock?: Lock; onLock?: (l: Lock) => void
  rate?: number; onRate?: (r: number) => void
  loop?: boolean; onLoop?: (on: boolean) => void
  sound?: Sound; onSound?: (s: Sound) => void
  focus?: 0 | 1; /** Asked of everybody (SRV-59): a player told nothing called laps apart that the page beside it called level. */ level: number; chrome?: 'full' | 'bare'; hotkeys?: boolean; sameCamera?: boolean
  drawings?: readonly Drawing[]; onSave?: (d: Drawing, text: string) => void
  look?: Partial<Look>; onLook?: (l: Look) => void; show?: Drawing | null; onDrawing?: (d: Drawing | null) => void
  actions?: ComponentChildren
  /** On a phone, right under the bar: one line on the corner that is shown (Why.tsx, WEB-334). */
  why?: ComponentChildren
  /** The pencil for whoever records a talk: called, it is taken up or put down; onPen: which of the two. */
  pencil?: MutableRef<(() => void) | null>; onPen?: (on: boolean) => void
  /** The marks at which every lap can be seen at its own brake point (OwnBrakes.tsx), and what opens that. */
  own?: { at: readonly string[]; open: (mark: string) => void }
  picture?: { track: string; sample: readonly [boolean, boolean] }
  /** Gets the way to save one, for a button of the page's own; null: no film. */
  shoot?: { current: (() => void) | null }
  /** What the two are called on the page round it; a place in a list from 1. */
  numbers?: readonly [number, number]
  /** More laps on the stage, up to four in all (Grid.tsx, WEB-271): each a `.cmp-pic`, two by two; on a phone one is large, the others
   *  in a row under it. `panes` null: they are not on it, and can be put there. */
  more?: { laps: number; panes: ComponentChildren; turn: () => void }
  /** Room for one line of controls and no more (WEB-272): what is used less is behind "More". 'tall': the stops of a corner stand over the pictures. */
  compact?: 'tall' | 'wide'
  /** The row over the pictures is not shown: what moves the seam and the small picture stands under them (SRV-95). */
  pinned?: boolean
}

const seam = () => import('./Wipe'), waits = () => import('./Still')
const VIEWS = [['side', 'Side'], ['stack', 'Stack'], ['wipe', 'Wipe'], ['ghost', 'Ghost'], ['pip', 'PiP']] as const satisfies readonly (readonly [View & Sign, string])[]
const RATES = [1, 0.5, 0.25] as const, RATE = { 1: '1×', 0.5: '½×', 0.25: '¼×' } as Record<number, string>
const TOLD: Record<string, string> = { place: 'Both at the same place on the track, as near as GPS can tell', moment: 'Both start at once, at real speed: the quicker pulls away' }
const WHOLE: Span = [0, 1], NONE: readonly never[] = []
const KEPT = 'pacer.compare.view'
/** So far from where it is to be a film is on its way there. */
/** Where the second lap is told of: at the first one's place, whose gap it is, also while its own is a picture or two behind: of one that is far behind it is told of the place that was asked for. By each film's own picture the clocks were 0.247 s apart over "0.229 s", also in the picture that is saved (SRV-104.37). */
const beside = (e: ElementEngine | null, b: PlayerSide | null, fa: number, fb: number): number => (b && e?.lock !== 'moment' ? fa : fb)
const AWAY_S = 0.4, LINE_S = 0.12 /* so near to the line it is over */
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
/** Into the text that is there: with `textContent` a new one came each frame, and the page looked through its styles for it (SRV-45). */
const say = (el: Element | null | undefined, s: string) => { const t = el?.firstChild; if (t && t === el!.lastChild && t.nodeType === 3) { if ((t as Text).data !== s) (t as Text).data = s } else if (el && el.textContent !== s) el.textContent = s }
const keptView = (): View | null => { try { const v = localStorage.getItem(KEPT); return VIEWS.some(([k]) => k === v) ? (v as View) : null } catch { return null } }

/** One <video>, or two for a lap that runs over into the next file; they let go of the decoder and the file as they leave the page. */
function Film(props: { clip: CompareClip; name: string; el: FilmRef; onBad: () => void; children?: ComponentChildren }) {
  const { el, clip } = props, { next } = clip, one = useRef<HTMLVideoElement>(null), two = useRef<HTMLVideoElement>(null), src = useFilm(clip.url, one)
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
    <div class="cmp-film">
      <div class="cmp-laid">
        <video disableRemotePlayback ref={one} src={src} poster={clip.poster} preload="auto" muted playsInline disablePictureInPicture aria-label={label} onError={props.onBad} />
        {next ? <video disableRemotePlayback class="off" ref={two} src={next.url} preload="auto" muted playsInline disablePictureInPicture aria-hidden="true" onError={props.onBad} /> : null}
        {props.children}
      </div>
    </div>
  )
}

export default function ComparePlayer(props: ComparePlayerProps) {
  // A film that cannot be played is a lap without one: the other goes on, and it can be tried again.
  const [dead, setDead] = useState<readonly string[]>(NONE), [gone, setGone] = useState<readonly string[]>(NONE)
  // One that was taken away, or is not shared any more, is not there at a second try either: asked once, of a server alone.  A sample's film while it is drawn (video/reels.ts) is on none, and `reel:` could only be refused.
  const bad = (url: string) => { setDead((d) => (d.includes(url) ? d : [...d, url])); if (!/^(blob|data|reel):/.test(url)) void fetch(url.split('#')[0]!, { headers: { Range: 'bytes=0-0' } }).then((r) => { void r.body?.cancel(); if ([403, 404, 410].includes(r.status)) setGone((g) => [...g, url]) }, () => {}) }
  const well = (s: PlayerSide): PlayerSide => (s.clip && dead.includes(s.clip.url) ? { ...s, clip: null, empty: <div class="cmp-bad" role="alert">{gone.includes(s.clip.url) ? <p>{filmOf(s.name)} is gone.</p> : <><p>{s.name === 'You' ? 'Your' : `${s.name}'s`} video can't be played</p><button type="button" class="cmp-t" onClick={() => setDead((d) => d.filter((u) => u !== s.clip!.url))}><Ico is="undo" />Try again</button></>}</div> } : s)
  const a = useMemo(() => well(props.a), [props.a, dead, gone]), b = useMemo(() => props.b && well(props.b), [props.b, dead, gone])
  const { marks = NONE, pins = NONE, focus = 0, level, chrome = 'full', drawings = NONE } = props
  const phone = useQuery(PHONE), lying = useQuery(LYING), bare = chrome === 'bare', compact = phone || bare ? undefined : props.compact
  const [picked, setView] = useOwn<View | null>(props.view, keptView, (v) => { if (v) { try { localStorage.setItem(KEPT, v) } catch { /* no storage */ } props.onView?.(v) } })
  const [lock, setLock] = useOwn<Lock>(props.lock, 'place', props.onLock)
  const [rate, setRate] = useOwn<number>(props.rate, 1, props.onRate)
  const [loop, setLoop] = useOwn<boolean>(props.loop, true, props.onLoop)
  const [sound, setSound] = useOwn<Sound>(props.sound, 'off', props.onSound)
  const [span, setSpan] = useOwn<Span>(props.window, WHOLE, props.onWindow)
  const [playing, setPlaying] = useState(false), [held, setHeld] = useState(false)
  const [idle, setIdle] = useState(false), [large, setLarge] = useState(0)
  const [full, setFull] = useState<false | 'native' | 'fixed'>(false)
  const [axis, setAxis] = useState<'x' | 'y'>('x'), [k, setK] = useState(1), [own, setOwn] = useState(false), [even, setEven] = useState(false), [, drawn] = useState(0)
  const sheet = useRef<HTMLDialogElement>(null), [Options, setOptions] = useState<typeof import('./PlayerSheet').default | null>(null)
  // Its file comes with the player's: pressed while two films took the line, it was 2 s in coming (SRV-92).
  useEffect(() => { if (matchMedia(PHONE).matches) void import('./PlayerSheet').catch(() => {}) }, [])
  const options = () => void (Options ? Promise.resolve() : import('./PlayerSheet').then((m) => setOptions(() => m.default))).then(() => { const d = sheet.current; if (!d || d.open) return; d.showModal(); history.pushState({ ...(history.state as object | null), sheet: true }, '') }, console.error)
  // A phone's Back closes it: it closed the whole comparison (SRV-101). It has an entry of its own in the history, which goes with it.
  useEffect(() => { const back = () => { if (sheet.current?.open) sheet.current.close() }; addEventListener('popstate', back); return () => removeEventListener('popstate', back) }, [])
  const shut = () => { if ((history.state as { sheet?: true } | null)?.sheet) history.back() }

  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null), range = useRef<HTMLInputElement>(null)
  const va = useRef<Playing | null>(null), vb = useRef<Playing | null>(null)
  const chipA = useRef<HTMLDivElement>(null), chipB = useRef<HTMLDivElement>(null), pill = useRef<HTMLDivElement>(null)
  const engine = useRef<ElementEngine | null>(null)
  const look = useRef<Look>({ ...LOOK }).current   // written by put(), never rendered from but for `k`

  // Which panes there are: a video, what stands for it, or nothing.
  const pane = (s: PlayerSide | null): 'film' | 'slot' | null => (!s ? null : s.clip ? 'film' : s.empty || props.fallback ? 'slot' : null)
  const has = [pane(a) ?? (b?.clip ? null : 'slot'), pane(b)] as const
  const two = !!has[0] && !!has[1], grid = two && props.more?.panes ? props.more.laps : 0, films = has[0] === 'film' && has[1] === 'film'
  const wanted: View = picked ?? (phone ? (lying ? 'pip' : 'stack') : 'side')
  const view: View = grid ? 'side' : !two || films || !OVER.includes(wanted) || wanted === 'pip' ? wanted : phone ? 'stack' : 'side'
  const names = [a.name, b?.name ?? ''] as const
  // While the pictures are lined up they lie over each other, whatever the view.
  const [lining, setLining] = useState<{ was: Align; how: 'ghost' | 'diff'; points: Points | null } | null>(null)
  const shownView: View = lining ? (lining.points ? 'ghost' : lining.how) : view
  /** Somewhere the second would have to run at more than twice the speed: only then is there a choice of pace. */
  const talking = !!props.onDrawing
  const uneven = useMemo(() => !!b && films && a.t.some((_, i) => paceRatio(a.t, b.t, i / (a.t.length - 1)) > EVEN_MAX), [a.t, b?.t, films]) && !talking

  // ---- what is painted at each frame ----
  const now = useRef({ props, a, b, span, playing, aim: props.at ?? span[0], seen: [props.at ?? span[0], props.at ?? span[0]] as [number, number], painted: 0 }).current
  Object.assign(now, { props, a, b, span, playing })
  const paint = useCallback(() => {
    // A film on its way to a place still shows the one before: what is said over it is of the place that was asked for (SRV-104.24).
    const { a, b, aim, span } = now, away = (s: PlayerSide | null, f: number): boolean => !!s && Math.abs(atFraction(s.t, f) - atFraction(s.t, aim)) > AWAY_S, fa = away(a, now.seen[0]) ? aim : now.seen[0], fb = engine.current?.lock !== 'moment' && away(b, now.seen[1]) /* started together the second is elsewhere */ ? aim : beside(engine.current, b, fa, now.seen[1]), focus = now.props.focus ?? 0, level = now.props.level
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
    const { d, is, text, first } = gapTold(a.t, b.t, fa, focus, level), p = pill.current, { part } = now.props
    if (p) {
      // With a part chosen, what that comes to, however far it has played: the gap over the lap so far was read as the corner's by twelve of fourteen, and stands under it, smaller (SRV-82, SRV-104.45).
      const all = part ? (focus ? part.d : -part.d) : null, even = all !== null && 1000 * Math.abs(all) < (now.props.levelHere ?? 150)
      p.toggleAttribute('data-part', all !== null)
      p.dataset.is = all === null ? is : even ? 'level' : all < 0 ? 'ahead' : 'behind'
      // A name and no sign (SRV-97.6): "−0.693" over "Ivo ahead" was read twice, and "+0.317" over "You ahead" as a loss.
      say(p.querySelector('b'), `${(all === null ? text : gap(all)).replace(/^[+−]/, '')} s`)
      say(p.querySelector('small'), all !== null ? `${even ? '' : `${(all < 0) === (focus === 1) ? b.name : a.name} quicker `}${isWay(part!.name) ? '' : 'in '}${part!.name}${even ? ', too close to tell' : ''}` : first === null ? (text === '0.000' ? 'so far' : 'level so far') : `${first ? b.name : a.name} ahead on the lap so far`)
      say(p.querySelector('i'), all === null ? '' : first === null ? 'The lap so far: level' : `The lap so far: ${first ? b.name : a.name}, ${text.replace(/^[+−]/, '')} s`)   /* a corner's own stands right under it on a phone, or beside it: seven of seven read the two as one (SRV-97.7) */   // by here, that is: read as who was quicker over the lap, beside another figure for that (SRV-104.17)
    }
    // Read out when it is asked for: the bar's own words.
    const on = now.props.marks?.find((m) => aim >= m.from && aim <= m.to)
    inWords(r, `${on ? `${on.name}, ` : ''}${Math.round(aim * 100)}% of the lap, ${names[focus]} ${gap(d)} s`)
    // How B's rate differs, a few times a second at the most: it is read, not watched.
    const tag = chipB.current?.querySelector('.r'), v = vb.current, t = performance.now(), slowed = chipA.current?.querySelector('.r')
    if (tag && t - now.painted > 250) {
      now.painted = t
      // Slowed for the other's sake: its clock is then not the lap's own pace, and says so.
      const pace = va.current && !va.current.paused && engine.current ? va.current.playbackRate / engine.current.rate : 1
      if (slowed) say(slowed, pace > 0.05 && pace < 0.98 ? `${pace.toFixed(2)}×, slower than real time` : '')
      const x = v && va.current && !va.current.paused && !v.paused ? v.playbackRate / (va.current.playbackRate || 1) : 1
      say(tag, engine.current?.lock === 'place' && films && x > 0.05 /* at 0 it waits */ && Math.abs(x - 1) >= 0.02 ? `${x.toFixed(2)}× to stay level` : '')
    }
  }, [films, names[0], names[1]])
  const painter = useRef(paint)
  painter.current = paint
  useLayoutEffect(paint)

  // ---- drawings: shown at rest at their place, and for a moment as play comes by ----
  const placeOf = (d: Drawing): number => {
    for (const l of d.layers) for (const s of [a, b]) { if (s?.clip?.id === l.postId) return fractionAt(s.clip.t, l.clipS); if (s?.map?.id === l.postId) return fractionAt(s.t, l.clipS) }
    return d.at
  }
  const placed = useMemo(() => drawings.map((d) => ({ d, at: placeOf(d) })).sort((x, y) => x.at - y.at), [drawings, a.clip, b?.clip])
  const [shownDrawing, showDrawing] = useState<Drawing | null>(null)
  const holding = useRef<{ timer: ReturnType<typeof setTimeout>; at: number } | null>(null)
  // ---- the finish (SRV-104.33): the whole lap jumped from the line to its start again, and who was first was gone in a blink; after two seconds it was missed by two of two (.43) ----
  const [finish, setFinish] = useState(false), ends = !!props.finish && !!b && !talking && !grid && span[0] <= 0 && span[1] >= 1
  /** It came to the line by itself: it says who was first, and stays, whatever goes round else. */
  const atLine = (e: ElementEngine): void => { if (ends && !e.byHand && ((1 - now.aim) * lapS <= LINE_S || e.over)) setFinish(true) }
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
  const again = useRef(false), line = useRef(atLine)
  line.current = atLine
  /** Where both stand at a corner's brake point, until they leave it. */
  const brakes = useRef<number | null>(null), [braking, setBraking] = useState<number | null>(null)
  /** While a talk is recorded, where the lines on the pictures were drawn: they go as the lap moves on. */
  const inkedAt = useRef<number | null>(null)
  const left = (f: number) => { if ((1 - f) * lapS > LINE_S) setFinish(false); if (inkedAt.current !== null && Math.abs(f - inkedAt.current) > 1e-5) { inkedAt.current = null; setDrawing((d) => d && { ...d, shapes: [] }) } if (brakes.current !== null && Math.abs(f - brakes.current) > 1e-3) { brakes.current = null; setBraking(null) } }
  useLayoutEffect(() => {
    const e = new ElementEngine({ stage: stage.current!, a: a.clip, b: b?.clip ?? null, va: va.current, vb: vb.current, ta: a.t, tb: b?.t ?? a.t }, {
      moved: (f) => { const was = now.aim; now.aim = f; left(f); painter.current(); now.props.onPlace?.(f); passing.current(was, f) },
      aimed: (f) => { now.aim = f; left(f); painter.current(); rest.current() },
      shown: (i, f) => { now.seen[i] = f; painter.current() },
      playing: (on) => { if (!on && !holding.current) line.current(e); setPlaying(on); now.props.onPlaying?.(on); if (on) return; if (holding.current) e.seek(holding.current.at); else rest.current() },
    })
    engine.current = e
    if (props.sync) props.sync.current = e
    applyLook(stage.current!, look)
    e.rate = rate
    e.sound = sound
    e.lock = lock
    e.even = even && !talking
    e.loops = loop && !ends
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
  useEffect(() => { const d = sheet.current; return d ? dragDown(d, { when: () => true, top: '.cmp-grab, h2', close: () => thrown(d, () => d.close()) }) : undefined }, [phone, !!compact, bare])
  useEffect(() => { if (engine.current) engine.current.rate = rate }, [rate])
  useEffect(() => { if (engine.current) engine.current.sound = sound }, [sound])
  useEffect(() => { if (engine.current) engine.current.lock = lock }, [lock])
  useEffect(() => { if (engine.current) engine.current.even = even && !talking }, [even, talking])
  const was = useRef<Span>(WHOLE)
  useEffect(() => {
    const e = engine.current, moved = was.current[0] !== span[0] || was.current[1] !== span[1]
    was.current = span
    if (!e) return
    e.loops = loop && !ends
    e.keep(partOf(span))
    if (moved && partOf(span) && !(span[0] <= 0 && span[1] >= 1)) go(props.begins?.(span) ?? span[0])
    paint()
  }, [span[0], span[1], loop, ends])
  useEffect(() => { const e = engine.current; if (e && props.at !== undefined && !e.playing && !holding.current && Math.abs(e.place - props.at) > 1e-9) e.seek(props.at) }, [props.at])
  useEffect(() => release, [])

  const go = (f: number) => { release(); engine.current?.seek(f); now.props.onPlace?.(f) }
  const toggle = () => { if (holding.current) return release(); engine.current?.toggle() }
  const step = (n: number) => { release(); engine.current?.step(n) }

  // ---- the look ----
  const put = (l: Partial<Look>) => { Object.assign(look, l); if (stage.current) applyLook(stage.current, look); now.props.onLook?.(look) }
  useLayoutEffect(() => { put({ view: shownView, wipeAxis: axis, ...(look.view === shownView ? {} : { pip: { ...look.pip, big: 0 as const } }) }) }, [shownView, axis, two])
  useLayoutEffect(() => {
    if (!props.look) return
    const { view: _, ...l } = props.look
    put(l)
    if (l.wipeAxis) setAxis(l.wipeAxis)
    if (l.zoom) setK(l.zoom.k)
  }, [props.look])
  // Zoomed as one, unless each has its own; then a button or a key is for the picture touched last.
  const apart = own && films && !LAID.includes(shownView), hot = useRef<0 | 1>(0)
  const zoomOf = (i: 0 | 1): Look['zoom'] => (apart && i && look.zoomB ? look.zoomB : look.zoom)
  const zoom = (z: Look['zoom'], i: 0 | 1 = hot.current) => { put(apart && i ? { zoomB: fit(z) } : { zoom: fit(z) }); setK(zoomOf(i).k) }
  const zoomBy = (by: number) => { const z = zoomOf(hot.current); zoom(zoomAt(z, z.k * by, 0.5, 0.5)) }
  const panBy = (x: number, y: number) => { const z = zoomOf(hot.current); zoom({ ...z, x: z.x + (x * 0.1) / z.k, y: z.y + (y * 0.1) / z.k }) }
  const unlink = () => { if (talking && !own) return; put({ zoomB: own ? null : { ...look.zoom } }); hot.current = 0; setOwn(!own); setK(look.zoom.k) }
  const touched = (i: 0 | 1) => { if (hot.current === i) return; hot.current = i; setK(zoomOf(i).k); drawn((n) => n + 1) }

  // ---- lining the two up ----
  const shapeOf = (c: CompareClip) => c.width / c.height, ratio = (a.clip ?? b?.clip) ? shapeOf((a.clip ?? b!.clip)!) : 16 / 9
  const [Panel, setPanel] = useState<typeof import('./LineUp') | null>(null)
  useLayoutEffect(() => {
    setLining(null)
    put({ align: a.clip && b?.clip && !bare ? keptAlign(a.clip.id, b.clip.id, shapeOf(a.clip), Math.abs(shapeOf(a.clip) - shapeOf(b.clip)) < 0.01) : PLAIN })
    drawn((n) => n + 1)
  }, [a.clip?.id, b?.clip?.id])
  const align = (l: Align) => { put({ align: heldTo(l) }); drawn((n) => n + 1) }
  const nudge = (n: Nudge) => {
    const l = look.align, by = Panel!.NUDGE
    align({ dx: l.dx + (n.x ?? 0) * by.move, dy: l.dy + (n.y ?? 0) * by.move * ratio, scale: l.scale + (n.size ?? 0) * by.size, rot: l.rot + (n.turn ?? 0) * by.turn })
  }
  const startLining = () => {
    if (!films || lining || drawing || talking) return
    release()
    if (engine.current?.playing) engine.current.toggle()
    const go = () => { put({ mix: 0.5 }); setLining({ was: look.align, how: 'diff', points: null }) }
    if (Panel) go(); else import('./LineUp').then((m) => { setPanel(m); go() }, console.error)
  }
  /** The points are put on each picture as it is, alone. */
  const points = (p: Points | null) => {
    if (!lining) return
    const n = p ? p.a.length + p.b.length : 0
    if (p && n === 4) {
      const l = fitTwo(p.a as [Points['a'][0], Points['a'][0]], p.b as [Points['a'][0], Points['a'][0]], ratio)
      if (!l) return setLining({ ...lining, points: { a: [], b: [], no: true } })
      align(l)
      p = null
    }
    setLining({ ...lining, points: p })
  }
  const picking: 0 | 1 | null = lining?.points ? (lining.points.a.length < 2 ? 0 : 1) : null
  useLayoutEffect(() => { stage.current!.dataset.only = picking === null ? '' : 'ab'[picking]! }, [picking])
  const endLining = (keep: boolean) => {
    if (!lining) return
    if (keep) { if (a.clip && b?.clip) keepAlign(a.clip.id, b.clip.id, look.align) } else put({ align: lining.was })
    setLining(null)
    if (keep && !LAID.includes(view)) setView('ghost')
  }
  // A talk keeps the look a listener's player can show again: not the line-up at work, nor two zooms.
  useLayoutEffect(() => { setDrawing(null); if (!talking) return; endLining(false); if (own) unlink() }, [talking])
  const blink = (on: boolean) => { const s = stage.current; if (s) s.dataset.blink = on && OVER.includes(shownView) && films ? '1' : ''; document.querySelector('.cmp-hold')?.setAttribute('aria-pressed', String(!!s?.dataset.blink)) }
  // Held it shows while it is held; pressed it stays, until it is pressed again: a finger that trembles, or a switch, holds nothing (SRV-105).
  const heldAt = useRef(0), hold = () => { heldAt.current = stage.current?.dataset.blink ? 0 : performance.now(); blink(true) }, let_ = () => { if (performance.now() - heldAt.current > 350) blink(false) }
  useLayoutEffect(() => blink(false), [shownView, grid, films])   // over another view it would hide a picture, and its button is gone
  const swap = () => { if (two && !grid && view !== 'wipe' && view !== 'ghost') put({ pip: { ...look.pip, big: look.pip.big ? 0 : 1 } }) }

  // What a finger drags, by single presses (WCAG 2.5.7, SRV-95): the seam a tenth on, the small picture to the next of the four corners.
  const seamBy = (by: number, to = look.wipe + by) => { put({ wipe: clamp(Math.round(to * 10) / 10, 0, 1) }); stage.current?.querySelector('.cmp-wiper')?.setAttribute('aria-valuenow', String(Math.round(look.wipe * 100))) }
  /** With large text a phone has no room over the names. */
  const moveSmall = () => { const all = phone && !full && 'big' in document.documentElement.dataset ? (['br', 'bl'] as const) : (['br', 'bl', 'tl', 'tr'] as const); put({ pip: { ...look.pip, corner: all[(all.indexOf(look.pip.corner as 'br') + 1) % all.length]! } }) }

  // ---- the finger and the mouse, on the pictures ----
  const hand = useRef<{ on: Map<number, [number, number]>; kind: null | 'align' | 'pan' | 'scrub' | 'seam' | 'pip' | 'hold' | 'pinch' | 'gone'; x: number; y: number; from: number; zoom: Look['zoom']; align: Align; small: boolean; hold: ReturnType<typeof setTimeout> | undefined; gap: number }>({ on: new Map(), kind: null, x: 0, y: 0, from: 0, zoom: LOOK.zoom, align: PLAIN, small: false, hold: undefined, gap: 1 }).current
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
    if (apart && pic) touched(pic.e.classList.contains('b') ? 1 : 0)
    if (hand.on.size === 2) {
      blink(false)
      const [p, q] = [...hand.on.values()] as [[number, number], [number, number]]
      Object.assign(hand, { kind: 'pinch', gap: Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, zoom: zoomOf(hot.current), align: look.align, from: Math.atan2(q[1] - p[1], q[0] - p[0]) })
      return
    }
    Object.assign(hand, { kind: null, x: e.clientX, y: e.clientY, from: now.aim, zoom: zoomOf(hot.current), align: look.align, small: view === 'pip' && !!pic && pic.r.width < stage.current!.clientWidth * 0.8 })
    if (e.pointerType !== 'mouse' && !lining && OVER.includes(view)) hand.hold = setTimeout(() => { if (hand.kind === null) { hand.kind = 'hold'; blink(true) } }, PRESS_MS)
  }
  const move = (e: PointerEvent) => {
    if (phone || full) wake()
    if (!hand.on.has(e.pointerId)) return
    hand.on.set(e.pointerId, [e.clientX, e.clientY])
    const box = stage.current!.getBoundingClientRect(), dx = e.clientX - hand.x, dy = e.clientY - hand.y
    if (hand.kind === 'pinch') {
      const [p, q] = [...hand.on.values()] as [[number, number], [number, number]]
      if (!q) return
      // Two fingers on the picture that is being laid: it goes with them, as large and as turned as they are.
      if (lining && !lining.points) {
        const l = hand.align, turn = ((Math.atan2(q[1] - p[1], q[0] - p[0]) - hand.from) * 180) / Math.PI, z = look.zoom.k
        return align({ dx: l.dx + ((p[0] + q[0]) / 2 - hand.x) / box.width / z, dy: l.dy + ((p[1] + q[1]) / 2 - hand.y) / box.height / z, scale: (l.scale * Math.hypot(p[0] - q[0], p[1] - q[1])) / hand.gap, rot: l.rot + (((turn + 540) % 360) - 180) })
      }
      const pic = picAt(hand.x, hand.y)?.r ?? box, z = hand.zoom, to = zoomAt(z, (z.k * Math.hypot(p[0] - q[0], p[1] - q[1])) / hand.gap, (hand.x - pic.left) / pic.width, (hand.y - pic.top) / pic.height)
      return zoom({ ...to, x: to.x - ((p[0] + q[0]) / 2 - hand.x) / pic.width / to.k, y: to.y - ((p[1] + q[1]) / 2 - hand.y) / pic.height / to.k })
    }
    if (hand.kind === null) {
      if (Math.hypot(dx, dy) < SLIP) return
      clearTimeout(hand.hold)
      const seam = view === 'wipe' && Math.abs(axis === 'x' ? hand.x - box.left - look.wipe * box.width : hand.y - box.top - look.wipe * box.height) < SEAM_PX
      hand.kind = lining && !lining.points ? 'align' : seam && !lining ? 'seam' : hand.small ? 'pip' : hand.zoom.k > 1 ? 'pan' : lining ? 'gone' : Math.abs(dx) > Math.abs(dy) ? 'scrub' : 'gone'
      if (hand.kind !== 'gone') stage.current!.setPointerCapture(e.pointerId)
    }
    if (hand.kind === 'align') align({ ...hand.align, dx: hand.align.dx + dx / box.width / look.zoom.k, dy: hand.align.dy + dy / box.height / look.zoom.k })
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
    if (kind === null && !off && lining) {
      const p = lining.points, box = stage.current!.getBoundingClientRect(), z = look.zoom, at = (v: number) => Math.round(v * 1e5) / 1e5
      if (!p) return
      const to = [at((e.clientX - box.left) / box.width / z.k + z.x), at((e.clientY - box.top) / box.height / z.k + z.y)] as const
      return points(p.a.length < 2 ? { a: [...p.a, to], b: [] } : { a: p.a, b: [...p.b, to] })
    }
    if (kind === null && !off) { if (hand.small) swap(); else toggle() }
  }
  // Not passive: a pinch on a trackpad would zoom the page.
  useEffect(() => {
    const el = stage.current!, wheel = (e: WheelEvent) => {
      const hit = picAt(e.clientX, e.clientY)
      if (apart && hit) touched(hit.e.classList.contains('b') ? 1 : 0)
      const z = zoomOf(hot.current)
      if (!e.ctrlKey && !e.metaKey && z.k === 1 && !full && !lining) return
      e.preventDefault()
      const by = e.deltaY || e.deltaX   // Shift turns the wheel sideways
      if (lining && !lining.points && !e.ctrlKey && !e.metaKey) return align(e.shiftKey ? { ...look.align, rot: look.align.rot + by * 0.01 } : { ...look.align, scale: look.align.scale * Math.exp(-by * 0.0006) })
      const r = hit?.r ?? el.getBoundingClientRect()
      zoom(zoomAt(z, z.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025)), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [full, k, apart, lining, films])

  // ---- a picture that is late: said after a moment, not at every seek ----
  useEffect(() => {
    const el = stage.current!, off = new AbortController(), timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>()
    const look = (e: Event) => {
      const v = e.target as HTMLVideoElement, pic = v.closest?.<HTMLElement>('.cmp-pic')
      if (!pic || v.classList.contains('off')) return
      const late = !v.error && !v.ended && (v.seeking || v.readyState < 3 || (!v.paused && !v.playbackRate))   // at 0 it waits for the other (pairSync.ts)
      if (!late) { clearTimeout(timers.get(pic)); timers.delete(pic); delete pic.dataset.late } else if (!timers.has(pic)) timers.set(pic, setTimeout(() => { pic.dataset.late = '1' }, 400))
    }
    for (const t of ['loadstart', 'waiting', 'seeking', 'stalled', 'seeked', 'canplay', 'playing', 'timeupdate', 'emptied', 'ratechange']) el.addEventListener(t, look, { capture: true, signal: off.signal })
    for (const v of el.querySelectorAll('video')) look({ target: v } as unknown as Event)
    return () => { off.abort(); for (const t of timers.values()) clearTimeout(t); for (const p of el.querySelectorAll<HTMLElement>('.cmp-pic')) delete p.dataset.late }
  }, [a.clip?.url, b?.clip?.url])

  // ---- controls that leave while it plays ----
  const sleep = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const wake = () => { setIdle(false); clearTimeout(sleep.current); if (now.playing) sleep.current = setTimeout(() => setIdle(true), IDLE_MS) }
  useEffect(() => { wake(); return () => clearTimeout(sleep.current) }, [playing])

  // ---- full screen ----
  const enter = async () => {
    const el = root.current!
    try {
      el.dataset.going = ''
      await el.requestFullscreen({ navigationUI: 'hide' }).finally(() => { delete el.dataset.going })
      setFull('native')
      if (phone) await (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('landscape').catch(() => {})
    } catch { delete el.dataset.going; setFull('fixed') }   // iPhone: only a <video> alone may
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
    if (!props.onSave || lining) return
    if (drawing) { if (talking) save(''); return }
    release()
    // In a talk the lap goes on until the pen touches a picture (WEB-334).
    if (engine.current?.playing && !talking) engine.current.toggle()
    layer().then(() => setDrawing({ pen: { tool: 'pen', ink: 'white' }, shapes: [] }), console.error)
  }
  const inked = (): Drawing | null => {
    if (!drawing) return null
    const layers = ([a, b] as const).flatMap((s, i) => {
      const shapes = drawing.shapes.filter((x) => x.on === i).map((x) => x.s)
      const on = s?.clip ?? s?.map, t = s?.clip?.t ?? s?.t
      return on && shapes.length ? [{ postId: on.id, clipS: Math.round(atFraction(t!, now.seen[i]!) * 1e4) / 1e4, shapes }] : []
    })
    return layers.length ? { v: 1, at: now.aim, layers, holdS: HOLD_S } : null
  }
  const save = (text: string) => {
    const d = inked()
    setDrawing(null)
    if (d) props.onSave?.(d, text)
    else if (text) props.onSave?.({ v: 1, at: now.aim, layers: [], holdS: HOLD_S }, text)   // words alone are a note of that place
  }
  const drew = useRef(false)
  useLayoutEffect(() => { if (drew.current && !drawing) focusBack(root.current?.querySelector(`[aria-label="Draw on the picture"]`)); drew.current = !!drawing }, [!!drawing])
  useEffect(() => { props.onDrawing?.(inked()) }, [drawing?.shapes])
  const touch = () => { if (engine.current?.playing) engine.current.toggle() }
  const inks_ = (i: 0 | 1) => (s: Shape) => { if (talking) inkedAt.current = now.aim; setDrawing((d) => d && { ...d, shapes: [...d.shapes, { on: i, s }] }) }
  const glass = (i: 0 | 1, s: PlayerSide) => {
    const id = s.clip?.id ?? s.map?.id
    if (!Layer || !id) return null
    const mine = drawing?.shapes.filter((x) => x.on === i).map((x) => x.s) ?? [], theirs = (props.show === undefined ? shownDrawing : props.show)?.layers.filter((l) => l.postId === id).flatMap((l) => l.shapes)
    if (!drawing && !theirs?.length) return null
    if (!s.clip) return <div class="cmp-frame" data-pen={drawing ? 1 : undefined}><Layer.Glass shapes={drawing ? mine : theirs!} pen={drawing?.pen ?? null} name={s.name} box={{ x: 0, y: 0, w: 1, h: 1 }} onDown={touch} onShape={inks_(i)} /></div>
    const pane = a.clip ? a.clip.width / a.clip.height : s.clip.width / s.clip.height, own = s.clip.width / s.clip.height, w = Math.min(1, own / pane), h = Math.min(1, pane / own)
    return <Layer.Glass shapes={drawing ? mine : theirs!} pen={drawing?.pen ?? null} name={s.name} box={{ x: (1 - w) / 2, y: (1 - h) / 2, w, h }} onDown={touch} onShape={inks_(i)} />
  }

  const mapped = !!((a.map && !a.clip) || (b?.map && !b.clip)), inks = !!(a.clip || b?.clip) || mapped, still = !!drawing || !!shownDrawing || !!props.show
  useLayoutEffect(() => { for (const s of [a, b]) s?.map?.held(still) }, [still, a.map, b?.map])

  useEffect(() => { const to = props.pencil; if (to) to.current = props.onSave && inks ? pencil : null; return () => { if (to) to.current = null } })
  useEffect(() => { props.onPen?.(!!drawing) }, [!!drawing])

  // ---- keys ----
  const wholeSpan = span[0] <= 0 && span[1] >= 1
  const nextRate = (by: 1 | -1) => setRate(RATES[clamp(RATES.indexOf(rate as 1) - by, 0, RATES.length - 1)]!)
  const nextSound = () => setSound(sound === 'off' ? (a.clip ? 'a' : 'b') : sound === 'a' && b?.clip ? 'b' : 'off')
  const turnLock = () => setLock(lock === 'place' ? 'moment' : 'place')
  const pickMark = (m: Mark | undefined) => setSpan(m ? [m.from, m.to] : WHOLE)
  const isMark = (m: Mark) => Math.abs(m.from - span[0]) < 1e-6 && Math.abs(m.to - span[1]) < 1e-6, here = wholeSpan ? -1 : marks.findIndex(isMark), stops = marks[here]?.stops ?? NONE
  /** The corner before or after; from the whole lap, the one nearest the cursor that way. */
  const nextMark = (by: 1 | -1) => {
    if (!marks.length) return
    const near = by > 0 ? marks.findIndex((m) => m.at > now.aim) : marks.filter((m) => m.at < now.aim).length - 1, to = here >= 0 ? here + by : near
    pickMark(marks[(to + marks.length) % marks.length])
  }
  // The chosen one is seen where the row is wider than its room; sideways only.
  const partsRow = useRef<HTMLDivElement>(null)
  useEffect(() => { const b = partsRow.current, e = b?.querySelector<HTMLElement>('[aria-pressed=true]'); if (b && e && b.scrollWidth > b.clientWidth) b.scrollLeft = e.offsetLeft - b.offsetLeft - (b.clientWidth - e.offsetWidth) / 2 }, [span[0], span[1]])
  /** Both stand still at it. */
  const stopAt = (s: Stop) => { if (engine.current?.playing) engine.current.toggle(); go(s.at); brakes.current = s.name === 'Brake' ? s.at : null; setBraking(brakes.current) }
  const nextStop = () => { if (stops.length) { const inTurn = [...stops].sort((x, y) => x.at - y.at); stopAt(inTurn.find((s) => s.at > now.aim + 1e-4) ?? inTurn[0]!) } }
  const taking = useRef(false)
  const take = async () => {
    const e = engine.current, { picture } = props
    if (!picture || !film || !e || taking.current) return
    taking.current = true
    try {
      release()
      if (e.playing) e.toggle()
      /** The picture as it is seen: what was zoomed to is what is saved (SRV-63). */
      const shot = async (i: 0 | 1) => { const p = await e.still(i), cut = p && seenOf(look, i, p.width, p.height); if (!p || !cut) return p; const part = await createImageBitmap(p, ...cut); p.close(); return part }
      const [card, pa, pb] = await Promise.all([import('./FreezeCard'), shot(0), shot(1)]), [fa, seenB] = now.seen, fb = beside(e, b, fa, seenB), stop = stops.find((s) => Math.abs(s.at - now.aim) * lapS < 0.02)
      if (!root.current) return void [pa, pb].forEach((p) => p?.close())   // the page was left meanwhile
      const in_ = marks.filter((m) => fa >= m.from && fa <= m.to && (here < 0 || isMark(m))), on = in_.sort((x, y) => Math.abs(x.at - fa) - Math.abs(y.at - fa))[0] /* what a corner plays reaches into the next: the one before was named (SRV-104.37) */, last = marks.filter((m) => m.at < fa).pop(), css = getComputedStyle(root.current!)
      const side = (i: 0 | 1, s: PlayerSide, pic: ImageBitmap | null, f: number) => ({ name: s.name, n: numbers[i], ink: css.getPropertyValue(i ? '--c-rival' : '--c-me').trim(), sample: picture.sample[i], pic, s: atFraction(s.t, f), speed: s.speed ? atFraction(s.speed, f) : null, says: stop?.says[i] ?? '' })
      /** As the film has it, where a part was chosen and is not played yet. */
      const { part } = props, inPart: Told | null = part && Math.abs(now.aim - span[0]) < 1e-3 && lock !== 'moment' ? { d: part.d, is: 'level', text: gap(part.d), first: 1000 * Math.abs(part.d) < (props.levelHere ?? 150) ? null : part.d > 0 ? 0 : 1 } : null
      card.freeze(root.current!, {
        track: picture.track, where: inPart && here < 0 ? part!.name.replace(' to ', isWay(part!.name) ? ' \u2013 ' : ' to ') : stop ? `${marks[here]!.name} · ${stop.name}` : on ? on.name : last ? `after ${last.name}` : marks[0] ? `before ${marks[0].name}` : '', clock: lock === 'moment',
        sides: [side(0, a, a.clip ? pa : null, fa), ...(b ? [side(1, b, b.clip ? pb : null, fb)] : [])], ...(b && inPart ? { gap: inPart, part: props.part!.name } : { gap: b ? gapTold(a.t, b.t, fa, focus, level) : null }), align: look.align,
      }, view === 'wipe' || view === 'ghost' ? view : 'both')
    } catch (e) { console.error(e) } finally { taking.current = false }
  }
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.defaultPrevented || e.isComposing || bare || el.closest?.('dialog') || (el.matches?.('input:not([type=range]), textarea, select, [contenteditable]'))) return
    if (e.metaKey || e.ctrlKey) return
    const { code } = e, digit = /^Digit(\d)$/.exec(code)?.[1]
    const pan = panBy
    const act = ((): (() => void) | undefined => {
      if (lining) {
        const p = lining.points, by = e.shiftKey ? 5 : 1
        if (e.key === 'Escape') return () => (p ? points(null) : endLining(false))
        if (e.key === 'Enter') return el.closest?.('button, a') || p ? undefined : () => endLining(true)
        const one = p || e.altKey ? undefined : ({ ArrowLeft: { x: -by }, ArrowRight: { x: by }, ArrowUp: { y: -by }, ArrowDown: { y: by }, '+': { size: 1 }, '=': { size: 1 }, '-': { size: -1 }, _: { size: -5 }, '[': { turn: -1 }, ']': { turn: 1 }, '{': { turn: -5 }, '}': { turn: 5 } } as Record<string, Nudge>)[e.key]
        if (one) return () => nudge(one)
        const own = ({ g: () => setLining({ ...lining, how: lining.how === 'diff' ? 'ghost' : 'diff' }), p: () => points(p ? null : { a: [], b: [] }), 0: () => align(PLAIN) } as Record<string, () => void>)[e.key.toLowerCase()]
        if (own) return own
        if (!e.altKey && (e.key.length === 1 ? !/[ kb,.fm]/i.test(e.key) : /^Arrow(Up|Down)$/.test(e.key))) return () => {}   // nothing else means anything here, to the page neither
      }
      if (e.key === ' ') {
        if (!el.closest?.('button, a, [role=button]')) return toggle
        // A button that was clicked keeps the focus; who then presses Space means the films (SRV-69). Come to by Tab, it is pressed as ever.
        return byHand.current ? () => { root.current?.focus({ preventScroll: true }); toggle() } : undefined
      }
      if (e.key === 'Escape') return drawing ? () => setDrawing(null) : full === 'fixed' ? leave : undefined
      if (drawing) return
      if (e.altKey) return ({ ArrowLeft: () => pan(-1, 0), ArrowRight: () => pan(1, 0), ArrowUp: () => pan(0, -1), ArrowDown: () => pan(0, 1) } as Record<string, () => void>)[e.key]
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const n = e.key === 'ArrowLeft' ? -1 : 1
        return e.shiftKey ? () => go(clamp(now.aim + n / 100, span[0], span[1])) : () => step(n)
      }
      if (digit && e.shiftKey) { const v = VIEWS[Number(digit) - 1]; return v && films && !lining && !grid ? () => setView(v[0]) : undefined }
      if (digit && marks.length) return digit === '0' ? () => pickMark(undefined) : marks[Number(digit) - 1] ? () => pickMark(marks[Number(digit) - 1]) : undefined
      return ({
        k: toggle, ',': () => step(-1), '.': () => step(1), '<': marks.length ? () => nextMark(-1) : undefined, '>': marks.length ? () => nextMark(1) : undefined, g: stops.length ? nextStop : undefined,
        a: films && !grid ? startLining : undefined, c: props.picture && film ? () => void take() : undefined, e: uneven && lock === 'place' ? () => setEven(!even) : undefined, u: films && two && !grid && !LAID.includes(view) ? unlink : undefined, '[': () => nextRate(-1), ']': () => nextRate(1), l: () => setLoop(!loop), s: films && !grid ? turnLock : undefined, v: swap,
        m: nextSound, f: () => (full ? leave() : void enter()), b: () => blink(true), x: () => setAxis(axis === 'x' ? 'y' : 'x'), d: pencil, '+': () => zoomBy(1.5), '=': () => zoomBy(1.5), '-': () => zoomBy(1 / 1.5),
        w: films && !grid ? () => setView(VIEWS[(VIEWS.findIndex(([v]) => v === view) + 1) % VIEWS.length]![0]) : undefined,
      } as Record<string, (() => void) | undefined>)[e.key.toLowerCase()]
    })()
    if (!act) return
    e.preventDefault()
    wake()
    if (!e.repeat || /Arrow|[,.]/.test(e.key) || (lining && /[-+=_[\]{}]/.test(e.key))) act()
  }
  const keys = useRef(key)
  keys.current = key
  const byHand = useRef(false)
  useEffect(() => {
    const off = new AbortController(), on = { capture: true, signal: off.signal }
    addEventListener('pointerdown', () => { byHand.current = true }, on)
    addEventListener('keydown', (e) => { if (e.key === 'Tab') byHand.current = false }, on)
    return () => off.abort()
  }, [])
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
      <b><i aria-hidden="true">{numbers[i]}</i><span>{s.name}</span></b>
      <span class="now" />
      {s.speed ? <span class="cmp-v"><span class="v" /> {U.speed}</span> : null}
      {quicker === i ? <span class="cmp-won"><Ico is="check" />{Math.abs(through).toFixed(3)} s<em>quicker {props.part ? `${isWay(props.part.name) ? '' : 'in '}${props.part.name}` : 'here'}</em></span> : null}
      <span class="r" />
    </div>
  )
  const picture = (i: 0 | 1, s: PlayerSide | null, el: FilmRef, ref: MutableRef<HTMLDivElement | null>) => {
    const what = has[i]
    if (!what || !s) return null
    return (
      <figure key={i} class={`cmp-pic ${i ? 'b' : 'a'} soc-pane`}>
        {s.clip ? <Film key={s.clip.url} clip={s.clip} name={s.name} el={el} onBad={() => bad(s.clip!.url)}>{glass(i, s)}{lining?.points && Panel ? <Panel.Dots at={i ? lining.points.b : lining.points.a} /> : null}</Film> : <div class={s.empty ? 'cmp-empty' : 'cmp-slot'}>{s.empty ?? props.fallback}{glass(i, s)}</div>}
        {s.clip ? <span class="cmp-late" role="status" aria-label={`${s.name}: loading`} /> : null}
        {chip(i, s, ref)}
        {!i && s.map && b && !has[1] ? <div class="cmp-other">{chip(1, b, chipB)}</div> : null}
        {grid && phone ? <button type="button" class="cmp-large" aria-label={`${s.name}: large`} aria-pressed={large === i} onClick={() => setLarge(i)} /> : null}
      </figure>
    )
  }
  const button = (is: Sign, label: string, on: () => void, more: { pressed?: boolean; disabled?: boolean; tag?: string; ink?: string } = {}) => (
    <button type="button" class="cmp-b" aria-label={label} title={label} aria-pressed={more.pressed} disabled={more.disabled} data-ink={more.ink} onClick={on}><Ico is={is} />{more.tag ? <sup>{more.tag}</sup> : null}</button>
  )
  const seg = <T extends string | number>(label: string, all: readonly (readonly [T, string, Sign?])[], is: T, on: (v: T) => void) => (
    <div class="cmp-seg" role="group" aria-label={label}>
      {all.map(([v, name, sign]) => <button key={v} type="button" title={TOLD[String(v)] ?? (sign ? name : undefined)} aria-pressed={v === is} onClick={() => on(v)}>{sign ? <Ico is={sign} /> : null}{name}</button>)}
    </div>
  )
  const LOCKS = [['place', 'Same place', 'place'], ['moment', 'Race', 'race']] as const
  const views = grid ? null : films ? seg('View', VIEWS.map(([v, n]) => [v, n, v] as const), view as (typeof VIEWS)[number][0], setView) : two ? seg('View', VIEWS.filter(([v]) => v === 'side' || v === 'stack' || v === 'pip').map(([v, n]) => [v, n, v] as const), view as 'side', setView) : null
  const lineUp = <button type="button" class="cmp-t" title="Key A" disabled={talking} onClick={startLining}><Ico is="lineup" />Line up</button>
  const tune = !two || lining || grid ? null : view === 'ghost' && films ? (
    <div class="cmp-tune">
      <label><span>{names[0]}</span><input type="range" min="0" max="1" step="0.01" defaultValue={String(look.mix)} aria-label={`Mix: ${names[0]} to ${names[1]}`} aria-valuetext={`${Math.round(100 * look.mix)}% ${names[1]}`} onKeyDown={(e) => { if (e.key.startsWith('Arrow')) e.stopPropagation() }} onInput={(e) => { put({ mix: Number(e.currentTarget.value) }); e.currentTarget.setAttribute('aria-valuetext', `${Math.round(100 * look.mix)}% ${names[1]}`) /* `look` draws nothing anew */ }} /><span>{names[1]}</span></label>
      <button type="button" class="cmp-t cmp-hold" title="Key B" onClick={(e) => { if (!e.detail) blink(!stage.current?.dataset.blink) /* by voice, or a reader: a click and nothing else */ }} aria-label={`Hold for ${names[1]}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); hold() }} onPointerUp={let_} onPointerCancel={() => blink(false)}
        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) hold() } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') let_() }} onContextMenu={(e) => e.preventDefault()}>{phone || compact ? <Ico is="ghost" /> : <>Hold for {names[1]}</>}</button>
      {compact ? null : lineUp}
    </div>
  ) : view === 'wipe' && films ? (
    <div class="cmp-tune"><button type="button" class="cmp-t" aria-label="Turn" title="Key X" onClick={() => setAxis(axis === 'x' ? 'y' : 'x')}><Ico is="turn" />{phone || compact ? null : 'Turn'}</button>{button(axis === 'x' ? 'left' : 'up', axis === 'x' ? 'Seam left' : 'Seam up', () => seamBy(-0.1))}<button type="button" class="cmp-t" onClick={() => seamBy(0, 0.5)}>Centre</button>{button(axis === 'x' ? 'right' : 'down', axis === 'x' ? 'Seam right' : 'Seam down', () => seamBy(0.1))}{compact ? null : lineUp}</div>
  ) : view !== 'wipe' && view !== 'ghost' && !phone ? <div class="cmp-tune">{compact ? button('swap', 'Swap', swap) : <button type="button" class="cmp-t" title="Key V" onClick={swap}><Ico is="swap" />Swap</button>}{view === 'pip' ? button('pip', 'Move the small picture', moveSmall) : null}</div> : null
  const zooms = (
    <div class="cmp-zoom" role="group" aria-label={apart ? `Zoom: ${ofName(names[hot.current]!, 'picture')}` : 'Zoom'}>
      {two && films && !grid && !LAID.includes(view) ? button('both', 'Zoom both as one', unlink, { pressed: !own, disabled: talking }) : null}
      {button('minus', 'Zoom out', () => zoomBy(1 / 1.5), { disabled: k <= 1 })}
      <button type="button" class="cmp-t" aria-label={`Zoom ${k.toFixed(1)} times; back to 1`} disabled={k <= 1} onClick={() => zoom(LOOK.zoom)}>{k.toFixed(1)}×</button>
      {button('plus', 'Zoom in', () => zoomBy(1.5), { disabled: k >= 4 })}
    </div>
  )
  const pads = k > 1 ? <div class="cmp-pan" data-at={apart && hot.current ? 'b' : undefined} role="group" aria-label="Move the zoomed picture">{([['left', -1, 0], ['up', 0, -1], ['down', 0, 1], ['right', 1, 0]] as const).map(([is, x, y]) => <span key={is}>{button(is, `Look ${is}`, () => panBy(x, y))}</span>)}</div> : null
  const corner = marks.length && !drawing && !lining ? (
    <div class="cmp-nav" role="group" aria-label="Corner">
      {button('left', 'Corner before', () => nextMark(-1))}
      <button type="button" class="cmp-t" disabled={wholeSpan} title="Whole lap" aria-label={wholeSpan ? 'Whole lap' : `${marks[here]?.name ?? 'A part'}; back to the whole lap`} onClick={() => pickMark(undefined)}>{wholeSpan ? 'Lap' : <>{marks[here]?.name ?? 'Part'}<Ico is="x" /></>}</button>
      {button('right', 'Next corner', () => nextMark(1))}
    </div>
  ) : null
  const halts = stops.length ? <div class="cmp-seg cmp-stops" role="group" aria-label={`Stop in ${marks[here]!.name}`}>{stops.map((s) => <button key={s.name} type="button" title={[`Stop both here`, ...s.says.flatMap((x, i) => (x ? [`${names[i]}: ${x}`] : []))].join('\n')} onClick={() => stopAt(s)}>{s.name}</button>)}</div> : null
  /** On a phone under the bar; elsewhere on the pictures, once both stand at the first one's brake point: the bar has no room for one more. */
  const each = here >= 0 && props.own?.at.includes(marks[here]!.name) && !drawing && !lining && (phone || braking !== null) ? <button type="button" class={phone ? 'cmp-t cmp-own' : 'cmp-note'} aria-label="See each at their own brake point" title="See each at their own brake point" onClick={() => props.own!.open(marks[here]!.name)}>{phone ? <><Ico is="own" />Own brakes</> : 'See each at their own brake point'}</button> : null
  const film = !!(a.clip || b?.clip)
  const shoots = !!props.picture && film
  if (props.shoot) props.shoot.current = shoots ? () => void take() : null
  const shot = shoots ? button('camera', 'Save a picture', () => void take()) : null
  const heard = names[sound === 'a' ? 0 : 1]
  useLayoutEffect(() => { stage.current!.style.setProperty('--ar', String(ratio)) }, [ratio])
  const allPins = useMemo((): Pin[] => [...pins, ...placed.map(({ at }, i) => ({ id: `drawing-${i}`, at, label: `Drawing ${i + 1}`, kind: 'drawing' as const }))], [pins, placed])
  const on = playing || held, won = finish && b ? gapTold(a.t, b.t, 1, props.focus ?? 0, level) : null
  return (
    <div ref={root} class="cmp" tabIndex={-1} role="group" aria-label={b ? `${names[0]} and ${names[1]}, compared` : ofName(names[0], 'lap')} data-full={full || undefined} data-phone={phone || undefined} data-compact={compact} data-bare={bare || undefined}
      data-idle={(idle && playing && !drawing && !lining) || undefined} data-lining={lining ? (lining.points ? 'points' : 'hand') : undefined} data-on={on || undefined} onPointerMove={full ? wake : undefined} onFocusIn={() => wake()}>
      {bare ? null : <div class="cmp-top">{phone || lining ? null : views}{!phone && two && props.more && !lining ? <button type="button" class="cmp-t cmp-all" aria-pressed={!!grid} onClick={props.more.turn}>{grid ? 'Two laps' : `All ${props.more.laps}`}</button> : null}{phone ? null : tune}<span class="cmp-gap" />{compact === 'tall' && !drawing && !lining ? halts : null}{phone || compact || !film ? null : zooms}{props.actions}</div>}
      <div class="cmp-view">
        <div ref={stage} class="cmp-stage" data-n={two ? 2 : 1} data-grid={grid || undefined} data-large={grid ? large : undefined} onClickCapture={grid ? (e) => { const n = (e.target as Element).closest<HTMLElement>('[data-large-of]')?.dataset.largeOf; if (n) setLarge(Number(n)) } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {picture(0, a, va, chipA)}
          {picture(1, b, vb, chipB)}
          {two && films && view === 'wipe' && !lining ? <Later quiet load={seam} with={{ axis, at: () => look.wipe, onAt: (wipe: number) => put({ wipe }), names }} /> : null}
          {grid ? props.more!.panes : null}
          <Later quiet load={waits} with={{ engine, holding }} />
          {b ? <div ref={pill} class="cmp-delta"><b /><small />{phone && TEXT >= 1.2 ? null /* no room for it beside large names */ : <i />}</div> : null}
          {!phone && each ? each : lining || held || !films ? null : lock === 'moment' ? <span class="cmp-note">Race: same clock</span>
            : props.sameCamera === false && !bare && !phone && LAID.includes(view) && isPlain(look.align) ? <button type="button" class="cmp-note" disabled={talking} onClick={startLining}>Line the pictures up</button> : null}
          {phone || bare || lining ? null : pads}
          {ends ? <p class="cmp-told" role="status">{won ? `Finish: ${won.first === null ? 'level' : `${names[won.first]} ${won.text.replace(/^[+−]/, '')} seconds quicker`}` : ''}</p> : null}
          {won ? <p class="cmp-finish" aria-hidden="true"><small>Finish</small>{won.first === null ? <><b>Level</b><span>{won.text.replace(/^[+−]/, '')} s apart, too close to tell</span></> : <><b>{names[won.first]}</b><span>{won.text.replace(/^[+−]/, '')} s quicker</span></>}</p> : null}
          {held ? <span class="cmp-held"><Ico is="pause" />Held</span> : null}
          {on || drawing || lining || (!phone && !bare) ? null : <span class="cmp-big" aria-hidden="true"><Ico is="play" /></span>}
        </div>
      </div>
      {bare ? null : (
        <div class="cmp-bar">
          <Scrubber root={bar} input={range} span={span} marks={marks} pins={allPins} ta={focus && b ? b.t : a.t} tb={b ? (focus ? a.t : b.t) : null} level={level} disabled={false} films={bare ? null : [a.clip, b?.clip ?? null]}
            label={b ? 'Place on the lap, both videos' : 'Place on the lap'} onAt={go} onPin={(p) => { go(p.at); if (p.kind !== 'drawing') props.onPin?.(p) }} onMark={!!props.names && wholeSpan && !drawing && !lining && pickMark} />
          {phone && !full && !drawing && !lining ? props.why : null}
          {drawing && Layer ? (
            <Layer.DrawTools pen={drawing.pen} onPen={(pen) => setDrawing({ ...drawing, pen })} names={[names[0], names[1] || '2']} count={drawing.shapes.length} onUndo={() => setDrawing({ ...drawing, shapes: drawing.shapes.slice(0, -1) })}
              onClear={() => setDrawing({ ...drawing, shapes: [] })} onCancel={() => setDrawing(null)} onSave={save} quiet={talking} play={talking ? button(on ? 'pause' : 'play', on ? 'Pause' : 'Play', toggle) : undefined} />
          ) : lining && Panel ? (
            <Panel.LineUp names={[names[0], names[1]]} align={look.align} how={lining.how} points={lining.points} onHow={(how) => setLining({ ...lining, how })} onNudge={nudge} onPoints={points} onReset={() => align(PLAIN)} onCancel={() => endLining(false)} onDone={() => endLining(true)} />
          ) : (
            <div class="cmp-controls">
              {button('back', 'One frame back', () => step(-1))}
              <button type="button" class="cmp-b cmp-play" aria-label={on ? 'Pause' : 'Play'} title={on ? 'Pause' : 'Play'} onClick={toggle}><Ico is={on ? 'pause' : 'play'} /></button>
              {button('on', 'One frame on', () => step(1))}
              {phone ? null : compact ? <button type="button" class="cmp-b cmp-rate" aria-label={`Playback speed ${rate}`} onClick={() => setRate(RATES[(RATES.indexOf(rate as 1) + 1) % RATES.length]!)}>{RATE[rate] ?? `${rate}×`}</button>
                : seg('Playback speed', RATES.map((r) => [r, RATE[r]!] as const), rate as 1, setRate)}
              {phone ? null : button('loop', 'Loop', () => setLoop(!loop), { pressed: loop })}
              {!phone && films && !grid ? seg('Lock', LOCKS, lock, setLock) : null}
              {!phone && !compact && uneven && lock === 'place' ? button('even', `Even pace: ${names[0]} slows down where ${names[1]} would run at more than twice the speed`, () => setEven(!even), { pressed: even }) : null}
              {corner}{phone || compact === 'tall' ? null : halts}
              <span class="cmp-gap" />
              {phone || compact ? null : shot}
              {!phone && !compact && props.onSave && inks ? button('draw', 'Draw on the picture', pencil) : null}
              {phone ? <button type="button" class="cmp-b cmp-opt" data-set={rate !== 1 || sound !== 'off' || undefined} aria-label={['View and options', rate === 1 ? '' : `speed ${rate}`, sound === 'off' ? '' : `sound of ${heard}`].filter(Boolean).join(', ')} title="View and options" onClick={options}>
                <Ico is="options" />{rate === 1 ? null : <b>{RATE[rate] ?? `${rate}×`}</b>}{sound === 'off' ? null : <Ico is="sound" />}</button> : null}
              {film && !phone ? button(sound === 'off' ? 'off' : 'sound', `Sound: ${sound === 'off' ? 'off' : heard}`, nextSound, { tag: sound === 'off' ? undefined : String(numbers[sound === 'a' ? 0 : 1]), ink: sound }) : null}
              {phone && !full ? null : button(full ? 'small' : 'full', full ? 'Leave full screen' : 'Full screen', () => (full ? leave() : void enter()))}
              {compact ? button('more', 'More controls', options) : null}
            </div>
          )}
          {phone && !drawing && !lining && (halts || each || (tune && LAID.includes(view))) ? <div class="cmp-under">{halts}{each}{LAID.includes(view) ? tune : null}</div> : !phone && props.pinned && !drawing && !lining && tune ? <div class="cmp-under">{tune}</div> : null}
        </div>
      )}
      {marks.length && !bare && !drawing && !lining ? (
        <div ref={partsRow} class="cmp-parts" role="group" aria-label="Part of the lap">
          <button type="button" aria-pressed={wholeSpan} onClick={() => pickMark(undefined)}>Whole lap</button>
          {marks.map((m) => <button key={m.name} type="button" aria-pressed={isMark(m)} onClick={() => pickMark(m)}>{m.name}</button>)}
        </div>
      ) : null}
      {(phone && !bare) || compact ? (
        <dialog ref={sheet} class="cmp-sheet" aria-label={compact ? 'More controls' : 'View and options'} onClose={(e) => { if (e.target === e.currentTarget) shut() }} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
          {Options ? <Options phone={phone} compact={!!compact} seg={seg} button={button} close={() => sheet.current?.close()} more={props.more && { laps: props.more.laps, on: !!grid, turn: props.more.turn }}
            views={!two || compact || grid ? [] : VIEWS.filter(([v]) => films || !['wipe', 'ghost'].includes(v))} view={view} setView={setView} rates={RATES.map((r) => [r, RATE[r]!] as const)} rate={rate} setRate={setRate}
            sounds={[['off', 'Off'] as const, ...(a.clip ? [['a', names[0]] as const] : []), ...(b?.clip ? [['b', names[1]] as const] : [])]} sound={sound} setSound={setSound} loop={loop} setLoop={setLoop}
            lock={films && !compact && !grid ? seg('Lock', LOCKS, lock, setLock) : undefined} even={uneven && lock === 'place' ? { on: even, names, set: setEven } : undefined} zooms={film ? zooms : undefined} pads={pads} talking={!!talking}
            lineUp={films && !grid ? startLining : undefined} swap={two && !compact && view !== 'wipe' && view !== 'ghost' && !grid ? swap : undefined} corner={two && !compact && view === 'pip' && !grid ? moveSmall : undefined} full={phone && !full ? () => void enter() : undefined}
            picture={shoots ? () => void take() : undefined} draw={props.onSave && inks ? pencil : undefined} /> : null}
        </dialog>
      ) : null}
    </div>
  )
}
