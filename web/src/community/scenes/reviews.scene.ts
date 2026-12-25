// Requests for a review by sample drivers, some answered, and the answer to the user's own. Corners and figures: api/reviews.ts.
import { HOUR, boards, dice, lapsBy, pairs, type Moment, type Scene } from '../scenes'

export interface SampleAsk { postId: string; vs: string; ask: string; /** Who answered, and when. */ by?: string; answeredAt?: number; /** Asked of the user by name. */ mine?: true }
const ASKS = ['Where do I start?', 'What am I doing wrong here?', 'Is it the braking or the line?', 'What would you change first?', 'Why am I slower on the way out?', 'One thing to work on, please.', 'Am I too early on the brakes?', 'Does my minimum speed look right?']
export const asksScene: Scene<SampleAsk> = (w) => {
  const seen = new Set<string>(), out: Moment<SampleAsk>[] = []
  for (const [a, b] of pairs(w.laps).sort(([a], [b]) => b.createdAt - a.createdAt)) {
    if (seen.has(a.id) || out.length === 8) continue
    seen.add(a.id)
    const d = dice(`ask ${a.id}`), at = a.createdAt + d.int(1, 9) * HOUR, coach = d.pick(w.people.filter((u) => u.id !== a.author.id && u.id !== b.author.id))
    out.push({ id: `rq-${a.id}`, by: a.author.id, at, laps: [a.id, b.id], it: { postId: a.id, vs: b.id, ask: ASKS[out.length % ASKS.length]!, ...(out.length >= 5 && coach ? { by: b.author.id === 's-10' ? coach.id : 's-10', answeredAt: at + d.int(2, 8) * HOUR } : {}) } })
  }
  // One is for the user: the first review they can give.
  const one = out[0]
  if (w.me && one) out[0] = { ...one, at: Math.max(one.at, w.since - HOUR), it: { ...one.it, mine: true } }
  return out
}
/** The user's own requests: one answer after a minute or two, by somebody asked, or else by a quicker driver there. */
export interface OwnAsk { id: string; at: number; postId: string; people: string[]; open: boolean }
export interface SampleReview { of: string; vs?: string }
export const reviewsScene: Scene<SampleReview, readonly OwnAsk[]> = (w, asks) => asks.flatMap((q) => {
  const lap = w.mine.find((p) => p.id === q.postId), d = dice(`review ${q.id}`), row = lap && boards(lapsBy(w, q.at)).get(`${lap.track.id}|${lap.vehicleClass}`)?.filter((p) => p.lapTimeS < lap.lapTimeS && p.author.id !== lap.author.id)
  const by = d.pick(q.people.filter((id) => w.people.some((u) => u.id === id))) ?? (q.open ? row?.[row.length - 1]?.author.id : undefined)
  return by && row?.length ? [{ id: `rv-${q.id}`, by, at: q.at + d.int(60, 120) * 1000, it: { of: q.id, vs: row[row.length - 1]!.id } } satisfies Moment<SampleReview>] : []
})
