// The lines of two laps out of this browser's own store (lined.ts). A lap's line never changes, so a pair is worked out once (compare/apart.ts keeps it).
import { lapsOf } from '../community/reader'
import { knownLines, linesOf } from '../compare/apart'
import type { Between, Two } from './lined'

export async function between(all: readonly Two[]): Promise<Between> {
  const todo = all.filter(([a, b]) => !knownLines(a, b)), laps = todo.length ? await lapsOf(todo.flat().map((l) => l.id)) : new Map<string, never>()
  let from = performance.now()
  for (const [a, b] of all) {
    linesOf(laps.get(a.id) ?? a, laps.get(b.id) ?? b, Infinity)   // who asks has left out what is too far
    if (performance.now() - from > 12) { await new Promise((ok) => setTimeout(ok)); from = performance.now() }   // no frame waits for it
  }
  return (a, b) => linesOf(a, b)
}
