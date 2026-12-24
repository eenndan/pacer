// What became of what the reader noted on a friend's earlier lap (WEB-288). Only the corners noted before the new lap came, three at most, and only where
// the two laps differ by more than GPS can be wrong by (compare/types.ts partLevel): every corner read, some would seem to have moved by chance
// (studio/docs/refused-2026-09.md §38), and one lap against another says nothing of the days they were driven on (§8). So it says "on this lap".
// Pure, no DOM.
import { inOrder, spanOf } from '../analyses/model'
import type { Analysis } from '../community/types'
import { type CompareAnswer, partLevel } from '../compare/types'

const MOST = 3
export interface NotedCorner { n: number; text: string; /** The new lap to the old one there: minus is quicker. */ ms: number; level: boolean }
/** Which corners the notes are about, each once, with the first words said of it. A note over more than two corners is about the lap. */
export function cornersOf(cmp: CompareAnswer, notes: Analysis['notes']): Map<number, string> {
  const out = new Map<number, string>()
  for (const n of inOrder(notes)) {
    const [from, to] = spanOf(cmp, n), on = cmp.corners.filter((c) => (to > from ? c.apex >= from - 1e-6 && c.apex <= to + 1e-6 : from >= c.enter && from <= c.exit))
    if (on.length < 3) for (const c of on) if (!out.get(c.n)) out.set(c.n, n.text)
  }
  return out
}
/** `lap`, slot 0; the same corner of the lap before, slot 1; the one it was compared with then, slot 2. */
export function moved(cmp: CompareAnswer, noted: ReadonlyMap<number, string>, slot: { old: number; now: number; other: number | null }): NotedCorner[] {
  const { old, now, other } = slot, clear = (i: number, from: number, to: number) => !cmp.spans[i]!.holes.some(([f, t]) => f < to && t > from)
  if (!cmp.laps[old]!.real || !cmp.laps[now]!.real) return []
  return cmp.corners.flatMap((c) => {
    const text = noted.get(c.n), p = cmp.parts[c.part]!
    return text === undefined || !clear(old, p.from, p.to) || !clear(now, p.from, p.to) ? [] : [{ c, p, text, lost: other === null ? 0 : p.ms[old]! - p.ms[other]! }]
    // Which three: where most was lost at the time. The new lap has no say in it.
  }).sort((a, b) => b.lost - a.lost).slice(0, MOST).sort((a, b) => a.c.n - b.c.n)
    .map(({ c, p, text }) => { const ms = p.ms[now]! - p.ms[old]!; return { n: c.n, text, ms, level: Math.abs(ms) < partLevel(p, old, now) } })
}
