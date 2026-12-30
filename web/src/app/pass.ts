// WEB-113: playing a pass (studio/central_view.py play_corner_pass, player_pane.py's pass, loop and
// rate) — a lazy chunk, fetched when the page is idle after the first frame. A click on Stats ▸ Corners'
// Quickest passes, or on a slow lap's "▼ C5", plays that lap's pass; then
//   * the chart shows the corner and its own width either side, the map the pass and its surroundings,
//     while the playhead is in the clip; a seek out of it, another lap, a compare or Esc puts both back;
//   * Loop goes back to the pass's start each time its end is on screen; Slow plays it at 0.25×. Both
//     stay on for the next pass, and end with a seek, a lap pick, a compare or Esc;
//   * a line over the foot of the picture says what plays, in the desktop's words.
// And always: the speed (0.25× … 2×, [ and ]), M for the sound, N for the lap's next biggest Δ loss.
// WEB-150: any lap's own pass (playLapPass: a CORNERS BY LAP cell, a Lap corners row), the corner walk
// (⌥← ⌥→), the video a second back or on (← →, Shift: five), and the page following the playhead into
// the next lap (CentralView._follow_current_lap): the selection moves, the video is left alone.
//
// VideoSync tells `onDrive` of every seek and play; `mine` marks the ones made here.

import type { Session } from '../contracts'
import { cornerGap } from '../analysis/readout'
import { box, clipOf, framed, label, lapAt, lapRefusal, lapStatus, losses, lossStatus, mediaAt, niceLength, passRefusal, quickestStatus, walk, window as stretch } from '../analysis/pass'
import { clipEnd } from '../analysis/beside'
import { placed } from '../analysis/delta'
import { interpAt } from '../analysis/lag'
import type { QuickestRow } from '../analysis/quickest'
import type { VideoSync } from '../video/videoSync'
import type { AtPass } from './atPass'
import { THEME } from './canvas'
import { U } from './format'
import { type IconName, lineIcon } from './icons'
import { type InSight, inSight } from './inSight'
import { atCorner, lapClicked } from './keys'
import { mapSectors, scrubTo } from './marker'
import { phone } from './panels'
import './pass.css'
import type { SpeedChartView } from './speedChartView'
import { type AppState, pickedRef, shown, store } from './store'
import { sampleAtLapDist } from './WhereTime'

const RATES = [0.25, 0.5, 1, 2], SLOW = 0.25
const SLACK_S = 0.25, PARK_S = 2 // CentralView._PASS_ZOOM_SLACK_S, _PASS_PARK_MAX_S
const SCALE_BAR_MAX_PX = 96, HINT_MS = 6000
const NOT_WHOLE = 'Loop needs a corner: a whole-lap compare has no pass to loop. Compare at a corner (Coaching ▸ Compare) and L loops it in both videos'
const NO_PASS = "Loop needs a pass playing: play one from Corners"

/** What is driven: VideoSync, or the demo's VirtualClockSync (no sound). */
export type PassSync = Pick<VideoSync, 'playing' | 'aimT' | 'currentT' | 'stopAtT' | 'onDrive' | 'rate' | 'seek' | 'play' | 'toggle' | 'onFrame' | 'lapN'> & Partial<Pick<VideoSync, 'playWanted'>> & { toggleMute?(): boolean }

interface Pass { key: number; lapN: number; from: number; to: number; text: string; win: [number, number] | null; box: [number, number, number] | null; fresh: boolean; quick: boolean }
interface Ui { sight: InSight; vs: HTMLElement; sync: PassSync; onLap: (n: number) => void; loop: HTMLElement; slow: HTMLElement; whole: HTMLElement; rate: HTMLSelectElement; say: HTMLElement; frame: (way: number) => void }

let ui: Ui | null = null
let pass: Pass | null = null // what Loop and Slow are about
let zoom: { from: number; to: number; seen: boolean; left: boolean; /** The pass that is framed; it is looked at still when the driver has gone on by a frame and it plays no more (SRV-103). */ at: { key: number; lapN: number } } | null = null
let loop = false
let slowWas: number | null = null // the speed Slow replaced, while Slow is on
let mine = 0
let drag = false
let hush = 0
let tour: { of: unknown; k: number; at?: { key: number; lapN: number } | undefined } | null = null
let dropRing: (() => void) | null = null
let followed: number | null = null // the lap the playhead was last in
let dropScale: (() => void) | null = null
let picked: [Session | null, number | null, number | null | undefined, Session['sectorLines']] = [null, null, null, undefined]

const mark = (s: AppState): typeof picked => [s.session, s.selectedLapN, s.refLapN ?? null, s.session?.sectorLines]
const chart = (): SpeedChartView | undefined => document.querySelector<HTMLCanvasElement & { __view?: SpeedChartView }>('.slot-chart canvas')?.__view
export const quietly = (f: () => void): void => { mine++; try { f() } finally { mine-- } }

function draw(): void {
  if (!ui) return
  const { sync, loop: l, slow: s, vs, whole, rate } = ui, at = store.get().at
  whole.hidden = !zoom && !tour
  s.hidden = !pass && !at?.driven
  vs.hidden = !pass
  ui.say.parentElement!.toggleAttribute('data-pair', !!at)
  l.setAttribute('aria-pressed', String(at ? at.looping : loop))
  s.setAttribute('aria-pressed', String(slowWas !== null))
  rate.value = String(sync.rate)
}
/** The line over the picture; a hint goes by itself, what plays stays while it is framed. */
export function tell(text: string, hint = false): void {
  clearTimeout(hush)
  if (hint) hush = window.setTimeout(tell, HINT_MS, '')
  if (ui) ui.say.textContent = ui.say.title = text
}

/** A mark over the map at a place that follows its zoom and size; returns its remover. */
function pin(cls: string, place: (el: HTMLElement) => void): () => void {
  const canvas = document.querySelector<HTMLCanvasElement>('.slot-map canvas')
  if (!canvas) return () => {}
  const el = document.createElement('i')
  el.className = cls
  canvas.parentElement!.append(el)
  // Its observer runs after the map view's own (made first), so the fit it reads is the new one.
  const ro = new ResizeObserver(() => place(el))
  ro.observe(canvas)
  const moved = (): void => place(el)
  canvas.addEventListener('fit', moved) // the map moved by hand (mapHands.ts)
  place(el)
  pins.set(el, place)
  return () => { ro.disconnect(); canvas.removeEventListener('fit', moved); el.remove(); pins.delete(el) }
}
const pins = new Map<HTMLElement, (el: HTMLElement) => void>()

/** The chart on `win` metres of the lap (null: all of it), the map on `sq` (null: the whole track). */
function frame(win: [number, number] | null, sq: [number, number, number] | null, redraw = true): void {
  const c = chart(), m = mapSectors.current
  if (c) { c.win = win; if (redraw) c.rebuild() }
  if (m) {
    const had = Object.hasOwn(m, 'fit')
    // the instance's own fit over the class's: the square in the canvas; deleted, the whole trace again
    if (sq) m.fit = () => {
      const { w, h } = m.size, k = (m.k = Math.min(w, h) / (2 * sq[2]))
      m.ox = w / 2 - k * sq[0]
      m.oy = h / 2 + k * sq[1]
    }
    else if (m.hand) m.fit = m.hand
    else if (had) delete (m as Partial<typeof m>).fit
    if (sq || had) m.rebuild()
  }
  dropScale?.()
  dropScale = sq ? pin('map-scale', (el) => {
    const k = mapSectors.current!.k, m = niceLength(SCALE_BAR_MAX_PX / k)
    el.style.width = `${m * k}px`
    el.dataset.m = `${m} m`
  }) : null
  for (const [el, place] of pins) place(el)
}

/** plots_view.set_corner_emphasis: the played corner's label in the text ink over a dotted guide. */
const hot = (s: Session, c: SpeedChartView, p: Pass, apex: number) => (g: CanvasRenderingContext2D, bottom: number): void => {
  const x = Math.round(c.xPx(placed(s, s.laps.find((l) => l.n === p.lapN)!).own(apex))) + 0.5
  const at = c.cornerLabels.find((b) => Math.abs((b.l + b.r) / 2 - x) < 0.1)
  if (!at) return
  g.font = THEME.font
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.fillStyle = g.strokeStyle = THEME.fg
  g.fillText(label(p.key), x, at.t)
  g.setLineDash([1, 3])
  g.beginPath()
  g.moveTo(x, at.b)
  g.lineTo(x, bottom)
  g.stroke()
  g.setLineDash([])
}
/** Metres of lap `n` on the chart's axis: themselves, or its seconds (chartHands.ts). */
const onAxis = (n: number, w: [number, number]): [number, number] => chart()?.along?.(n, w) ?? w

/** WEB-154: the page is about to show lap `n` for a reason of its own (the laps were cut anew): the video stays where it is. */
export function hold(n: number | null): void {
  followed = n
  if (!ui) return
  ui.sync.lapN = n
  if (n !== null) ui.onLap(n)
}

/** The ring on the map and the chart's hot corner go: another lap, or a click in the Laps table. */
export function clearRing(): void {
  dropRing?.()
  dropRing = null
  const c = chart()
  if (c?.over) { c.over = null; c.rebuild() }
}
function endZoom(): void {
  if (!zoom && !tour) return
  zoom = tour = null
  frame(null, null)
  tell('')
  draw()
}
function endPass(): void {
  pass = null
  loop = false
  if (slowWas !== null) setRate(slowWas)
  draw()
}

/** The rate, picked by the driver (or given back): Slow lets go of it. */
function setRate(r: number): void {
  slowWas = null
  if (ui) ui.sync.rate = r
  draw()
}
function setSlow(on: boolean): void {
  if (!ui || on === (slowWas !== null)) return
  if (!on) return setRate(slowWas!)
  slowWas = ui.sync.rate
  ui.sync.rate = SLOW
  draw()
}
function setLoop(on: boolean): void {
  if (!ui) return
  const { at, cross } = store.get()
  if (at?.driven) { at.loop(on); return draw() }
  if (!pass) return tell(cross || pickedRef(store.get()) !== null ? NOT_WHOLE : NO_PASS, true)
  const { sync } = ui, { from, to } = pass
  loop = on
  if (!on) { if (sync.playing) sync.stopAtT = to }
  else {
    if (!sync.playing) quietly(() => {
      if (sync.currentT < from || sync.currentT >= to - 0.05) sync.seek(from)
      sync.play()
    })
    sync.stopAtT = Infinity
  }
  draw()
}

/** The pass the player was just sent to: framed, ringed and named. */
function begin(): void {
  if (!ui || !pass) return
  const p = pass, { vs } = ui, s = store.get().session!
  if (loop) ui.sync.stopAtT = Infinity
  show(p, matchMedia('(pointer: coarse)').matches ? p.text : `${p.text}${p.key > 0 && !p.quick ? ' · ↓: next lap' : ''} · Esc: whole lap`)   // a phone has no such key (SRV-100)
  vs.removeAttribute('aria-disabled')
  void import('./atPass').then((m) => { if (pass === p) m.offer(vs, s, p.lapN, p.key) }).catch(() => {})
}
function show(p: Pass, text: string): void {
  tour = null
  zoom = { from: p.from, to: p.to, seen: false, left: false, at: { key: p.key, lapN: p.lapN } }
  clearRing()
  const c = chart()
  const s = store.get().session, at = s?.corners?.list.find((x) => x.n === p.key)
  if (c && at) c.over = hot(s!, c, p, at.apexDist)
  frame(p.win, p.box, !p.fresh) // another lap: the chart is about to be drawn for it
  if (at) {
    dropRing = pin('corner-ring', (el) => {
      const q = mapSectors.current?.toPx(at.x, at.y)
      el.dataset.corner = label(p.key)
      if (q) el.style.translate = `${q[0]}px ${q[1] + document.querySelector<HTMLElement>('.slot-map canvas')!.offsetTop}px`   // on a phone the map starts lower in its box
    })
  }
  tell(text)
  draw()
}

/** What of the page shows lap `lapN`'s pass: the chart's metres and the map's square. */
function views(s: Session, key: number, lapN: number, clip: readonly [number, number], b: number): Pick<Pass, 'box' | 'fresh' | 'win'> {
  const w = stretch(s, key), { own } = placed(s, s.laps.find((l) => l.n === lapN)!), was = store.get()
  return { box: box(s, ...clip as [number, number]), fresh: was.selectedLapN !== lapN || (was.refLapN ?? 0) !== b, win: w && framed(onAxis(lapN, [own(w[0]), own(w[1])]), key) }
}
/** WEB-155: a compare at one pass (app/atPass.ts): its two laps on the page, pane A at media second `t`, the pass framed (`square`: on
 *  the map too) and named. `alone`: no second video will drive the first. */
export function stage(s: Session, at: AtPass, p: Pick<Pass, 'key' | 'lapN' | 'from' | 'to' | 'text'>, square: boolean, t: number, alone: boolean): void {
  const v = views(s, p.key, p.lapN, [telAt(s, p.from), telAt(s, p.to)], at.b)
  quietly(() => {
    endZoom()
    endPass()
    hold(at.a)
    store.set({ selectedLapN: at.a, refLapN: at.b, cross: false, at })
    if (!ui) return
    ui.sync.seek(t)
    if (alone && square) { ui.sync.play(); ui.sync.stopAtT = p.to }
  })
  show({ ...p, ...v, box: square ? v.box : null, quick: false }, p.text)
}
const telAt = (s: Session, media: number): number => interpAt(media, s.mediaT, s.t, { j: 0 })

/** Play lap `lapN`'s pass through `key` (a corner, or a sector below 0). Called inside the click: the
 *  player starts before this returns. */
function play(s: Session, key: number, lapN: number, clip: readonly [number, number], text: string, quick = false): void {
  const lap = s.laps.find((l) => l.n === lapN)
  if (!lap) return
  const end = clipEnd(s, lap)
  const from = mediaAt(s, clip[0]), to = Math.min(mediaAt(s, clip[1]), end)
  pass = { key, lapN, from, to, text, quick, ...views(s, key, lapN, clip, 0) }
  followed = lapAt(s, from) // a lead-in from the lap before is not a way back into it
  quietly(() => {
    store.set({ selectedLapN: lapN, refLapN: null, cross: false }) // one video, one lap: a comparison is left first
    lapClicked(lapN, [from, to])
  })
  begin()
}
/** Stats ▸ Corners ▸ Quickest passes: row `r`'s play-order step `k`. */
export const playQuickest = (s: Session, r: QuickestRow, k: number): void => play(s, r.key, r.laps[k]!, r.clips![k]!, quickestStatus(r, k), true)
/** With how slow it was: that stood in a table of its own for each lap, and one went to and fro (SRV-103). A phone has no room for it. */
const saidOf = (lapN: number, cid: number, at?: { timeS: number; minSpeed: number }): string => lapStatus(lapN, cid, at?.timeS ?? NaN).replace(/\)$/, at && !phone.matches ? ` s, slowest ${(at.minSpeed * U.kmh).toFixed(1)} ${U.speed})` : ')')
/** A slow lap's cue: `media` is its note's clip. */
export function playCue(s: Session, lapN: number, cid: number, media: readonly [number, number]): void {
  const no = lapRefusal(s, lapN, cid)
  if (no) return tell(no, true)
  const i = s.corners?.list.findIndex((c) => c.n === cid) ?? -1, lap = s.laps.find((l) => l.n === lapN)
  const off = (t: number): number => lap!.startT + ((t - lap!.startMediaT) * (lap!.endT - lap!.startT)) / (lap!.endMediaT - lap!.startMediaT)
  if (lap) play(s, cid, lapN, [off(media[0]), off(media[1])], saidOf(lapN, cid, lap.corners?.[i]))
}

/** CentralView.play_lap_pass: lap `lapN`'s own pass through corner `cid`, or the line that says why not. */
export function playLapPass(s: Session, lapN: number, cid: number): void {
  const no = passRefusal(s, lapN, cid), i = s.corners?.list.findIndex((c) => c.n === cid) ?? -1
  if (no) return tell(no, true)
  play(s, cid, lapN, clipOf(s, lapN, cid)!, saidOf(lapN, cid, s.laps.find((l) => l.n === lapN)!.corners![i]!))
}
/** WEB-210: the coaching rows' Play: the same, over and over until something else is picked. */
export function loopLapPass(s: Session, lapN: number, cid: number): void {
  playLapPass(s, lapN, cid)
  if (pass?.lapN === lapN && pass.key === cid) setLoop(true)
}
/** Media second `t` lies in the frame before lap `l`'s line, or just about: `l`'s first picture. */
const startsAt = (l: Session['laps'][number] | undefined, t: number): boolean => !!l && t < l.startMediaT && t > l.startMediaT - 0.1
/** ⌥← ⌥→: one pass a press, from the pass being studied, else from the playhead. */
function stepCorner(step: 1 | -1): void {
  const s = store.get().session
  if (!ui || !s) return
  // WEB-199: a lap just picked rests on the picture that covers its line, begun a moment before it: that is the picked lap, not the one before
  const t = ui.sync.aimT, l = s.laps.find((l) => l.n === store.get().selectedLapN)
  const to = walk(s, step, pass, startsAt(l, t) ? l!.startMediaT : t)
  if ('say' in to) tell(to.say, !zoom)
  else if (to.row) playQuickest(s, to.row, 0)
  else playLapPass(s, to.lapN, to.key)
}

/** The page's own tabs, sliders and handles answer ← → themselves; so does a box that scrolls sideways. */
function ownsSideways(el: HTMLElement | null): boolean {
  for (; el && el !== document.body; el = el.parentElement) {
    if (/^(tab|slider|spinbutton|radio|menuitem|listbox|grid)$/.test(el.getAttribute('role') ?? '')) return true
    if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true
  }
  return false
}

/** N: the next biggest Δ loss of the lap on the chart; after the last, the whole lap. */
export function nextLoss(tries = 30): void {
  const c = chart(), s = store.get().session, n = store.get().selectedLapN, d = c?.delta
  const lap = s?.laps.find((l) => l.n === n)
  if (!c || !s || !lap) return
  // Pressed right after a lap was picked, the curve is still that of the lap before: its loss was told as this one's (SRV-103).
  if (tries > 0 && c.primary && c.primary.n !== n) return void requestAnimationFrame(() => nextLoss(tries - 1))
  const all = d ? losses(d.deltaS) : []
  if (!d || !all.length) return tell('N walks where a lap lost time to the fastest: pick another lap', true)
  const k = tour?.of === d ? tour.k + 1 : 0
  if (k >= all.length) return endZoom()
  zoom = null
  const [a, b, lost] = all[k]!, first = s.lapEdges?.[4 * s.laps.indexOf(lap)] ?? 0
  frame(framed(onAxis(lap.n, [d.own[a]! - first, d.own[b]! - first])), null)
  const i = sampleAtLapDist(s, lap.n, d.own[a]!)
  if (i !== null) scrubTo(i) // a seek of the driver's own: a pass ends
  // Of a corner what the whole of it cost, as its table has it: "+0.268", for the steepest part of it, was held against the table's +0.40 (SRV-103).
  const own = placed(s, lap).own, mid = (d.own[a]! + d.own[b]!) / 2 - first, at = s.corners?.list.find((c) => own(c.startDist) <= mid && mid <= own(c.endDist)), cost = at && pickedRef(store.get()) === null && !store.get().cross && !store.get().reference && cornerGap(s, { lapN: lap.n, key: at.n })
  tour = { of: d, k, at: cost && cost.gap > 0 ? { key: at.n, lapN: lap.n } : undefined }
  tell(`${cost && cost.gap > 0 ? `C${at.n} cost +${cost.gap.toFixed(2)} s against your best · loss ${k + 1} of ${all.length}` : lossStatus(k, all.length, lap.n, lost)} · N: ${k + 1 < all.length ? 'next' : 'whole lap'}`)
  draw()
}

/** WEB-169: the driver took the chart's metres by hand (PlotsView._take_held_frame): they stay theirs, the pass's zoom ends on the map
 *  too, and what plays goes on. `whole`: back to the whole lap, which ends a walk of the losses as well. */
export function taken(whole: boolean): void {
  if (whole && tour) { tour = null; tell('') }
  if (zoom) {
    const c = chart(), win = c?.win ?? null
    zoom = null
    frame(null, null, false)
    if (c) c.win = win
    tell('')
  }
  draw()
}

/** WEB-186: the driver took the map by hand (MapView._on_manual_range): the view stays theirs, the pass's zoom ends and the chart goes back
 *  to the lap (CentralView, passZoomTaken); what plays goes on. */
export function mapTaken(): void {
  if (!zoom) return
  zoom = null
  frame(null, null)
  tell('')
  draw()
}

/** Esc: back to the whole lap, and the pass is over (CentralView.escape_pass). */
function out(): void {
  endZoom()
  endPass()
}

/** Esc in a compare at a pass: a loop stops first, then it is left as C leaves it; "Whole lap" leaves at once. */
function back(key: boolean): void {
  const { at } = store.get()
  if (!at) return out()
  if (!key || !at.looping) return store.set({ refLapN: null })
  at.loop(false)
  draw()
}

function onKey(e: KeyboardEvent): void {
  const on = e.target as HTMLElement | null
  if (!ui || e.defaultPrevented || e.metaKey || e.ctrlKey || on?.isContentEditable ||
    /^(INPUT|TEXTAREA)$/.test(on?.tagName ?? '') || (on?.tagName === 'SELECT' && on !== ui.rate) || !ui.rate.getClientRects().length) return
  const key = e.key.toLowerCase(), way = key === 'arrowleft' ? -1 : key === 'arrowright' ? 1 : 0
  // From anywhere, as on the desktop: only with the film in hand it did nothing, and said nothing (SRV-103). In the player it has been done by now.
  if (way && e.altKey && e.shiftKey) {
    if (e.isTrusted) ui.frame(way)
    return e.preventDefault()
  }
  if (way) {
    if (e.altKey) stepCorner(way)
    else if (on === ui.rate || ownsSideways(on)) return
    else {
      const st = store.get(), m = st.session!.mediaT, a = pickedRef(st) === null && !st.cross ? undefined : st.session!.laps.find((l) => l.n === st.selectedLapN)
      // in a compare, within lap A, as the seek bar
      ui.sync.seek(Math.min(a?.endMediaT ?? m[m.length - 1]!, Math.max(a?.startMediaT ?? m[0]!, ui.sync.aimT + way * (e.shiftKey ? 5 : 1))))
    }
    return e.preventDefault()
  }
  if (e.altKey) return
  if (key === '[' || key === ']') setRate(RATES[Math.min(3, Math.max(0, RATES.indexOf(ui.sync.rate) + (key === ']' ? 1 : -1)))]!)
  else if (key === 'l') setLoop(!loop)
  else if (key === 'm') ui.sync.toggleMute?.()
  else if (key === 'n') nextLoss()
  else if (key === 'escape' && store.get().at) back(true)
  else if (key === 'escape' && (zoom || pass || tour)) out()
  else if (key === 'escape' && ui.sight.close()) { /* WEB-191 */ }
  else return
  e.preventDefault()
}

/** The controls on the player that is up, driving `sync`; returns what takes them off. `onLap` is told
 *  the lap the page is about to follow the playhead into. */
/** WEB-263: the pass a player that went away was at: the demo's film takes the drawn view's place at that same moment of it, and the pass
 *  stays framed and named. */
let left: { p: Pass; s: Session | null } | null = null
export function attach(sync: PassSync, onLap: (n: number) => void): () => void {
  const host = document.createElement('div')
  host.className = 'pass'
  // WEB-209: the tools under the seek bar, always there; what is about one pass joins them while one plays.
  const b = (cls: string, icon: IconName, name: string, tip: string, more = ''): string => `<button type="button" class="${cls}" aria-label="${name}" title="${tip}"${more}>${lineIcon(icon)}</button>`
  host.innerHTML = '<div class="pass-say" role="status"></div><div class="pass-ctl" role="toolbar" aria-label="Video tools"><span class="tool-group tool-step">' +
    b('t-prev', 'back', 'Previous corner', 'Play the corner before (⌥←)') + '<button type="button" class="t-at" title="Play this corner">C–</button>' + b('t-next', 'fwd', 'Next corner', 'Play the next corner (⌥→)') + `</span><small class="t-keys" aria-hidden="true">${/Mac/.test(navigator.platform) ? '⌥' : 'Alt'} ← →</small>` +  // on page three of the keys, and two of two at a desk tried five others first (SRV-103)
    
    b('t-loop', 'loop', 'Loop this corner', 'Loop this corner (L): again from its lead-in each time it ends. A seek, a lap pick or a comparison stops it.') +
    '<button type="button" class="t-slow" aria-label="Slow motion for this pass, 0.25×" hidden title="Slow motion: the corner at 0.25×. Leaving it gives back your speed.">Slow</button>' +
    '<button type="button" class="t-vs" aria-label="Compare with my typical pass" hidden title="Compare with my typical pass">vs typical</button>' +
    b('t-whole', 'whole', 'Whole lap', 'Show the whole lap and the whole track (Esc)', ' hidden') + '<i class="tool-gap"></i><span class="tool-group t-frames">' +
    b('t-fb', 'frameBack', 'One frame back', 'One frame back (⌥⇧←)') + '<small class="t-frame">frame</small>' + b('t-ff', 'frameFwd', 'One frame on', 'One frame on (⌥⇧→)') + '</span><span class="t-chap" hidden></span>' +
    `<select aria-label="Playback speed" title="Playback speed ([ slower, ] faster)">${RATES.map((r) => `<option value="${r}">${r}×</option>`).join('')}</select>` +
    b('t-mark', 'mark', 'Add a mark here', 'Mark this moment, with a note') + b('t-read', 'readout', 'Live readout', 'Lap clock, gap and speed on the picture (I)') + b('t-dial', 'dial', 'g dial', 'The g dial on the picture (G)') + '</div>'
  if (phone.matches) host.lastElementChild!.append(host.querySelector('.t-frames')!)   // WEB-254: the row is wider than a phone: what is used least goes last
  const say = host.firstElementChild as HTMLElement, q = (c: string): HTMLButtonElement => host.querySelector(`.t-${c}`)!
  if (matchMedia('(hover: none)').matches) say.onclick = () => say.classList.toggle('all')   // all of it, where no mouse goes over it
  const whole = q('whole'), l = q('loop'), s = q('slow'), vs = q('vs'), rate = host.querySelector('select')!, here = q('at'), chap = q('chap')
  if (!('stepFrame' in sync)) q('fb').parentElement!.hidden = true
  if (!store.get().session!.corners?.list.length) { here.parentElement!.hidden = true; l.hidden = true }
  document.querySelector('.slot-video .player')?.append(host)
  const sight = inSight(sync)
  const me = (ui = { sight, sync, onLap, loop: l, slow: s, vs, whole, rate, say, frame: (_: number): void => {} })
  host.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button')) e.preventDefault() }) // the keyboard stays where it was
  // the player's own key does it (Player.tsx, compare too), so that there is one way
  const frameStep = (key: string) => () => void host.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, shiftKey: true, bubbles: true, cancelable: true }))
  me.frame = (way) => frameStep(way < 0 ? 'ArrowLeft' : 'ArrowRight')()
  q('fb').onclick = () => me.frame(-1)
  q('ff').onclick = () => me.frame(1)
  atCorner.on = () => !!zoom && zoom.at.key > 0 && !store.get().at
  atCorner.to = (n) => {
    const s = store.get().session
    if (!s || !atCorner.on() || n === zoom!.at.lapN || passRefusal(s, n, zoom!.at.key)) return false
    playLapPass(s, n, zoom!.at.key)
    return true
  }
  q('prev').onclick = () => stepCorner(-1)
  q('next').onclick = () => stepCorner(1)
  q('mark').onclick = () => void import('./myMarks').then((m) => m.add())
  for (const w of ['read', 'dial'] as const) q(w).onclick = () => void import('./fullscreen').then((m) => m.overlay(w))
  /** The corner the playhead is in, else, dimmed, the one nearest in time. */
  let near: { n: number; laps: unknown; of: [number, number, number][] } | null = null, cid = 0
  const where = (t: number): void => {
    const st = store.get().session!, n = pass?.lapN ?? sync.lapN ?? lapAt(st, t)
    if (n && (near?.n !== n || near.laps !== st.laps)) near = { n, laps: st.laps, of: (st.corners?.list ?? []).flatMap((c) => { const k = clipOf(st, n, c.n); return k ? [[c.n, mediaAt(st, k[0]), mediaAt(st, k[1])] as [number, number, number]] : [] }) }
    let best = Infinity, inside = false
    let to = 0
    for (const [c, a, b] of near?.of ?? []) { const d = Math.abs(t - (a + b) / 2); if (d < best) { best = d; to = c; inside = t >= a && t <= b } }
    if (pass && pass.key > 0) { to = pass.key; inside = true }
    if (to !== cid) { cid = to; here.textContent = to ? `C${to}` : 'C–'; here.setAttribute('aria-label', to ? `Play corner ${to}` : 'No corner') }
    here.classList.toggle('on', inside)
    const ch = st.raw.chapterMediaStartS
    if (ch.length > 1) {
      let k = 0
      while (k + 1 < ch.length && t >= ch[k + 1]!) k++
      const text = `${k + 1}/${ch.length}`
      if (chap.textContent !== text) { chap.hidden = false; chap.textContent = text; chap.title = `Chapter ${k + 1} of ${ch.length}` }
    }
  }
  here.onclick = () => { const st = store.get().session; if (st && near && cid) playLapPass(st, near.n, cid) }
  whole.onclick = () => back(false)
  vs.onclick = () => { const p = pass, of = store.get().session; if (p && of) void import('./atPass').then((m) => m.compareTypical(of, p.lapN, p.key)) }
  l.onclick = () => {
    const st = store.get()
    // with none playing, the corner the video is at
    if (!pass && !st.at && !st.cross && pickedRef(st) === null) here.click()
    setLoop(!(st.at ? st.at.looping : loop))
  }
  s.onclick = () => setSlow(slowWas === null)
  rate.onchange = () => setRate(Number(rate.value))
  let again = false
  sync.onDrive = (played) => {
    if (!again) sight.moved()
    if (mine) return
    if (played && loop) sync.stopAtT = Infinity // ▶ on a paused loop goes on looping
    else {
      if (zoom) zoom.left = true
      store.get().at?.moved()
      if (pass) endPass()
    }
  }
  const began = sync.currentT
  const off = sync.onFrame((_i, t) => {
    // What stops a film at a picture is there once it has been moved, and not in the way of who has just opened it (SRV-82, SRV-103).
    if (Math.abs(t - began) > 0.2) host.toggleAttribute('data-moved', true)
    // the end is on screen (and no seek is on its way): back to the start, still playing
    if (loop && pass && sync.stopAtT === Infinity && t >= pass.to && sync.aimT >= pass.to) {
      again = true
      quietly(() => sync.seek(pass!.from))
      again = false
      sync.stopAtT = Infinity
    }
    look(t)
    follow(t)
    where(t)
  })
  where(sync.currentT)
  // CentralView._follow_current_lap: only a change of the lap the playhead is in moves the selection, so a
  // pick is never undone by a picture of the lap before; none between laps, in a compare or on a pass.
  followed = lapAt(shown(store.get())!, sync.currentT)
  let aim = NaN, since = 0
  const follow = (t: number): void => {
    const st = store.get(), s = shown(st), n = s && lapAt(s, t)
    // nor on the way to a seek's place: a file just opened shows its own start first, a lap nobody went to
    // (PlayerPane._on_position tells nothing until the switch's seek has landed)
    // nor a frame the seek before it left behind, further on than playing from that place can have come (WEB-176)
    if (sync.aimT !== aim) { aim = sync.aimT; since = performance.now() }
    if (t < aim || t > aim + 0.5 + sync.rate * (performance.now() - since) / 1000) return
    // nor before the player is sent to the lap picked: a key pressed as the lap clicked before it lands was undone by that lap's picture (WEB-190)
    if (sync.lapN !== st.selectedLapN) return
    if (!s || !n || n === followed || (drag && zoom)) return
    const sel = s.laps.find((l) => l.n === st.selectedLapN)
    // a lap's first picture may be the one a frame before its line: still that lap
    if (startsAt(sel, t)) return
    if (n !== st.selectedLapN && (pass || pickedRef(st) !== null || st.cross)) return
    followed = n
    if (n === st.selectedLapN) return
    endZoom()
    clearRing()
    quietly(() => { sync.lapN = n; onLap(n); store.set({ selectedLapN: n }) })
  }
  /** CentralView._check_pass_zoom: the zoom lasts while the playhead is in the clip — and where the
   *  clip's own pause landed, however late. A drag on the chart, or of the map's marker, is let finish first. */
  const look = (t: number): void => {
    if (!zoom || drag) return
    if (t >= zoom.from - SLACK_S && t <= zoom.to + (zoom.left ? SLACK_S : PARK_S)) zoom.seen = true
    else if (zoom.seen) endZoom()
  }
  picked = mark(store.get())
  let had = store.get().at
  const unsub = store.subscribe((st) => {
    const { at } = st
    // a lap pick or a moved line leaves a compare at a pass, as C does; another "vs" is a compare of its own
    if (at && (st.selectedLapN !== at.a || pickedRef(st) !== at.b || st.cross || st.session?.laps !== at.laps || st.session?.sectorLines !== at.lines)) {
      return store.set({ at: null, ...(st.refLapN === at.b ? { refLapN: null } : {}) })
    }
    if (had && !at) { if (slowWas !== null) setRate(slowWas); tell('') }
    if (had || at) { had = at; draw() }
    const now = mark(st), moved = now.some((v, i) => v !== picked[i])
    picked = now
    if (moved && !mine) { endZoom(); endPass(); clearRing() }
  })
  const down = (e: PointerEvent): void => { drag = !!(e.target as Element).closest?.('.slot-chart, .slot-map') }
  // after the marker's own last step (mapHands.ts), which reads the map as it still lies
  // Not of a pass that the same press began: its picture is not here yet.
  const up = (): void => {
    const was = drag && zoom
    setTimeout(() => { drag = false; if (was && zoom === was && ui === me) { look(sync.currentT); follow(sync.currentT) } })
  }
  addEventListener('keydown', onKey)
  addEventListener('pointerdown', down, true)
  addEventListener('pointerup', up, true)
  addEventListener('pointercancel', up, true)
  const now = store.get(), was = left
  left = null
  if (!pass && was && was.s === now.session && was.p.lapN === now.selectedLapN && !now.at && sync.aimT >= was.p.from - SLACK_S && sync.aimT <= was.p.to + PARK_S) pass = was.p
  if (pass) begin() // a pass asked for before the player was up
  else draw()
  return () => {
    off()
    unsub()
    sight.stop()
    removeEventListener('keydown', onKey)
    removeEventListener('pointerdown', down, true)
    removeEventListener('pointerup', up, true)
    removeEventListener('pointercancel', up, true)
    if (ui !== me) return
    atCorner.on = atCorner.to = () => false
    left = pass && zoom ? { p: pass, s: store.get().session } : null
    endZoom()
    endPass()
    clearRing()
    sync.onDrive = null
    ui = null
    host.remove()
  }
}
/** What the full screen's readout names (app/fullscreen.ts). */
export const looping = (): boolean => !!pass && loop
/** The corner whose cost the readout says: the one that plays, or that the next loss lies in (SRV-103). */
export const costly = (): { key: number; lapN: number } | null => zoom?.at ?? tour?.at ?? null
export const subject = (): { key: number; lapN: number; loop: boolean } | null => pass && { key: pass.key, lapN: pass.lapN, loop }
