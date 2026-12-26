import { api } from '../../social/api'
import type { FeedQuery, LapPost } from '../../social/contracts'
import { withTies } from '../reader'

/** Whether something of these laps, done by these people, is within Home's filters. */
export async function fits(q: FeedQuery): Promise<(lap: Pick<LapPost, 'track' | 'vehicleClass'> & { conditions?: LapPost['conditions'] }, at: number, ...by: string[]) => boolean> {
  const r = await withTies(), club = q.clubId ? new Set((await api.club(q.clubId)).people.map((u) => u.id)) : null
  return (p, at, ...by) => !q.video && (!q.trackId || p.track.id === q.trackId) && (!q.vehicleClass || p.vehicleClass === q.vehicleClass) && (!q.conditions || p.conditions === q.conditions) && (!q.since || at >= q.since)
    && (q.scope !== 'following' || by.some((id) => r.follows(r.id, id))) && (!club || by.some((id) => club.has(id)))
}
