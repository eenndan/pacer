// The studio's state (WEB-212): one store, so that charts, map, videos and lists are one thing. Two kinds of change:
//   set(…)     what a component draws again for (laps, focus, window, part, speed …);
//   cursor(f)  the place on the lap, which moves every frame: subscribers paint, nothing is rendered.
import { toast } from '../kit/toast'
import { fits, ofOne, postedOne, settled } from './storeLaps'
import { useEffect, useReducer, useRef } from 'preact/hooks'
import { reducedMotion } from '../kit/theme'
import type { LapPost, LapTelemetry, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { asOne, askCompare, forget, lentTo, wandered } from './ask'
import type { Laid } from './lay'
import { WHOLE, held } from './axis'
import { filmOf, nameOf } from './names'
import type { Usually } from './mostly'
import { type Axis, type Channel, type CompareAnswer, type CompareAsk, type CompareEngine, type Lock, MAX_LAPS, type MapShows, type Part, type Span, type Tab, type View } from './types'

/** A lap in the tray. */
export interface Slot {
  /** What the address calls it: a post's id, `open-3` (the open recording) or `rec:<recording>.<lap>` (my library). */
  key: string
  post: LapPost
  tele: LapTelemetry | null
  /** Read from this browser, never shared: it can be neither linked to nor posted. */
  local?: boolean
  failed?: string
  /** Its recording leaves it out of the best (off the line, a GPS dropout). */
  unclean?: boolean
  /** The day it was driven, `2026-12-19`, where the file it came in says so (WEB-306); its post has the day it was sent. */
  drivenOn?: string
  /** The recording it was posted from, by its token; '': this browser does not know. */
  from?: string
  /** The post itself, not as a list has it: with its film. */
  whole?: boolean
  /** Put here to play one pass of a corner (WEB-333): the next one takes its place. */
  pass?: boolean
}
export interface State {
  slots: Slot[]
  outline: Track['outline']
  /** The laps laid on one another; null until the worker has answered: the charts then draw the laps as they are. */
  answer: CompareAnswer | null
  /** Whose losses are listed: an index into slots, never 0 once there are two. */
  focus: number
  /** What charts and map show, and what the videos keep to: a hand on the chart moves the first at once, the second when it rests. */
  window: Span; stretch: Span
  part: number | null
  /** By a part's index: where one of the two passes is not what its driver mostly does there (Usual.tsx, WEB-306). */
  odd: Record<number, string>
  /** What the driver in focus mostly loses here (Usual.tsx, WEB-333); null: not known, or too few laps. `by`: what the list and the headline are of. */
  usual: Usually | null; by: 'lap' | 'usual'
  /** Of which laps it is settled which list opens; and that a line over the films names the first of the ranking, on arrival (Arrive.tsx). */
  ranked: { of: CompareAnswer; focus: number } | null; names: boolean
  sync: Lock
  /** The films are read to lay the laps by them (SRV-63): said until it is done and shown. */ matching: boolean
  playing: boolean; rate: number; loop: boolean
  /** The chart's rows, top to bottom. */
  channels: Channel[]; axis: Axis
  /** The tab under the films that was pressed; null: none yet. */ tab: Tab | null
  /** What the map was asked to show; null: what the page thinks best there. */
  shows: MapShows | null
  /** Where no lap has a film: the whole track stays in sight, no camera goes along. */ far: boolean
  pair: [number, number]
  race: boolean
  /** How the two pictures lie, once it was chosen here or named by the address (WEB-255). */
  view?: View
}
export const ALL: readonly Channel[] = ['delta', 'speed', 'diff', 'across', 'along', 'pedals']
type Hear = () => void

const CHANNELS_KEY = 'pacer.compare.channels', AXIS_KEY = 'pacer.compare.axis'
/** The rows there are of what a store or an address says, each once. */
export const rowsOf = (v: readonly string[]): Channel[] => [...new Set(v)].filter((c): c is Channel => (ALL as readonly string[]).includes(c))
const axisKept = (): Axis => { try { return localStorage.getItem(AXIS_KEY) === 's' ? 's' : 'm' } catch { return 'm' } }
/** Those a page of this width begins with. */
export const usualRows = (): Channel[] => (matchMedia('(max-width: 1099px)').matches ? ['delta', 'speed'] : ['delta', 'speed', 'pedals'])
const channelsKept = (): Channel[] => {
  try { const v = JSON.parse(localStorage.getItem(CHANNELS_KEY) ?? 'null') as Channel[] | null; if (Array.isArray(v)) { const ok = rowsOf(v); if (ok.length) return ok } } catch { /* the usual ones */ }
  return usualRows()
}

const NONE = {}
/** A corner is found again by its metres: the films may have moved its ends since. */
const NEAR_M = 12
/** From how much a corner's time that has changed is told of: it shows in the tenths. */
const TOLD_MS = 50
export class Studio {
  s: State = { slots: [], outline: [], answer: null, odd: NONE, usual: null, by: 'lap', ranked: null, names: false, focus: 0, window: WHOLE, stretch: WHOLE, part: null, sync: 'place', matching: false, playing: false, rate: 1, loop: true, channels: channelsKept(), axis: axisKept(), tab: null, shows: null, far: false, pair: [0, 1], race: false }
  at = 0
  /** Where the pointer is: a second, thin line. */
  hover: number | null = null
  /** The player's (ComparePlayer.tsx `sync`). */
  readonly sync: { current: CompareEngine | null } = { current: null }
  /** "Save a picture", the player's too: on a phone it was behind the sliders alone, where three of three did not look. */
  readonly shoot: { current: (() => void) | null } = { current: null }
  get engine(): CompareEngine | null { return this.sync.current }
  /** The films play by themselves (Arrive.tsx): nobody chose the place they are at, and no address says it. */
  held = false
  /** The place an address names inside the corner it names: a new stretch is begun at its start, and every such link lost it (SRV-95). */
  stay: number | null = null
  /** Play once the player has gone to the new stretch. */
  start = false
  /** The reader, or an address, said which list it is: nothing turns it over any more. */
  chose = false
  /** SRV-62: the post this was opened from, and how its author had two of the laps on one another by their films. */
  of = ''
  posted: Laid | null = null
  /** The address whose laps are on the table, as the page was given it (ComparePage.tsx). */
  read = ''
  /** The lap on whose places the post it was opened from has the two, where that is the second here (analyses/turned.ts, SRV-104.31): an answer turned for its reader keeps its corners. '': the first, as always. */
  base = ''
  private get baseAt(): 0 | 1 { return this.base && this.s.slots.length === 2 && this.s.slots[1]!.key === this.base ? 1 : 0 }
  /** How long the lap is by which places are told in an address, m. */
  get lengthM(): number { return this.s.slots[this.baseAt]!.post.trace.lengthM }
  /** `f` of the table as a share of the first lap: what is posted from here is laid on that. */
  onFirst(f: number): number { const w = this.baseAt ? this.s.answer?.laps[0]?.warp : null; return w ? atFraction(w, f) : f }
  get turned(): boolean { return this.baseAt === 1 }
  /** From here on laid on the first lap, as every table is: other laps, or a talk that others play on it. What is looked at stays where it is on the track. */
  private toFirst(): void {
    if (this.turned && this.s.answer) { const on = (v: Span): Span => (v === WHOLE ? v : [this.onFirst(v[0]), this.onFirst(v[1])]), at = this.onFirst(this.at); this.set({ window: on(this.s.window), stretch: on(this.s.stretch) }); this.moveTo(at) }
    this.base = ''
  }
  async ownPlaces(): Promise<void> { if (this.turned) { this.toFirst(); await this.ask() } }
  private readonly heard = new Set<Hear>()
  private readonly moved = new Set<Hear>()
  private turn = 0

  set(p: Partial<State>): void {
    if (Object.entries(p).every(([k, v]) => this.s[k as keyof State] === v)) return
    this.s = { ...this.s, ...p }
    for (const f of [...this.heard]) f()
    if (p.playing === false && this.late) this.laid()
  }
  /** The reader's own choice of rows and axis is kept; that of a link somebody sent is not (`set`). */
  rows(channels: Channel[]): void { if (channels.length) { this.set({ channels }); try { localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels)) } catch { /* until the page is left */ } } }
  along(axis: Axis): void { this.set({ axis }); try { localStorage.setItem(AXIS_KEY, axis) } catch { /* until the page is left */ } }
  /** A row put in or out. It goes in after those that stand before it by habit. */
  row(ch: Channel): void {
    const was = this.s.channels
    if (was.includes(ch)) return this.rows(was.filter((c) => c !== ch))
    const at = Math.max(-1, ...was.map((c, i) => (ALL.indexOf(c) < ALL.indexOf(ch) ? i : -1)))
    this.rows([...was.slice(0, at + 1), ch, ...was.slice(at + 1)])
  }
  on(f: Hear): () => void { this.heard.add(f); return () => { this.heard.delete(f); if (!this.heard.size) this.films?.abort() } }
  onCursor(f: Hear): () => void { this.moved.add(f); return () => void this.moved.delete(f) }

  // ---- the cursor ----
  /** The place shown; told by the engine as it plays. */
  moveTo(f: number): void {
    const round = f < this.at - 0.01 && this.s.playing
    this.at = Math.min(1, Math.max(0, f))
    // Stepped or sent on while a mouse rests on the chart: the figures there are of the films again.
    if (!this.s.playing) this.hover = null
    if (round && this.late) this.laid()
    for (const g of this.moved) g()
  }
  /** The reader puts it there: the pictures follow. */
  seek(f: number): void {
    this.stay = null
    this.moveTo(f)
    this.engine?.seek(this.at)
  }
  hoverAt(f: number | null): void {
    if (this.hover === f) return
    this.hover = f
    for (const g of this.moved) g()
  }
  /** A pointer over a chart or the map has a thin line of its own, and the figures there. Where the films stand is for a press to say: a mouse on its way to a button took them along (SRV-104). */
  point(f: number, how: 'hover' | 'press'): void {
    if (how === 'hover') this.hoverAt(f)
    else { this.hover = null; this.seek(f) }
  }
  toggle(): void { this.engine?.toggle() }

  // ---- the laps ----
  get laps(): LapTelemetry[] {
    const { answer, slots } = this.s
    return answer && answer.laps.length === slots.length ? answer.laps.map((a) => a.lap) : slots.map((x) => x.tele ?? x.post.trace)
  }
  /** Seconds from the reference to a lap, whole laps. */
  gapOf = (i: number): number => (this.s.slots[i] ? this.s.slots[i]!.post.lapTimeS - this.s.slots[0]!.post.lapTimeS : 0)

  /** The one way in for laps: whatever cannot be set beside the first is left out, and why is said. Two tracks have no gap between them. */
  setSlots(all: Slot[], focus?: number): void {
    const why = all.map((x, i) => (i ? fits(all[0]!, x) : null)), no = why.find(Boolean)
    // What is known already of a lap on the table stays: the page asks for its telemetry once a lap, and an address that came while the laps were
    // loading brought the same ones again without it, to be waited for for good (WEB-321).
    const slots = all.flatMap((x, i) => { const had = x.tele ? null : this.s.slots.find((y) => y.key === x.key); return why[i] ? [] : [had ? { ...had, ...x, tele: had.tele } : x] })
    if (no) toast(no, { bad: true })
    // The two may change places; with another lap it is no longer the post's comparison.
    if (this.base && this.s.slots.length && !(slots.length === 2 && slots.every((x) => this.s.slots.some((y) => y.key === x.key)))) this.toFirst()
    const was = this.s.slots[this.s.focus]?.key, kept = slots.findIndex((x) => x.key === was), mine = slots.findIndex((x, i) => i > 0 && x.post.mine)
    const f = slots.length < 2 ? 0 : focus ?? (kept > 0 ? kept : mine > 0 ? mine : 1)
    // Another reference, a lap more or less: the corner that is looked at stays the one looked at.
    if (this.s.slots.length) this.wanted = this.partName()
    const keep = this.s.slots.length > 0 && slots.length > 1
    // The two on video: the reference and the focus lap.
    this.set({ slots, answer: null, odd: NONE, usual: null, focus: f, part: null, window: keep ? this.s.window : WHOLE, stretch: keep ? this.s.stretch : WHOLE, race: false, sync: 'place', pair: [0, f || Math.min(1, slots.length - 1)] })
    void this.ask()
  }
  /** Whose losses are listed, and whose video plays beside the reference's. */
  look(i: number): void { if (i && this.s.slots[i]) this.set({ focus: i, odd: NONE, usual: null, pair: [0, i] }) }
  /** The next lap's losses, round the table. */
  lookNext(): void { const n = this.s.slots.length; if (n > 2) this.look((this.s.focus % (n - 1)) + 1) }
  update(key: string, p: Partial<Slot>): void {
    if (!this.s.slots.some((x) => x.key === key)) return
    this.set({ slots: this.s.slots.map((x) => (x.key === key ? { ...x, ...p } : x)) })
    if (p.tele || p.failed) void this.ask()
  }
  add(slot: Slot): boolean {
    if (this.s.slots.length >= MAX_LAPS || this.s.slots.some((x) => x.key === slot.key)) return false
    this.setSlots([...this.s.slots, slot])
    return true
  }
  remove(i: number): void { this.setSlots(this.s.slots.filter((_, k) => k !== i)) }
  /** Lap i takes the reference's place, and it that of lap i. */
  refer(i: number): void {
    if (!i) return
    const { slots, focus } = this.s, to = [...slots]
    ;[to[0], to[i]] = [slots[i]!, slots[0]!]
    this.setSlots(to, focus === i ? i : focus)
  }
  private async ask(): Promise<void> {
    const { slots, outline } = this.s, turn = ++this.turn
    this.films?.abort()
    this.set({ matching: false })
    this.late = null
    if (!slots.length || slots.some((x) => !x.tele && !x.failed)) return
    try {
      const now = await settled(slots)
      if (turn !== this.turn) return
      if (now) { this.set({ slots: now }); return void this.ask() }
      const as = lentTo({ laps: slots.map((x) => x.tele ?? x.post.trace), ref: this.baseAt, outline, ...(ofOne(slots) ? { one: true } : {}) }, slots.map((x) => x.key), this.posted), q = !as.lent && postedOne(slots) ? await asOne(as) : as, answer = await askCompare(q)
      if (turn !== this.turn) return
      const lost = this.wanted !== null && this.partNamed(this.wanted, answer.parts) === null
      if (lost) this.stay = null
      this.set({ answer, part: this.wanted === null ? this.s.part : this.partNamed(this.wanted, answer.parts), ...(lost ? { window: WHOLE, stretch: WHOLE } : {}) })
      this.wanted = null
      if (this.s.part !== null) { const w = this.stretchOf(this.s.part), { at } = this; this.set({ window: w, stretch: w }); if (at < w[0] || at > w[1]) this.moveTo(w[0]) }
      void this.byFilm(q, answer, turn).catch((e) => console.warn('[films]', e))
    } catch (e) { console.warn('[compare]', e) }
  }
  private films: AbortController | null = null
  /** Whose film is gone, as was said once. */
  private readonly gone = new Set<string>()
  private late: CompareAnswer | null = null
  /** SRV-51: the same laps laid by their films, once these have been read. */
  private async byFilm(q: CompareAsk, now: CompareAnswer, turn: number): Promise<void> {
    const { signal } = (this.films = new AbortController())
    if (!q.laps.some((_, i) => wandered(q, now, i)) || !this.s.slots.some((x) => x.post.media)) return
    const { filmed } = await import('./filmed')
    // SRV-90: beside the films, what the camera felt of the road: of the open recording, which has both.
    const road = q.one && this.s.slots.every((x) => x.key.startsWith('open-')) ? import('./road').then((m) => m.byRoad(this.s.slots, q, signal)).catch((e) => { console.warn('[road]', e); return false }) : false
    let answer: CompareAnswer | null = null
    try {
      if (await filmed(this.s.slots, q, this.s.focus, () => this.s.playing, signal, () => { if (turn === this.turn) this.set({ matching: true }) }, (x) => { if (turn !== this.turn || this.gone.has(x.key)) return; this.gone.add(x.key); toast(`${filmOf(nameOf(x.post))} is gone: it isn't shared any more.`, { bad: true, ms: 10_000 }) }) || await road) { if (await road) forget(); answer = await askCompare(!q.lent && postedOne(this.s.slots) ? await asOne(q) : q) }
    } finally { if (!answer && turn === this.turn) this.set({ matching: false }) }
    if (!answer || turn !== this.turn) return
    this.late = answer
    if (!this.s.playing) this.laid()
  }
  /** A film that plays is left alone: at its next pause, or as it goes round. */
  private laid(): void {
    const answer = this.late
    if (!answer) return
    // Nor under a finger that drags along the lap (SRV-59): once it lets go.
    if (document.querySelector(':active')) return void addEventListener('pointerup', () => setTimeout(() => { if (!this.s.playing) this.laid() }), { once: true })
    this.late = null
    const { ranked, focus, answer: was } = this.s, { signal } = this.films!, gap = (a: CompareAnswer, k: number): number => a.parts[k]!.ms[focus]! - a.parts[k]!.ms[0]!
    // Somebody may be reading the figures: that they are others now is said, not only done (SRV-57).
    if (was?.parts.length === answer.parts.length && answer.parts.some((p, k) => p.corner !== undefined && Math.abs(gap(answer, k) - gap(was, k)) >= TOLD_MS)) void import('../kit/toast').then(({ toast }) => toast('Placed by the two films now: some corner times have changed', { news: () => !signal.aborted })).catch(() => {})
    this.set({ answer, matching: false, ...(ranked ? { ranked: { ...ranked, of: answer } } : {}) })
  }
  /** The part the address names, until there are parts: `c4`, its place in the list, or `174-215`, its metres on the reference. */
  wanted: string | null = null
  private partNamed(name: string, parts: readonly Part[]): number | null {
    const [a, b] = name.split('-').map(Number), m = this.lengthM
    if (b) { const i = parts.findIndex((p) => Math.abs(p.from * m - a!) < NEAR_M && Math.abs(p.to * m - b) < NEAR_M); return i < 0 ? null : i }
    const i = name.startsWith('c') ? parts.findIndex((p) => p.corner === Number(name.slice(1))) : Number(name)
    return parts[i] ? i : null
  }
  /** The laps are here already and a link names a part. */
  want(name: string): void {
    const i = this.s.answer ? this.partNamed(name, this.s.answer.parts) : null
    if (i !== null) this.select(i, false)
    else if (!this.s.answer) this.wanted = name
    else this.stay = null
  }
  /** As it is put in an address. */
  partName(): string | null {
    if (this.wanted !== null) return this.wanted
    const p = this.s.part, part = p === null ? null : this.s.answer?.parts[p]
    return part ? (part.corner !== undefined ? `c${part.corner}` : String(p)) : null
  }

  // ---- a part of the lap ----
  /** From before anyone brakes for it to a little past its exit. */
  stretchOf(i: number): Span {
    const a = this.s.answer, p = a?.parts[i]
    if (!a || !p) return WHOLE
    const m = a.laps[0]!.lap.lengthM, c = a.corners.find((x) => x.part === i), pad = 12 / m
    const brake = c ? Math.min(...c.laps.map((l) => (l.brakeM === null ? c.enter : c.apex - l.brakeM / m))) : p.from
    return held([Math.max(0, Math.min(p.from, brake) - pad), Math.min(1, p.to + pad)], 0.01)
  }
  /** What a tap on a loss does: both videos loop there, slowly, and every chart and map goes to the same window. */
  select(i: number, play = !reducedMotion()): void {
    const w = this.stretchOf(i), slow = this.s.part === null || this.s.race ? 0.5 : this.s.rate
    this.start = play
    if (play) this.stay = null
    this.set({ part: i, window: w, stretch: w, loop: true, rate: slow, race: false, sync: 'place', ...(this.s.part === i ? {} : { shows: null }) })
  }
  /** A stretch of the lap that is no one part: both loop there, and the charts and the map go with them. */
  play(w: Span): void {
    const slow = this.s.window === WHOLE || this.s.race ? 0.5 : this.s.rate
    this.start = !reducedMotion()
    this.set({ part: null, window: w, stretch: w, loop: true, rate: slow, race: false, sync: 'place' })
  }
  /** The whole lap again. */
  whole(): void { this.wanted = null; this.set({ ...(this.s.part === null ? {} : { shows: null }), part: null, window: WHOLE, stretch: WHOLE, rate: 1 }) }
  /** The same, from the line and playing: who pressed "Lap" stood at rest in the middle of it, and looked for the way to its start (SRV-104.33). */
  fromLine(): void {
    const { engine: e, s: { stretch } } = this, play = !reducedMotion()
    this.whole()
    if (stretch === WHOLE) { this.seek(0); if (play && e && !e.playing) e.toggle() } else { this.stay = 0; this.start = play }
  }
  private resting: ReturnType<typeof setTimeout> | undefined
  /** A hand on a chart or the map. */
  zoom(window: Span): void {
    const all = window[1] - window[0] >= 0.999
    this.set({ window, ...(all ? { part: null } : {}) })
    clearTimeout(this.resting)
    this.resting = setTimeout(() => this.set({ stretch: this.s.window }), all ? 0 : 260)
  }
  /** All laps leave the line together, at real speed. */
  runRace(on: boolean): void {
    this.start = on
    this.set(on ? { race: true, sync: 'moment', loop: false, part: null, window: WHOLE, stretch: WHOLE, rate: 1 } : { race: false, sync: 'place', loop: true, rate: 1 })
    if (on) this.seek(0)
  }

  /** The corner after the one looked at, or before it, as the track goes. */
  corner(by: 1 | -1, /** The one that is shown while none is chosen (lit.ts); else it goes by the place. */ lit: number | null = null): void {
    const all = this.s.answer?.corners ?? [], part = this.s.part ?? lit
    if (!all.length) return
    const after = part === null ? all.findIndex((c) => c.apex > this.at) : all.findIndex((c) => c.part > part), here = all.findIndex((c) => c.part === part)
    const to = by > 0 ? (after < 0 ? 0 : after) : here >= 0 ? here - 1 : (after < 0 ? all.length : after) - 1
    this.select(all[(to + all.length) % all.length]!.part)
  }

  /** Whole milliseconds the focus lap loses (+) in a part. */
  lossMs(i: number, of = this.s.focus): number { const p = this.s.answer?.parts[i]; return p ? p.ms[of]! - p.ms[0]! : 0 }

  /** Where lap i is when the reference is at the cursor: the same place, or, from the line at once, as far as it has come by then. */
  placeOf(i: number, at = this.at): number {
    if (!i || this.s.sync === 'place') return at
    const { laps } = this, from = this.s.window[0], ref = laps[0]!, own = laps[i]!
    return inverse(own.t, atFraction(own.t, from) + atFraction(ref.t, at) - atFraction(ref.t, from))
  }
}
/** The fraction at which the clock `t` shows `x`, 0..1. */
export function inverse(t: readonly number[], x: number): number {
  let lo = 0, hi = t.length - 1
  if (x <= t[0]!) return 0
  if (x >= t[hi]!) return 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m]! <= x) lo = m; else hi = m }
  return (lo + (x - t[lo]!) / (t[hi]! - t[lo]! || 1)) / (t.length - 1)
}

/** Draws again when what `of` picks changes. */
export function useStudio<T>(st: Studio, of: (s: State) => T): T {
  const [, draw] = useReducer((n: number) => n + 1, 0), v = of(st.s), last = useRef(v), pick = useRef(of)
  last.current = v
  pick.current = of
  useEffect(() => {
    const look = (): void => { if (!Object.is(pick.current(st.s), last.current)) draw(0) }
    look()   // a change between the drawing and here
    return st.on(look)
  }, [st])
  return v
}
/** Paints with the cursor, and once at the start. */
export function useCursor(st: Studio, paint: () => void, deps: readonly unknown[] = []): void {
  const f = useRef(paint)
  f.current = paint
  useEffect(() => { f.current(); return st.onCursor(() => f.current()) }, [st, ...deps])
}
