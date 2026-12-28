// The lines of the laps that are held against each other, read before anything is said of them: two that are near by the clock may be level by their lines (compare/apart.ts), and here is said what Compare says.
// What cannot be read stays unknown, and came.ts calls nobody quicker by it.
import { lapsOf } from '../community/reader'
import { FAR_S, knownLines, showLine } from '../compare/apart'
import type { Two } from './came'

const AT_ONCE = 40
export async function lined(all: readonly Two[]): Promise<void> {
  const ids = [...new Set(all.filter(([a, b]) => a !== b && Math.abs(a.lapTimeS - b.lapTimeS) < FAR_S && !knownLines(a, b)).flatMap(([a, b]) => [a.id, b.id]))]
  for (let i = 0; i < ids.length; i += AT_ONCE) for (const p of (await lapsOf(ids.slice(i, i + AT_ONCE)).catch(() => new Map<string, never>())).values()) showLine((p as { id: string }).id, (p as { trace: object }).trace)
}
