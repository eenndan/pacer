import { placeReactions } from '../api/places'
import { cornerBoards, cornerBoard } from '../api/corners'
import { LEVEL_S } from '../../compare/types'
import { ranked } from '../../social/maths'
import type { ActivityItem } from '../../social/contracts'
import type { News } from '../news'

/** What others dropped along the user's laps, and corners of a track that were theirs until somebody was quicker there. */
export default (async (r) => {
  const mine = r.posts.filter((p) => p.author.id === r.id && !p.source && !p.demo).slice(0, 30)
  const what = (p: (typeof mine)[number]) => ({ id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS })
  const dropped = Promise.all(mine.map(async (p) => (await placeReactions(p.id)).flatMap((x): ActivityItem[] => {
    const who = x.mine ? undefined : r.person(x.user.id)
    return who ? [{ id: `reaction:${p.id}:${who.id}:${Math.round(x.atM)}`, kind: 'reaction', who, at: x.at, text: x.what, lap: what(p), place: { atM: x.atM }, open: { kind: 'lap', postId: p.id, at: { atM: x.atM } }, ...(x.sample ? { sample: true } : {}) }] : []
  })))
  const boards = [...new Map(mine.filter(ranked).map((p) => [`${p.track.id}|${p.vehicleClass}`, p])).values()].slice(0, 6)
  const lost = Promise.all(boards.map(async (p): Promise<ActivityItem[]> => {
    const f = { vehicleClass: p.vehicleClass }, all = (await cornerBoards(p.track.id, f)).filter((b) => b.mine && b.mine.rank > 1)
    return (await Promise.all(all.map(async (b): Promise<ActivityItem[]> => {
      const me = b.mine!, quicker = (await cornerBoard(p.track.id, b.corner, f)).filter((e) => e.timeMs < me.timeMs), lap = r.lap(me.lap.id)
      // Theirs until then: nobody quicker had driven before. And less than a GPS can tell apart is no loss.
      if (!lap || quicker.some((e) => e.lap.createdAt <= me.lap.createdAt)) return []
      const by = quicker.sort((x, y) => x.lap.createdAt - y.lap.createdAt)[0], ms = by ? me.timeMs - by.timeMs : 0, atM = b.apex * lap.track.lengthM
      return by && ms >= LEVEL_S * 1000 ? [{ id: `corner-lost:${p.track.id}:${p.vehicleClass}:${b.corner}:${by.lap.id}`, kind: 'corner-lost', who: by.lap.author, at: by.lap.createdAt, lap: what(lap), by: { id: by.lap.id, lapTimeS: by.lap.lapTimeS }, place: { corner: b.corner, ms, atM }, open: { kind: 'compare', a: me.lap.id, b: by.lap.id, at: { atM } }, ...(r.sample(by.lap.author.id) ? { sample: true } : {}) }] : []
    }))).flat()
  }))
  return [...(await dropped).flat(), ...(await lost).flat()]
}) satisfies News
