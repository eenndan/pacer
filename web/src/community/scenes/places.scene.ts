// Reactions along the sample laps: at the slowest and the fastest places, where one would put them.
import type { LapPost } from '../../social/contracts'
import type { Reaction } from '../types'
import { HOUR, MIN, dice, type Moment, type Scene } from '../scenes'

export interface Placed { postId: string; atM: number; what: Reaction }
const spots = (p: LapPost): { atM: number; slow: boolean }[] => {
  const { speed, lengthM } = p.trace, last = speed.length - 1, near = 6, out: { i: number; slow: boolean }[] = []
  for (let i = near; i <= last - near; i++) {
    const w = speed.slice(i - near, i + near + 1)
    if (speed[i] === Math.min(...w)) out.push({ i, slow: true })
    else if (speed[i] === Math.max(...w)) out.push({ i, slow: false })
  }
  return out.map(({ i, slow }) => ({ atM: (i / last) * lengthM, slow }))
}
/** On one lap, a sample driver's or the user's own: those come within the first hours. */
export const placesScene: Scene<Placed, LapPost> = (w, p) => {
  const mine = ![...w.later, ...w.laps].some((q) => q.id === p.id)
  if (mine && !w.mine.some((q) => q.id === p.id)) return []
  const d = dice(`places ${p.id}`), at = spots(p), who = d.some(w.people.filter((u) => u.id !== p.author.id), mine ? 5 : d.int(6, 11))
  if (!at.length) return []
  return who.map((u, i): Moment<Placed> => {
    const spot = d.pick(at), what: Reaction = spot.slow ? d.pick(['late', 'how', 'clean', 'ouch'] as const) : d.pick(['fire', 'clean', 'fire'] as const)
    return { id: `${u.id}|${p.id}`, by: u.id, at: p.createdAt + (i + 1) * (mine ? 3 * MIN + d() * 40 * MIN : d() * 5 * HOUR), it: { postId: p.id, atM: Math.round(spot.atM + (d() - 0.5) * 16), what } }
  })
}
