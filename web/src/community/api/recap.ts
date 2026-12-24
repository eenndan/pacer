// 7 Recap (community.md §4.7). Nothing is kept: all of it is worked out from the laps. No trend and no forecast (studio/docs/refused-2026-09.md).
import { api } from '../../social/api'
import type { LapPost, LapRef } from '../../social/contracts'
import { factsOf } from '../facts'
import { lapsOf, lost, reader } from '../reader'
import type { Recap } from '../types'

const refOf = ({ id, author, lapTimeS, createdAt }: LapPost): LapRef => ({ id, author, lapTimeS, createdAt }), ms = (s: number) => Math.round(s * 1000)
/** `session`: the id of a shared lap; its session, or the lap alone. Else what the reader shared from … to before …. */
export async function recap(of: Recap['of']): Promise<Recap> {
  const r = await reader()
  if (!('session' in of)) {
    const all = r.posts.filter((p) => p.author.id === r.id && !p.source && !p.demo && p.createdAt >= of.from && p.createdAt < of.to), best = [...all].sort((a, b) => a.lapTimeS / a.track.lengthM - b.lapTimeS / b.track.lengthM)[0]
    return { of, laps: all.reduce((n, p) => n + (p.session?.laps.length ?? 1), 0), tracks: new Set(all.map((p) => p.track.id)).size, bestLap: best ? refOf(best) : null }
  }
  const post = (await lapsOf([of.session], r)).get(of.session)
  if (!post) throw lost('That session')
  const mine = post.author.id === r.id && !post.source && !post.demo, clean = post.session?.laps.filter((l) => !l.off) ?? [], first = clean[0]?.timeS, byS = first === undefined ? 0 : (ms(first) - ms(post.lapTimeS)) / 1000
  const [place, learn] = await Promise.all([mine ? api.standing(post.id).catch(() => null) : null, mine ? api.learnFrom(post.id).catch(() => null) : null]), near = learn?.laps[0], other = near && (await lapsOf([near.post.id], r)).get(near.post.id)
  const top = other && other.lapTimeS < post.lapTimeS ? (await factsOf(post, other).catch(() => null))?.lost[0] : undefined
  return { of, laps: post.session?.laps.length ?? 1, tracks: 1, bestLap: refOf(post), ...(post.session ? { times: post.session.laps.map((l) => l.timeS) } : {}), ...(place ? { place } : {}), ...(near ? { near } : {}),
    // Under three clean laps there is no day to tell; the first being the best is no loss.
    ...(clean.length >= 3 && byS > 0 ? { gain: { firstS: first!, bestS: post.lapTimeS, byS } } : {}), ...(top ? { next: { corner: top.n, ms: top.dMs } } : {}) }
}
