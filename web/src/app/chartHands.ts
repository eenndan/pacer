// WEB-169: the speed chart by hand (studio/plots_view.py's instrument layer), a lazy chunk that the lap table's (LapPlus.tsx) fetches
// when the page is idle. The figures and words are analysis/chartHands.ts's; this puts them on the page:
//   * the window: Ctrl or ⌘ with the wheel (what a trackpad's pinch sends), two fingers, + and −, the buttons; a sideways wheel,
//     Shift+drag, two fingers or the lap's axis move it; Whole lap, 0 or Esc put the lap back. A plain wheel is the page's;
//   * the strip under the chart: the chosen statistic of what is shown, and the keys as buttons, for a finger;
//   * D, the datum: a second cursor, dragged by hand, and what lies between the two;
//   * x: distance or time (WEB-193). On the time axis a lap is drawn along its own clock and the window is seconds; all that asks the
//     view where a lap's metre lies (chartInk.ts, pass.ts) is answered on the axis there is;
//   * the laps ticked in the table, laid over the selected one, in the desktop's colours and dashes, named under the chart. The video,
//     the clock and the readout stay with the selected lap; while two laps are compared the chart is theirs alone.
// The window is SpeedChartView.win, as a played pass sets it (app/pass.ts): the last hand on it wins, and a pass's zoom that is taken
// over ends on the map too. All else hangs on the view's own rebuild() and on chartMarker: nothing here runs in boot.js.

import { put } from '../kit/words'
import { AXIS_TIP, capNotice, capped, type Clock, clockAt, clockOf, type Curves, curveName, curves, DASH, DATUM_ALONE, datumLines, deltaOn, fmtClock, held, interval, MAX_LAPS, metresAt, MIN_SPAN_M, MIN_SPAN_S, onClock, place, readoutTip, secsAt, SERIES, type Stat, STAT_LABELS, STAT_SHORT, STAT_TIP, STATS, windowLine, windowStat, zoomed } from '../analysis/chartHands'
import { DELTA_GRID_N, lapDelta, type LapDelta } from '../analysis/delta'
import { pyFixed } from '../analysis/ideal'
import type { Lap, Session } from '../contracts'
import { strokePolyline } from './canvas'
import './chartHands.css'
import { U } from './format'
import { chartMarker } from './marker'
import type { SpeedChartView } from './speedChartView'
import { lapRows, store } from './store'

type Win = [number, number] | null
const STEP = 1.5, HINT_MS = 7000, SLOP_PX = 6
let time = false // the axis; both are kept
let stat: Stat = 'current' // kept from one recording to the next, as the desktop's selector is

const el = <E extends HTMLElement>(html: string): E => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild as E }
const metresOf = (s: Session, l: Lap): number => s.dist[l.endIdx]! - s.dist[l.startIdx]!

export { DASH }
export interface Hands { marks(): void; stop(): void }
/** WEB-211: "Add a lap" (ChartTools.tsx): the laps laid over the selected one, and one put on or off. Null until the chart has its hands. */
export const laid: { current: null | { on(): number[]; toggle(n: number): void; why(): string; ink(n: number): string } } = { current: null }

export function attach(s: Session): Hands | null {
  const canvas = document.querySelector<HTMLCanvasElement & { __view?: SpeedChartView }>('.slot-chart canvas'), v = canvas?.__view
  const slot = canvas?.parentElement, table = document.querySelector<HTMLTableElement>('section.laps > table'), main = slot?.closest<HTMLElement>('.main')
  if (!canvas || !v || !slot || !table || !main) return null
  const laps = s.laps, best = s.corners?.refLapN ?? s.summary.fastestN
  let ticked: number[] = [], reach = 0, was = store.get().selectedLapN
  let datum: number | null = null // the datum's share of the lap: it stays at its place when another lap is selected
  let mine: Win = null, frame = 0, hush = 0

  const box = el(`<div class="hands"><div class="hands-key" hidden></div><p class="hands-say"></p><div class="hands-ctl">
<button type="button" class="hands-stat" aria-haspopup="menu" aria-label="Statistic of the part shown"><span></span><svg viewBox="0 0 256 256" aria-hidden="true"><path d="m213.7 101.7-80 80a8 8 0 0 1-11.4 0l-80-80a8 8 0 0 1 11.4-11.4L128 164.7l74.3-74.4a8 8 0 0 1 11.4 11.4Z"/></svg></button>
<span class="hands-seg" role="radiogroup" aria-label="Chart x-axis" title="${AXIS_TIP}">${['Distance', 'Time'].map((t) => `<button type="button" role="radio">${t}</button>`).join('')}</span>
<button type="button" class="hands-datum-btn" aria-pressed="false" aria-keyshortcuts="D" title="Drop / clear the chart datum cursor (measures the interval between the cursors) (D)">Measure</button>
<span class="hands-seg hands-zoom" role="group" aria-label="Zoom of the chart"><button type="button" aria-label="Zoom out" aria-keyshortcuts="-" title="Zoom out (−)">−</button><button type="button" aria-keyshortcuts="0" title="Show the whole lap (0 or Esc)">Whole lap</button><button type="button" aria-label="Zoom in" aria-keyshortcuts="+" title="Zoom in (+, or Ctrl or ⌘ with the wheel, or two fingers)">+</button></span></div>
<p class="hands-datum" hidden><span></span><span></span><span></span></p><p class="hands-note" role="status"></p></div>`)
  const [key, say, ctl, dat, note] = box.children as unknown as HTMLElement[] as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement]
  const [pick, axis, drop, zooms] = ctl.children as unknown as [HTMLElement, HTMLElement, HTMLElement, HTMLElement]
  const [less, all, more] = zooms.children as unknown as [HTMLElement, HTMLElement, HTMLElement]
  // The statistic's choices: a small menu at its chip.
  const menu = el(`<div class="lap-pick stat-pick" popover="auto" role="menu" aria-label="Statistic of the part shown">${STATS.map((k) => `<button type="button" role="menuitemradio" data-k="${k}"><span>${STAT_LABELS[k]}</span></button>`).join('')}</div>`)
  const bar = el('<div class="hands-bar" role="slider" tabindex="0" aria-label="Part of the lap shown" title="Drag to move along the lap (← →)" hidden><i></i></div>')
  const a = el('<i class="hands-a" hidden></i>'), b = el('<i class="hands-b" hidden></i>'), thumb = bar.firstElementChild as HTMLElement
  slot.append(a, b, bar, box, menu)
  const chosen = (): void => {
    pick.firstElementChild!.textContent = STAT_SHORT[stat][0]!.toUpperCase() + STAT_SHORT[stat].slice(1)
    for (const m of menu.children) m.setAttribute('aria-checked', String((m as HTMLElement).dataset.k === stat))
    ;[...axis.children].forEach((x, i) => { x.setAttribute('aria-checked', String(i === +time)); (x as HTMLElement).tabIndex = i === +time ? 0 : -1 })
  }
  chosen()
  pick.title = STAT_TIP
  say.title = dat.title = readoutTip(U.speed, U.kmh / 3.6)
  const tell = (t: string): void => { put(note, t); clearTimeout(hush); if (t) hush = window.setTimeout(tell, HINT_MS, '') }

  // ---- the window ------------------------------------------------------------------------------------------------------
  // The window is in the axis's own unit, the metres of the selected lap or the seconds into it, as the desktop's is.
  const whole = (): number => Math.max(1, ...[v.primary, v.secondary, ...v.more].map((l) => (l ? (time ? l.timeS : v.at(l, metresOf(v.session!, l))) : 0)))
  const least = (): number => (time ? MIN_SPAN_S : MIN_SPAN_M)
  const clocks = new Map<Lap, Clock>()
  const clock = (l: Lap): Clock => clocks.get(l) ?? (clocks.set(l, clockOf(v.session!, l, l.n > 0 ? cap0(l) : 0)), clocks.get(l)!)
  /** Metre `m` of the selected lap on the axis, and back. */
  const along = (m: number): number => (time ? secsAt(clock(v.primary!), m) : m)
  const back = (x: number): number => (time ? metresAt(clock(v.primary!), x) : x)
  const now = (): [number, number] => v.win ?? [0, whole()]
  const proto = Object.getPrototypeOf(v) as SpeedChartView
  /** A place on the axis there is. */
  const xAt = (x: number): number => proto.xPx.call(v, x)
  const pxM = (): number => xAt(1) - xAt(0)
  const at = (px: number): number => (px - xAt(0)) / pxM()
  /** The window is `w` by hand; a burst of wheel or finger events is one drawing a frame. */
  function set(w: Win): void {
    if (!v!.primary) return
    if (v!.win !== mine || !w || document.querySelector('.map-scale')) {
      // a pass holds the chart, or a walk of the losses does: they let go of it (fetched long since, if one is)
      if (document.querySelector('.pass')) void import('./pass').then((m) => m.taken(!w))
    }
    v!.win = mine = w
    frame ||= requestAnimationFrame(() => { frame = 0; v!.rebuild() })
  }
  const zoom = (f: number, about: number): void => set(zoomed(now(), f, about, whole(), least()))
  const move = (m: number): void => { const w = v.win; if (w) set(held(w[0] + m, w[1] + m, whole(), least()) ?? null) }
  /** + and −: about the cursor where it is in sight, else about the middle. */
  const step = (f: number): void => { const [lo, hi] = now(), m = cursor(), c = m === null ? null : along(m); zoom(f, c !== null && c >= lo && c <= hi ? c : (lo + hi) / 2) }

  // ---- the laps laid over the selected one -----------------------------------------------------------------------------
  const lapN = (n: number | null): Lap | undefined => laps.find((l) => l.n === n)
  const deltas = new Map<number, LapDelta>()
  const deltaOf = (n: number): LapDelta | null => {
    if (best === null) return null
    if (!deltas.has(n)) { const d = lapDelta(s, n, best); if (d) deltas.set(n, d) }
    return deltas.get(n) ?? null
  }
  let level: LapDelta | null = null
  let compared = false
  /** Why no lap is laid over it. A lap of another recording is drawn as the second of two (reference.tsx). */
  const full = (): string => (store.get().reference ? 'A lap of another recording is the reference: take it off, then laps can be laid over each other' : 'Two laps are compared: C leaves the comparison, then laps can be laid over each other')
  /** Before the view lays its axes: which laps are drawn, and their Δ. */
  function fit(): void {
    const over = v!.primary && !v!.compare ? ticked.filter((n) => n !== v!.primary!.n).flatMap((n) => lapN(n) ?? []) : []
    compared = v!.compare
    // the best lap has no Δ of its own: with others beside it, it is their level line
    if (over.length && !v!.secondary && v!.primary!.n === best) v!.delta = level ??= lapDelta(s, best, best)
    v!.more = over
    v!.inks = SERIES.slice(1)
    v!.moreD = v!.delta ? over.flatMap((l) => { const d = deltaOf(l.n); return d ? [d.deltaS] : [] }) : []
  }
  /** WEB-190: of a line, the part in sight, and how long what comes before it is, for its dashes to lie as on the whole of it. Without a
   *  graphics chip a zoomed lap's dashes, most of them out of sight, were most of a drawing's time. */
  function seen(xy: Float32Array): [Float32Array, number] {
    const x0 = xAt(v!.xLo) - 4, x1 = xAt(v!.xMax) + 4
    let i = 0, run = 0, j = xy.length
    while (i + 4 < j && xy[i + 2]! < x0) { run += Math.hypot(xy[i + 2]! - xy[i]!, xy[i + 3]! - xy[i + 1]!); i += 2 }
    while (j - 4 > i && xy[j - 4]! > x1) j -= 2
    return [xy.subarray(i, j), run]
  }
  /** After it: their lines on its layer, under what is there. */
  function paint(): void {
    const p = v!.primary, g = v!.layer?.getContext('2d')
    if (!g || !p || !v!.more.length) return
    const { h, dpr } = v!.size, x0 = xAt(v!.xLo)
    g.save()
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.beginPath()
    g.rect(x0, 18, xAt(v!.xMax) - x0, h - 36)
    g.clip()
    g.globalCompositeOperation = 'destination-over'
    g.lineWidth = 1.5
    g.lineJoin = 'round'
    const draw = (xy: Float32Array): void => { const [part, run] = seen(xy); g.lineDashOffset = run; strokePolyline(g, part) }
    v!.more.forEach((l, k) => {
      // the fastest lap ticked: its own line, not hidden under the grey one it has anyway
      g.globalCompositeOperation = l.n === v!.secondary?.n ? 'source-over' : 'destination-over'
      g.strokeStyle = SERIES[k + 1]!
      g.setLineDash(DASH[k + 1]!.map((d) => d * 1.5))
      draw(traced(v!.session!, l))
      const d = v!.moreD[k]
      if (!d) return
      const xy = new Float32Array(2 * DELTA_GRID_N)
      // at the same places as the selected lap's own Δ, or on this lap's clock there
      const on = time ? l : p, own = (time ? deltaOf(l.n)! : v!.delta!).own
      for (let i = 0; i < DELTA_GRID_N; i++) { xy[2 * i] = v!.xPx(own[i]! - cap0(on), on); xy[2 * i + 1] = v!.dPx(d[i]!) }
      draw(xy)
    })
    g.restore()
  }
  const swatch = (k: number): string => `<svg viewBox="0 0 24 2" aria-hidden="true"><path d="M0 1h24" stroke="${SERIES[k]}" stroke-width="2" stroke-dasharray="${DASH[k]!.map((d) => d * 1.5).join(' ')}"/></svg>`
  /** The curves' names, each one's way off the chart, and the ticks in the table. */
  function legend(): void {
    const p = v!.primary, prov = s.track.provisional
    key.hidden = !p || !v!.more.length
    key.replaceChildren(...(key.hidden ? [] : [
      el(`<span>${swatch(0)}${curveName(p!, best, prov)}</span>`),
      ...v!.more.map((l, k) => {
        const e = el(`<button type="button" title="Take lap ${l.n} off the chart" aria-label="${curveName(l, best, prov)}: take it off the chart">${swatch(k + 1)}${curveName(l, best, prov)}<span aria-hidden="true">×</span></button>`)
        e.onclick = () => { lay(l.n, false); (key.querySelector<HTMLElement>('button') ?? drop).focus() }
        return e
      }),
    ]))
    canvas!.setAttribute('aria-label', v!.describe())
    marks()
    document.dispatchEvent(new Event('pacer:laid')) // the map draws them too (mapHands.ts)
  }
  function marks(): void {
    const sel = store.get().selectedLapN
    for (const tr of table!.tBodies[0]?.rows ?? []) {
      const n = Number(tr.id.slice(3)), l = lapN(n)
      if (!l?.valid) continue
      let input = tr.querySelector<HTMLInputElement>('.lay input')
      if (!input) {
        const e = el(`<label class="lay"><input type="checkbox" aria-label="Lap ${n} on the chart"></label>`)
        input = e.firstElementChild as HTMLInputElement
        e.onclick = (ev) => ev.stopPropagation() // the row's click plays the lap
        e.onmousedown = (ev) => ev.preventDefault() // nor does the keyboard leave the page's keys for a box pressed
        input.onchange = () => lay(n, (e.firstElementChild as HTMLInputElement).checked)
        ;(tr.querySelector('.on-chart') ?? tr.cells[0]!).append(e)
      }
      const k = v!.more.findIndex((x) => x.n === n)
      input.checked = ticked.includes(n)
      input.disabled = compared || n === sel
      input.parentElement!.title = compared ? full() : `Lay lap ${n} over the selected lap on the chart (Ctrl or ⌘ click)`
      input.style.setProperty('--lay', k < 0 ? '' : SERIES[k + 1]!)
    }
  }
  /** Lap `n` on the chart or off it; past the cap the slowest goes, and the strip says so. */
  function lay(n: number, on: boolean): void {
    const sel = store.get().selectedLapN
    if (n === sel || !lapN(n)?.valid) return
    if (compared) return tell(full())
    ticked = ticked.filter((x) => x !== n)
    if (on) ticked = [...ticked, n].sort((x, y) => x - y)
    const asked = laps.filter((l) => l.n === sel || ticked.includes(l.n)), kept = capped(asked, sel)
    tell(asked.length > MAX_LAPS ? capNotice(asked, kept) : '')
    ticked = ticked.filter((x) => x === sel || kept.includes(x))
    if (!ticked.some((x) => x !== sel) && !v!.secondary && v!.primary?.n === best) v!.delta = null
    v!.rebuild()
  }

  // ---- the readout -----------------------------------------------------------------------------------------------------
  let memo: { l: Lap; u: number; time: boolean; k: Curves | null } | null = null
  /** Along the axis there is: the best lap's metres, or this lap's clock. */
  function curve(l: Lap): Curves | null {
    if (memo?.l !== l || memo.u !== U.kmh || memo.time !== time) {
      const k = curves(s, l, U.kmh)
      memo = { l, u: U.kmh, time, k: k && time ? onClock(k) : k }
    }
    return memo.k
  }
  const cap0 = (l: Lap): number => s.lapEdges?.[4 * laps.indexOf(l)] ?? 0
  const fmt = (x: number): string => (time ? fmtClock(x) : `${pyFixed(x * U.m, 0)} ${U.dist}`)
  /** Metres into the selected lap where the playhead is; null outside it. */
  const cursor = (): number | null => { const l = v.primary, i = v.marker; return l && i !== null && i >= l.startIdx && i <= l.endIdx ? s.dist[i]! - s.dist[l.startIdx]! : null }
  function fixAt(l: Lap, t: number): number {
    let lo = l.startIdx, hi = l.endIdx
    while (lo < hi) { const m = (lo + hi) >> 1; if (s.t[m]! < t) lo = m + 1; else hi = m }
    return lo > l.startIdx && t - s.t[lo - 1]! < s.t[lo]! - t ? lo - 1 : lo
  }
  function read(): void {
    const l = v!.primary, k = l && curve(l), i = v!.marker, d = v!.delta
    if (!l || !k) return put(say, '')
    const c = cursor(), w = v!.win, o = cap0(l), ref = v!.secondary?.n === -1 // app/reference.tsx: its Δ is along this lap's own metres
    // from a place on the axis, and from a metre of the lap, to the curves' own x; a loaded reference's Δ lies along this lap's metres
    const grid = (x: number): number => (time ? x : place(k, x + o)), dx = ref && !time ? (x: number) => x + o : grid
    const refX = (): ArrayLike<number> => (time ? d!.dist.map((m) => secsAt(clock(l), m - o)) : d!.dist)
    const words = { unit: U.speed, base: ref ? 'gap to the reference' : !v!.secondary && !v!.more.length ? 'gap to ideal' : v!.compare ? `gap to lap ${v!.secondary!.n}` : 'gap to best' }
    let speed: number | null = null, delta: number | null = null
    if (stat === 'current') {
      if (c !== null) { speed = s.speed[i!]! * U.kmh; delta = d && v!.deltaAtSample(v!.session!, l, i!) }
    } else {
      const [lo, hi] = w ? [grid(w[0]), grid(w[1])] : [0, k.x[k.x.length - 1]!]
      speed = windowStat(k.x, k.speed, lo, hi, stat)
      const xs = d && ref ? refX() : k.x // against the ideal, the curve carries no metres of its own
      delta = d && windowStat(xs, d.deltaS, w ? dx(w[0]) : 0, w ? dx(w[1]) : xs[xs.length - 1]!, stat)
    }
    // On a phone it is one line (WEB-183): the laps' table and the choice under it say the lap and the figure, and a second line that
    // came with the cursor moved the table under the finger. On a tablet a second line, in a wide font, took 18 px off the map (WEB-196).
    if (c === null && stat === 'current' && !w && datum === null) return put(say, v?.session?.timing?.logger ? 'Drag along the chart to move the kart' : 'Drag along the chart to move the video')
    const line = windowLine(l.n, w && [fmt(w[0]), fmt(w[1])], stat, speed, delta, words)
    put(say, line.replace(/^lap \d+ · window (whole lap)?(.*) · \S+ {3}/, (_, all, part) => (all ? '' : `${part}   `)))

    // the datum, and the letters by their place: A is always the earlier end
    const dm = datum === null ? null : datum * metresOf(s, l), x = dm === null ? 0 : v!.xPx(dm), cx = c === null ? 0 : v!.xPx(c)
    const inside = (px: number): boolean => px >= xAt(v!.xLo) - 1 && px <= xAt(v!.xMax) + 1
    drop.setAttribute('aria-pressed', String(dm !== null))
    dat.hidden = dm === null
    a.hidden = dm === null || !inside(x)
    b.hidden = dm === null || c === null || !inside(cx)
    if (dm === null) return
    a.style.transform = `translateX(${Math.round(x)}px)`
    b.style.transform = `translateX(${Math.round(cx)}px)`
    a.dataset.cap = c === null || dm <= c ? 'A' : 'B'
    b.dataset.cap = c === null || dm <= c ? 'B' : 'A'
    const [one, two, three] = dat.children as unknown as [HTMLElement, HTMLElement, HTMLElement]
    const alone = (t: string): void => { put(one, t); put(two, ''); put(three, '') }
    if (c === null) return alone(DATUM_ALONE)
    const ga = grid(along(dm)), gb = grid(along(c)), fa = fixAt(l, l.startT + timeAt(k, dm + o))
    const iv = Math.abs(dm - c) < 0.01 ? null : interval(k.x, k.speed, ga, gb, Math.abs(clockAt(k, gb) - clockAt(k, ga)), Math.abs(dm - c), s.speed[fa]! * U.kmh, s.speed[i!]! * U.kmh)
    if (!iv) return alone(`Measuring from ${fmt(along(dm))}: drag along the chart to the other end`)
    const lines = datumLines(iv, d && (ref ? deltaOn({ ...k, x: Float64Array.from(refX()) }, d.deltaS, dx(along(dm)), dx(along(c))) : deltaOn(k, d.deltaS, ga, gb)), `${pyFixed(iv.dd * U.m, 1)} ${U.dist}`, words)
    put(one, lines[0]); put(two, lines[1]); put(three, lines[2])
  }
  /** Seconds into the lap at `own` metres of its odometer. */
  const timeAt = (k: Curves, own: number): number => {
    let lo = 0, hi = k.c.dist.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k.c.dist[m]! <= own) lo = m; else hi = m }
    const d0 = k.c.dist[lo]!, d1 = k.c.dist[hi]!, t0 = k.c.elapsed[lo]!
    return d1 > d0 ? t0 + (Math.min(1, Math.max(0, (own - d0) / (d1 - d0)))) * (k.c.elapsed[hi]! - t0) : t0
  }
  /** What stands still between two drawings: the grip on the axis, the buttons, the datum's height. */
  function furniture(): void {
    const w = v!.win, l = v!.primary, { h } = v!.size
    box.hidden = !l
    // On a phone one row holds either what undoes a zoom or the choice of axis, which would undo it too (chartHands.css).
    const on = document.activeElement
    box.classList.toggle('part', !!w)
    if (on && ctl.contains(on) && !on.getClientRects().length) more.focus()
    all.setAttribute('aria-disabled', String(!w))
    less.setAttribute('aria-disabled', String(!w))
    if (bar.hidden !== !w) { if (document.activeElement === bar) more.focus(); bar.hidden = !w }
    if (l && w) {
      const m = whole(), x0 = xAt(w[0]), width = xAt(w[1]) - x0, u = time ? 1 : U.m, digits = time ? 1 : 0
      Object.assign(bar.style, { left: `${x0}px`, width: `${width}px`, top: `${canvas!.offsetTop + h - 22}px` })
      Object.assign(thumb.style, { left: `${(100 * w[0]) / m}%`, width: `${(100 * (w[1] - w[0])) / m}%` })
      const to = (n: string, t: string): void => bar.setAttribute(`aria-${n}`, t)
      to('valuemin', '0'); to('valuemax', pyFixed((m - w[1] + w[0]) * u, digits)); to('valuenow', pyFixed(w[0] * u, digits))
      to('valuetext', `${fmt(w[0])} to ${fmt(w[1])} of ${fmt(m)}`)
    }
    a.style.top = `${canvas!.offsetTop + 22}px`
    a.style.height = `${Math.max(0, h - 44)}px`
    b.style.top = `${canvas!.offsetTop + h - 22}px`
  }

  // ---- on the view, the marker and the store ---------------------------------------------------------------------------
  // The prototype's, asked each time: app/chartInk.ts puts its own there, before this chunk or after it.
  const marker = chartMarker.current
  let shown = ''
  /** The view on the axis that is chosen. `whose`: the lap the view itself is drawing. */
  let whose: Lap | null = null
  const OWN = ['unit', 'xPx', 'polyline', 'setMarker', 'sampleAt', 'along'] as const
  const traced = (S: Session, l: Lap): Float32Array => { whose = l; const xy = proto.polyline.call(v, S, l); whose = null; return xy }
  function setAxis(): void {
    if (time) {
      v!.unit = { m: 1, dist: 's' }
      v!.xPx = (d, l) => { const p = l === undefined ? (whose ?? v!.primary) : l; return xAt(p ? secsAt(clock(p), d) : d) }
      v!.setMarker = (i) => { // it may stand on the lap beside the selected one
        const b = v!.secondary, p = v!.primary
        whose = b && i !== null && i >= b.startIdx && i <= b.endIdx && !(p && i >= p.startIdx && i <= p.endIdx) ? b : null
        proto.setMarker.call(v, i)
        whose = null
      }
      v!.sampleAt = (x) => (v!.primary ? fixAt(v!.primary, v!.primary.startT + at(x - canvas!.getBoundingClientRect().left)) : null)
      v!.along = (n, w) => { const l = lapN(n); return l ? (w.map((m) => secsAt(clock(l), m)) as [number, number]) : w }
    } else for (const k of OWN) Reflect.deleteProperty(v!, k)
    v!.polyline = (S, l) => { const xy = traced(S, l); return v!.compare ? xy : seen(xy)[0] }   // the solid ones
  }
  setAxis()
  v.rebuild = () => {
    fit()
    // The picture is put on the page once, when all is drawn (WEB-190), not after each part of it.
    const own = Object.hasOwn(v, 'setMarker') && v.setMarker
    v.setMarker = () => {}
    const w = v.win
    if (time && v.primary) v.win ??= [0, whole()] // the view's own whole is the laps' metres
    try { proto.rebuild.call(v) } finally { if (own) v.setMarker = own; else Reflect.deleteProperty(v, 'setMarker') }
    v.win = w
    paint()
    v.setMarker(v.marker)
    furniture()
    const k = `${v.primary?.n}|${v.more.map((l) => l.n)}|${v.compare}|${store.get().selectedLapN}`
    if (k !== shown) { shown = k; legend() }
    read()
  }
  v.describe = () => proto.describe.call(v).replace('distance', time ? 'time' : 'distance') + (v.more.length ? `; with ${v.more.map((l) => curveName(l, best, s.track.provisional)).join(', ')} laid over it` : '')
  chartMarker.current = (i) => { marker?.(i); read() }
  // Another lap is shown whole, as the desktop refits its charts, unless a pass has framed it; a tick is a tick until it is taken off.
  const off = store.subscribe((st) => {
    if (st.selectedLapN === was) return
    was = st.selectedLapN
    reach = 0
    if (v.win && v.win === mine) v.win = null
    mine = null
  })

  // ---- the hands -------------------------------------------------------------------------------------------------------
  const px = (e: { clientX: number }): number => e.clientX - canvas.getBoundingClientRect().left
  const dropAt = (m: number): void => { const l = v.primary; if (l) { datum = Math.min(1, Math.max(0, m / metresOf(s, l))); read() } }
  /** The datum is nearer than the cursor, and near. */
  const onDatum = (x: number, reachPx: number): boolean => {
    const l = v.primary, c = cursor()
    if (!l || datum === null || a.hidden) return false
    const d = Math.abs(x - v.xPx(datum * metresOf(s, l)))
    return d <= reachPx && (c === null || d < Math.abs(x - v.xPx(c)))
  }
  let mode: '' | 'wait' | 'scrub' | 'datum' | 'pan' | 'pinch' | 'done' = '', from = 0, fromWin: [number, number] = [0, 1]
  const fingers = new Map<number, number>()
  let ends: [number, number, number, number] = [0, 0, 0, 0] // the two fingers' ids and the metres under each
  const mineNow = (e: Event): void => { e.stopImmediatePropagation(); e.preventDefault() }
  const down = (e: PointerEvent): void => {
    if (e.button || !v.primary) return
    const x = px(e)
    if (e.pointerType === 'touch') { // the first finger's scrub waits to see whether a second comes
      mineNow(e)
      fingers.set(e.pointerId, x)
      if (fingers.size === 1) { mode = onDatum(x, 18) ? 'datum' : 'wait'; from = x }
      else if (fingers.size === 2) {
        mode = 'pinch'
        const [p, q] = [...fingers].sort((m, n) => m[1] - n[1]) as [[number, number], [number, number]]
        ends = [p[0], q[0], at(p[1]), at(q[1])]
      }
      return
    }
    if (onDatum(x, 5)) mode = 'datum'
    else if (e.shiftKey && v.win) { mode = 'pan'; from = x; fromWin = now() }
    else return void (mode = '')
    mineNow(e)
    canvas.setPointerCapture(e.pointerId)
  }
  const drag = (e: PointerEvent): void => {
    const x = px(e), touch = fingers.has(e.pointerId)
    if (!touch && !canvas.hasPointerCapture(e.pointerId)) { canvas.style.cursor = onDatum(x, 5) ? 'col-resize' : 'crosshair'; return }
    if (!touch && !mode) return // the view's own scrub
    mineNow(e)
    if (touch) fingers.set(e.pointerId, x)
    if (mode === 'wait' && Math.abs(x - from) > SLOP_PX) mode = 'scrub'
    if (mode === 'scrub') v.scrub(e)
    else if (mode === 'datum') dropAt(back(at(x)))
    else if (mode === 'pan') { const m = (from - x) / pxM(); set(held(fromWin[0] + m, fromWin[1] + m, whole(), least())) }
    else if (mode === 'pinch') {
      const x0 = xAt(v.xLo), plot = xAt(v.xMax) - x0, p = fingers.get(ends[0]), q = fingers.get(ends[1])
      if (p === undefined || q === undefined) return
      const k = (ends[3] - ends[2]) / Math.max(12, q - p), mid = (ends[2] + ends[3]) / 2, lo = mid - ((p + q) / 2 - x0) * k
      set(held(lo, lo + plot * k, whole(), least()))
    }
  }
  const up = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') { if (mode) { mode = ''; mineNow(e) } return }
    if (!fingers.delete(e.pointerId)) return
    if (mode === 'wait' && e.type === 'pointerup') v.scrub(e) // a tap
    mode = fingers.size ? 'done' : ''
  }
  const wheel = (e: WheelEvent): void => {
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, side = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      zoom(Math.exp(-Math.min(40, Math.max(-40, e.deltaY * unit)) * 0.0125), at(px(e)))
    } else if (v.win && Math.abs(side) > (e.shiftKey ? 0 : Math.abs(e.deltaY))) { e.preventDefault(); move((side * unit) / pxM()) }
    // else it is the page's
  }
  // Safari's trackpad pinch: events of its own, which a pair of fingers on a phone sends as well.
  let grown = 1
  const pinch = (e: Event): void => {
    const g = e as Event & { scale: number; clientX: number }
    e.preventDefault()
    if (e.type === 'gesturechange' && !fingers.size) zoom(g.scale / grown, at(px(g)))
    grown = e.type === 'gesturestart' ? 1 : g.scale
  }
  canvas.addEventListener('pointerdown', down, true)
  canvas.addEventListener('pointermove', drag, true)
  canvas.addEventListener('pointerup', up, true)
  canvas.addEventListener('pointercancel', up, true)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('gesturestart', pinch)
  canvas.addEventListener('gesturechange', pinch)

  const datumKey = (): void => {
    const l = v.primary, c = cursor()
    if (datum !== null) { datum = null; read() } else if (!l || c === null) tell('Nothing to measure from: play or drag to a place in this lap first')
    else { tell(''); dropAt(c) }
  }
  for (const x of [drop, less, more, all]) x.onmousedown = (e) => e.preventDefault() // the keyboard stays where it was
  drop.onclick = datumKey
  less.onclick = () => step(1 / STEP)
  more.onclick = () => step(STEP)
  all.onclick = () => set(null)
  pick.onclick = () => {
    menu.togglePopover()
    if (!menu.matches(':popover-open')) return
    const at = pick.getBoundingClientRect(), h = menu.offsetHeight
    Object.assign(menu.style, { left: `${Math.max(12, Math.min(innerWidth - menu.offsetWidth - 12, at.left))}px`, top: `${at.top - h - 6 >= 12 ? at.top - h - 6 : at.bottom + 6}px` })
    menu.querySelector<HTMLElement>('[aria-checked=true]')?.focus()
  }
  menu.onclick = (e) => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k as Stat | undefined
    if (!k) return
    stat = k
    chosen()
    menu.hidePopover()
    pick.focus()
    read()
  }
  menu.onkeydown = (e) => {
    const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, n = menu.children.length
    if (!way) return
    e.preventDefault()
    e.stopPropagation()
    ;(menu.children[([...menu.children].indexOf(document.activeElement!) + way + n) % n] as HTMLElement).focus()
  }
  // Another axis: the whole lap (PlotsView._on_mode_changed: the window is in the old one's unit), and the datum stays at its place.
  const toAxis = (i: number): void => {
    if (time === !!i) return
    if (v.win) set(null)
    time = !!i
    chosen()
    setAxis()
    v.rebuild()
    canvas.setAttribute('aria-label', v.describe())
  }
  ;[...axis.children].forEach((x, i) => ((x as HTMLElement).onclick = () => toAxis(i)))
  axis.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    toAxis(+(e.key === 'ArrowRight'))
    ;(axis.children[+time] as HTMLElement).focus()
  }

  let grip = NaN
  bar.onpointerdown = (e) => {
    if (e.button) return
    e.preventDefault()
    bar.focus({ preventScroll: true })
    bar.setPointerCapture(e.pointerId)
    const [lo, hi] = now(), r = bar.getBoundingClientRect(), m = ((e.clientX - r.left) / r.width) * whole()
    grip = m >= lo && m <= hi ? m - lo : (hi - lo) / 2
    move(m - grip - lo)
  }
  bar.onpointermove = (e) => { if (bar.hasPointerCapture(e.pointerId)) { const r = bar.getBoundingClientRect(); move(((e.clientX - r.left) / r.width) * whole() - grip - now()[0]) } }
  bar.onkeydown = (e) => {
    const [lo, hi] = now(), span = hi - lo, k = e.key, far = e.shiftKey || k.startsWith('Page') ? 1 : 0.1
    const m = k === 'ArrowLeft' || k === 'PageUp' ? -far * span : k === 'ArrowRight' || k === 'PageDown' ? far * span : k === 'Home' ? -lo : k === 'End' ? whole() - hi : NaN
    if (m !== m || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    e.stopPropagation()
    move(m)
  }

  // On the document, so before the pass's (on the window): the window is let go before the pass is.
  const keys = (e: KeyboardEvent): void => {
    const on = e.target as HTMLElement | null, k = e.key.toLowerCase()
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || on?.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') && !on?.closest('.lay')) ||
      on?.closest('dialog') || document.fullscreenElement || document.querySelector('.slot-video.fs') || !canvas.getClientRects().length) return
    if (k === '+' || k === '=') step(STEP)
    else if (k === '-' || k === '_') step(1 / STEP)
    else if (k === '0' && v.win) set(null)
    else if (k === 'escape' && v.win && v.win === mine) set(null)
    else if (k === 'd' && !e.repeat) datumKey()
    else return
    e.preventDefault()
  }
  document.addEventListener('keydown', keys)

  // ⌘ or Ctrl with a click, Shift with ↑ ↓ on the table: Qt's own, as the desktop's table has them.
  const rowClick = (e: MouseEvent): void => {
    const tr = (e.target as Element).closest('tbody tr')
    if (!tr || e.button || !(e.metaKey || e.ctrlKey) || (e.target as Element).closest('button, .lay')) return
    e.stopPropagation()
    e.preventDefault()
    const n = Number(tr.id.slice(3))
    lay(n, !ticked.includes(n))
  }
  const rowKey = (e: KeyboardEvent): void => {
    const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!way || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.target !== table) return
    e.stopPropagation()
    e.preventDefault()
    const rows = lapRows(store.get()), i = rows.findIndex((l) => l.n === store.get().selectedLapN), back = reach * way < 0, to = rows[i + (back ? reach : reach + way)]
    if (i < 0 || !to || to.n === was) return
    lay(to.n, !back)
    reach += way
    document.getElementById(`lap${to.n}`)?.scrollIntoView({ block: 'nearest' })
  }
  table.addEventListener('click', rowClick, true)
  table.addEventListener('keydown', rowKey, true)

  laid.current = {
    on: () => v.more.map((l) => l.n),
    toggle: (n) => lay(n, !ticked.includes(n)),
    why: () => (compared ? full() : ''),
    ink: (n) => { const k = v.more.findIndex((l) => l.n === n); return k < 0 ? '' : SERIES[k + 1]! },
  }
  const ro = new ResizeObserver(() => main.style.setProperty('--hands', `${box.offsetHeight}px`))
  ro.observe(box)
  v.rebuild()

  return {
    marks,
    stop() {
      laid.current = null
      cancelAnimationFrame(frame)
      clearTimeout(hush)
      ro.disconnect()
      off()
      if (v.win && v.win === mine) v.win = null
      Object.assign(v, { more: [], moreD: [] })
      Reflect.deleteProperty(v, 'rebuild')
      for (const k of ['describe', ...OWN]) Reflect.deleteProperty(v, k)
      if (chartMarker.current) chartMarker.current = marker
      canvas.removeEventListener('pointerdown', down, true)
      canvas.removeEventListener('pointermove', drag, true)
      canvas.removeEventListener('pointerup', up, true)
      canvas.removeEventListener('pointercancel', up, true)
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('gesturestart', pinch)
      canvas.removeEventListener('gesturechange', pinch)
      document.removeEventListener('keydown', keys)
      table.removeEventListener('click', rowClick, true)
      table.removeEventListener('keydown', rowKey, true)
      for (const e of table.querySelectorAll('.lay')) e.remove()
      for (const e of [a, b, bar, box, menu]) e.remove()
    },
  }
}
