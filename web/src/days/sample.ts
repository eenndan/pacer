// The day of the sample drivers (SRV-46): four or more of one class, at the track where they came closest together. Made of the laps there were from the start, so it
// stays the same day; it holds no figure, and what they say in it names none.
import { dice, type SceneWorld } from '../community/scenes'
import type { LapPost, User } from '../social/contracts'
import { DAY_LATE_MS } from '../community/types'
import { midnight } from './when'

export const SAMPLE_DAY = 'dy-sample'
export interface SampleDay { laps: LapPost[]; from: number; said: { by: User; text: string; at: number }[] }
const LEAST = 4, HOUR = 36e5
const SAID = ['Same again next month?', 'Who has the film from behind?', 'I followed you for three laps and still do not see it.', 'Look at the last corner side by side.', 'Bring the tent next time.', 'Mine is in. Sorry it took so long.']

export function sampleDay(w: SceneWorld): SampleDay | null {
  const by = new Map<string, LapPost[]>()
  for (const p of [...w.laps].reverse()) { const k = `${p.track.id}|${p.vehicleClass}|${p.conditions}`; by.set(k, [...(by.get(k) ?? []), p]) }
  let best: { laps: LapPost[]; span: number } | null = null
  // From each lap on, as long as it takes for so many people; what came within the time one can still be put in counts.
  for (const all of by.values()) for (let i = 0; i < all.length; i++) {
    const who = new Set<string>(), from = midnight(all[i]!.createdAt)
    for (let j = i; j < all.length && all[j]!.createdAt < from + DAY_LATE_MS; j++) {
      who.add(all[j]!.author.id)
      const span = all[j]!.createdAt - all[i]!.createdAt
      if (who.size >= LEAST) { if (!best || span < best.span) best = { laps: all.slice(i).filter((p) => p.createdAt < from + DAY_LATE_MS), span }; break }
    }
  }
  if (!best) return null
  const from = midnight(best.laps[0]!.createdAt), d = dice('a day'), people = [...new Map(best.laps.map((p) => [p.author.id, p.author])).values()], last = best.laps.at(-1)!.createdAt
  return { laps: best.laps, from, said: d.some(SAID, 4).map((text, i) => ({ by: people[i % people.length]!, text, at: last + (i + 1) * 0.7 * HOUR })) }
}
