// SRV-51: two laps' films read as small grey pictures (video/frames.ts), and the place of one on the other by them (filmPlace.ts). The page's side is filmed.ts;
// export/media.worker.ts brings this in, by its name.
import { greyFrames } from '../video/frames'
import { type FilmPlace, type Guess, HIGH, type LapFilm, WIDE, filmPlace, filmsApart } from './filmPlace'

/** A lap's film: a file, or an address, and the seconds of it at those of the lap. */
export interface Shot { source: File | string; /** The lap runs on into another file, which begins `at` seconds into this one. */ next?: { source: File | string; at: number }; clip: number[]; lap: number[] }
export type PlaceAsk = { one: Shot; two: Shot; guess: Guess; /** SRV-83: of two recordings. */ apart: boolean } | { playing: boolean }
export type PlaceSaid = { place: FilmPlace } | { error: string }

const EVERY_S = 1 / 30, ROUND_S = 1      // s: from picture to picture; and what is read before the lap and after it, where there is any
/** While films play on the page they come first: some 30 frames, and a wait of so many ms. */
const AWAY_MS = 600
let playing = false
const hold = async (): Promise<void> => { for (let ms = 0; playing && ms < AWAY_MS; ms += 100) await new Promise((ok) => setTimeout(ok, 100)) }

/** An object URL answers no range that a reader could go by. */
const opened = async (s: File | string): Promise<Blob | string> => (typeof s === 'string' && s.startsWith('blob:') ? (await fetch(s)).blob() : s)
async function read({ source, next, clip, lap }: Shot): Promise<LapFilm> {
  const from = Math.max(0, clip[0]! - ROUND_S), to = clip[clip.length - 1]! + ROUND_S, how = { every: EVERY_S, wide: WIDE, high: HIGH, hold }
  const a = await greyFrames(await opened(source), from, next ? next.at : to, how), b = next && await greyFrames(await opened(next.source), 0, to - next.at, how)
  const at = [...a.times, ...(b ? Array.from(b.times, (t) => t + next.at) : [])], grey = new Uint8Array(at.length * WIDE * HIGH)
  grey.set(a.grey)
  if (b) grey.set(b.grey, a.grey.length)
  let j = 0
  const last = clip.length - 1, into = (t: number): number => {
    if (t <= clip[0]!) return lap[0]! + t - clip[0]!
    if (t >= clip[last]!) return lap[last]! + t - clip[last]!
    while (clip[j + 1]! < t) j++
    return lap[j]! + ((lap[j + 1]! - lap[j]!) * (t - clip[j]!)) / (clip[j + 1]! - clip[j]! || 1)
  }
  return { times: Float64Array.from(at, into), grey }
}

/** The reference's film is that of every other lap's question too. */
let first: { of: string; film: Promise<LapFilm> } | null = null
self.onmessage = async ({ data }: MessageEvent<PlaceAsk>) => {
  if ('playing' in data) { playing = data.playing; return }
  try {
    const { one, two, guess, apart } = data, of = JSON.stringify([typeof one.source === 'string' ? one.source : [one.source.name, one.source.size], one.clip[0]])
    if (first?.of !== of) first = { of, film: read(one) }
    const a = await first.film, b = await read(two)
    postMessage({ place: (apart ? filmsApart : filmPlace)(a, b, guess) } satisfies PlaceSaid)
  } catch (e) { first = null; postMessage({ error: e instanceof Error ? e.message : String(e) } satisfies PlaceSaid) }
}
