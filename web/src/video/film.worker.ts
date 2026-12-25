// SRV-48: one of the hands of film.ts, to read or to compare: the small grey pictures of a pass of the start line (frames.ts), and what analysis/film.ts makes of them. Nothing is kept but
// the reference laps' spectra.
import { along, curvesOf, EVERY_S, HIGH, type Reference, referenceOf, type Strip, WIDE } from '../analysis/film'
import { canRead, greyFrames } from './frames'

export interface Piece { file: File; /** s of the file, and the media time it starts at. */ from: number; to: number; startS: number }
/** Where the kart was: metres from where GPS has the line, by the media clock. */
export interface Road { times: Float64Array; s: Float64Array }
export type ToFilm =
  | { do: 'can'; file: File }
  /** The frames of a stretch, as they are: a lap tried as a reference. */
  | { do: 'strip'; pieces: Piece[]; road: Road; every: number; lead?: boolean }
  /** What a second of this film takes, s: it is told before it begins. */
  | { do: 'try'; file: File; at: number }
  /** These are the reference laps from now on. */
  | { do: 'refs'; strips: Strip[] }
  /** A pass laid over some of them. */
  | { do: 'curves'; of: number[]; strip: Strip; from?: number; to?: number }
export type FromFilm = { ok: unknown } | { failed: string }

let refs: Reference[] = []
async function strip(pieces: readonly Piece[], road: Road, every: number, lead = false): Promise<Strip> {
  const all = []
  for (const p of pieces) all.push({ ...await greyFrames(p.file, p.from, p.to, { every, wide: WIDE, high: HIGH, lead }), p })
  const grey = new Uint8Array(all.reduce((n, f) => n + f.grey.length, 0))
  all.reduce((at, f) => (grey.set(f.grey, at), at + f.grey.length), 0)
  return { s: Float64Array.from(all.flatMap(({ times, p }) => Array.from(times, (t) => along(road.times, road.s, p.startS + t)))), grey }
}
async function answer(m: ToFilm): Promise<unknown> {
  if (m.do === 'can') return canRead(m.file)
  if (m.do === 'strip') return strip(m.pieces, m.road, m.every, m.lead)
  if (m.do === 'try') {
    // The first second starts the decoder, the next is timed.
    await greyFrames(m.file, m.at, m.at + 0.2, { every: EVERY_S, wide: WIDE, high: HIGH })
    const t = performance.now(), { times } = await greyFrames(m.file, m.at + 1, m.at + 2, { every: EVERY_S, wide: WIDE, high: HIGH, lead: true })
    return times.length > 1 ? (performance.now() - t) / 1000 / (times[times.length - 1]! - times[0]! + EVERY_S) : NaN
  }
  if (m.do === 'refs') { refs = m.strips.map(referenceOf); return true }
  return curvesOf(m.strip, m.of.map((k) => refs[k]!), m.from, m.to).map((c) => Float32Array.from(c))
}
self.onmessage = (e: MessageEvent<ToFilm>) => void answer(e.data).then((ok) => postMessage({ ok } satisfies FromFilm), (x) => postMessage({ failed: x instanceof Error ? x.message : String(x) } satisfies FromFilm))
