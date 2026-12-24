// A talk over a comparison (WEB-252): what somebody did with the player while they spoke, as a list of events on the sound's own clock, and
// what the player is to show at any moment of it. The moment is worked out from the list, never by doing again what was done: so a press
// anywhere on the bar is right at once. Pure: no DOM, no player. A list out of a file may be a stranger's: `readTalk` makes it anew.
import { drawingOf } from '../friends/letter'
import { type Drawing, type Shape, full } from '../compare/drawing'
import type { Lock, Look, Span } from '../compare/types'
import { atFraction, fractionAt } from '../social/maths'
import { plainText } from '../social/outside'

export const TALK_MAX_MS = 60_000, WORDS_MAX = 1000
/** Ten a second for a minute, and the presses between them. */
const EVENTS_MAX = 900, BYTES_MAX = 160_000
/** Playing, a place is written down again only when the clock alone would show it this many seconds off. */
const DRIFT_S = 0.05

/** What of the player's look a talk keeps. */
export type TalkLook = Pick<Look, 'view' | 'wipe' | 'wipeAxis' | 'mix' | 'pip' | 'zoom'>
/** All there is to know of the player at one moment. */
export interface Moment {
  /** The place on b, the lap to learn from, 0..1. */
  f: number
  playing: boolean
  rate: number
  lock: Lock
  /** The stretch it keeps to: a corner that was chosen, [0, 1] for the lap. */
  span: Span
  look: TalkLook
  /** Which shapes of the talk's ink are on the pictures. */
  ink: readonly number[]
}
/** `at`: ms from the start; the place then, and whatever else is another than before. */
export type TalkEvent = { at: number; f: number } & Partial<Omit<Moment, 'f'>>
export interface Talk {
  v: 1
  ms: number
  first: Moment
  events: TalkEvent[]
  /** Everything drawn in it, as one drawing: `Moment.ink` counts its shapes, layer after layer. */
  ink?: Drawing
  /** What is said in it, typed by its author. */
  words: string
  /** The kind of sound beside it; none: it was made without a microphone. */
  sound?: SoundType
}
export const SOUND_TYPES = ['audio/mp4', 'audio/webm', 'audio/ogg'] as const
export type SoundType = (typeof SOUND_TYPES)[number]

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const r = (v: number, by: number): number => Math.round(v * by) / by
const REST = ['playing', 'rate', 'lock', 'span', 'look', 'ink'] as const

/** `t`: the seconds of the lap to learn from at each of its samples. */
export function momentAt(talk: Pick<Talk, 'first' | 'events'>, ms: number, t: readonly number[]): Moment {
  let now = talk.first, from = 0
  for (const { at, ...e } of talk.events) { if (at > ms) break; now = { ...now, ...e }; from = at }
  return now.playing ? { ...now, f: Math.min(now.span[1], fractionAt(t, atFraction(t, now.f) + (Math.max(0, ms - from) / 1000) * now.rate)) } : now
}
/** When something begins to be drawn, ms: the marks on the bar. */
export function drawnAt(talk: Talk): number[] {
  const out: number[] = []
  let had = 0
  for (const e of talk.events) if (e.ink) { if (e.ink.length && !had) out.push(e.at); had = e.ink.length }
  return out
}
/** The shapes on the pictures at a moment, as the player takes them. */
export function inkAt(talk: Pick<Talk, 'ink'>, ink: readonly number[]): Drawing | null {
  if (!talk.ink || !ink.length) return null
  const on = new Set(ink)
  let i = 0
  const layers = talk.ink.layers.map((l) => ({ ...l, shapes: l.shapes.filter(() => on.has(i++)) })).filter((l) => l.shapes.length)
  return layers.length ? { ...talk.ink, layers } : null
}
export const clockOf = (ms: number): string => { const s = Math.floor(Math.max(0, ms) / 1000 + 1e-6); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Writes a talk down. It is shown the player's moment ten times a second and at each press, and keeps what is news. */
export class Tape {
  readonly events: TalkEvent[] = []
  private readonly first: Moment
  private now: Moment
  private readonly pool: { postId: string; s: Shape }[] = []
  constructor(first: Moment, private readonly t: readonly number[]) { this.first = this.now = tidy(first) }
  /** The shapes of a drawing as numbers in the pool; those there is no room for are left out. */
  inkOf(d: Drawing | null): number[] {
    return (d?.layers ?? []).flatMap((l) => l.shapes.flatMap((s) => {
      let i = this.pool.findIndex((x) => x.s === s)
      if (i < 0 && !full(this.pool.map((x) => x.s))) i = this.pool.push({ postId: l.postId, s }) - 1
      return i < 0 ? [] : [i]
    }))
  }
  note(ms: number, is: Moment): void {
    const m = tidy(is), last = this.events[this.events.length - 1], at = Math.max(last?.at ?? 0, Math.round(ms)), had = momentAt({ first: this.first, events: this.events }, at, this.t)
    const news: Partial<Moment> = {}
    for (const k of REST) if (!same(m[k], this.now[k])) Object.assign(news, { [k]: m[k] })
    const away = m.playing ? Math.abs(atFraction(this.t, m.f) - atFraction(this.t, had.f)) > DRIFT_S : m.f !== had.f
    if ((!Object.keys(news).length && !away) || this.events.length >= EVENTS_MAX) return
    this.now = m
    this.events.push({ at, f: m.f, ...news })
  }
  end(ms: number): Talk {
    const ids = [...new Set(this.pool.map((x) => x.postId))], order = ids.flatMap((id) => this.pool.flatMap((x, i) => (x.postId === id ? i : []))), used = (ink: readonly number[]) => ink.map((i) => order.indexOf(i)).sort((a, b) => a - b)
    const ink: Drawing | undefined = ids.length ? { v: 1, at: this.first.f, holdS: 0, layers: ids.map((postId) => ({ postId, clipS: 0, shapes: this.pool.filter((x) => x.postId === postId).map((x) => x.s) })) } : undefined
    const end = Math.min(TALK_MAX_MS, Math.round(ms))
    return { v: 1, ms: end, first: { ...this.first, ink: [] }, events: this.events.filter((e) => e.at <= end).map((e) => (e.ink ? { ...e, ink: used(e.ink) } : e)), ...(ink ? { ink } : {}), words: '' }
  }
}
function tidy(m: Moment): Moment {
  const { view, wipe, wipeAxis, mix, pip, zoom } = m.look
  return { f: r(m.f, 1e5), playing: m.playing, rate: m.rate, lock: m.lock, span: [r(m.span[0], 1e5), r(m.span[1], 1e5)], look: { view, wipe: r(wipe, 1e3), wipeAxis, mix: r(mix, 1e3), pip: { corner: pip.corner, big: pip.big }, zoom: { k: r(zoom.k, 1e3), x: r(zoom.x, 1e4), y: r(zoom.y, 1e4) } }, ink: [...m.ink] }
}

// ---- a talk from a store, a backup or a friend's file ------------------------------------------------------

type Obj = Record<string, unknown>
const no = (): never => { throw new Error('no') }
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Obj : no())
const num = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && v >= lo && v <= hi ? v : no())
const one = <T>(v: unknown, ...all: readonly T[]): T => (all.includes(v as T) ? v as T : no())
function lookOf(v: unknown): TalkLook {
  const o = obj(v), p = obj(o.pip), z = obj(o.zoom)
  return { view: one(o.view, 'side', 'stack', 'wipe', 'ghost', 'pip'), wipe: num(o.wipe, 0, 1), wipeAxis: one(o.wipeAxis, 'x', 'y'), mix: num(o.mix, 0, 1), pip: { corner: one(p.corner, 'tl', 'tr', 'bl', 'br'), big: one(p.big, 0, 1) }, zoom: { k: num(z.k, 1, 4), x: num(z.x, 0, 1), y: num(z.y, 0, 1) } }
}
function partOf(o: Obj, shapes: number): Partial<Omit<Moment, 'f'>> {
  const out: Partial<Omit<Moment, 'f'>> = {}
  if (o.playing !== undefined) out.playing = one(o.playing, true, false)
  if (o.rate !== undefined) out.rate = num(o.rate, 0.1, 2)
  if (o.lock !== undefined) out.lock = one(o.lock, 'place', 'moment')
  if (o.span !== undefined) { const s = Array.isArray(o.span) && o.span.length === 2 ? o.span as unknown[] : no(), a = num(s[0], 0, 1), b = num(s[1], 0, 1); out.span = b > a ? [a, b] : no() }
  if (o.look !== undefined) out.look = lookOf(o.look)
  if (o.ink !== undefined) { const l = Array.isArray(o.ink) && o.ink.length <= shapes ? o.ink as unknown[] : no(); out.ink = l.map((i) => (Number.isInteger(i) ? num(i, 0, shapes - 1) : no())) }
  return out
}
/** Made anew out of what a talk has, each thing held to its range; null: something about it is not right. `of`: whether an id is one of its two laps. */
export function readTalk(v: unknown, of: (postId: string) => boolean): Talk | null {
  try {
    const o = obj(v), all = Array.isArray(o.events) && o.events.length <= EVENTS_MAX ? o.events as unknown[] : no(), ms = Number.isInteger(o.ms) ? num(o.ms, 1, TALK_MAX_MS) : no()
    if (o.v !== 1 || typeof o.words !== 'string' || o.words.length > 16 * WORDS_MAX) no()
    const drawn = o.ink === undefined ? undefined : drawingOf(o.ink, of) ?? no(), count = (d: { layers: { shapes: unknown[] }[] }) => d.layers.reduce((n, l) => n + l.shapes.length, 0), n = drawn ? count(drawn) : 0
    // A text of nothing but unseen signs is dropped by drawingOf, and every number after it would mean another shape.
    if (drawn && n !== count(o.ink as Drawing)) no()
    const whole = (x: unknown): Moment => { const p = obj(x), m = partOf(p, n); return REST.every((k) => m[k] !== undefined) ? { f: num(p.f, 0, 1), ...m } as Moment : no() }
    let was = 0
    const events = all.map((x): TalkEvent => { const e = obj(x), at = Number.isInteger(e.at) ? num(e.at, was, ms) : no(); was = at; return { at, f: num(e.f, 0, 1), ...partOf(e, n) } })
    const talk: Talk = { v: 1, ms, first: whole(o.first), events, ...(drawn ? { ink: drawn } : {}), words: plainText(o.words as string).slice(0, WORDS_MAX), ...(o.sound === undefined ? {} : { sound: one(o.sound, ...SOUND_TYPES) }) }
    return JSON.stringify(talk).length <= BYTES_MAX ? talk : null
  } catch { return null }
}

// ---- the sound's own bytes ---------------------------------------------------------------------------------

/** A minute at the rate asked for is a quarter of this many bytes; a browser may not keep to it. */
export const SOUND_MAX = 2e6
/** The first bytes say what a file is, whatever it is called. */
export function soundKind(b: Uint8Array): SoundType | null {
  const is = (at: number, ...of: number[]) => of.every((x, i) => b[at + i] === x)
  return is(0, 0x1a, 0x45, 0xdf, 0xa3) ? 'audio/webm' : is(0, 0x4f, 0x67, 0x67, 0x53) ? 'audio/ogg' : is(4, 0x66, 0x74, 0x79, 0x70) ? 'audio/mp4' : null
}
