import { placeReactions } from '../api/places'
import type { ActivityItem } from '../../social/contracts'
import type { News } from '../news'

/** What others dropped along the user's laps. */
export default (async (r) => {
  const mine = r.posts.filter((p) => p.author.id === r.id && !p.source && !p.demo).slice(0, 30)
  return (await Promise.all(mine.map(async (p) => (await placeReactions(p.id)).flatMap((x): ActivityItem[] => {
    const who = x.mine ? undefined : r.person(x.user.id)
    return who ? [{ id: `reaction:${p.id}:${who.id}:${Math.round(x.atM)}`, kind: 'reaction', who, at: x.at, text: x.what, lap: { id: p.id, trackName: p.track.name, vehicleClass: p.vehicleClass, lapTimeS: p.lapTimeS }, place: { atM: x.atM }, open: { kind: 'lap', postId: p.id, at: { atM: x.atM } }, ...(x.sample ? { sample: true } : {}) }] : []
  })))).flat()
}) satisfies News
