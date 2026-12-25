// Stories of the sample drivers: made for the day it is, so that the row is never empty, each always the same within its day.
import type { Attach, Reaction } from '../types'
import { DAY, HOUR, dice, lapsBy, pairs, round, type Moment, type Scene } from '../scenes'

export interface SampleStory { attach?: Attach; words?: string; poll?: { ask: string; a: Attach; b: Attach; votes: [number, number] }; reacted: Reaction[] }
export const storiesScene: Scene<SampleStory> = (w) => {
  const out: Moment<SampleStory>[] = []
  // Of the last two days: what a day of its own began is over 24 h later (types.ts STORY_MS).
  for (const back of [1, 0]) {
    const today = round(w.now - back * DAY, DAY), d = dice(`stories ${today.n}`)
    const there = lapsBy(w, today.at), all = pairs(there)   // as the day began: a lap that comes out in it changes no story
    d.some(w.people, 5).forEach((u, k) => {
      const laps = there.filter((p) => p.author.id === u.id), own = all.filter(([a, b]) => a.author.id === u.id || b.author.id === u.id), start = today.at + (k * 4 + d() * 3) * HOUR
      const what: SampleStory[] = []
      const lap = laps.length ? d.pick(laps) : undefined, two = own.length ? d.pick(own) : undefined, reacted = () => d.some(['fire', 'fire', 'clean', 'late', 'how', 'fire', 'clean'] as Reaction[], d.int(1, 6))
      if (lap) what.push({ attach: { kind: 'lap', postId: lap.id }, words: d.pick(['Still thinking about this one.', 'Best of the day.', 'More to come here.', 'Tidy, for once.']), reacted: reacted() })
      if (two && k % 2 === 0) what.push({ attach: { kind: 'compare', a: two[0].id, b: two[1].id }, words: d.pick(['Found some time.', 'Look at the difference.', 'Same track, two ways.']), reacted: reacted() })
      if (two && k % 2 === 1) { const [a, b] = d() < 0.5 ? two : [two[1], two[0]], n = d.int(5, 11), x = d.int(1, n - 1); what.push({ poll: { ask: 'Who is quicker here?', a: { kind: 'lap', postId: a.id }, b: { kind: 'lap', postId: b.id }, votes: [x, n - x] }, reacted: reacted() }) }
      what.forEach((it, i) => { const ids = it.poll ? [it.poll.a, it.poll.b] : [it.attach!]; out.push({ id: `st-${today.n}-${u.id}-${i}`, by: u.id, at: start + i * 11 * 60_000, it, laps: ids.flatMap((x) => (x.kind === 'lap' ? [x.postId] : x.kind === 'compare' ? [x.a, x.b] : [])) }) })
    })
  }
  return out
}
/** Who has looked at the user's own story by now, and what they made of it. */
export const viewsScene: Scene<{ of: string; what?: Reaction }, readonly { id: string; at: number }[]> = (w, mine) => mine.flatMap((s) => {
  const d = dice(`views ${s.id}`)
  return d.some(w.people, d.int(4, 9)).map((u, i): Moment<{ of: string; what?: Reaction }> => ({ id: `${s.id}-${u.id}`, by: u.id, at: s.at + (30 + i * i * 200 * (1 + d())) * 1000, it: { of: s.id, ...(i % 3 === 0 ? { what: d.pick(['fire', 'clean', 'how'] as const) } : {}) } }))
})
