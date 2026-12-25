// Comparisons the sample drivers published: of their own laps with a quicker one, two of them answers, and one with the user's lap.
import { DAY, HOUR, MIN, aheadOf, boards, dice, lapsBy, pairs, type Moment, type Scene } from '../scenes'

/** What a sample comparison is of; its title and notes are made of the two laps' figures (api/analyses.ts). */
export interface SampleAnalysis { a: string; b: string; answers?: string }
export const analysesScene: Scene<SampleAnalysis> = (w) => {
  const d = dice('analyses'), out: Moment<SampleAnalysis>[] = [], newest = w.laps[0]?.createdAt ?? 0, used = new Set<string>()
  // Laps of the last weeks first, and one comparison a learner.
  const all = pairs(w.laps).map(([a, b]) => ({ a, b, at: Math.max(a.createdAt, b.createdAt) })).sort((x, y) => y.at - x.at || (x.a.id < y.a.id ? -1 : 1))
  for (const { a, b, at } of all) {
    if (out.length === 8) break
    if (used.has(a.author.id) || at < newest - 40 * DAY) continue
    used.add(a.author.id)
    out.push({ id: `an-${a.id}-${b.id}`, by: a.author.id, at: at + d.int(2, 20) * HOUR, laps: [a.id, b.id], with: [b.author.id], it: { a: a.id, b: b.id } })
  }
  // Answers: a third driver of the same class there, held against the same quicker lap.
  for (const m of [...out]) {
    if (out.filter((x) => x.it.answers).length === 2) break
    const a = w.laps.find((p) => p.id === m.it.a)!, b = w.laps.find((p) => p.id === m.it.b)!, other = boards(w.laps).get(`${b.track.id}|${b.vehicleClass}`)?.find((p) => p.author.id !== a.author.id && p.lapTimeS > b.lapTimeS && !out.some((x) => x.it.a === p.id && x.it.b === b.id))
    if (other) out.push({ id: `an-${other.id}-${b.id}-re`, by: other.author.id, at: m.at + d.int(3, 9) * HOUR, laps: [other.id, b.id], with: [b.author.id], it: { a: other.id, b: b.id, answers: m.id } })
  }
  // Now and then one about a lap that came out since (WEB-331): its driver holds it against whoever was next quicker there then.
  for (const a of w.later) if (Number(a.id.slice(1)) % 4 === 1) {
    const b = boards(lapsBy(w, a.createdAt)).get(`${a.track.id}|${a.vehicleClass}`)?.filter((p) => p.author.id !== a.author.id && p.conditions === a.conditions && a.lapTimeS - p.lapTimeS >= 0.15 && a.lapTimeS - p.lapTimeS <= 2.5).pop()
    if (b) out.push({ id: `an-${a.id}-${b.id}`, by: a.author.id, at: a.createdAt + dice(`an ${a.id}`).int(40, 150) * MIN, laps: [a.id, b.id], with: [b.author.id], it: { a: a.id, b: b.id } })
  }
  // The user's last lap, by whoever is next quicker there.
  const mine = w.mine[0], next = mine && aheadOf(w, mine)
  if (mine && next) out.push({ id: `an-${mine.id}-${next.id}`, by: next.author.id, at: mine.createdAt + 4 * MIN, laps: [mine.id, next.id], it: { a: mine.id, b: next.id } })
  return out
}

export interface SampleTalk { of: string; n: number }
/** What is said under a comparison; `acts`: the ids of all there are, when each was posted, and by whom. */
export const analysisTalkScene: Scene<SampleTalk, readonly { id: string; at: number; by: string }[]> = (w, all) => all.flatMap(({ id, at, by }) => {
  const d = dice(`talk ${id}`), mine = by === w.me?.id
  return d.some(w.people.filter((u) => u.id !== by), d.int(2, 4)).map((u, i): Moment<SampleTalk> => ({ id: `~${id}-${i}`, by: u.id, at: at + (mine ? (40 + 70 * i + 40 * d()) * 1000 : (i + d()) * 3 * HOUR), it: { of: id, n: i } }))
})
