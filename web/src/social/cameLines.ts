// The lines of the laps that are held against each other, read before anything is said of them: two that are near by the clock may be level by their lines (compare/apart.ts), and here is said what Compare says.
import { lapsOf } from '../community/reader'
import { FAR_S, knownLines, showLine } from '../compare/apart'
import { type DayLap, heldIn, type Way } from './came'

export async function lined(ways: readonly (Way | null)[]): Promise<void> {
  const open = new Set<string>()
  for (const w of ways) if (w) { const all: DayLap[] = heldIn(w); for (const a of all) for (const b of all) if (a !== b && Math.abs(a.lapTimeS - b.lapTimeS) < FAR_S && !knownLines(a, b)) { open.add(a.id); open.add(b.id) } }
  if (open.size) for (const p of (await lapsOf([...open])).values()) showLine(p.id, p.trace)
}
