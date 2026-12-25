// SRV-48: the lap times off the film (analysis/film.ts), as the page does it: a worker reads the stretches round the passes of the start line, and a few lay them over
// each other. One reads and no more (SRV-56): a decoder of 4K holds some 500 MB with all that belongs to it, and four together were hardly quicker than the one. The laps tried as references first, then every other pass by itself, so that it can be stopped after any of them and go on from there, on another day too.
// It waits while the film plays: the player and it would share one decoder.
import { type Curves, FAR_FROM, FAR_TO, FROM, MIN_PASSES, moreOf, NEAR_FROM, NEAR_TO, placed, placesOf, probesOf, REACH, REF_EVERY_S, refsOf, STEP, type Strip, TO, EVERY_S, along } from '../analysis/film'
import type { ChapterFile, Session } from '../contracts'
import type { Passes } from '../analysis/filmLaps'
import type { FromFilm, Piece, Road, ToFilm } from './film.worker'

/** What is known so far: kept, so that a reload goes on from it. No picture is in it. */
export interface Begun { of: string; /** By the driver: it does not go on by itself. */ stopped?: boolean; refs: number[]; curves: [pass: number, by: [ref: number, curve: Float32Array][]][] }
export interface Film { /** s, media clock: each pass at one place. */ at: number[]; sure: boolean[]; clear: number[]; plain: number[]; agree: number[] }
export interface Way { /** 0 to 1. */ share: number; /** s; NaN: not known yet. */ leftS: number; waits: boolean }

const REACH_M = STEP * REACH, MOST_S = 4, GRID_S = 1 / 30      // s: the longest way from the line that is read
class Hand {
  private w = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'film' })
  private to: { ok(v: unknown): void; no(e: Error): void } | null = null
  private last: Promise<unknown> = Promise.resolve()
  constructor() {
    this.w.onmessage = (e: MessageEvent<FromFilm>) => { const { to } = this; this.to = null; if ('failed' in e.data) to?.no(new Error(e.data.failed)); else to?.ok(e.data.ok) }
    this.w.onerror = (e) => { const { to } = this; this.to = null; to?.no(new Error(e.message || 'the film worker did not start')) }
  }
  /** One after the other. */
  ask<T>(m: ToFilm): Promise<T> {
    const is = this.last.then(() => new Promise<T>((ok, no) => { if (this.over) return no(new Stopped()); this.to = { ok: ok as (v: unknown) => void, no }; this.w.postMessage(m) }))
    this.last = is.catch(() => {})
    return is
  }
  private over = false
  end(): void { this.over = true; this.w.terminate(); this.to?.no(new Stopped()) }
}
export class Stopped extends Error {}
/** This device is not up to it: said before it begins. `minutes`: what it would take; none where it cannot at all. */
export class TooMuch extends Error { constructor(readonly minutes?: number) { super('too much for this device'); this.name = 'TooMuch' } }

/** Whether this browser can read the film at all: all of its files are of one kind. */
export async function canFilm(files: readonly ChapterFile[]): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined' || !files[0]) return false
  const h = new Hand()
  try { return await h.ask<boolean>({ do: 'can', file: files[0].file }) } catch { return false } finally { h.end() }
}

/** Those that compare. The one that reads leaves most to the video hardware. */
const hands = (): number => Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 3, ((navigator.hardwareConcurrency || 2) >> 1) - 1))
const LEAD_S = 0.5, MOST_MIN = 15, LEAST_GB = 3      // s: a key frame comes each second; min: longer is no use to anybody; GB: what a big film's decoder leaves nothing of
export const playing = (): boolean => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && v.readyState > 2)

export interface Job { stop(): void; done: Promise<Film> }
export function film(s: Session, files: readonly ChapterFile[], passes: Passes, of: string, begun: Begun | null, tell: (w: Way) => void, keep: (b: Begun) => Promise<void>, wide = 0): Job {
  const crew = Array.from({ length: hands() }, () => new Hand()), reader = new Hand()
  let over = false
  const run = async (): Promise<Film> => {
    const n = passes.t.length, { chapterMediaStartS: starts, chapterDurationS: lasts } = s.raw
    if (n < MIN_PASSES) throw new Error('too few laps')
    // Where the kart was round each pass: by its speed, on the film's clock.
    const at = Array.from(passes.t, (t) => along(s.t, s.mediaT, t)), size = Math.round((2 * MOST_S) / GRID_S) + 1
    const grid = at.map((c) => Float64Array.from({ length: size }, (_, k) => c - MOST_S + k * GRID_S))
    const metres = placesOf(grid.map((times, i) => ({ times, speed: times.map((t) => along(s.mediaT, s.speed as Float64Array, t)), crossing: at[i]! })))
    const road = (i: number): Road => ({ times: grid[i]!, s: metres[i]! })
    const pieces = (i: number, a: number, b: number): Piece[] => {
      const from = along(metres[i]!, grid[i]!, a), to = along(metres[i]!, grid[i]!, b)
      return files.flatMap(({ file }, k) => { const st = starts[k]!, x = Math.max(from - st, 0), y = Math.min(to - st, lasts[k]!); return y > x ? [{ file, from: x, to: y, startS: st }] : [] })
    }
    const known: Curves = new Map(), probes = probesOf(n), had = begun?.of === of ? begun : null, start = performance.now()
    let refs = had?.refs ?? [], did = 0, waited = 0
    for (const [i, by] of had?.curves ?? []) known.set(i, new Map(by.map(([j, c]) => [j, Float64Array.from(c)])))
    // The laps tried count for three: twice the road is read of them, and they are laid over seven.
    const refsToRead = refs.length ? refs : probes, more = n / 5, rest = Array.from({ length: n }, (_, i) => i).filter((i) => !known.has(i) && (refs.length > 0 || !probes.includes(i)))
    const work = 2 * refsToRead.length + (refs.length ? 0 : probes.length) + rest.length + more, whole = 2 * probes.length + n + more
    const say = (more = 0, waits = false): void => {
      did += more
      tell({ share: Math.max(0, 1 - (work - did) / whole), leftS: did > 3 ? ((performance.now() - start - waited) / 1000 / did) * (work - did) : NaN, waits })
    }
    const wait = async (): Promise<void> => { const t = performance.now(); while (playing() && !over) { say(0, true); await new Promise((ok) => setTimeout(ok, 700)) } waited += performance.now() - t; if (over) throw new Stopped() }
    /** Each of the hands takes the next, until none is left; one is always being read ahead. */
    const each = async (all: readonly number[], one: (h: Hand, i: number) => Promise<void>): Promise<void> => { const left = [...all]; await Promise.all([...crew, crew[0]!].map(async (h) => { while (left.length) { const i = left.shift()!; await wait(); await one(h, i) } })) }
    const read = (i: number, a: number, b: number, every: number, lead = false): Promise<Strip> => reader.ask<Strip>({ do: 'strip', pieces: pieces(i, a, b), road: road(i), every, lead })
    const lap = async (h: Hand, i: number, a: number, b: number, lead = false): Promise<void> => {
      const c = await h.ask<Float32Array[]>({ do: 'curves', of: refs.map((_, k) => k), strip: await read(i, a, b, EVERY_S, lead), ...(lead ? {} : { from: a, to: b }) })
      known.set(i, new Map(refs.map((j, k) => [j, Float64Array.from(c[k]!)])))
    }
    const kept = (): Promise<void> => keep({ of, refs, curves: [...known].map(([i, by]) => [i, [...by].map(([j, c]) => [j, Float32Array.from(c)])]) })

    say()
    await wait()
    const first = pieces(rest[0] ?? 0, 0, 1)[0] ?? pieces(probes[0]!, 0, 1)[0]
    if (first && !had) {
      if (wide > 2000 && ((navigator as { deviceMemory?: number }).deviceMemory ?? Infinity) < LEAST_GB) throw new TooMuch()
      const takesS = await reader.ask<number>({ do: 'try', file: first.file, at: Math.max(0, Math.min(first.from, lasts[files.findIndex((f) => f.file === first.file)]! - 3)) }).catch((e) => { throw over ? e : new TooMuch() })
      const long = (i: number, a: number, b: number): number => pieces(i, a, b).reduce((t, p) => t + p.to - p.from + LEAD_S, 0)
      const all = probes.reduce((t, i) => t + long(i, FROM - REACH_M, TO + REACH_M), 0) + rest.reduce((t, i) => t + long(i, NEAR_FROM, NEAR_TO), 0) * 1.4, takes = (takesS * all) / 60
      if (takes > MOST_MIN) throw new TooMuch(Math.round(takes))
    }
    const strips = new Map<number, Strip>()
    for (const i of refsToRead) { await wait(); strips.set(i, await read(i, FROM - REACH_M, TO + REACH_M, REF_EVERY_S)); say(2) }
    const lay = async (order: number[]): Promise<void> => void (await Promise.all(crew.map((h) => h.ask({ do: 'refs', strips: order.map((j) => strips.get(j)!) }))))
    await lay(refsToRead)
    if (!refs.length) {
      await each(probes, async (h, i) => {
        const { s: all, grey } = strips.get(i)!, one = grey.length / all.length, is = Array.from(all.keys()).filter((k) => k % 2 === 0 && all[k]! > FROM && all[k]! < TO), g = new Uint8Array(is.length * one)
        is.forEach((k, to) => g.set(grey.subarray(k * one, (k + 1) * one), to * one))
        const others = probes.filter((j) => j !== i), c = await h.ask<Float32Array[]>({ do: 'curves', of: others.map((j) => probes.indexOf(j)), strip: { s: Float64Array.from(is, (k) => all[k]!), grey: g } })
        known.set(i, new Map(others.map((j, k) => [j, Float64Array.from(c[k]!)])))
        say(1)
      })
      refs = refsOf(known, probes)
      await lay(refs)
      await kept()
    }
    let since = 0
    await each(rest, async (h, i) => {
      await lap(h, i, NEAR_FROM, NEAR_TO, true)
      say(1)
      if (++since % 6 === 0) await kept()
    })
    let p = placed(known, refs, n)
    const again = moreOf(p, probes)
    await each(again, async (h, i) => { await lap(h, i, FAR_FROM, FAR_TO); say(more / again.length) })
    if (again.length) p = placed(known, refs, n)
    return { at: Array.from(p.at, (d, i) => along(metres[i]!, grid[i]!, d)), sure: p.sure, clear: [...p.clear], plain: [...p.plain], agree: [...p.agree] }
  }
  const end = (): void => { over = true; for (const h of [...crew, reader]) h.end() }
  return { stop: end, done: run().finally(end) }
}
