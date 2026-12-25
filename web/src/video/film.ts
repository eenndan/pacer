// SRV-48: the lap times off the film (analysis/film.ts), as the page does it: a few workers read the stretches round the passes of the start line and lay them over
// each other. The laps tried as references first, then every other pass by itself, so that it can be stopped after any of them and go on from there, on another day too.
// It waits while the film plays: the player and it would share one decoder.
import { type Curves, FROM, MIN_PASSES, placed, placesOf, probesOf, REACH, REF_EVERY_S, refsOf, STEP, type Strip, TO, EVERY_S, along } from '../analysis/film'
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
  constructor() {
    this.w.onmessage = (e: MessageEvent<FromFilm>) => { const { to } = this; this.to = null; if ('failed' in e.data) to?.no(new Error(e.data.failed)); else to?.ok(e.data.ok) }
    this.w.onerror = (e) => { const { to } = this; this.to = null; to?.no(new Error(e.message || 'the film worker did not start')) }
  }
  ask<T>(m: ToFilm): Promise<T> { return new Promise((ok, no) => { this.to = { ok: ok as (v: unknown) => void, no }; this.w.postMessage(m) }) }
  end(): void { this.w.terminate(); this.to?.no(new Stopped()) }
}
export class Stopped extends Error {}

/** Whether this browser can read the film at all: all of its files are of one kind. */
export async function canFilm(files: readonly ChapterFile[]): Promise<boolean> {
  if (typeof VideoDecoder === 'undefined' || !files[0]) return false
  const h = new Hand()
  try { return await h.ask<boolean>({ do: 'can', file: files[0].file }) } catch { return false } finally { h.end() }
}

const hands = (): number => Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 4, (navigator.hardwareConcurrency || 2) >> 1))
export const playing = (): boolean => [...document.querySelectorAll('video')].some((v) => !v.paused && !v.ended && v.readyState > 2)

export interface Job { stop(): void; done: Promise<Film> }
export function film(s: Session, files: readonly ChapterFile[], passes: Passes, of: string, begun: Begun | null, tell: (w: Way) => void, keep: (b: Begun) => Promise<void>): Job {
  const crew = Array.from({ length: hands() }, () => new Hand())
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
    const refsToRead = refs.length ? refs : probes, rest = Array.from({ length: n }, (_, i) => i).filter((i) => !known.has(i) && (refs.length > 0 || !probes.includes(i)))
    const work = 2 * refsToRead.length + (refs.length ? 0 : probes.length) + rest.length, whole = 2 * probes.length + n
    const say = (more = 0, waits = false): void => {
      did += more
      tell({ share: Math.max(0, 1 - (work - did) / whole), leftS: did > 3 ? ((performance.now() - start - waited) / 1000 / did) * (work - did) : NaN, waits })
    }
    const wait = async (): Promise<void> => { const t = performance.now(); while (playing() && !over) { say(0, true); await new Promise((ok) => setTimeout(ok, 700)) } waited += performance.now() - t; if (over) throw new Stopped() }
    /** Each of the hands takes the next, until none is left. */
    const each = async <T>(all: readonly T[], one: (h: Hand, x: T) => Promise<void>): Promise<void> => { const left = [...all]; await Promise.all(crew.map(async (h) => { while (left.length) { const x = left.shift()!; await wait(); await one(h, x) } })) }
    const kept = (): Promise<void> => keep({ of, refs, curves: [...known].map(([i, by]) => [i, [...by].map(([j, c]) => [j, Float32Array.from(c)])]) })

    say()
    const strips = new Map<number, Strip>()
    await each(refsToRead, async (h, i) => { strips.set(i, await h.ask<Strip>({ do: 'strip', pieces: pieces(i, FROM - REACH_M, TO + REACH_M), road: road(i), every: REF_EVERY_S })); say(2) })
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
      const c = await h.ask<Float32Array[]>({ do: 'curves', of: refs.map((_, k) => k), pieces: pieces(i, FROM, TO), road: road(i), every: EVERY_S })
      known.set(i, new Map(refs.map((j, k) => [j, Float64Array.from(c[k]!)])))
      say(1)
      if (++since % 6 === 0) await kept()
    })
    const p = placed(known, refs, n)
    return { at: Array.from(p.at, (d, i) => along(metres[i]!, grid[i]!, d)), sure: p.sure, clear: [...p.clear], plain: [...p.plain], agree: [...p.agree] }
  }
  const end = (): void => { over = true; for (const h of crew) h.end() }
  return { stop: end, done: run().finally(end) }
}
