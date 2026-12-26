// The lines of two laps out of this browser's own store (lined.ts). A lap's line never changes, so a pair is worked out once.
import { lapsOf } from '../community/reader'
import { type Between, type Two, twoOf } from './lined'

const known = new Map<string, number>()
export async function between(all: readonly Two[]): Promise<Between> {
  const todo = all.filter(([a, b]) => !known.has(twoOf(a.id, b.id)))
  if (todo.length) {
    const [{ linesS }, laps] = await Promise.all([import('../compare/apart'), lapsOf(todo.flat().map((l) => l.id))])
    let from = performance.now()
    for (const [a, b] of todo) {
      const [p, q] = [laps.get(a.id), laps.get(b.id)]
      if (p && q) known.set(twoOf(a.id, b.id), a.id < b.id ? linesS(p.trace, q.trace) : linesS(q.trace, p.trace))   // in one order, as the server has them
      if (performance.now() - from > 12) { await new Promise((ok) => setTimeout(ok)); from = performance.now() }   // no frame waits for it
    }
  }
  return (a, b) => known.get(twoOf(a.id, b.id)) ?? 0
}
