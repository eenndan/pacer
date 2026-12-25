// One lap: sharing, its video, its words, who sees it, files in and out, deleting.
import type { LapTelemetry } from '../../../web/src/social/contracts'
import type { SocialPart } from './table'
import { lost, no, type Ctx } from '../ctx'
import { laps } from '../dress'
import { ranks, seesLap } from '../see'
import { TRUE, sql } from '../sql'
import { remove } from './laps/remove'
import { share } from './laps/share'
import { isObject, whole } from './laps/own'

export const social = {
  share, remove,
  post: (c, id) => whole(c, String(id)),
  telemetry: async (c, id) => {
    const r = await c.one<{ tele_key: string | null; trace: string }>(sql`SELECT l.tele_key, d.trace FROM laps l JOIN lap_data d ON d.lap_id = l.id WHERE l.id = ${String(id)} AND ${seesLap(c)}`)
    if (!r) throw lost('That lap')
    // Shared without: the trace is what there is.
    return (r.tele_key && await (await c.env.MEDIA.get(r.tele_key))?.json<LapTelemetry>()) || JSON.parse(r.trace) as LapTelemetry
  },
  /** At most 200: each has its trace with it. */
  myLaps: async (c, trackId, only = {}) => {
    if (!isObject(only) || (only.limit !== undefined && !(Number.isInteger(only.limit) && only.limit > 0))) throw no('That cannot be asked.')
    if (!c.me) return []
    return laps(c, (await c.all<{ id: string }>(sql`SELECT l.id FROM laps l WHERE l.author_id = ${c.who} AND l.kept_by IS NULL AND l.gone_at IS NULL AND l.track_id = ${String(trackId)} AND ${only.ranked ? ranks() : TRUE}
      ORDER BY l.lap_time_s, l.created_at LIMIT ${Math.min(only.limit ?? 200, 200)}`)).map((r) => r.id))
  },
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: Ctx) => Promise<unknown>)[] = []
