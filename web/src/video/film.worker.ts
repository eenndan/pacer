// SRV-48: one of the hands of film.ts: the small grey pictures of a pass of the start line (frames.ts), and what analysis/film.ts makes of them. Nothing is kept but
// the reference laps' spectra.
import { along, curvesOf, HIGH, type Reference, referenceOf, type Strip, WIDE } from '../analysis/film'
import { canRead, greyFrames } from './frames'

export interface Piece { file: File; /** s of the file, and the media time it starts at. */ from: number; to: number; startS: number }
/** Where the kart was: metres from where GPS has the line, by the media clock. */
export interface Road { times: Float64Array; s: Float64Array }
export type ToFilm =
  | { do: 'can'; file: File }
  /** The frames of a stretch, as they are: a lap tried as a reference. */
  | { do: 'strip'; pieces: Piece[]; road: Road; every: number }
  /** These are the reference laps from now on. */
  | { do: 'refs'; strips: Strip[] }
  /** A pass laid over some of them: its frames given, or read now and forgotten. */
  | { do: 'curves'; of: number[]; strip?: Strip; pieces?: Piece[]; road?: Road; every?: number }
export type FromFilm = { ok: unknown } | { failed: string }

let refs: Reference[] = []
async function strip(pieces: readonly Piece[], road: Road, every: number): Promise<Strip> {
  const all = []
  for (const p of pieces) all.push({ ...await greyFrames(p.file, p.from, p.to, { every, wide: WIDE, high: HIGH }), p })
  const grey = new Uint8Array(all.reduce((n, f) => n + f.grey.length, 0))
  all.reduce((at, f) => (grey.set(f.grey, at), at + f.grey.length), 0)
  return { s: Float64Array.from(all.flatMap(({ times, p }) => Array.from(times, (t) => along(road.times, road.s, p.startS + t)))), grey }
}
async function answer(m: ToFilm): Promise<unknown> {
  if (m.do === 'can') return canRead(m.file)
  if (m.do === 'strip') return strip(m.pieces, m.road, m.every)
  if (m.do === 'refs') { refs = m.strips.map(referenceOf); return true }
  return curvesOf(m.strip ?? await strip(m.pieces!, m.road!, m.every!), m.of.map((k) => refs[k]!)).map((c) => Float32Array.from(c))
}
self.onmessage = (e: MessageEvent<ToFilm>) => void answer(e.data).then((ok) => postMessage({ ok } satisfies FromFilm), (x) => postMessage({ failed: x instanceof Error ? x.message : String(x) } satisfies FromFilm))
