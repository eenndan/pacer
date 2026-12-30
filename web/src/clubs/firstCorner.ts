// The one corner somebody who begins is shown (SRV-101, web/docs/walks/2026-12-30-beginner.md): where the slower half of a track's drivers loses more to the quicker half than its share of the lap. It is about
// them and not about the reader, of whom a time on paper is all there is. Where none can be told from the others it is null: named by luck alone it was in 2 to 6 of 100 (first_corner_check.ts).

/** Under so many drivers nothing is said. */
export const FEW = 12
/** Drawn again from the same drivers this often, and the same corner has to come out in this share. */
const AGAIN = 200, SHARE = 0.8
/** Under this, ms, it would be printed as next to nothing. */
const LEAST = 50

/** `k`: which corner, from 0. `ms`: what the slower half needs longer from where it begins to where the next one does. */
export interface First { k: number; ms: number }
interface Row { sum: number; on: readonly number[] }

/** For each corner what the slower half of `rows` needs longer than the quicker half, a mean each (with an odd number the middle one is in neither), and how much of it is over its share: who is slower by the same part everywhere loses the most
 *  before the longest straight, and has nothing to look for there. */
function lost(rows: readonly Row[]): { ms: number[]; over: number[]; rate: number[] } {
  const all = [...rows].sort((a, b) => a.sum - b.sum), half = all.length >> 1, mean = (of: readonly Row[], k: number) => of.reduce((n, x) => n + x.on[k]!, 0) / of.length
  const quick = all[0]!.on.map((_, k) => mean(all.slice(0, half), k)), ms = quick.map((q, k) => mean(all.slice(-half), k) - q), even = ms.reduce((a, b) => a + b, 0) / quick.reduce((a, b) => a + b, 0)
  return { ms, over: ms.map((v, k) => v - even * quick[k]!), rate: ms.map((v, k) => v / quick[k]!) }
}
const most = (v: readonly number[]): number => v.reduce((at, x, i) => (x > v[at]! ? i : at), 0)

/** `ms[i]`: a driver's lap through each part of the track (community/api/corners.ts CornerTimes), one lap a driver. The way out of a corner is seen on the straight after it, so that counts with it; the last one's goes on past the line. */
export function firstCorner(ms: readonly (readonly number[])[]): First | null {
  if (ms.length < FEW || ms[0]!.length < 5) return null
  const rows = ms.map((p): Row => ({ sum: p.reduce((a, b) => a + b, 0), on: Array.from({ length: (p.length - 1) / 2 }, (_, k) => p[2 * k + 1]! + p[2 * k + 2]! + (2 * k + 3 === p.length ? p[0]! : 0)) }))
  const all = lost(rows), k = most(all.over)
  // What is said is that nowhere else as much is lost on as long a piece.
  if (all.ms[k]! < LEAST || most(all.rate) !== k) return null
  // The same laps have the same answer, whoever asks and when.
  let s = 7, same = 0
  const next = (): number => (s = (s * 48271) % 2147483647) % rows.length
  for (let i = 0; i < AGAIN; i++) if (most(lost(rows.map(() => rows[next()]!)).over) === k) same++
  return same >= SHARE * AGAIN ? { k, ms: Math.round(all.ms[k]!) } : null
}
