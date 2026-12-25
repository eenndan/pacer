// Tracks, records, leaderboards, goals, learning from others, progress. What several domains need of it is in ../tracks.ts.
import { lost } from '../ctx'
import { laps, trackOf } from '../dress'
import { ranksFor } from '../see'
import { sql } from '../sql'
import { byName, recordsNow, trackPagesOf, trackRows } from '../tracks'
import type { SocialPart } from './table'

const word = (v: unknown): string => (typeof v === 'string' && v.length <= 200 ? v : '')

export const social = {
  async records(c) {
    const rows = await c.all<{ lap: string | null }>(sql`SELECT (SELECT l.id FROM laps l WHERE l.track_id = t.id AND ${ranksFor(c)} ORDER BY l.lap_time_s, l.created_at, l.id LIMIT 1) AS lap FROM tracks t`)
    return (await laps(c, rows.flatMap((r) => r.lap ?? []))).sort((a, b) => byName(a.track, b.track))
  },
  recordBook: (c, trackId) => recordsNow(c, trackId === undefined || trackId === null ? undefined : word(trackId)),
  async tracks(c) { return (await trackRows(c)).map(trackOf).sort(byName) },
  trackPages: (c) => trackPagesOf(c),
  async track(c, id) {
    const page = (await trackPagesOf(c, [word(id)]))[0]
    if (!page) throw lost('That track')
    return page
  },
} satisfies SocialPart

/** What falls due with time (cron.ts). */
export const due: ((c: import('../ctx').Ctx) => Promise<unknown>)[] = []
