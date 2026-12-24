// The studio's state (WEB-212): one store, so that charts, map, videos and lists are one thing. Two kinds of change:
//   set(…)     what a component draws again for (laps, focus, window, part, speed …);
//   cursor(f)  the place on the lap, which moves every frame: subscribers paint, nothing is rendered.
import { toast } from '../kit/toast'
import { fits } from './storeLaps'
import { useEffect, useReducer, useRef } from 'preact/hooks'
import { reducedMotion } from '../kit/theme'
import type { LapPost, LapTelemetry, Track } from '../social/contracts'
import { atFraction } from '../social/maths'
import { askCompare } from './ask'
import { WHOLE, held } from './chartDraw'
import { type Channel, type CompareAnswer, type CompareEngine, type Lock, MAX_LAPS, type Part, type Span, type View } from './types'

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
  /** The post itself, not as a list has it: with its film. */
  whole?: boolean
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
  sync: Lock
  playing: boolean; rate: number; loop: boolean
  channels: Channel[]
  pair: [number, number]
  race: boolean
  /** How the two pictures lie, once it was chosen here or named by the address (WEB-255). */
  view?: View
}
type Hear = () => void

const CHANNELS_KEY = 'pacer.compare.channels'
const channelsKept = (): Channel[] => {
  try { const v = JSON.parse(localStorage.getItem(CHANNELS_KEY) ?? 'null') as Channel[] | null; if (Array.isArray(v) && v.length) return ALL.filter((c) => v.includes(c)) } catch { /* the usual ones */ }
  return innerWidth < 1100 ? ['delta', 'speed'] : ['delta', 'speed', 'pedals']
}
export const ALL: readonly Channel[] = ['delta', 'speed', 'across', 'along', 'pedals']

export class Studio {
  s: State = { slots: [], outline: [], answer: null, focus: 0, window: WHOLE, stretch: WHOLE, part: null, sync: 'place', playing: false, rate: 1, loop: true, channels: channelsKept(), pair: [0, 1], race: false }
  at = 0
  /** Where the pointer is while the lap plays: a second, thin line. */
  hover: number | null = null
  /** The player's (ComparePlayer.tsx `sync`). */
  readonly sync: { current: CompareEngine | null } = { current: null }
  get engine(): CompareEngine | null { return this.sync.current }
  /** Play once the player has gone to the new stretch. */
  start = false
  private readonly heard = new Set<Hear>()
  private readonly moved = new Set<Hear>()
  private turn = 0

  set(p: Partial<State>): void {
    if (Object.entries(p).every(([k, v]) => this.s[k as keyof State] === v)) return
    this.s = { ...this.s, ...p }
    if (p.channels) try { localStorage.setItem(CHANNELS_KEY, JSON.stringify(p.channels)) } catch { /* until the page is left */ }
    for (const f of [...this.heard]) f()
  }
  on(f: Hear): () => void { this.heard.add(f); return () => void this.heard.delete(f) }
  onCursor(f: Hear): () => void { this.moved.add(f); return () => void this.moved.delete(f) }

  // ---- the cursor ----
  /** The place shown; told by the engine as it plays. */
  moveTo(f: number): void {
    this.at = Math.min(1, Math.max(0, f))
    for (const g of this.moved) g()
  }
  /** The reader puts it there: the pictures follow. */
  seek(f: number): void {
    this.moveTo(f)
    this.engine?.seek(this.at)
  }
  hoverAt(f: number | null): void {
    if (this.hover === f) return
    this.hover = f
    for (const g of this.moved) g()
  }
  /** A pointer over a chart or the map: it moves the cursor while nothing plays, and only shows a line of its own while something does. */
  point(f: number, how: 'hover' | 'press'): void {
    if (how === 'hover' && this.s.playing) this.hoverAt(f)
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
    const why = all.map((x, i) => (i ? fits(all[0]!, x) : null)), slots = all.filter((_, i) => !why[i]), no = why.find(Boolean)
    if (no) toast(no, { bad: true })
    const was = this.s.slots[this.s.focus]?.key, kept = slots.findIndex((x) => x.key === was), mine = slots.findIndex((x, i) => i > 0 && x.post.mine)
    const f = slots.length < 2 ? 0 : focus ?? (kept > 0 ? kept : mine > 0 ? mine : 1)
    // The two on video: the reference and the focus lap.
    this.set({ slots, answer: null, focus: f, part: null, window: WHOLE, stretch: WHOLE, race: false, sync: 'place', pair: [0, f || Math.min(1, slots.length - 1)] })
    void this.ask()
  }
  /** Whose losses are listed, and whose video plays beside the reference's. */
  look(i: number): void { if (i) this.set({ focus: i, pair: [0, i] }) }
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
    if (!slots.length || slots.some((x) => !x.tele && !x.failed)) return
    try {
      const answer = await askCompare({ laps: slots.map((x) => x.tele ?? x.post.trace), ref: 0, outline })
      if (turn !== this.turn) return
      this.set({ answer, part: this.wanted === null ? this.s.part : this.partNamed(this.wanted, answer.parts) })
      this.wanted = null
      if (this.s.part !== null) { const w = this.stretchOf(this.s.part), { at } = this; this.set({ window: w, stretch: w }); if (at < w[0] || at > w[1]) this.moveTo(w[0]) }
    } catch (e) { console.warn('[compare]', e) }
  }
  /** The part the address names, until there are parts: `c4`, or its place in the list. */
  wanted: string | null = null
  private partNamed(name: string, parts: readonly Part[]): number | null {
    const i = name.startsWith('c') ? parts.findIndex((p) => p.corner === Number(name.slice(1))) : Number(name)
    return parts[i] ? i : null
  }
  /** The laps are here already and a link names a part. */
  want(name: string): void {
    const i = this.s.answer ? this.partNamed(name, this.s.answer.parts) : null
    if (i !== null) this.select(i, false)
    else if (!this.s.answer) this.wanted = name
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
    this.set({ part: i, window: w, stretch: w, loop: true, rate: slow, race: false, sync: 'place' })
  }
  /** The whole lap again. */
  whole(): void { this.set({ part: null, window: WHOLE, stretch: WHOLE, rate: 1 }) }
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

  /** Whole milliseconds the focus lap loses (+) in a part. */
  lossMs(i: number, of = this.s.focus): number { const p = this.s.answer?.parts[i]; return p ? p.ms[of]! - p.ms[0]! : 0 }
  /** Parts by what the focus lap loses there, the most first. */
  byLoss(): number[] { return (this.s.answer?.parts ?? []).map((_, i) => i).sort((a, b) => this.lossMs(b) - this.lossMs(a) || a - b) }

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
